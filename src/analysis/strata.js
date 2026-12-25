// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The top of each soil layer between boreholes (Väg 23): straight triangles between the holes that have the layer. It is an
 * interpretation, since the layers are known at the holes alone, and it is drawn only where the holes speak for it: no triangle over
 * a hole that lacks the layer, or where its top is not known because the table has a gap above it; and none for a layer that comes
 * twice in a hole, since nothing says which of the two goes on to the next. The surfaces are not tried against each other. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/strata', ['data/boreholes', 'data/terrain-source'], (boreholes, terrain) => {
    const { NEAR, keyOf } = boreholes;
    /** Whether a point lies in a triangle seen from above, its edges too. */
    function covers(a, b, c, p) {
      const side = (u, v) => (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]); const s = [side(a, b), side(b, c), side(c, a)]; const slack = NEAR * Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
      return s.every((v) => v >= -slack) || s.every((v) => v <= slack);
    }
    /**
     * @param {any[]} holes data/boreholes `read`'s, with `at` [x, y, z] in the project
     * @returns {{surfaces: Array<{soil: string, kind: string, fraction: string|null, points: number[][], triangles: number[][], holes: number, open: number}>, left: Array<{soil: string, why: 'twice'|'few'|'line'|'parted'}>}}
     *   open: the triangles left out over a hole without the layer; left: the layers without a surface, and why
     */
    function surfaces(holes) {
      const soils = new Map();
      for (const x of holes) for (const l of x.layers) if (!soils.has(keyOf(l.soil))) soils.set(keyOf(l.soil), l);
      const out = []; const left = [];
      for (const [key, first] of soils) {
        const known = []; const without = []; let twice = false;
        for (const x of holes) {
          const mine = x.layers.filter((l) => keyOf(l.soil) === key); if (mine.length > 1) twice = true;
          const l = mine[0]; const above = l ? x.layers.some((y) => Math.abs(y.bottom - l.top) <= NEAR) || l.top <= NEAR : false;
          if (l && above) known.push([x.at[0], x.at[1], x.at[2] - l.top]); else without.push(x.at);
        }
        const no = (why) => { left.push({ soil: first.soil, why }); };
        if (twice) { no('twice'); continue; }
        if (known.length < 3) { no('few'); continue; }
        const flat = terrain.delaunay(known.flat()); const all = []; for (let i = 0; i < flat.length; i += 3) all.push(flat.slice(i, i + 3));
        if (!all.length) { no('line'); continue; }
        const kept = all.filter((tri) => { const [a, b, c] = tri.map((i) => known[i]); return !without.some((p) => covers(a, b, c, p)); });
        if (!kept.length) { no('parted'); continue; }
        const used = [...new Set(kept.flat())]; const at = new Map(used.map((v, i) => [v, i]));
        const triangles = kept.map((tri) => { const [a, b, c] = tri.map((i) => known[i]); const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; const ids = tri.map((i) => /** @type {number} */ (at.get(i))); return up ? ids : [ids[0], ids[2], ids[1]]; });
        out.push({ soil: first.soil, kind: first.kind, fraction: first.fraction, points: used.map((i) => known[i]), triangles, holes: used.length, open: all.length - kept.length });
      }
      return { surfaces: out, left };
    }
    return { surfaces };
  });
})();
