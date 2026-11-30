// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The light drawings of a model's storeys that a phone gets with the form for photos (PLAN 13, decision B-82): per storey the
 * outlines of what is cut 1.2 m above its floor (walls, columns, door frames) as 2D segments and its rooms as triangles with their
 * outlines, in the model's own coordinates (X east, Y the project's north, metres, rounded to centimetres), never the model itself.
 * Pure logic over what viz/model-draw.meshesOf and engines/ifc.spaces read; ui/kinds/photo-place calls it and mobile/photo draws it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/photo-plans', [], () => {
    /** The height of the cut above the floor, in metres, as the plan on the computer has it. */
    const CUT = 1.2;
    /** At most this many segments per storey; a larger storey is cut short and says so. */
    const MAX_SEGMENTS = 20000;
    /** Segments shorter than this (metres) are left out. */
    const SHORTEST = 0.02;
    /** About this many triangles are cut before the main thread gets a turn (a large model has millions). */
    const SLICE = 40000;
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const cm = (v) => Math.round(v * 100) / 100;

    /**
     * The affine map from the 3D view's coordinates to the model's own, as `toIfc(p)` gives it, read once from four points so that
     * a section of many triangles does not invert a matrix per vertex. @param {(p: number[]) => number[]} toIfc
     * @returns {(x: number, y: number, z: number) => number[]}
     */
    function affineOf(toIfc) {
      const o = toIfc([0, 0, 0]); const ax = toIfc([1, 0, 0]); const ay = toIfc([0, 1, 0]); const az = toIfc([0, 0, 1]);
      const c = [0, 1, 2].map((k) => [ax[k] - o[k], ay[k] - o[k], az[k] - o[k], o[k]]);
      return (x, y, z) => c.map((r) => r[0] * x + r[1] * y + r[2] * z + r[3]);
    }

    /**
     * The segments where some elements' triangles cross the height z: a flat list x1, y1, x2, y2, … in the model's coordinates,
     * without repeats and without the very short ones.
     * @param {{batches: Array<{positions: ArrayLike<number>, index: ArrayLike<number>}>, byElement: Map<number, number[]>}} meshes
     * @param {number[]} ids the elements @param {number} z @param {(x: number, y: number, z: number) => number[]} toModel
     * @returns {{segments: number[], truncated: boolean}}
     */
    function sectionOf(meshes, ids, z, toModel) {
      const c = cutter(meshes, z, toModel);
      for (const id of ids || []) c.element(id);
      return c.result();
    }
    /** The same section in slices, with a turn for the main thread between them. @returns {Promise<{segments: number[], truncated: boolean}>} */
    async function sectionAsync(meshes, ids, z, toModel) {
      const c = cutter(meshes, z, toModel);
      let since = 0;
      for (const id of ids || []) {
        since += c.element(id);
        if (since >= SLICE) { since = 0; await turn(); }
      }
      return c.result();
    }
    /** A section being cut, one element at a time; `element` returns the number of triangles it looked at. */
    function cutter(meshes, z, toModel) {
      const out = []; const seen = new Set(); let truncated = false;
      const add = (a, b) => {
        const s = [cm(a[0]), cm(a[1]), cm(b[0]), cm(b[1])];
        if (Math.hypot(s[2] - s[0], s[3] - s[1]) < SHORTEST) return;
        const key = s[0] < s[2] || (s[0] === s[2] && s[1] <= s[3]) ? s.join(',') : [s[2], s[3], s[0], s[1]].join(',');
        if (seen.has(key)) return;
        if (out.length / 4 >= MAX_SEGMENTS) { truncated = true; return; }
        seen.add(key); out.push(s[0], s[1], s[2], s[3]);
      };
      function element(id) {
        const list = meshes.byElement.get(id);
        if (!list || truncated) return 0;
        let count = 0;
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index;
          if (batch.points) continue;
          count += Math.floor(list[i + 2] / 3);
          for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) {
            const p = [0, 1, 2].map((j) => { const v = index[k + j] * 3; return toModel(pos[v], pos[v + 1], pos[v + 2]); });
            const hits = [];
            for (let j = 0; j < 3; j++) {
              const a = p[j]; const b = p[(j + 1) % 3];
              if ((a[2] - z) * (b[2] - z) < 0) { const f = (z - a[2]) / (b[2] - a[2]); hits.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]); }
              else if (a[2] === z && b[2] !== z) hits.push([a[0], a[1]]);
            }
            if (hits.length >= 2) add(hits[0], hits[1]);
          }
        }
        return count;
      }
      return { element, result: () => ({ segments: out, truncated }) };
    }

    /** The outline of a shape given as triangles (x, y pairs): the edges that only one triangle has, as a flat list of segments. */
    function outlineOf(tris) {
      const count = new Map();
      const key = (x, y) => Math.round(x * 1000) + ',' + Math.round(y * 1000);
      for (let i = 0; i + 5 < tris.length; i += 6) {
        for (let j = 0; j < 3; j++) {
          const a = i + j * 2; const b = i + ((j + 1) % 3) * 2;
          const ka = key(tris[a], tris[a + 1]); const kb = key(tris[b], tris[b + 1]);
          const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
          const was = count.get(k);
          count.set(k, was ? { n: was.n + 1, s: was.s } : { n: 1, s: [tris[a], tris[a + 1], tris[b], tris[b + 1]] });
        }
      }
      const out = [];
      for (const e of count.values()) if (e.n === 1) out.push(cm(e.s[0]), cm(e.s[1]), cm(e.s[2]), cm(e.s[3]));
      return out;
    }

    /**
     * The drawings of the storeys for the phone.
     * @param {{storeys: Array<{name: string, floor: number, ids: number[]|null, box: {min: number[], max: number[]}}>, meshes: any,
     *   rooms: Array<{id: number, name?: string, z: number[], tris: number[]}>, toModel: (x: number, y: number, z: number) => number[], north?: any}} model
     * @returns {Promise<{version: 1, cut: number, north: any, storeys: any[]}>}
     */
    async function build(model) {
      const storeys = [];
      for (const st of model.storeys) {
        const ids = st.ids || Array.from(model.meshes.byElement.keys());
        const cut = await sectionAsync(model.meshes, ids, st.floor + CUT, model.toModel);
        const rooms = (model.rooms || []).filter((r) => r.z[0] <= st.floor + 0.5 && r.z[1] >= st.floor + 0.5)
          .map((r) => ({ id: r.id, name: r.name || '', tris: r.tris.map(cm), outline: outlineOf(r.tris) }));
        storeys.push({ name: st.name, floor: cm(st.floor), box: [cm(st.box.min[0]), cm(st.box.min[1]), cm(st.box.max[0]), cm(st.box.max[1])], walls: cut.segments, truncated: cut.truncated, rooms });
      }
      return { version: 1, cut: CUT, north: model.north || null, storeys };
    }

    /** What the drawings hold, for the review before they leave: storeys, segments, rooms and the rooms' names. */
    function summaryOf(plans) {
      const st = (plans && plans.storeys) || [];
      return {
        storeys: st.length, segments: st.reduce((n, s) => n + s.walls.length / 4, 0), rooms: st.reduce((n, s) => n + s.rooms.length, 0),
        names: Array.from(new Set(st.flatMap((s) => s.rooms.map((r) => r.name).filter(Boolean)))),
      };
    }

    return { CUT, MAX_SEGMENTS, affineOf, sectionOf, sectionAsync, outlineOf, build, summaryOf };
  });
})();
