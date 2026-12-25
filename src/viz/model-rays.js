// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rays against the meshes of a model view (viz/model-draw), on the processor: what a click meets, without waiting for the graphics
 * card (P-609: the picture for picking drawn from every element and read back held the page while it was made). The elements' boxes
 * lie packed in one array, and an element of many triangles (a terrain) is cut into blocks with a box each the first time a ray comes
 * near it, so that a ray tests a few hundred triangles of a model of millions. Everything is in the view's own coordinates (Y up).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-rays', [], () => {
    /** Indices (three to a triangle, one to a point) in a block; a range of fewer than eight blocks is read whole. */
    const BLOCK = 768;

    /**
     * How far along a ray it enters a box grown by `grow`, or Infinity when it misses; 0 from inside.
     * @param {ArrayLike<number>} b min and max, six numbers from `at` @param {number} at @param {number[]} o @param {number[]} d @param {number} grow
     */
    function enters(b, at, o, d, grow) {
      let near = 0; let far = Infinity;
      for (let k = 0; k < 3; k++) {
        const lo = b[at + k] - grow; const hi = b[at + 3 + k] + grow;
        if (Math.abs(d[k]) < 1e-12) { if (o[k] < lo || o[k] > hi) return Infinity; continue; }
        const p = (lo - o[k]) / d[k]; const q = (hi - o[k]) / d[k];
        if (p < q) { if (p > near) near = p; if (q < far) far = q; } else { if (q > near) near = q; if (p < far) far = p; }
        if (near > far) return Infinity;
      }
      return near;
    }

    /**
     * Rays for one set of meshes (viz/model-draw's meshesOf or federate).
     * @param {{batches: any[], byElement: Map<number, number[]>, stats: Map<number, any>}} meshes
     */
    function create(meshes) {
      /** The elements in one order, with their boxes packed; read at the first ray. @type {{ids: number[], boxes: Float64Array, at: Map<number, number>}|null} */
      let packed = null;
      function boxes() {
        if (packed) return packed;
        const ids = []; const at = new Map();
        for (const id of meshes.byElement.keys()) if (meshes.stats.has(id)) { at.set(id, ids.length); ids.push(id); }
        const all = new Float64Array(ids.length * 6);
        ids.forEach((id, i) => { const s = meshes.stats.get(id); for (let k = 0; k < 3; k++) { all[i * 6 + k] = s.min[k]; all[i * 6 + 3 + k] = s.max[k]; } });
        packed = { ids, boxes: all, at };
        return packed;
      }
      /** Which elements a list leaves (setVisible), as a mask over the order above; made once per list. */
      let maskOf = /** @type {{list: any, mask: Uint8Array}|null} */ (null);
      function maskFor(list) {
        if (!list) return null;
        if (maskOf && maskOf.list === list) return maskOf.mask;
        const p = boxes(); const mask = new Uint8Array(p.ids.length);
        for (const id of list) { const i = p.at.get(id); if (i !== undefined) mask[i] = 1; }
        maskOf = { list, mask };
        return mask;
      }
      /** The blocks' boxes of a large range, by its batch and first index. @type {Map<string, Float32Array|Float64Array>} */
      const blocks = new Map();
      function blocksOf(no, first, count) {
        const key = no + ':' + first;
        let out = blocks.get(key);
        if (out) return out;
        const { positions: pos, index } = meshes.batches[no];
        out = new (pos instanceof Float64Array ? Float64Array : Float32Array)(Math.ceil(count / BLOCK) * 6);
        for (let b = 0, k = first; k < first + count; b += 6) {
          let x0 = Infinity; let y0 = Infinity; let z0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let z1 = -Infinity;
          for (const end = Math.min(k + BLOCK, first + count); k < end; k++) {
            const v = index[k] * 3; const x = pos[v]; const y = pos[v + 1]; const z = pos[v + 2];
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
          }
          out[b] = x0; out[b + 1] = y0; out[b + 2] = z0; out[b + 3] = x1; out[b + 4] = y1; out[b + 5] = z1;
        }
        blocks.set(key, out);
        return out;
      }

      /**
       * How far along the ray it first meets an element, Infinity when it misses. The ray's direction has the length one. `cut` are
       * the section's planes ([x, y, z, constant], what is kept has a positive distance); `reach` how near the ray a point of a cloud
       * is met, in metres, times the distance when `spread`.
       * @param {number} id @param {number[]} o @param {number[]} d
       * @param {{cut?: number[][], reach?: number, spread?: boolean}} [opts]
       */
      function along(id, o, d, opts = {}) {
        const list = meshes.byElement.get(id);
        if (!list) return Infinity;
        const cut = opts.cut && opts.cut.length ? opts.cut : null; const reach = opts.reach || 0;
        const kept = (t) => { if (cut) for (const p of cut) if ((o[0] + d[0] * t) * p[0] + (o[1] + d[1] * t) * p[1] + (o[2] + d[2] * t) * p[2] + p[3] < 0) return false; return true; };
        let best = Infinity;
        const [ox, oy, oz] = o; const [dx, dy, dz] = d;
        for (let i = 0; i < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index; const first = list[i + 1]; const count = list[i + 2];
          const parts = count > BLOCK * 8 ? blocksOf(list[i], first, count) : null;
          for (let b = 0, from = first; from < first + count; b += 6, from += parts ? BLOCK : count) {
            if (parts) {
              const far = batch.points && opts.spread ? Math.hypot(parts[b] - ox, parts[b + 1] - oy, parts[b + 2] - oz) + Math.hypot(parts[b + 3] - parts[b], parts[b + 4] - parts[b + 1], parts[b + 5] - parts[b + 2]) : 1;
              if (enters(parts, b, o, d, batch.points ? reach * far : 1e-4) >= best) continue;
            }
            const end = parts ? Math.min(from + BLOCK, first + count) : first + count;
            if (batch.points) {
              for (let k = from; k < end; k++) {
                const v = index[k] * 3; const x = pos[v] - ox; const y = pos[v + 1] - oy; const z = pos[v + 2] - oz;
                const t = x * dx + y * dy + z * dz;
                if (t <= 0 || t >= best) continue;
                const r = opts.spread ? reach * t : reach;
                if (x * x + y * y + z * z - t * t <= r * r && kept(t)) best = t;
              }
              continue;
            }
            for (let k = from; k < end; k += 3) {
              const a = index[k] * 3; const p = index[k + 1] * 3; const q = index[k + 2] * 3;
              const ax = pos[a]; const ay = pos[a + 1]; const az = pos[a + 2];
              const ux = pos[p] - ax; const uy = pos[p + 1] - ay; const uz = pos[p + 2] - az;
              const vx = pos[q] - ax; const vy = pos[q + 1] - ay; const vz = pos[q + 2] - az;
              const hx = dy * vz - dz * vy; const hy = dz * vx - dx * vz; const hz = dx * vy - dy * vx;
              const det = ux * hx + uy * hy + uz * hz;
              if (det === 0) continue;
              const sx = ox - ax; const sy = oy - ay; const sz = oz - az;
              const m = (sx * hx + sy * hy + sz * hz) / det;
              if (m < 0 || m > 1) continue;
              const cx = sy * uz - sz * uy; const cy = sz * ux - sx * uz; const cz = sx * uy - sy * ux;
              const n = (dx * cx + dy * cy + dz * cz) / det;
              if (n < 0 || m + n > 1) continue;
              const t = (vx * cx + vy * cy + vz * cz) / det;
              if (t > 0 && t < best && kept(t)) best = t;
            }
          }
        }
        return best;
      }

      /**
       * Every element a ray meets, the nearest first: [{id, t}]. `list` the elements shown (null: all); `most` how far to look, for
       * whoever only asks about what is near.
       * @param {number[]} o @param {number[]} d @param {{list?: number[]|null, cut?: number[][], reach?: number, spread?: boolean, most?: number, first?: boolean}} [opts]
       *   `first`: only the nearest one
       * @returns {Array<{id: number, t: number}>}
       */
      function meets(o, d, opts = {}) {
        const p = boxes(); const mask = maskFor(opts.list || null); const most = opts.most === undefined ? Infinity : opts.most;
        const near = [];
        // A box may be flat (a line, a cloud's class): the ray only has to come near it.
        for (let i = 0; i < p.ids.length; i++) {
          if (mask && !mask[i]) continue;
          const t = enters(p.boxes, i * 6, o, d, 0.05);
          if (t < most) near.push([i, t]);
        }
        const out = []; let best = most;
        if (opts.first) near.sort((a, b) => a[1] - b[1]);
        for (const [i, from] of near) {
          if (opts.first && from > best) break;
          const t = along(p.ids[i], o, d, opts);
          if (t < most && (!opts.first || t < best)) { best = t; if (opts.first) out.length = 0; out.push({ id: p.ids[i], t }); }
        }
        return out.sort((a, b) => a.t - b.t);
      }
      /** The elements whose boxes a box meets. @param {number[]} min @param {number[]} max @param {number[]|null} [list] the elements shown @returns {number[]} */
      function near(min, max, list) {
        const p = boxes(); const mask = maskFor(list || null); const b = p.boxes; const out = [];
        for (let i = 0, at = 0; i < p.ids.length; i++, at += 6) {
          if ((!mask || mask[i]) && b[at] <= max[0] && b[at + 3] >= min[0] && b[at + 1] <= max[1] && b[at + 4] >= min[1] && b[at + 2] <= max[2] && b[at + 5] >= min[2]) out.push(p.ids[i]);
        }
        return out;
      }
      return { along, meets, near };
    }
    return { create, enters };
  });
})();
