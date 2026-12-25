// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Printed markers found in photos (P-154): black squares of a known size with a pattern of 6 × 6 cells inside, which say which marker
 * it is and how it is turned. Their corners become points and their sides the scale for data/photo-solve. The code words are the
 * app's own: any two of the 48 differ in at least 11 of the 36 cells, however either is turned and also mirrored, so three misread
 * cells are put right and a marker seen in a mirror is no marker. **The words must never change: they are on printed sheets.**
 *
 * `dataspatiumPhotoMarkers` is a standalone function, run in a worker by `find`: dark patches against their surroundings (at three
 * widths), their outlines as four-sided figures, each side laid as a line through the places where the brightness changes fastest,
 * the cells read through the square's perspective against black and white taken beside the corners, and the word looked up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const WORDS = ('c9e81cbb1 7551a3f66 a36d2256d 2a245177b cb8a3a1d8 27c77f052 346ce4023 6e2c087b5 97714ae98 32e6361a7 b30d98e08 a6016dafe 919030a3e 4ec97a409 771a8d518 3faa0d023 '
    + '9f42cd3f2 0e47b6395 59b20e38c 16dfd8df5 758f52cfe 876b56a2f c8b881622 6ce59f17d 6ca15d4b4 d27c9221a 59701c6f7 1f88f24ed 0be32590f 627086b35 a5257c69c dff510add '
    + '468dac114 214c7edf9 f8d5b7de8 860ddb76c 1eeac5e61 92b5d538d cae9d612b f4d3990ca 1742b8bcf 3bb989818 f9c55f394 c3d25e5aa ba6b2bc38 3411d4b6e 4c3728185 fcc264dec').split(' ');

  function dataspatiumPhotoMarkers(words) {
    /** Cells of the pattern on a side, cells with the black edge, wrong cells put right, and wrong cells the black edge may have. */
    const N = 6; const ALL = N + 2; const MEND = 3; const EDGE = 3;
    /** The least side in pixels that can be read, and how much darker than what is round it a place must be. */
    const LEAST = 14; const DARK = 8;
    const bitsOf = (word) => { const v = parseInt(word, 16); return Array.from({ length: N * N }, (_, i) => Math.floor(v / 2 ** (N * N - 1 - i)) % 2); };
    const codes = words.map(bitsOf); const turned = (b) => b.map((_, i) => b[(N - 1 - i % N) * N + Math.floor(i / N)]);

    /** The word nearest to the cells read: its number, how many quarter turns the picture has it turned, and the cells put right. */
    function read(bits) {
      let best = { id: -1, turn: 0, wrong: 99 };
      codes.forEach((c, id) => { let b = c; for (let turn = 0; turn < 4; turn++) { let wrong = 0; for (let i = 0; i < b.length; i++) if (b[i] !== bits[i]) wrong++; if (wrong < best.wrong) best = { id, turn, wrong }; b = turned(b); } });
      return best.wrong <= MEND ? best : null;
    }
    const at = (im, x, y) => { const x0 = Math.min(im.w - 2, Math.max(0, Math.floor(x))); const y0 = Math.min(im.h - 2, Math.max(0, Math.floor(y))); const u = Math.min(1, Math.max(0, x - x0)); const v = Math.min(1, Math.max(0, y - y0)); const i = y0 * im.w + x0; return (im.g[i] * (1 - u) + im.g[i + 1] * u) * (1 - v) + (im.g[i + im.w] * (1 - u) + im.g[i + im.w + 1] * u) * v; };
    /** The perspective that takes the corners 0,0 1,0 1,1 0,1 to four places. */
    function lay(q) {
      const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q; const dx1 = x1 - x2; const dx2 = x3 - x2; const sx = x0 - x1 + x2 - x3; const dy1 = y1 - y2; const dy2 = y3 - y2; const sy = y0 - y1 + y2 - y3; const d = dx1 * dy2 - dx2 * dy1; if (Math.abs(d) < 1e-9) return null;
      const g = (sx * dy2 - dx2 * sy) / d; const h = (dx1 * sy - sx * dy1) / d; const a = x1 - x0 + g * x1; const b = x3 - x0 + h * x3; const c = y1 - y0 + g * y1; const e = y3 - y0 + h * y3; return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + x0) / w, (c * u + e * v + y0) / w]; };
    }

    /** The outline round a dark patch, begun at its first place in reading order (Moore's neighbours), or null when too long. */
    function outline(mask, w, h, start, name) {
      const ways = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]; const out = []; const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === name; let x = start % w; let y = (start - x) / w; let from = 6; const [sx, sy] = [x, y]; const most = 4 * (w + h);
      for (let first = -1; out.length < most;) { let k = 0; for (; k < 8; k++) { const d = (from + k) % 8; if (on(x + ways[d][0], y + ways[d][1])) { if (x === sx && y === sy) { if (first === d) return out; if (first < 0) first = d; } out.push([x, y]); x += ways[d][0]; y += ways[d][1]; from = (d + 6 - (d % 2)) % 8; break; } } if (k === 8) return null; }
      return null;
    }
    /** A closed outline as four corners, or null when it is no four-sided figure bulging outward. */
    function four(line) {
      const n = line.length; const far = (a, b) => { let top = -1; let k = -1; const [x, y] = line[a]; const dx = line[b][0] - x; const dy = line[b][1] - y; const l = Math.hypot(dx, dy) || 1; for (let i = (a + 1) % n; i !== b; i = (i + 1) % n) { const d = Math.abs((line[i][0] - x) * dy - (line[i][1] - y) * dx) / l; if (d > top) { top = d; k = i; } } return { k, d: top }; };
      const away = (i) => { let k = 0; let top = -1; for (let j = 0; j < n; j++) { const d = Math.hypot(line[j][0] - line[i][0], line[j][1] - line[i][1]); if (d > top) { top = d; k = j; } } return k; };
      const a = away(0); const c = away(a); const b = far(a, c); const d = far(c, a); const span = Math.hypot(line[a][0] - line[c][0], line[a][1] - line[c][1]); if (b.d < span * 0.08 || d.d < span * 0.08) return null; const at4 = [a, b.k, c, d.k]; const slack = Math.max(1.6, span * 0.045);
      for (let i = 0; i < 4; i++) if (far(at4[i], at4[(i + 1) % 4]).d > slack) return null;
      let q = at4.map((i) => line[i].slice()); const area = q.reduce((s, p, i) => { const r = q[(i + 1) % 4]; return s + p[0] * r[1] - p[1] * r[0]; }, 0) / 2; if (area < 0) q = q.reverse();
      const side = q.map((p, i) => Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1])); if (Math.min(...side) < LEAST * 0.6 || Math.max(...side) < LEAST) return null;
      return q.every((p, i) => { const [r, s] = [q[(i + 1) % 4], q[(i + 2) % 4]]; return (r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0]) > 0; }) ? q : null;
    }
    /** The corners to a fraction of a pixel: a line along each side through where it goes from black to white the fastest. */
    function sharpen(im, q) {
      const lines = [];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [q[i], q[(i + 1) % 4]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const out = [d[1], -d[0]]; const reach = Math.max(2, Math.min(6, l / ALL * 0.6)); const m = Math.max(8, Math.min(60, Math.round(l))); let p = [];
        for (let k = 0; k < m; k++) {
          const s = l * (0.1 + 0.8 * k / (m - 1)); const x = a[0] + d[0] * s; const y = a[1] + d[1] * s; const value = (t) => at(im, x + out[0] * t, y + out[1] * t); const rise = (t) => value(t + 0.75) - value(t - 0.75); let top = 0; let t0 = 0; for (let t = -reach; t <= reach; t += 0.5) { const r = rise(t); if (r > top) { top = r; t0 = t; } } if (top < 6 || Math.abs(t0) >= reach) continue;
// The middle of the whole change, begun again from where it was found: a change spread over pixels has no single top.
          let t = t0; for (let round = 0; round < 8; round++) { let n = 0; let sum = 0; for (let u = -2.25; u <= 2.25; u += 0.25) { const r = Math.max(0, rise(t + u)); n += r; sum += r * u; } if (!n) break; t += sum / n; if (Math.abs(sum / n) < 0.01) break; } p.push([x + out[0] * t, y + out[1] * t]);
        }
        let line = null; for (let round = 0; round < 4; round++) { if (p.length < 5) return null; const mx = p.reduce((s, v) => s + v[0], 0) / p.length; const my = p.reduce((s, v) => s + v[1], 0) / p.length; let xx = 0; let yy = 0; let xy = 0; for (const v of p) { xx += (v[0] - mx) ** 2; yy += (v[1] - my) ** 2; xy += (v[0] - mx) * (v[1] - my); } const th = 0.5 * Math.atan2(2 * xy, xx - yy); const e = [Math.cos(th), Math.sin(th)]; const off = (v) => Math.abs((v[0] - mx) * e[1] - (v[1] - my) * e[0]); const s = Math.sqrt(p.reduce((t, v) => t + off(v) ** 2, 0) / p.length); line = { mx, my, e, s }; const kept = p.filter((v) => off(v) <= Math.max(0.15, 2 * s)); if (kept.length === p.length) break; p = kept; }
        lines.push(line);
      }
      const meet = (a, b) => { const c = a.e[0] * b.e[1] - a.e[1] * b.e[0]; if (Math.abs(c) < 0.05) return null; const t = ((b.mx - a.mx) * b.e[1] - (b.my - a.my) * b.e[0]) / c; return [a.mx + a.e[0] * t, a.my + a.e[1] * t]; };
      const out = [0, 1, 2, 3].map((i) => meet(lines[(i + 3) % 4], lines[i])); const far = Math.max(4, Math.hypot(q[0][0] - q[2][0], q[0][1] - q[2][1]) * 0.12); return out.every((p, i) => p && Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) < far) ? out : null;
    }
    /** What stands in a four-sided figure: a marker with its corners from the pattern's upper left and round with the clock, or null. */
    function decode(im, q) {
      const to = lay(q); if (!to) return null; const c = 1 / ALL; const mean = (u, v) => { let s = 0; for (const a of [-0.22, 0, 0.22]) for (const b of [-0.22, 0, 0.22]) { const p = to(u + a * c, v + b * c); s += at(im, p[0], p[1]); } return s / 9; };
      // Black and white beside each corner, so that a light falling unevenly is followed.
      const ends = [[0, 0], [1, 0], [0, 1], [1, 1]]; const inside = (k) => (k ? 1 - c / 2 : c / 2); const outside = (k) => (k ? 1 + c / 2 : -c / 2); const black = ends.map(([a, b]) => mean(inside(a), inside(b))); const white = ends.map(([a, b]) => (mean(outside(a), inside(b)) + mean(inside(a), outside(b))) / 2); if (white.some((w, i) => w - black[i] < 14)) return null;
      const blend = (v, x, y) => (v[0] * (1 - x) + v[1] * x) * (1 - y) + (v[2] * (1 - x) + v[3] * x) * y; const bits = []; let edge = 0; let clear = 1;
      for (let r = 0; r < ALL; r++) for (let k = 0; k < ALL; k++) { const [u, v] = [(k + 0.5) * c, (r + 0.5) * c]; const b = blend(black, u, v); const w = blend(white, u, v); const t = (mean(u, v) - b) / (w - b); if (r && k && r < ALL - 1 && k < ALL - 1) { bits.push(t > 0.5 ? 1 : 0); clear = Math.min(clear, Math.abs(t - 0.5) * 2); } else if (t > 0.5) edge++; }
      if (edge > EDGE) return null; const got = read(bits); if (!got) return null; return { id: got.id + 1, wrong: got.wrong + edge, clear, corners: [0, 1, 2, 3].map((i) => q[(i + got.turn) % 4]) };
    }

    /**
     * The markers of a picture.
     * @param {{w: number, h: number, g: ArrayLike<number>}} im grey values
     * @returns {{found: Array<{id: number, corners: number[][], side: number, wrong: number, clear: number}>, twice: number[]}} `corners` in
     *   pixels (the pixels' middles are whole numbers), `side` the shortest side, `wrong` cells put right, `clear` 0–1 how far the least
     *   clear cell lies from the limit; `twice` markers seen in two places, which are left out since one of them is another
     */
    function find(im) {
      const { w, h, g } = im; const sum = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s; } }
      const all = []; const big = Math.max(w, h);
      for (const r of [Math.max(5, Math.round(big / 200)), Math.round(big / 60), Math.round(big / 18)]) {
        const mask = new Int32Array(w * h); for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r); const y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r); const x1 = Math.min(w, x + r + 1); const m = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0)); if (g[y * w + x] < m - DARK) mask[y * w + x] = -1; } }
        const stack = new Int32Array(w * h); let name = 0;
        for (let i = 0; i < w * h; i++) {
          if (mask[i] !== -1) continue; name++; let n = 0; let end = 0; stack[end++] = i; mask[i] = name; let [x0, x1, y0, y1] = [w, 0, h, 0];
          while (end) { const p = stack[--end]; n++; const x = p % w; const y = (p - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x && mask[p - 1] === -1) { mask[p - 1] = name; stack[end++] = p - 1; } if (x < w - 1 && mask[p + 1] === -1) { mask[p + 1] = name; stack[end++] = p + 1; } if (y && mask[p - w] === -1) { mask[p - w] = name; stack[end++] = p - w; } if (y < h - 1 && mask[p + w] === -1) { mask[p + w] = name; stack[end++] = p + w; } }
          if (Math.max(x1 - x0, y1 - y0) < LEAST || Math.min(x1 - x0, y1 - y0) < LEAST * 0.5 || n < LEAST * 3 || x0 < 2 || y0 < 2 || x1 > w - 3 || y1 > h - 3) continue;
          const line = outline(mask, w, h, i, name); const q = line && line.length >= LEAST * 2 && four(line); const fine = q && sharpen(im, q); const got = fine && decode(im, fine); if (got) all.push(Object.assign(got, { side: Math.min(...got.corners.map((p, k) => Math.hypot(p[0] - got.corners[(k + 1) % 4][0], p[1] - got.corners[(k + 1) % 4][1]))) }));
        }
      }
      // The same one found at several widths is one; the same number in two places is none.
      const mid = (m) => [0, 1].map((k) => m.corners.reduce((s, p) => s + p[k], 0) / 4); const one = []; const twice = new Set();
      for (const m of all.sort((a, b) => a.wrong - b.wrong || b.clear - a.clear)) { const same = one.find((o) => o.id === m.id); if (!same) one.push(m); else { const [a, b] = [mid(same), mid(m)]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > same.side / 2) twice.add(m.id); } }
      return { found: one.filter((m) => !twice.has(m.id)).sort((a, b) => a.id - b.id), twice: Array.from(twice).sort((a, b) => a - b) };
    }
    return { find, read, bitsOf, turned, ALL, N, MEND };
  }

  D.define('data/photo-markers', [], () => {
    const kernel = dataspatiumPhotoMarkers(WORDS);
    /** The longest side markers are looked for at: small ones far away need the picture's own pixels. */
    const SIDE = 3200;
    /** What is uncertain: a marker with cells put right, or smaller than this many pixels on its shortest side. */
    const SMALL = 20;
    /**
     * The markers of pictures given one at a time, found in a worker that a signal stops.
     * @param {number} count @param {(i: number) => Promise<{w: number, h: number, g: Uint8Array, k: number}>} greyOf a picture's grey values and its size against its own
     * @param {{signal?: AbortSignal, progress?: (n: number) => void}} [options]
     * @returns {Promise<Array<{found: any[], twice: number[]}>>} corners in the pictures' own pixels from the upper left corner
     */
    async function find(count, greyOf, options = {}) {
      const { signal, progress } = options; const stopped = () => new DOMException('stopped', 'AbortError'); if (signal && signal.aborted) throw stopped();
      const source = dataspatiumPhotoMarkers.toString() + '\nconst kernel = dataspatiumPhotoMarkers(' + JSON.stringify(WORDS) + ');\nself.onmessage = function (ev) { try { self.postMessage({ ok: true, result: kernel.find(ev.data) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
      const worker = D.workers.create({ namespace: 'photo-markers', source, name: 'photo-markers', net: 'none' }); let fail = /** @type {(err: any) => void} */ (() => {}); const stop = () => { worker.terminate(); fail(stopped()); }; if (signal) signal.addEventListener('abort', stop);
      try {
        const out = [];
        for (let i = 0; i < count; i++) {
          const im = await greyOf(i); if (signal && signal.aborted) throw stopped(); if (progress) progress(i + 1);
          const got = await new Promise((resolve, reject) => { fail = reject; worker.onmessage = (ev) => { const m = ev.data; if (!m || m.ok === undefined) return; if (m.ok) resolve(m.result); else reject(new Error(m.error)); }; worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'worker'))); worker.postMessage({ w: im.w, h: im.h, g: im.g }, [im.g.buffer]); });
          out.push({ twice: got.twice, found: got.found.map((m) => Object.assign(m, { side: m.side / im.k, small: m.side < SMALL, corners: m.corners.map((p) => p.map((v) => (v + 0.5) / im.k)) })) });
        }
        return out;
      } finally { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); }
    }
    return { find, kernel, COUNT: WORDS.length, SIDE, SMALL, bitsOf: (id) => kernel.bitsOf(WORDS[id - 1]) };
  });
})();
