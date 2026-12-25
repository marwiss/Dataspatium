// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Misstänkt fel klass in Kontrollera (P-2723): what seems to have the wrong IFC class (analysis/class-suspects, the core's
 * rules in the app's Python, which the button starts), as a list of checks. The rows the person ticks go to the model's change set;
 * a body drawn as a room leads to the tool Rum. A model that someone else answers for gets the findings alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/suspects-card', ['ui/base', 'ui/kinds/check-list', 'ui/kinds/proposal-rows', 'analysis/class-suspects'], (base, checkList, proposalRows, suspects) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      let result = /** @type {any} */ (null);
      const proposals = proposalRows.create(ctx, ds, { name: 'suspects', rowText: suspects.rowText, stepsOf: (chosen) => suspects.stepsOf(result, chosen) });
      const room = () => D.require('data/open-in').open(ctx, ds.id, { openModelBuild: { datasetId: ds.id, tool: 'space' } });
      return checkList.create(ctx, ds, {
        name: 'suspects', key: 'suspects', icon: 'search', detail: suspects.detailOf, table: suspects.tableOf,
        run: async (id) => { result = await suspects.run(id); proposals.clear(); return result; },
        restored: (r) => { result = r; proposals.clear(); },
        rows: (c) => (c.id === 'K07' && !result.other ? h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('suspects.room'), icon: 'chevron-right', size: 'sm', title: t('suspects.room.tip'), 'data-suspects-room': '', onClick: room })) : proposals.rows(c)),
        summary: (r) => t('suspects.summary', { n: fmt(r.parts), schema: r.schema, s: fmt(r.seconds) }),
        note: (r) => {
          const untried = r.checks.filter((c) => c.status === 'unread');
          return h('div', { class: 'dm-stack-sm' },
            untried.length ? h('p', { class: 'dm-help dm-small', 'data-suspects-untried': untried.map((c) => c.id).join(','), text: t('suspects.untried', { list: untried.map((c) => `${t('suspects.' + c.id)} (${c.id})`).join(' · ') }) }) : null,
            r.unread_forms ? h('p', { class: 'dm-help dm-small', 'data-suspects-unread': String(r.unread_forms), text: t('suspects.unread', { n: r.unread_forms }) }) : null,
            r.other ? h('p', { class: 'dm-help dm-small', 'data-suspects-other': '', text: t('importcheck.other') }) : r.checks.some((c) => c.proposals.length) ? proposals.bar() : null);
        },
      });
    }
    return { create };
  });
})();
