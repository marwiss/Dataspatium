// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older plan's map sheet, a picture or a page of a PDF, put in its place with control points (P-1055): points pointed out on the
 * sheet and the same points on the map, and the transformation that carries the one onto the other by least squares.
 *
 * Two transformations: `helmert` (scale, rotation and shift; two points, three for an error) and `affine` (also a scale of its own
 * each way, for paper that has shrunk more one way; three points, four for an error). Bending ones are left out: they go through
 * every point and hide a wrong one. The error is told per point and as the mean error on the ground (the square root of the squared
 * residuals over the redundancy), with how large a pixel and a line 1 mm wide are, and the scale the points give against the one
 * the map states.
 *
 * `uncertainty` is the app's own estimate from the mean error and half the width of a drawn line. It is not the calculation of any
 * handbook and must not be called one.
 *
 * Points on the sheet are pixels from its upper left corner with v downwards; points on the map are metres in the plan's own grid.
 * The sheet rewritten to the map's grid becomes a raster dataset (data/raster `fromView`) which is shown under the plan as any other.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-scan', ['data/geo', 'data/datasets', 'data/underlays', 'data/plan-work', 'engines/picture-grid', 'platform/turns'], (geo, datasets, underlays, work, grid, turns) => {
    /** The longest side a sheet is read at and the placed picture is drawn at, in pixels. */
    const SIDE = 5000; const OUT = 4096;
    /** The bytes of pixels read or written in one turn on the main thread: a few milliseconds' work (P-1222). */
    const STRIP = 4e6;
    /** A PDF page is read at this resolution unless that is over SIDE. */
    const DPI = 300;
    /** The fewest points per transformation; one more gives an error. */
    const LEAST = Object.freeze({ helmert: 2, affine: 3 });
    /** The deviation from the stated scale that is told, and the width of a drawn line on the paper in metres. */
    const SCALE_OFF = 0.01; const LINE = 0.001;
    const finite = (...v) => v.every((x) => typeof x === 'number' && Number.isFinite(x));
    const round = (v, d) => Math.round(v * d) / d;

    /** Where a pixel lies on the map. @param {number[]} m @param {number} u @param {number} v */
    const forward = (m, u, v) => [m[0] * u + m[1] * v + m[2], m[3] * u + m[4] * v + m[5]];
    /** The function from the map back to the sheet's pixels. @param {number[]} m */
    function backward(m) {
      const det = m[0] * m[4] - m[1] * m[3];
      return (e, n) => { const x = e - m[2]; const y = n - m[5]; return [(m[4] * x - m[1] * y) / det, (m[0] * y - m[3] * x) / det]; };
    }
    /** The least squares transformation of whole pairs, or null when they do not determine one. @param {any[]} ps @param {'helmert'|'affine'} kind */
    function solve(ps, kind) {
      const k = ps.length;
      if (k < LEAST[kind]) return null;
      const mean = (key) => ps.reduce((s, p) => s + p[key], 0) / k;
      const [mu, mv, me, mn] = [mean('u'), mean('v'), mean('e'), mean('n')];
      let uu = 0; let vv = 0; let uv = 0; let ue = 0; let ve = 0; let un = 0; let vn = 0;
      for (const p of ps) { const u = p.u - mu; const v = p.v - mv; const e = p.e - me; const n = p.n - mn; uu += u * u; vv += v * v; uv += u * v; ue += u * e; ve += v * e; un += u * n; vn += v * n; }
      let a; let b; let c; let d;
      if (kind === 'helmert') {
        // E = a·u + b·v, N = b·u − a·v (v points down on the sheet and north points up on the map).
        const q = uu + vv; if (!(q > 1)) return null;
        a = (ue - vn) / q; b = (ve + un) / q; c = b; d = -a;
      } else {
        const det = uu * vv - uv * uv;
        // Points on one line say nothing of the scale across it.
        if (!(det > 1e-4 * (uu + vv) * (uu + vv) / 4)) return null;
        a = (ue * vv - ve * uv) / det; b = (ve * uu - ue * uv) / det; c = (un * vv - vn * uv) / det; d = (vn * uu - un * uv) / det;
      }
      if (!(Math.abs(a * d - b * c) > 1e-12)) return null;
      return [a, b, me - a * mu - b * mv, c, d, mn - c * mu - d * mv];
    }
    const offOf = (m, p) => { const q = forward(m, p.u, p.v); return Math.hypot(q[0] - p.e, q[1] - p.n); };
    /** The mean error (one coordinate pair's, on the ground) of points under a transformation; null without redundancy. */
    function sigmaOf(m, ps, kind) {
      const free = 2 * ps.length - (kind === 'helmert' ? 4 : 6);
      return free > 0 ? Math.sqrt(ps.reduce((s, p) => s + offOf(m, p) ** 2, 0) / free) : null;
    }
    /**
     * The transformation and its errors. A pair that is `out` takes no part, and gets the distance it is off by.
     * @param {Array<{u: number, v: number, e: number, n: number, out?: boolean}>} pairs @param {'helmert'|'affine'} [kind]
     * @returns {{ok: false, reason: 'few'|'same'|'mirrored', least: number}|{ok: true, kind: string, least: number, m: number[], used: number, off: Array<number|null>, sigma: number|null, most: number, pixel: number, scales: number[], rotation: number, suspect: number}}
     */
    function fit(pairs, kind = 'helmert') {
      const whole = (p) => !!p && finite(p.u, p.v, p.e, p.n); const list = pairs || [];
      const used = list.filter((p) => whole(p) && !p.out);
      if (used.length < LEAST[kind]) return { ok: false, reason: 'few', least: LEAST[kind] };
      const m = solve(used, kind);
      if (!m) return { ok: false, reason: 'same', least: LEAST[kind] };
      if (m[0] * m[4] - m[1] * m[3] > 0) return { ok: false, reason: 'mirrored', least: LEAST[kind] };
      const sigma = sigmaOf(m, used, kind); const pixel = Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3]));
      const scales = [Math.hypot(m[0], m[3]), Math.hypot(m[1], m[4])];
      // One point far off bends the others with it: the one without which the rest agree much better is the one to look at.
      let suspect = -1; let best = Infinity;
      if (sigma !== null && used.length >= LEAST[kind] + 2) {
        for (const p of used) {
          const rest = used.filter((x) => x !== p); const mm = solve(rest, kind); if (!mm) continue;
          const s = Math.max(sigmaOf(mm, rest, kind) || 0, pixel);
          if (s < best && sigma > 2 * s && offOf(mm, p) > 4 * s) { best = s; suspect = list.indexOf(p); }
        }
      }
      return { ok: true, least: LEAST[kind], kind, m, used: used.length, off: list.map((p) => (whole(p) ? offOf(m, p) : null)), sigma, most: Math.max(...used.map((p) => offOf(m, p))), pixel, scales, rotation: Math.atan2(m[3], m[0]) * 180 / Math.PI, suspect };
    }
    /**
     * The scale the points give the map (1:`scale`), against the one it states. @param {any} f from fit @param {number|null} dpi the
     * sheet's pixels per inch of paper @param {number|null} [stated] @returns {{scale: number, off: number|null, wrong: boolean}|null} null without the resolution
     */
    function scaleOf(f, dpi, stated) {
      if (!f || !f.ok || !(Number(dpi) > 0)) return null;
      const scale = f.pixel / (0.0254 / Number(dpi)); const off = Number(stated) > 0 ? scale / Number(stated) - 1 : null;
      return { scale, off, wrong: off !== null && Math.abs(off) > SCALE_OFF };
    }
    /** How wide a line of 1 mm on the paper is on the ground, in metres. @param {number} stated the map's scale number */
    const lineWidth = (stated) => (Number(stated) > 0 ? LINE * Number(stated) : null);
    /** The app's own estimate of how sure a boundary drawn from the sheet lies, in metres to the nearest decimetre up; null without an error. @param {any} f @param {number|null} stated */
    function uncertainty(f, stated) {
      if (!f || !f.ok || f.sigma === null) return null;
      return Math.max(0.1, Math.ceil(round(Math.hypot(f.sigma, (lineWidth(Number(stated)) || 0) / 2, f.pixel / 2) * 10, 1e6)) / 10);
    }

    /**
     * A point of another system in the plan's grid; null when the app cannot convert it. @param {number} e @param {number} n
     * @param {number|{lon0: number, k0: number, falseE: number, falseN: number}} from an EPSG code, or a system of a municipality's own (data/local-grids) @param {number} to an EPSG code
     */
    function convert(e, n, from, to) {
      if (!finite(e, n)) return null;
      if (from === to) return [e, n];
      const g = typeof from === 'object' ? { coordinates: geo.tmToWgs84(e, n, from) } : geo.toWgs84({ type: 'Point', coordinates: [e, n] }, 'EPSG:' + from);
      return g && finite(g.coordinates[0], g.coordinates[1]) && Math.abs(g.coordinates[1]) <= 90 ? geo.fromWgs84(g.coordinates[0], g.coordinates[1], to) : null;
    }

    /** The sheets of the workspace: pictures and PDF documents. @param {any[]} list the store's datasets */
    const candidates = (list) => underlays.candidates(list).filter((c) => c.kind !== 'dxf');
    /** The longest side of a picture's preview, as io/importers/images makes it: a sheet of this size without its original has lost its own. */
    const PREVIEW = 1600;
    /** A picture made smaller in a worker of its own; the picture given is used up. @param {ImageBitmap} image @param {number} width @param {number} height @returns {Promise<ImageBitmap>} */
    function smaller(image, width, height) {
      return new Promise((resolve, reject) => {
        const source = 'self.onmessage = function (ev) { var d = ev.data; try { var c = new OffscreenCanvas(d.width, d.height); var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(d.image, 0, 0, d.width, d.height); d.image.close(); var b = c.transferToImageBitmap(); self.postMessage({ ok: true, image: b }, [b]); } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); } };';
        const worker = D.workers.create({ namespace: 'plan-scan', source, name: 'plan-scan-size', net: 'none' }); const end = (fn, value) => { worker.terminate(); fn(value); };
        worker.onmessage = (ev) => { const r = ev.data; if (!r || r.ok === undefined) return; if (r.ok) end(resolve, r.image); else end(reject, new Error(r.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage({ image, width, height }, [image]);
      });
    }
    /** A sheet's picture at most SIDE pixels, as the browser has it, and the pixels per inch of its paper (known for a PDF page only). @param {any} item @returns {Promise<{image: any, width: number, height: number, dpi: number|null, small?: boolean}>} small: the original is not kept or cannot be shown, and what is read is the preview, made smaller */
    async function picture(item) {
      if (item.kind === 'pdf') {
        const got = await underlays.bytesOf(item, 'original'); const page = await underlays.pdfPage(got.bytes, item.page || 1, { dpi: DPI, max: SIDE });
        return { image: page.image, width: page.image.width, height: page.image.height, dpi: page.image.width / (page.size[0] / 72) };
      }
      let image = null; let small = false; let again = /** @type {() => Promise<any>} */ (async () => null);
      // The picture as it came; a form the browser cannot show (a TIFF) has a preview that it can.
      for (const which of ['original', 'preview']) {
        try { const got = await underlays.bytesOf(item, which); again = () => underlays.bitmapOf(got.bytes, got.type); image = await again(); small = which === 'preview' && Math.max(image.width, image.height) >= PREVIEW; break; } catch (err) { if (which === 'preview') throw err; }
      }
      const k = Math.min(1, SIDE / Math.max(image.width, image.height)); const width = Math.max(1, Math.round(image.width * k)); const height = Math.max(1, Math.round(image.height * k));
      if (k < 1 && image.close && typeof OffscreenCanvas === 'function') { try { image = await smaller(image, width, height); } catch (err) { D.log('plan-scan', err); image = await again(); } }
      if (image.width === width && image.height === height) return { image, width, height, dpi: null, small };
      const c = document.createElement('canvas'); c.width = width; c.height = height; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, width, height); if (image.close) image.close();
      return { image: c, width, height, dpi: null, small };
    }
    /**
     * A sheet's picture: a canvas of at most SIDE pixels, and the pixels per inch of its paper (known for a PDF page only).
     * @param {{dataset: string, kind: string, file?: string, page?: number}} item @returns {Promise<{canvas: HTMLCanvasElement, dpi: number|null, small: boolean}>}
     */
    async function sheet(item) {
      const got = await picture(item); if (got.image.getContext) return { canvas: got.image, dpi: got.dpi, small: !!got.small };
      const canvas = document.createElement('canvas'); canvas.width = got.width; canvas.height = got.height; /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(got.image, 0, 0);
      if (got.image.close) got.image.close();
      return { canvas, dpi: got.dpi, small: !!got.small };
    }
    /** The pixels of a canvas or a picture, a strip at a time so that the page can answer between them. @param {any} image @param {number} w @param {number} h @param {AbortSignal} [signal] @returns {Promise<Uint8ClampedArray>} */
    async function pixels(image, w, h, signal) {
      const rows = Math.max(1, Math.floor(STRIP / (4 * w))); const own = !image.getContext; const c = own ? document.createElement('canvas') : image; if (own) { c.width = w; c.height = Math.min(rows, h); }
      const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', own ? { willReadFrequently: true } : undefined)); const out = new Uint8ClampedArray(4 * w * h);
      for (let y = 0; y < h; y += rows) {
        if (signal && signal.aborted) throw new DOMException('stopped', 'AbortError');
        const n = Math.min(rows, h - y); if (own) { g.clearRect(0, 0, w, n); g.drawImage(image, 0, y, w, n, 0, 0, w, n); }
        out.set(g.getImageData(0, own ? 0 : y, w, n).data, 4 * w * y); await turns.next();
      }
      return out;
    }
    /** A sheet's pixels, for the search in it. @param {any} item @param {AbortSignal} [signal] @returns {Promise<{rgba: Uint8ClampedArray, width: number, height: number, dpi: number|null, small: boolean}>} small as `picture` */
    async function read(item, signal) {
      const { image, width, height, dpi, small } = await picture(item);
      try { return { rgba: await pixels(image, width, height, signal), width, height, dpi, small: !!small }; } finally { if (image.close) image.close(); else image.width = 0; }
    }

    /** The warp of engines/picture-grid in a worker of its own. */
    function warped(rgba, width, height, spec) {
      return new Promise((resolve, reject) => {
        const source = grid.source + 'self.onmessage = function (ev) { var d = ev.data; try { var r = warp(new Uint8ClampedArray(d.rgba), d.width, d.height, d.spec); self.postMessage({ ok: true, pixels: r.pixels.buffer, empty: r.empty }, [r.pixels.buffer]); } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); } };';
        const worker = D.workers.create({ namespace: 'plan-scan', source, name: 'plan-scan', net: 'none' });
        const end = (fn, value) => { worker.terminate(); fn(value); };
        worker.onmessage = (ev) => { const r = ev.data; if (!r || r.ok === undefined) return; if (r.ok) end(resolve, r); else end(reject, new Error(r.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage({ rgba, width, height, spec }, [rgba]);
      });
    }
    /**
     * The sheet rewritten to Web Mercator, as the map's rasters are: a picture with its corners; transparent outside the sheet.
     * @param {HTMLCanvasElement} canvas @param {any} f from fit @param {number} crs the plan's grid (an EPSG code)
     */
    async function place(canvas, f, crs) {
      const raster = await D.ensure(['raster'], () => D.require('data/raster'));
      const [w, h] = [canvas.width, canvas.height]; const back = backward(f.m);
      const g = geo.toWgs84({ type: 'MultiPoint', coordinates: [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => forward(f.m, u, v)) }, 'EPSG:' + crs);
      if (!g) throw new Error(D.t('planscan.err.crs'));
      const lon = g.coordinates.map((c) => c[0]); const lat = g.coordinates.map((c) => c[1]);
      const out = raster.webGrid([[Math.max(...lat), Math.min(...lon)], [Math.min(...lat), Math.max(...lon)]], f.pixel, OUT);
      if (!out) throw new Error(D.t('planscan.err.crs'));
      const spec = raster.controlPoints(out, (x, y) => { const p = /** @type {number[]} */ (geo.fromWgs84(x, y, crs)); const q = back(p[0], p[1]); return [q[0], -q[1]]; }, { minX: 0, maxY: 0, r: 1 });
      const done = await warped((await pixels(canvas, w, h)).buffer, w, h, spec);
      const c = document.createElement('canvas'); c.width = out.W; c.height = out.H;
      const g2 = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); const rows = Math.max(1, Math.floor(STRIP / (4 * out.W)));
      for (let y = 0; y < out.H; y += rows) { const n = Math.min(rows, out.H - y); g2.putImageData(new ImageData(new Uint8ClampedArray(done.pixels, 4 * out.W * y, 4 * out.W * n), out.W, n), 0, y); await turns.next(); }
      const blob = await new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/webp', 0.9));
      c.width = 0;
      return { blob, grid: 3857, bounds: out.bounds, width: out.W, height: out.H, resolution: f.pixel };
    }
    /** The key of a sheet among the plan's. @param {any} s */
    const keyOf = (s) => [s.dataset, s.file || '', s.kind === 'pdf' ? s.page || 1 : ''].join('|');
    /**
     * The sheet placed kept with the plan: the raster it became (the one from before goes to the trash), the points and the errors
     * in the plan's notes, and how the plan's boundaries get their positions among its facts, unless the person has said something else.
     * @param {string} planId @param {any} item the sheet with `pairs`, `transform`, `scale` and `dpi`, and `small` when only its reduced copy was there @param {HTMLCanvasElement} canvas @param {any} f @param {number} crs
     * @returns {Promise<{raster: any, was: string, uncertainty: number|null, facts: boolean}>}
     */
    async function keep(planId, item, canvas, f, crs) {
      if (!f || !f.ok) throw new Error(D.t('planscan.err.few', { n: LEAST[item.transform] || 2 }));
      const raster = await D.ensure(['raster'], () => D.require('data/raster'));
      const made = await place(canvas, f, crs); const plan = /** @type {any} */ (await datasets.get(planId)); const from = await datasets.get(item.dataset);
      const name = D.t('planscan.raster.name', { name: plan ? plan.name : '' });
      const ds = await raster.fromView(made, { preset: null, name, fileName: 'plankarta.' + (/webp/.test(made.blob.type) ? 'webp' : 'png'), attribution: D.t('planscan.raster.credit', { name: from ? from.name : '' }), source: { kind: 'plan-scan', table: from ? from.name : '', beside: true } });
      const off = uncertainty(f, item.scale); const notes = await work.read(planId); const key = keyOf(item);
      const before = notes.scans.find((s) => keyOf(s) === key); const was = before && before.raster ? String(before.raster) : '';
      const kept = Object.assign({ dataset: item.dataset, kind: item.kind }, item.file ? { file: item.file } : {}, item.kind === 'pdf' ? { page: item.page || 1 } : {}, {
        width: canvas.width, height: canvas.height, crs, transform: f.kind, scale: Number(item.scale) > 0 ? Number(item.scale) : null, dpi: Number(item.dpi) > 0 ? round(Number(item.dpi), 100) : null,
        pairs: item.pairs.map((p) => Object.assign({ u: round(p.u, 100), v: round(p.v, 100), e: round(p.e, 1000), n: round(p.n, 1000) }, p.out ? { out: true } : {})),
        used: f.used, sigma: f.sigma === null ? null : round(f.sigma, 1000), most: round(f.most, 1000), pixel: round(f.pixel, 1e4), ...(item.small ? { small: true } : {}), uncertainty: off, raster: ds.id, day: D.require('ui/i18n').formatDate(),
      });
      await work.write(planId, (/** @type {any} */ now) => ({ scans: now.scans.filter((s) => keyOf(s) !== key).concat([kept]), drafts: Object.fromEntries(Object.entries(now.drafts).filter((e) => e[0] !== key)) }));
      const info = (await datasets.ensureOpen(planId)).meta.plan || {}; const said = info.lagesbestamning;
      const facts = !said || said.metod === 'skannad';
      if (facts) {
        // Several sheets: the plan is no surer than its worst one.
        const sure = notes.scans.filter((s) => keyOf(s) !== key && s.uncertainty > 0).map((s) => Number(s.uncertainty)).concat(off ? [off] : []);
        await D.require('data/plan-edit').setFacts(planId, { lagesbestamning: Object.assign({ metod: 'skannad', dag: kept.day }, kept.scale ? { kartskala: String(kept.scale) } : {}, sure.length ? { osakerhet: String(Math.max(...sure)) } : {},
          { transformation: [{ fransystem: 'egendefinierat', typAvSamband: 'tillfälligt' }] }) });
      }
      if (was && was !== ds.id && (await datasets.get(was))) await datasets.trash([was]);
      return { raster: ds, was, uncertainty: off, facts };
    }
    /** The points kept for a sheet, on the picture as it is read now. @param {any} kept @param {{width: number, height: number}} canvas */
    function pairsOf(kept, canvas) {
      const kx = kept && kept.width > 0 ? canvas.width / kept.width : 1; const ky = kept && kept.height > 0 ? canvas.height / kept.height : 1;
      return ((kept && kept.pairs) || []).map((p) => Object.assign({}, p, { u: p.u * kx, v: p.v * ky }));
    }

    return { SIDE, LEAST, SCALE_OFF, forward, backward, fit, scaleOf, lineWidth, uncertainty, convert, candidates, sheet, read, pixels, place, keep, keyOf, pairsOf };
  });
})();
