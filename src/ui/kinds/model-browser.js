// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Våningar, ritningar och vyer* on an IFC model's page in Hantera (P-442, B-143): the project browser as one tree, from
 * what the dataset knows without the model being read. A storey opens in plan in Bearbeta, a drawing of the model's definition
 * (data/model-drawings) with its settings in Visualisera, and a view, a saved picture of the model, in Visualisera as well. The
 * structures of the IFC file itself are the section Struktur in Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/model-browser', ['ui/base', 'ui/tree', 'data/model', 'data/model-drawings', 'viz/charts'], (base, tree, model, drawings, charts) => {
    const { h, t, i18n } = base;
    const ICON = { plan: 'ruler', ceiling: 'ruler', section: 'ruler', elevation: 'house', schedule: 'table' };

    /**
     * The tree's groups; a group with nothing in it is left out.
     * @param {any} ds @param {any[]} defined the drawings of the definition @param {any[]} saved the saved charts
     * @returns {any[]}
     */
    function nodesOf(ds, defined, saved) {
      const storeys = ((ds.model && ds.model.storeys) || []).filter((s) => s && s.name).slice().reverse();
      const views = saved.filter((c) => c.kind === 'model' && c.model && c.model.datasetId === ds.id && typeof c.model.drawing !== 'number');
      const group = (id, label, icon, children) => ({ id, label, icon, iconOpen: icon, count: children.length, children });
      return [
        group('storeys', t('model.browser.storeys'), 'layers', storeys.map((s, i) => ({ id: 'storey:' + i, label: String(s.name), icon: 'layers', count: typeof s.count === 'number' ? s.count : undefined,
          sub: typeof s.elevation === 'number' ? t('model.browser.level', { m: i18n.formatNumber(Math.round(s.elevation * 1000) / 1000) }) : undefined, data: { storey: s.id !== undefined && s.id !== null ? s.id : String(s.name) } }))),
        group('drawings', t('drawing.title'), 'ruler', defined.map((d, i) => ({ id: 'drawing:' + i, label: drawings.titleOf(d), icon: ICON[d.kind] || 'ruler', data: { drawing: i } }))),
        group('views', t('model.browser.views'), 'eye', views.map((c) => ({ id: 'view:' + c.id, label: c.name, icon: 'box', data: { chart: c.id } }))),
      ].filter((g) => g.children.length);
    }

    /** @param {any} ctx @param {any} ds the model dataset @returns {HTMLElement|null} null for a drawing (DXF) and other kinds */
    function card(ctx, ds) {
      if (!ds || ds.kind !== 'model' || model.isDxf(ds)) return null;
      const { store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'model-browser' }, h('h3', { text: t('model.browser.title') }));
      const open = (node) => {
        const to = node.data;
        if (!to) return false;
        if (to.storey !== undefined) { D.require('data/open-in').open({ store, shell }, ds.id, { openModelPlan: { datasetId: ds.id, storey: to.storey } }); }
        else if (to.drawing !== undefined) { store.set({ selectedId: ds.id, openModelDrawings: { datasetId: ds.id, drawing: to.drawing } }); shell.activate('visualisera'); }
        else { store.set({ selectedId: ds.id, openChartId: to.chart }); shell.activate('visualisera'); }
        return true;
      };
      Promise.all([drawings.read(ds.id), charts.list()]).then(([def, saved]) => {
        const nodes = nodesOf(ds, def.drawings, saved);
        el.append(tree.create({ label: t('model.browser.title'), nodes, simple: true, guides: true, memory: 'hantera.model-browser', onActivate: open }).el,
          h('p', { class: 'dm-help dm-xs', text: t('model.browser.help') }));
      }).catch((err) => { D.log('model-browser', err); el.remove(); });
      return el;
    }
    return { card, nodesOf };
  });
})();
