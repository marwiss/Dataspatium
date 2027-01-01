// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Plan tab in Analysera for datasets of kind "plan": a summary of the plan, the provisions per area as a table,
 * areas per use (or per land and water use type for a comprehensive plan), a check of every catalogue reference
 * against Boverket's Planbestämmelsekatalogen (embedded copy), and free-text search in the catalogue. Every result
 * can be saved as a dataset. Pure logic lives in data/plan and data/plan-catalog.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/plan-panel', ['ui/base', 'ui/basic', 'data/datasets', 'data/plan', 'data/plan-catalog', 'analysis/plan-tables', 'platform/files', 'ui/analysis/tool-list'], (base, basic, datasets, plan, catalog, planTables, files, toolList) => {
    const { h, t, i18n, replace } = base;
    const TOOLS = ['summary', 'provisions', 'areas', 'catalog', 'search']; const { slagOf, toolsFor, inCatalog } = planTables;
    const PREVIEW_ROWS = 2000;
    const STATE_KIND = { ok: 'ok', ersatt: 'warn', upphord: 'warn', okand: 'error', saknas: null };

    /**
     * @param {any} ctx shell context @param {{rerenderRight?: () => void}} [options]
     */
    function create(ctx, options = {}) {
      const { ui, store, shell } = ctx;
      const s = { tool: 'summary', query: '', typ: '', form: '', current: true, lastSearch: null };
      let fieldsEl = null; let resultEl = null; let seq = 0;
      const { compute, rowsOf } = planTables.create();

      const selected = () => { const st = store.get(); return st.datasets.find((d) => d.id === st.selectedId) || null; };
      const usable = (ds) => !!ds && ds.kind === 'plan';
      function center() {
        const ds = selected();
        const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('layers', 20), t('plan.tool.title'), ' ', ds ? h('dm-badge', { kind: 'accent', text: ds.name }) : null));
        const tabs = toolList.pick('plan');
        const list = toolsFor(selected());
        if (!list.includes(s.tool)) s.tool = 'summary';
        tabs.tabs = list.map((id) => ({ id, label: t('plan.tool.' + id) }));
        tabs.active = s.tool;
        tabs.addEventListener('dm-change', (e) => { s.tool = /** @type {any} */ (e).detail.id; renderFields(); renderResult(); if (options.rerenderRight) options.rerenderRight(); });
        fieldsEl = h('div', { class: 'dm-stack-sm' });
        resultEl = h('div', { class: 'dm-tool-result dm-center-fill' });
        renderFields(); renderResult();
        return { head, body: [tabs, fieldsEl, resultEl] };
      }

      function renderFields() {
        if (!fieldsEl) return;
        const ds = selected();
        if (s.tool === 'search') {
          const q = /** @type {any} */ (h('dm-input', { label: t('plan.search.query'), placeholder: t('plan.search.placeholder') }));
          q.value = s.query;
          q.addEventListener('input', () => { s.query = q.value; });
          q.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') renderResult(); });
          const typ = select(t('plan.search.typ'), [{ value: '', label: t('plan.search.all') }].concat(catalog.TYPES.map((v) => ({ value: v, label: t('plan.type.' + v) }))), s.typ, (v) => { s.typ = v; });
          const form = select(t('plan.field.anvandningsform'), [{ value: '', label: t('plan.search.all') }].concat(['Kvartersmark', 'Allmän plats', 'Vattenområde', 'Planområdet'].map((v) => ({ value: v, label: v }))), s.form, (v) => { s.form = v; });
          const cur = /** @type {any} */ (h('dm-switch', { label: t('plan.search.current') }));
          cur.checked = s.current;
          cur.addEventListener('change', () => { s.current = cur.checked; });
          replace(fieldsEl, h('div', { class: 'dm-form-grid' }, q, typ, form), h('div', { class: 'dm-row-wrap' }, cur, ui.button({ title: t('tip.plan.search'), label: t('common.search'), icon: 'search', variant: 'primary', onClick: () => renderResult() })),
            h('p', { class: 'dm-help dm-xs', text: t('plan.search.source') }));
          return;
        }
        if (!usable(ds)) { replace(fieldsEl, h('dm-empty-state', { icon: 'layers', heading: t('plan.tool.empty'), text: t('plan.tool.empty.hint') })); return; }
        replace(fieldsEl, h('p', { class: 'dm-help', text: t('plan.tool.about.' + s.tool + (s.tool === 'summary' && !inCatalog(ds) ? '.abroad' : slagOf(ds) === 'oversiktsplan' && (s.tool === 'provisions' || s.tool === 'areas') ? '.op' : '')) }));
      }

      async function renderResult() {
        if (!resultEl) return;
        const my = ++seq;
        const ds = selected();
        if (s.tool !== 'search' && !usable(ds)) { replace(resultEl); return; }
        replace(resultEl, h('p', { class: 'dm-help', text: t('common.loading') }));
        try {
          const out = await compute(ds, s.tool, s);
          if (my !== seq) return;
          if (s.tool === 'search') s.lastSearch = out.rows.length;
          if (!out) { replace(resultEl); return; }
          showTable(out, ds);
        } catch (err) {
          if (my !== seq) return;
          replace(resultEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
        }
      }
      function showTable(out, ds) {
        const table = /** @type {any} */ (h('dm-table'));
        replace(resultEl,
          h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-grow', text: out.note || '' }),
            out.markdown && ds ? ui.button({ label: t('plan.provisions.export'), icon: 'file-text', size: 'sm', title: t('plan.provisions.export.hint'), onClick: () => exportMarkdown(ds) }) : null,
            ui.button({ label: t('text.create.dataset'), title: t('tip.dataset'), icon: 'table', size: 'sm', disabled: !out.rows.length, onClick: () => createDataset(out) })),
          h('div', { class: 'dm-table-wrap' }, table));
        requestAnimationFrame(() => { if (table.isConnected) table.setData({ columns: D.require('ui/table').fitWidths(out.columns.map((c) => ({ key: c.name, label: c.label || c.name, type: c.type })), out.rows), rowCount: Math.min(out.rows.length, PREVIEW_ROWS), rowProvider: async (start, count) => out.rows.slice(start, start + count) }); });
      }
      async function exportMarkdown(ds) {
        const rows = await rowsOf(ds);
        const labels = { plan: t('plan.slag.detaljplan'), beteckning: t('plan.field.beteckning'), kommun: t('plan.field.kommun'), status: t('plan.field.status'), lagakraft: t('plan.field.lagakraft') };
        for (const typ of plan.OBJECT_TYPES) labels[typ] = t('plan.type.' + typ);
        files.download(new Blob([plan.provisionsMarkdown(ds.plan || {}, rows, labels)], { type: 'text/markdown;charset=utf-8' }), files.safeName(ds.name, 'md'));
      }
      async function createDataset(out) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: out.name || t('plan.tool.' + s.tool) });
        if (!name) return;
        try {
          const meta = await datasets.create({ name, columns: out.columns.map((c) => ({ name: c.name, type: c.type, label: c.label || c.name })), rows: out.rows, description: out.note || '', source: { kind: 'derived', tool: 'plan:' + s.tool, read: [selected()].filter(Boolean).map((d) => d.id) } });
          const msg = t('text.dataset.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      const select = basic.select;

      /**
       * The inspector's sections (ui/pane-sections, B-154): the tool with its explanation inside (the catalogue's source in its
       * tip), and the dataset.
       * @returns {Array<{id: string, title: string, content: any, tip?: string}>}
       */
      function inspector() {
        const ds = selected();
        const explain = (text) => h('p', { class: 'dm-help dm-small', text });
        return [
          { id: 'tool', title: t('plan.tool.' + s.tool), tip: inCatalog(ds) ? t('plan.catalog.source') : '', content: explain(t('plan.tool.about.' + s.tool + (s.tool === 'summary' && !inCatalog(ds) ? '.abroad' : ''))) },
          { id: 'dataset', title: t('text.dataset'), content: usable(ds) ? explain(t('plan.dataset.about', { name: ds.name, n: i18n.formatNumber(ds.rowCount || 0), slag: D.require('data/kinds').planName(ds) })) : h('p', { class: 'dm-help dm-small', 'data-pane-hint': '', text: t('shell.select.dataset') }) },
        ];
      }
      function datasetChanged() { if (fieldsEl) { renderFields(); renderResult(); } }
      function destroy() { seq++; fieldsEl = null; resultEl = null; }
      return { center, inspector, datasetChanged, destroy, state: s };
    }
    return { create, TOOLS };
  });
})();
