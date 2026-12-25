// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model drawn with its storeys apart, or with some elements drawn away from their common centre so that the parts of a stair, a truss
 * or a joint show one by one (P-431; after CadCraft's exploded view): groups of elements moved each its own way in the 3D
 * view, by new corner positions for the drawn triangles, so that the picture, the picking, the rays, the section and the shadows all
 * follow. The view's meshes are its own shallow copy; the meshes read from the file are never changed and are laid back when the
 * storeys come together. Elements that steps not previewed yet have moved are laid in their new places the same way (`place`, P-1021), and
 * the storeys drawn apart start from there. The positions are moved in short turns, so that the page answers whatever the model's size.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-explode', [], () => {
    /** A turn of moving, in milliseconds. */
    const TURN = 8;
    /** Levels nearer each other than this, in metres, are one storey: an entrance level and its split half do not part. */
    const SAME_LEVEL = 1.5;

    /**
     * A batch's corners for the graphics card, which reads single precision: those of a batch with an origin (engines/ifc, for what
     * stands far away in the view) counted from it, and the part is then placed there (P-1892).
     * @param {Float32Array|Float64Array} positions @param {number[]|null} [origin] @returns {Float32Array}
     */
    function near(positions, origin) {
      if (!origin) return positions instanceof Float32Array ? positions : Float32Array.from(positions);
      const out = new Float32Array(positions.length); counted(out, positions, origin, 0, out.length); return out;
    }
    /** The corners' numbers from `from` to `to`, whole corners, counted from the origin. */
    function counted(out, positions, [x, y, z], from, to) {
      for (let i = from; i < to; i += 3) { out[i] = positions[i] - x; out[i + 1] = positions[i + 1] - y; out[i + 2] = positions[i + 2] - z; }
    }
    /** `near` in turns with the page: a batch far away may have millions of corners (P-2042). @param {Float32Array|Float64Array} positions @param {number[]|null|undefined} origin @param {{due: () => boolean, rest: () => Promise<void>}} pace @returns {Promise<Float32Array>} */
    async function nearInTurns(positions, origin, pace) {
      if (!origin && positions instanceof Float32Array) return positions;
      const out = new Float32Array(positions.length); const PIECE = 98304;
      for (let i = 0; i < out.length; i += PIECE) { if (pace.due()) await pace.rest(); counted(out, positions, origin || [0, 0, 0], i, Math.min(out.length, i + PIECE)); }
      return out;
    }

    /**
     * Which level each storey is on, from the lowest: 0, 1 …, storeys at nearly the same height (two buildings', two disciplines')
     * together. @param {number[]} elevations @returns {number[]} the level of each, in the order given
     */
    function levelsOf(elevations) {
      const starts = [];
      for (const z of elevations.filter(Number.isFinite).sort((a, b) => a - b)) if (!starts.length || z - starts[starts.length - 1] >= SAME_LEVEL) starts.push(z);
      return elevations.map((z) => (Number.isFinite(z) ? starts.reduce((n, at, i) => (z >= at ? i : n), 0) : 0));
    }

    /**
     * Elements moved away from the centre they have together, each `by` times its own distance from it, on top of the groups they are in.
     * @param {Array<{ids: number[], shift: number[]}>} groups @param {{ids: number[], by: number}} spread
     * @param {Map<number, {min: number[], max: number[]}>} stats the elements' boxes where the file has them
     * @returns {Array<{ids: number[], shift: number[]}>}
     */
    function outward(groups, spread, stats) {
      const ids = Array.from(new Set(spread.ids)).filter((id) => stats.has(id)); const chosen = new Set(ids);
      const middle = (id) => { const b = stats.get(id); return [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2); };
      const all = [0, 1, 2].map((k) => (Math.min(...ids.map((id) => stats.get(id).min[k])) + Math.max(...ids.map((id) => stats.get(id).max[k]))) / 2);
      const moved = new Map(groups.flatMap((g) => g.ids.filter((id) => chosen.has(id)).map((id) => /** @type {[number, number[]]} */ ([id, g.shift]))));
      return groups.map((g) => ({ ids: g.ids.filter((id) => !chosen.has(id)), shift: g.shift }))
        .concat(ids.map((id) => { const c = middle(id); const s = moved.get(id) || [0, 0, 0]; return { ids: [id], shift: [0, 1, 2].map((k) => s[k] + (c[k] - all[k]) * spread.by) }; }));
    }

    /**
     * @param {{THREE: any, meshes: any, parts: any[], cull: any, focusOf: (stats: Map<number, any>, box: any) => any, moved: () => void}} view
     *   meshes: the view's own copy, whose positions, stats and boxes are replaced here; parts: the drawn batches; cull: the culling's
     *   uniforms or null; focusOf: the box without odd ones; moved: told when the elements stand in their new places
     */
    function create(view) {
      const { THREE, meshes, parts } = view;
      const base = { positions: meshes.batches.map((b) => b.positions), normals: meshes.batches.map((b) => b.normals), stats: meshes.stats, box: meshes.box, focus: meshes.focus, cull: meshes.cull };
      /** The corners laid last, by batch. */ const laid = base.positions.slice();
      let turn = 0; let apart = false; let gone = false;
      /** Where the elements stand together: as the file has them, or with some moved by `place`. */ let home = base; let given = /** @type {any} */ (null);
      /** What was asked to be apart last, null when together. @type {any[]|null} */ let asked = null;

      /** Lays positions, boxes and spheres in the view. */
      function lay(positions, stats, box, focus, cull) {
        meshes.batches.forEach((b, no) => {
          b.positions = positions[no]; b.normals = home.normals[no];
          const corners = b.origin && positions[no] === laid[no] ? parts[no].geometry.getAttribute('position').array : near(positions[no], b.origin); laid[no] = positions[no];
          for (const [name, now] of [['position', corners], ['normal', home.normals[no]]]) { const at = parts[no].geometry.getAttribute(name); if (at && now && at.array !== now) { at.array = now; at.needsUpdate = true; } }
        });
        meshes.stats = stats; meshes.box = box; meshes.focus = focus; meshes.cull = cull;
        if (view.cull && cull) { const tex = view.cull.cullSpheres.value; tex.image = { data: cull.data, width: cull.width, height: cull.height }; tex.needsUpdate = true; }
        if (Number.isFinite(box.min[0])) {
          const centre = new THREE.Vector3((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
          const radius = Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2;
          parts.forEach((p, no) => { p.geometry.boundingSphere = new THREE.Sphere(centre.clone().sub(new THREE.Vector3(...(meshes.batches[no].origin || [0, 0, 0]))), radius); });
        }
        view.moved();
      }
      const together = () => lay(home.positions, home.stats, home.box, home.focus, home.cull);
      /** The box around all the elements. @param {Map<number, any>} stats */
      function boxOf(stats) {
        const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
        for (const s of stats.values()) for (let k = 0; k < 3; k++) { if (s.min[k] < box.min[k]) box.min[k] = s.min[k]; if (s.max[k] > box.max[k]) box.max[k] = s.max[k]; }
        return box;
      }
      /**
       * Lays elements in new places, each by its own movement from where the file has it; null or none lays them back.
       * @param {Map<number, {at: (p: number[]) => number[], turn: number[], turnAt?: (p: number[]) => number[]}>|null} moves at: a corner in the view's metres to its new place;
       *   turn: the turn about the vertical as [cos, sin], anticlockwise from above, for how the light falls, `turnAt` at each corner of what bends (P-2193); over: mirrored in the west-east line before the turn
       * @returns {number} how many are moved
       */
      function place(moves) {
        const list = Array.from(moves || []).filter(([id]) => meshes.byElement.has(id));
        if (moves === given || (!list.length && home === base)) { given = moves; return list.length; }
        given = moves;
        if (!list.length) home = base;
        else {
          const positions = base.positions.slice(); const normals = base.normals.slice(); const stats = new Map(base.stats); const cull = base.cull ? Object.assign({}, base.cull, { data: base.cull.data.slice() }) : null;
          for (const [id, { at, turn: [cos, sin], turnAt, over }] of list) {
            const ranges = meshes.byElement.get(id); const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity]; const bent = over || !!turnAt || Math.abs(sin) > 1e-9 || cos < 0; const north = over ? -1 : 1;
            for (let i = 0; i < ranges.length; i += 3) {
              const no = ranges[i]; const { index } = meshes.batches[no]; const from = base.positions[no]; const light = base.normals[no];
              if (positions[no] === from) positions[no] = from.slice();
              if (bent && light && normals[no] === light) normals[no] = light.slice();
              const to = positions[no]; const lit = normals[no];
              for (let k = ranges[i + 1], end = k + ranges[i + 2]; k < end; k++) {
                const v = index[k] * 3; const q = at([from[v], from[v + 1], from[v + 2]]);
                for (let a = 0; a < 3; a++) { to[v + a] = q[a]; if (q[a] < min[a]) min[a] = q[a]; if (q[a] > max[a]) max[a] = q[a]; }
                // Up is y in the view, and north is away from the eye: -z.
                if (bent && light) { const [c, s] = turnAt ? turnAt([from[v], from[v + 1], from[v + 2]]) : [cos, sin]; lit[v] = c * light[v] + s * light[v + 2] * north; lit[v + 2] = c * light[v + 2] * north - s * light[v]; }
              }
            }
            const st = base.stats.get(id); if (!Number.isFinite(min[0])) continue;
            if (st) stats.set(id, Object.assign({}, st, { min, max }));
            const { elems, index, origin } = meshes.batches[ranges[0]];
            if (cull && elems) { const o = elems[index[ranges[1]]] * 4; for (let a = 0; a < 3; a++) cull.data[o + a] = (min[a] + max[a]) / 2 - (origin ? origin[a] : 0); cull.data[o + 3] = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2; }
          }
          const box = boxOf(stats); home = { positions, normals, stats, box, focus: view.focusOf(stats, box), cull };
        }
        if (asked) void set(asked[0], asked[1]); else { turn++; together(); }
        return list.length;
      }
      /**
       * Moves groups of elements from where the file has them; null, or no movement, lays all back. The latest call wins.
       * @param {Array<{ids: number[], shift: number[]}>|null} groups shift in the view's metres (Y up)
       * @param {{ids: number[], by: number}|null} [spread] elements moved away from their common centre too (outward)
       * @returns {Promise<boolean>} whether this call was carried out
       */
      async function set(groups, spread) {
        const mine = ++turn; asked = null; const base = home; const list = (spread && spread.by && spread.ids.length ? outward(groups || [], spread, base.stats) : groups || []).filter((g) => g.ids.length && g.shift.some((v) => v));
        if (!list.length) { if (apart) { apart = false; together(); } return true; }
        asked = [groups, spread];
        let started = performance.now();
        const stale = async () => { if (performance.now() - started > TURN) { await new Promise((r) => setTimeout(r, 0)); started = performance.now(); } return mine !== turn || gone; };
        const positions = []; for (const p of base.positions) { positions.push(p.slice()); if (await stale()) return false; }
        const stats = new Map(base.stats); const cull = base.cull ? Object.assign({}, base.cull, { data: base.cull.data.slice() }) : null;
        for (const { ids, shift: [dx, dy, dz] } of list) {
          for (const id of ids) {
            const ranges = meshes.byElement.get(id); const st = base.stats.get(id);
            if (!ranges) continue;
            for (let i = 0; i < ranges.length; i += 3) {
              const from = base.positions[ranges[i]]; const to = positions[ranges[i]]; const { index } = meshes.batches[ranges[i]];
              for (let k = ranges[i + 1], end = k + ranges[i + 2], n = 1; k < end; k++, n++) {
                const v = index[k] * 3;
                to[v] = from[v] + dx; to[v + 1] = from[v + 1] + dy; to[v + 2] = from[v + 2] + dz;
                if (n % 65536 === 0 && await stale()) return false;
              }
            }
            if (st) stats.set(id, Object.assign({}, st, { min: [st.min[0] + dx, st.min[1] + dy, st.min[2] + dz], max: [st.max[0] + dx, st.max[1] + dy, st.max[2] + dz] }));
            const { elems, index } = meshes.batches[ranges[0]];
            if (cull && elems) { const o = elems[index[ranges[1]]] * 4; const was = base.cull.data; cull.data[o] = was[o] + dx; cull.data[o + 1] = was[o + 1] + dy; cull.data[o + 2] = was[o + 2] + dz; }
            if (await stale()) return false;
          }
        }
        const box = boxOf(stats);
        if (await stale()) return false;
        apart = true;
        lay(positions, stats, box, view.focusOf(stats, box), cull);
        return true;
      }
      return { set, place, apart: () => apart, dispose() { gone = true; } };
    }
    return { create, near, nearInTurns, levelsOf, outward };
  });
})();
