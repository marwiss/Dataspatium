// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Blad längs linje (P-1956): a line split into plan sheets that follow each other, each turned so that the line runs from left to right,
 * with a stretch shown on both of two sheets and one match line in it, at the same station on both; and a longitudinal profile of each
 * sheet's stretch. The plans are drawings of data/model-drawings with `along`, the profiles as P-1940's. Pure; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/sheet-run', ['data/drawing-view'], (views) => {
    const SCALES = [100, 200, 250, 400, 500, 1000, 2000, 5000]; const DEFAULTS = { scale: 500, paper: 'A3', overlap: 20, profiles: false }; const MOST = 100;
    /** How much of the sheet's height the line may take, and how far over what is highest the plan is cut and under what is lowest it is seen (m). */
    const TALL = 0.6; const OVER = 1; const UNDER = 10;
    const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 || 0; const RAD = Math.PI / 180;

    /** The line between two distances as it lies on a plan turned by `angle`. @param {any[]} pts @param {number} angle @returns {number[]} [u0, v0, u1, v1] */
    function boxOf(pts, angle) {
      const c = Math.cos(angle * RAD); const s = Math.sin(angle * RAD); let b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of pts) { const u = c * p.x + s * p.y; const v = c * p.y - s * p.x; b = [Math.min(b[0], u), Math.min(b[1], v), Math.max(b[2], u), Math.max(b[3], v)]; } return b;
    }
    /** The angle of the way from the first to the last, to a ten thousandth of a degree, within ±180. @param {any[]} pts */
    const angleOf = (pts) => { const [a, b] = [pts[0], pts[pts.length - 1]]; const v = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / RAD * 1e4) / 1e4; return v === -180 ? 180 : v; };
    /**
     * The sheets of a line. @param {any} line data/alignment's @param {{w: number, h: number}} room what a sheet shows of the model, in metres @param {number} overlap metres shown on both of two sheets
     * @returns {{sheets: Array<{from: number, to: number, start: number|null, end: number|null, turn: number, crop: number[]}>, left: number}} start and end: the match lines' distances; left: metres without a sheet
     */
    function split(line, room, overlap) {
      const over = Math.max(0, Math.min(overlap, room.w / 3)); const step = Math.max(0.05, room.w / 200); const sheets = /** @type {any[]} */ ([]); let from = 0;
      while (sheets.length < MOST) {
        // As far as it goes on this sheet, which lies along the way from its first point to its last.
        const pts = [line.at(from)]; let to = from; let turn = 0; let box = /** @type {number[]|null} */ (null);
        for (let i = 1; to < line.length; i++) { const d = Math.min(line.length, from + i * step); const p = line.at(d); if (!p) break; pts.push(p); const a = angleOf(pts); const b = boxOf(pts, a); if (to > from && (b[2] - b[0] > room.w || b[3] - b[1] > room.h * TALL)) break; to = d; turn = a; box = b; }
        if (!box) break; const mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]; const last = to >= line.length - 1e-6;
        sheets.push({ from, to, start: sheets.length ? sheets[sheets.length - 1].end : null, end: last ? null : to - over / 2, turn, crop: [mid[0] - room.w / 2, mid[1] - room.h / 2, mid[0] + room.w / 2, mid[1] + room.h / 2].map(mm) }); if (last) return { sheets, left: 0 };
        // A step at least, so that the next sheet begins farther on whatever the overlap is.
        from = Math.max(from + step, to - over);
      }
      return { sheets, left: line.length - (sheets.length ? sheets[sheets.length - 1].to : 0) };
    }
    /** How high the plan of a stretch is cut and how deep it is seen: over the line and the ground beside it. @param {any} line @param {any} s a sheet of `split` @param {((x: number, y: number) => number|null)|null} ground @param {number} wide metres to each side @returns {{top: number, depth: number}|null} null where no height is known */
    function heightsOf(line, s, ground, wide) {
      let low = Infinity; let high = -Infinity; const take = (/** @type {number|null} */ z) => { if (z !== null && Number.isFinite(z)) { low = Math.min(low, z); high = Math.max(high, z); } }; const n = 40;
      for (let i = 0; i <= n; i++) { const p = line.at(s.from + (s.to - s.from) * i / n); if (!p) continue; take(p.z); if (ground) for (let k = -4; k <= 4; k++) { const q = wide * k / 4; take(ground(p.x - Math.sin(s.turn * RAD) * q, p.y + Math.cos(s.turn * RAD) * q)); } }
      return high > -Infinity ? { top: mm(high + OVER), depth: Math.min(1000, mm(high - low + OVER + UNDER)) } : null;
    }
    /**
     * The drawings of a run, in order. @param {{guid: string, name: string, line: any}} item @param {{w: number, h: number}} paper what the paper has room for, in millimetres
     * @param {{scale: number, paper: string, overlap: number, profiles?: boolean}} o @param {((x: number, y: number) => number|null)|null} ground @param {string} [storey] @returns {{drawings: any[], sheets: number, left: number}}
     */
    function of(item, paper, o, ground, storey = '') {
      const room = { w: paper.w * o.scale / 1000, h: paper.h * o.scale / 1000 }; const got = split(item.line, room, o.overlap); const drawings = [];
      got.sheets.forEach((s, i) => {
        const z = heightsOf(item.line, s, ground, room.h / 2); const at = { from: mm(s.from), to: mm(s.to) }; const own = o.paper === 'A3' ? {} : { paper: o.paper };
        drawings.push(Object.assign({ kind: 'plan', storey, along: Object.assign({ line: item.guid, name: item.name }, at, { start: s.start === null ? null : mm(s.start), end: s.end === null ? null : mm(s.end), n: i + 1, of: got.sheets.length, top: z ? z.top : null }) }, s.turn ? { turn: s.turn } : {}, z ? { depth: z.depth } : {}, { measures: 'none' }, own, { scale: o.scale, crop: s.crop }));
        if (o.profiles) drawings.push(Object.assign({ kind: 'schedule', profile: Object.assign({ line: item.guid, name: item.name }, at, { scale: o.scale }) }, own));
      });
      return { drawings, sheets: got.sheets.length, left: got.left };
    }
    /** What a plan of a run draws over the model, on the plan's own axes. @param {any} item @param {any} d the drawing @param {any} alignment data/alignment @returns {{pts: number[][], ticks: Array<{at: number[], way: number[], station: number}>, joints: Array<{at: number[], way: number[], station: number, to: number}>}} */
    function marksOf(item, d, alignment) {
      const view = views.plan(d); const flat = view.flat || ((/** @type {number[]} */ p) => p); const { line } = item; const a = d.along; const from = Math.max(0, a.from - 1000); const to = Math.min(line.length, a.to + 1000);
      const put = (/** @type {number} */ x) => { const p = line.at(Math.max(0, Math.min(line.length, x))); const q = [line.at(Math.max(0, p.distance - 0.01)), line.at(Math.min(line.length, p.distance + 0.01))].map((r) => flat([r.x, r.y])); const l = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) || 1; return { at: flat([p.x, p.y]).slice(0, 2), way: [(q[1][0] - q[0][0]) / l, (q[1][1] - q[0][1]) / l], station: p.station }; };
      const n = Math.max(1, Math.ceil((to - from) / Math.max(0.5, (a.to - a.from) / 400))); const pts = []; for (let i = 0; i <= n; i++) { const p = line.at(from + (to - from) * i / n); if (p) pts.push(flat([p.x, p.y]).slice(0, 2)); }
      const step = alignment.markStep(a.to - a.from, 12); const s0 = line.station(from); const falling = line.station(Math.min(line.length, from + 0.01)) < s0; const first = falling ? s0 - Math.floor(s0 / step) * step : Math.ceil(s0 / step) * step - s0; const ticks = []; for (let x = from + first; x <= to + 1e-6; x += step) ticks.push(put(x));
      return { pts, ticks, joints: [[a.start, a.n - 1], [a.end, a.n + 1]].filter(([x]) => x !== null).map(([x, to2]) => Object.assign(put(x), { to: to2 })) };
    }
    return { SCALES, DEFAULTS, MOST, split, heightsOf, of, marksOf };
  });
})();
