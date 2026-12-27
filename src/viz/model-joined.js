// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's meshes after a change, made of those it had before and of the few elements that the change reached (P-3178): what a change
 * leaves alone is not meshed again. The answer is one set of meshes of the whole changed model, as viz/model-draw gives them, never a mix of
 * the two versions: the elements reached are gone from the old ones, index and all, and stand in batches of their own. The corners of what
 * was not reached are shared with the meshes before, which are not altered.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-joined', ['platform/turns'], (turns) => {
    /** So many changes are laid on one another before the model is meshed whole again: each leaves a batch or two, and corners nothing draws. */
    const MOST = 24;
    /** What each candidate file changes. @type {WeakMap<object, any>} */ const told = new WeakMap();
    /**
     * Keeps what the wheel says of a changed file's shapes (`_ifc_shape`), for as long as its bytes are kept.
     * @param {Uint8Array} bytes the changed file @param {{id: string, updatedAt: any, state: string, was: string, sum: string|Promise<string>}} from the dataset it is a change of: `state` its content (data/datasets
     *   version) before the change, `was` its file's SHA-256 and `sum` the changed one's @param {{ids?: number[], file?: string, whole?: string}|null|undefined} shape
     */
    function tell(bytes, from, shape) { if (bytes && from.was && shape && Array.isArray(shape.ids)) told.set(bytes, Object.assign({}, from, { ids: shape.ids, file: new TextEncoder().encode(shape.file || '') })); }
    /** What is told of a candidate. @param {any} bytes @returns {any} {id, updatedAt, state, was, sum, ids, file}, or null */
    const of = (bytes) => (bytes && told.get(bytes)) || null;
    /** Whether changes can be laid on some meshes: IFClite's own, numbered for culling, in plain colours. @param {any} base viz/model-draw's */
    const takes = (base) => !!(base && base.cull && base.cull.count && base.coordination && !base.surfaces && !base.pickIds && (base.joints || 0) < MOST && base.batches.every((b) => !b.points && !b.uv && b.elems));

    /**
     * @param {any} base the meshes before (`takes`) @param {number[]} ids the elements reached, those that are gone among them
     * @param {any|null} few the meshes of those that are left, laid by the same `coordination`; null when none is
     * @returns {Promise<any>} meshes but for `box` and `focus`
     */
    async function joined(base, ids, few) {
      const pace = turns.pace(); const gone = new Set(ids); const hit = new Set();
      for (const id of gone) { const l = base.byElement.get(id); if (l) for (let i = 0; i < l.length; i += 3) hit.add(l[i]); }
      const byElement = new Map(); /** @type {Map<number, Array<[number, number, number[], number]>>} the runs of each batch that lost some */ const runs = new Map(Array.from(hit, (b) => [b, []])); let n = 0;
      for (const [id, list] of base.byElement) {
        if (!(++n & 1023) && pace.due()) await pace.rest();
        if (gone.has(id)) continue;
        let own = list;
        for (let i = 0; i < list.length; i += 3) if (hit.has(list[i])) { if (own === list) own = list.slice(); /** @type {any[]} */ (runs.get(list[i])).push([list[i + 1], list[i + 2], own, i + 1]); }
        byElement.set(id, own);
      }
      const batches = base.batches.slice(); let triangles = base.triangles;
      for (const [no, some] of runs) {
        const b = base.batches[no]; const index = new b.index.constructor(some.reduce((sum, r) => sum + r[1], 0)); let to = 0; some.sort((x, y) => x[0] - y[0]);
        for (let i = 0; i < some.length;) {
          // What lies after one another is taken in one go.
          const first = some[i][0]; let end = first; const at = to;
          for (; i < some.length && some[i][0] === end; i++) { some[i][2][some[i][3]] = at + end - first; end += some[i][1]; }
          index.set(b.index.subarray(first, end), at); to += end - first;
          if (pace.due()) await pace.rest();
        }
        triangles -= (b.index.length - index.length) / 3; batches[no] = Object.assign({}, b, { index });
      }
      const stats = new Map(); for (const [id, s] of base.stats) { if (!(++n & 1023) && pace.due()) await pace.rest(); if (!gone.has(id)) stats.set(id, s); }
      const count = base.cull.count; const add = few && few.cull ? few.cull.count : 0; const { width } = base.cull; let cull = base.cull;
      if (few && few.cull) {
        const height = Math.max(1, Math.ceil((count + add) / width)); const data = new Float32Array(width * height * 4); data.set(base.cull.data.subarray(0, count * 4)); data.set(few.cull.data.subarray(0, add * 4), count * 4);
        cull = { data, width, height, count: count + add }; const from = batches.length;
        for (const b of few.batches) batches.push(Object.assign({}, b, { elems: b.elems.map((/** @type {number} */ x) => x + count) }));
        for (const [id, list] of few.byElement) byElement.set(id, list.map((/** @type {number} */ x, /** @type {number} */ i) => (i % 3 ? x : x + from)));
        for (const [id, s] of few.stats) stats.set(id, s);
        triangles += few.triangles;
      }
      return { batches, byElement, stats, elements: stats.size, triangles, points: 0, coordination: base.coordination, cull, surfaces: null, failed: base.failed.filter((/** @type {number} */ x) => !gone.has(x)).concat(few ? few.failed : []), filled: base.filled, joints: (base.joints || 0) + 1 };
    }
    return { MOST, tell, of, takes, joined };
  });
})();
