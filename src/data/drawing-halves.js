// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A storey divided on two sheets (P-3018): the drawing on each that belongs to the storey, the match line both have, and the two put together
 * as one drawing before anything is recognised in it, so that a wall over the match line is one wall. They are joined only when the lines
 * they share lie on each other; when they do not, it is said by how much and nothing is joined. Pure but for reading the other sheet.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-halves', ['data/drawings-apart', 'data/page-storeys', 'data/underlays', 'data/underlay-drawing'], (apart, pages, underlays, drawings) => {
    /** What stands at a match line, and what a view that is a part of a storey is called. */
    const MATCH = /match\s?line|(?:an|till|sam)slutningslinje|skarvlinje|delningslinje|fortsätter\s+på|anschlusslinie|schnittlinie\s+zu|forts\.\s+(?:se|på)/iu; const PART = /(?<!\p{L})(?:part|del|teil|zone|område)\s*[A-Z\d]{1,2}(?![\p{L}\d])/iu;
    /** How near the lines of the two must lie (m), how near the match line its text stands across and along the text, the least length of one, and how many shared grid lines tell a place (mm of paper). */
    const AGREE = 0.1; const NEAR = 15; const BESIDE = 90; const LEAST = 40; const MM = 72 / 25.4;
    const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]); const mm = (v) => Math.round(v * 1000) / 1000 + 0;
    /** How far a point lies to the left of a line through c along u. */
    const off = (p, c, u) => u[0] * (p[1] - c[1]) - u[1] * (p[0] - c[0]);

    /** The drawing of a page that a storey's underlay shows, and its lines and texts. @param {any} got data/underlay-drawing `read` @param {any} item @param {string} storey @param {number} [part] from 1 @returns {{drawings: any[], which: number, items: any[]}} */
    function viewOf(got, item, storey, part) {
      const list = got.from !== 'dxf' ? apart.find(got.source, underlays.transformOf(item).factor) : []; const which = part ? part - 1 : apart.which(list, item, storey);
      return { drawings: list, which, items: list[which] ? apart.within(got.source.items, list[which], underlays.transformOf(item).factor) : got.source.items };
    }
    /** Whether a view is a part of a storey: by its title or the words at its match line. @param {any} view `viewOf`'s */
    const isPart = (view) => PART.test((view.drawings[view.which] || {}).name || '') || view.items.some((x) => x.kind === 'text' && MATCH.test(x.text));

    /**
     * The lines a view may be divided at: long, straight, near the words, with the whole view on one side. @param {any[]} items
     * @returns {Array<{u: number[], c: number[], ends: number[], side: number}>} the direction, a point, how far it reaches along the direction and the side the view lies on, best first
     */
    function matchLines(items) {
      const words = items.filter((x) => x.kind === 'text' && MATCH.test(x.text)); if (!words.length) return []; const segs = [];
      for (const x of items) if (x.kind === 'path') for (let i = 0; i + (x.closed ? 0 : 1) < x.pts.length; i++) { const a = x.pts[i]; const b = x.pts[(i + 1) % x.pts.length]; if (dist(a, b) > 0.5) segs.push({ a, b, l: dist(a, b), dashed: !!x.dashed }); }
      const found = /** @type {any[]} */ ([]);
      for (const s of segs) {
        const near = words.some((x) => { const w = x.text.length * 0.35 * x.h; const t = Math.max(0, Math.min(1, ((x.c[0] - s.a[0]) * (s.b[0] - s.a[0]) + (x.c[1] - s.a[1]) * (s.b[1] - s.a[1])) / (s.l * s.l))); const p = [s.a[0] + t * (s.b[0] - s.a[0]), s.a[1] + t * (s.b[1] - s.a[1])]; return Math.abs(p[1] - x.c[1]) < NEAR * MM && Math.abs(p[0] - x.c[0]) < w + BESIDE * MM; }); if (!near) continue;
        let u = [(s.b[0] - s.a[0]) / s.l, (s.b[1] - s.a[1]) / s.l]; if (u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0)) u = [-u[0], -u[1]];
        if (found.some((y) => Math.abs(y.u[0] * u[1] - y.u[1] * u[0]) < 0.003 && Math.abs(off(s.a, y.c, y.u)) < 0.3 * MM)) continue;
        const on = segs.filter((y) => Math.abs(off(y.a, s.a, u)) < 0.3 * MM && Math.abs(off(y.b, s.a, u)) < 0.3 * MM); const t = on.flatMap((y) => [y.a, y.b]).map((p) => (p[0] - s.a[0]) * u[0] + (p[1] - s.a[1]) * u[1]); const ends = [Math.min(...t), Math.max(...t)]; if (ends[1] - ends[0] < LEAST * MM) continue;
        // On one side of it but for what reaches a little over.
        const at = segs.map((y) => [off([(y.a[0] + y.b[0]) / 2, (y.a[1] + y.b[1]) / 2], s.a, u), y.l]).filter(([d]) => Math.abs(d) > NEAR * MM); const sum = (f) => at.filter(([d]) => f * d > 0).reduce((n, [, l]) => n + l, 0); const [left, right] = [sum(1), sum(-1)]; if (Math.min(left, right) > 0.08 * (left + right)) continue;
        found.push({ u, c: s.a.slice(), ends, side: left > right ? 1 : -1, rank: (on.some((y) => y.dashed) || on.length > 5 ? 1e6 : 0) + ends[1] - ends[0] });
      }
      return found.sort((a, b) => b.rank - a.rank).map(({ u, c, ends, side }) => ({ u, c, ends, side }));
    }
    /** A line in the storey's plane. @param {any} x with u and c @param {(p: number[]) => number[]} to */
    const placed = (x, to) => { const a = to(x.c); const b = to([x.c[0] + x.u[0], x.c[1] + x.u[1]]); const l = dist(a, b) || 1; return Object.assign({}, x, { c: a, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], far: l }); };
    /** How far apart two lines lie, at worst over a length (m). */
    const between = (x, y, length) => Math.max(Math.abs(off(x.c, y.c, y.u)), Math.abs(off([x.c[0] + x.u[0] * length, x.c[1] + x.u[1] * length], y.c, y.u)));

    /**
     * How two halves lie to each other: by the grid lines both name and by the match line. @param {any} a {item, view} @param {any} b
     * @returns {{by: string[], worst: number, tags: string[], lines: any[]|null}} worst: how far apart (m) what they share lies at most, Infinity when they share nothing; lines: the match line in each one's own coordinates
     */
    function compare(a, b) {
      const to = [a, b].map((x) => underlays.transformOf(x.item).to); const by = []; let worst = 0; const [ga, gb] = [a, b].map((x, i) => pages.gridOf({ items: x.view.items }).map((y) => placed(y, to[i])));
      const tags = []; for (const x of ga) { const y = gb.find((z) => z.tag === x.tag); if (y) { tags.push(x.tag); worst = Math.max(worst, between(x, y, 10)); } } if (tags.length) by.push('grid');
      let lines = /** @type {any[]|null} */ (null); let best = Infinity;
      for (const x of matchLines(a.view.items)) for (const y of matchLines(b.view.items)) { const [p, q] = [placed(x, to[0]), placed(y, to[1])]; const turn = p.u[0] * q.u[0] + p.u[1] * q.u[1]; if (Math.abs(turn) < 0.99 || p.side * q.side * Math.sign(turn) > 0) continue; const d = between(p, q, 10); if (d < best - 1e-6) { best = d; lines = [x, y]; } }
      if (lines) { by.push('line'); worst = Math.max(worst, best); } return { by, worst: by.length ? mm(worst) : Infinity, tags, lines };
    }

    /** Where a half goes by the match line of the one already laid: line on line and end on end, when they are as long. @param {any} a the one laid: {item, view} @param {any} b @returns {{origin: number[], rotation: number}|null} */
    function byLine(a, b) {
      const { to } = underlays.transformOf(a.item); const f = underlays.transformOf(b.item).factor;
      for (const x of matchLines(a.view.items)) for (const y of matchLines(b.view.items)) {
        const p = placed(x, to); if (Math.abs((p.ends[1] - p.ends[0]) * p.far - (y.ends[1] - y.ends[0]) * f) > AGREE) continue;
        const flip = p.side === y.side ? -1 : 1; const turn = Math.atan2(flip * p.u[1], flip * p.u[0]) - Math.atan2(y.u[1], y.u[0]); if (Math.abs(Math.sin(turn)) > 0.01 && Math.abs(Math.cos(turn)) > 0.01) continue; const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const end = p.ends[flip > 0 ? 0 : 1] * p.far; const want = [p.c[0] + p.u[0] * end, p.c[1] + p.u[1] * end]; const own = [y.c[0] + y.u[0] * y.ends[0], y.c[1] + y.u[1] * y.ends[0]];
        return { origin: [mm(want[0] - f * (c * own[0] - s * own[1])), mm(want[1] - f * (s * own[0] + c * own[1]))], rotation: Math.round(turn * 180 / Math.PI * 1e4) / 1e4 + 0 };
      }
      return null;
    }

    /** Whether two halves can be put together. @param {any} met `compare`'s */
    const agrees = (met) => !!met.lines && met.worst <= AGREE;
    /** The grid lines of an underlay, in its storey's plane. @param {{item: any, view: any}} a */
    const axesOf = (a) => { const { to } = underlays.transformOf(a.item); return pages.gridOf({ items: a.view.items }).map((x) => { const y = placed(x, to); return { tag: x.tag, u: y.u, c: y.c }; }); };
    /** What of a half's lines and texts is kept: that on its side of the match line. @param {any[]} items @param {any} line */
    function cut(items, line) {
      const at = (p) => off(p, line.c, line.u) * line.side; const out = [];
      for (const x of items) {
        if (x.kind !== 'path') { const p = x.c || x.pts[0]; if (p && at(p) >= 0) out.push(x); continue; } if (x.pts.every((p) => at(p) >= 0)) { out.push(x); continue; }
        const n = x.pts.length; let run = /** @type {number[][]} */ ([]); const runs = /** @type {number[][][]} */ ([]); const put = () => { if (run.length > 1) runs.push(run); run = []; }; const add = () => { for (const pts of runs) out.push(Object.assign({}, x, { pts, closed: false, curves: undefined, cut: true })); };
        for (let i = 0; i + (x.closed ? 0 : 1) < n; i++) {
          const a = x.pts[i]; const b = x.pts[(i + 1) % n]; const [da, db] = [at(a), at(b)]; if (da < 0 && db < 0) { put(); continue; } const m = da * db < 0 ? [a[0] + (b[0] - a[0]) * da / (da - db), a[1] + (b[1] - a[1]) * da / (da - db)] : null;
          if (da >= 0) { if (!run.length) run.push(a); run.push(m || b); if (m) put(); } else { put(); run = m ? [m, b] : [b]; }
        }
        put();
        // A closed one begins at a corner that is none of its ends.
        if (x.closed && runs.length > 1 && at(x.pts[0]) >= 0) { const last = /** @type {number[][]} */ (runs.pop()); runs[0] = last.concat(runs[0].slice(1)); } add();
      }
      return out;
    }
    /** The lines cut at the match line, in one piece again where the two halves have the same: a floor's opening that lies over it, a rail, a wall's face. @param {any[]} one @param {any[]} two @param {number} near */
    function sewn(one, two, near) {
      const all = one.concat(two); const free = new Set(all.filter((x) => x.kind === 'path' && x.cut && !x.closed)); const out = all.filter((x) => !free.has(x));
      const straight = (list) => list.filter((p, i) => { const [a, b] = [list[i - 1], list[i + 1]]; if (!a || !b) return true; const l = dist(a, b); return l < 1e-9 || Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l > 0.02 * MM; });
      /** How a path goes on at its end: a line cut in two goes straight on in the other half. */
      const way = (q) => { const [a, b] = [q[q.length - 2], q[q.length - 1]]; const l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      for (const x of Array.from(free)) {
        if (!free.delete(x)) continue; let pts = x.pts.slice(); let closed = false;
        for (let turns = 0, still = 0; still < 2 && turns < 1000; turns++) {
          const [p, u] = [pts[pts.length - 1], way(pts)]; let next = /** @type {any} */ (null); let mine = /** @type {number[][]} */ ([]);
          if (pts.length > 3 && dist(p, pts[0]) < near) { const v = way([pts[1], pts[0]]); if (u[0] * v[0] + u[1] * v[1] < -0.999) { pts.pop(); closed = true; break; } }
          for (const y of free) { if (y.layer !== x.layer) continue; for (const q of [y.pts, y.pts.slice().reverse()]) if (dist(q[0], p) < near) { const v = way([q[1], q[0]]); if (u[0] * v[0] + u[1] * v[1] < -0.999) { next = y; mine = q; } } if (next) break; }
          if (next) { free.delete(next); pts = pts.concat(mine.slice(1)); still = 0; } else { pts.reverse(); still++; }
        }
        pts = straight(pts); if (closed) pts = straight(pts.slice(1).concat([pts[0]])); out.push(Object.assign({}, x, { pts, closed }));
      }
      return out;
    }
    /** Items taken to another's coordinates. @param {any[]} items @param {(p: number[]) => number[]} by @param {number} scale */
    const moved = (items, by, scale) => items.map((x) => Object.assign({}, x, x.pts ? { pts: x.pts.map(by) } : {}, x.c ? { c: by(x.c) } : {}, x.r ? { r: x.r * scale } : {}, x.h ? { h: x.h * scale } : {}));

    /**
     * The drawing of an underlay, joined with the other parts of its storey among the model's underlays. @param {any} item @param {any} got its `read` @param {any[]} list the model's underlays
     * @param {{storey: string, part?: number, alone?: boolean, signal?: AbortSignal}} o alone: the others are left out whatever they are
     * @returns {Promise<{source: any, drawings: any[], which: number, joined: Array<{underlay: number, by: string[], off: number, name: string}>, apart: Array<{underlay: number, off: number|null, name: string}>}>}
     *   joined: those put together with it, with what both have and how far apart that lies (m); apart: those that belong to it but do not agree, off null when nothing tells
     */
    async function read(item, got, list, o) {
      const view = viewOf(got, item, o.storey, o.part); const out = { source: got.source, drawings: view.drawings, which: view.which, joined: /** @type {any[]} */ ([]), apart: /** @type {any[]} */ ([]) }; if (o.alone || got.from !== 'pdf' || !isPart(view)) return out;
      let items = view.items; const own = underlays.transformOf(item);
      for (const [i, x] of list.entries()) {
        if (x.kind !== 'pdf' || x.storey !== item.storey || (x.dataset === item.dataset && (x.file || '') === (item.file || '') && (x.page || 1) === (item.page || 1))) continue;
        const read = await drawings.read(x, { signal: o.signal }); if (read.from !== 'pdf') continue; const other = viewOf(read, x, o.storey); if (!isPart(other)) continue; const name = (other.drawings[other.which] || {}).name || x.file || '';
        const met = compare({ item, view }, { item: x, view: other }); if (!agrees(met)) { out.apart.push({ underlay: i + 1, off: Number.isFinite(met.worst) ? met.worst : null, name }); continue; }
        const { to, factor } = underlays.transformOf(x); items = sewn(cut(items, met.lines[0]), moved(cut(other.items, met.lines[1]), (p) => own.from(to(p)), factor / own.factor), 0.02 / own.factor); out.joined.push({ underlay: i + 1, by: met.by, off: met.worst, name });
      }
      if (out.joined.length) out.source = Object.assign({}, got.source, { items: items.map((x, i) => Object.assign({}, x, { id: i + 1 })), joined: true }); return out;
    }
    return { MATCH, PART, viewOf, isPart, matchLines, compare, agrees, axesOf, byLine, read };
  });
})();
