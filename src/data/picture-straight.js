// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A picture taken askew made straight by four corners (P-2999): the frame of a drawing, its paper or the outer walls of a building, pointed
 * out in the photo, become a rectangle again. The sides' proportion comes from the perspective itself, with the middle of the picture
 * as the middle of the lens, so nothing needs to be known of the sheet. What lies round the four corners comes along, at most half the
 * rectangle on each side. The corners are kept as shares of the picture ([0, 0] its upper left corner, y down), so they hold for the
 * original and its preview alike; the picture itself is never changed.
 *
 * `dataspatiumPictureStraight` is a standalone function without outer references, run in a worker of its own (`straighten`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumPictureStraight() {
    'use strict';
    /** How much round the rectangle comes along, in its sides, and the longest side of what comes out. */
    const ROUND = 0.5; const SIDE = 5000;
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const areaOf = (q) => q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + p[0] * n[1] - n[0] * p[1]; }, 0) / 2;
    const through = (m, p) => { const w = m[6] * p[0] + m[7] * p[1] + m[8]; return [(m[0] * p[0] + m[1] * p[1] + m[2]) / w, (m[3] * p[0] + m[4] * p[1] + m[5]) / w, w]; };
    /** The perspective from the unit square (0,0 1,0 1,1 0,1) to four places, row by row. */
    function lay(q) {
      const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q; const a1 = x1 - x2; const a2 = x3 - x2; const sx = x0 - x1 + x2 - x3; const b1 = y1 - y2; const b2 = y3 - y2; const sy = y0 - y1 + y2 - y3; const d = a1 * b2 - a2 * b1;
      const g = (sx * b2 - a2 * sy) / d; const k = (a1 * sy - sx * b1) / d; return [x1 - x0 + g * x1, x3 - x0 + k * x3, x0, y1 - y0 + g * y1, y3 - y0 + k * y3, y0, g, k, 1];
    }
    const inverse = (m) => [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4], m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5], m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]];
    /** Four points in whatever order as the corners of the rectangle: clockwise, from the upper left. Null when they are no four corners. @param {number[][]} points shares */
    function ordered(points) {
      if (!Array.isArray(points) || points.length !== 4 || points.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every((v) => Number.isFinite(v) && v >= -0.5 && v <= 1.5))) return null;
      const mid = [0, 1].map((i) => points.reduce((s, p) => s + p[i], 0) / 4); const round = points.slice().sort((a, b) => Math.atan2(a[1] - mid[1], a[0] - mid[0]) - Math.atan2(b[1] - mid[1], b[0] - mid[0]));
      let first = 0; round.forEach((p, i) => { if (p[0] + p[1] < round[first][0] + round[first][1]) first = i; }); const q = round.slice(first).concat(round.slice(0, first));
      // Every corner turns the same way, and none of them is nearly on a line between two others.
      const turns = q.map((p, i) => { const [a, b] = [q[(i + 3) % 4], q[(i + 1) % 4]]; const [u, v] = [[p[0] - a[0], p[1] - a[1]], [b[0] - p[0], b[1] - p[1]]]; const l = Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]); return l > 0 ? (u[0] * v[1] - u[1] * v[0]) / l : 0; });
      return turns.every((x) => x > 0.2) && areaOf(q) > 0.005 ? q : null;
    }
    /** The rectangle's width by its height, out of the four corners in pixels. */
    function shapeOf(q, w, h) {
      const [a, b, c, d] = q.map((p) => [p[0] - w / 2, p[1] - h / 2, 1]); const long = Math.max(w, h);
      const m = cross(a, c); const n2 = b.map((v, i) => v * dot(m, d) / dot(cross(b, c), d) - a[i]); const n3 = d.map((v, i) => v * dot(m, b) / dot(cross(d, c), b) - a[i]);
      // The lens, where the perspective tells it, which takes a tilt both ways; else a phone's, about a 27 mm one.
      const usual = 0.75 * long; const tilt = (n) => Math.abs(n[2]) * usual / (Math.hypot(n[0], n[1]) || 1); const own = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]); const f2 = Math.min(tilt(n2), tilt(n3)) > 0.05 && own > 0 ? Math.min(9, Math.max(0.36, own / long / long)) * long * long : usual * usual;
      const size = (n) => Math.sqrt((n[0] * n[0] + n[1] * n[1]) / f2 + n[2] * n[2]); return size(n2) / size(n3);
    }
    /**
     * How the straight picture is made of one w × h pixels large: its size, the way from its pixels to the picture's, and where the rectangle is in it.
     * @param {number[][]} corners shares, as `ordered` has them @param {number} w @param {number} h @param {number} [side]
     * @returns {{width: number, height: number, back: number[], rectangle: number[]}} rectangle: [left, top, right, bottom] in the straight picture's pixels
     */
    function plan(corners, w, h, side = SIDE) {
      const q = corners.map((p) => [p[0] * w, p[1] * h]); const shape = shapeOf(q, w, h); const area = areaOf(q); const [rw, rh] = [Math.sqrt(area * shape), Math.sqrt(area / shape)]; const m = lay(q); const to = inverse(m); const sign = Math.sign(through(to, q[0])[2]) || 1;
      // The picture's own corners in the rectangle's shares: one beyond the horizon is endlessly far away.
      const far = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i <= 40; i++) for (const p of [[w * i / 40, 0], [w * i / 40, h], [0, h * i / 40], [w, h * i / 40]]) { const z = through(to, p); if (z[2] * sign <= 1e-9) continue; for (const k of [0, 1]) { far[k] = Math.min(far[k], z[k]); far[k + 2] = Math.max(far[k + 2], z[k]); } }
      const box = [Math.max(-ROUND, Math.min(0, far[0])), Math.max(-ROUND, Math.min(0, far[1])), Math.min(1 + ROUND, Math.max(1, far[2])), Math.min(1 + ROUND, Math.max(1, far[3]))];
      const k = Math.min(1, side / Math.max((box[2] - box[0]) * rw, (box[3] - box[1]) * rh)); const [width, height] = [Math.max(1, Math.round((box[2] - box[0]) * rw * k)), Math.max(1, Math.round((box[3] - box[1]) * rh * k))];
      const [sx, sy] = [(box[2] - box[0]) / width, (box[3] - box[1]) / height]; const back = [m[0] * sx, m[1] * sy, m[0] * box[0] + m[1] * box[1] + m[2], m[3] * sx, m[4] * sy, m[3] * box[0] + m[4] * box[1] + m[5], m[6] * sx, m[7] * sy, m[6] * box[0] + m[7] * box[1] + 1];
      return { width, height, back, rectangle: [-box[0] / sx, -box[1] / sy, (1 - box[0]) / sx, (1 - box[1]) / sy] };
    }
    /** The straight picture. @param {{rgba: Uint8ClampedArray, width: number, height: number, corners: number[][]}} o */
    function straightened(o) {
      const { rgba, width: w, height: h } = o; const at = plan(o.corners, w, h); const [a, b, c, d, e, f, g, k, l] = at.back; const out = new Uint8ClampedArray(at.width * at.height * 4);
      for (let y = 0; y < at.height; y++) for (let x = 0; x < at.width; x++) {
        const [i, j] = [x + 0.5, y + 0.5]; const z = g * i + k * j + l; const u = Math.min(w - 1.001, Math.max(0, (a * i + b * j + c) / z - 0.5)); const v = Math.min(h - 1.001, Math.max(0, (d * i + e * j + f) / z - 0.5));
        const x0 = u | 0; const y0 = v | 0; const p = u - x0; const q = v - y0; const s = (y0 * w + x0) * 4; const under = y0 + 1 < h ? w * 4 : 0; const beside = x0 + 1 < w ? 4 : 0; const to = (y * at.width + x) * 4;
        for (let n = 0; n < 3; n++) out[to + n] = (rgba[s + n] * (1 - p) + rgba[s + beside + n] * p) * (1 - q) + (rgba[s + under + n] * (1 - p) + rgba[s + under + beside + n] * p) * q;
        out[to + 3] = 255;
      }
      return { rgba: out, width: at.width, height: at.height };
    }
    return { ordered, plan, straightened, through, inverse };
  }

  D.define('data/picture-straight', [], () => {
    const kernel = dataspatiumPictureStraight(); const SIDE = 5000;
    /** Shares as they are kept: four corners in order, or null. @param {any} corners */
    const cornersOf = (corners) => { const q = kernel.ordered(corners); return q && q.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)); };
    /** A picture's pixels made straight, as a canvas. @param {any} image a canvas or a bitmap @param {number[][]} corners @returns {Promise<HTMLCanvasElement>} */
    async function straighten(image, corners) {
      const k = Math.min(1, SIDE / Math.max(image.width, image.height)); const [w, h] = [Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))]; const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true })); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, w, h); const rgba = g.getImageData(0, 0, w, h).data; canvas.width = 0;
      const got = await new Promise((resolve, reject) => {
        const source = dataspatiumPictureStraight.toString() + '\nself.onmessage = function (ev) { try { var r = dataspatiumPictureStraight().straightened(ev.data); self.postMessage({ ok: true, result: r }, [r.rgba.buffer]); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'picture-straight', source, name: 'picture-straight', net: 'none' }); const end = (fn, value) => { worker.terminate(); fn(value); };
        worker.onmessage = (ev) => { const m = ev.data; if (!m || m.ok === undefined) return; if (m.ok) end(resolve, m.result); else end(reject, new Error(m.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage({ rgba, width: w, height: h, corners }, [rgba.buffer]);
      });
      const out = document.createElement('canvas'); out.width = got.width; out.height = got.height; /** @type {CanvasRenderingContext2D} */ (out.getContext('2d')).putImageData(new ImageData(got.rgba, got.width, got.height), 0, 0);
      return out;
    }
    /**
     * Points between the picture as it came and the straight one, both with y up from the lower left corner as an underlay has them.
     * @param {number[][]|undefined|null} corners @param {number[]} size the picture's as it came @returns {{size: number[], to: (p: number[]) => number[], from: (p: number[]) => number[]}}
     */
    function between(corners, size) {
      if (!corners) return { size, to: (p) => p, from: (p) => p }; const [w, h] = size; const at = kernel.plan(corners, w, h); const forth = kernel.inverse(at.back);
      return { size: [at.width, at.height], to: (p) => { const q = kernel.through(forth, [p[0], h - p[1]]); return [q[0], at.height - q[1]]; }, from: (p) => { const q = kernel.through(at.back, [p[0], at.height - p[1]]); return [q[0], h - q[1]]; } };
    }
    return { cornersOf, straighten, between, kernel: dataspatiumPictureStraight };
  });
})();
