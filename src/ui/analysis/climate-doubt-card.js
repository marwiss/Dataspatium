// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What looks wrong in the climate figures (P-2551, analysis/climate-doubt), folded over the result: each finding in a sentence with the way to its
 * elements in the model, and the person's answer that it is right, with a reason. What is answered stands below and can be taken back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/climate-doubt-card', ['ui/base', 'ui/basic', 'data/open-in', 'analysis/climate-kept'], (base, basic, openIn, kept) => {
    const { h, t, i18n } = base;
    /** The most findings shown at once. */ const MOST = 50;
    /**
     * @param {any} ctx the mode's, with ui, store and shell @param {any} ds the model @param {{open: any[], said: any[]}} doubt climate-doubt split
     * @param {{open?: boolean}} state whether the person has unfolded it, kept by the caller @param {() => void} refresh
     * @returns {HTMLElement|null}
     */
    function card(ctx, ds, doubt, state, refresh) {
      if (!doubt.open.length && !doubt.said.length) return null;
      const show = (/** @type {any} */ f) => (f.ids.length ? basic.button({ label: t('standing.show'), icon: 'box', size: 'sm', variant: 'ghost', title: t('standing.show.tip'), 'data-doubt-show': f.id, onClick: () => openIn.open(ctx, ds.id, { openElement: { datasetId: ds.id, id: f.ids[0], ids: f.ids } }) }) : null);
      const answer = async (/** @type {any} */ f) => {
        const reason = await ctx.ui.dialog.prompt(t('climate.doubt.reason'), { title: t('climate.doubt.right.title'), value: f.before || '', required: true }); if (!reason || !String(reason).trim()) return;
        await kept.set(ds.id, 'right', f.id, { reason: String(reason).trim(), of: f.of }); refresh();
      };
      const line = (/** @type {any} */ f, /** @type {any} */ note, /** @type {any} */ act) => h('li', { class: 'dm-row-wrap', 'data-doubt': f.id, 'data-doubt-kind': f.kind }, h('div', { class: 'dm-grow dm-stack-xs' }, h('span', { text: f.text }), note ? h('span', { class: 'dm-help dm-small', text: note }) : null), show(f), act);
      const rest = (/** @type {any[]} */ list) => (list.length > MOST ? h('li', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(list.length - MOST) }) }) : null);
      const n = doubt.open.length; const el = /** @type {any} */ (h('details', { class: 'dm-more', 'data-climate-doubt': String(n), 'data-climate-doubt-said': String(doubt.said.length) }, h('summary', { text: n ? t('climate.doubt.head', { n: i18n.formatNumber(n) }) : t('climate.doubt.head.said', { n: i18n.formatNumber(doubt.said.length) }) }),
        h('div', { class: 'dm-stack-sm' }, n ? h('ul', { class: 'dm-stack-xs' }, doubt.open.slice(0, MOST).map((f) => line(f, f.before ? t('climate.doubt.before', { reason: f.before }) : '', basic.button({ label: t('climate.doubt.right'), icon: 'check', size: 'sm', title: t('climate.doubt.right.tip'), 'data-doubt-right': f.id, onClick: () => answer(f) }))), rest(doubt.open)) : null,
          doubt.said.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('climate.doubt.said') }), h('ul', { class: 'dm-stack-xs' }, doubt.said.slice(0, MOST).map((f) => line(f, t('climate.doubt.because', { reason: f.reason }), basic.button({ label: t('climate.doubt.back'), icon: 'undo-2', size: 'sm', variant: 'ghost', title: t('climate.doubt.back.tip'), 'data-doubt-back': f.id, onClick: async () => { await kept.set(ds.id, 'right', f.id, null); refresh(); } }))), rest(doubt.said))) : null,
          h('p', { class: 'dm-help dm-small', text: t('climate.doubt.help') }))));
      el.open = !!state.open; el.addEventListener('toggle', () => { state.open = el.open; }); return el;
    }
    return { card };
  });
})();
