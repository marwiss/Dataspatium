// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan sheet's background picture (PLAN 26 e): the rasters shown over the plan in Bearbeta (ui/viz/map-overlays.backgroundOf),
 * whose previews lie in Web Mercator, warped onto the sheet's frame in the plan's grid and toned down in grey, so the plan reads
 * above it. The sheet names it as no base map, with its sources (viz/plan-sheet). Nothing is fetched here: the pictures are the
 * datasets' own and, when the person chose it, the plan map's background map read once by io/export-kinds (F519 a).
 * The work goes in slices so the main thread is never held for long.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-backdrop', ['data/geo'], (geo) => {
    /** Pixels per inch on the paper, and the most pixels a picture gets (a large sheet gets fewer per inch). */
    const DPI = 120;
    const MAX_PIXELS = 6e6;
    /** Pixels between the points that are projected exactly; the ones between are interpolated. */
    const STEP = 16;
    /** How much of the picture's darkness is kept: 0.35 leaves black a light grey. */
    const FADE = 0.35;
    /** Milliseconds of work between pauses. */
    const SLICE_MS = 25;
    const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

    /**
     * A grey PNG of the sources over the sheet's frame, or null when none of them reaches it.
     * @param {{grid: number, cx: number, cy: number, scale: number, frame: {x: number, y: number, w: number, h: number}}} view the
     *   sheet's `view` (viz/plan-sheet.build)
     * @param {Array<{blob: Blob, bounds: number[][]}>} pictures previews in Web Mercator with their corners [[n, w], [s, e]] in degrees,
     *   the last on top
     * @param {{dpi?: number, maxPixels?: number}} [options]
     * @returns {Promise<{href: string, width: number, height: number, used: number[]}|null>} the PNG as a data URL, its size in pixels
     *   and the pictures that reach the frame (their indexes)
     */
    async function make(view, pictures, options = {}) {
      const { frame, scale, cx, cy, grid } = view;
      const perMm = (options.dpi || DPI) / 25.4;
      let W = Math.max(1, Math.round(frame.w * perMm)); let H = Math.max(1, Math.round(frame.h * perMm));
      const most = options.maxPixels || MAX_PIXELS;
      if (W * H > most) { const k = Math.sqrt(most / (W * H)); W = Math.max(1, Math.floor(W * k)); H = Math.max(1, Math.floor(H * k)); }
      // The exact places in Web Mercator of a coarse lattice over the frame.
      const gw = Math.ceil(W / STEP) + 1; const gh = Math.ceil(H / STEP) + 1;
      const mx = new Float64Array(gw * gh); const my = new Float64Array(gw * gh);
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const x = cx + ((Math.min(i * STEP, W) / W - 0.5) * frame.w * scale) / 1000;
          const y = cy - ((Math.min(j * STEP, H) / H - 0.5) * frame.h * scale) / 1000;
          const ll = geo.toWgs84({ type: 'Point', coordinates: [x, y] }, 'EPSG:' + grid);
          const m = ll && ll.coordinates ? geo.fromWgs84(ll.coordinates[0], ll.coordinates[1], 3857) : null;
          if (!m) return null;
          mx[j * gw + i] = m[0]; my[j * gw + i] = m[1];
        }
      }
      const fx = Math.min(...mx); const fX = Math.max(...mx); const fy = Math.min(...my); const fY = Math.max(...my);
      const out = new Uint8ClampedArray(W * H * 4);
      const used = [];
      let start = performance.now();
      for (const [index, pic] of pictures.entries()) {
        const b = pic && pic.bounds;
        if (!b || b.length !== 2) continue;
        const [[n, w], [s, e]] = b;
        const lo = geo.fromWgs84(w, s, 3857); const hi = geo.fromWgs84(e, n, 3857);
        if (!lo || !hi || hi[0] <= lo[0] || hi[1] <= lo[1]) continue;
        if (hi[0] < fx || lo[0] > fX || hi[1] < fy || lo[1] > fY) continue;
        const src = await pixelsOf(pic.blob);
        if (!src) continue;
        const sw = src.width; const sh = src.height; const sd = src.data;
        let drawn = false;
        const kx = sw / (hi[0] - lo[0]); const ky = sh / (hi[1] - lo[1]);
        for (let py = 0; py < H; py++) {
          const gy = py / STEP; const j = Math.min(Math.floor(gy), gh - 2); const ty = gy - j;
          for (let px = 0; px < W; px++) {
            const gx = px / STEP; const i = Math.min(Math.floor(gx), gw - 2); const tx = gx - i;
            const a = j * gw + i;
            const X = (mx[a] * (1 - tx) + mx[a + 1] * tx) * (1 - ty) + (mx[a + gw] * (1 - tx) + mx[a + gw + 1] * tx) * ty;
            const Y = (my[a] * (1 - tx) + my[a + 1] * tx) * (1 - ty) + (my[a + gw] * (1 - tx) + my[a + gw + 1] * tx) * ty;
            const u = Math.floor((X - lo[0]) * kx); const v = Math.floor((hi[1] - Y) * ky);
            if (u < 0 || v < 0 || u >= sw || v >= sh) continue;
            const k = (v * sw + u) * 4;
            const alpha = sd[k + 3];
            if (!alpha) continue;
            const lum = 0.299 * sd[k] + 0.587 * sd[k + 1] + 0.114 * sd[k + 2];
            const g = 255 - (255 - lum) * FADE;
            const o = (py * W + px) * 4;
            out[o] = g; out[o + 1] = g; out[o + 2] = g; out[o + 3] = alpha;
            drawn = true;
          }
          if (performance.now() - start > SLICE_MS) { await pause(); start = performance.now(); }
        }
        if (drawn) used.push(index);
      }
      if (!used.length) return null;
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
      ctx.putImageData(new ImageData(out, W, H), 0, 0);
      const blob = await new Promise((resolve, reject) => canvas.toBlob((x) => (x ? resolve(x) : reject(new Error('png'))), 'image/png'));
      const href = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
      return { href, width: W, height: H, used };
    }

    /** A picture's pixels (RGBA), or null when it cannot be read. @param {Blob} blob */
    async function pixelsOf(blob) {
      try {
        const bmp = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width; canvas.height = bmp.height;
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        ctx.drawImage(bmp, 0, 0);
        if (bmp.close) bmp.close();
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      } catch (err) {
        D.log('plan-backdrop', err);
        return null;
      }
    }

    /**
     * The lines that name a background's sources on the sheet: each dataset with its attribution, licence and date, as plain text.
     * @param {Array<{name: string, attribution?: string, license?: string, date?: string}>} sources
     */
    function aboutOf(sources) {
      return sources.map((s) => {
        const credit = [s.attribution, s.license].filter(Boolean).join(', ');
        return [String(s.name || ''), credit, s.date].filter(Boolean).join(', ');
      }).filter(Boolean);
    }

    return { DPI, MAX_PIXELS, FADE, make, aboutOf };
  });
})();
