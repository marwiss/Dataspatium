// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's IfcAlignment as a LandXML file (P-1090, data/landxml-lines): each line in plan and profile with its cant and its stations,
 * in the model's system on the map when it has one and else in the project's own coordinates. `plan` tells what the file would hold,
 * and `wordsOf` says what does not come along, on the way out and in. Of a road whose
 * layers are swept along the line the edges of the layers, the formation level and the cross sections can go with it (P-1958, data/road-edges).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/landxml', ['data/landxml-lines', 'data/alignment', 'data/geo', 'ui/i18n', 'data/road-edges'], (landxml, alignment, geo, i18n, roadEdges) => {
    const fmt = (v, n = 2) => i18n.formatNumber(v, { maximumFractionDigits: n });
    /** A distance or a station in kilometres and metres. @param {number} v */
    const station = (v) => alignment.stationText(v, (x) => fmt(x, 3));
    /** What does not come along, in the person's words. @param {any[]} left @returns {string[]} */
    const wordsOf = (left) => left.map((x) => D.t('landxml.left.' + x.key, Object.assign({}, x, { at: station(x.at || 0), d: fmt(x.d || 0), angle: fmt(x.angle || 0, 1), said: fmt(x.said || 0), length: fmt(x.length || 0) })));
    /** The code of a system as its file writes it, a compound one's own, or ''. @param {string} crs */
    const codeOf = (crs) => { const m = /(?:^|EPSG\D{0,3})(\d{4,5})\s*$/i.exec(String(crs || '')); return m ? m[1] : geo.crsCode(crs) ? String(geo.crsCode(crs)) : ''; };

    /**
     * What the file of a model would hold. @param {string} id @param {{edges?: boolean, sections?: boolean}} [o] what of the roads goes with their lines
     * @returns {Promise<{xml: string, lines: Array<{name: string, left: any[]}>, crs: string, scale: number, count: number, road: {layers: number, edges: number, faces: number, sections: number}, left: any[]}>} left: what of the roads does not go with them; road: the layers that can go with the lines, and what of them does; crs: the system it is in, '' for the project's own coordinates
     */
    async function plan(id, o = {}) {
      await D.ensure(['model', 'draw'], () => null);
      const model = D.require('data/model'); const links = D.require('data/model-links'); const georef = D.require('data/georef'); const meta = await D.require('data/datasets').get(id);
      const file = await model.original(id);
      if (!file) throw new Error(D.t('export.err.nofiles'));
      const head = await links.headOfBytes(file.bytes); const place = head ? georef.placementOf(head) : null;
      const key = `${id}:landxml:${meta ? meta.updatedAt : ''}${D.require('data/datasets').waits(id)}`; const read = (/** @type {string} */ what) => D.require('data/ifc-step').details(what, key, async () => file.bytes.slice());
      const got = await read('alignments'); const swept = await read('sweeps'); const roads = new Map(); const told = new Map(); const road = { layers: swept.sweeps.length, edges: 0, faces: 0, sections: 0 };
      const odd = (/** @type {any} */ list) => { for (const w of ['shape', 'place', 'cant']) { const names = Array.from(new Set(list.filter((/** @type {any} */ x) => x.why === w).map((/** @type {any} */ x) => x.name))); if (names.length) told.set('road' + w, { key: 'road' + w, n: names.length, names: names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : '') }); } };
      if (o.edges || o.sections) {
        const strange = swept.left.slice();
        for (const a of got.alignments) {
          const own = swept.sweeps.filter((/** @type {any} */ x) => x.line === a.id); const line = own.length ? alignment.lineOf(a) : null; if (!line) continue;
          const made = roadEdges.of(line, own, o); roads.set(a.id, made); road.edges += made.edges.length; road.faces += made.terrace.faces.length; road.sections += made.sections.length; strange.push(...made.odd.map((name) => ({ why: 'shape', name })));
        }
        odd(strange);
      }
      const code = place ? codeOf(place.crs) : ''; const crs = place ? geo.crsLabel(place.crs) || place.crs : '';
      const out = landxml.write(got.alignments, { name: meta ? meta.name : '', place, crs: place ? { code, name: crs, heights: place.vertical || geo.compoundHeight(place.crs) } : null, version: D.version, roads, say: { side: (/** @type {string} */ name, /** @type {string} */ side) => D.t('landxml.road.' + side, { name }), terrace: (/** @type {string} */ name) => D.t('landxml.road.terrace', { name }) } });
      return Object.assign(out, { road, left: Array.from(told.values()), crs, count: out.lines.filter((x) => !x.left.some((y) => y.stops)).length });
    }
    /** @param {string} id @param {any} [o] plan's @returns {Promise<Blob|{blob: Blob, note: string}>} */
    async function toBlob(id, o) {
      const got = await plan(id, o);
      if (!got.count) throw new Error(D.t('landxml.err.none'));
      const blob = new Blob([got.xml], { type: 'application/xml' }); const left = got.lines.flatMap((x) => wordsOf(x.left).map((text) => `${x.name}: ${text}`)).concat(wordsOf(got.left));
      return left.length ? { blob, note: left.join(' ') } : blob;
    }
    return { plan, toBlob, wordsOf, station, codeOf };
  });
})();
