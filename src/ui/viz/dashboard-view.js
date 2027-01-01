// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dashboard view in a view's frame: a filter bar (shared columns) above a grid of live charts, with controls to reorder, widen and
 * remove charts. The head has the name and Lägg till diagram, the tool row the filters, the presentation and the exports (HTML,
 * PowerPoint, a shareable file), and the inspector the name, the description and the columns. Changes are
 * saved automatically; there is no separate save step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/dashboard-view', ['ui/base', 'ui/basic', 'ui/icons', 'ui/overlays', 'viz/render', 'viz/dashboards', 'viz/charts', 'viz/data', 'platform/files', 'ui/viz/present', 'platform/text', 'ui/view-bar'], (base, basic, icons, overlays, render, dashboards, charts, vizData, files, present, text, viewBar) => {
    const { h, t, i18n, replace } = base;

    /**
     * @param {{dashboard: any, onOpenChart: (chart: any) => void, onDeleted: () => void, log: (message: string, kind?: string) => void}} options
     */
    function create(options) {
      const copy = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x)); let dash = copy(options.dashboard);
      /** The dashboard as it was read or saved last, which says what has been changed here (P-2090). */ let base = copy(dash);
      let values = {}; let gone = false;
      let resolved = []; let shared = [];
      const handles = [];
      let renderSeq = 0; let saveTimer = 0; let saving = Promise.resolve();
      const filterBar = h('div', { class: 'dm-row-wrap dm-dashboard-filters' });
      const gridEl = h('div', { class: 'dm-gallery dm-dashboard-grid' });
      const countBadge = h('dm-badge', { text: '' });
      const headEl = viewBar.head({ icon: 'layout-grid', title: dash.name || t('dash.untitled'), badges: [countBadge], fit: true, actions: [basic.button({ label: t('dash.add'), icon: 'plus', size: 'sm', variant: 'primary', title: t('dash.add.hint'), 'data-dash-add': '', onClick: addCharts })] });
      const tool = (/** @type {string} */ id, /** @type {any} */ o) => viewBar.tool(Object.assign({ 'data-dash-tool': id }, o));
      const el = viewBar.frame({
        attrs: { class: 'dm-dashboard', 'data-dashboard': '' }, head: headEl, body: h('div', { class: 'dm-view-body' }, filterBar, gridEl),
        bar: viewBar.create({ label: t('dash.tools'), lead: [
          tool('filters', { label: t('dash.filters'), icon: 'filter', title: t('dash.filters.hint'), onClick: configureFilters }),
          tool('present', { label: t('present.open'), icon: 'monitor', title: t('present.keys'), onClick: () => present.open(dash, { log: options.log }).catch((err) => D.require('ui/overlays').failed(options, err)) }),
          tool('html', { label: t('dash.export.html'), icon: 'file-text', title: t('dash.export.html.hint'), onClick: () => exportAs('html') }),
          tool('pptx', { label: t('dash.export.pptx'), icon: 'file-output', title: t('dash.export.pptx.hint'), onClick: () => exportAs('pptx') }),
          tool('json', { label: t('dash.export.json'), icon: 'upload', title: t('dash.export.json.hint'), fold: true, onClick: shareJson }),
          tool('delete', { label: t('common.delete'), icon: 'trash-2', title: t('dash.delete.hint'), fold: true, onClick: removeDash }),
        ] }),
      });

      /** Leaves the dashboard: a change waiting to be saved is saved now. */
      function destroy() { gone = true; if (saveTimer) changed(true); unsubscribe(); clearGrid(); }
      /** Removed, here or in another tab: a change waiting to be saved would put it back. What the person changes after that in one still open is saved. */ let removed = false;
      const forget = () => { removed = true; clearTimeout(saveTimer); saveTimer = 0; };
      const unsubscribe = dashboards.subscribe(async (/** @type {string} */ type, /** @type {any} */ x) => {
        if (!x || !dash.id || x.id !== dash.id) return;
        if (type === 'deleted' || (type === 'remote' && !(await dashboards.get(x.id)))) forget();
      });
      function clearGrid() { for (const hd of handles) { try { hd.finalize(); } catch (_e) { /* ignore */ } } handles.length = 0; }
      const extraFilters = () => dashboards.toExtraFilters(values);
      /** A click on a bar narrows the other charts, the ones that have the column. @type {{column: string, value: any, chartId: any, label: string, type: string, without: Set<any>}|null} */
      let cross = null; let picks = 0;
      const crossFilter = () => (cross ? [{ field: cross.column, op: '=', value: cross.value }] : []);
      /** What a chart is narrowed by. The chart that was clicked stays whole, so that another bar can be chosen. */
      const filtersFor = (chart) => extraFilters().concat(cross && cross.chartId !== chart.id ? crossFilter() : []);
      /** The column a mark of this chart stands for, when it stands for one value. */
      function pickedColumn(chart) {
        const state = chart.vega && chart.vega.state;
        const x = state && state.x;
        return x && x.field && !x.bin && (x.type === 'nominal' || x.type === 'ordinal') && !chart.vega.table ? x.field : null;
      }
      async function pick(chart, datum) {
        const column = pickedColumn(chart);
        if (!column || datum[column] === undefined) return;
        const same = cross && cross.column === column && cross.value === datum[column] && cross.chartId === chart.id;
        const mine = ++picks; const words = same ? null : await dashboards.columnWords(resolved, column, chart.datasetId); if (mine !== picks) return;
        cross = words ? Object.assign({ column, value: datum[column], chartId: chart.id }, words) : null;
        renderFilters().catch((err) => D.log('dashboard', err));
        renderGrid(); told();
      }

      /** The inspector counts what the charts are narrowed by. */
      const told = () => { if (options.onChange) options.onChange(); };
      const crossText = () => (cross ? `${cross.label} = ${vizData.labelOf(cross.value, cross.type)}` : '');
      /** Whether what was clicked narrows this chart: its data have the column, and it is drawn out of them here (not a saved picture, a graph or a plan). */
      const narrowed = (chart) => !cross || cross.chartId === chart.id || (['vega', 'd3', 'map', 'pictures'].includes(chart.kind) && !(chart.map && D.require('viz/leaflet').isPlan(chart.map)) && !cross.without.has(chart.datasetId) && !cross.without.has(chart.id));

      /** Persist shortly after a change. */
      function changed(immediate = false) {
        clearTimeout(saveTimer); saveTimer = 0; removed = false;
        const doSave = async () => {
          saveTimer = 0;
          const sent = copy(dash); const words = (/** @type {any} */ d) => JSON.stringify([d.name, d.description || '', d.columns, d.items, d.filters]);
          try {
            const saved = await dashboards.save(sent, base); base = sent;
            for (const key of ['id', 'updatedAt', 'createdAt']) dash[key] = saved[key];
            // What another tab has put in or changed is taken up here, unless something was changed meanwhile: the next save takes it then.
            if (!gone && words(dash) === words(sent) && words(saved) !== words(Object.assign({}, sent, { name: (sent.name || '').trim() || t('dash.untitled') }))) { dash = copy(saved); base = copy(saved); await reload(); renderHead(); }
          }
          catch (err) { D.require('ui/overlays').failed(options, err); }
        };
        if (immediate) return (saving = doSave());
        saveTimer = setTimeout(() => { saving = doSave(); }, 400);
        return Promise.resolve();
      }

      async function start() { await reload(); renderHead(); }
      async function reload() {
        resolved = await dashboards.resolveCharts(dash);
        // Items whose chart was deleted are dropped so that positions stay in step with the cards.
        if (resolved.length !== (dash.items || []).length) { dash.items = resolved.map((r) => r.item); if (!gone && !removed) changed(); }
        shared = await dashboards.sharedColumns(dash);
        await renderFilters();
        renderGrid();
      }

      const showName = (/** @type {string} */ name) => { /** @type {HTMLElement} */ (headEl.querySelector('.dm-view-title .dm-truncate')).textContent = name || t('dash.untitled'); };
      function renderHead() { showName(dash.name); countBadge.textContent = t('viz.count', { n: resolved.length }); if (options.onChange) options.onChange(); }

      async function renderFilters() {
        const items = [];
        for (const f of dash.filters || []) {
          const col = shared.find((c) => c.name === f.column);
          if (!col) continue;
          const sel = /** @type {any} */ (h('dm-select', { label: col.label || col.name, inline: true }));
          const { values: opts, more } = await dashboards.filterValues(resolved, f.column);
          if (more) sel.setAttribute('help', t('dash.filter.more', { n: i18n.formatNumber(opts.length) }));
          sel.options = [{ value: '', label: t('dash.filter.all') }].concat(opts.map((v) => ({ value: String(v), label: vizData.labelOf(v, col.type) })));
          sel.value = values[f.column] === undefined || values[f.column] === '' ? '' : String(values[f.column]);
          sel.addEventListener('change', () => { values[f.column] = sel.value === '' ? '' : vizData.coerce(sel.value, col.type); renderGrid(); told(); });
          items.push(sel);
        }
        if (cross) items.push(h('span', { class: 'dm-cross-filter' }, h('dm-badge', { text: t('dash.cross.active', { column: cross.label, value: String(vizData.labelOf(cross.value, cross.type)) }) }), basic.button({ label: t('dash.cross.clear'), icon: 'x', size: 'sm', variant: 'ghost', 'icon-only': true, onClick: () => { cross = null; picks++; renderFilters().catch((err) => D.require('ui/overlays').failed(null, err)); renderGrid(); told(); } })));
        if (items.length) items.push(basic.button({ title: t('tip.dash.clear'), label: t('dash.filter.clear'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => { cross = null; picks++; values = {}; renderFilters().then(renderGrid); told(); } }));
        replace(filterBar, items);
        filterBar.hidden = !items.length;
      }

      function renderGrid() {
        clearGrid();
        const seq = ++renderSeq;
        const cols = dash.columns || 2;
        if (!resolved.length) {
          gridEl.style.gridTemplateColumns = '';
          replace(gridEl, h('dm-empty-state', { icon: 'layout-grid', heading: dash.name || t('dash.title'), text: t('dash.empty') }));
          return;
        }
        gridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
        replace(gridEl, resolved.map(({ item, chart }, index) => {
          const holder = h('div', { class: 'dm-chart-preview' });
          const menu = /** @type {any} */ (h('dm-menu-button', { label: t('dash.item.more', { name: chart.name }), icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('dash.item.more', { name: chart.name }), 'data-dash-item': '' }));
          menu.items = () => [
            { id: 'open', label: t('viz.gallery.open'), icon: 'pencil', onSelect: () => options.onOpenChart(chart) },
            // One chart across below 760 px (shell.css): there is no width to change.
            ...(matchMedia('(max-width: 759px)').matches ? [] : [{ id: 'wider', label: t('dash.item.wider'), icon: 'columns-3', onSelect: () => { item.span = (item.span || 1) >= cols ? 1 : (item.span || 1) + 1; changed(); renderGrid(); } }]),
            { id: 'up', label: t('dash.item.up'), icon: 'arrow-up', disabled: index === 0, onSelect: () => move(index, -1) },
            { id: 'down', label: t('dash.item.down'), icon: 'arrow-down', disabled: index === resolved.length - 1, onSelect: () => move(index, 1) },
            { id: 'remove', label: t('dash.item.remove'), icon: 'x', onSelect: () => { dash.items.splice(index, 1); changed(); reload().then(renderHead); } },
          ];
          const card = h('article', { class: 'dm-gallery-card dm-card', style: { gridColumn: `span ${Math.min(item.span || 1, cols)}` } },
            h('div', { class: 'dm-gallery-head' },
              // The name opens the chart, and what builds the dashboard stands in the card's menu (F868 a, V2).
              h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-row' }, h('button', { type: 'button', class: 'dm-link dm-truncate dm-dash-open', title: chart.name, 'data-dash-open': '', text: chart.name, onclick: () => options.onOpenChart(chart) })), h('span', { class: 'dm-help dm-truncate', text: chart.datasetName || '' })), menu),
            narrowed(chart) ? null : h('p', { class: 'dm-help dm-small', 'data-dash-not-narrowed': '', text: t('dash.cross.without', { column: /** @type {any} */ (cross).label }) }),
            holder);
          // Code charts show their saved image; a Python chart with a plotly figure is drawn live by plotly.js.
          if (chart.kind === 'map') holder.style.height = '360px';
          if (chart.kind === 'python' && chart.python && chart.python.plotly) { holder.style.height = '360px'; D.require('viz/plotly').render(holder, chart.python.plotly).then((hd) => { if (seq === renderSeq) handles.push(hd); else hd.finalize(); }).catch((err) => replace(holder, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }))); }
          else if (D.require('viz/code-charts').isCode(chart.kind)) { const thumb = text.imageSource(chart.thumbnail); replace(holder, thumb ? h('img', { class: 'dm-gallery-thumb', src: thumb, alt: chart.name }) : h('p', { class: 'dm-help', text: t('dash.code.note') })); }
          else render.renderInto(chart, holder, { extraFilters: filtersFor(chart), marked: cross && cross.chartId === chart.id ? cross : undefined, onPick: pickedColumn(chart) ? (datum) => pick(chart, datum) : undefined }).then((hd) => { if (seq !== renderSeq) { hd.finalize(); return; } handles.push(hd); const cut = render.cutText(hd.info); if (cut) holder.after(h('p', { class: 'dm-help dm-small', 'data-cut': '', text: cut })); }).catch((err) => replace(holder, h('p', { class: render.isNotice(err) ? 'dm-help dm-small' : 'dm-error dm-small', text: String((err && err.message) || err) })));
          return card;
        }));
      }

      function move(index, delta) {
        const j = index + delta;
        if (j < 0 || j >= dash.items.length) return;
        const items = dash.items;
        [items[index], items[j]] = [items[j], items[index]];
        changed();
        reload();
      }

      async function addCharts() {
        const all = await charts.list();
        const have = new Set((dash.items || []).map((it) => it.chartId));
        const candidates = all.filter((c) => !have.has(c.id));
        if (!candidates.length) { overlays.toast.show(all.length ? t('dash.add.none.left') : t('dash.add.none'), { kind: 'info' }); return; }
        const chosen = new Set();
        const body = h('div', { class: 'dm-stack-sm' }, candidates.map((c) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: `${c.name} (${c.datasetName || t('viz.kind.badge.' + c.kind)})` }));
          sw.addEventListener('change', () => { if (sw.checked) chosen.add(c.id); else chosen.delete(c.id); });
          return sw;
        }));
        const ok = await overlays.dialog.open({ title: t('dash.add.title'), help: 'visualisera#dashboards', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('dash.add'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true || !chosen.size) return;
        for (const id of chosen) dash.items.push({ chartId: id, span: 1 });
        await changed(true);
        await reload();
        renderHead();
      }

      async function configureFilters() {
        if (!shared.length) { overlays.toast.show(t('dash.filters.none'), { kind: 'info' }); return; }
        const selected = new Set((dash.filters || []).map((f) => f.column));
        const body = h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help', text: t('dash.filters.help') }), shared.map((c) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: `${c.name} (${t('type.' + c.type)})` }));
          sw.checked = selected.has(c.name);
          sw.addEventListener('change', () => { if (sw.checked) selected.add(c.name); else selected.delete(c.name); });
          return sw;
        }));
        const ok = await overlays.dialog.open({ title: t('dash.filters.title'), help: 'visualisera#dashboards', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.ok'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return;
        dash.filters = shared.filter((c) => selected.has(c.name)).map((c) => ({ column: c.name }));
        values = Object.fromEntries(Object.entries(values).filter(([k]) => selected.has(k)));
        await changed(true);
        await renderFilters();
        renderGrid();
        renderHead();
      }

      async function exportAs(kind) {
        const toast = overlays.toast.show(t('common.loading'), { kind: 'info', timeout: 0 });
        try {
          const opts = { extraFilters: extraFilters().concat(crossFilter()), filtersLabel: t('dash.filters.label'), generatedText: t('dash.html.generated', { date: i18n.formatDateTime(new Date()) }) };
          if (kind === 'html') {
            const blob = await dashboards.toHtml(dash, opts);
            const name = files.safeName(dash.name || 'dashboard', 'html');
            files.download(blob, name);
            overlays.toast.show(t('dash.exported', { name }), { kind: 'ok' });
          } else {
            const res = await dashboards.toPptx(dash, opts);
            const name = files.safeName(dash.name || 'dashboard', 'pptx');
            files.download(res.blob, name);
            overlays.toast.show(t('viz.export.pptx.done', { name, n: res.count }), { kind: 'ok' });
          }
        } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); }
        finally { toast.remove(); }
      }

      async function shareJson() {
        const json = await dashboards.exportJson(dash);
        const name = files.safeName(dash.name || 'dashboard', 'dash.json');
        files.download(new Blob([json], { type: 'application/json' }), name);
        overlays.toast.show(t('dash.exported', { name }), { kind: 'ok' });
      }

      async function removeDash() {
        if (!(await overlays.dialog.confirm(t('dash.delete.confirm', { name: dash.name }), { okLabel: t('common.delete'), danger: true }))) return;
        forget(); await saving;
        if (dash.id) await dashboards.remove(dash.id);
        options.log(t('dash.deleted'), 'ok');
        options.onDeleted();
      }

      /**
       * The inspector's one part (ui/pane-sections, F589): the name, the description, the columns and the facts, without a heading; what a
       * dashboard is, is the tip of the facts (B-151).
       * @returns {Array<{id: string, content: any}>}
       */
      function inspector() {
        /** The shared filters, each with the value chosen in it, and what was clicked in a chart. */
        const filterWords = () => (dash.filters || []).map((f) => { const c = shared.find((x) => x.name === f.column); const v = values[f.column]; return ((c && c.label) || f.column) + (v === undefined || v === '' ? '' : ` = ${vizData.labelOf(v, c && c.type)}`); }).concat(crossText() || []).join(', ');
        const name = /** @type {any} */ (h('dm-input', { label: t('dash.new.prompt'), 'data-dash-name': '' }));
        name.value = dash.name || '';
        name.addEventListener('input', () => { showName(name.value.trim() || dash.name); });
        name.addEventListener('change', () => { dash.name = name.value.trim() || dash.name; showName(dash.name); changed(); });
        const desc = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('dash.description') }));
        desc.value = dash.description || '';
        desc.addEventListener('change', () => { dash.description = desc.value; changed(); });
        const cols = /** @type {any} */ (h('dm-select', { label: t('dash.columns') }));
        cols.options = [1, 2, 3].map((n) => ({ value: String(n), label: String(n) }));
        cols.value = String(dash.columns || 2);
        cols.addEventListener('change', () => { dash.columns = Number(cols.value); changed(); renderGrid(); });
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [
          { label: t('viz.saved'), value: String(resolved.length) },
          { label: t('dash.filters'), value: filterWords() || '–' },
          dash.updatedAt ? { label: t('common.updated'), value: i18n.formatDateTime(dash.updatedAt) } : null,
        ].filter(Boolean);
        kv.setAttribute('title', t('dash.inspector.help'));
        return [{ id: 'dashboard', content: [name, desc, cols, kv] }];
      }

      return {
        el, start, reload, destroy, inspector,
        get dashboard() { return dash; },
        setFilter(column, value) { values[column] = value; renderGrid(); },
        filters: () => extraFilters(),
        /** A click on a chart's mark, for the tests. */
        pick: (chart, datum) => pick(chart, datum),
        rendered: () => handles.length,
      };
    }
    return { create };
  });
})();
