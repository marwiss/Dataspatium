// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What data/drawing-parts reads out of the walls it has found, beside what the layers' names say (P-429): windows, as the lines that run
 * across a gap in a wall or between two jambs in it, and curved walls, as arcs with one centre (or many short pieces that lie on one),
 * with their doors and windows, measured along the arc. Both are proposals, never sure.
 *
 * `dataspatiumDrawingShapes(tools)` is a standalone function without outer references, as the recognition it is a part of: its source
 * stands before the recognition's in the worker, and `tools` are the recognition's own index and measures.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumDrawingShapes(/** @type {any} */ tools) {
    'use strict';
    const { grid, cellFor, runsOf } = tools;
    const TAU = 2 * Math.PI;
    /** The largest radius of a curved wall (m), as the core takes it, and the shortest arc proposed. */
    const MAX_RADIUS = 1000; const MIN_ARC = 0.5; /** The least thickness of a wall that has windows in it (m), where nothing but a band says so, and how far a band may lie outside it: the panes are drawn at one face, with the sill. */ const THIN = 0.2; const OUT = 0.12;
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cross = (ax, ay, bx, by) => ax * by - ay * bx;
    const turned = (a) => ((a % TAU) + TAU) % TAU;
    /** An angle as the shorter way round, -π to π. */
    const short = (a) => turned(a + Math.PI) - Math.PI;

    /**
     * The windows of one wall, put among its openings: `lines` run along it ({lo, hi, y}, y from its axis) and `jambs` across it.
     * @param {any} h @param {Array<{lo: number, hi: number, y: number}>} lines @param {number[]} jambs @param {any} o
     */
    function glaze(h, lines, jambs, o) {
      const s = h.s; const half = s.t / 2; const tol = 0.012 + o.grain; const end = 0.03 + 2 * o.grain;
      const jamb = (x) => jambs.some((y) => Math.abs(x - y) <= end);
      const free = (from, to) => !h.openings.some((x) => Math.min(x.to, to) - Math.max(x.from, from) > 0.05);
      const inner = (x) => half - Math.abs(x.y) > tol;
      const put = (from, to) => { h.openings.push({ from, to, fill: 'window', side: 'left', operation: null, block: '', why: ['glazed'] }); };
      for (const g of s.gaps) {
        const l = g.to - g.from; if (g.filled || l < o.minGap || l > o.maxGap || !free(g.from, g.to)) continue;
        const slack = Math.max(end, 0.06 * l);
        const over = lines.filter((x) => x.lo <= g.from + slack && x.hi >= g.to - slack && (!inner(x) || (x.lo >= g.from - 0.15 && x.hi <= g.to + 0.15))).sort((x, y) => x.y - y.y);
        let levels = 0; let last = -Infinity; for (const x of over) if (x.y - last > 0.008 + o.grain) { levels++; last = x.y; }
        // Where one face goes on, another wall meets this one, unless a pane lies between two jambs.
        if (g.one ? !(over.some(inner) && jamb(g.from) && jamb(g.to)) : levels < 2) continue;
        g.filled = true; put(g.from, g.to);
      }
      for (const x of lines) {
        const l = x.hi - x.lo; if (!inner(x) || l < o.minGap || l > o.maxGap || !jamb(x.lo) || !jamb(x.hi) || !free(x.lo, x.hi)) continue;
        const part = s.parts.find((p) => p.from <= x.lo + end && p.to >= x.hi - end); if (!part) continue;
        // As long as the wall, or going on beyond the jamb: a layer of the wall, not a pane in it.
        const reach = 0.1 + s.t; if (x.lo - part.from < reach && part.to - x.hi < reach) continue;
        if (lines.some((y) => y !== x && Math.abs(y.y - x.y) <= tol && ((y.hi <= x.lo + end && y.hi > x.lo - 0.1) || (y.lo >= x.hi - end && y.lo < x.hi + 0.1)))) continue;
        put(x.lo, x.hi);
      }
    }

    /**
     * The windows drawn as lines: in a gap of a wall two or more lines along it that fill the gap, or in a wall whose faces go on a
     * line between two jambs. They are put among the wall's openings, the gap with them counted as filled; the panes, which look like
     * a thin wall in the gap, are marked `glass`. A layer's line through a whole wall is no window.
     * @param {any[]} hosts the walls' lines with their openings (data/drawing-parts) @param {number[][][]} segs the lines that may be panes and jambs @param {any} o the measures
     */
    function windows(hosts, segs, o) {
      const runs = runsOf(segs, o, o.join); if (!runs.length) return;
      const index = grid(cellFor(segs.flat())); runs.forEach((r, i) => index.add(i, r.a, r.b));
      const tol = 0.012 + o.grain; const end = 0.03 + 2 * o.grain;
      for (const h of hosts) {
        if (h.model || h.s.c) continue;
        const s = h.s; const half = s.t / 2; const on = (p) => [(p[0] - s.a[0]) * s.u[0] + (p[1] - s.a[1]) * s.u[1], cross(s.u[0], s.u[1], p[0] - s.a[0], p[1] - s.a[1])];
        const at = (x) => [s.a[0] + s.u[0] * x, s.a[1] + s.u[1] * x]; const lines = []; const jambs = [];
        for (const i of index.near(at(h.from), at(h.to), half + tol)) {
          const r = runs[i]; const [p, q] = [on(r.a), on(r.b)]; const l = dist(p, q);
          if (Math.abs(p[1] - q[1]) <= Math.max(0.01, 0.02 * l) + o.grain && Math.abs(p[0] - q[0]) > 0.5 * l) { const y = (p[1] + q[1]) / 2; if (Math.abs(y) <= half + tol) lines.push({ lo: Math.min(p[0], q[0]), hi: Math.max(p[0], q[0]), y }); }
          else if (Math.abs(p[0] - q[0]) <= end && Math.min(half, Math.max(p[1], q[1])) - Math.max(-half, Math.min(p[1], q[1])) >= 0.8 * s.t) jambs.push((p[0] + q[0]) / 2);
        }
        glaze(h, lines, jambs, o);
        const panes = h.openings.filter((x) => x.why.includes('glazed'));
        if (panes.length) for (const q of hosts) {
          if (q === h || q.model || q.s.c || q.s.t >= s.t) continue;
          const e = [q.from, q.to].map((x) => on([q.s.a[0] + q.s.u[0] * x, q.s.a[1] + q.s.u[1] * x]));
          if (panes.some((w) => e.every((p) => Math.abs(p[1]) <= half + tol && p[0] >= w.from - 0.05 && p[0] <= w.to + 0.05))) q.glass = true;
        }
      }
    }

    /**
     * The windows of a photographed plan whose thin panes have run together into one coloured band (P-2999): a narrow surface that fills a
     * gap between two pieces of an outer wall, inside it. @param {any[]} hosts @param {number[][][]} rings the surfaces nothing else has taken @param {any} o
     */
    function bands(hosts, rings, o) {
      if (!rings.length) return; const index = grid(cellFor(rings.flat())); rings.forEach((r, i) => { for (let k = 0; k < r.length; k++) index.add(i, r[k], r[(k + 1) % r.length]); }); const tol = 0.012 + o.grain;
      for (const h of hosts) {
        const s = h.s; if (h.model || s.c || s.t < THIN) continue; const on = (p) => [(p[0] - s.a[0]) * s.u[0] + (p[1] - s.a[1]) * s.u[1], cross(s.u[0], s.u[1], p[0] - s.a[0], p[1] - s.a[1])]; const at = (x) => [s.a[0] + s.u[0] * x, s.a[1] + s.u[1] * x];
        for (const g of s.gaps) {
          const l = g.to - g.from; if (g.filled || l < o.minGap || l > o.maxGap || h.openings.some((x) => Math.min(x.to, g.to) - Math.max(x.from, g.from) > 0.05)) continue; let got = 0; let end = g.from;
          const over = [...new Set(index.near(at(g.from), at(g.to), s.t / 2 + tol))].map((i) => { const p = rings[i].map(on); return { lo: Math.min(...p.map((q) => q[0])), hi: Math.max(...p.map((q) => q[0])), low: Math.min(...p.map((q) => q[1])), high: Math.max(...p.map((q) => q[1])) }; })
            .filter((x) => x.low >= -s.t / 2 - OUT && x.high <= s.t / 2 + OUT && Math.abs(x.low + x.high) < 1.2 * s.t && x.high - x.low < s.t && x.hi - x.lo > 2 * (x.high - x.low) && x.lo >= g.from - 0.2 && x.hi <= g.to + 0.2).sort((x, y) => x.lo - y.lo);
          for (const x of over) { got += Math.max(0, Math.min(x.hi, g.to) - Math.max(x.lo, end)); end = Math.max(end, x.hi); }
          if (got < 0.65 * l) continue; g.filled = true; h.openings.push({ from: g.from, to: g.to, fill: 'window', side: 'left', operation: null, block: '', why: ['glazed'] });
        }
      }
    }

    /** The circle through three points; null when they lie on a line. Reckoned from the first, so that coordinates far out lose nothing. */
    function circle(p, q, r) {
      const [bx, by, cx, cy] = [q[0] - p[0], q[1] - p[1], r[0] - p[0], r[1] - p[1]]; const e = 2 * (bx * cy - by * cx); if (Math.abs(e) < 1e-9) return null;
      const [b, c] = [bx * bx + by * by, cx * cx + cy * cy]; const u = [(cy * b - by * c) / e, (bx * c - cx * b) / e];
      return { c: [p[0] + u[0], p[1] + u[1]], r: Math.hypot(u[0], u[1]) };
    }
    /** The points of the arc from a through b to c, with both ends. @param {number[]} a @param {number[]} b @param {number[]} c @param {number} [step] radians between them */
    function bent(a, b, c, step = 0.12) {
      const k = circle(a, b, c); if (!k) return [a, c];
      const ang = (p) => Math.atan2(p[1] - k.c[1], p[0] - k.c[0]); const from = ang(a); let sweep = turned(ang(c) - from); if (turned(ang(b) - from) > sweep) sweep -= TAU;
      const n = Math.max(2, Math.ceil(Math.abs(sweep) / step)); return Array.from({ length: n + 1 }, (_x, i) => (i === 0 ? a : i === n ? c : [k.c[0] + k.r * Math.cos(from + sweep * i / n), k.c[1] + k.r * Math.sin(from + sweep * i / n)]));
    }
    /** An item's arcs in the plane, each counter-clockwise from `from` over `sweep`: of an arc, a circle, and a polyline's bulges. */
    function arcsOf(it) {
      const out = []; const add = (pts, k) => {
        if (!k || !(k.r > 0.2) || k.r > MAX_RADIUS) return;
        const ang = (p) => Math.atan2(p[1] - k.c[1], p[0] - k.c[0]); let sweep = 0; for (let i = 1; i < pts.length; i++) sweep += short(ang(pts[i]) - ang(pts[i - 1]));
        out.push({ c: k.c, r: k.r, from: turned(sweep > 0 ? ang(pts[0]) : ang(pts[pts.length - 1])), sweep: Math.min(TAU, Math.abs(sweep)), it });
      };
      if (it.kind === 'circle') { if (it.r > 0.2) out.push({ c: it.c, r: it.r, from: 0, sweep: TAU, it }); } else if (it.kind === 'arc') add(it.pts, { c: it.c, r: it.r });
      else if (it.kind === 'path') for (const [x, y] of it.curves || []) { const pts = it.pts.slice(x, y + 1); if (y >= it.pts.length && it.closed) pts.push(it.pts[0]); if (pts.length > 2) add(pts, circle(pts[0], pts[pts.length >> 1], pts[pts.length - 1])); }
      return out;
    }
    /**
     * The arcs drawn as many short straight pieces, as a program without arcs writes them: pieces of much the same length that go on
     * from one another, bend alike and little, and whose points lie on one circle.
     * @param {number[][][]} segs @param {any} o @returns {any[]} as the arcs of the drawing, with `segs`: the pieces' places in the list
     */
    function chained(segs, o) {
      const STEP = 0.002; const cell = (v) => Math.round(v / STEP); const key = (x, y) => x + ',' + y; const ends = new Map(); const out = [];
      segs.forEach((s, n) => { if (dist(s[0], s[1]) > STEP) for (const p of s) { const k = key(cell(p[0]), cell(p[1])); if (ends.has(k)) ends.get(k).push(n); else ends.set(k, [n]); } });
      const used = new Uint8Array(segs.length); const [LEAST, MOST] = [0.2 * Math.PI / 180, 16 * Math.PI / 180];
      const extend = (run, ids, sign) => {
        for (;;) {
          const a = run[run.length - 2]; const b = run[run.length - 1]; const l = dist(a, b); let next = -1; let to = null;
          for (let dx = -1; dx <= 1 && next < 0; dx++) for (let dy = -1; dy <= 1 && next < 0; dy++) {
            const list = ends.get(key(cell(b[0]) + dx, cell(b[1]) + dy)); if (!list || list.length > 8) continue;
            for (const n of list) {
              if (used[n]) continue;
              const s = segs[n]; const c = dist(s[0], b) <= dist(s[1], b) ? s[1] : s[0]; const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
              const bend = Math.atan2(cross(ux, uy, vx, vy), ux * vx + uy * vy); const k = dist(b, c) / l;
              if (Math.abs(bend) < LEAST || Math.abs(bend) > MOST || (sign && Math.sign(bend) !== sign) || k < 0.5 || k > 2) continue;
              next = n; to = c; sign = Math.sign(bend); break;
            }
          }
          if (next < 0) return sign;
          used[next] = 1; run.push(to); ids.push(next);
        }
      };
      segs.forEach((s, n) => {
        if (used[n] || dist(s[0], s[1]) <= STEP) return;
        used[n] = 1; const run = [s[0], s[1]]; const ids = [n]; const sign = extend(run, ids, 0); run.reverse(); ids.reverse(); extend(run, ids, -sign);
        if (run.length < 6) return;
        // A straight piece that goes on from the arc's end is left out of it: the circle is reckoned without the ends.
        const k = circle(run[1], run[run.length >> 1], run[run.length - 2]); if (!k || k.r > MAX_RADIUS) return;
        const on = (p) => Math.abs(dist(p, k.c) - k.r) <= 0.002 + o.grain + 0.001 * k.r;
        while (run.length > 5 && !on(run[0])) { run.shift(); ids.shift(); } while (run.length > 5 && !on(run[run.length - 1])) { run.pop(); ids.pop(); }
        if (run.length > 5 && run.every(on)) out.push({ kind: 'arc', c: k.c, r: k.r, pts: run, segs: ids });
      });
      return out;
    }
    /**
     * A curved wall as a line things can stand on, like a straight one's: `on` gives how far along it and how far to its left (toward
     * the centre) a point lies, `at` the point so far along it. It runs counter-clockwise from `start`.
     */
    function host(c, r, t, start, sweep, more = {}) {
      const on = (p) => { let a = turned(Math.atan2(p[1] - c[1], p[0] - c[0]) - start); if (a > sweep + (TAU - sweep) / 2) a -= TAU; return [a * r, r - dist(p, c)]; };
      const at = (x) => [c[0] + r * Math.cos(start + x / r), c[1] + r * Math.sin(start + x / r)];
      return Object.assign({ s: { c, r, t, start, sweep, on, at, gaps: /** @type {any[]} */ ([]), parts: [{ from: 0, to: sweep * r }] }, from: 0, to: sweep * r, openings: /** @type {any[]} */ ([]), model: null }, more);
    }
    /** Points along a curved host, for the index. */
    const roundOf = (h) => { const n = Math.max(2, Math.ceil((h.to - h.from) / h.s.r / 0.12)); return Array.from({ length: n + 1 }, (_x, i) => h.s.at(h.from + (h.to - h.from) * i / n)); };
    /**
     * The curved walls between arcs with one centre whose radii differ by a wall's thickness, the outermost of several first. Pieces of
     * one ring with gaps an opening can leave are one line with its gaps. `used` are the items they are made of; `marks` are points of
     * what may stand in a wall, so that a wall that goes all the way round begins where nothing does.
     * @param {any[]} items @param {any} o @param {number[][]} [marks] @returns {{hosts: any[], used: Set<any>}}
     */
    function curved(items, o, marks = []) {
      const arcs = items.flatMap(arcsOf); const used = new Set(); const hosts = []; if (arcs.length < 2) return { hosts, used };
      const index = grid(cellFor(arcs.map((x) => x.c))); arcs.forEach((x, i) => index.add(i, x.c, x.c));
      const pairs = []; const slack = (r) => 0.02 + 2 * o.grain + 0.002 * r;
      arcs.forEach((a, i) => {
        const near = slack(a.r);
        for (const j of index.near(a.c, a.c, near)) {
          const b = arcs[j]; const t = a.r - b.r; if (j === i || t < Math.max(o.minThickness, 0.05) - 1e-6 || t > o.maxThickness + 1e-6 || dist(a.c, b.c) > near) continue;
          // What both arcs cover: from where the later begins to where the first ends.
          let { from, sweep } = b; const ahead = turned(b.from - a.from);
          if (a.sweep <= TAU - 0.05) {
            if (b.sweep > TAU - 0.05) ({ from, sweep } = a); else if (ahead < a.sweep) sweep = Math.min(a.sweep - ahead, b.sweep); else { from = a.from; sweep = Math.min(b.sweep - (TAU - ahead), a.sweep); }
          }
          const r = (a.r + b.r) / 2; if (sweep * r < 0.05) continue;
          pairs.push({ i, j, t, r, c: [(a.c[0] + b.c[0]) / 2, (a.c[1] + b.c[1]) / 2], from, sweep });
        }
      });
      pairs.sort((p, q) => Math.round(q.sweep * 20) - Math.round(p.sweep * 20) || q.t - p.t);
      const taken = []; const spans = arcs.map(() => /** @type {number[][]} */ ([]));
      const meets = (list, p) => list.some(([f, s]) => { const x = turned(p.from - f); return x < s - 0.02 || x + p.sweep > TAU + 0.02; });
      const rings = []; let wholes = 0;
      for (const p of pairs) {
        if (meets(spans[p.i], p) || meets(spans[p.j], p)) continue;
        // Between the faces of a wall already found: its layers.
        if (taken.some((q) => dist(q.c, p.c) <= 0.05 + 0.002 * p.r && Math.abs(q.r - p.r) < q.t / 2 && meets([[q.from, q.sweep]], p))) continue;
        spans[p.i].push([p.from, p.sweep]); spans[p.j].push([p.from, p.sweep]); taken.push(p);
        const ring = rings.find((q) => dist(q[0].c, p.c) <= slack(p.r) && Math.abs(q[0].r - p.r) <= slack(p.r) && Math.abs(q[0].t - p.t) <= 0.01 + 2 * o.grain); if (ring) ring.push(p); else rings.push([p]);
      }
      for (const ring of rings) {
        const { c, r, t } = ring[0]; const list = ring.slice().sort((p, q) => p.from - q.from); const n = list.length;
        const gapAfter = (i) => { const p = list[i]; const q = list[(i + 1) % n]; return Math.max(0, n === 1 ? TAU - p.sweep : turned(q.from - p.from) - p.sweep); };
        const wide = list.map((_p, i) => { const g = gapAfter(i); return g * r > o.maxGap || g > 1.2; }); const whole = !wide.includes(true);
        const first = whole ? 0 : wide.indexOf(true) + 1; let chain = [];
        const close = () => {
          const solid = chain.reduce((sum, p) => sum + p.sweep, 0) * r;
          if (solid >= Math.max(MIN_ARC, 1.5 * t)) {
            let start = chain[0].from; let sweep = TAU;
            if (whole) {
              // Round and round: it begins in the middle of the widest stretch where nothing stands.
              const at = chain.flatMap((p) => (p.sweep > TAU - 0.01 ? [] : [p.from, p.from + p.sweep])).concat((++wholes > 200 ? [] : marks).filter((p) => Math.abs(dist(p, c) - r) <= t / 2 + 0.15).map((p) => Math.atan2(p[1] - c[1], p[0] - c[0]))).map(turned).sort((x, y) => x - y);
              const inPiece = (a) => chain.some((p) => turned(a - p.from) < p.sweep); let best = 0;
              at.forEach((a, i) => { const w = i + 1 < at.length ? at[i + 1] - a : at[0] + TAU - a; if (w > best && inPiece(a + w / 2)) { best = w; start = turned(a + w / 2); } });
            } else { const last = chain[chain.length - 1]; sweep = turned(last.from - start) + last.sweep; }
            const h = host(c, r, t, start, sweep, { ring: whole, pairs: chain }); let parts = [];
            for (const p of chain) { const x = turned(p.from - start) * r; const y = x + p.sweep * r; if (whole && y > TAU * r) parts.push([x, TAU * r], [0, y - TAU * r]); else parts.push([x, y]); }
            parts = parts.sort((p, q) => p[0] - q[0]).reduce((all, p) => { const last = all[all.length - 1]; if (last && p[0] - last[1] <= o.join) last[1] = Math.max(last[1], p[1]); else all.push(p); return all; }, []);
            h.s.parts = parts.map(([from, to]) => ({ from, to })); h.s.gaps = parts.slice(1).map((p, i) => ({ from: parts[i][1], to: p[0] })); hosts.push(h);
            for (const p of chain) { used.add(arcs[p.i].it); used.add(arcs[p.j].it); }
          }
          chain = [];
        };
        for (let k = 0; k < n; k++) { const i = (first + k) % n; chain.push(list[i]); if (wide[i]) close(); }
        if (chain.length) close();
      }
      return { hosts, used };
    }
    /** The items with an arc along a curved wall, in it: its panes, on a page whose pens do not say what is a door. @param {any[]} hosts @param {any[]} items @param {any} o */
    const within = (hosts, items, o) => items.filter((it) => arcsOf(it).some((x) => hosts.some((h) => dist(x.c, h.s.c) <= 0.02 + 2 * o.grain + 0.002 * h.s.r && Math.abs(x.r - h.s.r) <= h.s.t / 2 + 0.012 + o.grain)));
    /** What `windows` is for the straight walls, for the curved: panes as arcs with the wall's centre or as straight lines from jamb to jamb. @param {any[]} hosts @param {number[][][]} segs @param {any[]} items @param {any} o */
    function windowsRound(hosts, segs, items, o) {
      const own = hosts.filter((h) => !h.model); if (!own.length) return;
      const arcs = items.flatMap(arcsOf); const centres = grid(cellFor(arcs.length ? arcs.map((x) => x.c) : [[0, 0]])); arcs.forEach((x, i) => centres.add(i, x.c, x.c));
      const index = grid(cellFor(segs.length ? segs.flat() : [[0, 0]])); segs.forEach((s, i) => index.add(i, s[0], s[1]));
      const tol = 0.012 + o.grain; const end = 0.03 + 2 * o.grain;
      for (const h of own) {
        const { c, r, t, on } = h.s; const half = t / 2; const round = TAU * r; let lines = []; const jambs = [];
        for (const i of centres.near(c, c, 0.02 + 2 * o.grain + 0.002 * r)) { const x = arcs[i]; const y = r - x.r; if (Math.abs(y) > half + tol) continue; const lo = turned(x.from - h.s.start) * r; for (const k of [lo, lo - round]) if (k < h.to && k + x.sweep * r > h.from) lines.push({ lo: k, hi: k + x.sweep * r, y }); }
        const near = new Set(); const pts = roundOf(h); for (let i = 1; i < pts.length; i++) for (const k of index.near(pts[i - 1], pts[i], half + tol + 0.01 * r)) near.add(k);
        for (const i of near) {
          const [p, q] = segs[i].map(on); const l = dist(p, q); if (Math.abs(p[0] - q[0]) > round / 2) continue;
          if (Math.abs(p[1] - q[1]) <= Math.max(0.01, 0.02 * l) + o.grain && Math.abs(p[0] - q[0]) > 0.5 * l) { const y = (p[1] + q[1]) / 2; if (Math.abs(y) <= half + tol) lines.push({ lo: Math.min(p[0], q[0]), hi: Math.max(p[0], q[0]), y }); }
          else if (Math.abs(p[0] - q[0]) <= end && Math.min(half, Math.max(p[1], q[1])) - Math.max(-half, Math.min(p[1], q[1])) >= 0.8 * t) jambs.push((p[0] + q[0]) / 2);
        }
        // Pieces that go on from one another at the same depth are one line.
        lines = lines.sort((x, y) => x.lo - y.lo).reduce((all, x) => { const last = all.find((y) => Math.abs(y.y - x.y) <= 0.004 + o.grain && x.lo - y.hi <= o.join); if (last) last.hi = Math.max(last.hi, x.hi); else all.push(Object.assign({}, x)); return all; }, /** @type {any[]} */ ([]));
        for (const g of h.s.gaps) {
          g.one = lines.some((x) => Math.abs(Math.abs(x.y) - half) <= tol && x.lo <= g.from - end && x.hi >= g.to + end);
          g.capped = [g.from, g.to].every((x) => jambs.some((y) => Math.abs(x - y) <= end));
        }
        glaze(h, lines, jambs, o);
      }
      for (const h of own) for (const q of own) if (q !== h && q.s.t < h.s.t && dist(q.s.c, h.s.c) <= 0.05 + 0.002 * h.s.r && Math.abs(q.s.r - h.s.r) < h.s.t / 2) {
        const e = [q.from, (q.from + q.to) / 2, q.to].map((x) => h.s.on(q.s.at(x))[0]);
        if (h.openings.some((w) => w.why.includes('glazed') && e.every((x) => x >= w.from - 0.05 && x <= w.to + 0.05))) q.glass = true;
      }
    }
    /**
     * The curved walls to propose: cut at the gaps nothing says are openings, and one that goes most of the way round as two halves.
     * @param {any[]} hosts @param {any} o @returns {any[]} c, r, t, from, sweep and the openings with their ends p and q
     */
    function arcsFrom(hosts, o) {
      const out = [];
      for (const h of hosts) {
        if (h.model || h.glass) continue;
        const { r, t, c, start, at } = h.s; const cuts = []; const length = h.to - h.from;
        for (const g of h.s.gaps) {
          const l = g.to - g.from; if (g.filled || g.one || l < o.minGap) continue;
          if (g.capped && l <= o.maxGap) h.openings.push({ from: g.from, to: g.to, fill: null, side: 'left', operation: null, block: '', why: ['gap'], splits: true }); else cuts.push(g);
        }
        const stretches = []; let from = h.from; for (const g of cuts.concat([{ from: h.to, to: h.to }])) { stretches.push([from, g.from]); from = g.to; }
        const openings = h.openings.map((x) => Object.assign({}, x));
        if (h.ring && stretches.length > 1) { const [x, y] = /** @type {number[]} */ (stretches.pop()); stretches[0][0] = x - length; for (const q of openings) if (q.from >= x - 1e-6 && q.to <= y + 1e-6) { q.from -= length; q.to -= length; } }
        for (const [x, y] of stretches) {
          const own = openings.filter((q) => q.from >= x - 0.05 && q.to <= y + 0.05).sort((p, q) => p.from - q.from);
          if (y - x - own.reduce((sum, q) => sum + q.to - q.from, 0) < Math.max(MIN_ARC, 1.5 * t)) continue;
          const stops = [x]; if ((y - x) / r > 4.7) {
            // Divided near its middle, where no opening stands.
            let free = x; let best = (x + y) / 2; let far = Infinity;
            for (const q of own.concat([{ from: y, to: y }])) { const m = Math.min(Math.max((x + y) / 2, free + 0.1), q.from - 0.1); if (q.from - free > 0.2 && Math.abs(m - (x + y) / 2) < far) { far = Math.abs(m - (x + y) / 2); best = m; } free = q.to; }
            stops.push(best);
          }
          stops.push(y);
          for (let k = 1; k < stops.length; k++) out.push({ c, r, t, from: turned(start + stops[k - 1] / r), sweep: (stops[k] - stops[k - 1]) / r, openings: own.filter((q) => (q.from + q.to) / 2 > stops[k - 1] && (q.from + q.to) / 2 < stops[k]).map((q) => Object.assign({}, q, { p: at(q.from), q: at(q.to) })) });
        }
      }
      return out;
    }
    /** A curved wall of the model as something openings can stand on, by the points along it; `back` when it runs clockwise. @param {any} w */
    function hostOf(w) {
      const n = w.pts.length; const k = circle(w.pts[0], w.pts[n >> 1], w.pts[n - 1]); if (!k || w.pts.some((p) => Math.abs(dist(p, k.c) - k.r) > 0.02 + 0.002 * k.r)) return null;
      const ang = (p) => Math.atan2(p[1] - k.c[1], p[0] - k.c[0]); let sweep = 0; for (let i = 1; i < n; i++) sweep += short(ang(w.pts[i]) - ang(w.pts[i - 1]));
      return host(k.c, k.r, w.t || 0.2, turned(ang(sweep > 0 ? w.pts[0] : w.pts[n - 1])), Math.min(TAU, Math.abs(sweep)), { model: w, back: sweep < 0 });
    }
    /** The point so far along a wall from its start, straight or curved. @param {any} w start, end and maybe through @param {number} x */
    function along(w, x) {
      const k = w.through && circle(w.start, w.through, w.end); if (!k) { const l = dist(w.start, w.end) || 1; return [w.start[0] + (w.end[0] - w.start[0]) * x / l, w.start[1] + (w.end[1] - w.start[1]) * x / l]; }
      const ang = (p) => Math.atan2(p[1] - k.c[1], p[0] - k.c[0]); const from = ang(w.start); const sign = turned(ang(w.through) - from) <= turned(ang(w.end) - from) ? 1 : -1;
      return [k.c[0] + k.r * Math.cos(from + sign * x / k.r), k.c[1] + k.r * Math.sin(from + sign * x / k.r)];
    }
    const onArc = (w, a) => [w.c[0] + w.r * Math.cos(a), w.c[1] + w.r * Math.sin(a)];
    /** A curved wall meets a straight one: both are drawn to where their axes cross. @param {any[]} walls the straight, with a, b and t @param {any[]} arcs */
    function meet(walls, arcs) {
      if (!walls.length || !arcs.length) return;
      const index = grid(cellFor(walls.flatMap((w) => [w.a, w.b]))); walls.forEach((w, i) => index.add(i, w.a, w.b));
      const ends = walls.map((w) => ({ a: w.a, b: w.b }));
      for (const q of arcs) {
        const [first, last] = [onArc(q, q.from), onArc(q, q.from + q.sweep)]; const round = bent(first, onArc(q, q.from + q.sweep / 2), last); const near = new Set(); let [before, after] = [0, 0];
        for (let i = 1; i < round.length; i++) for (const k of index.near(round[i - 1], round[i], 0.8)) near.add(k);
        for (const k of near) {
          const w = walls[k]; const l = dist(w.a, w.b); if (l < 1e-6) continue; const u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
          const d = [w.a[0] - q.c[0], w.a[1] - q.c[1]]; const b = d[0] * u[0] + d[1] * u[1]; const root = b * b - (d[0] * d[0] + d[1] * d[1] - q.r * q.r);
          // Where the wall's line crosses the circle, but not where it only grazes it: there the two go on in each other.
          const at = root > (0.17 * q.r) ** 2 ? [-b - Math.sqrt(root), -b + Math.sqrt(root)] : []; const point = (s) => [w.a[0] + u[0] * s, w.a[1] + u[1] * s]; const angle = (p) => Math.atan2(p[1] - q.c[1], p[0] - q.c[0]);
          const reach = 0.8 * q.t + 0.1; const room = 0.8 * w.t + 0.1;
          for (const [e, x] of /** @type {Array<['a'|'b', number]>} */ ([['a', 0], ['b', l]])) {
            const s = at.filter((v) => Math.abs(v - x) <= reach).sort((v, y) => Math.abs(v - x) - Math.abs(y - x))[0];
            if (s !== undefined) { const a = turned(angle(point(s)) - q.from); if (a <= q.sweep + room / q.r || a >= TAU - room / q.r) ends[k][e] = point(s); } else for (const p of [first, last]) if (dist(p, w[e]) <= 0.05) ends[k][e] = p;
          }
          for (const s of at) if (s >= -room && s <= l + room) {
            const p = point(s); if (dist(p, first) <= room) before = short(q.from - angle(p)); else if (dist(p, last) <= room) after = short(angle(p) - q.from - q.sweep);
          }
        }
        q.from -= before; q.sweep += before + after;
      }
      walls.forEach((w, i) => { w.a = ends[i].a; w.b = ends[i].b; });
    }
    return { windows, bands, curved, chained, within, windowsRound, arcsFrom, host, hostOf, roundOf, along, meet, bent, onArc };
  }

  D.define('data/drawing-shapes', [], () => ({ make: dataspatiumDrawingShapes, source: dataspatiumDrawingShapes.toString() }));
})();
