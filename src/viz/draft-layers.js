// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of the file that a change set gives another surface or thickness (edit_surface_layer), as solids in 3D before the core has made them (P-2292):
 * each as its last such step has it, in the place of the file's own body, which is put away in a point inside the new one while the sketch stands.
 * A step without a thickness keeps the layer's own, which is read out of the body drawn. Pure but for what it remembers of that.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/draft-layers', ['viz/draft-bodies'], (bodies) => {
    /** The thicknesses read, by the view's meshes: the body is put away when the sketch has been drawn, and could not be read again. @type {WeakMap<any, Map<number, number|null>>} */
    const read = new WeakMap();
    /** A thickness is told apart in steps of a millimetre, and where the corners do not agree within this there is none (metres). */
    const LEAST = 0.0005; const EVEN = 0.003;
    /**
     * How thick a layer of the file is drawn: how far straight below each corner of its surface another lies. Null for a body whose sides slope.
     * @param {any} meshes the view's (viz/model-draw), y up in metres @param {number} id @returns {number|null}
     */
    function thicknessOf(meshes, id) {
      let known = read.get(meshes); if (!known) { known = new Map(); read.set(meshes, known); }
      if (known.has(id)) return /** @type {number|null} */ (known.get(id));
      const ranges = meshes.byElement.get(id) || []; const posts = new Map(); const seen = new Set();
      for (let i = 0; i < ranges.length; i += 3) {
        const { index, positions } = meshes.batches[ranges[i]];
        for (let k = ranges[i + 1], end = k + ranges[i + 2]; k < end; k++) {
          const at = `${ranges[i]} ${index[k]}`; if (seen.has(at)) continue; seen.add(at);
          const v = index[k] * 3; const key = `${Math.round(positions[v] * 1000)} ${Math.round(positions[v + 2] * 1000)}`; const y = positions[v + 1]; const p = posts.get(key);
          if (!p) posts.set(key, [y, y]); else { if (y < p[0]) p[0] = y; if (y > p[1]) p[1] = y; }
        }
      }
      const deep = Array.from(posts.values(), ([a, b]) => b - a).filter((x) => x > LEAST).sort((a, b) => a - b);
      // Corners that rounding has parted have no other below them; where most have none the sides slope.
      const mid = deep[Math.floor(deep.length / 2)]; const out = deep.length * 2 > posts.size && deep[deep.length - 1] - deep[0] < EVEN ? mid : null;
      known.set(id, out); return out;
    }
    /**
     * @param {any[]} ops the steps to be drawn @param {{idOf: (key: any) => number|null, thicknessOf: (id: number) => number|null}} kit idOf: an element of the file by its STEP id or GlobalId
     * @returns {{body: number[], away: Map<number, {at: () => number[], turn: number[]}>}} triangles in the project's coordinates, and where the file's own bodies are put meanwhile, for setDraft's `moves`
     */
    function layersOf(ops, kit) {
      const last = new Map();
      for (const op of ops) {
        if (op.tool !== 'edit_surface_layer') {
          // What is moved, turned or taken away after its new surface is not guessed at here: the core knows its plane.
          if (last.size) for (const key of [op.id].concat(op.ids || [])) { const id = key === undefined || key === null ? null : kit.idOf(key); if (id !== null && /^(transform|rotate|mirror|delete)_elements$/.test(op.tool)) last.delete(id); }
          continue;
        }
        const id = kit.idOf(op.id); if (id === null) continue; const was = last.get(id);
        last.set(id, { surface: op.surface, underside: op.underside || null, thickness: typeof op.thickness === 'number' ? op.thickness : was ? was.thickness : null });
      }
      const body = /** @type {number[]} */ ([]); const away = new Map();
      for (const [id, x] of last) {
        const thickness = x.thickness === null ? kit.thicknessOf(id) : x.thickness; if (thickness === null && !x.underside) continue;
        bodies.layered(body, Object.assign({}, x, { thickness })); const [a, b, c] = x.surface.triangles[0].map((/** @type {number} */ i) => x.surface.points[i]); const deep = thickness === null ? 0 : thickness / 2;
        const inside = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3 - (k === 2 ? deep : 0)); away.set(id, { at: () => inside, turn: [1, 0] });
      }
      return { body, away };
    }
    return { layersOf, thicknessOf };
  });
})();
