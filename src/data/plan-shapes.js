// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The plan editor's shape tools that work on the geometry alone (PLAN 30 b, F537 b, B-129, UL-104): rotate, move a distance, copy's
 * shift, simplify keeping the vertices shared with the neighbours, a circle of a radius, and the line tools (offset, extend or
 * shorten, reverse, split at a point, join two lines), with the parts of a multi-part shape taken apart and put together.
 *
 * Geometry comes in and goes out as GeoJSON in longitude and latitude, the way a plan keeps it. Every distance is metres on the
 * ground: the work is done flat in the local SWEREF 99 zone data/measure chooses for the plan and the place (F536 a), where a grid
 * metre is a ground metre within 0.01 per mille, and turned back. Angles are degrees clockwise, as on a map with north up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-shapes', ['data/geo', 'data/measure'], (geo, measure) => {
    const DEG = Math.PI / 180;

    /** The first coordinate of a geometry. @param {any} c */
    function first(c) { let v = c; while (Array.isArray(v) && Array.isArray(v[0])) v = v[0]; return Array.isArray(v) && typeof v[0] === 'number' ? v : null; }
    /** Every coordinate of nested arrays mapped. @param {any} c @param {(p: number[]) => number[]} fn */
    function mapCoords(c, fn) { return Array.isArray(c[0]) ? c.map((x) => mapCoords(x, fn)) : fn(c); }
    /**
     * The local zone a geometry is worked in and its two ways: lon/lat to [E, N] and back.
     * @param {any} geometry GeoJSON @param {any} [planCrs] the plan's system
     */
    function gridOf(geometry, planCrs) {
      const p = first(geometry && geometry.coordinates) || [15, 60];
      const grid = measure.gridFor(planCrs, p[0], p[1]);
      return {
        grid,
        to: (ll) => measure.project(ll, grid),
        back: (en) => { const ll = geo.tmToWgs84(en[0], en[1], grid.zone); return [round9(ll[0]), round9(ll[1])]; },
      };
    }
    const round9 = (v) => Math.round(v * 1e9) / 1e9;
    /** A geometry worked on in the local zone: `fn` gets the coordinates in [E, N] and gives them back changed. */
    function inGrid(geometry, planCrs, fn) {
      const g = gridOf(geometry, planCrs);
      const en = mapCoords(geometry.coordinates, g.to);
      return { type: geometry.type, coordinates: mapCoords(fn(en, g), g.back) };
    }
    /** All [E, N] points of nested arrays. */
    function points(c, out = []) { if (Array.isArray(c[0])) c.forEach((x) => points(x, out)); else out.push(c); return out; }
    /** The middle of a shape's extent, in the grid. */
    function middle(en) {
      const ps = points(en);
      const xs = ps.map((p) => p[0]); const ys = ps.map((p) => p[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }

    /**
     * A shape turned `degrees` clockwise round a point (lon/lat; the middle of its extent when none is given).
     * @param {any} geometry @param {number} degrees @param {any} [planCrs] @param {number[]} [around] @returns {any}
     */
    function rotate(geometry, degrees, planCrs, around) {
      return inGrid(geometry, planCrs, (en, g) => {
        const c = around ? g.to(around) : middle(en);
        const a = -degrees * DEG; const cos = Math.cos(a); const sin = Math.sin(a);
        return mapCoords(en, (p) => { const x = p[0] - c[0]; const y = p[1] - c[1]; return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]; });
      });
    }
    /** A shape moved `east` and `north` metres. @param {any} geometry @param {number} east @param {number} north @param {any} [planCrs] */
    function translate(geometry, east, north, planCrs) {
      return inGrid(geometry, planCrs, (en) => mapCoords(en, (p) => [p[0] + east, p[1] + north]));
    }

    /** The distance from p to the segment a–b. */
    function toSegment(p, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
      if (!l2) return Math.hypot(p[0] - a[0], p[1] - a[1]);
      const s = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
      return Math.hypot(p[0] - a[0] - s * dx, p[1] - a[1] - s * dy);
    }
    /** Douglas–Peucker on a run of points whose ends are kept. */
    function peucker(pts, tol) {
      if (pts.length < 3) return pts.slice();
      let worst = -1; let far = 0;
      for (let i = 1; i < pts.length - 1; i++) { const d = toSegment(pts[i], pts[0], pts[pts.length - 1]); if (d > far) { far = d; worst = i; } }
      if (far <= tol) return [pts[0], pts[pts.length - 1]];
      const left = peucker(pts.slice(0, worst + 1), tol);
      return left.slice(0, -1).concat(peucker(pts.slice(worst), tol));
    }
    /** A line simplified between the points that are kept. @param {number[][]} pts @param {number} tol @param {(i: number) => boolean} fixed */
    function simplifyRun(pts, tol, fixed) {
      const out = [pts[0]]; let from = 0;
      for (let i = 1; i < pts.length; i++) {
        if (i === pts.length - 1 || fixed(i)) { out.push(...peucker(pts.slice(from, i + 1), tol).slice(1)); from = i; }
      }
      return out;
    }
    const keyOf = (ll) => round9(ll[0]) + ',' + round9(ll[1]);
    /**
     * A shape with fewer vertices (Douglas–Peucker), none moving more than `tolerance` metres from the shape. A vertex in `keep`
     * (lon/lat: the vertices the shape shares with its neighbours) stays, so that no gap or overlap opens between them; a ring
     * that would get fewer than four points, or a hole that would vanish, stays as it was.
     * @param {any} geometry @param {number} tolerance metres @param {any} [planCrs] @param {number[][]} [keep]
     * @returns {{geometry: any, before: number, after: number}}
     */
    function simplify(geometry, tolerance, planCrs, keep = []) {
      const kept = new Set(keep.map(keyOf));
      let before = 0; let after = 0;
      const g = gridOf(geometry, planCrs);
      const line = (ll, ring) => {
        const en = ll.map(g.to);
        before += ring ? ll.length - 1 : ll.length;
        const fixed = (i) => kept.has(keyOf(ll[i]));
        let out;
        if (ring) {
          // A ring is cut at a kept vertex when it has one, so that the cut is no new corner of its own.
          const k = ll.slice(0, -1).findIndex((p) => kept.has(keyOf(p)));
          const s = k > 0 ? k : 0;
          const open = en.slice(s, -1).concat(en.slice(0, s)); const llo = ll.slice(s, -1).concat(ll.slice(0, s));
          const loop = open.concat([open[0]]);
          const run = simplifyRun(loop, tolerance, (i) => i < llo.length && kept.has(keyOf(llo[i])));
          out = run.length >= 4 ? run : en;
        } else out = simplifyRun(en, tolerance, fixed);
        after += ring ? out.length - 1 : out.length;
        // Douglas–Peucker only drops points: each one left is given back exactly as it was, so that a shared vertex stays shared.
        const orig = new Map(en.map((q, i) => [q, ll[i]]));
        return out.map((q) => orig.get(q) || g.back(q));
      };
      const tp = geometry.type; const c = geometry.coordinates;
      let coords = c;
      if (tp === 'LineString') coords = line(c, false);
      else if (tp === 'MultiLineString') coords = c.map((l) => line(l, false));
      else if (tp === 'Polygon') coords = c.map((r) => line(r, true));
      else if (tp === 'MultiPolygon') coords = c.map((p) => p.map((r) => line(r, true)));
      else { before = after = points(c).length; }
      return { geometry: { type: tp, coordinates: coords }, before, after };
    }

    /** A circle of `radius` metres round a point, as a polygon of `n` corners. @param {number[]} center lon/lat @param {number} radius @param {any} [planCrs] @param {number} [n] */
    function circle(center, radius, planCrs, n = 64) {
      const g = gridOf({ type: 'Point', coordinates: center }, planCrs);
      const c = g.to(center); const ring = [];
      for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; ring.push(g.back([c[0] + radius * Math.sin(a), c[1] + radius * Math.cos(a)])); }
      ring.push(ring[0]);
      return { type: 'Polygon', coordinates: [ring] };
    }

    /**
     * A line moved `distance` metres to its side, to the left of its direction when positive: each segment moved square to itself,
     * and the corners where the moved segments meet (a corner sharper than about 15° is cut square instead of running far out).
     * @param {number[][]} line lon/lat @param {number} distance @param {any} [planCrs] @returns {number[][]}
     */
    function offsetLine(line, distance, planCrs) {
      return inGrid({ type: 'LineString', coordinates: line }, planCrs, (en) => {
        const pts = en.filter((p, i) => !i || p[0] !== en[i - 1][0] || p[1] !== en[i - 1][1]);
        if (pts.length < 2) return en;
        const segs = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i]; const b = pts[i + 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const nrm = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
          segs.push([[a[0] + nrm[0] * distance, a[1] + nrm[1] * distance], [b[0] + nrm[0] * distance, b[1] + nrm[1] * distance]]);
        }
        const out = [segs[0][0]];
        for (let i = 1; i < segs.length; i++) {
          const [p, p2] = segs[i - 1]; const [q, q2] = segs[i];
          const r = [p2[0] - p[0], p2[1] - p[1]]; const s = [q2[0] - q[0], q2[1] - q[1]];
          const den = r[0] * s[1] - r[1] * s[0];
          const u = den ? ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / den : NaN;
          const x = [p[0] + u * r[0], p[1] + u * r[1]];
          if (Number.isFinite(u) && Math.hypot(x[0] - pts[i][0], x[1] - pts[i][1]) <= 4 * Math.abs(distance)) out.push(x);
          else out.push(p2, q);
        }
        out.push(segs[segs.length - 1][1]);
        return out;
      }).coordinates;
    }
    /**
     * A line made longer at one end by `distance` metres along its last segment, or shorter when negative (along the line, never
     * past its other end). @param {number[][]} line lon/lat @param {'start'|'end'} end @param {number} distance @param {any} [planCrs]
     * @returns {number[][]}
     */
    function extendLine(line, end, distance, planCrs) {
      const flip = end === 'start';
      const run = flip ? line.slice().reverse() : line;
      const out = inGrid({ type: 'LineString', coordinates: run }, planCrs, (en) => {
        const pts = en.slice();
        if (distance >= 0) {
          const a = pts[pts.length - 2]; const b = pts[pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          pts[pts.length - 1] = [b[0] + ((b[0] - a[0]) / l) * distance, b[1] + ((b[1] - a[1]) / l) * distance];
          return pts;
        }
        let left = -distance;
        while (pts.length > 1) {
          const b = pts[pts.length - 1]; const a = pts[pts.length - 2]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l > left) { pts[pts.length - 1] = [b[0] + ((a[0] - b[0]) / l) * left, b[1] + ((a[1] - b[1]) / l) * left]; return pts; }
          left -= l; pts.pop();
        }
        throw new Error('shorter than the line');
      }).coordinates;
      return flip ? out.reverse() : out;
    }
    /** A line, or each part of one, run the other way. @param {any} geometry */
    function reverse(geometry) {
      const c = geometry.coordinates;
      if (geometry.type === 'LineString') return { type: 'LineString', coordinates: c.slice().reverse() };
      if (geometry.type === 'MultiLineString') return { type: 'MultiLineString', coordinates: c.map((l) => l.slice().reverse()) };
      return geometry;
    }
    /**
     * A line cut in two at the point on it nearest `at`: the two parts, or null when that point is an end.
     * @param {number[][]} line lon/lat @param {number[]} at lon/lat @param {any} [planCrs] @returns {number[][][]|null}
     */
    function splitLine(line, at, planCrs) {
      const g = gridOf({ type: 'LineString', coordinates: line }, planCrs);
      const en = line.map(g.to); const p = g.to(at);
      let best = { d: Infinity, i: 0, s: 0 };
      for (let i = 0; i < en.length - 1; i++) {
        const a = en[i]; const b = en[i + 1]; const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
        const s = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
        const d = Math.hypot(p[0] - a[0] - s * dx, p[1] - a[1] - s * dy);
        if (d < best.d) best = { d, i, s };
      }
      const a = en[best.i]; const b = en[best.i + 1];
      const cut = [a[0] + best.s * (b[0] - a[0]), a[1] + best.s * (b[1] - a[1])];
      const atStart = best.i === 0 && Math.hypot(cut[0] - en[0][0], cut[1] - en[0][1]) < 1e-3;
      const atEnd = best.i === en.length - 2 && Math.hypot(cut[0] - b[0], cut[1] - b[1]) < 1e-3;
      if (atStart || atEnd) return null;
      const c = g.back(cut);
      const head = line.slice(0, best.i + 1); const tail = line.slice(best.i + 1);
      const same = (q) => Math.hypot(g.to(q)[0] - cut[0], g.to(q)[1] - cut[1]) < 1e-3;
      return [same(head[head.length - 1]) ? head : head.concat([c]), same(tail[0]) ? tail : [c].concat(tail)];
    }
    /**
     * Two lines that meet at an end joined into one, the second turned where it must; null when no end of one lies within
     * `tolerance` metres of an end of the other. @param {number[][]} a @param {number[][]} b @param {any} [planCrs] @param {number} [tolerance]
     * @returns {number[][]|null}
     */
    function joinLines(a, b, planCrs, tolerance = 0.01) {
      const g = gridOf({ type: 'LineString', coordinates: a }, planCrs);
      const near = (p, q) => { const x = g.to(p); const y = g.to(q); return Math.hypot(x[0] - y[0], x[1] - y[1]) <= tolerance; };
      const A0 = a[0]; const A1 = a[a.length - 1]; const B0 = b[0]; const B1 = b[b.length - 1];
      if (near(A1, B0)) return a.concat(b.slice(1));
      if (near(A1, B1)) return a.concat(b.slice().reverse().slice(1));
      if (near(A0, B1)) return b.concat(a.slice(1));
      if (near(A0, B0)) return b.slice().reverse().concat(a.slice(1));
      return null;
    }
    /** The parts of a shape, each a geometry of its own (a single shape is its one part). @param {any} geometry @returns {any[]} */
    function parts(geometry) {
      const single = { MultiPolygon: 'Polygon', MultiLineString: 'LineString', MultiPoint: 'Point' }[geometry.type];
      return single ? geometry.coordinates.map((c) => ({ type: single, coordinates: c })) : [geometry];
    }
    /** Shapes of one family put together as one multi-part shape. @param {any[]} geometries @returns {any} */
    function merge(geometries) {
      const all = geometries.flatMap(parts);
      const type = { Polygon: 'MultiPolygon', LineString: 'MultiLineString', Point: 'MultiPoint' }[all[0].type];
      if (!type || all.some((g) => g.type !== all[0].type)) throw new Error('shapes of different kinds');
      return { type, coordinates: all.map((g) => g.coordinates) };
    }

    /**
     * An area moved in by a distance all the way round (P-1056): a plan boundary that the map draws some metres outside what was
     * confirmed. Every edge goes straight in and the corners stay corners; a hole grows. An edge shorter than what is taken off it, a small notch or a
     * corner cut off, falls away and those beside it meet (G624). Null when the area is too narrow for it.
     * @param {any} geometry a Polygon @param {number} metres @param {any} [planCrs] @returns {any|null}
     */
    function inset(geometry, metres, planCrs) {
      if (!geometry || geometry.type !== 'Polygon' || !(metres > 0)) return null;
      const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
      const side3 = (p, q, x) => Math.sign((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]));
      const crosses = (r) => r.some((a, i) => { const b = r[(i + 1) % r.length]; for (let j = i + 2; j < r.length; j++) { if (!i && j === r.length - 1) continue; const c = r[j]; const d = r[(j + 1) % r.length]; if (side3(a, b, c) * side3(a, b, d) < 0 && side3(c, d, a) * side3(c, d, b) < 0) return true; } return false; });
      const ring = (closed, hole) => {
        const r = closed.filter((p, i) => i === 0 || Math.hypot(p[0] - closed[i - 1][0], p[1] - closed[i - 1][1]) > 1e-3);
        if (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-3) r.pop();
        if (r.length < 3) return null;
        const side = (area(r) > 0 ? 1 : -1) * (hole ? -1 : 1);
        const edges = r.map((p, i) => { const q = r[(i + 1) % r.length]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; return { l, d, at: [p[0] - d[1] * metres * side, p[1] + d[0] * metres * side] }; });
        const met = () => edges.map((b, i) => {
          const a = edges[(i + edges.length - 1) % edges.length]; const cross = a.d[0] * b.d[1] - a.d[1] * b.d[0];
          if (Math.abs(cross) < 1e-6) return b.at;
          const k = ((b.at[0] - a.at[0]) * b.d[1] - (b.at[1] - a.at[1]) * b.d[0]) / cross;
          return [a.at[0] + a.d[0] * k, a.at[1] + a.d[1] * k];
        });
        // An edge that has turned round was shorter than what was taken off it. Only a short one may fall away: a long one says that the area is too narrow.
        let out = met(); const turned = () => { let at = -1; edges.forEach((e, i) => { const p = out[i]; const q = out[(i + 1) % out.length]; if ((q[0] - p[0]) * e.d[0] + (q[1] - p[1]) * e.d[1] <= 0 && (at < 0 || e.l < edges[at].l)) at = i; }); return at; };
        for (let i = turned(); i >= 0; i = turned()) { const [a, b] = [edges[(i + edges.length - 1) % edges.length], edges[(i + 1) % edges.length]]; if (edges[i].l >= 2 * metres || edges.length < 4 || a.d[0] * b.d[0] + a.d[1] * b.d[1] < -0.9) return null; edges.splice(i, 1); out = met(); }
        if (area(out) * area(r) <= 0 || crosses(out)) return null;
        return out.concat([out[0].slice()]);
      };
      const g = gridOf(geometry, planCrs); const rings = mapCoords(geometry.coordinates, g.to).map((r, i) => ring(r, i > 0));
      return rings.every(Boolean) ? { type: 'Polygon', coordinates: mapCoords(rings, g.back) } : null;
    }

    return { inset, gridOf, rotate, translate, simplify, circle, offsetLine, extendLine, reverse, splitLine, joinLines, parts, merge };
  });
})();
