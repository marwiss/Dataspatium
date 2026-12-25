// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The gaps of a detailed plan (G623): what of the plan area lies in no use, exactly, where the sampled check (data/kind-checks) passes
 * over what is smaller than its grid. The measure is the one the national platform's requirement DP-0002 is tried by (Dataregium
 * `geo/detaljplan`): the plan area moved in by 10 cm, less the uses, leaves no more than 0.01 square metres. So a strip of up to 10 cm
 * along the plan's own boundary is none, and between two uses a long thin sliver counts as a wide hole does. Computation in metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-gaps', ['data/clip-shapes'], (clipShapes) => {
    /** Metres along the plan's boundary that may lie in no use, and the square metres a gap may have. */
    const EDGE = 0.1; const LEAST = 0.01;
    /** At most this many gaps are told one by one. */
    const MOST = 100;
    const partsOf = (g) => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
    const ringArea = (r) => { let s = 0; for (let i = 0; i + 1 < r.length; i++) s += (r[i][0] - r[0][0]) * (r[i + 1][1] - r[0][1]) - (r[i + 1][0] - r[0][0]) * (r[i][1] - r[0][1]); return Math.abs(s) / 2; };
    const areaOf = (rings) => rings.reduce((s, r, i) => s + (i ? -1 : 1) * ringArea(r), 0);
    const boxOf = (ring) => ring.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    const meet = (a, b, by) => a[0] <= b[2] + by && b[0] <= a[2] + by && a[1] <= b[3] + by && b[1] <= a[3] + by;
    const lineDistance = (p, a, b) => { const [dx, dy] = [b[0] - a[0], b[1] - a[1]]; const l = dx * dx + dy * dy; const k = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy); };
    /** The strip along a side of the boundary, to both hands and past its ends. */
    function strip(a, b) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) return null; const [u, v] = [(b[0] - a[0]) / l * EDGE, (b[1] - a[1]) / l * EDGE];
      const [p, q] = [[a[0] - u, a[1] - v], [b[0] + u, b[1] + v]]; const ring = [[p[0] - v, p[1] + u], [p[0] + v, p[1] - u], [q[0] + v, q[1] - u], [q[0] - v, q[1] + u]]; ring.push(ring[0].slice()); return ring;
    }
    /**
     * @param {any} turf vendor/turf @param {Array<{polys: number[][][][], box: number[]}>} boundary the plan's own area, in metres (data/kind-checks polygonsOf)
     * @param {Array<{row: any, polys: number[][][][], box: number[]}>} uses
     * @returns {{gaps: Array<{rings: number[][][], area: number, near: any}>, n: number, area: number}} the gaps, the largest first, each with the use beside it, and their whole area
     */
    function find(turf, boundary, uses) {
      const safe = clipShapes.safe(turf); const shape = (polys) => turf.feature({ type: 'MultiPolygon', coordinates: polys }); const out = []; const all = [];
      for (const b of boundary) {
        const own = uses.filter((u) => meet(u.box, b.box, 0)); const left = own.length ? safe.difference(turf.featureCollection([shape(b.polys)].concat(own.map((u) => shape(u.polys))))) : shape(b.polys);
        for (const rings of left ? partsOf(left.geometry) : []) {
          if (areaOf(rings) <= LEAST) continue; const box = boxOf(rings[0]); const strips = [];
          for (const poly of b.polys) for (const r of poly) for (let i = 0; i + 1 < r.length; i++) if (meet(box, boxOf([r[i], r[i + 1]]), EDGE)) { const s = strip(r[i], r[i + 1]); if (s) strips.push(turf.feature({ type: 'Polygon', coordinates: [s] })); }
          const rest = strips.length ? safe.difference(turf.featureCollection([turf.feature({ type: 'Polygon', coordinates: rings })].concat(strips))) : turf.feature({ type: 'Polygon', coordinates: rings });
          const area = rest ? partsOf(rest.geometry).reduce((s, p) => s + areaOf(p), 0) : 0; if (area <= LEAST) continue;
          all.push({ rings, area: areaOf(rings), box });
        }
      }
      all.sort((a, b) => b.area - a.area);
      for (const g of all.slice(0, MOST)) {
        let near = null; let least = Infinity; const p = g.rings[0][0];
        for (const u of uses) { if (!meet(u.box, g.box, Math.min(least, 1000))) continue; for (const poly of u.polys) for (const r of poly) for (let i = 0; i + 1 < r.length; i++) { const d = lineDistance(p, r[i], r[i + 1]); if (d < least) { least = d; near = u; } } }
        out.push({ rings: g.rings, area: g.area, near: near ? /** @type {any} */ (near).row : null });
      }
      return { gaps: out, n: all.length, area: all.reduce((s, g) => s + g.area, 0) };
    }
    return { EDGE, LEAST, find, areaOf: (/** @type {any[]} */ areas) => areas.reduce((s, a) => s + a.polys.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + areaOf(p), 0), 0) };
  });
})();
