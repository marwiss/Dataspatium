// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measuring kernel for plans (PLAN 29 a, UL-105, F536 a): lengths, areas, angles, directions and perpendicular distances,
 * horizontal and in two dimensions, computed flat in a local SWEREF 99 zone. The plan's own grid is used when it is a local zone;
 * a plan in SWEREF 99 TM (or in any other system, or without one) is measured in the local zone whose central meridian is nearest
 * the place, so the method's error stays under 0.01 per mille instead of up to 1.7 per mille in TM and 4 per mille on a sphere.
 * Coordinates are shown in the plan's own grid (`toPlanGrid`). Places beyond the Swedish zones get a transverse Mercator with
 * scale 1 on the nearest 1.5° meridian, which measures the same way. The texts follow the rule of UL-105: lengths with two decimals
 * while editing and one while viewing, areas in whole m² (one decimal under 100 m²) and from a hectare in hectares with two
 * decimals, angles and directions with one decimal.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/measure', ['data/geo'], (geo) => {
    const DEG = Math.PI / 180;
    const LOCAL = [3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018];

    /**
     * The grid to measure in at a place (F536 a): the plan's own when it is a local SWEREF 99 zone, else the local zone nearest
     * the place. @param {any} planCrs the plan's coordinate system (code or text), or nothing @param {number} lon @param {number} lat
     * @returns {{code: number|null, zone: {lon0: number, k0: number, falseE: number}, label: string, own: boolean, planCode: number|null}}
     */
    function gridFor(planCrs, lon, lat) {
      const planCode = planCrs === undefined || planCrs === null || planCrs === '' ? null : geo.crsCode(planCrs);
      if (planCode && LOCAL.includes(planCode)) return { code: planCode, zone: geo.SWEREF_ZONES[planCode], label: geo.crsLabel(planCode), own: true, planCode };
      let best = LOCAL[0];
      for (const c of LOCAL) if (Math.abs(lon - geo.SWEREF_ZONES[c].lon0) < Math.abs(lon - geo.SWEREF_ZONES[best].lon0)) best = c;
      if (Math.abs(lon - geo.SWEREF_ZONES[best].lon0) <= 1.5 && lat > 54 && lat < 70) {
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
    /** The meridian convergence at a place in a grid: grid north minus true north, degrees (east of the meridian positive). */
    function convergence(lon, lat, grid) { return Math.atan(Math.tan((lon - grid.zone.lon0) * DEG) * Math.sin(lat * DEG)) / DEG; }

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
          convergence: convergence(ll[0], ll[1], grid) });
      }
      return null;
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

    return { gridFor, project, toPlanGrid, segments, length, area, perimeter, angle, bearing, perpendicular, convergence, measure, texts, LOCAL };
  });
})();
