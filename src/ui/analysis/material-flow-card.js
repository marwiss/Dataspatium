// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the table *Före, rivs, kvar, nytt och efter* does not hold (P-2547, analysis/material-flow): the elements without a status, the
 * temporary ones and those without a quantity, each number with a way to the elements in the model. Nothing is drawn when nothing is missing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/material-flow-card', ['ui/base', 'ui/basic', 'data/open-in'], (base, basic, openIn) => {
    const { h, t, i18n } = base;
    /** @param {any} ctx the mode's, with store and shell @param {any} ds the model @param {any} flow material-flow build @returns {HTMLElement|null} */
    function card(ctx, ds, flow) {
      const what = t('flow.by.' + (flow.measure === 'volume' ? 'volume' : 'mass'));
      const line = (/** @type {string} */ id, /** @type {string} */ key, /** @type {number[]} */ ids) => (ids.length ? h('div', { class: 'dm-row-wrap', 'data-flow-missing': id, 'data-n': String(ids.length) }, h('span', { class: 'dm-grow dm-small', text: t(key, { n: i18n.formatNumber(ids.length), what }) }),
        basic.button({ label: t('standing.show'), icon: 'box', size: 'sm', title: t('standing.show.tip'), 'data-flow-show': id, onClick: () => openIn.open(ctx, ds.id, { openElement: { datasetId: ds.id, id: ids[0], ids } }) })) : null);
      const lines = [line('unknown', 'flow.missing.status', flow.unknown), line('unquantified', 'flow.missing.quantity', flow.unquantified), line('temporary', 'flow.missing.temporary', flow.temporary)].filter(Boolean);
      return lines.length ? /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-flow-card': '' }, h('h4', { text: t('flow.missing') }), lines, h('p', { class: 'dm-help dm-small', text: t('flow.missing.help') }))) : null;
    }
    return { card };
  });
})();
