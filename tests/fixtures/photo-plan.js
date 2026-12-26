// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An invented evacuation plan drawn pixel by pixel, as a camera sees one on a wall (P-2999), for the tests of the reading and the
 * pictures of its boxes: thin grey double walls, light orange doors, blue fittings, red names, a thick purple way out, a warm lamp from
 * one side, and the sheet askew with one side further away.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/photo-plan-fixture', [], () => {
    /** Metres per pixel of the plan where it is not askew. */
    const PX = 0.0125;
    const GREY = [118, 112, 106]; const ORANGE = [226, 168, 104]; const LIGHT = [204, 178, 146]; const BLUE = [92, 142, 158]; const RED = [178, 72, 70]; const PURPLE = [138, 40, 110];

    /**
     * A photo of the plan. `corners` is where the sheet's four corners lie in it (from the upper left, clockwise), as shares of the picture. `hard`: a front of piers with
     * windows between, whose pale lines come in pieces, an outer wall whose outside is dashed and dotted, and a stair and a lift beside a wall.
     * @param {{w?: number, h?: number, corners?: number[][], ruler?: boolean, hard?: boolean, ink?: (c: number[]) => number[]}} [o]
     */
    function photo(o = {}) {
      const w = o.w || 1500; const h = o.h || 1100; const rgba = new Uint8ClampedArray(w * h * 4); let seed = 7; const ink = o.ink || ((c) => c);
      // A warm lamp from the right, darker to the left and below; the paper has a grain.
      const light = (x, y) => 0.8 + 0.16 * x / w - 0.1 * y / h;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { seed = (seed * 16807) % 2147483647; const g = light(x, y); const n = seed % 5; rgba.set([240 * g + n, 230 * g + n, 214 * g + n, 255], (y * w + x) * 4); }
      const quad = (o.corners || [[0, 0], [1, 0], [1, 1], [0, 1]]).map((p) => [p[0] * w, p[1] * h]);
      // From the unit square to the four corners (Heckbert's projective mapping).
      const [a, b, c, d] = quad; const sx = a[0] - b[0] + c[0] - d[0]; const sy = a[1] - b[1] + c[1] - d[1]; const [x1, y1, x2, y2] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]]; const den = x1 * y2 - x2 * y1; const g = (sx * y2 - x2 * sy) / den; const k = (x1 * sy - sx * y1) / den;
      const seen = (p) => { const u = p[0] / PX / w; const v = 1 - p[1] / PX / h; const z = g * u + k * v + 1; return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + k * d[0]) * v + a[0]) / z, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + k * d[1]) * v + a[1]) / z]; };
      const dot = (q, colour, much) => { const i = Math.round(q[0]); const j = Math.round(q[1]); if (i < 0 || j < 0 || i >= w || j >= h) return; const n = (j * w + i) * 4; const l = light(i, j); for (let m = 0; m < 3; m++) rgba[n + m] = Math.min(rgba[n + m], rgba[n + m] * (1 - much) + colour[m] * l * 1.05 * much); };
      /** A line in metres from the sheet's lower left corner, `pen` pixels wide. */
      const line = (p, q, colour, pen = 2) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; for (let i = 0; i <= l; i += PX / 2) for (let t = -(pen - 1) / 2; t <= (pen - 1) / 2; t += 0.5) dot(seen([p[0] + (q[0] - p[0]) * i / l + n[0] * t * PX, p[1] + (q[1] - p[1]) * i / l + n[1] * t * PX]), ink(colour), 0.95); };
      const box = (x, y, u, v, colour, pen) => { line([x, y], [u, y], colour, pen); line([u, y], [u, v], colour, pen); line([u, v], [x, v], colour, pen); line([x, v], [x, y], colour, pen); };
      const arc = (c0, r, from, to, colour, pen = 1.5) => { for (let i = from; i <= to; i += PX / 2 / r) for (let t = -(pen - 1) / 2; t <= (pen - 1) / 2; t += 0.5) dot(seen([c0[0] + (r + t * PX) * Math.cos(i), c0[1] + (r + t * PX) * Math.sin(i)]), ink(colour), 0.95); };
      /** A door: a leaf as two lines and the light arc of its swing. `dir` is where the leaf points, `turn` to which side it shuts. */
      const door = (c0, r, dir, turn) => { const u = [Math.cos(dir), Math.sin(dir)]; for (const s of [0, 0.05]) line([c0[0] - u[1] * s * turn, c0[1] + u[0] * s * turn], [c0[0] + u[0] * r - u[1] * s * turn, c0[1] + u[1] * r + u[0] * s * turn], ORANGE); const [from, to] = turn > 0 ? [dir, dir + Math.PI / 2] : [dir - Math.PI / 2, dir]; arc(c0, r, from, to, LIGHT); };
      /** A wall between two points with openings along it, as two lines closed at their ends. */
      const wall = (p, q, t, gaps = []) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const at = (x, y) => [p[0] + u[0] * x - u[1] * y, p[1] + u[1] * x + u[0] * y]; let from = 0; for (const [x, y] of [...gaps, [l, l]]) { for (const s of [-t / 2, t / 2]) line(at(from, s), at(x, s), GREY); if (x < l) line(at(x, -t / 2), at(x, t / 2), GREY); if (from > 0) line(at(from, -t / 2), at(from, t / 2), GREY); from = y; } };
      // A corridor between two rows of rooms, 14 × 8 m, 2 m in on the sheet.
      const [X, Y] = [2, 2.4];
      wall([X, Y], [X + 14, Y], 0.3); wall([X + 14, Y], [X + 14, Y + 8], 0.3);
      if (!o.hard) { wall([X + 14, Y + 8], [X, Y + 8], 0.3, [[2, 3.5], [10.4, 11.9]]); wall([X, Y + 8], [X, Y], 0.3); } else {
        /** A pale line in pieces, each a little out of the way. */
        const pale = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; let k = 0; for (let i = 0; i < l; i += 0.55) { const e = Math.min(l, i + 0.47); const at = (x, s) => [p[0] + (q[0] - p[0]) * x / l + n[0] * s * PX, p[1] + (q[1] - p[1]) * x / l + n[1] * s * PX]; if (e - i > 0.05) line(at(i, k % 2 ? 0.7 : -0.5), at(e, k % 3 ? -0.6 : 0.6), GREY); k++; } };
        // The front: three piers, open to the inside of their ends where the windows' panes begin, and the panes at the inner face.
        for (const [a, b] of [[-0.15, 1.3], [2.5, 4.9], [6.2, 8.15]]) { pale([X - 0.18, Y + a], [X - 0.18, Y + b]); pale([X + 0.18, Y + a], [X + 0.18, Y + b]); for (const y of [a, b]) line([X - 0.18, Y + y], [X + 0.08, Y + y], GREY); }
        for (const [a, b] of [[1.3, 2.5], [4.9, 6.2]]) for (let i = 0; i < 12; i++) line([X + 0.08 + i * PX, Y + a + 0.03], [X + 0.08 + i * PX, Y + b - 0.03], LIGHT, 1.5);
        line([X + 0.18, Y + 7.85], [X + 13.85, Y + 7.85], GREY); for (let i = -0.18; i < 13.7; i += 0.75) { line([X + i, Y + 8.15], [X + i + 0.4, Y + 8.15], GREY); line([X + i + 0.56, Y + 8.15], [X + i + 0.59, Y + 8.15], GREY); }
        // The stair's side 0.4 m from the wall, with its steps, and the lift's car as far from it on the other side.
        line([X + 8.75, Y + 5.2], [X + 8.75, Y + 7.5], GREY); line([X + 7.6, Y + 5.2], [X + 7.6, Y + 7.5], GREY); for (let i = 0; i < 9; i++) line([X + 7.6, Y + 5.2 + i * 0.28], [X + 8.75, Y + 5.2 + i * 0.28], RED, 1);
        box(X + 9.65, Y + 5.7, X + 10.9, Y + 7.3, GREY);
      }
      wall([X + 0.15, Y + 3], [X + 13.85, Y + 3], 0.1, [[1, 1.85], [5.5, 6.35], [10, 10.85]]); wall([X + 0.15, Y + 4.6], [X + 13.85, Y + 4.6], 0.1, [[2, 2.85], [6.5, 7.35], [11, 11.85]]);
      for (const x of [4.5, 9.2]) { wall([X + x, Y + 0.15], [X + x, Y + 2.95], 0.1); wall([X + x, Y + 4.65], [X + x, Y + 7.85], 0.1); }
      for (const x of [1, 5.5, 10]) door([X + 0.15 + x, Y + 2.95], 0.85, -Math.PI / 2, 1);
      for (const x of [2, 6.5, 11]) door([X + 0.15 + x, Y + 4.65], 0.85, Math.PI / 2, -1);
      // Two windows in the upper outer wall, whose panes have run together into a band.
      if (!o.hard) for (const x of [2.1, 10.5]) for (let i = 0; i < 10; i++) line([X + x + 0.02, Y + 7.92 + i * PX], [X + x + 1.48, Y + 7.92 + i * PX], LIGHT, 1.5);
      // A basin and a shower, names, the way out and an exit sign in a doorway.
      for (const x of [3.6, 12.6]) { box(X + x, Y + 0.2, X + x + 0.6, Y + 0.6, BLUE); arc([X + x + 0.3, Y + 0.6], 0.3, 0, Math.PI, BLUE, 2); box(X + x - 0.2, Y + 6.8, X + x + 0.7, Y + 7.7, BLUE); arc([X + x + 0.25, Y + 7.25], 0.4, 0, 2 * Math.PI, BLUE, 2); }
      for (const [x, y] of [[1.4, 1.4], [6, 1.4], [10.6, 1.4], [1.4, 6.2], [6, 6.2], [10.4, 6.2]]) for (let i = 0; i < 5; i++) { line([X + x + i * 0.2, Y + y], [X + x + i * 0.2, Y + y + 0.22], RED); line([X + x + i * 0.2, Y + y + 0.22], [X + x + i * 0.2 + 0.1, Y + y + 0.22], RED); }
      line([X + 1, Y + 3.8], [X + 13, Y + 3.8], PURPLE, 7); arc([X + 5.8, Y + 2.5], 0.09, 0, 2 * Math.PI, PURPLE, 3);
      // A ruler laid under the plan: 20 cm in 1:100, a line a millimetre and a longer one a centimetre.
      if (o.ruler) { box(X - 1, 0.5, X + 14, 1.7, GREY); for (let i = 0; i <= 148; i++) line([X - 0.9 + i * 0.1, 1.7], [X - 0.9 + i * 0.1, i % 10 ? 1.45 : 1.2], GREY, 1); }
      return { rgba, width: w, height: h };
    }

    /** Where the sheet's corners are in a photo taken with the camera tilted so many radians each way, as shares of the picture. */
    function askew(rx, ry, rz) {
      const [A, B] = [1500 * PX, 1100 * PX]; return [[-A / 2, -B / 2], [A / 2, -B / 2], [A / 2, B / 2], [-A / 2, B / 2]].map((p) => {
        let [x, y] = [p[0] * Math.cos(rz) - p[1] * Math.sin(rz), p[0] * Math.sin(rz) + p[1] * Math.cos(rz)]; let z = y * Math.sin(rx); y *= Math.cos(rx); [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), z * Math.cos(ry) - x * Math.sin(ry)]; const d = 19 + z; return [x * 1300 / d / 1500 + 0.5, y * 1300 / d / 1100 + 0.5]; });
    }

    /** A photo as the file a camera gives. @param {{rgba: Uint8ClampedArray, width: number, height: number}} p @returns {Promise<File>} */
    async function file(p) {
      const c = document.createElement('canvas'); c.width = p.width; c.height = p.height; /** @type {any} */ (c.getContext('2d')).putImageData(new ImageData(/** @type {any} */ (p.rgba), p.width, p.height), 0, 0);
      return new File([/** @type {Blob} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')))], 'foto.png', { type: 'image/png' });
    }
    return { photo, askew, file, PX };
  });
})();
