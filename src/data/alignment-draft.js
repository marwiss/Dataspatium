// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An alignment being drawn or changed (P-82): between the way a person gives it and the way the core takes it (create_alignment).
 *
 * - In plan: points where the straight lines meet, with one radius and one length of transition, become lines, transitions and arcs
 *   (`planOf`), the curve laid so that it touches both lines. A point may be a corner without a curve: the next line then turns there.
 * - In profile: points {at, height, curve}, where `curve` is the length of the vertical curve there, become gradients and parabolas or
 *   arcs (`profileOf`), and a profile's segments become points again (`pointsOf`).
 * - `lineOf` is the line of the core's lists as data/alignment draws a file's; `draftOf` the lists of an alignment in a file.
 *
 * Metres and radians inside, degrees and ratios in the core's lists. Pure; the core checks and writes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/alignment-draft', ['data/alignment'], (alignment) => {
    const RAD = Math.PI / 180; const LEAST = 0.001;
    const PLAN = { line: 'LINE', arc: 'CIRCULARARC', clothoid: 'CLOTHOID', bloss: 'BLOSSCURVE', cosine: 'COSINECURVE', sine: 'SINECURVE', helmert: 'HELMERTCURVE', viennese: 'VIENNESEBEND' };
    const PROFILE = { gradient: 'CONSTANTGRADIENT', parabola: 'PARABOLICARC', arc: 'CIRCULARARC' };
    const CANT = { constant: 'CONSTANTCANT', linear: 'LINEARTRANSITION', bloss: 'BLOSSCURVE', cosine: 'COSINECURVE', sine: 'SINECURVE', helmert: 'HELMERTCURVE', viennese: 'VIENNESEBEND' };
    const named = (kinds, type) => (Object.entries(kinds).find(([, v]) => v === type) || [''])[0];
    const tidy = (v, n = 6) => Number(v.toFixed(n)) + 0;
    const lengthOf = (rows) => rows.reduce((a, g) => a + (g.length || 0), 0);
    /** An error with the key of its text and the number of the point, from 1. */
    const fail = (key, at) => Object.assign(new Error('alignment: ' + key), { key, at });

    /**
     * The segments in plan through points where the straight lines meet.
     * @param {number[][]} points [x, y] @param {{radius: number, transition?: number, type?: string, corners?: boolean[]}} o the curves' radius and the length of the transition on each side, and which of the points are corners without a curve
     * @returns {{start: number[], direction: number, horizontal: any[]}} throws an error with `key` (short, sharp, long) and `at`
     */
    function planOf(points, o) {
      const kept = points.map((_p, i) => i).filter((i) => !i || Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) > LEAST); const pts = kept.map((i) => points[i]); const turns = pts.map(() => 0);
      if (pts.length < 2) throw fail('short', 1);
      const ways = pts.slice(1).map((p, i) => ({ l: Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), a: Math.atan2(p[1] - pts[i][1], p[0] - pts[i][0]) }));
      const curves = pts.map(() => /** @type {any} */ (null));
      for (let i = 1; i < pts.length - 1; i++) {
        const turn = Math.atan2(Math.sin(ways[i].a - ways[i - 1].a), Math.cos(ways[i].a - ways[i - 1].a)); const angle = Math.abs(turn);
        if (angle < 1e-6) continue;
        if (angle > 170 * RAD) throw fail('sharp', i + 1);
        if (o.corners && o.corners[kept[i]]) { turns[i] = turn; continue; }
        const r = o.radius; const l = o.transition || 0; const spent = l / (2 * r);
        if (2 * spent > angle + 1e-9) throw fail('long', i + 1);
        // Where a transition from straight ends, and how far it moves the arc in and along.
        const end = l ? alignment.inPlan({ type: PLAN[o.type || 'clothoid'], x: 0, y: 0, direction: 0, k0: 0, k1: 1 / r, length: l }, l) : { x: 0, y: 0 };
        const tangent = end.x - r * Math.sin(spent) + (r + end.y - r * (1 - Math.cos(spent))) * Math.tan(angle / 2);
        curves[i] = { tangent, arc: r * (angle - 2 * spent), side: turn > 0 ? 1 : -1 };
      }
      const horizontal = /** @type {any[]} */ ([]); const type = o.type || 'clothoid';
      for (let i = 0; i < ways.length; i++) {
        const straight = ways[i].l - (curves[i] ? curves[i].tangent : 0) - (curves[i + 1] ? curves[i + 1].tangent : 0);
        if (straight < -LEAST) throw fail('short', curves[i + 1] ? i + 2 : i + 1);
        const first = horizontal.length;
        if (straight >= LEAST) {
          const last = horizontal[horizontal.length - 1];
          if (last && last.type === 'line' && !turns[i]) last.length += straight; else horizontal.push({ type: 'line', length: straight });
        }
        const c = curves[i + 1];
        if (c) bent(c);
        if (turns[i]) horizontal[first].turn = tidy(turns[i] / RAD);
      }
      function bent(c) {
        const radius = c.side * o.radius;
        if (o.transition) horizontal.push({ type, length: o.transition, end_radius: radius });
        if (c.arc >= LEAST) horizontal.push({ type: 'arc', length: c.arc, start_radius: radius });
        if (o.transition) horizontal.push({ type, length: o.transition, start_radius: radius });
      }
      return { start: pts[0].slice(0, 2).map((v) => tidy(v)), direction: tidy(ways[0].a / RAD, 9), horizontal: horizontal.map((g) => Object.assign(g, { length: tidy(g.length) })) };
    }

    /** How much the way turns at the middle of three points, in degrees, positive to the left. @param {number[]} a @param {number[]} b @param {number[]} c */
    function turnAt(a, b, c) { const u = [b[0] - a[0], b[1] - a[1]]; const v = [c[0] - b[0], c[1] - b[1]]; return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) / RAD; }

    /** How far before and after its point a vertical curve reaches: half each way for a parabola, a little apart for an arc. */
    function reach(kind, g0, g1, curve) {
      if (kind !== 'arc' || g0 === g1) return [curve / 2, curve / 2];
      const c0 = 1 / Math.hypot(1, g0); const c1 = 1 / Math.hypot(1, g1);
      return [curve * c0 / (c0 + c1), curve * c1 / (c0 + c1)];
    }
    /**
     * The profile of points along the line. The first stands at 0 and the last where the line ends.
     * @param {Array<{at: number, height: number, curve?: number}>} points in order @param {number} length the line's, in plan @param {string} [kind] parabola or arc
     * @returns {{start_height: number, vertical: any[]}} throws an error with `key` (few, order, ends, steep, curve) and `at`
     */
    function profileOf(points, length, kind = 'parabola') {
      if (points.length < 2) throw fail('few', 1);
      if (Math.abs(points[0].at) > LEAST) throw fail('ends', 1);
      if (Math.abs(points[points.length - 1].at - length) > 0.01) throw fail('ends', points.length);
      const grades = points.slice(1).map((p, i) => { if (!(p.at - points[i].at >= 0.01)) throw fail('order', i + 2); const g = (p.height - points[i].height) / (p.at - points[i].at); if (Math.abs(g) > 1) throw fail('steep', i + 2); return tidy(g, 9); });
      const reaches = points.map((p, i) => (i && i < points.length - 1 && p.curve && Math.abs(grades[i] - grades[i - 1]) > 1e-9 ? reach(kind, grades[i - 1], grades[i], p.curve) : [0, 0]));
      const vertical = [];
      for (let i = 0; i < grades.length; i++) {
        const straight = points[i + 1].at - points[i].at - reaches[i][1] - reaches[i + 1][0];
        if (straight < -LEAST) throw fail('curve', i + 1 < points.length - 1 ? i + 2 : i + 1);
        if (straight >= LEAST) vertical.push({ type: 'gradient', length: straight, start_gradient: grades[i] });
        if (reaches[i + 1][0]) vertical.push({ type: kind, length: points[i + 1].curve, start_gradient: grades[i], end_gradient: grades[i + 1] });
      }
      // The last takes the rest, so that rounding leaves no gap at the end.
      return { start_height: tidy(points[0].height), vertical: vertical.map((v, i) => Object.assign({}, v, { length: i === vertical.length - 1 ? null : tidy(v.length) })) };
    }
    /**
     * A profile's points again, from the core's list: where two tangents meet. @param {number} height @param {any[]} vertical @param {number} length
     * @returns {{points: Array<{at: number, height: number, curve: number}>, kind: string}}
     */
    function pointsOf(height, vertical, length) {
      if (!vertical || !vertical.length) return { points: [], kind: 'parabola' };
      const points = [{ at: 0, height: tidy(height || 0), curve: 0 }]; let kind = 'parabola'; let at = 0; let h = height || 0; let grade = /** @type {number|null} */ (null); let used = 0;
      for (const v of vertical) {
        const l = v.length === null || v.length === undefined ? length - used : v.length; const g0 = v.start_gradient === undefined || v.start_gradient === null ? grade || 0 : v.start_gradient;
        // A break between two gradients without a curve.
        if (grade !== null && Math.abs(g0 - grade) > 1e-9) points.push({ at: tidy(at), height: tidy(h), curve: 0 });
        if (v.type === 'gradient') { h += g0 * l; grade = g0; } else {
          kind = v.type; const g1 = v.end_gradient; const [before, after] = reach(v.type, g0, g1, l);
          points.push({ at: tidy(at + before), height: tidy(h + g0 * before), curve: tidy(l) });
          h += g0 * before + g1 * after; grade = g1;
        }
        at += l; used += l;
      }
      points.push({ at: tidy(length), height: tidy(h), curve: 0 });
      return { points, kind };
    }

    /**
     * The line of the core's lists, as data/alignment gives a file's. @param {any} d {start, direction, horizontal, start_height, vertical, cant, rail_head_distance, referents | start_station}
     */
    function lineOf(d) {
      let at = { x: d.start[0], y: d.start[1], heading: (d.direction || 0) * RAD };
      const horizontal = (d.horizontal || []).map((g, i) => {
        if (i && Number.isFinite(g.turn)) at.heading += g.turn * RAD;
        const k = (r) => (r ? 1 / r : 0); const own = { type: PLAN[g.type], x: at.x, y: at.y, direction: at.heading, k0: k(g.type === 'arc' ? g.start_radius || g.end_radius : g.start_radius), k1: k(g.type === 'arc' ? g.start_radius || g.end_radius : g.end_radius), length: g.length, centre: g.gravity_height || 0 };
        at = alignment.inPlan(own, own.length);
        return own;
      });
      const whole = lengthOf(horizontal); let from = 0; let height = d.start_height || 0; let grade = 0;
      const vertical = (d.vertical || []).map((g) => {
        const length = given(g.length) ? g.length : whole - from; const g0 = given(g.start_gradient) ? g.start_gradient : grade; const g1 = g.type === 'gradient' ? g0 : g.end_gradient;
        const own = { type: PROFILE[g.type], from, length, height, g0, g1 };
        height = alignment.inProfile(own, length).height; grade = g1; from += length;
        return own;
      });
      from = 0; const was = { left: 0, right: 0 };
      const cant = (d.cant || []).map((g) => {
        const length = given(g.length) ? g.length : whole - from; const side = (k) => { const v = g[k] || [was[k], was[k]]; was[k] = v[1]; return v; }; const l = side('left'); const r = side('right');
        const own = { type: CANT[g.type], from, length, left0: l[0], left1: l[1], right0: r[0], right1: r[1] }; from += length;
        return own;
      });
      const referents = d.referents ? d.referents.map((r) => ({ at: r.distance, station: r.station, falling: r.increasing === false })) : given(d.start_station) ? [{ at: 0, station: d.start_station, falling: false }] : [];
      return alignment.lineOf({ horizontal, vertical, cant, referents, frame: d.frame || null, gauge: d.rail_head_distance || null });
    }
    const given = (v) => v !== null && v !== undefined;

    /** Pieces of a profile or a cant with what is missing before, between and after them, by `piece(from, length, before, after)`. */
    function whole(list, length, piece) {
      const out = []; let at = 0; let n = 0;
      const fill = (to, before, after) => { if (to - at > 0.01) { out.push(piece(at, to - at, before, after)); at = to; n++; } };
      for (const v of list) { fill(v.from, out.length ? out[out.length - 1] : null, v); out.push(v); at = Math.max(at, v.from + v.length); }
      if (list.length) fill(length, out[out.length - 1], null);
      return { list: out, filled: n > 0 };
    }
    /**
     * The core's lists of an alignment in a file (data/ifc-details'), to be changed; `unknown` the kinds of segment the core does not make.
     * The core reads the start in the project's coordinates as the file has it: `moved` says that the alignment is placed elsewhere.
     * The core's profile and cant go from the line's start to its end without a gap, a file's need not: what is missing is filled with the
     * gradient or the cant beside it, so that nothing the file has moves along the line, and `filled` says in which part.
     * @param {any} a
     */
    function draftOf(a) {
      const unknown = new Set(); const kind = (kinds, type) => { const k = named(kinds, type); if (!k) unknown.add(type || '?'); return k; };
      const plan = a.horizontal.filter((g) => g.length > LEAST / 10); const first = plan[0];
      const radius = (k) => (k ? tidy(1 / k) : null);
      const horizontal = plan.map((g, i) => { const type = kind(PLAN, g.type); const turn = alignment.turnOf(plan[i - 1], g); return Object.assign({ type, length: tidy(g.length) }, type === 'line' ? {} : { start_radius: radius(g.k0), end_radius: type === 'arc' ? null : radius(g.k1) }, type === 'viennese' && g.centre ? { gravity_height: g.centre } : {}, turn ? { turn: tidy(turn / RAD) } : {}); });
      const inOrder = (list) => list.filter((v) => v.length > LEAST / 10).slice().sort((x, y) => x.from - y.from);
      const total = lengthOf(plan);
      const { list: profile, filled: heights } = whole(inOrder(a.vertical), total, (from, length, before, after) => {
        const h0 = before ? alignment.inProfile(before, before.length).height : after.height - after.g0 * length; const g = !before ? after.g0 : after ? (after.height - h0) / length : before.g1;
        return { type: PROFILE.gradient, from, length, height: h0, g0: g, g1: g };
      });
      const vertical = profile.map((v) => { const type = kind(PROFILE, v.type); const even = type === 'gradient' || Math.abs(v.g1 - v.g0) < 1e-12; return Object.assign({ type: even ? 'gradient' : type, length: tidy(v.length), start_gradient: v.g0 }, even ? {} : { end_gradient: v.g1 }); });
      const { list: canted, filled: rails } = whole(inOrder(a.cant), total, (from, length, before, after) => { const [l, r] = before ? [before.left1, before.right1] : [after.left0, after.right0]; return { type: CANT.constant, from, length, left0: l, left1: l, right0: r, right1: r }; });
      const cant = canted.map((c) => ({ type: kind(CANT, c.type), length: tidy(c.length), left: [tidy(c.left0), tidy(c.left1)], right: [tidy(c.right0), tidy(c.right1)] }));
      const f = a.frame; const moved = !!f && (Math.hypot(...f.o) > 1e-6 || Math.abs(f.x[0] - 1) > 1e-9);
      return { name: a.name || '', description: a.description || '', start: first ? [tidy(first.x), tidy(first.y)] : [0, 0], direction: first ? tidy(first.direction / RAD, 9) : 0, horizontal, start_height: profile.length ? tidy(profile[0].height) : null, vertical, cant,
        rail_head_distance: a.gauge || null, events: (a.events || []).filter((x) => x.distance !== null && x.value !== null).map(({ kind, distance, side, value, transition }) => ({ kind, distance: tidy(distance), side, value, transition })), edges: (a.edges || []).map((x) => Object.assign({}, x)), junctions: (a.junctions || []).map((x) => x.name || '#' + x.id), referents: a.referents.filter((r) => r.station !== null && r.at !== null).map((r) => Object.assign({ distance: tidy(r.at), station: r.station }, r.name ? { name: r.name } : {}, r.incoming !== null && r.incoming !== undefined ? { incoming_station: r.incoming } : {}, r.falling ? { increasing: false } : {})).sort((x, y) => x.distance - y.distance), unknown: Array.from(unknown), filled: [heights ? 'profile' : '', rails ? 'cant' : ''].filter(Boolean), moved, frame: moved ? f : null };
    }
    /** A line's places at even steps, reckoned once: a redrawn junction asks for the nearest of thousands of points. @type {WeakMap<any, Array<{d: number, x: number, y: number}>>} */
    const coarse = new WeakMap();
    /**
     * The point of a line nearest a point in plan: the distance along it, and how far to its left the point lies.
     * @param {any} line data/alignment's @param {number[]} q [x, y] @returns {{at: number, left: number}}
     */
    function nearest(line, q) {
      const far = (d) => { const p = line.at(Math.min(Math.max(d, 0), line.length)); return p ? Math.hypot(p.x - q[0], p.y - q[1]) : Infinity; };
      let step = Math.max(0.5, line.length / 1000); let best = 0; let least = Infinity;
      let places = coarse.get(line);
      if (!places) { places = []; for (let d = 0; d <= line.length + step; d += step) { const on = Math.min(d, line.length); const p = line.at(on); if (p) places.push({ d: on, x: p.x, y: p.y }); } coarse.set(line, places); }
      for (const p of places) { const v = Math.hypot(p.x - q[0], p.y - q[1]); if (v < least) { least = v; best = p.d; } }
      while (step > 1e-4) { step /= 2; for (const d of [best - step, best + step]) if (d >= 0 && d <= line.length && far(d) < least) { least = far(d); best = d; } }
      const p = line.at(best); const a = line.at(Math.max(0, best - 0.01)); const b = line.at(Math.min(line.length, best + 0.01));
      return { at: tidy(best, 3), left: tidy(Math.sign((b.x - a.x) * (q[1] - p.y) - (b.y - a.y) * (q[0] - p.x)) * least, 3) };
    }
    return { nearest, planOf, turnAt, profileOf, pointsOf, lineOf, draftOf, lengthOf, PLAN, PROFILE, CANT };
  });
})();
