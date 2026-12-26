// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Opening a dataset from anywhere in the app (P-994): the dataset chosen, with what is to be shown in it, and the mode that shows it.
 * The one place that knows which mode that is: what asks for a drawing tool, or makes something new to draw, leads to Rita, and what only
 * shows leads to Bearbeta (P-1067). Where the tier in effect hides Rita (platform/tier RITA_FROM), everything leads to Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/open-in', ['data/kinds', 'platform/tier', 'data/layer-kind'], (kinds, tier, layerKind) => {
    /** The views a form is changed in. */ const DRAWN = ['model', 'plan', 'layers'];
    /** The store's keys that ask for a drawing tool or a panel that changes the form; the others ask to see something. */
    const DRAWS = ['openModelBuild', 'openModelTool', 'openModelTypes', 'openModelGeoref', 'openModelPlace', 'openModelStrip', 'openModelApprovals', 'openModelIssues', 'openModelCompare', 'openModelFindings', 'openModelCoordination', 'openModelAi', 'openModelObject', 'openDrawing', 'openPlanAi', 'openMapAi', 'openPlanFacts'];
    /** Those of them that open a panel in the inspector, which on a narrow window is a sheet and then stays open. */
    const BESIDE = ['openModelTypes', 'openModelGeoref', 'openModelPlace', 'openModelApprovals', 'openModelIssues', 'openModelCompare', 'openModelCoordination', 'openModelAi', 'openPlanAi', 'openMapAi', 'openPlanFacts'];
    /** @param {Record<string, any>} [extra] the store's keys that come with the dataset @returns {'draw'|'look'} */
    const purposeOf = (extra) => (extra && DRAWS.some((k) => extra[k]) ? 'draw' : 'look');
    /** Whether the plan can be drawn in: a comprehensive plan, a Swedish detailed plan, or a German plan whose own file the app changes (data/xplan-ops, with Germany's package). @param {any} ds */
    const planDrawable = (ds) => { const p = (ds && ds.plan) || {}; return p.land === 'DE' ? !!p.xplan && D.has('data/xplan-ops') && D.require('data/xplan-ops').editable(ds) : p.slag === 'oversiktsplan' || !p.land || p.land === 'SE'; };
    const { isLayer } = layerKind;
    /** Whether the dataset has a form that Rita can change in the tier in effect; a map layer is a table on the map. @param {any} ds */
    function drawable(ds) {
      if (isLayer(ds)) return tier.shows('view:map');
      const view = ds ? kinds.ownView(ds) : null;
      return DRAWN.includes(view) && (view !== 'plan' || planDrawable(ds));
    }
    /** Whether Rita is shown in the tier in effect. */
    const hasRita = () => tier.shows('mode:rita');
    /** The mode for a purpose; a dataset not listed yet is taken to be one that can be drawn in. @param {'draw'|'look'} purpose @param {any} [ds] */
    const modeFor = (purpose, ds) => (purpose === 'draw' && hasRita() && (!ds || drawable(ds)) ? 'rita' : 'bearbeta');
    /**
     * @param {{store: any, shell: any}} ctx @param {string} id the dataset
     * @param {Record<string, any>} [extra] what to show in it, as the store's keys (openElement, openModelView …)
     * @param {'draw'|'look'} [purpose] what it is opened for, when the keys do not say it (a new dataset is opened to draw in)
     * @returns {Promise<void>|any} resolved when the mode is active
     */
    function open(ctx, id, extra, purpose = purposeOf(extra)) {
      ctx.store.set(Object.assign({ selectedId: id }, extra || {}));
      // The button often lies in the inspector, whose sheet would cover what was asked for (P-1329).
      if (ctx.shell.closeSheets && !(extra && BESIDE.some((k) => extra[k]))) ctx.shell.closeSheets();
      const listed = ctx.store.get ? ctx.store.get().datasets || [] : [];
      return ctx.shell.activate(modeFor(purpose, listed.find((d) => d.id === id)));
    }
    /** Whether a dataset is a coordination model (data/coordination, a part loaded on demand). @param {any} ds */
    const isCoordination = (ds) => !!(ds && ds.source && ds.source.kind === 'coordination');
    /**
     * A coordination model opened in its host's 3D view; one whose host is not here has its files recognised first (P-636).
     * @param {{store: any, shell: any}} ctx @param {any} ds @returns {Promise<boolean>} false when the host is not in the workspace
     */
    async function openCoordination(ctx, ds) {
      let host = ds.source.host;
      if (!ctx.store.get().datasets.some((/** @type {any} */ d) => d.id === host)) host = (await D.ensure(['kontrollera'], () => D.require('data/coordination').adopt(ds.id))).host;
      if (!host) return false;
      await open(ctx, host, { openModelCoordination: { datasetId: host, set: ds.id } });
      return true;
    }
    return { DRAWS, hasRita, purposeOf, isLayer, drawable, modeFor, open, isCoordination, openCoordination };
  });
})();
