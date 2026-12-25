// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The model's grid (IfcGrid) on its drawings (P-870; viz/model-sheets): a plan has the axes thin and chain-dotted across the building
 * with their tags in circles outside it, a section and an elevation the axes that stand at right angles to the picture as upright
 * lines with their tags above. The axes are those data/ifc-step's plan gives the storeys, so a grid that the file has on a far, empty
 * storey is there too. Where the tags stand is worked out here in millimetres on the paper, without the drawing's context, so that the
 * sheet has room for them and the CAD file has them at the same place: tags that would cover one another are moved apart along the
 * side with a bent end to their axis, in two rows when one does not hold them. Nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-grid', ['viz/plan-sheet'], (planSheet) => {
    const INK = '#000000'; const PAPER = '#ffffff';
    /** The axes' line on the paper (mm). */
    const LINE = { width: 0.13, dash: [8, 1.5, 0.5, 1.5] };
    /** A tag's radius, between two tags, between a tag and the end of an axis that goes past it, from an axis's end to its tag, and at a section's mark (mm). */
    const RADIUS = 3.2; const GAP = 0.8; const PAST = 0.7; const STEM = 3; const MARK = 6;
    /** How far past the building an axis goes at its end without a tag, and how far beside it the tags may stand (mm). */
    const OVER = 3; const BESIDE = 12;
    /** How far outside the drawing's extent an axis may run and still belong to the building (metres). */
    const NEAR = 1;
    /** The size of a tag's text (points) and the width of a character as a share of it. */
    const SIZE = 6.5; const CHAR = 0.62;
    const SIDES = ['left', 'bottom', 'right', 'top'];

    // ---- the axes ---------------------------------------------------------------------------------------------------------------
    /** A storey's axes in the model's coordinates, each once, with its IfcGrid's GlobalId. @param {any} step a storey of data/ifc-step's plan @returns {Array<{tag: string, guid: string, pts: number[][], arc: boolean}>} */
    function axesOf(step) {
      const frame = (step && step.frame) || { origin: [0, 0, 0], angle: 0 }; const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      const out = []; const seen = new Set();
      for (const g of (step && step.grids) || []) {
        if (!Array.isArray(g.pts) || g.pts.length < 2) continue;
        const pts = g.pts.map((q) => [frame.origin[0] + c * q[0] - s * q[1], frame.origin[1] + s * q[0] + c * q[1]]); const tag = String(g.tag || '').trim();
        const key = [tag, pts.length, ...[pts[0], pts[pts.length - 1]].map((p) => p.map((v) => Math.round(v * 100)).join()).sort()].join('|');
        if (!seen.has(key)) { seen.add(key); out.push({ tag, guid: String(g.guid || ''), pts, arc: !!g.arc || pts.length > 2 }); }
      }
      return out;
    }
    /**
     * The axes at right angles to an upright picture, each once: its tag, its place along the picture and how far it reaches the way the
     * picture looks. @param {any} plan data/ifc-step's plan @param {string} side the side it is seen from ('-y' looks towards +Y), as data/model-elevations has it
     * @param {((p: number[]) => number[])|null} [flat] a point of the plan as a turned view has it (data/drawing-view)
     * @returns {Array<{tag: string, guid: string, u: number, from: number, to: number}>}
     */
    function uprightOf(plan, side, flat = null) {
      const k = side === '-y' || side === '+y' ? 1 : 0; const turn = side === '+y' || side === '-x' ? -1 : 1; const look = side === '-y' || side === '-x' ? 1 : -1;
      const all = new Map();
      for (const step of (plan && plan.storeys) || []) {
        for (const a of axesOf(step)) {
          const [p, q] = flat ? a.pts.map(flat) : a.pts; const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (a.arc || len < 1e-6 || Math.abs(q[1 - k] - p[1 - k]) > 0.005 * len) continue;
          const u = (turn * (p[1 - k] + q[1 - k])) / 2; const key = a.tag + '|' + Math.round(u * 100); const ends = [look * p[k], look * q[k]];
          const was = all.get(key) || { tag: a.tag, guid: a.guid, u, from: Infinity, to: -Infinity };
          all.set(key, Object.assign(was, { from: Math.min(was.from, ...ends), to: Math.max(was.to, ...ends) }));
        }
      }
      return Array.from(all.values()).sort((a, b) => a.u - b.u);
    }

    // ---- the tags' places -------------------------------------------------------------------------------------------------------
    /** The least from one tag to the one `j` before it, `i` and `j` their places in the row: in two rows every other stands outside, its end between two of the inner. */
    function apart(halves, i, j, rows) {
      if (rows === 1) return i - j === 1 ? halves[i] + halves[j] + GAP : 0;
      return i - j === 1 ? halves[i % 2 ? j : i] + PAST : i - j === 2 ? halves[i] + halves[j] + GAP : 0;
    }
    /** How long a side the tags take when they stand as close as they may. @param {number[]} halves half of each along the side */
    function spanOf(halves, rows) {
      const x = []; let end = 0;
      halves.forEach((h, i) => { x.push(Math.max(h, i ? x[i - 1] + apart(halves, i, i - 1, rows) : 0, i > 1 ? x[i - 2] + apart(halves, i, i - 2, rows) : 0)); end = Math.max(end, x[i] + h); });
      return end;
    }
    /** The tags' places between two limits, each as near its own as the others allow; sorted by `wants`. @param {number[]} wants @param {number[]} halves */
    function spread(wants, halves, lo, hi, rows) {
      const n = wants.length;
      const up = (from, low) => { const x = []; for (let i = 0; i < n; i++) x.push(Math.max(from[i], low + halves[i], i ? x[i - 1] + apart(halves, i, i - 1, rows) : -Infinity, i > 1 ? x[i - 2] + apart(halves, i, i - 2, rows) : -Infinity)); return x; };
      const down = (from, high) => { const x = new Array(n); for (let i = n - 1; i >= 0; i--) x[i] = Math.min(from[i], high - halves[i], i < n - 1 ? x[i + 1] - apart(halves, i + 1, i, rows) : Infinity, i < n - 2 ? x[i + 2] - apart(halves, i + 2, i, rows) : Infinity); return x; };
      // Pushed one way and the other, the middle of the two keeps the distances and moves a pair as much to each side.
      const a = up(wants, -Infinity); const b = down(wants, Infinity);
      return down(up(a.map((v, i) => (v + b[i]) / 2), lo), hi);
    }
    /**
     * The places of a side's tags, clear of the marks that stand there. @param {Array<{want: number, half: number}>} items sorted @param {number} lo @param {number} hi
     * @param {number[]} marks @returns {{at: number[], row: number[], rows: number, q: number}} q how much smaller the tags are when even two rows are too long
     */
    function arrange(items, lo, hi, marks) {
      const wants = items.map((x) => x.want); let halves = items.map((x) => x.half); const room = Math.max(1, hi - lo);
      const rows = spanOf(halves, 1) <= room ? 1 : 2; const q = rows === 1 ? 1 : Math.min(1, room / (spanOf(halves, 2) + 0.01));
      if (q < 1) halves = halves.map((v) => Math.max(0.01, v * q - 0.2));
      const stops = [lo - MARK, ...marks.filter((m) => m > lo && m < hi).sort((a, b) => a - b), hi + MARK]; const parts = [];
      for (let s = 0; s + 1 < stops.length; s++) { const idx = wants.map((_w, i) => i).filter((i) => (s === 0 || wants[i] >= stops[s]) && (s + 2 === stops.length || wants[i] < stops[s + 1])); if (idx.length) parts.push({ idx, lo: stops[s] + MARK, hi: stops[s + 1] - MARK }); }
      const free = parts.every((p) => spanOf(p.idx.map((i) => halves[i]), rows) <= p.hi - p.lo + 1e-6);
      const at = new Array(items.length); const row = new Array(items.length);
      for (const p of free ? parts : [{ idx: wants.map((_w, i) => i), lo, hi }]) spread(p.idx.map((i) => wants[i]), p.idx.map((i) => halves[i]), p.lo, p.hi, rows).forEach((v, k) => { at[p.idx[k]] = v; row[p.idx[k]] = rows === 2 ? k % 2 : 0; });
      return { at, row, rows, q };
    }
    const halfOf = (tag, k) => Math.max(RADIUS * k, (tag.length * CHAR * SIZE * planSheet.PT * k) / 2 + 1.1 * k);

    /** Where a line p + s·d lies within a box: [from, to] along it, or null. */
    function within(p, d, b) {
      let lo = -Infinity; let hi = Infinity;
      for (const k of [0, 1]) {
        if (Math.abs(d[k]) < 1e-9) { if (p[k] < b[k] || p[k] > b[k + 2]) return null; continue; }
        const f = (b[k] - p[k]) / d[k]; const g = (b[k + 2] - p[k]) / d[k]; lo = Math.max(lo, Math.min(f, g)); hi = Math.min(hi, Math.max(f, g));
      }
      return hi > lo ? [lo, hi] : null;
    }
    const wider = (b, by) => [b[0] - by[0], b[1] - by[1], b[2] + by[2], b[3] + by[3]];

    /**
     * The tags of the axes' ends outside a drawing, with the lines to them. @param {Array<{tag: string, side: string, at: number[]}>} ends each on the drawing's plane (metres), where it leaves for its tag
     * @param {{ext: number[], f: number, k: number, off: Record<string, number>, marks: Record<string, number[]>}} o f the millimetres of a metre, off how far out the ends are
     */
    function tagsOf(ends, o) {
      const tags = []; const leads = []; const { ext, f, k } = o;
      for (const side of SIDES) {
        const upright = side === 'top' || side === 'bottom'; const i = upright ? 0 : 1; const list = ends.filter((e) => e.side === side && e.tag).sort((a, b) => a.at[i] - b.at[i]);
        if (!list.length) continue;
        const r = RADIUS * k; const has = (s) => ends.some((e) => e.side === s);
        const lo = ext[i] * f - (has(upright ? 'left' : 'bottom') ? o.off[upright ? 'left' : 'bottom'] : BESIDE * k); const hi = ext[i + 2] * f + (has(upright ? 'right' : 'top') ? o.off[upright ? 'right' : 'top'] : BESIDE * k);
        const got = arrange(list.map((e) => ({ want: e.at[i] * f, half: upright ? halfOf(e.tag, k) : r })), lo, hi, (o.marks[side] || []).map((v) => v * f));
        const out = side === 'top' || side === 'right' ? 1 : -1; const edge = (side === 'top' ? ext[3] : side === 'bottom' ? ext[1] : side === 'right' ? ext[2] : ext[0]) * f + out * o.off[side];
        const moved = Math.max(...list.map((e, n) => Math.abs(got.at[n] - e.at[i] * f))); const stem = Math.min(8, STEM + 0.3 * moved) * Math.max(1, k * 0.8);
        const half = (e) => Math.max(r, halfOf(e.tag, k)) * got.q; const deep = upright ? 2 * r * got.q : 2 * Math.max(...list.map(half));
        const point = (along, across) => (upright ? [along / f, across / f] : [across / f, along / f]);
        list.forEach((e, n) => {
          const inner = edge + out * (stem + got.row[n] * (deep + 1)); const across = upright ? r * got.q : half(e);
          tags.push({ tag: e.tag, at: point(got.at[n], inner + out * across), half: half(e), r: r * got.q, q: got.q });
          const line = [e.at, point(got.at[n], edge + out * stem)]; if (got.row[n]) line.push(point(got.at[n], inner));
          leads.push(line);
        });
      }
      return { tags, leads };
    }
    /** A drawing's grid with what it takes outside the extent, [left, bottom, right, top] in mm. @param {Array<{tag: string, guid: string, pts: number[][]}>} axes each axis once as it is drawn, for the drawing in IFC */
    function madeOf(lines, tags, leads, ext, f, axes) {
      const need = [0, 0, 0, 0];
      for (const x of tags) { const u = x.at[0] * f; const v = x.at[1] * f; [ext[0] * f - u + x.half, ext[1] * f - v + x.r, u - ext[2] * f + x.half, v - ext[3] * f + x.r].forEach((n, i) => { need[i] = Math.max(need[i], n + 1); }); }
      return { lines, tags, leads, axes, need, boxes: tags.map((x) => [x.at[0], x.at[1], x.half + 0.5, x.r + 0.5, x.half + 0.5, x.r + 0.5]) };
    }

    /**
     * The grid on a plan. An axis up the sheet has its tag above, one across it to the right, or at its other end when it only reaches that.
     * @param {ReturnType<typeof axesOf>} axes @param {{ext: number[], scale: number, k?: number, crop?: boolean, off: Record<string, number>, marks?: Record<string, number[]>}} o
     *   ext what the sheet shows (metres), off the millimetres that its measures take on each side, marks where the sections' marks stand along the sides
     */
    function planGrid(axes, o) {
      const { ext } = o; const f = 1000 / o.scale; const k = Math.max(1, o.k || 1); const lines = []; const ends = []; const arcs = []; const drawn = [];
      const out = wider(ext, SIDES.map((s) => o.off[s] / f)); const near = o.crop ? 0 : NEAR; const seen = wider(ext, [near, near, near, near]); const short = o.crop ? ext : wider(ext, [OVER / f, OVER / f, OVER / f, OVER / f]);
      for (const a of axes) {
        if (a.arc) { arcs.push(a); continue; }
        let [p, q] = a.pts; const up = Math.abs(q[1] - p[1]) >= Math.abs(q[0] - p[0]);
        if (up ? q[1] < p[1] : q[0] < p[0]) [p, q] = [q, p];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 1e-6) continue;
        const d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]; const at = (s) => [p[0] + s * d[0], p[1] + s * d[1]];
        const see = within(p, d, seen); if (!see || Math.min(see[1], len) - Math.max(see[0], 0) < 1e-6) continue;
        const all = within(p, d, wider(ext, [NEAR + 1, NEAR + 1, NEAR + 1, NEAR + 1])) || see; const box = within(p, d, short) || all;
        // Where it leaves the drawing: through the side it runs to, or, slanting, through the one it meets first.
        const i = up ? 1 : 0; const across = 1 - i;
        const exit = (far) => {
          const s = ((far ? out[i + 2] : out[i]) - p[i]) / d[i]; const e = at(s);
          if (e[across] >= Math.min(out[across], seen[across]) && e[across] <= Math.max(out[across + 2], seen[across + 2])) return { s, side: up ? (far ? 'top' : 'bottom') : far ? 'right' : 'left', at: e };
          const w = within(p, d, out); if (!w) return null;
          const v = far ? w[1] : w[0]; const g = at(v); const slant = d[across] * (far ? 1 : -1) > 0;
          return { s: v, side: up ? (slant ? 'right' : 'left') : slant ? 'top' : 'bottom', at: g };
        };
        const far = len >= see[1] - NEAR - 0.01 || !(see[0] + NEAR + 0.01 >= 0); const end = exit(far); if (!end) continue;
        const other = far ? Math.max(0, Math.min(len, box[0])) : Math.min(len, Math.max(0, box[1]));
        lines.push([at(other), end.at]); drawn.push({ tag: a.tag, guid: a.guid, pts: [at(other), end.at] }); ends.push({ tag: a.tag, side: end.side, at: end.at });
      }
      const { tags, leads } = tagsOf(ends, { ext, f, k, off: o.off, marks: o.marks || {} });
      for (const a of arcs) {
        const runs = []; let run = null; const whole = []; let end = null; // from where it first comes into the drawing to where it last leaves it
        let since = 0;
        for (let i = 0; i + 1 < a.pts.length; i++) {
          const p = a.pts[i]; const d = [a.pts[i + 1][0] - p[0], a.pts[i + 1][1] - p[1]]; const w = within(p, d, short); const s = w ? [Math.max(0, w[0]), Math.min(1, w[1])] : null;
          if (!s || s[1] - s[0] < 1e-9) { run = null; continue; }
          const one = s.map((v) => [p[0] + v * d[0], p[1] + v * d[1]]);
          if (!whole.length) whole.push(one[0]); else whole.push(...a.pts.slice(since + 1, i + 1));
          since = i; end = one[1];
          if (run && s[0] < 1e-9) run.push(one[1]); else runs.push(run = one);
          if (s[1] < 1 - 1e-9) run = null;
        }
        if (!runs.length) continue;
        lines.push(...runs); drawn.push({ tag: a.tag, guid: a.guid, pts: whole.concat([end]) }); if (!a.tag) continue;
        // Its tag at an end, on along it, or on the line where the ends are taken.
        const half = halfOf(a.tag, k); const r = RADIUS * k; const last = runs[runs.length - 1]; const first = runs[0]; const round = Math.hypot(first[0][0] - last[last.length - 1][0], first[0][1] - last[last.length - 1][1]) < 1e-6;
        const on = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; const by = (Math.abs(p[0] - q[0]) / l * half + Math.abs(p[1] - q[1]) / l * r) / f; return [p[0] + ((p[0] - q[0]) / l) * by, p[1] + ((p[1] - q[1]) / l) * by]; };
        const places = (round ? [] : [on(last[last.length - 1], last[last.length - 2]), on(first[0], first[1])]).concat([0.25, 0.5, 0.75, 0.1, 0.9].map((s) => last[Math.floor(s * (last.length - 1))]));
        const free = places.find((c) => !tags.some((x) => Math.abs(x.at[0] - c[0]) * f < x.half + half + 0.4 && Math.abs(x.at[1] - c[1]) * f < x.r + r + 0.4));
        if (free) tags.push({ tag: a.tag, at: free, half, r, q: 1 });
      }
      return madeOf(lines, tags, leads, ext, f, drawn);
    }
    /**
     * The grid on a section or an elevation: upright lines through what is drawn, their tags above. @param {ReturnType<typeof uprightOf>} axes
     * @param {{ext: number[], scale: number, k?: number, crop?: boolean, off: number, near?: number, far?: number}} o near and far what is seen the way the picture looks
     */
    function uprightGrid(axes, o) {
      const { ext } = o; const f = 1000 / o.scale; const k = Math.max(1, o.k || 1); const near = o.crop ? 0 : NEAR; const top = ext[3] + o.off / f; const low = ext[1] - (o.crop ? 0 : OVER / f);
      const shown = axes.filter((a) => a.u >= ext[0] - near && a.u <= ext[2] + near && !(o.near !== undefined && a.to < o.near - NEAR) && !(o.far !== undefined && a.from > o.far));
      const { tags, leads } = tagsOf(shown.map((a) => ({ tag: a.tag, side: 'top', at: [a.u, top] })), { ext, f, k, off: { top: o.off }, marks: {} });
      const lines = shown.map((a) => [[a.u, low], [a.u, top]]);
      return madeOf(lines, tags, leads, ext, f, shown.map((a, i) => ({ tag: a.tag, guid: a.guid, pts: lines[i] })));
    }

    // ---- on the sheet -----------------------------------------------------------------------------------------------------------
    /** A tag's frame as a path, which every context has: a circle, or a longer one with round ends. */
    function frame(ctx, x, y, half, r) {
      const mid = half - r; ctx.beginPath();
      for (let i = 0; i < 24; i++) { const a = ((i + 0.5) * Math.PI) / 12; const p = [x + Math.sign(Math.cos(a)) * mid + r * Math.cos(a), y + r * Math.sin(a)]; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
      ctx.closePath();
    }
    /** The axes and their tags on the sheet or in the CAD file. @param {any} ctx @param {(p: number[]) => number[]} toMm @param {ReturnType<typeof madeOf>|null} grid @param {any} h viz/plan-sheet's help */
    function drawGrid(ctx, toMm, grid, h) {
      if (!grid || !grid.lines.length) return;
      ctx.layer = 'GRID'; ctx.strokeStyle = INK; ctx.lineCap = 'butt'; ctx.lineWidth = LINE.width;
      const line = (pts) => { ctx.beginPath(); pts.map(toMm).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); };
      ctx.setLineDash(LINE.dash); grid.lines.forEach(line); ctx.setLineDash([]); grid.leads.forEach(line);
      ctx.lineWidth = h.LINE_THIN; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const x of grid.tags) {
        const [u, v] = toMm(x.at);
        ctx.fillStyle = PAPER; frame(ctx, u, v, x.half, x.r); ctx.fill(); frame(ctx, u, v, x.half, x.r); ctx.stroke();
        ctx.fillStyle = INK; ctx.font = h.font(SIZE * Math.max(1, h.k || 1) * x.q, true); ctx.fillText(x.tag, u, v);
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    return { LINE, RADIUS, axesOf, uprightOf, arrange, planGrid, uprightGrid, drawGrid };
  });
})();
