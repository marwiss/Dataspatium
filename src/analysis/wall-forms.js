// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which walls of a model can be changed (P-917), by how each body is made (data/ifc-shape) and what the core takes (data/shape-edit):
 * those whose length, height and place follow their centre line, those where only the body's own measures can change, and the locked
 * ones by the reason. A wall drawn as faces has a way out, rebuild_as_extrusion; the steps for it are proposed, never made by themselves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/wall-forms', ['data/datasets', 'data/model', 'data/ifc-step', 'data/shape-edit'], (datasets, model, ifcStep, shapeEdit) => {
    /** The most elements of one step (ai/model-ops LIMITS.max_ids), and how many shapes are asked for at a time. */
    const MOST = 500; const AT_ONCE = 40;
    const FACES = ['brep', 'mesh', 'surface'];

    /** Whether a body is drawn as faces, its own or its type's. @param {any} facts */
    function facesOf(facts) {
      const items = facts.items || []; const inner = items.length === 1 && items[0].kind === 'mapped' ? items[0].items || [] : items;
      return inner.length === 1 && FACES.includes(inner[0].kind);
    }
    /**
     * @param {string} id the model
     * @returns {Promise<{total: number, whole: number[], part: number[], locked: Array<{why: string, ids: number[]}>, rebuild: number[], steps: any[]}|null>}
     *   null without walls; why: data/shape-edit's reason
     */
    async function run(id) {
      const { engine, meta } = await datasets.ensureOpen(id);
      const r = await engine.exec("select id from data where typ in ('IfcWall', 'IfcWallStandardCase', 'IfcWallElementedCase') order by id");
      const ids = r[0] ? r[0].values.map((x) => Number(x[0])) : []; if (!ids.length) return null;
      const key = id + ':' + (meta.updatedAt || '') + datasets.waits(id); const bytes = async () => ((await model.original(id)) || {}).bytes || null;
      const whole = []; const part = []; const locked = new Map(); const drawn = [[], []];
      // The first alone: it brings the file to the worker, which the others then find there.
      const read = [await ifcStep.shape(key, bytes, ids[0])];
      for (let i = 1; i < ids.length; i += AT_ONCE) read.push(...await Promise.all(ids.slice(i, i + AT_ONCE).map((x) => ifcStep.shape(key, bytes, x))));
      ids.forEach((x, i) => {
        const facts = read[i]; const state = shapeEdit.stateOf(facts);
        if (state.kind === 'wall') { whole.push(x); return; }
        if (state.kind) { part.push(x); return; }
        const faces = !!facts && facesOf(facts); const why = faces ? 'faces' : state.why || 'none';
        if (!locked.has(why)) locked.set(why, []); locked.get(why).push(x);
        if (faces) drawn[facts.openings ? 0 : 1].push(x);
      });
      // A wall without openings of its own may have its holes drawn in its form: they are made into openings.
      const steps = drawn.flatMap((list, bare) => Array.from({ length: Math.ceil(list.length / MOST) }, (_, k) => ({ tool: 'rebuild_as_extrusion', args: { ids: list.slice(k * MOST, (k + 1) * MOST), tolerance: null, openings: bare ? true : null, first_layer: null } })));
      return { total: ids.length, whole, part, locked: Array.from(locked, ([why, list]) => ({ why, ids: list })).sort((a, b) => b.ids.length - a.ids.length), rebuild: drawn.flat(), steps };
    }
    return { run };
  });
})();
