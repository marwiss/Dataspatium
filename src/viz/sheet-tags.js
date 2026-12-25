// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Labels on any elements of a model's drawing (P-950; viz/model-sheets, `tags` of data/model-drawings): the chosen attributes and
 * properties of each element of the chosen classes, a value a line. What is seen as a surface has its label in its middle when it fits
 * there; what is cut, small or taken has it beside, with a leader to its longest line. None stands over what is cut while there is room elsewhere. A room's stands under its name and area. Where they
 * stand is worked out in millimetres on the paper, as viz/sheet-notes does, so that the sheet, the CAD file and IFC have them alike. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-tags', ['viz/sheet-notes'], (notes) => {
    /** A character's width, a line's height and the room round a label (mm), as large as h.SIZE.small writes them. */
    const CHAR = 1.25; const LINE = 2.9; const PAD = 0.5;
    /** How far from its element a label is tried (mm), the most of them on a drawing, and the most characters of a line. */
    const REACH = [6, 9, 13, 18, 24]; const MOST = 400; const LENGTH = 80;
    const INK = '#000000'; const PAPER = '#ffffff';
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    /** The size of some lines on the paper. @param {string[]} lines @param {number} k */
    const sizeOf = (lines, k) => [(Math.max(...lines.map((x) => x.length)) * CHAR + 2 * PAD) * k, (lines.length * LINE + 2 * PAD) * k];
    /** The values as a label's lines, those without one left out. @param {any[]} values */
    const linesOf = (values) => values.map((v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, LENGTH)).filter(Boolean);
    function boxOf(segs) {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 1 < segs.length; i += 2) { b[0] = Math.min(b[0], segs[i]); b[1] = Math.min(b[1], segs[i + 1]); b[2] = Math.max(b[2], segs[i]); b[3] = Math.max(b[3], segs[i + 1]); }
      return b;
    }

    /** Whether a box lies over a cut's outline: a line passes it, or its middle is within. @param {number[]} segs @param {number[]} b */
    function covers(segs, b) {
      const x = (b[0] + b[2]) / 2; const y = (b[1] + b[3]) / 2; let within = false;
      for (let i = 0; i + 3 < segs.length; i += 4) {
        const [x0, y0, x1, y1] = [segs[i], segs[i + 1], segs[i + 2], segs[i + 3]]; let from = 0; let to = 1;
        for (const [p, d, lo, hi] of [[x0, x1 - x0, b[0], b[2]], [y0, y1 - y0, b[1], b[3]]]) {
          if (Math.abs(d) < 1e-9) { if (p <= lo || p >= hi) to = -1; } else { const s = [(lo - p) / d, (hi - p) / d]; from = Math.max(from, Math.min(s[0], s[1])); to = Math.min(to, Math.max(s[0], s[1])); }
        }
        if (to > from) return true;
        if ((y0 > y) !== (y1 > y) && x < x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)) within = !within;
      }
      return within;
    }

    /**
     * @param {Array<{id: any, segs: number[], cut?: boolean}>} elements what the drawing shows, each with its lines (metres); cut: its section, whose middle is hatched
     * @param {(id: any) => {lines: string[], element: any}|null} tagOf
     * @param {{scale: number, k?: number, box?: number[]|null, taken?: number[][]}} o as viz/sheet-notes marksOf's
     * @returns {{tags: Array<{id: any, element: any, lines: string[], at: number[], size: number[], to: number[]|null}>, left: number}}
     *   at the label's middle and `to` what its leader points at (metres), size on the paper (mm); left how many there was no room to try
     */
    function place(elements, tagOf, o) {
      const f = 1000 / o.scale; const k = Math.max(1, o.k || 1); const taken = (o.taken || []).slice(); const tags = []; let left = 0;
      const around = (c, s) => [c[0] - s[0] / 2, c[1] - s[1] / 2, c[0] + s[0] / 2, c[1] + s[1] / 2];
      const cuts = elements.filter((e) => e.cut && e.segs.length).map((e) => { const segs = e.segs.map((v, i) => (i % 2 ? -v : v) * f); return { segs, box: boxOf(segs) }; });
      const seen = new Set(); const todo = [];
      for (const e of elements) {
        const tag = seen.has(e.id) ? null : tagOf(e.id); if (!tag || !tag.lines.length || !e.segs.length) continue;
        const a = notes.anchorOf(e.segs, o.box); if (!a) continue;
        seen.add(e.id); todo.push({ e, tag, a });
      }
      // The largest first: a wall keeps its middle, and the smaller find theirs beside.
      todo.sort((x, y) => y.a.length - x.a.length);
      for (const { e, tag, a } of todo) {
        if (tags.length >= MOST) { left++; continue; }
        const size = sizeOf(tag.lines, k); let b = boxOf(e.segs); if (o.box) b = [Math.max(b[0], o.box[0]), Math.max(b[1], o.box[1]), Math.min(b[2], o.box[2]), Math.min(b[3], o.box[3])];
        const put = (c, to) => { taken.push(around(c, size)); tags.push({ id: e.id, element: tag.element, lines: tag.lines, at: [r3(c[0] / f), r3(-c[1] / f)], size, to: to ? to.map(r3) : null }); return true; };
        const free = (c) => !taken.some((x) => meets(x, around(c, size)));
        const clear = (c) => { const q = around(c, size); return !cuts.some((x) => meets(x.box, q) && covers(x.segs, q)); };
        const wide = (b[2] - b[0]) * f; const tall = (b[3] - b[1]) * f;
        if (!e.cut && wide >= size[0] + 1 && tall >= size[1] + 1 && [0.5, 0.3, 0.7].some((s) => [0.5, 0.25, 0.75].some((q) => {
          const c = [b[0] * f + size[0] / 2 + 0.5 + s * (wide - size[0] - 1), -b[3] * f + size[1] / 2 + 0.5 + q * (tall - size[1] - 1)]; return free(c) && clear(c) && put(c, null);
        }))) continue;
        // Beside it, square to its longest line first, as far out as the label is large.
        const p = [a.at[0] * f, -a.at[1] * f]; const n = [a.u[1], a.u[0]]; const ways = [[n[0], n[1]], [-n[0], -n[1]], [1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]];
        const places = REACH.flatMap((reach) => ways.map((w) => { const l = Math.hypot(w[0], w[1]) || 1; return [p[0] + (w[0] / l) * (reach * k + size[0] / 2 * Math.abs(w[0] / l)), p[1] + (w[1] / l) * (reach * k + size[1] / 2 * Math.abs(w[1] / l))]; }));
        put(places.find((c) => free(c) && clear(c)) || places.find(free) || places[0], a.at);
      }
      return { tags, left };
    }
    /** Where a leader leaves its label: the point of its edge nearest what it points at, in the same measure as at and to. @param {number[]} at @param {number[]} half @param {number[]} to */
    const edgeOf = (at, half, to) => [Math.min(at[0] + half[0], Math.max(at[0] - half[0], to[0])), Math.min(at[1] + half[1], Math.max(at[1] - half[1], to[1]))];

    /** The labels on the drawing. @param {any} ctx @param {(p: number[]) => number[]} toMm @param {any[]} tags @param {any} h viz/plan-sheet's helpers */
    function draw(ctx, toMm, tags, h) {
      const k = Math.max(1, h.k || 1); ctx.layer = 'TAGS'; ctx.setLineDash([]);
      for (const x of tags) {
        const c = toMm(x.at); const q = x.to ? toMm(x.to) : null;
        if (q) {
          const from = edgeOf(c, [x.size[0] / 2, x.size[1] / 2], q); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = INK; ctx.fillStyle = INK;
          if (Math.hypot(q[0] - from[0], q[1] - from[1]) > 0.5) { ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
          notes.circle(ctx, q[0], q[1], 0.45); ctx.fill();
        }
        const [w, tall] = x.size;
        ctx.fillStyle = PAPER; ctx.beginPath(); ctx.moveTo(c[0] - w / 2, c[1] - tall / 2); ctx.lineTo(c[0] + w / 2, c[1] - tall / 2); ctx.lineTo(c[0] + w / 2, c[1] + tall / 2); ctx.lineTo(c[0] - w / 2, c[1] + tall / 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        x.lines.forEach((line, i) => { ctx.font = h.font(h.SIZE.small, i === 0); ctx.fillText(line, c[0], c[1] + (i - (x.lines.length - 1) / 2) * LINE * k); });
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /**
     * The labels as IFC has them (create_drawing's labels), a label's lines on one with a comma between, its leader from its edge.
     * @param {any[]} tags @param {number} scale @param {number} k @param {(text: string, scale: number, k: number) => number[]} extentOf @param {(p: number[]) => number[]} at3
     */
    function labelsOf(tags, scale, k, extentOf, at3) {
      return tags.map((x) => {
        const text = x.lines.join(', ').slice(0, 200); const out = /** @type {any} */ ({ element: x.element, text, position: at3(x.at), extent: extentOf(text, scale, k) });
        if (x.to) { const from = edgeOf(x.at, [(x.size[0] * scale) / 2000, (x.size[1] * scale) / 2000], x.to); if (Math.hypot(from[0] - x.to[0], from[1] - x.to[1]) > 0.002) out.leader = [from, x.to].map(at3); }
        return out;
      });
    }
    return { LINE, MOST, sizeOf, linesOf, place, draw, labelsOf };
  });
})();
