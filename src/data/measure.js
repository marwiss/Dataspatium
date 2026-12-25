// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measuring kernel for plans (PLAN 29 a, UL-105, F536 a): lengths, areas, angles, directions and perpendicular distances,
 * horizontal and in two dimensions, computed flat in a local SWEREF 99 zone. The plan's own grid is used when it is a local zone;
 * a plan in SWEREF 99 TM (or in any other system, or without one) is measured in the local zone whose central meridian is nearest
 * the place, so the method's error stays under 0.01 per mille instead of up to 1.7 per mille in TM and 4 per mille on a sphere.
 * Coordinates are shown in the plan's own grid (`toPlanGrid`). Places beyond the Swedish zones get a transverse Mercator with
 * scale 1 on the nearest 1.5° meridian, which measures the same way, and so do plans in another country's system (G648). The texts follow the rule of UL-105: lengths with two decimals
 * while editing and one while viewing, areas in whole m² (one decimal under 100 m²) and from a hectare in hectares with two
 * decimals, angles and directions with one decimal.
 *
 * In three dimensions (PLAN 30 a, M3) the kernel takes the heights as given, in metres in one height system, and measures with
 * them: the rise between two points (`rise`), points along a line or round a ring with the length each stands for (`stations`),
 * points inside an area (`pointsInside`), the profile along a line (`profileOf`) and the ground's mean level round an outline
 * (`levelOf`): the mean weighted by length along it, with the mean of its corners beside it (PBF 1 kap. 3 §; Boverket's guidance
 * on measuring from the mean level of the ground beside a building). The heights themselves come from the caller.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/measure', ['data/geo', 'data/sweden-edge'], (geo, edge) => {
    const DEG = Math.PI / 180;
    const LOCAL = [3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018];

    /** Whether a system is another country's (G648): ETRS89 / UTM, NTM, the Finnish, Icelandic and Faroese ones, with or without heights. @param {number|null} code */
    const abroad = (code) => !!code && ((code >= 25828 && code <= 25838) || (code >= 32600 && code <= 32660) || (code >= 5105 && code <= 5130) || (code >= 5940 && code <= 5975) || (code >= 3873 && code <= 3885) || [3067, 3057, 5325, 8088, 5316, 5318, 7416, 7417, 9951, 9952, 9953].includes(code));
    /** Systems that say nothing of the country: the place does then. */
    const ANYWHERE = [4326, 4258, 4979, 3857];
    /** Sweden's edges in the sea as [longitude, latitude], between the shores: from the Skagerrak round Scania and Gotland to the Bothnian Bay (P-2200). */
    const SEA = [[20.95, 63.4], [19.4, 61], [19.1, 60.3], [19.9, 59.5], [19.9, 57.45], [14.8, 55.32], [12.73, 55.32], [12.8, 55.65], [12.66, 55.95], [12.63, 56.08], [12.42, 56.25], [12.2, 56.5], [11.6, 57.3], [11.2, 57.7], [10.9, 58.5], [10.9, 58.95]];
    /** Sweden with the sea nearest it as a ring: the land border as its neighbours have it (data/sweden-edge, P-2232), then the sea. @type {number[][]|null} */
    let ring = null;
    function sweden() {
      if (ring) return ring;
      const land = []; for (let i = 0; i < edge.length; i += 2) { const was = land[land.length - 1] || [0, 0]; land.push([was[0] + edge[i], was[1] + edge[i + 1]]); }
      ring = land.map((p) => [p[0] / 1e4, p[1] / 1e4]).concat([[23, 65], [21.2, 63.8]], SEA); return ring;
    }
    /** Whether a place lies in Sweden, or in the sea nearest it. @param {number} lon @param {number} lat */
    function inSweden(lon, lat) {
      if (lat < 55.3 || lat > 69.1 || lon < 10.8 || lon > 24.3) return false;
      const r = sweden(); let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      return inside;
    }
    /**
     * The grid to measure in at a place (F536 a): the plan's own when it is a local SWEREF 99 zone, else the local zone nearest
     * the place, when the plan's system or, without one that says a country, the place itself is Swedish. @param {any} planCrs the plan's coordinate system (code or text), or nothing @param {number} lon @param {number} lat
     * @returns {{code: number|null, zone: {lon0: number, k0: number, falseE: number}, label: string, own: boolean, planCode: number|null}}
     */
    function gridFor(planCrs, lon, lat) {
      const planCode = planCrs === undefined || planCrs === null || planCrs === '' ? null : geo.crsCode(planCrs);
      if (planCode && LOCAL.includes(planCode)) return { code: planCode, zone: geo.SWEREF_ZONES[planCode], label: geo.crsLabel(planCode), own: true, planCode };
      // The Norwegian NTM zones have the scale 1 themselves.
      if (planCode && planCode >= 5105 && planCode <= 5130) return { code: planCode, zone: { lon0: planCode - 5100 + 0.5, k0: 1, falseE: 100000 }, label: geo.crsLabel(planCode), own: true, planCode };
      let best = LOCAL[0];
      for (const c of LOCAL) if (Math.abs(lon - geo.SWEREF_ZONES[c].lon0) < Math.abs(lon - geo.SWEREF_ZONES[best].lon0)) best = c;
      if (Math.abs(lon - geo.SWEREF_ZONES[best].lon0) <= 1.5 && lat > 54 && lat < 70 && (planCode && !ANYWHERE.includes(planCode) ? !abroad(planCode) : inSweden(lon, lat))) {
        return { code: best, zone: geo.SWEREF_ZONES[best], label: geo.crsLabel(best), own: false, planCode };
      }
      const lon0 = Math.round(lon / 1.5) * 1.5;
      return { code: null, zone: { lon0, k0: 1, falseE: 500000 }, label: lon0.toFixed(1) + '°', own: false, planCode };
    }

    /** [longitude, latitude] -> [E, N] in a measuring grid. @param {number[]} ll @param {{zone: any}} grid @returns {number[]} */
    function project(ll, grid) { return geo.tmFromWgs84(ll[0], ll[1], grid.zone); }
    /** [longitude, latitude] -> [E, N] in the plan's own grid, or null when the app cannot convert to it. @param {number[]} ll @param {any} planCrs */
    function toPlanGrid(ll, planCrs) { return geo.fromWgs84(ll[0], ll[1], planCrs || 3006); }

    const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    /** The lengths of a line's segments, in metres. @param {number[][]} pts grid points @returns {number[]} */
    function segments(pts) { const out = []; for (let i = 1; i < pts.length; i++) out.push(dist(pts[i - 1], pts[i])); return out; }
    /** A line's length. @param {number[][]} pts @returns {number} */
    function length(pts) { return segments(pts).reduce((s, v) => s + v, 0); }
    /** A ring's signed area (shoelace; positive counter-clockwise). @param {number[][]} ring */
    function ringArea(ring) {
      let s = 0;
      for (let i = 0, n = ring.length; i < n; i++) { const a = ring[i]; const b = ring[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }
      return s / 2;
    }
    /** An area of rings (the outer first, then holes), in m². @param {number[][][]} rings @returns {number} */
    function area(rings) { return rings.reduce((s, r, i) => s + (i === 0 ? 1 : -1) * Math.abs(ringArea(r)), 0); }
    /** The length round all rings, closed. @param {number[][][]} rings @returns {number} */
    function perimeter(rings) { return rings.reduce((s, r) => s + length(closed(r)), 0); }
    /** A ring with its first point repeated at the end. @param {number[][]} r */
    function closed(r) { return r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) ? r.concat([r[0]]) : r; }
    /** The angle at `v` between the rays to `a` and `b`, 0–180 degrees. @param {number[]} a @param {number[]} v @param {number[]} b */
    function angle(a, v, b) {
      const u = [a[0] - v[0], a[1] - v[1]]; const w = [b[0] - v[0], b[1] - v[1]];
      const n = Math.hypot(u[0], u[1]) * Math.hypot(w[0], w[1]);
      if (!n) return NaN;
      return Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / n))) / DEG;
    }
    /** The direction from `a` to `b`, clockwise from grid north, 0–360 degrees. @param {number[]} a @param {number[]} b */
    function bearing(a, b) { const d = Math.atan2(b[0] - a[0], b[1] - a[1]) / DEG; return d < 0 ? d + 360 : d; }
    /**
     * The perpendicular from `p` to the line through `a` and `b`: its length, its foot and whether the foot lies on the segment.
     * @param {number[]} p @param {number[]} a @param {number[]} b @returns {{distance: number, foot: number[], onSegment: boolean}}
     */
    function perpendicular(p, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      if (!l2) return { distance: dist(p, a), foot: a.slice(), onSegment: true };
      const s = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
      const foot = [a[0] + s * dx, a[1] + s * dy];
      return { distance: dist(p, foot), foot, onSegment: s >= 0 && s <= 1 };
    }
    /**
     * The meridian convergence at a place in a coordinate system: grid north minus true north, degrees (east of the meridian
     * positive), from two points on the place's meridian. @param {number} lon @param {number} lat @param {any} crs as in toPlanGrid
     */
    function convergence(lon, lat, crs) {
      const a = toPlanGrid([lon, lat], crs); const b = toPlanGrid([lon, lat + 0.001], crs);
      return a && b ? -Math.atan2(b[0] - a[0], b[1] - a[1]) / DEG : NaN;
    }

    /**
     * Measures a shape given in longitude and latitude (PLAN 29 b): `line` (length, segments, straight distance, directions),
     * `area` (area, perimeter; rings, the outer first), `angle` (three points, the vertex in the middle), `perpendicular` (a point,
     * then the two ends of an edge) or `point`. The grid follows `gridFor` at the shape's first point.
     * @param {{kind: string, coords: any, planCrs?: any}} shape
     * @returns {any}
     */
    function measure(shape) {
      const first = firstPoint(shape.coords);
      if (!first) return null;
      const grid = gridFor(shape.planCrs, first[0], first[1]);
      const P = (ll) => project(ll, grid);
      const base = { kind: shape.kind, grid: { code: grid.code, label: grid.label, own: grid.own, planCode: grid.planCode } };
      if (shape.kind === 'line') {
        const pts = shape.coords.map(P);
        const segs = segments(pts);
        return Object.assign(base, { length: length(pts), segments: segs, directions: pts.slice(1).map((p, i) => bearing(pts[i], p)),
          straight: pts.length > 1 ? dist(pts[0], pts[pts.length - 1]) : 0, vertices: pts.length });
      }
      if (shape.kind === 'area') {
        const rings = shape.coords.map((r) => r.map(P));
        return Object.assign(base, { area: area(rings), perimeter: perimeter(rings), segments: segments(closed(rings[0])), holes: rings.length - 1, vertices: Math.max(0, closed(rings[0]).length - 1) });
      }
      if (shape.kind === 'angle') {
        const [a, v, b] = shape.coords.map(P);
        return Object.assign(base, { angle: angle(a, v, b), legs: [dist(v, a), dist(v, b)] });
      }
      if (shape.kind === 'perpendicular') {
        const [p, a, b] = shape.coords.map(P);
        const r = perpendicular(p, a, b);
        return Object.assign(base, { distance: r.distance, onSegment: r.onSegment, edge: dist(a, b) });
      }
      if (shape.kind === 'point') {
        const ll = shape.coords;
        return Object.assign(base, { lon: ll[0], lat: ll[1], plan: toPlanGrid(ll, shape.planCrs), planLabel: geo.crsLabel(shape.planCrs || 3006),
          convergence: convergence(ll[0], ll[1], shape.planCrs) });
      }
      return null;
    }
    /** A GeoJSON geometry's parts: polygons as rings, lines as points, points; GeometryCollection flattened. @param {any} g */
    function partsOf(g) {
      const out = { polygons: /** @type {any[]} */ ([]), lines: /** @type {any[]} */ ([]), points: /** @type {any[]} */ ([]) };
      const visit = (x) => {
        if (!x || !x.type) return;
        if (x.type === 'Polygon') out.polygons.push(x.coordinates);
        else if (x.type === 'MultiPolygon') out.polygons.push(...x.coordinates);
        else if (x.type === 'LineString') out.lines.push(x.coordinates);
        else if (x.type === 'MultiLineString') out.lines.push(...x.coordinates);
        else if (x.type === 'Point') out.points.push(x.coordinates);
        else if (x.type === 'MultiPoint') out.points.push(...x.coordinates);
        else if (x.type === 'GeometryCollection') (x.geometries || []).forEach(visit);
      };
      visit(g);
      return out;
    }
    /** The first [lon, lat] of a geometry's parts, or null. @param {any} pr */
    const firstOf = (pr) => (pr.polygons[0] && pr.polygons[0][0] && pr.polygons[0][0][0]) || (pr.lines[0] && pr.lines[0][0]) || pr.points[0] || null;
    /**
     * The measures of an object's shape (PLAN 29 c, M2): area, perimeter, length, and the counts of corners, parts and holes, in the
     * grid `gridFor` gives at its first point. Null for a shape without coordinates.
     * @param {any} geometry GeoJSON in WGS 84 @param {any} [planCrs]
     * @returns {{grid: any, area: number, perimeter: number, length: number, vertices: number, parts: number, holes: number, points: number}|null}
     */
    function shape(geometry, planCrs) {
      const pr = partsOf(geometry);
      const first = firstOf(pr);
      if (!first) return null;
      const grid = gridFor(planCrs, first[0], first[1]);
      const P = (ll) => project(ll, grid);
      let a = 0; let per = 0; let len = 0; let vertices = 0; let holes = 0;
      for (const rings of pr.polygons) {
        const r = rings.map((ring) => ring.map(P));
        a += area(r); per += perimeter(r); holes += r.length - 1;
        vertices += r.reduce((n, ring) => n + Math.max(0, closed(ring).length - 1), 0);
      }
      for (const line of pr.lines) { const pts = line.map(P); len += length(pts); vertices += pts.length; }
      return { grid: { code: grid.code, label: grid.label, own: grid.own, planCode: grid.planCode }, area: a, perimeter: per, length: len, vertices: vertices + pr.points.length,
        parts: pr.polygons.length + pr.lines.length + pr.points.length, holes, points: pr.points.length };
    }
    /** The segments and lone points of a geometry in the grid, with their [lon, lat] ends for drawing. */
    function pieces(geometry, P) {
      const pr = partsOf(geometry); const segs = []; const pts = [];
      const chain = (c) => { for (let i = 1; i < c.length; i++) segs.push([P(c[i - 1]), P(c[i]), c[i - 1], c[i]]); if (c.length === 1) pts.push([P(c[0]), c[0]]); };
      pr.polygons.forEach((rings) => rings.forEach((r) => chain(closed(r))));
      pr.lines.forEach(chain);
      pr.points.forEach((c) => pts.push([P(c), c]));
      return { segs, pts };
    }
    /** Whether a grid point lies inside rings (even-odd). */
    function inside(p, rings) {
      let inn = false;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[i]; const b = r[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn;
      }
      return inn;
    }
    /**
     * The shortest distance between two objects (PLAN 29 c, M2) in the grid `gridFor` gives at the first one, with the two nearest
     * points in [lon, lat] for the line in the map. 0 when they touch, cross or one lies inside the other.
     * @param {any} a GeoJSON @param {any} b GeoJSON @param {any} [planCrs] @returns {{distance: number, from: number[], to: number[], grid: any}|null}
     */
    function nearest(a, b, planCrs) {
      const fa = firstOf(partsOf(a)); const fb = firstOf(partsOf(b));
      if (!fa || !fb) return null;
      const grid = gridFor(planCrs, fa[0], fa[1]);
      const P = (ll) => project(ll, grid);
      const A = pieces(a, P); const B = pieces(b, P);
      const g = { code: grid.code, label: grid.label, own: grid.own, planCode: grid.planCode };
      // Inside: a corner of one in a polygon of the other.
      const polysOf = (x) => partsOf(x).polygons.map((rings) => rings.map((r) => r.map(P)));
      for (const [pa, pb] of [[A, b], [B, a]]) {
        const any = pa.segs.length ? pa.segs[0] : pa.pts[0] ? [pa.pts[0][0], null, pa.pts[0][1]] : null;
        if (any && polysOf(pb).some((rings) => inside(any[0], rings))) return { distance: 0, from: any[2], to: any[2], grid: g };
      }
      let best = { d: Infinity, from: fa, to: fb };
      const seg = (p, s0, s1, l0, l1) => {
        const dx = s1[0] - s0[0]; const dy = s1[1] - s0[1]; const L = dx * dx + dy * dy;
        const u = L ? Math.max(0, Math.min(1, ((p[0] - s0[0]) * dx + (p[1] - s0[1]) * dy) / L)) : 0;
        return { d: Math.hypot(s0[0] + u * dx - p[0], s0[1] + u * dy - p[1]), ll: [l0[0] + u * (l1[0] - l0[0]), l0[1] + u * (l1[1] - l0[1])] };
      };
      const cross = (p1, p2, q1, q2) => {
        const d = (q2[1] - q1[1]) * (p2[0] - p1[0]) - (q2[0] - q1[0]) * (p2[1] - p1[1]);
        if (!d) return false;
        const ua = ((q2[0] - q1[0]) * (p1[1] - q1[1]) - (q2[1] - q1[1]) * (p1[0] - q1[0])) / d;
        const ub = ((p2[0] - p1[0]) * (p1[1] - q1[1]) - (p2[1] - p1[1]) * (p1[0] - q1[0])) / d;
        return ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1;
      };
      const ends = (X) => X.segs.flatMap((x) => [[x[0], x[2]], [x[1], x[3]]]).concat(X.pts);
      const ptsA = ends(A); const ptsB = ends(B);
      // Brute force, capped: more than 4 million pairs is beyond a click.
      if ((ptsA.length + 1) * (B.segs.length + ptsB.length + 1) > 4e6) return null;
      for (const sa of A.segs) for (const sb of B.segs) if (cross(sa[0], sa[1], sb[0], sb[1])) return { distance: 0, from: sa[2], to: sa[2], grid: g };
      for (const [p, l] of ptsA) {
        for (const s of B.segs) { const r = seg(p, s[0], s[1], s[2], s[3]); if (r.d < best.d) best = { d: r.d, from: l, to: r.ll }; }
        for (const [q, lq] of B.pts) { const d = dist(p, q); if (d < best.d) best = { d, from: l, to: lq }; }
      }
      for (const [q, lq] of ptsB) for (const s of A.segs) { const r = seg(q, s[0], s[1], s[2], s[3]); if (r.d < best.d) best = { d: r.d, from: r.ll, to: lq }; }
      return Number.isFinite(best.d) ? { distance: best.d, from: best.from, to: best.to, grid: g } : null;
    }

    /** How far from the other's line a corner still means to follow it (metres), and how near it lies on it. */
    const FOLLOW = 2; const ON_LINE = 0.05;
    /**
     * How an object's border departs from another's that it means to follow, as a plan's area along a property boundary (P-418): the
     * corners of either within FOLLOW metres of the other's lines, how many of them lie on it, and the largest distance with its two
     * points in [lon, lat]. Null when none is near, or with too many corners for a click.
     * @param {any} a GeoJSON @param {any} b GeoJSON @param {any} [planCrs]
     * @returns {{corners: number, on: number, max: number, from: number[], to: number[], grid: any}|null}
     */
    function deviation(a, b, planCrs) {
      const first = firstOf(partsOf(a));
      if (!first) return null;
      const grid = gridFor(planCrs, first[0], first[1]);
      const P = (ll) => project(ll, grid);
      const A = pieces(a, P); const B = pieces(b, P);
      if (!A.segs.length || !B.segs.length || A.segs.length * B.segs.length > 2e6) return null;
      const out = { corners: 0, on: 0, max: 0, from: /** @type {number[]} */ ([]), to: /** @type {number[]} */ ([]), grid: gridInfo(grid) };
      const along = (X, Y) => {
        const seen = new Set();
        for (const [p, l] of X.segs.flatMap((x) => [[x[0], x[2]], [x[1], x[3]]])) {
          const key = p[0].toFixed(3) + ' ' + p[1].toFixed(3);
          if (seen.has(key)) continue;
          seen.add(key);
          let d = Infinity; let to = l;
          for (const s of Y.segs) {
            const dx = s[1][0] - s[0][0]; const dy = s[1][1] - s[0][1]; const L = dx * dx + dy * dy;
            const u = L ? Math.max(0, Math.min(1, ((p[0] - s[0][0]) * dx + (p[1] - s[0][1]) * dy) / L)) : 0;
            const e = Math.hypot(s[0][0] + u * dx - p[0], s[0][1] + u * dy - p[1]);
            if (e < d) { d = e; to = [s[2][0] + u * (s[3][0] - s[2][0]), s[2][1] + u * (s[3][1] - s[2][1])]; }
          }
          if (d > FOLLOW) continue;
          out.corners++;
          if (d <= ON_LINE) out.on++;
          if (d > out.max) Object.assign(out, { max: d, from: l, to });
        }
      };
      along(A, B); along(B, A);
      return out.corners ? out : null;
    }

    // ---- In three dimensions (PLAN 30 a, M3) -------------------------------------------------------------------------------
    /** The corner means and the mean along an outline differ by more than this before the difference is said (metres). */
    const LEVEL_SPREAD = 0.3;
    /** A point nearer than this (m) to the line between its neighbours is on a straight side. */
    const STRAIGHT = 0.02;
    /** The plain grid fields of a measuring grid, for a result. @param {any} grid */
    const gridInfo = (grid) => ({ code: grid.code, label: grid.label, own: grid.own, planCode: grid.planCode });
    /**
     * The rise between two points with heights (M3): the distance on the ground's plan, the height difference (b over a), the
     * distance in space, and the slope in per cent and degrees (null when the points stand on each other).
     * @param {{ll: number[], z: number}} a @param {{ll: number[], z: number}} b @param {any} [planCrs]
     * @returns {{grid: any, horizontal: number, vertical: number, distance: number, slope: number|null, degrees: number}}
     */
    function rise(a, b, planCrs) {
      const grid = gridFor(planCrs, a.ll[0], a.ll[1]);
      const horizontal = dist(project(a.ll, grid), project(b.ll, grid));
      const vertical = b.z - a.z;
      return { grid: gridInfo(grid), horizontal, vertical, distance: Math.hypot(horizontal, vertical), slope: horizontal > 1e-9 ? (vertical / horizontal) * 100 : null,
        degrees: Math.atan2(vertical, horizontal) / DEG };
    }
    /**
     * Points along a line, or round a ring when `ring` is set, at most `step` metres apart, every corner among them: each with its
     * distance along the line and the length it stands for (half the gap to each neighbour), for a mean weighted by length. At most
     * `max` points: the step grows until they fit.
     * @param {number[][]} coords [lon, lat] @param {number} step metres @param {{planCrs?: any, ring?: boolean, max?: number}} [o]
     * @returns {{grid: any, length: number, step: number, stations: Array<{ll: number[], at: number, weight: number, corner: boolean}>}|null}
     */
    function stations(coords, step, o = {}) {
      let pts = (coords || []).filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]));
      if (o.ring && pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
      if (!pts.length) return null;
      const grid = gridFor(o.planCrs, pts[0][0], pts[0][1]);
      const xy = pts.map((c) => project(c, grid));
      const legs = o.ring ? pts.map((_c, i) => [i, (i + 1) % pts.length]) : pts.slice(1).map((_c, i) => [i, i + 1]);
      const total = legs.reduce((n, [i, j]) => n + dist(xy[i], xy[j]), 0);
      const max = Math.max(2, o.max || 2000);
      let s = Math.max(Number(step) || 1, 0.01);
      if (total / s + pts.length > max) s = total / Math.max(1, max - pts.length);
      // A point on a straight side is no corner: the outline of a building may have many along a wall (G811).
      const bends = new Set(pts.map((_c, i) => i));
      if (o.ring) {
        for (let went = true; went && bends.size > 3;) {
          went = false;
          for (const i of Array.from(bends)) {
            if (bends.size <= 3) break;
            const left = Array.from(bends); const n = left.indexOf(i); const a = xy[left[(n + left.length - 1) % left.length]]; const b = xy[left[(n + 1) % left.length]]; const long = dist(a, b);
            const off = long > 0 ? Math.abs((b[0] - a[0]) * (xy[i][1] - a[1]) - (b[1] - a[1]) * (xy[i][0] - a[0])) / long : dist(a, xy[i]);
            if (off < STRAIGHT) { bends.delete(i); went = true; }
          }
        }
      }
      const out = [];
      let at = 0;
      for (const [i, j] of legs) {
        const L = dist(xy[i], xy[j]);
        const n = Math.max(1, Math.ceil(L / s - 1e-9));
        for (let k = 0; k < n; k++) {
          const u = k / n;
          out.push({ ll: [pts[i][0] + (pts[j][0] - pts[i][0]) * u, pts[i][1] + (pts[j][1] - pts[i][1]) * u], at: at + L * u, weight: 0, corner: k === 0 && bends.has(i) });
        }
        at += L;
      }
      if (!o.ring) out.push({ ll: pts[pts.length - 1].slice(), at, weight: 0, corner: true });
      const m = out.length;
      for (let k = 0; k < m; k++) {
        const prev = k > 0 ? out[k].at - out[k - 1].at : o.ring ? out[0].at + total - out[m - 1].at : 0;
        const next = k < m - 1 ? out[k + 1].at - out[k].at : o.ring ? total - out[k].at : 0;
        out[k].weight = m === 1 ? 1 : (prev + next) / 2;
      }
      return { grid: gridInfo(grid), length: total, step: s, stations: out };
    }
    /**
     * Points inside an area on a square grid of the measuring grid, at most `max` (the spacing grows until they fit), as [lon, lat];
     * the area's middle when none falls inside. @param {number[][][]} rings [lon, lat], the outer first @param {number} max
     * @param {any} [planCrs] @returns {{grid: any, spacing: number, points: number[][]}|null}
     */
    function pointsInside(rings, max, planCrs) {
      const first = firstPoint(rings);
      if (!first) return null;
      const grid = gridFor(planCrs, first[0], first[1]);
      const xy = rings.map((r) => r.map((c) => project(c, grid)));
      const xs = xy[0].map((p) => p[0]); const ys = xy[0].map((p) => p[1]);
      const x0 = Math.min(...xs); const x1 = Math.max(...xs); const y0 = Math.min(...ys); const y1 = Math.max(...ys);
      const a = Math.abs(area(xy));
      let spacing = Math.max(Math.sqrt(a / Math.max(1, max)), 0.01);
      let found = [];
      for (let tries = 0; tries < 8; tries++) {
        found = [];
        for (let y = y0 + spacing / 2; y < y1; y += spacing) for (let x = x0 + spacing / 2; x < x1; x += spacing) if (inside([x, y], xy)) found.push([x, y]);
        if (found.length <= max) break;
        spacing *= Math.sqrt(found.length / max) * 1.01;
      }
      const back = (p) => geo.tmToWgs84(p[0], p[1], grid.zone);
      if (!found.length) found = [[(x0 + x1) / 2, (y0 + y1) / 2]];
      return { grid: gridInfo(grid), spacing, points: found.map(back) };
    }
    /**
     * The lowest, highest and mean of heights, the mean weighted by `weights` when given; missing heights are left out and counted.
     * @param {Array<number|null>} heights @param {number[]} [weights]
     * @returns {{min: number, max: number, mean: number, n: number, missing: number}|null}
     */
    function heightStats(heights, weights) {
      let lo = Infinity; let hi = -Infinity; let sum = 0; let w = 0; let n = 0; let missing = 0;
      (heights || []).forEach((v, i) => {
        if (!Number.isFinite(v)) { missing++; return; }
        const k = weights ? weights[i] || 0 : 1;
        lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v * k; w += k; n++;
      });
      if (!n) return null;
      return { min: lo, max: hi, mean: w > 0 ? sum / w : (lo + hi) / 2, n, missing };
    }
    /**
     * The profile along a line from its stations and their heights (M3): the length, the heights at the start and the end, the
     * lowest and highest, the total climb and fall, and the steepest slope between two neighbours with heights (per cent, its sign
     * the direction along the line) and where it starts. @param {{length: number, stations: Array<{at: number}>}} line
     * @param {Array<number|null>} heights @returns {any}
     */
    function profileOf(line, heights) {
      const st = heightStats(heights);
      if (!st) return null;
      const known = line.stations.map((s, i) => ({ at: s.at, z: heights[i] })).filter((p) => Number.isFinite(p.z));
      let climb = 0; let fall = 0; let steepest = 0; let steepestAt = 0;
      for (let i = 1; i < known.length; i++) {
        const dz = known[i].z - known[i - 1].z; const dx = known[i].at - known[i - 1].at;
        if (dz > 0) climb += dz; else fall -= dz;
        if (dx > 1e-6 && Math.abs(dz / dx) > Math.abs(steepest)) { steepest = (dz / dx) * 100; steepestAt = known[i - 1].at; }
      }
      return { length: line.length, start: Number.isFinite(heights[0]) ? heights[0] : null, end: Number.isFinite(heights[heights.length - 1]) ? heights[heights.length - 1] : null,
        min: st.min, max: st.max, climb, fall, steepest, steepestAt, points: known, n: st.n, missing: st.missing };
    }
    /**
     * The ground's mean level round an outline (M3): the mean of the heights along it weighted by the length each point stands for,
     * which is how the mean level beside a building is reckoned (PBF 1 kap. 3 §), and the mean of its corners beside it; `spread`
     * when the two differ more than LEVEL_SPREAD, as on a slope. @param {{stations: Array<{weight: number, corner: boolean}>}} ring
     * @param {Array<number|null>} heights @returns {{mean: number, corners: number|null, min: number, max: number, spread: boolean, n: number, missing: number}|null}
     */
    function levelOf(ring, heights) {
      const st = heightStats(heights, ring.stations.map((s) => s.weight));
      if (!st) return null;
      const c = heightStats(ring.stations.map((s, i) => (s.corner ? heights[i] : null)));
      const corners = c ? c.mean : null;
      return { mean: st.mean, corners, min: st.min, max: st.max, spread: corners !== null && Math.abs(corners - st.mean) > LEVEL_SPREAD, n: st.n, missing: st.missing };
    }

    /** The first [lon, lat] of nested coordinates. @param {any} c @returns {number[]|null} */
    function firstPoint(c) { let v = c; while (Array.isArray(v) && Array.isArray(v[0])) v = v[0]; return Array.isArray(v) && typeof v[0] === 'number' ? v : null; }

    /**
     * Texts after the rule (UL-105). @param {(n: number, o: any) => string} fmt a number formatter (i18n.formatNumber)
     * @returns {{length: (m: number, editing?: boolean) => string, area: (a: number) => string, angle: (d: number) => string, coord: (v: number) => string}}
     */
    function texts(fmt) {
      return {
        length: (m, editing) => (m < 1000 ? fmt(m, { minimumFractionDigits: editing ? 2 : 1, maximumFractionDigits: editing ? 2 : 1 }) + ' m'
          : fmt(m / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' km'),
        area: (a) => (a >= 10000 ? fmt(a / 10000, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ha'
          : a < 100 ? fmt(a, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m²' : fmt(Math.round(a), { maximumFractionDigits: 0 }) + ' m²'),
        angle: (d) => fmt(d, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '°',
        coord: (v) => fmt(v, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }),
      };
    }

    return { gridFor, inSweden, project, toPlanGrid, segments, length, area, perimeter, angle, bearing, perpendicular, convergence, measure, shape, nearest, deviation, FOLLOW, texts, LOCAL,
      rise, stations, pointsInside, heightStats, profileOf, levelOf, LEVEL_SPREAD };
  });
})();
