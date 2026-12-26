// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lines of a photographed plan put together again (P-2999): a thin pale line comes out of the camera in pieces that each lean a
 * little their own way, and an outer wall's outside may be drawn with dashes and dots. Pieces that go on from one another and all lie on
 * one straight line are that line.
 *
 * `dataspatiumScanMend` is a standalone function without outer references, as data/scan-lines' own: it runs in the same worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumScanMend() {
    'use strict';
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    /** How far from the line the pieces' ends may lie, in pixels, and the longest dash. */
    const OFF = 1.7; const DASH = 90;

    /** The line nearest the pieces, each by its length, from the first of their ends to the last, with how far the furthest end lies from it. @param {number[][][]} list */
    function through(list) {
      let n = 0; let x = 0; let y = 0; let xx = 0; let xy = 0; let yy = 0;
      for (const [a, b] of list) { const l = dist(a, b); n += l; for (const p of [a, b]) { x += p[0] * l / 2; y += p[1] * l / 2; xx += p[0] * p[0] * l / 2; xy += p[0] * p[1] * l / 2; yy += p[1] * p[1] * l / 2; } }
      const [mx, my] = [x / n, y / n]; const k = 0.5 * Math.atan2(2 * (xy / n - mx * my), xx / n - mx * mx - (yy / n - my * my)); const u = [Math.cos(k), Math.sin(k)];
      let lo = Infinity; let hi = -Infinity; let off = 0; for (const p of list.flat()) { const s = (p[0] - mx) * u[0] + (p[1] - my) * u[1]; lo = Math.min(lo, s); hi = Math.max(hi, s); off = Math.max(off, Math.abs(u[0] * (p[1] - my) - u[1] * (p[0] - mx))); }
      return { line: [[mx + u[0] * lo, my + u[1] * lo], [mx + u[0] * hi, my + u[1] * hi]], off, drawn: n };
    }
    /**
     * Pieces put together into lines, the longest begun with.
     * @param {number[][][]} list @param {number} gap the longest between two pieces @param {(ids: number[], got: {line: number[][], drawn: number}) => boolean} good whether what came of them is a line
     * @returns {number[][][]}
     */
    function chained(list, gap, good) {
      const cells = new Map(); const key = (p) => Math.floor(p[0] / gap) * 1e6 + Math.floor(p[1] / gap); list.forEach((l, i) => { for (const p of l) { const k = key(p); if (cells.has(k)) cells.get(k).push(i); else cells.set(k, [i]); } });
      const near = (p) => { const out = new Set(); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of cells.get(key([p[0] + a * gap, p[1] + b * gap])) || []) out.add(i); return out; };
      const used = new Uint8Array(list.length); const out = [];
      for (const first of list.map((_x, i) => i).sort((a, b) => dist(list[b][0], list[b][1]) - dist(list[a][0], list[a][1]))) {
        if (used[first]) continue; used[first] = 1; const ids = [first]; let got = through([list[first]]);
        for (let again = true; again;) {
          again = false;
          for (const [from, to] of [[0, 1], [1, 0]]) {
            const [a, b] = [got.line[from], got.line[to]]; const l = dist(a, b) || 1; const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; let best = null;
            for (const i of near(b)) {
              if (used[i]) continue; const e = list[i].map((p) => [(p[0] - b[0]) * u[0] + (p[1] - b[1]) * u[1], Math.abs(u[0] * (p[1] - b[1]) - u[1] * (p[0] - b[0]))]); const start = Math.min(e[0][0], e[1][0]); const end = Math.max(e[0][0], e[1][0]);
              // Ahead of what is there; a short beginning says its direction roughly.
              if (start < -3 || start > gap || end - start < 2 * Math.abs(e[0][1] - e[1][1]) || e.some((x) => x[1] > OFF + 1 + 2 * x[0] / l)) continue; if (!best || start < best.start) best = { i, start };
            }
            if (!best) continue; const more = through(ids.concat(best.i).map((i) => list[i])); if (more.off > OFF) continue;
            used[best.i] = 1; ids.push(best.i); got = more; again = true;
          }
        }
        if (ids.length === 1 || !good(ids, got)) { for (const i of ids) out.push(list[i]); } else out.push(got.line);
      }
      return out;
    }
    /** @param {number[][][]} lines in pixels @param {number} pen how wide the pen is @returns {number[][][]} */
    function mended(lines, pen) {
      const whole = chained(lines, Math.max(12, 5 * pen), () => true); const long = whole.filter((l) => dist(l[0], l[1]) > DASH); const short = whole.filter((l) => dist(l[0], l[1]) <= DASH && dist(l[0], l[1]) >= 8);
      // Four dashes in a row or more, with something drawn of what they span; the strokes of a word are not that long together.
      return long.concat(whole.filter((l) => dist(l[0], l[1]) < 8), chained(short, DASH, (ids, got) => ids.length >= 4 && got.drawn >= 0.3 * dist(got.line[0], got.line[1]) && dist(got.line[0], got.line[1]) > 2 * DASH));
    }
    return { mended };
  }

  D.define('data/scan-mend', [], () => ({ kernel: dataspatiumScanMend }));
})();
