// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sparade hämtningar: every dataset fetched from an API or through the bridge, updated with one click (api/runner replays its
 * recipe). They are datasets already in the workspace, not a source, so the page is Hantera's; those whose
 * source the tier hides are left out (api/connectors).
 *
 *   const ui = savedFetches.create(ctx);  ui.render({center, right});  savedFetches.datasetsOf(list)  ui.destroy();
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/saved-fetches', ['ui/base', 'api/connectors'], (base, connectors) => {
    const { h, t, i18n, replace } = base;
    /** The datasets that can be fetched again, of those given. @param {any[]} list */
    const datasetsOf = (list) => list.filter((d) => d.source && (d.source.kind === 'api' || d.source.kind === 'bridge') && !connectors.hiddenBy(d.source));
    /** api/runner, which updates them; it loads with the group 'families' (src/boot.js) on the first update. */
    const runnerOf = () => D.ensure(['families'], () => D.require('api/runner'));

    /** @param {any} ctx the mode's context */
    function create(ctx) {
      const { ui, store, shell } = ctx;
      /** @type {{center: HTMLElement, right: HTMLElement}|null} */ let slots = null;
      /** Ids being updated; '*' while everything is. */
      const updating = new Set();
      const where = (src) => (src.kind === 'bridge' ? (src.label || t('bridge.title')) : [src.connectorName, src.table && src.table.title ? src.table.title : src.endpointName].filter(Boolean).join(' · '));

      function draw() {
        if (!slots) return;
        const list = datasetsOf(store.get().datasets);
        const busy = updating.size > 0;
        const head = h('div', { class: 'dm-page-head' },
          h('h1', null, ui.icon('refresh-cw', 20), t('api.saved.title')),
          h('div', { class: 'dm-row' }, list.length ? ui.button({ label: t('api.saved.update.all', { n: list.length }), icon: 'refresh-cw', variant: 'primary', 'data-saved-all': '', loading: updating.has('*'), disabled: busy && !updating.has('*'), onClick: updateAll }) : null));
        replace(slots.right, h('h4', { text: t('api.saved.title') }), h('p', { class: 'dm-help', text: t('api.saved.help') }));
        if (!list.length) { replace(slots.center, head, h('dm-empty-state', { icon: 'globe', heading: t('api.saved.empty'), text: t('api.saved.empty.hint'), 'data-saved-empty': '' })); return; }
        const rows = list.map((d) => h('tr', { 'data-saved': d.id },
          h('td', null, h('div', { text: d.name }), h('code', { class: 'dm-list-code', text: d.shortName || '' })),
          h('td', { text: where(d.source) }),
          h('td', { text: d.source.fetchedAt ? i18n.formatDateTime(d.source.fetchedAt) : '–' }),
          h('td', { class: 'dm-num', text: i18n.formatNumber(d.rowCount || 0) }),
          h('td', null, ui.button({ label: t('api.saved.update'), icon: 'refresh-cw', size: 'sm', loading: updating.has(d.id), disabled: busy && !updating.has(d.id), onClick: () => updateOne(d) }))));
        replace(slots.center, head,
          h('p', { class: 'dm-help', text: t('api.saved.intro') }),
          h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-saved-table': '' },
            h('thead', null, h('tr', null, ...['api.saved.col.dataset', 'api.saved.col.source', 'api.saved.col.fetched', 'api.saved.col.rows', ''].map((k, i) => h('th', { class: i === 3 ? 'dm-num' : null, text: k ? t(k) : '' })))),
            h('tbody', null, ...rows))));
      }
      async function updateOne(d) {
        updating.add(d.id); draw();
        try {
          const res = await (await runnerOf()).refreshDataset(d.id);
          const text = res.steps ? t('api.refresh.done.steps', { name: d.name, rows: i18n.formatNumber(res.rows), steps: res.steps }) : t('api.refresh.done', { name: d.name, rows: i18n.formatNumber(res.rows) });
          shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' });
        } catch (err) {
          const message = (err && err.message) || String(err);
          shell.log(`${d.name}: ${message}`, 'error'); ui.toast.show(`${d.name}: ${message}`, { kind: 'error', timeout: 12000 });
        } finally { updating.delete(d.id); draw(); }
      }
      async function updateAll() {
        updating.add('*'); draw();
        try {
          const results = await (await runnerOf()).refreshAll();
          for (const r of results) shell.log(r.ok ? t('api.refresh.done', { name: r.name, rows: i18n.formatNumber(r.rows || 0) }) : `${r.name}: ${r.error}`, r.ok ? 'ok' : 'error');
          const ok = results.filter((r) => r.ok).length;
          ui.toast.show(t('api.refresh.all.done', { ok, failed: results.length - ok }), { kind: ok === results.length ? 'ok' : 'warn', timeout: 10000 });
        } catch (err) { shell.log(String((err && err.message) || err), 'error'); }
        finally { updating.delete('*'); draw(); }
      }
      /** @param {{center: HTMLElement, right: HTMLElement}} into */
      function render(into) { slots = into; draw(); }
      function destroy() { slots = null; }
      return { render, destroy };
    }
    return { create, datasetsOf };
  });
})();
