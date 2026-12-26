// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny modell av ritningen (P-605): one press in a drawing's view, or the switch at its import, makes a building model with the drawing
 * under its first storey (data/dxf-model) and opens it in plan. Python is started by the press, with its components after consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/drawing-model', ['data/dxf-model', 'data/geo', 'ui/i18n'], (dxfModel, geo, i18n) => {
    const t = i18n.t;
    /** True while a model is being made, so that a second press makes no second one. */
    let busy = false;
    /**
     * @param {{ui: any, shell: any, store: any}} ctx @param {string} id the drawing's dataset @returns {Promise<string|null>} the model's id
     */
    async function make(ctx, id) {
      if (busy) return null;
      busy = true;
      const { ui, shell, store } = ctx;
      const say = (text, kind) => { shell.log(text, kind); ui.toast.show(text, { kind }); };
      try {
        ui.toast.show(t('dxf.model.making'), { kind: 'info' });
        const res = await dxfModel.create(id);
        say(t(res.crs ? 'dxf.model.done.placed' : 'dxf.model.done', { name: res.dataset.name, storey: res.storey, crs: geo.crsText(res.crs) }), 'ok');
        if (res.placeError) say(t('dxf.model.noplace', { error: res.placeError }), 'warn');
        D.require('ui/bearbeta/plan-underlays').openLine(res.dataset.id);
        await D.require('data/open-in').open({ store, shell }, res.dataset.id, { openModelPlan: { datasetId: res.dataset.id } }, 'draw');
        return res.dataset.id;
      } catch (err) {
        say(t('dxf.model.error', { error: String((err && err.message) || err) }), 'error');
        return null;
      } finally { busy = false; }
    }
    return { make };
  });
})();
