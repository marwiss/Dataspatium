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
 * `units` says what one is (`UNITS`: a DXF's from $INSUNITS when it gives them, else the person's choice; px at 96 per inch; pt at
 * 72 per inch), and `scale` multiplies after that (a picture or a page at 1:100 has 100). A point (u, v) of the underlay lies at
 * origin + R(rotation) · (u, v) · units · scale in the storey's plane, in metres, as the modelling tools' points (viz/ol-storey).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/underlays', ['data/datasets', 'data/dataset-files', 'data/model', 'data/dxf', 'data/kinds'], (datasets, dsFiles, model, dxf, kinds) => {
    /** The form of `_meta.underlays`. */
    const FORM = 'dataspatium-underlays/1';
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
      return Object.assign({ dataset: String(item.dataset), kind: item.kind }, item.file ? { file: String(item.file) } : {}, item.kind === 'pdf' ? { page: Math.max(1, Math.round(finite(item.page, 1))) } : {},
        { storey: String(item.storey || ''), origin, scale, rotation: finite(item.rotation, 0), units, opacity: Math.min(1, Math.max(0, finite(item.opacity, 0.6))), visible: item.visible !== false });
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
    /**
     * Keeps a model's underlays in its `_meta`, quietly: no log entry and no new `updatedAt`, so the view is not drawn again.
     * @param {string} id @param {any[]} items
     */
    async function write(id, items) {
      await datasets.updateMeta(id, { underlays: { form: FORM, items: (items || []).map(normalize).filter(Boolean) } }, { quiet: true });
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
      return {
        factor: f,
        to: (p) => [o[0] + f * (c * p[0] - s * p[1]), o[1] + f * (s * p[0] + c * p[1])],
        from: (q) => { const x = (q[0] - o[0]) / f; const y = (q[1] - o[1]) / f; return [c * x + s * y, -s * x + c * y]; },
      };
    }
    /**
     * The placement that puts two points of the underlay (its own coordinates) on two points of the storey's plane (metres): the
     * origin, the scale (after the units) and the rotation in degrees, as Bonsai's and BIMCraft's two-point calibration. Null when
     * the two points of either pair are the same.
     * @param {number[]} a1 @param {number[]} a2 the underlay's points @param {number[]} b1 @param {number[]} b2 where they go
     * @param {string} units the underlay's units @returns {{origin: number[], scale: number, rotation: number}|null}
     */
    function twoPoint(a1, a2, b1, b2, units) {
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
    /**
     * What an underlay shows, read once per dataset, file and page: a DXF drawing's lines (flat polylines in its own units) with
     * the units its $INSUNITS gives, or a raster with its size in its own units (a picture's pixels, a PDF page's points).
     * @param {any} item
     * @returns {Promise<{kind: 'dxf', lines: number[][], units: string, bounds: number[], cut: boolean}|{kind: 'image'|'pdf', image: any, size: number[], pages?: number}>}
     */
    function sourceOf(item) {
      const key = [item.dataset, item.kind, item.file || '', item.kind === 'pdf' ? item.page || 1 : ''].join('|');
      return keep(key, async () => {
        if (item.kind === 'dxf') {
          const got = await model.original(item.dataset);
          if (!got) throw new Error(D.t('model.err.nofile'));
          const out = await dxf.lines(new TextDecoder('utf-8').decode(got.bytes));
          const b = out.summary && out.summary.bounds;
          return { kind: 'dxf', lines: out.lines, units: UNITS[out.summary && out.summary.units] && DXF_UNITS.concat(['dm']).includes(out.summary.units) ? out.summary.units : '', bounds: Array.isArray(b) ? b : [0, 0, 1, 1], cut: !!out.cut };
        }
        const ds = await datasets.get(item.dataset);
        if (!ds) throw new Error(D.t('model.plan.underlays.gone'));
        const files = await filesOf(ds, item.kind);
        const file = files.find((f) => f.name === item.file) || files[0];
        if (!file) throw new Error(D.t('model.plan.underlays.nofile'));
        if (item.kind === 'image') {
          const got = await dsFiles.read(item.dataset, file.name, 'preview');
          if (!got) throw new Error(D.t('model.plan.underlays.nofile'));
          const image = await bitmapOf(got.bytes, got.type);
          return { kind: 'image', image, size: [image.width, image.height] };
        }
        const got = await dsFiles.read(item.dataset, file.name, 'original');
        if (!got) throw new Error(D.t('document.original.missing'));
        return pdfPage(got.bytes, item.page || 1);
      });
    }
    /** A PDF page drawn to a canvas at PDF_DPI (at most PDF_MAX pixels on its longest side), with its size in points. */
    async function pdfPage(bytes, pageNo) {
      const pdf = D.require('engines/pdf');
      const doc = await pdf.open(bytes);
      try {
        const n = Math.min(Math.max(1, pageNo), doc.numPages);
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(PDF_DPI / 72, PDF_MAX / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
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
     * @returns {{lines?: number[][][], corners?: number[][], image?: any}}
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
        return { lines };
      }
      const [w, hgt] = src.size;
      return { image: src.image, corners: [[0, 0], [w, 0], [w, hgt], [0, hgt]].map(tr.to) };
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

    return { FORM, UNITS, DXF_UNITS, KINDS, PDF_DPI, normalize, itemsOf, read, write, candidates, filesOf, transformOf, twoPoint, sourceOf, geometryOf, extentOf, forget };
  });
})();
