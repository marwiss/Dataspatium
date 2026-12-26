// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Drawings under a storey in plan (PLAN 15 f, K5, as Bonsai's and BIMCraft's underlays): a DXF drawing as its lines, a picture of an
 * image collection and a page of a PDF document as a raster, each placed in the storey's plane by an origin, a scale and a rotation,
 * or by two points (`twoPoint`). An underlay is a viewing aid and never goes into the IFC file (B-134): the model's underlays are kept
 * in its `_meta` under `underlays` as `{form: 'dataspatium-underlays/1', items: [...]}` (data/datasets keeps them over an undo).
 *
 * An item: `{dataset, kind: 'dxf'|'image'|'pdf', file?, page?, storey, origin: [x, y], scale, rotation, units, opacity, visible}`.
 * `file` is the picture or the PDF document in a collection (the first when none), `page` the PDF's page (from 1). The underlay's
 * own coordinates are the DXF's drawing units, the picture's pixels or the PDF page's points, from the lower left corner with y up;
 * `corners` are the four corners a photo is made straight by (data/picture-straight): its own coordinates are then the straight picture's.
 * `swapped` is a drawing with x to the north: its x and y change places first. `units` says what one is (`UNITS`: a DXF's as confirmed
 * at its import, else from $INSUNITS, else the person's choice; px at 96 per inch; pt at 72 per inch), and `scale` multiplies after that (a picture or a page at 1:100 has 100). A point (u, v) of the underlay lies at
 * origin + R(rotation) · (u, v) · units · scale in the storey's plane, in metres, as the modelling tools' points (viz/ol-storey).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/underlays', ['data/datasets', 'data/dataset-files', 'data/model', 'data/dxf', 'data/kinds', 'data/picture-straight'], (datasets, dsFiles, model, dxf, kinds, straight) => {
    /** The form of `_meta.underlays`. */
    const FORM = 'dataspatium-underlays/1';
    /** The most underlays kept waiting for a storey that was undone: those of a long PDF. */
    const MOST_AWAY = 60;
    /** Metres per unit of an underlay's own coordinates. */
    const UNITS = { m: 1, dm: 0.1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, pt: 0.0254 / 72, px: 0.0254 / 96 };
    /** The units a person can choose for a DXF drawing without $INSUNITS. */
    const DXF_UNITS = ['m', 'cm', 'mm', 'in', 'ft'];
    /** The kinds an underlay can be. */
    const KINDS = ['dxf', 'image', 'pdf'];
    /** The resolution a PDF page is drawn at (dots per inch), and the longest side of its raster in pixels. */
    const PDF_DPI = 150;
    const PDF_MAX = 4096;
    /** Underlays read once are kept while the app is open, the latest few. */
    const CACHE = 8;
    const round = (v, d = 1e6) => Math.round(v * d) / d;
    const finite = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);

    /**
     * An item as it is kept: every field present, numbers as numbers, the units and the kind known ones.
     * @param {any} item @returns {any|null}
     */
    function normalize(item) {
      if (!item || typeof item !== 'object' || !item.dataset || !KINDS.includes(item.kind)) return null;
      const origin = Array.isArray(item.origin) ? [finite(item.origin[0], 0), finite(item.origin[1], 0)] : [0, 0];
      const units = UNITS[item.units] ? item.units : item.kind === 'image' ? 'px' : item.kind === 'pdf' ? 'pt' : 'm';
      const scale = finite(item.scale, 1) > 0 ? finite(item.scale, 1) : 1;
      const corners = item.kind === 'image' && item.corners ? straight.cornersOf(item.corners) : null;
      return Object.assign({ dataset: String(item.dataset), kind: item.kind }, corners ? { corners } : {}, item.file ? { file: String(item.file) } : {}, item.kind === 'pdf' ? { page: Math.max(1, Math.round(finite(item.page, 1))) } : {},
        { storey: String(item.storey || ''), origin, scale, rotation: finite(item.rotation, 0), units, opacity: Math.min(1, Math.max(0, finite(item.opacity, 0.6))), visible: item.visible !== false }, item.kind === 'dxf' && item.swapped ? { swapped: true } : {},
        // Which of the file's drawings Bygg delar has laid where the model has it, or of a sheet's the one the storey's underlay shows.
        item.kind !== 'image' && Number.isInteger(item.drawing) && item.drawing >= 0 ? { drawing: item.drawing } : {},
        // Laid together with a storey made for it (ui/bearbeta/page-storeys): it goes and comes with that storey.
        item.made ? { made: true } : {});
    }
    /** The items of a `_meta.underlays` value; nothing for another form. @param {any} value @returns {any[]} */
    function itemsOf(value) {
      const v = typeof value === 'string' ? (() => { try { return JSON.parse(value); } catch (_err) { return null; } })() : value;
      if (!v || v.form !== FORM || !Array.isArray(v.items)) return [];
      return v.items.map(normalize).filter(Boolean);
    }
    /** A model's underlays, from its `_meta`. @param {string} id @returns {Promise<any[]>} */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      return itemsOf(handle.meta.underlays);
    }
    /** Those that went with a storey undone and come back with it, also after a reload (P-1883). @param {string} id @returns {Promise<any[]>} */
    async function readAway(id) {
      const v = (await datasets.ensureOpen(id)).meta.underlays; const of = typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch (_err) { return null; } })() : v;
      return of && Array.isArray(of.away) ? itemsOf({ form: of.form, items: of.away }) : [];
    }
    /**
     * Keeps a model's underlays in its `_meta`, quietly: no log entry and no new `updatedAt`, so the view is not drawn again.
     * @param {string} id @param {any[]} items @param {any[]} [away] those that wait for their storey; as before when it is not said
     */
    async function write(id, items, away) {
      const waiting = (away || await readAway(id)).slice(-MOST_AWAY).map(normalize).filter(Boolean);
      await datasets.updateMeta(id, { underlays: Object.assign({ form: FORM, items: (items || []).map(normalize).filter(Boolean) }, waiting.length ? { away: waiting } : {}) }, { quiet: true, later: true });
    }

    /** The open plans' own copies of the underlays, per model (ui/bearbeta/plan-underlays). @type {Map<string, {ready: Promise<any>, flush: () => Promise<any>, items: () => any[], take: (items: any[]) => void}>} */ const held = new Map();
    /** An open plan holds a model's underlays while it shows them. @param {string} id @param {any} own @returns {() => void} lets go */
    function hold(id, own) { held.set(id, own); return () => { if (held.get(id) === own) held.delete(id); }; }
    /** Before an undo from elsewhere: what the open one has not written yet is written. @param {string} id */
    async function settle(id) { const own = held.get(id); if (own) { await own.ready; await own.flush(); } }
    /** After it: the open one takes what is kept now. @param {string} id */
    async function retake(id) { const own = held.get(id); if (own) own.take(await read(id)); }
    /** Changes a model's underlays from elsewhere (a command): the plan that shows them gets the new ones. @param {string} id @param {(items: any[]) => any[]} make @returns {Promise<any[]>} those kept */
    async function change(id, make) {
      const own = held.get(id); if (own) { await own.ready; await own.flush(); }
      const items = make(own ? own.items().slice() : await read(id)); await write(id, items); if (own) own.take(items);
      return items;
    }

    /**
     * The workspace's datasets that can lie under a storey: DXF drawings, image collections and documents with a PDF.
     * @param {any[]} list the store's datasets @returns {Array<{id: string, name: string, kind: 'dxf'|'image'|'pdf'}>}
     */
    function candidates(list) {
      const out = [];
      for (const ds of list || []) {
        if (!ds || ds.trashed) continue;
        if (kinds.isDxf(ds)) out.push({ id: ds.id, name: ds.name, kind: 'dxf' });
        else if (kinds.of(ds) === kinds.PROFILES.images) out.push({ id: ds.id, name: ds.name, kind: 'image' });
        else if (kinds.of(ds) === kinds.PROFILES.document && (ds.documents || []).some((d) => /\.pdf$/i.test((d && d.name) || ''))) out.push({ id: ds.id, name: ds.name, kind: 'pdf' });
      }
      return out;
    }
    /** The files of a collection an underlay can show: the pictures, or the PDF documents with their pages. @param {any} ds */
    async function filesOf(ds, kind) {
      if (kind === 'pdf') return (ds.documents || []).filter((d) => /\.pdf$/i.test((d && d.name) || '')).map((d) => ({ name: d.name, pages: Number(d.pages) || 1 }));
      if (kind === 'image') return (await dsFiles.list(ds.id, 'preview')).map((f) => ({ name: f.name, pages: 1 }));
      return [];
    }

    /**
     * The placement of an item as functions: `to` takes a point of the underlay's own coordinates to the storey's plane, `from` back.
     * @param {any} item @returns {{to: (p: number[]) => number[], from: (q: number[]) => number[], factor: number}}
     */
    function transformOf(item) {
      const f = (UNITS[item.units] || 1) * (Number(item.scale) || 1);
      const a = (Number(item.rotation) || 0) * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a);
      const o = item.origin || [0, 0];
      const turn = item.swapped ? (p) => [p[1], p[0]] : (p) => p;
      return {
        factor: f,
        to: (own) => { const p = turn(own); return [o[0] + f * (c * p[0] - s * p[1]), o[1] + f * (s * p[0] + c * p[1])]; },
        from: (q) => { const x = (q[0] - o[0]) / f; const y = (q[1] - o[1]) / f; return turn([c * x + s * y, -s * x + c * y]); },
      };
    }
    /**
     * The placement that puts two points of the underlay (its own coordinates) on two points of the storey's plane (metres): the
     * origin, the scale (after the units) and the rotation in degrees, as Bonsai's and BIMCraft's two-point calibration. Null when
     * the two points of either pair are the same.
     * @param {number[]} a1 @param {number[]} a2 the underlay's points @param {number[]} b1 @param {number[]} b2 where they go
     * @param {string} units the underlay's units @param {boolean} [swapped] whether its x is to the north
     * @returns {{origin: number[], scale: number, rotation: number}|null}
     */
    function twoPoint(a1, a2, b1, b2, units, swapped) {
      if (swapped) return twoPoint([a1[1], a1[0]], [a2[1], a2[0]], b1, b2, units);
      const u = UNITS[units] || 1;
      const du = [(a2[0] - a1[0]) * u, (a2[1] - a1[1]) * u]; const dw = [b2[0] - b1[0], b2[1] - b1[1]];
      const lu = Math.hypot(du[0], du[1]); const lw = Math.hypot(dw[0], dw[1]);
      if (!(lu > 1e-12) || !(lw > 1e-12)) return null;
      const scale = lw / lu;
      const a = Math.atan2(dw[1], dw[0]) - Math.atan2(du[1], du[0]);
      let rotation = a * 180 / Math.PI;
      rotation = ((rotation % 360) + 540) % 360 - 180;
      const f = u * scale; const c = Math.cos(a); const s = Math.sin(a);
      const origin = [b1[0] - f * (c * a1[0] - s * a1[1]), b1[1] - f * (s * a1[0] + c * a1[1])];
      return { origin: [round(origin[0]), round(origin[1])], scale: round(scale, 1e9), rotation: round(rotation, 1e9) };
    }

    /**
     * The placement a known length gives (P-2999): the underlay's scale so that its two points lie that far apart, with the first point
     * where it is and the rotation as it was. Null when the points are the same.
     * @param {any} item @param {number[]} a @param {number[]} b the underlay's own points @param {number} metres
     * @returns {{origin: number[], scale: number}|null}
     */
    function oneLength(item, a, b, metres) {
      const own = Math.hypot(b[0] - a[0], b[1] - a[1]) * (UNITS[item.units] || 1); if (!(own > 1e-12) || !(metres > 0)) return null;
      const scale = round(metres / own, 1e9); const at = transformOf(item).to(a); const now = transformOf(Object.assign({}, item, { scale })).to(a);
      return { origin: [0, 1].map((i) => round((item.origin || [0, 0])[i] + at[i] - now[i])), scale };
    }

    /**
     * What a photo gets when it is made straight by four of its points, in the coordinates it has now, or as it came again (`points` null):
     * its corners, and the origin that keeps the middle of the rectangle where it is. Null when the points are no four corners.
     * @param {any} item @param {{size: number[], came?: number[]}} src sourceOf's @param {number[][]|null} points @returns {{corners: number[][]|undefined, origin: number[]}|null}
     */
    function straightened(item, src, points) {
      const came = src.came || src.size; const now = straight.between(item.corners, came); const corners = points ? straight.cornersOf(points.map((p) => { const q = now.from(p); return [q[0] / came[0], 1 - q[1] / came[1]]; })) : item.corners; if (!corners) return null;
      // The middle of the four corners is where their diagonals cross, the same spot in every perspective.
      const [a, b, c, d] = corners.map((p) => [p[0] * came[0], (1 - p[1]) * came[1]]); const den = (a[0] - c[0]) * (b[1] - d[1]) - (a[1] - c[1]) * (b[0] - d[0]); const k = ((a[0] - b[0]) * (b[1] - d[1]) - (a[1] - b[1]) * (b[0] - d[0])) / den; const mid = [a[0] + k * (c[0] - a[0]), a[1] + k * (c[1] - a[1])];
      const next = straight.between(points ? corners : null, came); const tr = transformOf(item); const was = tr.to(now.to(mid)); const is = tr.to(next.to(mid));
      return { corners: points ? corners : undefined, origin: [0, 1].map((i) => round(item.origin[i] + was[i] - is[i])) };
    }

    /** @type {Map<string, Promise<any>>} */ const cache = new Map();
    const keep = (key, make) => {
      if (cache.has(key)) { const p = cache.get(key); cache.delete(key); cache.set(key, p); return p; }
      const p = make().catch((err) => { cache.delete(key); throw err; });
      cache.set(key, p);
      while (cache.size > CACHE) cache.delete(cache.keys().next().value);
      return p;
    };
    /** Raster from bytes: an ImageBitmap where the browser makes one, else an image element. */
    async function bitmapOf(bytes, type) {
      const blob = new Blob([bytes], { type: type || 'image/png' });
      if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
      const url = URL.createObjectURL(blob);
      try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
    }
    /** The file of a picture or a PDF underlay, as it came ('original') or as it is shown ('preview'). @param {any} item @param {string} which @returns {Promise<{bytes: Uint8Array, type: string}>} */
    async function bytesOf(item, which) {
      const ds = await datasets.get(item.dataset);
      if (!ds) throw new Error(D.t('model.plan.underlays.gone'));
      const files = await filesOf(ds, item.kind);
      const file = files.find((f) => f.name === item.file) || files[0];
      const got = file ? await dsFiles.read(item.dataset, file.name, which) : null;
      if (!got) throw new Error(D.t(file && which === 'original' ? 'document.original.missing' : 'model.plan.underlays.nofile'));
      return got;
    }
    /** What an item shows, whatever its placement: its dataset, file, page and corners. @param {any} item */
    const keyOf = (item) => [item.dataset, item.kind, item.file || '', item.kind === 'pdf' ? item.page || 1 : ''].join('|') + (item.corners ? '|' + JSON.stringify(item.corners) : '');
    /**
     * What an underlay shows, read once per dataset, file and page: a DXF drawing's lines (flat polylines in its own units) with
     * the units confirmed at its import, else its $INSUNITS's, and whether its axes are swapped, or a raster with its size in its own
     * units (a picture's pixels, a PDF page's points).
     * @param {any} item
     * @returns {Promise<{kind: 'dxf', lines: number[][], texts: any[], units: string, swapped: boolean, bounds: number[], cut: boolean}|{kind: 'image'|'pdf', image: any, size: number[], pages?: number}>}
     */
    function sourceOf(item) {
      datasets.took(item.dataset); // also when it is kept from before
      return keep(keyOf(item), async () => {
        if (item.kind === 'dxf') {
          const got = await model.original(item.dataset);
          if (!got) throw new Error(D.t('model.err.nofile'));
          const out = await dxf.lines(got.bytes);
          const facts = ((await datasets.get(item.dataset)) || {}).model; const said = (facts && facts.place) || {}; const units = said.units || (out.summary && out.summary.units);
          const b = out.summary && out.summary.bounds;
          return { kind: 'dxf', lines: out.lines, texts: out.texts || [], units: UNITS[units] && DXF_UNITS.concat(['dm']).includes(units) ? units : '', swapped: !!said.swapped, bounds: Array.isArray(b) ? b : [0, 0, 1, 1], cut: !!out.cut };
        }
        if (item.kind === 'image') {
          const got = await bytesOf(item, 'preview');
          const came = await bitmapOf(got.bytes, got.type);
          if (item.corners) { const image = await straight.straighten(came, item.corners); const size = [came.width, came.height]; if (came.close) came.close(); return { kind: 'image', image, size: [image.width, image.height], came: size }; }
          const image = came;
          return { kind: 'image', image, size: [image.width, image.height] };
        }
        const got = await bytesOf(item, 'original');
        return pdfPage(got.bytes, item.page || 1);
      });
    }
    /**
     * A PDF page drawn to a canvas at PDF_DPI (at most PDF_MAX pixels on its longest side), with its size in points.
     * @param {Uint8Array} bytes @param {number} pageNo @param {{dpi?: number, max?: number, box?: number[]}} [o] `box` only this part, in points from the lower left corner
     */
    async function pdfPage(bytes, pageNo, o = {}) {
      const pdf = D.require('engines/pdf');
      // The reader takes the bytes over; the caller may want another page or part of them.
      const doc = await pdf.open(bytes.slice());
      try {
        const n = Math.min(Math.max(1, pageNo), doc.numPages);
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const box = o.box || [0, 0, base.width, base.height]; const [w, hgt] = [box[2] - box[0], box[3] - box[1]];
        const scale = Math.min((o.dpi || PDF_DPI) / 72, (o.max || PDF_MAX) / Math.max(w, hgt));
        const viewport = page.getViewport({ scale, offsetX: -box[0] * scale, offsetY: -(base.height - box[3]) * scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(hgt * scale);
        const ctx = canvas.getContext('2d');
        // A page without a background of its own is drawn on its paper (--dm-underlay-paper, white in both themes), as it is printed.
        ctx.fillStyle = D.require('viz/theme').tokens().underlayPaper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        return { kind: 'pdf', image: canvas, size: [base.width, base.height], pages: doc.numPages };
      } finally { await doc.destroy(); }
    }
    /** Forgets what was read (tests, a changed file). */
    function forget() { cache.clear(); }

    /**
     * What an item draws in the storey's plane: a DXF's polylines ([[x, y], …] each), or a raster's corners (lower left, lower
     * right, upper right, upper left).
     * @param {any} item @param {any} src from sourceOf
     * @returns {{lines?: number[][][], texts?: Array<{text: string, at: number[], size: number, turn: number, share: number}>, corners?: number[][], image?: any}}
     */
    function geometryOf(item, src) {
      const tr = transformOf(item);
      if (src.kind === 'dxf') {
        const lines = [];
        for (const flat of src.lines) {
          const pts = [];
          for (let i = 0; i + 1 < flat.length; i += 2) pts.push(tr.to([flat[i], flat[i + 1]]));
          if (pts.length >= 2) lines.push(pts);
        }
        // A text goes with its drawing: its foot, a step along it, and its height in the storey's metres.
        const texts = (src.texts || []).map((x) => {
          const a = x.turn * Math.PI / 180; const at = tr.to(x.at); const on = tr.to([x.at[0] + Math.cos(a), x.at[1] + Math.sin(a)]);
          return { text: x.text, at, size: x.size * tr.factor, turn: Math.atan2(on[1] - at[1], on[0] - at[0]) * 180 / Math.PI, share: x.share };
        });
        return { lines, texts };
      }
      const [w, hgt] = src.size;
      return { image: src.image, corners: [[0, 0], [w, 0], [w, hgt], [0, hgt]].map(tr.to) };
    }
    /**
     * The origin an underlay gets when it is turned to another angle about its own middle: a drawing in a map's coordinates has its
     * origin thousands of kilometres away, and turned about that it goes out of the picture (G697).
     * @param {any} item @param {any} src sourceOf's @param {number} rotation degrees @returns {number[]}
     */
    function originTurned(item, src, rotation) {
      const b = src.kind === 'dxf' ? src.bounds : [0, 0, src.size[0], src.size[1]]; const middle = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const [was, now] = [transformOf(item).to(middle), transformOf(Object.assign({}, item, { rotation })).to(middle)];
      return [0, 1].map((i) => Math.round((item.origin[i] + was[i] - now[i]) * 1e4) / 1e4);
    }
    /**
     * Where an underlay lies in the storey's plane before it is placed: its own bounds through the item's placement, as [minX,
     * minY, maxX, maxY]. @param {any} item @param {any} src
     */
    function extentOf(item, src) {
      const tr = transformOf(item);
      const b = src.kind === 'dxf' ? src.bounds : [0, 0, src.size[0], src.size[1]];
      const pts = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(tr.to);
      return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    }

    return { settle, retake, FORM, UNITS, DXF_UNITS, KINDS, PDF_DPI, normalize, itemsOf, read, readAway, write, hold, change, candidates, filesOf, transformOf, twoPoint, oneLength, straightened, keyOf, sourceOf, bytesOf, bitmapOf, pdfPage, geometryOf, extentOf, originTurned, forget };
  });
})();
