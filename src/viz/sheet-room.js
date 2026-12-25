// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Room for the words of a model's drawing among its lines (P-1141; viz/model-sheets, viz/sheet-signs): whether a text's box, turned or not, is
 * crossed by a line, and which of some places is free. Everything is in millimetres on the paper from the drawing's origin, y down, as
 * viz/sheet-tags works it out, so that the sheet, the CAD file and the drawing in IFC have the words at the same place. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-room', [], () => {
    /** A character's width and a line's height as h.SIZE.small writes them in bold (mm). */
    const CHAR = 1.4; const TALL = 2.6;
    /** A text's size. @param {string} text @param {number} [k] */
    const sizeOf = (text, k = 1) => [(String(text).length * CHAR + 0.6) * k, TALL * k];
    /**
     * The parts of a line on the paper that go past texts: broken where it would go through one, a millimetre clear of it (G574).
     * @param {number[]} a @param {number[]} b @param {Array<{at: number[], angle: number, size: number[]}>} texts each with its middle, its turn in radians and its width and height
     * @returns {Array<[number[], number[]]>}
     */
    function past(a, b, texts) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(len > 0)) return []; const gaps = /** @type {number[][]} */ ([]);
      for (const x of texts) {
        const c = Math.cos(x.angle); const s = Math.sin(x.angle); const own = (/** @type {number[]} */ p) => [(p[0] - x.at[0]) * c + (p[1] - x.at[1]) * s, (p[1] - x.at[1]) * c - (p[0] - x.at[0]) * s];
        const p = own(a); const q = own(b); let lo = 0; let hi = 1;
        for (const i of [0, 1]) {
          const r = x.size[i] / 2 + 0.5; const d = q[i] - p[i];
          if (Math.abs(d) < 1e-9) { if (Math.abs(p[i]) > r) hi = -1; continue; }
          const [u, v] = [(-r - p[i]) / d, (r - p[i]) / d].sort((m, n) => m - n); lo = Math.max(lo, u); hi = Math.min(hi, v);
        }
        if (hi > lo) gaps.push([lo - 0.5 / len, hi + 0.5 / len]);
      }
      const at = (/** @type {number} */ k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; const out = /** @type {Array<[number[], number[]]>} */ ([]); let from = 0;
      for (const [lo, hi] of gaps.sort((x, y) => x[0] - y[0])) { if (lo > from) out.push([at(from), at(lo)]); from = Math.max(from, hi); }
      if (from < 1) out.push([at(from), b]);
      return out;
    }
    /**
     * The angle a text along a line is written at: read from the bottom of the sheet or from its right, as ISO 129-1 has measures, and
     * the same way whatever a line that stands up is rounded to, as on a turned plan. @param {number} a radians, clockwise on the sheet
     */
    const readable = (a) => (a >= Math.PI / 2 - 0.01 ? a - Math.PI : a < -Math.PI / 2 - 0.01 ? a + Math.PI : a);
    /**
     * The lines of a drawing on the paper, for `crosses`. @param {number[][]} lists flat segments in metres @param {number} scale
     * @returns {number[]}
     */
    function linesOf(lists, scale) {
      const f = 1000 / scale; const out = [];
      for (const list of lists) for (let i = 0; i + 3 < list.length; i += 4) out.push(list[i] * f, -list[i + 1] * f, list[i + 2] * f, -list[i + 3] * f);
      return out;
    }
    /** Points one after another as flat segments. @param {number[][]} pts */
    const chain = (pts) => pts.slice(1).flatMap((p, i) => [pts[i][0], pts[i][1], p[0], p[1]]);
    /** Whether a line passes through a box. @param {number[]} lines @param {number[]} c its middle @param {number[]} size @param {number} [angle] how far it is turned (radians) */
    function crosses(lines, c, size, angle = 0) {
      const cos = Math.cos(angle); const sin = Math.sin(angle); const w = size[0] / 2; const h = size[1] / 2; const far = w + h;
      for (let i = 0; i + 3 < lines.length; i += 4) {
        const ax = lines[i] - c[0]; const ay = lines[i + 1] - c[1]; const bx = lines[i + 2] - c[0]; const by = lines[i + 3] - c[1];
        if ((ax > far && bx > far) || (ax < -far && bx < -far) || (ay > far && by > far) || (ay < -far && by < -far)) continue;
        const x0 = ax * cos + ay * sin; const y0 = ay * cos - ax * sin; const x1 = bx * cos + by * sin; const y1 = by * cos - bx * sin; let from = 0; let to = 1;
        for (const [p, d, r] of [[x0, x1 - x0, w], [y0, y1 - y0, h]]) {
          if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= r) to = -1; } else { const a = (-r - p) / d; const b = (r - p) / d; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
        }
        if (to > from) return true;
      }
      return false;
    }
    const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    /** The box round a text's middle. @param {number[]} c @param {number[]} size */
    const around = (c, size) => [c[0] - size[0] / 2, c[1] - size[1] / 2, c[0] + size[0] / 2, c[1] + size[1] / 2];
    /** The first of some places that no line crosses and nothing taken meets, else the first of them. @param {number[][]} places @param {number[]} size @param {number[]} lines @param {number[][]} [taken] */
    const first = (places, size, lines, taken = []) => places.find((c) => !taken.some((b) => meets(b, around(c, size))) && !crosses(lines, c, size)) || places[0];
    /**
     * Where a text stands along a line: over its middle, else nearer one of its ends, else under it.
     * @param {number[]} a @param {number[]} b the line's ends @param {number[]} size @param {number} gap from the line to the text's edge @param {number[]} lines
     * @returns {{at: number[], angle: number}}
     */
    function along(a, b, size, gap, lines) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const angle = readable(Math.atan2(b[1] - a[1], b[0] - a[0]));
      const over = [Math.sin(angle), -Math.cos(angle)]; const off = gap + size[1] / 2;
      const at = (s, side) => [a[0] + (b[0] - a[0]) * s + over[0] * off * side, a[1] + (b[1] - a[1]) * s + over[1] * off * side];
      const room = Math.min(0.5, (size[0] / 2 + 0.5) / len); const steps = [0.5, 0.35, 0.65, 0.2, 0.8].filter((s) => s === 0.5 || (s >= room && s <= 1 - room));
      for (const side of [1, -1]) for (const s of steps) { const c = at(s, side); if (!crosses(lines, c, size, angle)) return { at: c, angle }; }
      return { at: at(0.5, 1), angle };
    }
    /** The lines near a place, from cells of 20 mm, so that a storey of a thousand doors is not looked through for each. @param {number[]} lines @returns {(c: number[], reach: number) => number[]} */
    function nearOf(lines) {
      const CELL = 20; const cells = new Map(); const long = []; const at = (v) => Math.floor(v / CELL);
      for (let i = 0; i + 3 < lines.length; i += 4) {
        const [x0, x1, y0, y1] = [at(Math.min(lines[i], lines[i + 2])), at(Math.max(lines[i], lines[i + 2])), at(Math.min(lines[i + 1], lines[i + 3])), at(Math.max(lines[i + 1], lines[i + 3]))];
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { long.push(i); continue; }
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const key = x + ',' + y; const l = cells.get(key); if (l) l.push(i); else cells.set(key, [i]); }
      }
      return (c, reach) => {
        const found = new Set(long);
        for (let x = at(c[0] - reach); x <= at(c[0] + reach); x++) for (let y = at(c[1] - reach); y <= at(c[1] + reach); y++) for (const i of cells.get(x + ',' + y) || []) found.add(i);
        return [...found].flatMap((i) => [lines[i], lines[i + 1], lines[i + 2], lines[i + 3]]);
      };
    }
    /**
     * The signs of the ground's levels at the building's corners: outside it, the highest line's over it when there are two and else under
     * it, between the building and the heights' chain, where no line is; inside the corner when neither place is free. @param {Array<Array<{u: number, z: number, text: string}>>} corners the left's and the right's, each ground line's
     * @param {(side: number, i: number, out: number) => {u: number, z: number}|null} at the ground so far (mm) outside a corner @param {{scale: number, k: number, lines: number[]}} o
     * @returns {Array<{u: number, z: number, text: string, over: boolean, tip: number[], at: number[], size: number[]}>} tip on the line at the corner, at the words' middle outside it
     */
    function groundSigns(corners, at, o) {
      const f = 1000 / o.scale; const out = [];
      corners.forEach((list, c) => {
        const side = c ? 1 : -1; const high = list.length > 1 ? list.reduce((a, b) => (b && (!a || b.z > a.z) ? b : a), list[0]) : null;
        list.forEach((x, i) => {
          if (!x) return; const size = sizeOf(x.text, o.k); const reach = size[0] / 2 + 0.2; const tries = [];
          for (const [far, over] of [[reach, x === high], [reach, x !== high], [-reach, false], [-reach, true]]) { const p = at(side, i, far); const q = at(side, i, Math.sign(far)) || p; if (p) { const y = over ? Math.min(-p.z * f, -q.z * f) : Math.max(-p.z * f, -q.z * f); tries.push(Object.assign({}, x, { over, tip: [q.u * f, -q.z * f], size, at: [p.u * f, y + (over ? -1 : 1) * (1.8 * o.k + size[1] / 2)] })); } }
          const alone = tries.filter((t) => !out.some((s) => meets(around(s.at, s.size), around(t.at, t.size)))); const free = alone.find((t) => !crosses(o.lines, [t.at[0], (t.at[1] + t.tip[1] + (t.over ? -1 : 1) * (0.5 + size[1] / 2)) / 2], [size[0], Math.abs(t.at[1] - t.tip[1]) + size[1] / 2 - 0.5]));
          if (tries.length) out.push(free || alone[0] || tries[0]);
        });
      });
      return out;
    }
    /** White ground under some words, turned as they are. @param {any} ctx @param {number[]} c their middle on the sheet @param {number[]} size @param {number} [angle] */
    function clear(ctx, c, size, angle = 0) {
      const cos = Math.cos(angle); const sin = Math.sin(angle); const was = ctx.fillStyle; ctx.fillStyle = '#ffffff'; ctx.beginPath();
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => { const x = (a * size[0]) / 2; const y = (b * size[1]) / 2; const p = [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.closePath(); ctx.fill(); ctx.fillStyle = was;
    }
    return { sizeOf, readable, linesOf, chain, crosses, first, along, nearOf, around, groundSigns, clear, past };
  });
})();
