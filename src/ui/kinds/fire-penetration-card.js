// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Brandtätning in Kontrollera (P-3093): the pipes, ducts and cables through walls and slabs with a fire rating, with or without a
 * seal and a drawn hole, and the holes with nothing in them (analysis/fire-penetrations), as a list of checks (ui/kinds/check-list).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/fire-penetration-card', ['ui/base', 'ui/kinds/check-list', 'analysis/fire-penetrations'], (base, checkList, fire) => {
    const { h, t } = base;
    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    const create = (ctx, ds) => checkList.create(ctx, ds, { name: 'fire-penetrations', key: 'firepen', icon: 'list-checks', run: (id) => fire.run(id), detail: fire.detailOf, summary: fire.summaryOf,
      note: (r) => h('div', { class: 'dm-stack-xs' }, r.unread.map((/** @type {any} */ u) => h('p', { class: 'dm-help dm-small', 'data-firepen-unread': u.why, text: t('firepen.unread.' + u.why, { n: u.n }) })), h('p', { class: 'dm-help dm-xs', text: t('firepen.judge') })) });
    return { create };
  });
})();
