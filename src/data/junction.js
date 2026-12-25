// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A junction or a roundabout between two road lines (Väg 30, P-1964): the corner arcs, circles that touch both roads' edges; each mouth,
 * the surface between the edge of the road that runs through (or of the roundabout's ring), the two arcs and a section across the road
 * that comes in; the kerbs round the corners; and what is cut out of what is swept along the lines already. The heights are the roads'
 * own on their edges, with the crossfall their lines' events give there (P-2220), and go evenly over from one to the other between them. IFC does not say how a junction is drawn, only what its parts
 * are, so everything here is reckoned once and does not follow the lines. A road that comes in may have a traffic island in its middle (P-2220): it is then wider past the island and goes back to its own width. Pure; metres and radians, plus to the left of a line.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/junction', ['data/alignment-draft', 'data/line-events'], (drafts, lineEvents) => {
    /** How far a corner's chord may lie inside its arc (m), the widest step across a mouth (m), and how far beyond its end a line is taken to go on to meet the other. */
    const SAG = 0.01; const COLUMN = 2; const REACH = 15;
    /** How far a mouth's edge may lie inside a roundabout's ring between two points of it (m): so much its layers overlap the ring's. */
    const NEAR = 0.002;
    /**
     * VGU (TRVINFRA-00396 version 2.0): the angle between the roads of a junction (gon, K236407), the most resulting slope in a roundabout (K236620), the primary road's
     * gradient so near a junction by its reference speed (K236410: the guide value, and the two that need the client's approval), and the outer radius a roundabout with one lane needs
     * for a design vehicle by its inner radius (K236604), read off that requirement's figure, so no surer than `off` metres, and without the clearance beside the vehicle, at most
     * `clear` metres for both sides (K236605). Past a traffic island in the country: the least width to the road's edge where cyclists are not separated (K236429), islands of markings only (K236452), markings beside a refuge
     * at 80 km/h and more (K236458), signs on a refuge (K236461, K236463); refuges in every approach to a roundabout (K236585).
     * The resting length: how far out from the edge the road that comes in keeps near the edge's height (table 8.1.1.2-2 of K236413, by the kind of connection of K236678) and how much it may slope there;
     * what lies between `height` and `more`, or `slope` and `last`, or is shorter than `length` down to `least`, needs the client's approval. `bend`: a break against the primary road's crossfall over `most` asks for that many level metres. For a roundabout table 8.2.2.4.3-1 of K236602.
     */
    const RULES = { document: 'TRVINFRA-00396', edition: '2.0', angle: { id: 'K236407', least: 85, most: 115 }, slope: { id: 'K236620', most: 0.035 },
      approach: { id: 'K236410', most: 0.025, limit: 0.035, last: 0.05, rows: [{ speed: 90, within: 500 }, { speed: 80, within: 300 }, { speed: 70, within: 150 }] },
      turning: { id: 'K236604', off: 0.3, clear: 0.75, inner: [10, 15, 20, 25, 30], outer: /** @type {Record<string, number[]>} */ ({ Lbn: [15.5, 19.7, 24.2, 29, 33.8], Bb: [16.3, 20.3, 24.7, 29.4, 34.1], Lps: [17.7, 21, 25.4, 29.9, 34.6], Lspec: [18.9, 22.1, 26.2, 30.7, 35.2] }) },
      island: { lane: { id: 'K236429', least: 4.5 }, marked: 'K236452', beside: 'K236458', signs: ['K236461', 'K236463'], every: 'K236585' },
      rest: { id: 'K236413', kinds: /** @type {Record<string, Rest>} */ ({ A1: { length: 25, height: 0.6, more: 0.9, slope: 0.025, last: 0.035 }, A2: { length: 5, height: 0.2 }, A4: { length: 10, height: 0.35 }, A5: { length: 25, height: 1 } }), bend: { most: 0.08, length: 5 } },
      restRound: { id: 'K236602', length: 35, least: 25, height: 0.6, more: 0.9, slope: 0.025, last: 0.035 } };
    /** @typedef {{length: number, least?: number, height: number, more?: number, slope?: number, last?: number}} Rest */
    class Wrong extends Error { constructor(/** @type {string} */ key, more = {}) { super(key); this.key = key; this.more = more; } }
    const tidy = (/** @type {number} */ v, n = 6) => Number(v.toFixed(n)) + 0;
    const mix = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ u) => a.map((v, k) => v + (b[k] - v) * u);
    const turnOf = (/** @type {number} */ a) => Math.atan2(Math.sin(a), Math.cos(a));

    /** A line's place at a distance, straight on beyond its ends. @param {any} line @param {number} d @returns {{x: number, y: number, z: number|null, heading: number, gradient: number}} */
    function placeAt(line, d) {
      const on = Math.min(Math.max(d, 0), line.length); const p = line.at(on); const over = d - on; const g = p.gradient || 0;
      return { x: p.x + Math.cos(p.heading) * over, y: p.y + Math.sin(p.heading) * over, z: p.z === null ? null : p.z + g * over, heading: p.heading, gradient: g };
    }
    const beside = (/** @type {any} */ p, /** @type {number} */ left) => [p.x - Math.sin(p.heading) * left, p.y + Math.cos(p.heading) * left];
    /** Newton's way to where two unknowns make f nothing. @param {(a: number, b: number) => number[]} f @param {number} a @param {number} b @returns {number[]|null} */
    function solve(f, a, b) {
      for (let i = 0; i < 40; i++) {
        const v = f(a, b); if (Math.hypot(v[0], v[1]) < 1e-9) return [a, b];
        const e = 1e-5; const p = f(a + e, b); const q = f(a - e, b); const r = f(a, b + e); const s = f(a, b - e); const [xa, ya, xb, yb] = [(p[0] - q[0]) / (2 * e), (p[1] - q[1]) / (2 * e), (r[0] - s[0]) / (2 * e), (r[1] - s[1]) / (2 * e)];
        const det = xa * yb - xb * ya; if (Math.abs(det) < 1e-9) return null;
        let da = -(v[0] * yb - xb * v[1]) / det; let db = -(xa * v[1] - v[0] * ya) / det; const most = Math.max(Math.abs(da), Math.abs(db)); if (most > 20) { da *= 20 / most; db *= 20 / most; }
        a += da; b += db;
      }
      const v = f(a, b); return Math.hypot(v[0], v[1]) < 1e-6 ? [a, b] : null;
    }

    /**
     * Where two lines cross, or where one's end meets the other: nearest the point `near`, when it is given.
     * @param {any} main @param {any} side @param {number[]} [near] [x, y] @returns {{main: number, side: number, at: number[], angle: number}|null} the distances along
     *   both, the point, and the angle (radians, 0 to π) from the main line's direction to the other's
     */
    function crossing(main, side, near) {
      const lo = -REACH; const hi = side.length + REACH; const step = Math.max(0.5, Math.min(5, side.length / 200)); const found = /** @type {number[][]} */ ([]);
      const left = (/** @type {number} */ d) => { const p = placeAt(side, d); const n = drafts.nearest(main, [p.x, p.y]); return { d, main: n.at, v: n.left }; };
      const inside = (/** @type {number} */ m) => m > 0.001 && m < main.length - 0.001;
      let a = left(lo);
      for (let d = lo + step; d <= hi + step; d += step) {
        const b = left(Math.min(d, hi));
        // Beyond the main line's ends the side no longer tells anything.
        if ((a.v <= 0) !== (b.v <= 0) && inside(a.main) && inside(b.main) && Math.abs(a.v) + Math.abs(b.v) < 6 * step) {
          const got = solve((m, s) => { const p = placeAt(main, m); const q = placeAt(side, s); return [p.x - q.x, p.y - q.y]; }, a.main, (a.d + b.d) / 2);
          if (got && got[0] >= 0 && got[0] <= main.length && got[1] >= lo && got[1] <= hi && !found.some((x) => Math.abs(x[1] - got[1]) < 0.01)) found.push(got);
        }
        a = b;
      }
      const all = found.map(([m, s]) => { const p = placeAt(main, m); return { main: tidy(m), side: tidy(s), at: [p.x, p.y], angle: Math.abs(turnOf(placeAt(side, s).heading - p.heading)) }; });
      if (near) all.sort((x, y) => Math.hypot(x.at[0] - near[0], x.at[1] - near[1]) - Math.hypot(y.at[0] - near[0], y.at[1] - near[1]));
      return all[0] || null;
    }
    const gon = (/** @type {number} */ r) => r * 200 / Math.PI;

    /** @typedef {number|((d: number, way: number) => number)} Fall a road's fall outwards as a ratio: the same everywhere, or by the distance along its line and the side of it (1 left, -1 right) */
    const fallAt = (/** @type {Fall} */ fall, /** @type {number} */ d, /** @type {number} */ way) => (typeof fall === 'function' ? fall(d, way) : fall);
    /** How fast the fall changes along the line, for each metre; none where it jumps. @param {Fall} fall @param {number} d @param {number} way */
    function fallRate(fall, d, way) { if (typeof fall !== 'function') return 0; const v = fall(d + 1e-3, way) - fall(d - 1e-3, way); return Math.abs(v) > 1e-3 ? 0 : v / 2e-3; }
    /**
     * The fall outwards that a line's superelevation events give, and `other` on a side they do not name; null without events. Where an event does not say how the road comes to it, there is no fall to give.
     * @param {any[]} events data/line-events' @param {number} other @returns {{fall: (d: number, way: number) => number, sides: number[]}|null} sides: those the events name
     */
    function fallsOf(events, other) {
      const rows = new Map([[1, 'LEFT'], [-1, 'RIGHT']].map(([way, side]) => [way, lineEvents.rowsOf(events, 'superelevation', /** @type {string} */ (side))])); const sides = [1, -1].filter((way) => rows.get(way).length); if (!sides.length) return null;
      return { sides, fall: (d, way) => {
        const own = rows.get(way < 0 ? -1 : 1); if (!own.length) return other; const i = own.findIndex((/** @type {any} */ x) => x.distance > d);
        if (i > 0 && !own[i].transition && Math.abs(own[i].value - own[i - 1].value) > 1e-9) throw new Wrong('unsaid', { d: own[i].distance });
        return -way * lineEvents.at(own, d) + 0;
      } };
    }
    /** How wide a line's width events say its road is on each side at a distance; null when they do not name both. @param {any[]} events @param {number} d */
    function widthsOf(events, d) { const [left, right] = ['LEFT', 'RIGHT'].map((side) => lineEvents.rowsOf(events, 'width', side)); return left.length && right.length ? { left: Math.abs(lineEvents.at(left, d)), right: Math.abs(lineEvents.at(right, d)) } : null; }

    /** The edge the mouths open on, of the road that runs through: by the distance along it. @param {any} line @param {number} way 1: its left edge @param {number} half @param {Fall} fall */
    function straightEdge(line, way, half, fall) {
      const place = (/** @type {number} */ m) => { const p = placeAt(line, m); return Object.assign(p, { z: p.z === null ? null : p.z - fallAt(fall, m, way) * half, gradient: p.gradient - fallRate(fall, m, way) * half }); };
      return { out: (/** @type {number} */ m, /** @type {number} */ e) => beside(place(m), way * (half + e)), height: (/** @type {number} */ m) => place(m).z, grade: (/** @type {number} */ m) => place(m).gradient, along: 1,
        near: (/** @type {number[]} */ p) => { const n = drafts.nearest(line, p); return [n.at, n.left * way - half]; } };
    }
    /** The ring's outer edge, by the angle round it. @param {number[]} at @param {number} radius @param {number} z */
    function roundEdge(at, radius, z) {
      return { out: (/** @type {number} */ m, /** @type {number} */ e) => [at[0] + Math.cos(m) * (radius + e), at[1] + Math.sin(m) * (radius + e)], height: () => z, grade: () => 0, along: radius,
        near: (/** @type {number[]} */ p) => [Math.atan2(p[1] - at[1], p[0] - at[0]), Math.hypot(p[0] - at[0], p[1] - at[1]) - radius] };
    }
    /** A point as the edge has it: how far along the edge and how far beyond it. @param {any} edge @param {number[]} p @param {number} beside_ an angle or a distance it is near */
    function onEdge(edge, p, beside_) {
      const n = edge.near(p); if (edge.along !== 1) return [beside_ + turnOf(n[0] - beside_), n[1]];
      return solve((m, e) => { const q = edge.out(m, e); return [q[0] - p[0], q[1] - p[1]]; }, n[0], n[1]) || n;
    }
    /** @typedef {{width: number, length: number, gap: number, lane: number|null, taper: number}} Island a traffic island in the middle of a road that comes in: `gap` from the edge it opens on; `lane` from the island to the road's edge, null for half the road's width; `taper` the length in which the road goes back to its own width */
    /** @typedef {{line: any, from: number, out: number, half: number, own: number, fall: Fall, island: Island|null}} Arm a road that comes in: `out` 1 when it leaves the junction the way its line runs; `half` its half width at the mouth, `own` that beyond its island */
    const armPlace = (/** @type {Arm} */ arm, /** @type {number} */ u) => { const p = placeAt(arm.line, arm.from + arm.out * u); return Object.assign(p, { heading: p.heading + (arm.out < 0 ? Math.PI : 0), gradient: p.gradient * arm.out }); };
    const armPoint = (/** @type {Arm} */ arm, /** @type {number} */ u, /** @type {number} */ left) => beside(armPlace(arm, u), left);
    const armHeight = (/** @type {Arm} */ arm, /** @type {number} */ u, /** @type {number} */ left) => { const z = armPlace(arm, u).z; return z === null ? null : z - fallAt(arm.fall, arm.from + arm.out * u, Math.sign(left) * arm.out || 1) * Math.abs(left); };

    /** How far out along an arm its middle is `off` metres beyond the edge. @param {any} edge @param {Arm} arm @param {number} off */
    function outAt(edge, arm, off) { let [lo, hi] = [0, 100]; for (let i = 0; i < 50; i++) { const u = (lo + hi) / 2; if (edge.near(armPoint(arm, u, 0))[1] < off) lo = u; else hi = u; } return hi; }
    /** Where the round ends of an arm's island have their middles: the first so far out that the island keeps its gap to the edge. @param {any} edge @param {Arm} arm @param {Island} island */
    function islandAt(edge, arm, island) {
      const r = island.width / 2; if (!(island.length > island.width)) throw new Wrong('island'); const from = outAt(edge, arm, island.gap + r);
      return { from, to: from + island.length - island.width, radius: r };
    }

    /** The arc between the edge and one side (1 left, -1 right, seen outwards) of an arm. @param {any} edge @param {Arm} arm @param {number} side @param {number} r @param {number[]} guess */
    function cornerOf(edge, arm, side, r, guess) {
      const got = solve((m, u) => { const a = edge.out(m, r); const b = armPoint(arm, u, side * (arm.half + r)); return [a[0] - b[0], a[1] - b[1]]; }, guess[0], guess[1]);
      if (!got || got[1] <= 0) throw new Wrong('corner', { radius: r });
      const [m, u] = got; const centre = edge.out(m, r); const a = edge.out(m, 0); const b = armPoint(arm, u, side * arm.half);
      const from = Math.atan2(a[1] - centre[1], a[0] - centre[0]); const turn = turnOf(Math.atan2(b[1] - centre[1], b[0] - centre[0]) - from); const n = Math.max(4, Math.ceil(Math.abs(turn) / (2 * Math.acos(Math.max(0.5, 1 - SAG / r)))));
      return { m, u, centre, radius: r, side, from, turn, arc: Array.from({ length: n + 1 }, (_v, i) => { const t = from + turn * i / n; return [centre[0] + Math.cos(t) * r, centre[1] + Math.sin(t) * r]; }) };
    }
    /** A curve's points with their share of the way (0 to 1) added. @param {number[][]} pts */
    function shares(pts) { let d = 0; const out = pts.map((p, i) => { if (i) d += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return d; }); return { at: out.map((v) => v / (d || 1)), length: d }; }
    /** From z0 with the slope g0 to z1 with the slope g1 over a length, without a bend at either end: at a corner's tip the surface is no wider than the bend. */
    const eased = (/** @type {number} */ z0, /** @type {number} */ g0, /** @type {number} */ z1, /** @type {number} */ g1, /** @type {number} */ l, /** @type {number} */ u) => {
      const h = u ** 3 * (10 - 15 * u + 6 * u * u); return z0 * (1 - h) + z1 * h + g0 * l * (u - 6 * u ** 3 + 8 * u ** 4 - 3 * u ** 5) + g1 * l * (-4 * u ** 3 + 7 * u ** 4 - 3 * u ** 5);
    };

    /**
     * One mouth: its corners, how far out along the arm it goes, its surface and the lines of its two sides.
     * @param {any} edge @param {Arm} arm @param {(side: number) => number} radius of the corner on the arm's left (1) or right (-1), seen outwards @param {(side: number) => number[]} guess
     */
    function mouthOf(edge, arm, radius, guess) {
      const corners = [1, -1].map((side) => cornerOf(edge, arm, side, radius(side), guess(side))); const up = (/** @type {number} */ v) => Math.ceil(v * 100 - 1e-6) / 100; const bend = Math.ceil(Math.max(corners[0].u, corners[1].u) * 100) / 100;
      // Past the island the road is as wide as at the corners, and then goes back to its own width: rows of their own, at the road's own heights.
      const island = arm.island ? islandAt(edge, arm, arm.island) : null; const start = island ? up(Math.max(bend, island.to + island.radius)) : bend; const end = island && arm.island ? up(start + arm.island.taper) : bend;
      const halfAt = (/** @type {number} */ u) => (u <= start ? arm.half : arm.half + (arm.own - arm.half) * Math.min(1, (u - start) / (end - start)));
      const steps = (/** @type {number} */ a, /** @type {number} */ b) => { const n = Math.ceil((b - a) / COLUMN - 1e-9); return Array.from({ length: Math.max(0, n) }, (_v, i) => a + (b - a) * (i + 1) / n); }; const tail = steps(bend, start).concat(steps(start, end));
      const there = arm.from + arm.out * end; if (there < -1e-6 || there > arm.line.length + 1e-6) throw new Wrong('short', { need: end });
      const last = armPlace(arm, bend); const met = arm.from + arm.out * bend;
      const sides = corners.map((c) => {
        const pts = c.arc.slice(); for (const u of steps(c.u, bend)) pts.push(armPoint(arm, u, c.side * arm.half));
        const { at, length } = shares(pts); const z0 = edge.height(c.m); const z1 = armHeight(arm, bend, c.side * arm.half); const g1 = last.gradient - fallRate(arm.fall, met, c.side * arm.out) * arm.out * arm.half; if (z0 === null || z1 === null) throw new Wrong('flat');
        // The way along the edge towards the arm: the main line's gradient, up or down.
        const ahead = edge.out(c.m + 1e-4, 0); const go = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]; const sign = Math.sign((ahead[0] - pts[0][0]) * go[0] + (ahead[1] - pts[0][1]) * go[1]) || 1;
        const mapped = pts.map((p, i) => onEdge(edge, p, c.m).concat(eased(z0, edge.grade(c.m) * sign, z1, g1, length, at[i]))); mapped[0] = [c.m, 0, z0];
        return { pts: mapped, most: mapped[mapped.length - 1][1] };
      });
      const wide = Math.abs(corners[0].m - corners[1].m) * edge.along; const column = edge.along === 1 ? COLUMN : Math.min(COLUMN, 2 * Math.acos(1 - NEAR / edge.along) * edge.along); const n = 2 * Math.max(2, Math.min(edge.along === 1 ? 20 : 60, Math.ceil(wide / column / 2)));
      const base = Array.from({ length: n + 1 }, (_v, i) => edge.height(corners[0].m + (corners[1].m - corners[0].m) * i / n));
      const across = Array.from({ length: n + 1 }, (_v, i) => { const left = arm.half * (1 - 2 * i / n); return onEdge(edge, armPoint(arm, bend, left), (corners[0].m + corners[1].m) / 2).concat(/** @type {number} */ (armHeight(arm, bend, left))); });
      // The rows are laid out along the edge and out from it, not in the plan, so that they never cross where the edge bends.
      const rows = Array.from(new Set(sides.flatMap((x) => x.pts.map((v) => tidy(Math.max(0, v[1]) / x.most, 7))))).sort((x, y) => x - y).filter((v, i, all) => !i || v === 1 || (v - all[i - 1] > 1e-4 && 1 - v > 1e-4));
      const on = (/** @type {any} */ x, /** @type {number} */ v) => { const e = v * x.most; let i = 1; while (i < x.pts.length - 1 && x.pts[i][1] < e) i++; const [p, q] = [x.pts[i - 1], x.pts[i]]; return mix(p, q, q[1] > p[1] ? Math.min(1, Math.max(0, (e - p[1]) / (q[1] - p[1]))) : 1); };
      const triangles = /** @type {number[][]} */ ([]); const w = n + 1;
      for (let j = 0; j + 1 < rows.length + tail.length; j++) for (let i = 0; i < n; i++) { const k = j * w + i; triangles.push([k, k + w, k + w + 1], [k, k + w + 1, k + 1]); }
      /** The surface from `off` metres beyond the edge on, `down` lower: there it meets the main road's own surface, going on out from the edge with its fall there. */
      const laid = (/** @type {(m: number) => number} */ off, /** @type {(m: number) => number} */ fall, /** @type {number} */ down) => {
        const points = /** @type {number[][]} */ ([]); const first = /** @type {number[][]} */ ([]); const shift = sides.map((x, k) => off(corners[k].m) / x.most); if (Math.max(...shift) > 0.9) throw new Wrong('folded');
        for (const v of rows) {
          const [va, vb] = shift.map((x) => x + v * (1 - x)); const a = on(sides[0], va); const b = on(sides[1], vb);
          for (let i = 0; i <= n; i++) {
            const u = i / n; const y = va + (vb - va) * u; const p = mix(a, b, u); const r = mix(across[0], across[n], u); const q = p.map((x, k) => x + y * (across[i][k] - r[k])); q[2] += (1 - y) * (base[i] - base[0] - (base[n] - base[0]) * u);
            if (down) { if (v === rows[0]) { const o = off(q[0]); first.push([o - q[1], edge.height(q[0]) - fall(q[0]) * o - q[2]]); } q[1] += (1 - v) * first[i][0]; q[2] += (1 - v) * first[i][1]; }
            points.push(edge.out(q[0], q[1]).concat(q[2] - down).map((/** @type {number} */ x) => tidy(x)));
          }
        }
        for (const u of tail) for (let i = 0; i <= n; i++) { const left = halfAt(u) * (1 - 2 * i / n); points.push(armPoint(arm, u, left).concat(/** @type {number} */ (armHeight(arm, u, left)) - down).map((x) => tidy(x))); }
        if (new Set(triangles.map((t) => Math.sign(crossOf(points, t)))).size !== 1) throw new Wrong('folded');
        return { points, triangles };
      };
      const surface = laid(() => 0, () => 0, 0); const borders = [0, n].map((k) => Array.from({ length: rows.length + tail.length }, (_v, j) => surface.points[j * w + k]));
      /** The boundary under the mouth's layers, `depth` down: it begins where the layers beside it end there, whose sides go out `slope` metres for each metre down (road-body's edge). @param {(m: number) => number} fall the surface's beside it, outwards */
      const belowOf = (fall) => (/** @type {number} */ depth, /** @type {number} */ slope) => { if (!(depth > 0)) return surface; return slope > 0 ? laid((m) => slope * depth / (1 - fall(m) * slope), fall, depth) : lowered(surface, depth); };
      /** The middle of the lane on each side, from the arm's middle. */
      const laneAt = (/** @type {number} */ u) => { const by = (arm.half + (island ? island.radius : 0)) / 2; return u <= start || !island ? by : by + (arm.own / 2 - by) * Math.min(1, (u - start) / (end - start)); };
      return { arm, corners, begin: outAt(edge, arm, 0), end, columns: n, surface, borders, belowOf, laneAt, island: island && Object.assign(island, { middle: [island.from].concat(steps(island.from, island.to)).map((u) => armPoint(arm, u, 0)) }) };
    }
    const crossOf = (/** @type {number[][]} */ p, /** @type {number[]} */ [a, b, c]) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);

    /** The arms of a line from a crossing: one each way it goes on far enough to be a road there. @param {any} line @param {number} at @param {number} half @param {Fall} fall @param {number} least @param {Island|null} [island] @returns {Arm[]} */
    const armsOf = (line, at, half, fall, least, island = null) => [1, -1].filter((out) => (out > 0 ? line.length - at : at) > least).map((out) => ({ line, from: at, out, half: island ? island.width / 2 + (island.lane === null ? half : island.lane) : half, own: half, fall, island }));

    /** @typedef {number|((mouth: number, k: number) => number)} Radius of every corner, or by its mouth's number and its side of it: 0 the arm's left seen outwards, 1 its right */
    /** @param {Radius} radius @param {number} i @returns {(side: number) => number} */
    const cornersOf = (radius, i) => (side) => (typeof radius === 'function' ? radius(i, side > 0 ? 0 : 1) : radius);

    /**
     * Where a junction's mouths are to open, before their corners are given: the road that comes in and the edge it meets. @param {any} o junctionOf's or roundaboutOf's
     * @returns {Array<{arm: Arm, edge: any, way?: number, angle?: number, heading: number}>} way: the side of the through road; angle: that round a roundabout
     */
    function sitesOf(o) {
      if (o.centre) return roundSites(o).sites;
      const w1 = o.mainWidth / 2; const main = placeAt(o.main, o.at.main); const arms = armsOf(o.side, o.at.side, o.sideWidth / 2, o.sideFall, w1 + 0.5, o.island).filter((x) => !o.outs || o.outs.includes(x.out)); if (!arms.length) throw new Wrong('noarm');
      return arms.map((arm) => { const heading = armPlace(arm, 0).heading; const sin = Math.sin(heading - main.heading); const way = sin >= 0 ? 1 : -1; if (Math.abs(sin) < 0.2) throw new Wrong('angle'); return { arm, heading, way, edge: straightEdge(o.main, way, w1, o.mainFall) }; });
    }
    /** The radius of the corner that touches the edge at `m`, null when none does. @param {any} site sitesOf's @param {number} k 0 the arm's left side, 1 its right @param {number} m */
    function radiusAt(site, k, m) {
      const { arm, edge } = site; const side = k ? -1 : 1;
      for (const r of [10, 4, 25, 60]) { const got = solve((v, u) => { const a = edge.out(m, v); const b = armPoint(arm, u, side * (arm.half + v)); return [a[0] - b[0], a[1] - b[1]]; }, r, r); if (got && got[0] > 0.1 && got[1] > 0) return got[0]; }
      return null;
    }
    /**
     * A junction where the main road runs through: a mouth on each side the other road goes on from, one in a T and two in a four-way junction.
     * @param {{main: any, side: any, at: {main: number, side: number}, mainWidth: number, sideWidth: number, mainFall: Fall, sideFall: Fall, radius: Radius, outs?: number[], island?: Island|null}} o outs: the ways the other road may go on, 1 as its line runs and -1 against it, when it is not to be both; the falls outwards from the middle, as ratios; island: one in each mouth
     */
    function junctionOf(o) {
      const w1 = o.mainWidth / 2; const main = placeAt(o.main, o.at.main); const sites = sitesOf(o); const w2 = sites[0].arm.half;
      return { arms: sites.map((x) => x.arm), mouths: sites.map(({ arm, edge, heading: h, way: side1 }, i) => {
        const radius = cornersOf(o.radius, i); const sin = Math.sin(h - main.heading); const way = /** @type {number} */ (side1);
        // To the arm's left, seen outwards, is back along the main road when the arm leaves on its left side.
        const m = mouthOf(edge, arm, radius, (side) => { const r = radius(side); const cos = Math.cos(h - main.heading) * way; const s = Math.abs(sin); return [o.at.main - way * side * (w2 + r) / s + cos * way * (w1 + r) / s, (w1 + r) / s - side * cos * (w2 + r) / s]; });
        const cuts = m.corners.map((c) => c.m).sort((a, b) => a - b); if (cuts[0] < 0 || cuts[1] > o.main.length) throw new Wrong('main', { need: tidy(Math.max(-cuts[0], cuts[1] - o.main.length), 1) });
        const outwards = (/** @type {number} */ d) => fallAt(o.mainFall, d, way); return Object.assign(m, { way, edge, outwards, from: cuts[0], to: cuts[1], below: m.belowOf(outwards) });
      }) };
    }
    /**
     * A roundabout: a mouth where each road comes in. The ring lies level round its middle line at `z`, falling outwards.
     * @param {{lines: Array<{line: any, at: number, width: number, fall: Fall}>, centre: number[], inner: number, ring: number, fall: number, radius: Radius, z?: number|null, island?: Island|null}} o inner: the central island's radius; ring: the ring's width
     */
    function roundaboutOf(o) {
      const outer = o.inner + o.ring; const middle = o.inner + o.ring / 2; const { sites, z, mean, edge } = roundSites(o);
      const mouths = sites.map(({ arm, angle }, i) => {
        if (arm.half >= outer) throw new Wrong('ring'); const a = /** @type {number} */ (angle); const radius = cornersOf(o.radius, i);
        const m = mouthOf(edge, arm, radius, (side) => { const far = outer + radius(side); const b = Math.asin(Math.min(0.99, (arm.half + radius(side)) / far)); return [a + side * b, far * Math.cos(b)]; }); return Object.assign(m, { angle: a, edge, outwards: () => o.fall, from: m.corners[1].m, to: m.corners[0].m, below: m.belowOf(() => o.fall) });
      });
      mouths.forEach((m, i) => { const next = mouths[(i + 1) % mouths.length]; const gap = turn2(next.angle - m.angle) - (m.to - m.angle) - (next.angle - next.from); if (gap < 0.02) throw new Wrong('tight'); });
      return { arms: sites.map((x) => x.arm), mouths, z, mean, outer, middle, inner: o.inner, ring: o.ring, fall: o.fall, centre: o.centre };
    }
    /** The roads that come into a roundabout, against the clock, its height and the ring's edge; `mean` is the roads' own height there. @param {any} o roundaboutOf's */
    function roundSites(o) {
      const outer = o.inner + o.ring; const angleOf = (/** @type {Arm} */ arm) => { const p = armPoint(arm, outer, 0); return Math.atan2(p[1] - o.centre[1], p[0] - o.centre[0]); };
      const arms = o.lines.flatMap((x) => armsOf(x.line, x.at, x.width / 2, x.fall, outer + 1, o.island)).sort((a, b) => turn2(angleOf(a)) - turn2(angleOf(b))); if (arms.length < 3) throw new Wrong('few', { n: arms.length });
      const heights = arms.map((a) => armPlace(a, outer).z); if (heights.some((v) => v === null)) throw new Wrong('flat');
      const mean = tidy(/** @type {number} */ (heights.reduce((s, v) => /** @type {number} */ (s) + /** @type {number} */ (v), 0)) / heights.length, 3); const z = o.z === null || o.z === undefined ? mean : o.z; const edge = roundEdge(o.centre, outer, z - o.fall * o.ring / 2);
      return { mean, z, edge, sites: arms.map((arm) => ({ arm, edge, angle: angleOf(arm), heading: armPlace(arm, 0).heading })) };
    }
    /** What fills a roundabout's island: a level round, its points begun at the angle `first`. @param {number[]} centre @param {number} radius @param {number} z @param {number} first */
    function discOf([cx, cy], radius, z, first) {
      const n = 72; const points = [[tidy(cx), tidy(cy), tidy(z)]].concat(Array.from({ length: n }, (_v, i) => { const a = first + i / n * 2 * Math.PI; return [tidy(cx + Math.cos(a) * radius), tidy(cy + Math.sin(a) * radius), tidy(z)]; }));
      return { points, triangles: Array.from({ length: n }, (_v, i) => [0, i + 1, (i + 1) % n + 1]) };
    }
    /** How a roundabout's circle lies as a line, which goes against the clock from the angle `first`. @param {any} got roundaboutOf's @param {number} first */
    const circleOf = (got, first) => ({ start: [tidy(got.centre[0] + Math.cos(first) * got.middle), tidy(got.centre[1] + Math.sin(first) * got.middle)], direction: tidy(((first * 180 / Math.PI + 90) % 360 + 360) % 360, 9), start_height: got.z });
    const turn2 = (/** @type {number} */ a) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

    /**
     * A kerb along a mouth's side: a band outside its edge, `up` above it. @param {any} mouth @param {number} k 0 the arm's left side, 1 its right @param {number} width @param {number} up
     * @returns {{surface: {points: number[][], triangles: number[][]}, length: number}}
     */
    function kerbOf(mouth, k, width, up) {
      const pts = mouth.borders[k].filter((/** @type {number[]} */ p, /** @type {number} */ i, /** @type {number[][]} */ all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 0.01); const c = mouth.corners[k]; const left = k ? -1 : 1;
      const outer = pts.map((/** @type {number[]} */ p, /** @type {number} */ i) => {
        const d = [p[0] - c.centre[0], p[1] - c.centre[1]]; const l = Math.hypot(d[0], d[1]); const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)]; const g = [b[0] - a[0], b[1] - a[1]]; const n = Math.hypot(g[0], g[1]) || 1;
        // On the arc straight towards its centre, along the road beside it square to the way it goes.
        return Math.abs(l - c.radius) < 0.02 && i < pts.length - 1 ? [p[0] - d[0] / l * width, p[1] - d[1] / l * width] : [p[0] - g[1] / n * left * width, p[1] + g[0] / n * left * width];
      });
      const points = pts.concat(outer).map((/** @type {number[]} */ p, /** @type {number} */ i) => [tidy(p[0]), tidy(p[1]), tidy(pts[i % pts.length][2] + up)]); const n = pts.length; const triangles = [];
      for (let i = 0; i + 1 < n; i++) triangles.push([i, i + 1, n + i + 1], [i, n + i + 1, n + i]);
      return { surface: { points, triangles }, length: shares(pts.map((/** @type {number[]} */ p, /** @type {number} */ i) => mix(p, outer[i], 0.5))).length };
    }
    /** The height of a surface over a point in the plan; null beside it. @param {{points: number[][], triangles: number[][]}} s @param {number[]} p */
    function heightIn(s, p) {
      let best = /** @type {number|null} */ (null); let least = -1e-3;
      for (const t of s.triangles) { const [a, b, c] = t.map((i) => s.points[i]); const all = crossOf(s.points, t); if (!all) continue; const u = crossOf([p, b, c], [0, 1, 2]) / all; const v = crossOf([a, p, c], [0, 1, 2]) / all; const w = 1 - u - v; const in_ = Math.min(u, v, w); if (in_ > least) { least = in_; best = u * a[2] + v * b[2] + w * c[2]; if (in_ >= 0) break; } }
      return best;
    }
    /**
     * A mouth's traffic island standing on its surface: the kerb round it in two halves, and what fills it. @param {any} mouth @param {number} up how high it stands @param {number} kerb the kerb's width, 0 for none
     * @returns {{kerbs: Array<{surface: {points: number[][], triangles: number[][]}, length: number}>, fill: {points: number[][], triangles: number[][], outline: number[][]}}}
     */
    function islandOf(mouth, up, kerb) {
      const { arm, island } = mouth; const { from, to, radius } = island; if (radius - kerb < 0.05) throw new Wrong('island'); const CAP = 6; const n = Math.max(1, Math.ceil(to - from));
      // From the tip of one round end to the tip of the other: how far out along the arm, and the shares of the radius along and beside it.
      const at = Array.from({ length: CAP + 1 }, (_v, k) => { const a = k / CAP * Math.PI / 2; return [from, -Math.cos(a), Math.sin(a)]; }).concat(Array.from({ length: n - 1 }, (_v, i) => [from + (to - from) * (i + 1) / n, 0, 1]), Array.from({ length: CAP + 1 }, (_v, k) => { const a = k / CAP * Math.PI / 2; return [to, Math.sin(a), Math.cos(a)]; }));
      const line = (/** @type {number} */ r, /** @type {number} */ side) => at.map(([u, on, off]) => { const p = armPoint(arm, u + on * r, side * off * r); const z = heightIn(mouth.surface, p); if (z === null) throw new Wrong('island'); return [p[0], p[1], z + up].map((x) => tidy(x)); });
      const band = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) => ({ points: a.concat(b), triangles: a.slice(1).flatMap((_v, i) => [[i, i + 1, a.length + i + 1], [i, a.length + i + 1, a.length + i]]) });
      const inner = radius - kerb; const [left, middle, right] = [1, 0, -1].map((side) => line(inner, side)); const m = at.length; const points = left.concat(middle.slice(1, -1), right.slice(1, -1)); const of = (/** @type {number} */ row, /** @type {number} */ i) => (!row || !i || i === m - 1 ? i : m + (row - 1) * (m - 2) + i - 1); const triangles = /** @type {number[][]} */ ([]);
      for (let i = 0; i + 1 < m; i++) for (const row of [0, 1]) { const [a, b, c, d] = [of(row, i), of(row, i + 1), of(row + 1, i + 1), of(row + 1, i)]; if (b !== c) triangles.push([a, b, c]); if (a !== d) triangles.push([a, c, d]); }
      const kerbs = kerb > 0 ? [[line(radius, 1), left], [right, line(radius, -1)]].map(([a, b]) => ({ surface: band(a, b), length: shares(a.map((p, i) => mix(p, b[i], 0.5))).length })) : [];
      return { kerbs, fill: { points, triangles, outline: left.concat(right.slice(1, -1).reverse()) } };
    }
    /** How far bodies go in over a mouth's traffic island (m), at most to its middle; 0 without one or when they pass it. @param {any} mouth @param {Array<{units: any[]}>} steps @param {number} margin */
    function overTraffic(mouth, steps, margin) {
      const own = mouth.island; let most = 0; if (!own) return 0; const line = own.middle; const reach = shares(line).length + 30;
      const off = (/** @type {number[]} */ p) => { let d = Infinity; for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]]; const g = [b[0] - a[0], b[1] - a[1]]; const l = g[0] * g[0] + g[1] * g[1] || 1; const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * g[0] + (p[1] - a[1]) * g[1]) / l)); d = Math.min(d, Math.hypot(a[0] + g[0] * t - p[0], a[1] + g[1] * t - p[1])); } return d; };
      for (const st of steps) for (const u of st.units) {
        if (!u.wide || Math.hypot(u.body[0][0] - line[0][0], u.body[0][1] - line[0][1]) > reach) continue; let d = Infinity; const n = u.body.length;
        for (let i = 0; i < n; i++) { const [a, b] = [u.body[i], u.body[(i + 1) % n]]; const k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) || 1; for (let j = 0; j < k; j++) d = Math.min(d, off(mix(a, b, j / k))); }
        // A body with the island's middle under it, though no edge of it there, is as far in as one can be.
        const over = line.some((/** @type {number[]} */ p) => new Set(u.body.map((/** @type {number[]} */ a, /** @type {number} */ i) => Math.sign(crossOf([a, u.body[(i + 1) % n], p], [0, 1, 2])))).size === 1); most = Math.max(most, own.radius - (over ? 0 : d) + margin);
      }
      return most;
    }
    /** A surface as much lower. @param {{points: number[][], triangles: number[][]}} s @param {number} down */
    const lowered = (s, down) => ({ points: s.points.map((p) => [p[0], p[1], tidy(p[2] - down)]), triangles: s.triangles });
    /** A surface's size seen from above (m²), and its steepest slope (a ratio) where a triangle is no sliver. @param {{points: number[][], triangles: number[][]}} s */
    function sizeOf(s) {
      let area = 0; let slope = 0;
      for (const t of s.triangles) {
        const n = crossOf(s.points, t); area += Math.abs(n) / 2; if (Math.abs(n) < 0.1) continue; const [a, b, c] = t.map((i) => s.points[i]); const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
        slope = Math.max(slope, Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2]) / Math.abs(n));
      }
      return { area, slope };
    }
    /** How far the surfaces lie under and over the ground. @param {any[]} surfaces @param {(x: number, y: number) => number|null} ground @returns {{low: number, high: number, known: number, of: number}} */
    function overGround(surfaces, ground) {
      const out = { low: Infinity, high: -Infinity, known: 0, of: 0 }; for (const s of surfaces) for (const p of s.points) { out.of++; const z = ground(p[0], p[1]); if (z === null) continue; out.known++; out.low = Math.min(out.low, p[2] - z); out.high = Math.max(out.high, p[2] - z); }
      return out;
    }

    /**
     * The primary road's steepest gradient near a junction, for K236410. @param {any} line @param {number} at @param {number} speed the reference speed (km/h)
     * @returns {{within: number, steepest: number, seen: number}|null} within: how far each way it is asked for, seen: how far the line goes at least; null for a speed the requirement has no figure for
     */
    function approachOf(line, at, speed) {
      const row = RULES.approach.rows.find((x) => speed >= x.speed); if (!row) return null; const [a, b] = [Math.max(0, at - row.within), Math.min(line.length, at + row.within)]; let steepest = 0;
      for (let i = 0, n = Math.max(1, Math.ceil(b - a)); i <= n; i++) steepest = Math.max(steepest, Math.abs(line.at(a + (b - a) * i / n).gradient || 0));
      return { within: row.within, steepest, seen: Math.min(at - a, b - at) };
    }
    /**
     * How a road that comes in lies in its middle out from the edge: over the mouth's surface, and then as its line. @param {any} mouth @param {Rest} rule @param {number|null} [fall] the primary road's fall outwards at the edge, for the break against it
     * @returns {{length: number, seen: number, height: number, slope: number, state: 'ok'|'ask'|'over', bend: number|null}} length: what it is judged over, seen: how much of that the line has; height: how far from the edge's height it comes at most, slope: the steepest metre; ask: the requirement needs the client's approval
     */
    function restOf(mouth, rule, fall = null) {
      const { arm, begin } = mouth; const has = Math.max(0, (arm.out > 0 ? arm.line.length - arm.from : arm.from) - begin); const E = 1e-4;
      const at = (/** @type {number} */ d) => { const u = begin + d; return /** @type {number} */ (u < mouth.end ? heightIn(mouth.surface, armPoint(arm, Math.max(u, begin + 0.001), 0)) : armHeight(arm, u, 0)); };
      const seen = Math.min(rule.length, has); const n = Math.max(1, Math.ceil(seen - 1e-6)); const zs = Array.from({ length: n + 1 }, (_v, i) => at(Math.min(i, seen)));
      const over = (/** @type {number} */ k) => { let height = 0; let slope = 0; for (let i = 1; i <= k; i++) { height = Math.max(height, Math.abs(zs[i] - zs[0])); const run = Math.min(i, seen) - (i - 1); if (run > 0.2) slope = Math.max(slope, Math.abs(zs[i] - zs[i - 1]) / run); } return { height, slope }; };
      const judge = (/** @type {{height: number, slope: number}} */ x) => (x.height <= rule.height + E && x.slope <= (rule.slope ?? Infinity) + E ? 'ok' : x.height <= (rule.more ?? rule.height) + E && x.slope <= (rule.last ?? Infinity) + E ? 'ask' : 'over');
      let k = n; let got = over(n); let state = judge(got);
      // A shorter one, where the requirement lets it be with approval.
      if (state === 'over' && rule.least) for (let i = n - 1; i >= rule.least; i--) { const x = over(i); if (judge(x) !== 'over') { k = i; got = x; state = 'ask'; break; } }
      const first = Math.min(2, seen); const bend = fall === null || first < 0.5 ? null : Math.abs((at(first) - zs[0]) / first + fall);
      return Object.assign(got, { length: k === n ? rule.length : k, seen, state, bend });
    }
    /** The outer radius K236604's figure has for a design vehicle round an inner radius, straight between the points read off it; null for one it has no curve for, or outside them. @param {string} code @param {number} inner */
    function outerFor(code, inner) {
      const { inner: xs, outer } = RULES.turning; const ys = Object.hasOwn(outer, code) ? outer[code] : null; if (!ys || inner < xs[0] || inner > xs[xs.length - 1]) return null;
      const i = Math.max(1, xs.findIndex((x) => x >= inner)); return ys[i - 1] + (ys[i] - ys[i - 1]) * (inner - xs[i - 1]) / (xs[i] - xs[i - 1]);
    }

    /**
     * The four turns of a mouth on the road that runs through, each as the way the middle of the front axle goes: in the middle of its own lane, with the radius of the corner it goes round as far as the lanes are from it, or a smaller one before a traffic island.
     * @param {any} main the road that runs through @param {any} mouth junctionOf's @param {number} mainHalf @param {number} [before] how far the vehicle drives straight first (m)
     * @returns {Array<{key: string, way: number[][]}>}
     */
    function turnsOf(main, mouth, mainHalf, before = 30) {
      const { arm, way } = mouth; const out = /** @type {any[]} */ ([]); const lane1 = mainHalf / 2; const lane2 = mouth.laneAt(0);
      // Right-hand traffic: into the arm one drives on its right side seen outwards (-1), out of it on its left; along the main road on the right of the way one goes.
      for (const [key, into, along] of /** @type {Array<[string, boolean, number]>} */ ([['rightin', true, way > 0 ? -1 : 1], ['leftin', true, way > 0 ? 1 : -1], ['rightout', false, way > 0 ? 1 : -1], ['leftout', false, way > 0 ? -1 : 1]])) {
        const e1 = -along * lane1; const e2 = into ? -lane2 : lane2; const near = Math.sign(e1) === way;
        // The arc's centre lies on the corner's side: before the arm when the vehicle comes from there.
        const from = into ? -along : along; const c = mouth.corners.reduce((/** @type {any} */ a, /** @type {any} */ b) => ((b.m - a.m) * from > 0 ? b : a)); const s = c.side; let r = c.radius + mainHalf + (near ? -lane1 : lane1);
        // To the left before a traffic island: round its end, so that the vehicle is in its lane where the island begins.
        const nose = !near && mouth.island ? solve((m, q) => { const a = beside(placeAt(main, m), e1 + way * q); const b = armPoint(arm, mouth.island.from, e2 + s * q); return [a[0] - b[0], a[1] - b[1]]; }, c.m, r) : null; if (nose && nose[1] > 2 && nose[1] < r) r = nose[1];
        const got = solve((m, u) => { const p = placeAt(main, m); const a = beside(p, e1 + way * r); const b = armPoint(arm, u, e2 + s * r); return [a[0] - b[0], a[1] - b[1]]; }, c.m, c.u);
        if (!got) continue; const [m, u] = got; const centre = beside(placeAt(main, m), e1 + way * r); const a = beside(placeAt(main, m), e1); const b = armPoint(arm, u, e2);
        const t0 = Math.atan2(a[1] - centre[1], a[0] - centre[0]); const turn = turnOf(Math.atan2(b[1] - centre[1], b[0] - centre[0]) - t0); const n = Math.max(8, Math.ceil(Math.abs(turn) * r));
        const pts = []; for (let d = before; d > 0; d -= 1) pts.push(beside(placeAt(main, m + from * d), e1)); for (let i = 0; i <= n; i++) { const t = t0 + turn * i / n; pts.push([centre[0] + Math.cos(t) * r, centre[1] + Math.sin(t) * r]); } for (let d = 1; d <= before; d += 1) pts.push(armPoint(arm, u + d, Math.sign(e2) * mouth.laneAt(u + d)));
        out.push({ key, way: into ? pts : pts.reverse() });
      }
      return out;
    }
    /**
     * The ways through a roundabout, against the clock: from each road to the next one, and all the way round to the road it came from. The front axle goes in the middle of the lanes and of the ring.
     * @param {any} r roundaboutOf's @param {number} [before] @returns {Array<{key: string, from: number, way: number[][]}>}
     */
    function roundsOf(r, before = 30) {
      const swing = (/** @type {any} */ m, /** @type {number} */ side) => {
        const lane = m.laneAt(0); const c = m.corners[side > 0 ? 0 : 1]; const own = c.radius + Math.min(lane, r.ring / 2); const at = (/** @type {number} */ t) => [r.centre[0] + Math.cos(t) * (r.middle + own), r.centre[1] + Math.sin(t) * (r.middle + own)];
        const got = solve((t, u) => { const a = at(t); const b = armPoint(m.arm, u, side * (lane + own)); return [a[0] - b[0], a[1] - b[1]]; }, c.m, c.u); if (!got) return null;
        const o = at(got[0]); const b = armPoint(m.arm, got[1], side * lane); const t0 = Math.atan2(b[1] - o[1], b[0] - o[0]); const turn = turnOf(got[0] + Math.PI - t0); const n = Math.max(8, Math.ceil(Math.abs(turn) * own)); const pts = [];
        for (let d = before; d > 0; d--) pts.push(armPoint(m.arm, got[1] + d, side * m.laneAt(got[1] + d))); for (let i = 0; i <= n; i++) { const t = t0 + turn * i / n; pts.push([o[0] + Math.cos(t) * own, o[1] + Math.sin(t) * own]); }
        return { angle: got[0], pts };
      };
      const all = r.mouths.map((/** @type {any} */ m) => ({ into: swing(m, 1), out: swing(m, -1) })); const out = /** @type {any[]} */ ([]);
      all.forEach((/** @type {any} */ a, /** @type {number} */ i) => {
        for (const [key, j] of /** @type {Array<[string, number]>} */ ([['next', (i + 1) % all.length], ['around', i]])) {
          const b = all[j]; if (!a.into || !b.out) continue; let go = turn2(b.out.angle - a.into.angle); if (go < 1e-9) go += 2 * Math.PI; const n = Math.ceil(go * r.middle); const ring = Array.from({ length: Math.max(0, n - 1) }, (_v, k) => { const t = a.into.angle + go * (k + 1) / n; return [r.centre[0] + Math.cos(t) * r.middle, r.centre[1] + Math.sin(t) * r.middle]; });
          out.push({ key, from: i, way: a.into.pts.concat(ring, b.out.pts.slice().reverse()) });
        }
      });
      return out;
    }
    /** How far bodies go in over the central island (m). @param {any} r @param {Array<{units: any[]}>} steps @param {number} margin */
    function overIsland(r, steps, margin) {
      let most = 0;
      for (const st of steps) for (const u of st.units) if (u.wide) for (let i = 0; i < u.body.length; i++) {
        const [a, b] = [u.body[i], u.body[(i + 1) % u.body.length]]; const g = [b[0] - a[0], b[1] - a[1]]; const l = g[0] * g[0] + g[1] * g[1] || 1; const t = Math.min(1, Math.max(0, ((r.centre[0] - a[0]) * g[0] + (r.centre[1] - a[1]) * g[1]) / l));
        most = Math.max(most, r.inner - Math.hypot(a[0] + g[0] * t - r.centre[0], a[1] + g[1] * t - r.centre[1]) + margin);
      }
      return most;
    }
    /**
     * How far bodies go over a mouth's corners (m), 0 when they stay on the road: inside the corner's circle between where it touches the two edges.
     * @param {any} mouth @param {Array<{units: any[]}>} steps analysis/swept-path's @param {number} margin
     */
    function overCorner(mouth, steps, margin) {
      let most = 0;
      for (const c of mouth.corners) for (const st of steps) for (const u of st.units) {
        if (!u.wide) continue;
        for (let i = 0; i < u.body.length; i++) {
          const [a, b] = [u.body[i], u.body[(i + 1) % u.body.length]]; const g = [b[0] - a[0], b[1] - a[1]]; const l = g[0] * g[0] + g[1] * g[1] || 1; const n = Math.ceil(Math.sqrt(l));
          for (let k = 0; k <= n; k++) { const p = [a[0] + g[0] * k / n, a[1] + g[1] * k / n]; const d = [p[0] - c.centre[0], p[1] - c.centre[1]]; const t = turnOf(Math.atan2(d[1], d[0]) - c.from) / c.turn; if (t > 0 && t < 1) most = Math.max(most, c.radius - Math.hypot(d[0], d[1]) + margin); }
        }
      }
      return most;
    }

    /**
     * The steps that take away what is swept along a line between two distances, so that the junction's surfaces do not lie in it.
     * @param {Array<{id: any, from: number, to: number}>} runs @param {number} a @param {number} b
     */
    function cutSteps(runs, a, b) {
      const LEAST = 0.01; const out = /** @type {any[]} */ ([]);
      for (const r of runs) {
        const lo = Math.max(a, r.from); const hi = Math.min(b, r.to); if (hi - lo < LEAST) continue; const at = (lo - r.from >= LEAST ? [lo] : []).concat(r.to - hi >= LEAST ? [hi] : []).map((d) => tidy(d, 3));
        if (at.length) out.push({ tool: 'split_along', args: { id: r.id, at } });
        // The first of the new parts begins at the first cut; without a cut before it, what goes is what keeps the old identity.
        out.push({ tool: 'delete_elements', args: at.length && lo - r.from >= LEAST ? (/** @type {any[]} */ _refs, /** @type {string[]} */ before) => ({ ids: [before[0]], confirm: true }) : { ids: [r.id], confirm: true } });
      }
      return out;
    }
    return { RULES, Wrong, crossing, gon, fallsOf, widthsOf, junctionOf, roundaboutOf, sitesOf, roundSites, radiusAt, discOf, circleOf, turn2, approachOf, fallOf: fallAt, restOf, outerFor, kerbOf, islandOf, overTraffic, heightIn, lowered, sizeOf, overGround, turnsOf, roundsOf, overCorner, overIsland, cutSteps, placeAt, armPoint };
  });
})();
