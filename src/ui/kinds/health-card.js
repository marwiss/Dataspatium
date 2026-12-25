// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Modellhälsa in Kontrollera (UL-124): the chosen IFC model's health in one place (analysis/model-health), as a list of
 * checks (ui/kinds/check-list), and a word that the schema is the card Validering's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/health-card', ['ui/base', 'ui/kinds/check-list', 'analysis/model-health'], (base, checkList, health) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    const create = (ctx, ds) => checkList.create(ctx, ds, {
      name: 'health', key: 'modelhealth', icon: 'activity', run: health.run, detail: health.detailOf,
      // The georeference is written by Placera på kartan, in Bearbeta.
      rows: (c) => (c.id !== 'H02' ? null : h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('place.button'), icon: 'map-pin', size: 'sm', title: t('georef.fix.place.tip'), 'data-health-place': '',
        onClick: () => { D.require('data/open-in').open(ctx, ds.id, { openModelPlace: { datasetId: ds.id } }); } }))),
      summary: (r) => t('modelhealth.summary', { n: fmt(r.parts), schema: r.schema || '?', unit: r.unit || '?', s: fmt(r.seconds) }),
      note: () => h('p', { class: 'dm-help dm-xs', 'data-health-elsewhere': 'H11', text: t('modelhealth.H11.elsewhere') }),
    });
    return { create };
  });
})();
