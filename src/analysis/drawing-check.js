// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The model against its drawing (P-2831): the walls, the doors, windows and openings, the columns and the rooms of a drawing that lies
 * under a storey (data/underlays), read as *Bygg delar* reads them (data/underlay-drawing, data/drawing-parts), against those of the
 * model's plan (data/ifc-step). The answer is in model health's form (ui/kinds/check-list): what the model lacks, what only the model
 * has, what lies elsewhere and how many millimetres, what has another size, and what is of another kind or name.
 *
 * - `compare` is the comparison alone, in the storey's plane in metres. Walls are compared by points along their middle lines, not wall
 *   by wall, since a drawing and a model cut the same wall in different places: what lies on its place is taken first, and only what is
 *   then left over is looked for at the side.
 * - Nothing is guessed. A kind the drawing gave none of is not tried, a part read with doubt is told apart from one that is
 *   missing, and what could not be read is counted. A drawing that lies a little off as a whole is told of and reckoned with; one that
 *   does not fit the model at all is not compared.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/drawing-check', ['data/datasets', 'data/model', 'data/ifc-step', 'data/underlays', 'data/underlay-drawing', 'data/drawing-parts', 'data/drawings-apart', 'analysis/model-health', 'viz/ol-storey', 'ui/i18n', 'data/drawing-halves'], (datasets, model, ifcStep, underlays, underlayDrawing, parts, apart, health, olStorey, i18n, halves) => {
    const t = i18n.t;
    const CHECKS = [{ id: 'A01', severity: 'major' }, { id: 'A02', severity: 'major' }, { id: 'A03', severity: 'major' }, { id: 'A04', severity: 'major' }, { id: 'A05', severity: 'minor' }, { id: 'A06', severity: 'info' }];
    const KINDS = ['wall', 'door', 'window', 'opening', 'column', 'space'];
    /** What differs less is alike (m), how far off a part is looked for (m), and how much a room's area may differ (percent). */
    const LIMITS = { exact: 0.02, near: 0.5, area: 3 };
    /** Between two points tried along a wall, the shortest stretch told of, and how much of the walls must fit for the drawing to lie on the model. */
    const STEP = 0.1; const RUN = 0.5; const FITS = 0.2;
    const EXAMPLES = 20; const MOST = 5000;
    /** What makes it doubtful that there is a part at all, not only how it is made. */
    const DOUBTS = ['dashed', 'short', 'broken', 'below', 'low', 'gap', 'off', 'closed', 'shape'];
    const doubted = (/** @type {any} */ x) => (x.why || []).some((/** @type {string} */ w) => DOUBTS.includes(w)) || !!x.off;
    const mm = (/** @type {number} */ v) => Math.round(v * 1000) || 0; // never −0
    const dist = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const middle = (/** @type {number[]} */ list) => { const s = list.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    const areaOf = (/** @type {number[][]} */ r) => Math.abs(r.reduce((sum, p, i) => { const q = r[(i + 1) % r.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const open = (/** @type {number[][]} */ r) => (r.length > 1 && dist(r[0], r[r.length - 1]) < 1e-9 ? r.slice(0, -1) : r);

    // ---------------------------------------------------------------------------- the lines
    /** A line's pieces with the way they go and where they begin along it. @param {number[][]} pts */
    function piecesOf(pts) {
      const out = /** @type {any[]} */ ([]); let from = 0;
      for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); if (l > 1e-6) { out.push({ a: pts[i - 1], u: [(pts[i][0] - pts[i - 1][0]) / l, (pts[i][1] - pts[i - 1][1]) / l], l, from }); from += l; } }
      return { list: out, length: from };
    }
    const offOf = (/** @type {any} */ s, /** @type {number[]} */ p) => { const x = p[0] - s.a[0]; const y = p[1] - s.a[1]; return { along: x * s.u[0] + y * s.u[1], off: s.u[0] * y - s.u[1] * x }; };
    /** The points tried along a line, `trim` from its ends. @param {any} line piecesOf's @param {number} trim */
    function pointsOf(line, trim) {
      const room = line.length - 2 * Math.min(trim, Math.max(0, line.length / 2 - STEP)); const n = Math.max(1, Math.round(room / STEP)); const out = [];
      for (let i = 0; i <= n; i++) {
        const s = (line.length - room) / 2 + room * i / n; const p = line.list.find((/** @type {any} */ x) => s <= x.from + x.l + 1e-9) || line.list[line.list.length - 1];
        out.push({ s, p: [p.a[0] + p.u[0] * (s - p.from), p.a[1] + p.u[1] * (s - p.from)], u: p.u });
      }
      return out;
    }
    /**
     * A wall of the model by the line in the middle of it: its axis may lie at a face, and a drawing shows the faces.
     * @param {number[][]|null} axis @param {number[][]} ring its outline @returns {{pts: number[][], t: number}|null}
     */
    function bandOf(axis, ring) {
      const r = open(ring || []); let pts = axis && axis.length > 1 ? axis : null;
      if (!pts) {
        if (r.length < 3) return null;
        let best = [r[0], r[1]]; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (dist(p, q) > dist(best[0], best[1])) best = [p, q]; }); pts = best;
      }
      const line = piecesOf(pts); if (!line.list.length) return null; if (r.length < 3) return { pts, t: 0 };
      const off = r.map((p) => { let near = line.list[0]; let least = Infinity; for (const s of line.list) { const q = offOf(s, p); const d = Math.abs(q.off) + Math.max(0, -q.along, q.along - s.l); if (d < least) { least = d; near = s; } } return offOf(near, p).off; });
      const [lo, hi] = [Math.min(...off), Math.max(...off)]; const straight = line.list.length === 1; const s = line.list[0];
      // An outline that is no band (a wall drawn round a corner in one) keeps its axis, as thick as its area says.
      if (areaOf(r) < 0.75 * (hi - lo) * line.length) return { pts, t: areaOf(r) / line.length };
      const c = (lo + hi) / 2;
      if (straight) { const along = r.map((p) => offOf(s, p).along); return { pts: [Math.min(...along), Math.max(...along)].map((k) => [s.a[0] + s.u[0] * k - s.u[1] * c, s.a[1] + s.u[1] * k + s.u[0] * c]), t: hi - lo }; }
      return { pts: pts.map((p, i) => { const u = line.list[Math.min(i, line.list.length - 1)].u; return [p[0] - u[1] * c, p[1] + u[0] * c]; }), t: hi - lo };
    }

    /** The model's walls as pieces to look among, near a point. @param {any[]} walls @param {number} reach */
    function indexOf(walls, reach) {
      const cell = Math.max(1, reach * 2); const cells = new Map(); const at = (/** @type {number} */ v) => Math.floor(v / cell);
      const list = walls.flatMap((w) => w.line.list.map((/** @type {any} */ s, /** @type {number} */ i) => ({ w, s, first: i === 0, last: i === w.line.list.length - 1 })));
      for (const x of list) {
        const slack = x.w.t / 2 + reach; const b = [x.s.a[0] + x.s.u[0] * x.s.l, x.s.a[1] + x.s.u[1] * x.s.l];
        // Along the piece, so that a long wall at a slant does not lie in every cell of its box.
        const n = Math.max(1, Math.ceil(x.s.l / cell)); const seen = new Set();
        for (let k = 0; k <= n; k++) { const p = [x.s.a[0] + (b[0] - x.s.a[0]) * k / n, x.s.a[1] + (b[1] - x.s.a[1]) * k / n]; for (let i = at(p[0] - slack) - 1; i <= at(p[0] + slack) + 1; i++) for (let j = at(p[1] - slack) - 1; j <= at(p[1] + slack) + 1; j++) seen.add(i + ',' + j); }
        for (const key of seen) { const l = cells.get(key); if (l) l.push(x); else cells.set(key, [x]); }
      }
      /** The wall nearest across a point that goes its way. @param {number[]} p @param {number[]} u @param {number} limit @param {(w: any, bin: number) => boolean} [free] */
      return (p, u, limit, free) => {
        let best = /** @type {any} */ (null);
        for (const x of cells.get(at(p[0]) + ',' + at(p[1])) || []) {
          if (Math.abs(u[0] * x.s.u[1] - u[1] * x.s.u[0]) > 0.12) continue;
          const { along, off } = offOf(x.s, p); const past = x.w.t / 2 + STEP;
          if (along < (x.first ? -past : -0.01) || along > x.s.l + (x.last ? past : 0.01) || Math.abs(off) > limit) continue;
          const s = Math.min(x.w.line.length, Math.max(0, x.s.from + along)); if (free && !free(x.w, Math.floor(s / STEP))) continue;
          if (!best || Math.abs(off) < Math.abs(best.off)) best = { w: x.w, s, off, n: [-x.s.u[1], x.s.u[0]] };
        }
        return best;
      };
    }
    /** Stretches of points where `ok` holds, each at least RUN long, or the whole line. @param {any[]} pts @param {(p: any, i: number) => boolean} ok */
    function stretches(pts, ok) {
      const out = /** @type {any[]} */ ([]); let run = /** @type {any[]} */ ([]); const end = () => { if (run.length && (run.length === pts.length || run[run.length - 1].s - run[0].s >= RUN)) out.push({ from: run[0], to: run[run.length - 1], mid: run[Math.floor(run.length / 2)], length: run[run.length - 1].s - run[0].s, whole: run.length === pts.length }); run = []; };
      pts.forEach((p, i) => { if (ok(p, i)) run.push(p); else end(); }); end();
      return out;
    }
    /** How far the drawing lies off the model as a whole: the move that brings most of its walls on the model's. @param {any[]} hits {n, off} @param {number} exact */
    function shiftOf(hits, exact) {
      const solve = (/** @type {any[]} */ list) => {
        let [a, b, c, p, q] = [1e-6, 0, 1e-6, 0, 0]; for (const h of list) { a += h.n[0] * h.n[0]; b += h.n[0] * h.n[1]; c += h.n[1] * h.n[1]; p += h.n[0] * h.off; q += h.n[1] * h.off; }
        const det = a * c - b * b; return Math.abs(det) < 1e-9 ? [0, 0] : [(c * p - b * q) / det, (a * q - b * p) / det];
      };
      const miss = (/** @type {any} */ h, /** @type {number[]} */ v) => Math.abs(h.off - h.n[0] * v[0] - h.n[1] * v[1]); const share = (/** @type {number[]} */ v) => hits.filter((h) => miss(h, v) <= exact).length / Math.max(1, hits.length);
      let v = solve(hits); for (let i = 0; i < 6; i++) { const near = hits.slice().sort((x, y) => miss(x, v) - miss(y, v)).slice(0, Math.max(4, Math.ceil(hits.length * 0.7))); v = solve(near); }
      return hits.length > 10 && Math.hypot(v[0], v[1]) > exact / 2 && share(v) >= 0.7 && share(v) > share([0, 0]) + 0.2 ? v : [0, 0];
    }

    /** The two sides of the least box round an outline, along its longest side, the longer first. @param {number[][]} ring */
    function sidesOf(ring) {
      const r = open(ring); let u = [1, 0]; let long = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; const l = dist(p, q); if (l > long + 1e-6) { long = l; u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; } });
      const span = (/** @type {(p: number[]) => number} */ f) => { const v = r.map(f); return Math.max(...v) - Math.min(...v); };
      return [span((p) => p[0] * u[0] + p[1] * u[1]), span((p) => p[1] * u[0] - p[0] * u[1])].sort((a, b) => b - a);
    }
    const centreOf = (/** @type {number[][]} */ ring) => { const r = open(ring); let a = 0; let x = 0; let y = 0; const o = r[0]; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; const k = (p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1]); a += k; x += k * (p[0] + q[0] - 2 * o[0]); y += k * (p[1] + q[1] - 2 * o[1]); }); return Math.abs(a) < 1e-12 ? o.slice() : [o[0] + x / (3 * a), o[1] + y / (3 * a)]; };
    /** Pairs of the two lists, the cheapest first, each taken once. @param {any[]} from @param {any[]} to @param {(a: any, b: any) => number} cost Infinity: no pair */
    function pairs(from, to, cost) {
      const all = []; for (const a of from) for (const b of to) { const c = cost(a, b); if (Number.isFinite(c)) all.push({ a, b, c }); }
      const [left, right] = [new Set(from), new Set(to)]; const got = [];
      for (const x of all.sort((p, q) => p.c - q.c)) if (left.has(x.a) && right.has(x.b)) { left.delete(x.a); right.delete(x.b); got.push(x); }
      return { got, left: Array.from(left), right: Array.from(right) };
    }
    const plain = (/** @type {any} */ v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();

    /**
     * What differs between a drawing's finds and the model's parts, all in one plane and in metres.
     * @param {any} finds data/drawing-parts `recognise` without anything existing @param {any} have modelOf's
     * @param {{exact?: number, near?: number, area?: number}} [limits]
     * @returns {{fits: boolean, share: number, shift: number[], rows: any[], bare: Array<{kind: string, n: number}>, read: Record<string, number>, tried: Record<string, number>}}
     *   rows: {check, kind, part: the model's or null, find: the drawing's or null, at, off: metres, way: the move the model's part would need, drawn, modelled, length, whole};
     *   bare: the kinds the model has and the drawing gave none of
     */
    function compare(finds, have, limits = {}) {
      const o = Object.assign({}, LIMITS, limits); const rows = /** @type {any[]} */ ([]); const add = (/** @type {string} */ check, /** @type {any} */ row) => { rows.push(Object.assign({ check, part: null, find: null }, row)); };
      const walls = have.walls.map((/** @type {any} */ w) => Object.assign({}, w, { line: piecesOf(w.pts), used: new Set(), hits: [] })).filter((/** @type {any} */ w) => w.line.list.length); const near = indexOf(walls, o.near);
      const drawn = finds.walls.map((/** @type {any} */ w) => ({ find: w, t: w.t, line: piecesOf(parts.axisOf(w)) })).filter((/** @type {any} */ w) => w.line.list.length);
      for (const w of drawn) w.pts = pointsOf(w.line, w.t / 2 + STEP / 2);
      const all = drawn.flatMap((/** @type {any} */ w) => w.pts); const first = all.map((/** @type {any} */ p) => near(p.p, p.u, o.near)).filter(Boolean);
      const share = all.length ? first.length / all.length : 1; const read = Object.fromEntries(KINDS.map((k) => [k, (k === 'wall' ? finds.walls : k === 'column' ? finds.columns : k === 'space' ? finds.spaces : finds.openings.filter((/** @type {any} */ x) => x.kind === k)).length]));
      const own = { wall: have.walls, column: have.columns, space: have.spaces, door: have.openings.filter((/** @type {any} */ x) => x.kind === 'door'), window: have.openings.filter((/** @type {any} */ x) => x.kind === 'window') };
      const tried = Object.fromEntries(Object.entries(own).map(([k, list]) => [k, list.length])); const bare = Object.entries(own).filter(([k, list]) => !read[k] && list.some((/** @type {any} */ x) => !x.aside)).map(([kind, list]) => ({ kind, n: list.filter((/** @type {any} */ x) => !x.aside).length }));
      if (drawn.length && walls.length && share < FITS) return { fits: false, share, shift: [0, 0], rows: [], bare, read, tried };
      const shift = shiftOf(first, o.exact); const to = (/** @type {number[]} */ p) => [p[0] - shift[0], p[1] - shift[1]];

      // The walls: what lies on its place first, then what is left at the side of what nothing lies on.
      for (const w of drawn) w.got = w.pts.map((/** @type {any} */ p) => { const h = near(to(p.p), p.u, o.exact); if (h) for (const k of [-1, 0, 1]) h.w.used.add(Math.floor(h.s / STEP) + k); return h; });
      const taken = walls.map((/** @type {any} */ w) => new Set(w.used)); walls.forEach((/** @type {any} */ w, /** @type {number} */ i) => { w.taken = taken[i]; });
      for (const w of drawn) w.pts.forEach((/** @type {any} */ p, /** @type {number} */ i) => {
        if (!w.got[i]) { const h = near(to(p.p), p.u, o.near, (m, bin) => !m.taken.has(bin)); if (h) { w.got[i] = h; for (const k of [-1, 0, 1]) h.w.used.add(Math.floor(h.s / STEP) + k); } }
        if (w.got[i]) w.got[i].w.hits.push({ off: w.got[i].off, n: w.got[i].n, t: w.t, at: to(p.p) });
      });
      for (const w of drawn) for (const x of stretches(w.pts, (_p, i) => !w.got[i])) add(doubted(w.find) ? 'A06' : 'A01', { kind: 'wall', find: w.find, at: to(x.mid.p), length: x.whole ? w.line.length : x.length, whole: x.whole, drawn: w.t });
      for (const w of walls) {
        if (w.hits.length) {
          const thick = middle(w.hits.map((/** @type {any} */ h) => h.t)); const differs = w.t > 0 && Math.abs(thick - w.t) > o.exact; const far = w.hits.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => Math.abs(a.off) - Math.abs(b.off))[Math.floor((w.hits.length - 1) * 0.9)];
          // A wall that keeps one face and is thicker has its middle elsewhere, and is not moved.
          if (Math.abs(far.off) > o.exact + (differs ? Math.abs(thick - w.t) / 2 : 0)) add('A03', { kind: 'wall', part: w, at: far.at, off: Math.abs(far.off), way: [far.n[0] * far.off, far.n[1] * far.off] });
          if (differs) add('A04', { kind: 'wall', part: w, at: w.hits[Math.floor(w.hits.length / 2)].at, off: Math.abs(thick - w.t), drawn: thick, modelled: w.t });
        }
        if (w.aside || !read.wall) continue;
        for (const x of stretches(pointsOf(w.line, w.t / 2 + STEP / 2), (p) => !w.used.has(Math.floor(p.s / STEP)))) add('A02', { kind: 'wall', part: w, at: x.mid.p, length: x.whole ? w.line.length : x.length, whole: x.whole });
      }

      // The openings, by their middles; one is moved when it lies elsewhere along its wall.
      const holes = pairs(finds.openings, have.openings, (a, b) => { const d = dist(to(a.at), b.at); return d <= o.near ? d + (a.kind === b.kind ? 0 : 0.15) : Infinity; });
      for (const { a, b } of holes.got) {
        const l = dist(a.pts[0], a.pts[1]) || 1; const u = [(a.pts[1][0] - a.pts[0][0]) / l, (a.pts[1][1] - a.pts[0][1]) / l]; const p = to(a.at); const along = (p[0] - b.at[0]) * u[0] + (p[1] - b.at[1]) * u[1]; const differs = b.width > 0 && Math.abs(a.width - b.width) > o.exact;
        const row = { kind: b.kind, part: b, find: a, at: b.at };
        if (Math.abs(along) > o.exact + (differs ? Math.abs(a.width - b.width) / 2 : 0)) add('A03', Object.assign({ off: Math.abs(along), way: [u[0] * along, u[1] * along] }, row));
        if (differs) add('A04', Object.assign({ off: Math.abs(a.width - b.width), drawn: a.width, modelled: b.width }, row));
        if (a.kind !== b.kind && a.kind !== 'opening') add('A05', Object.assign({ drawn: a.kind, modelled: b.kind }, row));
      }
      for (const a of holes.left) add(doubted(a) ? 'A06' : 'A01', { kind: a.kind, find: a, at: to(a.at), drawn: a.width, whole: true });
      for (const b of holes.right) if (b.kind !== 'opening' && !b.aside && read[b.kind]) add('A02', { kind: b.kind, part: b, at: b.at, whole: true });

      const posts = pairs(finds.columns, have.columns, (a, b) => { const d = dist(to(centreOf(a.ring)), centreOf(b.ring)); return d <= o.near ? d : Infinity; });
      for (const { a, b, c } of posts.got) {
        const [p, q] = [to(centreOf(a.ring)), centreOf(b.ring)]; const [x, y] = [sidesOf(a.ring), sidesOf(b.ring)]; const off = Math.max(Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1]));
        if (c > o.exact) add('A03', { kind: 'column', part: b, find: a, at: q, off: c, way: [p[0] - q[0], p[1] - q[1]] });
        if (off > o.exact) add('A04', { kind: 'column', part: b, find: a, at: q, off, drawn: x, modelled: y });
      }
      for (const a of posts.left) add(doubted(a) ? 'A06' : 'A01', { kind: 'column', find: a, at: to(centreOf(a.ring)), drawn: sidesOf(a.ring), whole: true });
      if (read.column) for (const b of posts.right) if (!b.aside) add('A02', { kind: 'column', part: b, at: centreOf(b.ring), whole: true });

      // The rooms, by where they lie; their numbers and names are only compared.
      const words = (/** @type {any} */ b) => [b.name, b.called].map(plain).filter(Boolean);
      const rooms = pairs(finds.spaces, have.spaces, (a, b) => { const c = centreOf(b.ring); const p = to(a.at); const back = [c[0] + shift[0], c[1] + shift[1]]; return parts.inside(b.ring, p) || parts.inside(a.ring, back) ? dist(to(centreOf(a.ring)), c) + (a.number && words(b).includes(plain(a.number)) ? 0 : 0.5) : Infinity; });
      for (const { a, b } of rooms.got) {
        const [x, y] = [areaOf(open(a.ring)), areaOf(open(b.ring))]; const row = { kind: 'space', part: b, find: a, at: centreOf(b.ring) };
        if (Math.abs(x - y) > Math.max(0.1, x * o.area / 100)) add('A04', Object.assign({ off: null, drawn: x, modelled: y }, row));
        const own2 = words(b); const said = [a.number, a.name].filter(Boolean); if (said.length && said.some((w) => !own2.some((v) => v === plain(w) || (' ' + v + ' ').includes(' ' + plain(w) + ' ')))) add('A05', Object.assign({ drawn: said.join(' '), modelled: [b.name, b.called].filter(Boolean).join(' ') }, row));
      }
      for (const a of rooms.left) add(doubted(a) || (!a.name && !a.number) ? 'A06' : 'A01', { kind: 'space', find: a, at: to(a.at), drawn: areaOf(open(a.ring)), whole: true });
      if (read.space) for (const b of rooms.right) if (!b.aside) add('A02', { kind: 'space', part: b, at: centreOf(b.ring), whole: true });
      return { fits: true, share, shift, rows, bare, read, tried };
    }

    // ---------------------------------------------------------------------------- the two sides
    /**
     * A storey's parts as the comparison has them. `aside`: one a drawing need not show (over the cut, under the floor, from another
     * storey), which is matched but never told of as too much. @param {any} plan a storey of data/ifc-step's `plan`
     */
    function modelOf(plan) {
      const out = { walls: /** @type {any[]} */ ([]), openings: /** @type {any[]} */ ([]), columns: /** @type {any[]} */ ([]), spaces: /** @type {any[]} */ ([]) }; const axes = new Map((plan.axes || []).map((/** @type {any} */ x) => [x.id, x.pts]));
      const facts = (/** @type {any} */ x) => ({ id: x.id, guid: x.guid || '', typ: x.type || '', name: x.name || '', aside: !!(x.over || x.low || x.home) });
      const seen = new Set();
      for (const x of (plan.outlines || []).concat(plan.further || [])) {
        const ring = x.rings && x.rings[0]; if (!ring || ring.length < 3) continue; const own = facts(x);
        if (/Wall/.test(x.type)) { const b = bandOf(x.axis ? x.axis.pts : axes.get(x.id) || null, ring); if (b) { seen.add(x.id); out.walls.push(Object.assign(own, b)); } } else if (/Column/.test(x.type)) out.columns.push(Object.assign(own, { ring })); else if (/Space/.test(x.type)) out.spaces.push(Object.assign(own, { ring, called: x.called || '' }));
      }
      for (const x of plan.axes || []) if (/Wall/.test(x.type) && !seen.has(x.id) && x.pts && x.pts.length > 1) out.walls.push(Object.assign(facts(x), { pts: x.pts, t: 0 }));
      const filled = new Set(); const byWall = new Map(out.walls.map((w) => [w.id, w]));
      for (const x of (plan.fills || []).concat(plan.furtherFills || [])) {
        if (x.void !== undefined) filled.add(x.void); if (!x.origin) continue; const a = x.angle || 0; const w = Number(x.width) || 0; const wall = byWall.get(x.wall);
        out.openings.push(Object.assign(facts(x), { kind: /Door/.test(x.type) ? 'door' : 'window', at: [x.origin[0] + Math.cos(a) * w / 2, x.origin[1] + Math.sin(a) * w / 2], width: w || null }, wall && wall.aside ? { aside: true } : {}));
      }
      for (const x of plan.voids || []) {
        const wall = byWall.get(x.wall); if (filled.has(x.id) || !wall || !x.ring) continue; const u = piecesOf(wall.pts).list[0].u; const v = x.ring.map((/** @type {number[]} */ p) => p[0] * u[0] + p[1] * u[1]);
        out.openings.push({ id: x.id, guid: x.guid || '', typ: 'IfcOpeningElement', name: '', aside: true, kind: 'opening', at: centreOf(x.ring), width: Math.max(...v) - Math.min(...v) });
      }
      return out;
    }
    /** The storey an underlay lies under, by the name the plan view gives it: its name, or building/storey. @param {any[]} storeys @param {string} key */
    const storeyOf = (storeys, key) => storeys.find((x) => x.name === key) || storeys.find((x) => x.building && `${x.building}/${x.name}` === key) || storeys.find((x) => x.guid === key || x.gid === key) || null;
    /** The least box round a storey's parts. @param {any} have */
    function boxOf(have) { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of have.walls.flatMap((/** @type {any} */ w) => w.pts).concat(have.columns.concat(have.spaces).flatMap((/** @type {any} */ x) => x.ring))) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; }
    /** Which of a file's drawings lies on the storey: the one that covers most of it where the underlay lies now. */
    function drawingOn(/** @type {any[]} */ list, /** @type {any} */ item, /** @type {any} */ have, /** @type {any} */ tr) {
      if (item.drawing !== undefined && list[item.drawing]) return list[item.drawing];
      if (apart.isGuess(list)) return null; // a scanned sheet's drawings are only proposed: read whole until a person has taken one
      const b = boxOf(have); let best = null; let most = 0;
      for (const d of list) { const c = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => tr.to([d.box[i], d.box[j]])); const [xs, ys] = [c.map((p) => p[0]), c.map((p) => p[1])]; const over = Math.max(0, Math.min(b[2], Math.max(...xs)) - Math.max(b[0], Math.min(...xs))) * Math.max(0, Math.min(b[3], Math.max(...ys)) - Math.max(b[1], Math.min(...ys))); if (over > most) { most = over; best = d; } }
      return best || list[apart.forStorey(list, item.storey)] || null;
    }

    /** The model's drawings, those a check can read, each with its name. @param {string} id @returns {Promise<Array<{item: any, name: string, key: string}>>} */
    async function drawingsOf(id) {
      const items = await underlays.read(id); const out = [];
      for (const item of items) { const ds = await datasets.get(item.dataset); const name = [ds ? ds.name : '', item.file && ds && item.file !== ds.name ? item.file : '', item.kind === 'pdf' && item.page > 1 ? t('drawcheck.page', { n: item.page }) : ''].filter(Boolean).join(', '); out.push({ item, name, gone: !ds, key: [item.dataset, item.file || '', item.page || '', item.storey].join('|') }); }
      return out;
    }
    const roleWords = (/** @type {any} */ list) => Object.fromEntries((list || []).map((/** @type {any} */ x) => [x.name, x.role || '']));

    /**
     * Compares a model with the drawings under its storeys. @param {string} datasetId
     * @param {{drawing?: string|null, storey?: string|null, layers?: Array<{name: string, role: string}>, exact?: number, near?: number, area?: number, signal?: AbortSignal}} [options]
     *   drawing: one of them by `key`, or by its dataset's id or name; layers: what layers and blocks are, where their names do not say it
     * @returns {Promise<any>} as analysis/model-health `run`, with `rows`, `drawings` (each {name, storey, from, read, tried, share, shift, scale, grain, left, layers, blocks}) and `unread`; `none` when there is no drawing to compare with
     */
    async function run(datasetId, options = {}) {
      const ds = await datasets.get(datasetId); const file = ds ? await model.original(datasetId) : null; if (!file) throw new Error(t('clash.err.nofile', { name: ds ? ds.name : datasetId }));
      const t0 = performance.now(); const limits = { exact: options.exact || LIMITS.exact, near: options.near || LIMITS.near, area: options.area ?? LIMITS.area };
      const known = await drawingsOf(datasetId); const want = plain(options.drawing);
      const chosen = known.filter((x) => (!want || x.key === options.drawing || x.item.dataset === options.drawing || plain(x.name) === want || plain(x.name).startsWith(want + ',')) && (!options.storey || plain(x.item.storey) === plain(options.storey)));
      if (want && known.length && !known.some((x) => x.key === options.drawing || x.item.dataset === options.drawing || plain(x.name) === want || plain(x.name).startsWith(want + ','))) throw new Error(t('drawcheck.err.drawing', { name: options.drawing, list: known.map((x) => x.name).join(', ') }));
      const rows = /** @type {any[]} */ ([]); const unread = /** @type {any[]} */ ([]); const drawings = /** @type {any[]} */ ([]); const plans = chosen.length ? (await ifcStep.plan(file.bytes)).storeys : [];
      const whole = new Set(); for (const x of chosen) {
        const said = { name: x.name, storey: x.item.storey }; const storey = storeyOf(plans, x.item.storey); if (!storey) { unread.push(Object.assign({ why: 'storey' }, said)); continue; }
        try {
          const read = await underlayDrawing.read(x.item, { signal: options.signal }); const tr = underlays.transformOf(x.item); const have = modelOf(storey);
          // A storey divided on two sheets is tried whole, once.
          const list = known.map((y) => y.item); if (whole.has(list.indexOf(x.item))) continue; const both = await halves.read(x.item, read, list, { storey: x.item.storey, signal: options.signal }); for (const y of both.joined) whole.add(y.underlay - 1); const view = both.drawings[both.which]; const saidScale = (view && view.scale) || read.scale.own; const session = await parts.open(both.source, tr.factor);
          try {
            const roles = roleWords(options.layers); const pick = (/** @type {any[]} */ list) => Object.fromEntries(list.map((l) => [l.name, l.name in roles ? roles[l.name] : l.guess || ''])); const layers = pick(session.summary.layers); const blocks = pick(session.summary.blocks);
            const own = drawingOn(session.summary.drawings || [], x.item, have, tr);
            const finds = await session.recognise({ place: { origin: x.item.origin, factor: tr.factor, angle: (Number(x.item.rotation) || 0) * Math.PI / 180, swapped: !!x.item.swapped }, layers, blocks, area: own ? apart.areaOf(own, tr.factor) : null });
            // A page's and a picture's lines are no more exact than they were drawn or scanned.
            const grain = (Number(read.source.grain) || 0) * tr.factor; const exact = Math.max(limits.exact, 2 * grain); const got = compare(finds, have, Object.assign({}, limits, { exact }));
            const one = Object.assign({ from: read.from, read: got.read, tried: got.tried, share: got.share, shift: got.shift.map(mm), exact: mm(exact), scale: saidScale && Math.abs(saidScale - x.item.scale) > 0.01 * x.item.scale ? { said: saidScale, laid: x.item.scale } : null,
              left: Object.entries(finds.left).filter(([k, n]) => Number(n) > 0 && !['direction', 'nolabel', 'alone'].includes(k)).map(([key, n]) => ({ key, n })), layers: session.summary.layers.map((/** @type {any} */ l) => ({ name: l.name, role: layers[l.name] })), blocks: session.summary.blocks.map((/** @type {any} */ l) => ({ name: l.name, role: blocks[l.name] })) }, said);
            drawings.push(one);
            if (!got.fits) { unread.push(Object.assign({ why: 'place', share: Math.round(got.share * 100) }, said)); continue; }
            if (!KINDS.some((k) => got.read[k])) { unread.push(Object.assign({ why: 'empty' }, said)); continue; }
            for (const b of got.bare) unread.push(Object.assign({ why: 'kind', kind: b.kind, n: b.n }, said));
            if (one.left.length) unread.push(Object.assign({ why: 'left', left: one.left }, said));
            const frame = olStorey.frameOf(storey); for (const r of got.rows) rows.push(Object.assign(r, { drawing: x.name, storey: x.item.storey, world: olStorey.toWorld(frame, r.at) }));
          } finally { session.close(); }
        } catch (err) { if (options.signal && options.signal.aborted) throw err; D.log('drawing-check', err); unread.push(Object.assign({ why: 'failed', error: String((err && /** @type {any} */ (err).message) || err) }, said)); }
      }
      const checks = /** @type {Record<string, any>} */ ({}); const compared = drawings.some((d) => !unread.some((u) => ['place', 'empty'].includes(u.why) && u.name === d.name && u.storey === d.storey));
      for (const c of CHECKS) {
        const list = rows.filter((r) => r.check === c.id);
        checks[c.id] = { count: list.length, ids: Array.from(new Set(list.filter((r) => r.part).map((r) => r.part.id))), found: list.slice(0, MOST).map(plainRow), examples: list.slice(0, EXAMPLES).map(plainRow), level: c.severity === 'info' ? 'info' : undefined };
      }
      const out = health.resultOf({ checks }, { datasetId, name: ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
      if (!compared) for (const c of out.checks) c.status = 'unread';
      return Object.assign(out, { drawings, unread, none: !known.length, limits });
    }
    /** A deviation as plain data, for the card, the table and what is kept. @param {any} r */
    function plainRow(r) {
      const p = r.part || {}; const num = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(mm) : typeof v === 'number' ? (r.kind === 'space' ? Math.round(v * 100) / 100 : mm(v)) : v === undefined ? null : v);
      return { id: r.part ? p.id : null, guid: p.guid || '', typ: p.typ || '', namn: p.name || '', kind: r.kind, storey: r.storey, drawing: r.drawing, drawn: num(r.drawn), modelled: num(r.modelled), off: typeof r.off === 'number' ? mm(r.off) : null, way: r.way ? r.way.map(mm) : null,
        length: typeof r.length === 'number' ? Math.round(r.length * 100) / 100 : null, whole: r.whole !== false, at: r.at.map((/** @type {number} */ v) => Math.round(v * 1000) / 1000), world: r.world.map((/** @type {number} */ v) => Math.round(v * 1000) / 1000), why: r.find && r.find.why ? r.find.why.slice() : [] };
    }

    // ---------------------------------------------------------------------------- in words
    const count = (/** @type {number} */ n, d = 0) => i18n.formatNumber(n, { maximumFractionDigits: d });
    const sizes = (/** @type {any} */ v) => (Array.isArray(v) ? v.map((x) => count(x)).join(' × ') : count(v));
    /** What was found of one part. @param {{id: string}} c @param {any} x */
    function detailOf(c, x) {
      const kind = t('drawcheck.kind.' + x.kind); const place = t('drawcheck.at', { storey: x.storey, x: count(x.at[0], 1), y: count(x.at[1], 1) });
      const unit = x.kind === 'space' ? 'm²' : 'mm'; const size = x.drawn === null ? '' : `${sizes(x.drawn)} ${unit}`;
      const said = c.id === 'A03' ? t('drawcheck.moved', { mm: count(x.off), x: count(x.way[0]), y: count(x.way[1]) }) : c.id === 'A04' ? t('drawcheck.size', { drawn: sizes(x.drawn), modelled: sizes(x.modelled), unit })
        : c.id === 'A05' ? (x.kind === 'space' ? t('drawcheck.named', { drawn: x.drawn, modelled: x.modelled || '–' }) : t('drawcheck.other', { drawn: t('drawcheck.kind.' + x.drawn), modelled: t('drawcheck.kind.' + x.modelled) }))
          : x.kind === 'wall' ? t(x.whole ? 'drawcheck.wall' : 'drawcheck.stretch', { m: count(x.length, 2) }) + (x.drawn ? ', ' + t('drawcheck.thick', { mm: sizes(x.drawn) }) : '') : c.id !== 'A02' && size ? t('drawcheck.wide.' + (x.kind === 'space' ? 'space' : x.kind === 'column' ? 'column' : 'opening'), { size }) : '';
      return [kind, said, place, c.id === 'A06' ? x.why.map((/** @type {string} */ w) => t('model.plan.parts.why.' + w)).join(' ') : ''].filter(Boolean).join(' · ');
    }
    /** What was not compared, in words. @param {any} u */
    function unreadText(u) {
      const at = { name: u.name, storey: u.storey };
      if (u.why === 'left') return t('drawcheck.unread.left', Object.assign({ list: u.left.map((/** @type {any} */ x) => t('model.plan.parts.left.' + x.key, { n: x.n })).join(', ') }, at));
      return t('drawcheck.unread.' + u.why, Object.assign({}, u, u.kind ? { kind: t('drawcheck.kinds.' + u.kind) } : {}, at));
    }
    /** What the comparison took for granted: the drawing's place and scale, and how exact it can be. @param {any} r @returns {string[]} */
    const notesOf = (r) => r.drawings.flatMap((/** @type {any} */ d) => [
      d.shift.some((/** @type {number} */ v) => v !== 0) ? t('drawcheck.shift', { name: d.name, storey: d.storey, x: count(d.shift[0]), y: count(d.shift[1]) }) : '',
      d.scale ? t('drawcheck.scale', { name: d.name, said: count(d.scale.said), laid: count(d.scale.laid, 2) }) : '', d.exact > mm(r.limits.exact) ? t('drawcheck.exact.grain', { name: d.name, mm: count(d.exact) }) : '']).filter(Boolean);
    const summaryOf = (/** @type {any} */ r) => (!r.drawings.length ? t('drawcheck.summary.none') : r.drawings.map((/** @type {any} */ d) => `${d.name} (${d.storey}): ` + (KINDS.filter((k) => d.read[k]).map((k) => `${t('drawcheck.kinds.' + k)} ${count(d.read[k])}`).join(', ') || t('drawcheck.read.none'))).join(' · ') + ` · ${count(r.seconds, 1)} s`);
    /** Every deviation as a table. @param {any} r */
    function tableOf(r) {
      const TEXT = ['check', 'finding', 'kind', 'storey', 'guid', 'class', 'name', 'drawn', 'modelled', 'drawing', 'found']; const NUMBER = ['mm', 'length', 'x', 'y'];
      const rows = r.checks.flatMap((/** @type {any} */ c) => (c.found || []).map((/** @type {any} */ x) => [c.id, t('drawcheck.' + c.id), t('drawcheck.kind.' + x.kind), x.storey, x.guid, x.typ, x.namn, x.drawn === null ? null : c.id === 'A05' ? String(x.drawn) : sizes(x.drawn), x.modelled === null ? null : c.id === 'A05' ? String(x.modelled) : sizes(x.modelled), x.drawing, detailOf(c, x)]
        .map((v) => v || null).concat([x.off, x.length, x.at[0], x.at[1]])));
      return { columns: TEXT.concat(NUMBER).map((k, i) => ({ name: k, type: i < TEXT.length ? 'text' : 'number', label: t('drawcheck.col.' + k) })), rows, description: t('drawcheck.table.about', { n: rows.length, name: r.name }) };
    }
    /** The places of a check's deviations in the model, to be pointed out. @param {any} c */
    const spotsOf = (c) => (c.found || c.examples).slice(0, 500).map((/** @type {any} */ x) => ({ at: [x.world[0], x.world[1], x.world[2] + 1], ids: x.id === null ? [] : [x.id], severity: c.severity, name: detailOf(c, x), size: 4 }));
    return { CHECKS, LIMITS, KINDS, ROLES: parts.ROLES, BLOCK_ROLES: parts.BLOCK_ROLES, compare, modelOf, bandOf, drawingsOf, run, detailOf, unreadText, notesOf, summaryOf, tableOf, spotsOf };
  });
})();
