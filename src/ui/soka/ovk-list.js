// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *OVK i alla modeller* under Listor in Söka (P-3354): made when it is asked for, a row for each ventilation system with its model, its building, the last control, the next and where it stands
 * (data/ventilation-list). A row's button opens the model's card in Kontrollera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/soka/ovk-list', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n, replace } = base;
    /** @param {any} ctx @returns {any} the card, with `destroy` */
    function card(ctx) {
      const el = /** @type {any} */ (h('div', { class: 'dm-card dm-stack-sm', 'data-soka-ovk': '' })); const body = h('div', { class: 'dm-stack-sm', 'aria-live': 'polite' }); let stop = /** @type {AbortController|null} */ (null);
      const cols = ['model', 'state', 'next', 'system', 'last', 'building']; // what is asked first stands first, and is seen without scrolling where it is narrow
      const go = (/** @type {any} */ r) => { ctx.store.set({ selectedId: r.datasetId, openCheck: { datasetId: r.datasetId, check: 'ventilation' } }); ctx.shell.activate('kontrollera'); };
      const button = () => basic.button({ label: t(stop ? 'common.cancel' : 'soka.lists.run'), icon: stop ? 'x' : 'play', size: 'sm', title: t(stop ? 'ovk.list.stop' : 'ovk.list.tip'), 'data-soka-ovk-go': '', onClick: () => { if (stop) stop.abort(); else void run(); } });
      const head = h('div', { class: 'dm-row-wrap' }); const top = () => replace(head, h('h3', { text: t('ovk.list.title') }), button());
      function show(/** @type {any} */ got) {
        replace(body, !got.rows.length ? h('p', { class: 'dm-help dm-small', 'data-soka-ovk-none': '', text: t('ovk.list.none') }) : h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table', 'aria-label': t('ovk.list.title'), 'data-soka-ovk-rows': String(got.rows.length) },
          h('thead', null, h('tr', null, cols.map((c) => h('th', { scope: 'col', text: t('ovk.list.col.' + c) })))),
          h('tbody', null, got.rows.map((/** @type {any} */ r) => h('tr', { 'data-soka-ovk-row': r.guid || r.datasetId, 'data-soka-ovk-state': r.state },
            h('td', null, basic.button({ label: r.model, variant: 'ghost', size: 'sm', title: t('ovk.list.open', { name: r.model }), onClick: () => go(r) })), h('td', null, r.state === 'late' ? h('dm-badge', { kind: 'error', text: t('ovk.list.state.late') }) : t('ovk.list.state.' + r.state)), h('td', { class: 'dm-nowrap', text: r.next || '–' }),
            h('td', { text: r.system || '–' }), h('td', { class: 'dm-nowrap', text: r.last || '–' }), h('td', { text: r.building || '–' })))))),
        got.unread.length ? h('p', { class: 'dm-small', 'data-soka-ovk-unread': '', text: t('ovk.list.unread', { names: i18n.listOf(got.unread) }) }) : null, got.rows.length ? h('p', { class: 'dm-help dm-xs', text: t('ovk.list.note') }) : null);
      }
      async function run() {
        const own = new AbortController(); stop = own; top(); const bar = /** @type {any} */ (h('dm-progress', { indeterminate: true, label: t('ovk.list.busy') })); replace(body, bar);
        try { const list = await D.ensure(['draw', 'analysera'], () => D.require('data/ventilation-list')); const got = await list.list({ signal: own.signal }); if (own.signal.aborted) replace(body); else show(got); }
        catch (err) { replace(body); D.require('ui/overlays').failed(ctx.shell, err); } finally { if (stop === own) stop = null; top(); }
      }
      el.destroy = () => { if (stop) stop.abort(); }; top(); el.append(head, h('p', { class: 'dm-help dm-small', text: t('ovk.list.help') }), body); return el;
    }
    return { card };
  });
})();
