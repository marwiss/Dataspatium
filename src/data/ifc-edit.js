// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model edited in another program on the computer (FreeCAD with its BIM workbench, or Blender with Bonsai; PLAN 21, B-91): the
 * file that goes out and the one that comes back. `outgoing` is the model's file with the STEP id guard written in when its own
 * highest id is below the highest the model has had (decision F70 d), so that the program, which numbers new instances above the
 * file's highest, never gives an id the model has had (LD-63). `check` compares a saved file with the model's file now: new instances
 * on an id the model has had, ids whose GlobalId changed or went, and a file that lost the guard. `adopt` makes the saved file the
 * model as the undoable step `ifc_edited` (data/ifc-ops), in the history and not the recipe, after which the model's `maxId` is
 * at least the file's (never lowered). The bridge and the questions are ui/bearbeta/edit-apps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-edit', ['data/datasets', 'data/model', 'data/ifc-step'], (datasets, model, step) => {
    /** The two programs, by the names the bridge knows them. */
    const APPS = Object.freeze(['freecad', 'bonsai']);
    /** True for a model these programs open: IFC, not DXF. @param {any} meta */
    const handles = (meta) => !!meta && model.isModel(meta) && !model.isDxf(meta);

    /** The model dataset (IFC, not DXF) with its file, or the error the person can act on. @param {string} datasetId */
    async function modelFile(datasetId) {
      const meta = await datasets.get(datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const own = await model.original(datasetId);
      if (!own) throw new Error(D.t('model.err.nofile'));
      return { meta, own, floor: Number(meta.model && meta.model.maxId) || 0 };
    }

    /**
     * The file to open in the program: the model's own, with the guard of its `maxId` when the file's highest id is below it.
     * @param {string} datasetId @returns {Promise<{name: string, bytes: Uint8Array, guarded: boolean, floor: number}>}
     */
    async function outgoing(datasetId) {
      const { own, floor } = await modelFile(datasetId);
      const guarded = floor > 0 ? await step.withGuard(own.bytes, floor) : null;
      return { name: own.name, bytes: guarded || own.bytes, guarded: !!guarded, floor };
    }

    /**
     * What a saved file does to the model's ids, against the model's file now and its `maxId` (data/ifc-step idCheck), with
     * `warnings`: the texts the question shows ('' when there is nothing to warn of).
     * @param {string} datasetId @param {Uint8Array} bytes @returns {Promise<any>}
     */
    async function check(datasetId, bytes) {
      const { own, floor } = await modelFile(datasetId);
      const r = await step.idCheck(own.bytes, bytes, floor);
      const ids = (list) => list.map((x) => '#' + x.id + (x.type ? ' ' + x.type : '')).join(', ');
      const warnings = [];
      if (r.reusedCount) warnings.push(D.t('editapp.warn.reused', { n: r.reusedCount, floor: r.floor, ids: ids(r.reused) }));
      if (r.regidCount) warnings.push(D.t('editapp.warn.regid', { n: r.regidCount, ids: ids(r.regid) }));
      if (r.guardLost) warnings.push(D.t('editapp.warn.guard', { floor: r.floor, top: r.topAfter }));
      return Object.assign(r, { warnings });
    }

    /**
     * The saved file becomes the model: an undoable step (`ifc_edited`, in the history but not the recipe) that rebuilds the model's
     * tables from it, keeping the model's file name; `maxId` stays the highest any version has had.
     * @param {string} datasetId @param {Uint8Array} bytes @param {{app: string, saves?: number, description?: string}} options
     * @returns {Promise<any>} the dataset
     */
    async function adopt(datasetId, bytes, options) {
      const { own } = await modelFile(datasetId);
      const app = APPS.includes(options.app) ? options.app : 'freecad';
      await D.ensure(['recipes']);
      D.require('data/ifc-ops').hold(datasetId, bytes, own.name);
      await D.require('data/recipes').apply(datasetId, 'ifc_edited', { app, saves: Number(options.saves) || 0 },
        { logAction: 'refresh', description: options.description || D.t('editapp.step.description', { app: D.t('editapp.app.' + app) }) });
      await datasets.save(datasetId);
      return datasets.get(datasetId);
    }

    return { APPS, handles, outgoing, check, adopt };
  });
})();
