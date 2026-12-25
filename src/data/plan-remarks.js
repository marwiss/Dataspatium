// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Remarks put straight on a storey's plan on the phone (proposal 401, P-2548): what a press on the plan is about, nearest first, and the
 * remarks as BCF topics, each with its element or room by GlobalId, a camera towards the place, the photos and a picture of the plan with
 * the place on it. The plans come with the form (data/remark-form): storeys with their elements' cut outlines, boxes and rooms, in the
 * model's coordinates in metres. Nothing here uses the network or a dataset, since the phone page has none.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-remarks', ['data/bcf-xml', 'data/photo-camera', 'data/exif'], (bcfXml, camera, exif) => {
    /** An element that is not cut is taken before the room when its box is smaller than this (m²): a washbasin, not a pipe across the house. */
    const SMALL = 4;
    /** How many elements a press offers. */
    const OFFERED = 12;
    const TITLE = 120;
    /** The longest side of the plan's picture, in pixels. */
    const PICTURE = 1200;

    /** How far a point lies from a cut outline (segments x1, y1, x2, y2, …), 0 inside it. @param {number[]} lines */
    function distanceTo(lines, x, y) {
      let best = Infinity; let inside = false;
      for (let i = 0; i + 3 < lines.length; i += 4) {
        const [ax, ay, bx, by] = [lines[i], lines[i + 1], lines[i + 2], lines[i + 3]];
        const dx = bx - ax; const dy = by - ay; const long = dx * dx + dy * dy;
        const k = long ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long)) : 0;
        best = Math.min(best, Math.hypot(x - ax - k * dx, y - ay - k * dy));
        if ((ay > y) !== (by > y) && x < ax + ((y - ay) / dy) * dx) inside = !inside;
      }
      return inside ? 0 : best;
    }
    const areaOf = (/** @type {number[]} */ b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
    const within = (/** @type {number[]} */ b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

    /**
     * What a press at a point of a storey may be about, the likeliest first: the element whose cut it hits, a small one standing there,
     * one that is cut within reach of the finger, the room, larger ones there, the floor and other lying ones, and last the storey itself.
     * @param {any} storey of data/remark-form @param {number} x @param {number} y @param {number} reach in metres
     * @returns {Array<{guid: string, typ: string, name: string}>}
     */
    function near(storey, x, y, reach) {
      const out = [];
      for (const e of storey.elements || []) {
        const area = areaOf(e.b);
        if (e.f) { if (within(e.b, x, y)) out.push({ e, rank: 5, by: area }); continue; }
        const d = e.l ? distanceTo(e.l, x, y) : Infinity;
        if (d === 0) out.push({ e, rank: 0, by: area });
        else if (d <= reach) out.push({ e, rank: 2, by: d });
        else if (!e.l && within(e.b, x, y)) out.push({ e, rank: area <= SMALL ? 1 : 4, by: area });
      }
      const room = camera.roomAt(storey.rooms || [], x, y);
      if (room && room.g) out.push({ e: { g: room.g, t: 'IfcSpace', n: room.n }, rank: 3, by: 0 });
      out.sort((a, b) => a.rank - b.rank || a.by - b.by);
      const list = out.slice(0, OFFERED).map(({ e }) => ({ guid: e.g, typ: e.t, name: e.n || '' }));
      if (storey.guid) list.push({ guid: storey.guid, typ: 'IfcBuildingStorey', name: storey.name });
      return list;
    }
    /** The place of a remark: the point, its storey, the room and what it is about. @param {any} storey @param {any} [about] one of `near` */
    function placeOf(storey, x, y, about) {
      const room = camera.roomAt(storey.rooms || [], x, y);
      return Object.assign({ storey: storey.name, storeyGuid: storey.guid || '', x, y, room: room ? room.n || '' : '', roomGuid: room ? room.g || '' : '' }, about || { guid: '', typ: '', name: '' });
    }
    /** What a place is about, in words. @param {any} p */
    const wordsOf = (p) => (p && (p.name || p.typ)) || '';

    /** The title and the description of a remark's topic, as the review reads them. @param {any} row @returns {{title: string, description: string}} */
    function textsOf(row) {
      const p = row.place || {}; const note = String((row.values && row.values.anmarkning) || '').trim();
      const title = [wordsOf(p), note.split('\n')[0].trim()].filter(Boolean).join(': ');
      const where = [p.storey, p.room && p.typ !== 'IfcSpace' ? D.t('remark.bcf.room', { name: p.room }) : ''].filter(Boolean).join(' · ');
      const at = typeof p.x === 'number' ? D.t('remark.bcf.at', { x: p.x.toFixed(2), y: p.y.toFixed(2) }) : '';
      return { title: title.length > TITLE ? title.slice(0, TITLE - 1).trimEnd() + '…' : title || D.t('bcf.untitled'),
        description: [note, [where, at].filter(Boolean).join(' · '), [p.typ, p.guid].filter(Boolean).join(' · ')].filter(Boolean).join('\n') };
    }

    /** The storey's plan with the place marked, as a PNG; null where there is no canvas. @param {any} storey @param {any} place @returns {Promise<{bytes: Uint8Array, type: string}|null>} */
    async function pictureOf(storey, place) {
      const b = storey.box; const m = 0.05 * Math.max(b[2] - b[0], b[3] - b[1]) + 0.5;
      const w = b[2] - b[0] + 2 * m; const hgt = b[3] - b[1] + 2 * m; const k = PICTURE / Math.max(w, hgt);
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(hgt * k));
      const g = canvas.getContext('2d');
      if (!g) return null;
      const X = (x) => (x - b[0] + m) * k; const Y = (y) => (b[3] + m - y) * k;
      const line = (lines, colour, width) => { g.strokeStyle = colour; g.lineWidth = width; g.beginPath(); for (let i = 0; i + 3 < lines.length; i += 4) { g.moveTo(X(lines[i]), Y(lines[i + 1])); g.lineTo(X(lines[i + 2]), Y(lines[i + 3])); } g.stroke(); };
      g.fillStyle = 'white'; g.fillRect(0, 0, canvas.width, canvas.height);
      for (const r of storey.rooms || []) line(r.outline, 'silver', 1);
      for (const e of storey.elements || []) if (e.l) line(e.l, 'black', 2);
      const about = (storey.elements || []).find((e) => e.g === place.guid);
      if (about) line(about.l || boxLines(about.b), 'red', 4);
      g.font = '20px sans-serif'; g.textAlign = 'center'; g.fillStyle = 'gray';
      for (const r of storey.rooms || []) { const at = r.n ? camera.middleOf(r) : null; if (at) g.fillText(r.n, X(at[0]), Y(at[1])); }
      g.beginPath(); g.arc(X(place.x), Y(place.y), 14, 0, 2 * Math.PI); g.fillStyle = 'red'; g.fill(); g.lineWidth = 4; g.strokeStyle = 'white'; g.stroke();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      return blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'image/png' } : null;
    }
    /** A box as four segments. @param {number[]} b */
    const boxLines = (b) => [b[0], b[1], b[2], b[1], b[2], b[1], b[2], b[3], b[2], b[3], b[0], b[3], b[0], b[3], b[0], b[1]];

    /**
     * A remark as an item of data/bcf-xml `write`. Its topic, pictures and documents have the same guids each time they are written, so that one sent again is known.
     * A photo has none of what its file says of where, when and with what it was taken.
     * @param {any} remarks the form's `remarks` @param {any} row @param {{texts?: {title: string, description: string}, photos: Array<{name: string, type: string, bytes: Uint8Array}>}} parts texts: as the review lets them leave
     */
    async function itemOf(remarks, row, parts) {
      const p = row.place || {}; const texts = parts.texts || textsOf(row); const storey = (remarks.plans.storeys || []).find((s) => s.name === p.storey);
      const topic = { guid: await bcfXml.guidOf('remark', String(row.id)), title: texts.title, description: texts.description, topic_type: 'Issue', topic_status: 'Open', creation_date: row.createdAt };
      if (row.revision) Object.assign(topic, { modified_date: row.updatedAt });
      const viewpoints = []; const documents = [];
      const box = storey ? { min: [p.x - 0.5, p.y - 0.5, storey.floor], max: [p.x + 0.5, p.y + 0.5, storey.floor + 2] } : null;
      const guidOf = (...of) => bcfXml.guidOf('remark', String(row.id), ...of);
      const view = (/** @type {string} */ guid) => Object.assign({ guid, components: { selection: p.guid ? [{ ifc_guid: p.guid, originating_system: 'Dataspatium' }] : [], coloring: [], visibility: { default_visibility: true } } }, box ? { perspective_camera: bcfXml.cameraOfBox(box) } : {});
      for (const photo of parts.photos) {
        const bytes = exif.strip(photo.bytes);
        // BCF has room for JPEG and PNG as views; another format goes along as a document.
        if (/^image\/(jpeg|png)$/.test(photo.type)) viewpoints.push({ viewpoint: view(await guidOf('photo', photo.name)), snapshot: { bytes, type: photo.type } }); else documents.push({ guid: await guidOf('photo', photo.name), filename: photo.name, bytes });
      }
      const plan = storey ? await pictureOf(storey, p) : null;
      if (plan) viewpoints.push({ viewpoint: view(await guidOf('plan')), snapshot: plan });
      const header = (remarks.header || []).map((f) => (p.storeyGuid ? Object.assign({}, f, { ifc_spatial_structure_element: p.storeyGuid }) : f));
      return { topic, comments: [], viewpoints, header, documents };
    }
    /** The remarks as a BCF file. @param {any} remarks @param {any[]} items of itemOf @returns {Promise<Blob>} */
    const write = (remarks, items) => bcfXml.write(items, { projectName: remarks.name });

    return { near, placeOf, wordsOf, textsOf, pictureOf, boxLines, itemOf, write, distanceTo };
  });
})();
