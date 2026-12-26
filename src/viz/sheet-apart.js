// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Keeps the walls' own measures and the sections' marks of a plan off each other and off the other texts (P-2967; viz/model-sheets).
 * Everything is in millimetres on the paper, y down, and texts lie turned as they are read, so what is tried is their overlap both along
 * and across. A measure goes along its line, under it, to the wall's other side or further out; a section's mark goes out along its line. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-apart', ['viz/sheet-room'], (roomFor) => {
    /** @typedef {{at: number[], angle: number, size: number[]}} Box a text's middle, its turn in radians, its width and height */
    /** The room between a measure and its line, and between two texts (mm). */
    const GAP = 0.6; const AIR = 0.3;
    const axesOf = (/** @type {Box} */ b) => { const c = Math.cos(b.angle); const s = Math.sin(b.angle); return [[c, s], [-s, c]]; };
    const reachOf = (/** @type {Box} */ b, /** @type {number[]} */ n) => axesOf(b).reduce((sum, u, i) => sum + Math.abs(u[0] * n[0] + u[1] * n[1]) * b.size[i] / 2, 0);
    /** How deep two boxes lie in each other, in the direction they are soonest apart; 0 or less when they are apart. @param {Box} a @param {Box} b */
    function depth(a, b) {
      const v = [b.at[0] - a.at[0], b.at[1] - a.at[1]]; if (Math.hypot(v[0], v[1]) > (a.size[0] + a.size[1] + b.size[0] + b.size[1]) / 2) return 0;
      return Math.min(...axesOf(a).concat(axesOf(b)).map((n) => reachOf(a, n) + reachOf(b, n) - Math.abs(v[0] * n[0] + v[1] * n[1])));
    }
    /** A box of left, upper, right and lower as a text's. @param {number[]} b @returns {Box} */
    const boxed = (b) => ({ at: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], angle: 0, size: [b[2] - b[0], b[3] - b[1]] });
    /** The upright box round a turned one, as half its width and height. @param {Box} b */
    const halves = (b) => [reachOf(b, [1, 0]), reachOf(b, [0, 1])];

    /**
     * Where each wall's own measure stands: its line beside the wall and its text on it, the first place where no text is and no line passes, else where no text
     * is, else where it lies least on another. The work of it, resting between walls.
     * @param {Array<{a: number[], b: number[], text: string, sides: number[], off?: number}>} walls each wall's ends and the sides it may stand on, the first of them first; off its own way out, 0 for a measure that stands where it is measured
     * @param {{off: number, k: number, texts: Box[], lines: number[]}} o off from the wall to the line, texts what is written already, lines what is drawn (viz/sheet-room linesOf)
     * @returns {Generator<any, Array<{off: number, shift: number[], gap: number, box: Box, on: number}>>} on how deep its text lies in others all the same; off with its side, shift of the text along the line, gap above it as it is read (under it when negative)
     */
    function* measures(walls, o) {
      const near = roomFor.nearOf(o.lines); const texts = o.texts.slice(); const drawn = /** @type {number[]} */ ([]); const out = []; let n = 0;
      for (const w of walls) {
        if (n++ % 10 === 9) yield;
        const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1; const u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len]; const nrm = [-u[1], u[0]]; const angle = roomFor.readable(Math.atan2(u[1], u[0]));
        const size = roomFor.sizeOf(w.text, o.k); const spare = (len - size[0] - 0.4) / 2; const past = len / 2 + size[0] / 2 + 1;
        const along = [0, ...(spare > 0 ? [-0.5, 0.5, -0.25, 0.25, -0.75, 0.75, -1, 1].map((s) => s * spare) : [past, -past])]; const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
        const reach = len / 2 + 2 * o.off + size[0] + 4; const by = texts.filter((x) => Math.hypot(x.at[0] - mid[0], x.at[1] - mid[1]) < reach + (x.size[0] + x.size[1]) / 2); const beside = near(mid, reach);
        for (let i = 0; i + 3 < drawn.length; i += 4) if (Math.min(drawn[i], drawn[i + 2]) < mid[0] + reach && Math.max(drawn[i], drawn[i + 2]) > mid[0] - reach && Math.min(drawn[i + 1], drawn[i + 3]) < mid[1] + reach && Math.max(drawn[i + 1], drawn[i + 3]) > mid[1] - reach) beside.push(drawn[i], drawn[i + 1], drawn[i + 2], drawn[i + 3]);
        const off0 = w.off === undefined ? o.off : w.off; const places = (off0 ? [1, 1.8] : [1]).flatMap((far) => w.sides.flatMap((side) => [GAP, -GAP].flatMap((gap) => along.map((s) => {
          const off = side * off0 * far; const up = gap + (Math.sign(gap) * size[1]) / 2; const at = [mid[0] + nrm[0] * off + u[0] * s, mid[1] + nrm[1] * off + u[1] * s];
          return { on: 0, off, shift: [u[0] * s, u[1] * s], gap, box: { at: [at[0] + Math.sin(angle) * up, at[1] - Math.cos(angle) * up], angle, size } };
        }))));
        let best = places[0]; let least = Infinity;
        for (const p of places) {
          const wide = { at: p.box.at, angle, size: [size[0] + 2 * AIR, size[1]] }; let on = 0; for (const x of by) on += Math.max(0, depth(wide, x));
          if (on >= least) continue;
          const line = [w.a[0] + nrm[0] * p.off, w.a[1] + nrm[1] * p.off, w.b[0] + nrm[0] * p.off, w.b[1] + nrm[1] * p.off];
          // A line through a text is a little less than a text on another.
          const cost = on + (roomFor.crosses(beside, p.box.at, size, angle) || by.some((x) => roomFor.crosses(line, x.at, x.size, x.angle)) ? 0.1 : 0);
          if (cost < least) { least = cost; best = p; p.on = on; } if (!cost) break;
        }
        out.push(best); if (best.on > 0.3) continue; texts.push(best.box); drawn.push(w.a[0] + nrm[0] * best.off, w.a[1] + nrm[1] * best.off, w.b[0] + nrm[0] * best.off, w.b[1] + nrm[1] * best.off);
      }
      return out;
    }

    /**
     * What a section's mark takes at the end of its line: its letter, its arrow and its sheets' numbers, which stand under the letter, or beside it outwards or inwards along a line that lies down.
     * @param {number[]} e @param {number[]} look the way it looks on the paper @param {string} id @param {string} words @param {number} k @param {number} [way] 0 under the letter, 1 outwards, -1 inwards @param {number[]} [n] outwards along the line @returns {Box[]}
     */
    function markBoxes(e, look, id, words, k, way = 0, n = [0, 0]) {
      const flat = Math.abs(look[0]) > 0.5; const at = (/** @type {number} */ d) => [e[0] - look[0] * d * k, e[1] - look[1] * d * k]; const wide = roomFor.sizeOf(words, k); const letter = (2.4 * String(id).length + 0.4) * k;
      const out = [{ at: at(3), angle: 0, size: [letter, 3.2 * k] }, { at: at(-2.6), angle: 0, size: flat ? [5.2 * k, 2 * k] : [2 * k, 5.2 * k] }];
      if (words) { const beside = way * (letter / 2 + 0.4 * k + wide[0] / 2); out.push({ at: way ? [at(3)[0] + n[0] * beside, at(3)[1] + n[1] * beside] : flat ? [at(5.5)[0] - Math.sign(look[0]) * wide[0] / 2, at(6.5)[1]] : [at(5.5)[0], at(6.5)[1]], angle: 0, size: wide }); }
      return out;
    }
    /**
     * Where the sections' marks stand at the ends of their lines, clear of each other and of `texts`: further out along the line, with the numbers beside the letter where that is
     * enough. The mark that others' lines pass goes last, so that a line ends outside the mark beside it and not in it.
     * @param {Array<{id: string, words: string, look: number[], ends: number[][]}>} list ends on the paper @param {{k: number, texts?: Box[], lines?: number[], room?: number[]}} o lines what is drawn; room the millimetres outside the lines' ends, sideways and in height, when the sheet has no more; then a mark may go inwards too
     * @returns {Array<Array<{shift: number[], way: number, out: number, bare?: boolean, boxes: Box[]}>>} for each section, for each of its ends; bare one with no room for its numbers, on a sheet with no more; out how much further than usual its mark reaches (mm)
     */
    function ends(list, o) {
      const taken = (o.texts || []).slice();
      const all = list.flatMap((s, i) => s.ends.map((e, j) => {
        const other = s.ends[1 - j]; const len = Math.hypot(e[0] - other[0], e[1] - other[1]) || 1; const n = [(e[0] - other[0]) / len, (e[1] - other[1]) / len]; const boxes = markBoxes(e, s.look, s.id, s.words, o.k);
        const over = list.reduce((sum, x, q) => sum + (q !== i && boxes.some((b) => roomFor.crosses([...x.ends[0], ...x.ends[1]], b.at, b.size, b.angle)) ? 1 : 0), 0);
        return { s, i, j, e, n, over };
      }));
      const out = list.map((s) => s.ends.map(() => /** @type {any} */ (null))); const STEP = 1.5 * o.k; const near = o.lines && o.lines.length ? roomFor.nearOf(o.lines) : null;
      const shifts = Array.from({ length: 41 }, (_v, i) => i * STEP).flatMap((v) => (o.room === undefined || !v ? [v] : v < 15 * o.k ? [v, -v] : []));
      for (const m of all.sort((a, b) => a.over - b.over)) {
        const { s, e, n } = m; const ways = s.words && Math.abs(s.look[0]) <= 0.5 ? (o.room === undefined ? [0, 1] : [0, 1, -1]) : [0]; const reach = (/** @type {Box[]} */ boxes) => Math.max(...boxes.map((b) => (b.at[0] - e[0]) * n[0] + (b.at[1] - e[1]) * n[1] + reachOf(b, n)));
        const usual = reach(markBoxes(e, s.look, s.id, s.words, o.k)); const by = taken.filter((x) => Math.hypot(x.at[0] - e[0], x.at[1] - e[1]) < 60 * o.k + x.size[0] + x.size[1]); const lines = near ? near(e, 60 * o.k) : null; let best = null; let least = Infinity;
        const rounds = shifts.map((v) => /** @type {[number, boolean]} */ ([v, false])).concat(o.room && s.words ? shifts.map((v) => /** @type {[number, boolean]} */ ([v, true])) : []);
        for (const [v, bare] of rounds) {
          if (bare && least <= 0.3) break;
          for (const way of bare ? [0] : ways) {
            const shift = [n[0] * v, n[1] * v]; const boxes = markBoxes([e[0] + shift[0], e[1] + shift[1]], s.look, s.id, bare ? '' : s.words, o.k, way, n); const far = reach(boxes);
            const on = boxes.reduce((sum, b) => by.reduce((q, x) => q + Math.max(0, depth({ at: b.at, angle: 0, size: [b.size[0] + 2 * AIR, b.size[1] + AIR] }, x)), sum), 0);
            const cost = on + (lines && boxes.some((b, q) => q !== 1 && roomFor.crosses(lines, b.at, [b.size[0] + 2 * AIR, b.size[1] + 2 * AIR])) ? 0.1 : 0) + (o.room ? Math.max(0, far - (Math.abs(n[0]) > 0.7 ? o.room[0] : o.room[1])) : 0);
            if (cost < least) { least = cost; best = { shift, way, bare, out: Math.max(0, far - usual), boxes }; } if (!cost) break;
          }
          if (!least) break;
        }
        out[m.i][m.j] = best; taken.push(.../** @type {any} */ (best).boxes);
      }
      return out;
    }
    return { depth, boxed, halves, measures, markBoxes, ends };
  });
})();
