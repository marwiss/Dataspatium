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
  D.define('ui/datasets/saved-fetches', ['ui/base', 'api/connectors', 'ui/pane-sections', 'ui/view-bar'], (base, connectors, paneSections, viewBar) => {
    const { h, t, i18n } = base;
    /** The datasets that can be fetched again, of those given. @param {any[]} list */
    const datasetsOf = (list) => list.filter((d) => d.source && (d.source.kind === 'api' || d.source.kind === 'bridge') && !connectors.hiddenBy(d.source));
    /** api/runner, which updates them; it loads with the group 'families' (src/boot.js) on the first update. */
    const runnerOf = () => D.ensure(['families'], () => D.require('api/runner'));

    /** How many were fetched again, and which were not and why. @param {Array<{name: string, ok: boolean, error?: string}>} results */
    function resultText(results) {
      const bad = results.filter((r) => !r.ok);
      return [t('api.refresh.all.done', { ok: results.length - bad.length, failed: bad.length })].concat(bad.slice(0, 3).map((r) => `${r.name}: ${r.error}`), bad.length > 3 ? ['…'] : []).join(' ');
    }
    /** @param {any} ctx the mode's context */
    function create(ctx) {
      const { ui, store, shell } = ctx;
      /** @type {{center: HTMLElement, right: HTMLElement}|null} */ let slots = null;
      /** Ids being updated; '*' while everything is. */
      const updating = new Set();
      /** Why the last update of a dataset failed, until it succeeds. @type {Map<string, string>} */ const failed = new Map();
      const where = (src) => (src.kind === 'bridge' ? (src.label || t('bridge.title')) : [src.connectorName, src.table && src.table.title ? src.table.title : src.endpointName].filter(Boolean).join(' · '));

      function draw() {
        if (!slots) return;
        const list = datasetsOf(store.get().datasets);
        const busy = updating.size > 0;
        const into = slots.center;
        const show = (/** @type {any[]} */ ...content) => viewBar.place(into, viewBar.frame({
          attrs: { 'data-page': 'saved' }, body: h('div', { class: 'dm-view-body' }, content),
          head: viewBar.head({ icon: 'refresh-cw', title: t('api.saved.title'), fit: true,
            actions: [list.length ? ui.button({ label: t('api.saved.update.all', { n: list.length }), icon: 'refresh-cw', size: 'sm', variant: 'primary', title: t('api.saved.update.all.hint'), 'data-saved-all': '', loading: updating.has('*'), disabled: busy && !updating.has('*'), onClick: updateAll }) : null] }),
        }));
        paneSections.render(slots.right, 'pane.right.hantera', [{ id: 'hint', content: paneSections.hint(t('api.saved.right'), t('api.saved.help')) }]);
        if (!list.length) { show(h('dm-empty-state', { icon: 'globe', heading: t('api.saved.empty'), text: t('api.saved.empty.hint'), 'data-saved-empty': '' })); return; }
        const rows = list.map((d) => h('tr', { 'data-saved': d.id },
          h('td', null, h('div', { text: d.name }), h('code', { class: 'dm-list-code', text: d.shortName || '' }),
            failed.has(d.id) ? h('p', { class: 'dm-error dm-small', 'data-saved-failed': '', text: t('api.saved.failed', { message: failed.get(d.id) }) }) : null),
          h('td', { text: where(d.source) }),
          h('td', { text: d.source.fetchedAt ? i18n.formatDateTime(d.source.fetchedAt) : '–' }),
          h('td', { class: 'dm-num', text: i18n.formatNumber(d.rowCount || 0) }),
          h('td', null, ui.button({ label: t('api.saved.update'), title: t('tip.api.saved.update'), icon: 'refresh-cw', size: 'sm', loading: updating.has(d.id), disabled: busy && !updating.has(d.id), onClick: () => updateOne(d) }))));
        show(
          h('p', { class: 'dm-help', text: t('api.saved.intro') }),
          h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-saved-table': '' },
            h('thead', null, h('tr', null, ...['api.saved.col.dataset', 'api.saved.col.source', 'api.saved.col.fetched', 'api.saved.col.rows', ''].map((k, i) => h('th', { class: i === 3 ? 'dm-num' : null, text: k ? t(k) : '' })))),
            h('tbody', null, ...rows))));
      }
      async function updateOne(d) {
        updating.add(d.id); draw();
        try {
          const res = await (await runnerOf()).refreshDataset(d.id);
          failed.delete(d.id);
          const text = res.steps ? t('api.refresh.done.steps', { name: d.name, rows: i18n.formatNumber(res.rows), steps: res.steps }) : t('api.refresh.done', { name: d.name, rows: i18n.formatNumber(res.rows) });
          shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' });
        } catch (err) {
          const message = (err && err.message) || String(err);
          failed.set(d.id, message);
          shell.log(`${d.name}: ${message}`, 'error'); ui.toast.show(`${d.name}: ${message}`, { kind: 'error', timeout: 12000 });
        } finally { updating.delete(d.id); draw(); }
      }
      async function updateAll() {
        updating.add('*'); draw();
        try {
          const results = await (await runnerOf()).refreshAll();
          for (const r of results) shell.log(r.ok ? t('api.refresh.done', { name: r.name, rows: i18n.formatNumber(r.rows || 0) }) : `${r.name}: ${r.error}`, r.ok ? 'ok' : 'error');
          for (const r of results) { if (r.ok) failed.delete(r.id); else failed.set(r.id, String(r.error)); }
          const ok = results.every((r) => r.ok);
          ui.toast.show(resultText(results), { kind: ok ? 'ok' : 'warn', timeout: 10000 });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
        finally { updating.delete('*'); draw(); }
      }
      /** @param {{center: HTMLElement, right: HTMLElement}} into */
      function render(into) { slots = into; draw(); }
      function destroy() { slots = null; }
      return { render, destroy };
    }
    return { create, datasetsOf, resultText };
  });
})();
