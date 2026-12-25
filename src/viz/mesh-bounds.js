// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How far a model's elements reach as a view sees them (P-1145), exact and quick on a large model: an element's own box, known since the
 * model was read (viz/model-draw's `stats`), says whether its corners have to be looked at at all. Without such boxes every corner is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/mesh-bounds', [], () => {
    /** How much an element's box may be off its corners (m), since both are kept with single precision. */
    const OFF = 0.002; const SLICE_MS = 20;
    /** Lets the main thread go when it has been held for a while. @returns {() => Promise<void>} */
    function rester() { let start = performance.now(); return async () => { if (performance.now() - start > SLICE_MS) { await new Promise((resolve) => setTimeout(resolve, 0)); start = performance.now(); } }; }
    /** The eight corners of an element's box in a view, null when the box is not known. @param {any} meshes @param {number} id @param {(x: number, y: number, z: number) => number[]} at */
    function cornersOf(meshes, id, at) {
      const s = meshes.stats && meshes.stats.get(id); if (!s || !s.min || !s.max || !(s.min[0] <= s.max[0]) || !s.min.concat(s.max).every(Number.isFinite)) return null;
      return [0, 1, 2, 3, 4, 5, 6, 7].map((c) => at(c & 1 ? s.max[0] : s.min[0], c & 2 ? s.max[1] : s.min[1], c & 4 ? s.max[2] : s.min[2]));
    }
    /** Whether an element may meet a height of a view; true when nothing is known of it. @param {any} meshes @param {number} id @param {(x: number, y: number, z: number) => number[]} at @param {number} z */
    function meets(meshes, id, at, z) {
      const c = cornersOf(meshes, id, at); if (!c) return true;
      return c.some((p) => p[2] >= z - OFF) && c.some((p) => p[2] <= z + OFF);
    }
    /**
     * The box [u0, v0, u1, v1] of some elements in a view, null for nothing with a surface.
     * @param {any} meshes viz/model-draw's @param {number[]} ids @param {(x: number, y: number, z: number) => number[]} at a point of the meshes in the view, a map that keeps lines straight and parallel
     * @param {(edges: number[]) => number[]} [left] what is left of a surface's edges, x and y of each end, when a part of the view is hidden
     * @returns {Promise<number[]|null>}
     */
    async function boxOf(meshes, ids, at, left) {
      const box = [Infinity, Infinity, -Infinity, -Infinity]; const rest = rester();
      const take = (u, v) => { if (u < box[0]) box[0] = u; if (v < box[1]) box[1] = v; if (u > box[2]) box[2] = u; if (v > box[3]) box[3] = v; };
      for (let e = 0; e < ids.length; e++) {
        if (e % 200 === 199) await rest();
        const c = cornersOf(meshes, ids[e], at); if (c && c.every((p) => p[0] > box[0] + OFF && p[1] > box[1] + OFF && p[0] < box[2] - OFF && p[1] < box[3] - OFF)) continue;
        const list = meshes.byElement.get(ids[e]) || [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const b = meshes.batches[list[i]]; if (!b || b.points || !b.index) continue; const end = list[i + 1] + list[i + 2]; let n = 0;
          for (let k = list[i + 1]; k + 2 < end; k += 3) {
            const p = [0, 1, 2].map((j) => { const v = b.index[k + j] * 3; return at(b.positions[v], b.positions[v + 1], b.positions[v + 2]); }); if (!p.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))) continue;
            if (!left) for (const q of p) take(q[0], q[1]);
            else { const s = left([0, 1, 2].flatMap((j) => [p[j][0], p[j][1], p[(j + 1) % 3][0], p[(j + 1) % 3][1]])); for (let j = 0; j + 1 < s.length; j += 2) take(s[j], s[j + 1]); }
            if (++n % 2000 === 0) await rest();
          }
        }
      }
      return Number.isFinite(box[0]) ? box : null;
    }
    return { rester, cornersOf, meets, boxOf };
  });
})();
