// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Exportera": three tabs. Data: download a dataset as CSV (Swedish Excel profile or standard),
 * Excel, JSON or the SQLite file. Diagram: export saved charts, single or in batch. Dokument: generate
 * documents from templates in HTML, Word, PDF, Markdown or LaTeX, single or in batch. A `pendingDocument` in the store
 * ({templateId}, from ui/docs/document-panel.open) opens the Dokument tab with that template. The mode opens with what the data's
 * formats need; Diagram and Dokument load their groups of scripts when they are shown (P-3158).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/exportera', ['ui/base', 'io/export', 'viz/charts', 'ui/viz/plan-sheet-form', 'ui/pane-sections', 'ui/consent-way', 'ui/share/format-used', 'ui/share/table-losses'], (base, exporter, charts, _sheetForm, paneSections, consentWay, formatUsed, tableLosses) => {
    const { h, t, i18n, replace } = base;

    /** The groups of scripts of the tabs that draw or write documents. @type {Record<string, string>} */
    const TAB_GROUP = { charts: 'chart-file', documents: 'documents' };
    /** The formats most people ask for, first in the list of a table (P-2399). */
    const COMMON = ['xlsx', 'csv', 'pdf'];
    /** What is exported most, in order, per kind of dataset: its file, its sheets and its amounts first (X3, F868 a). The first FEW that can be written are buttons. */
    const OFTEN = { model: ['model-original', 'model-drawings', 'model-quantities-xlsx', 'model-pdf', 'model-svg'], plan: ['plan-xplan', 'plan-sheet', 'plan-detaljplan', 'plan-oversiktsplan', 'plan-delivery', 'geojson'], document: ['document-originals', 'document-text'], images: ['images-zip', 'images-sheet'] };
    const FEW = 4;
    /** The formats shown as buttons; none when the list is hardly longer. @param {string} kind @param {string} whole the kind's own file @param {any[]} available @returns {any[]} */
    function oftenOf(kind, whole, available) {
      const open = available.filter((f) => !f.unavailable); if (open.length <= FEW + 1) return [];
      const ids = Array.from(new Set([...(/** @type {any} */ (OFTEN)[kind] || []), whole, ...COMMON, 'json']));
      return ids.map((id) => open.find((f) => f.id === id)).filter(Boolean).slice(0, FEW);
    }
    /** Endings that are a file's, beside those of the formats. */
    const ENDINGS = ['tsv', 'htm', 'html', 'tiff', 'jpg', 'jpeg', 'png', 'md', 'jsonld', 'ttl', 'r', 'py', 'sql', 'bcf', 'bcfzip', 'ifczip', 'gltf', 'obj', 'db', 'sqlite3', 'geojsonl', 'ndjson', 'jsonl', 'log', 'dat'];
    /** The name as typed, with the format's extension when it has none, so that the file opens in its program; "Plan.nord" has none. @param {string} name @param {string} ext */
    function withExtension(name, ext) {
      const end = (/\.([a-z0-9]+)$/i.exec(name) || ['', ''])[1].toLowerCase();
      if (!name) return undefined;
      return end && (ENDINGS.includes(end) || exporter.FORMATS.concat([{ ext }]).some((f) => String(f.ext || '').split('.').includes(end))) ? name : `${name.replace(/\.+$/, '')}.${ext}`;
    }
    /** The name as typed for one format, with another format's ending when it is changed: what was written stays. @param {string} name @param {string} was @param {string} ext */
    function renamed(name, was, ext) {
      const typed = String(name || '').trim(); if (!typed) return '';
      const bare = typed.toLowerCase().endsWith('.' + was) ? typed.slice(0, -was.length - 1) : withExtension(typed, ext) === typed ? typed.replace(/\.[^.]+$/, '') : typed;
      return withExtension(bare, ext) || '';
    }
    function createMode(ctx) {
      const { ui, services, store, shell } = ctx;
      let slots = null; let unsubscribe = null; let unsubCharts = null;
      /** The inspector as sections (ui/pane-sections, B-154): one part alone without a heading, several that fold. */
      /** Whether the inspector has been closed for having nothing of its own (N2), null before the first page. @type {boolean|null} */ let rests = null;
      /** @param {any[]} sections @param {boolean} [own] they say what stands nowhere else; one line, or the facts the tree has, do not: the column is closed meanwhile, unless the person has turned it on */
      const inspect = (sections, own = false) => { paneSections.render(slots.right, 'pane.right.exportera', sections); if (sections.length && rests !== !own) { rests = !own; shell.restInspector(rests); } };
      const form = { format: 'xlsx', profile: 'excel-sv', filename: '', nameFor: '', personal: { choice: 'keep' } };
      let chartList = []; /** Null until they have been read. @type {any[]|null} */ let dashList = null; let unsubDash = null; /** The group of scripts a tab waits for. */ let waiting = '';
      let tab = 'data';
      let docPanel = null; /** The template to choose when the generator is there. @type {string|null} */ let wanted = null;
      /** The plan sheet's choices and preview (ui/viz/plan-sheet-form), kept while the same plan and format are shown. */
      let sheet = null;
      /** What a file of shapes leaves out (ui/share/shape-losses), kept while the dataset and the format are the same: the form may be drawn again while the file is written. @type {{key: string, made: any}|null} */ let lost = null;

      function activate(s) {
        slots = s;
        unsubscribe = store.subscribe((state, changed) => { if (changed.includes('pendingDocument') && state.pendingDocument) { takeDocument(); render(); return; } if (changed.includes('openExport') && state.openExport) { takeExport(); render(); return; } if (changed.includes('datasets') || changed.includes('selectedId')) { render(); } });
        unsubCharts = charts.subscribe(() => charts.list().then((l) => { chartList = l; if (tab === 'charts') render(); }));
        if (D.groups.loaded('draw')) watchDashboards();
        charts.list().then((l) => { chartList = l; if (tab === 'charts') render(); });
        takeDocument(); takeExport();
        render();
      }
      /** The dashboards, read and then followed while the mode is open. */
      function watchDashboards() {
        if (unsubDash) return;
        D.ensure(['draw'], () => {
          const dashboards = D.require('viz/dashboards'); const take = () => dashboards.list().then((l) => { dashList = l; }, (err) => { D.log('exportera', err); dashList = dashList || []; }).then(() => { if (tab === 'charts') render(); });
          if (!slots) return;
          unsubDash = dashboards.subscribe(take); take();
        }).catch((err) => D.log('exportera', err));
      }
      /** Whether the tab shown still waits for its scripts; it is drawn when they have come. */
      function waits() {
        const group = TAB_GROUP[tab]; const asked = tab;
        if (!group || D.groups.loaded(group)) return false;
        // Redrawn until they are there: the tab is asked for once, whatever draws the mode again meanwhile.
        if (waiting === group) return true;
        waiting = group;
        D.ensure([group], () => { waiting = ''; if (tab === asked) render(); }).catch((err) => { waiting = ''; shell.partFailed(err); if (tab === asked) { tab = 'data'; render(); } });
        return true;
      }
      /** The template another mode asked for: the Dokument tab with it chosen. */
      function takeDocument() {
        const pending = store.get().pendingDocument;
        if (!pending) return;
        store.set({ pendingDocument: null });
        tab = 'documents'; wanted = pending.templateId;
      }
      /** The format another mode asked for, for the dataset it named: the Data tab with it chosen (G677). */
      function takeExport() {
        const asked = store.get().openExport; if (!asked) return;
        store.set(Object.assign({ openExport: null }, asked.datasetId && asked.datasetId !== store.get().selectedId ? { selectedId: asked.datasetId } : {}));
        const ds = (store.get().datasets || []).find((/** @type {any} */ d) => d.id === asked.datasetId); if (!ds) return;
        tab = 'data'; form.kindFor = ds.kind; form.format = asked.format; form.filename = '';
      }
      function deactivate() { slots = null; rests = null; shell.restInspector(false); if (unsubscribe) unsubscribe(); if (unsubCharts) unsubCharts(); if (unsubDash) unsubDash(); unsubDash = null; if (docPanel) { docPanel.destroy(); docPanel = null; } dropSheet(); lost = null; }
      function dropSheet() { if (sheet) { sheet.form.dispose(); sheet = null; } }

      function tabs() {
        const el = /** @type {any} */ (h('dm-tabs'));
        el.tabs = [{ id: 'data', label: t('doc.tab.data'), icon: 'table' }, { id: 'charts', label: t('doc.tab.charts'), icon: 'chart-column' }, { id: 'documents', label: t('doc.tab.documents'), icon: 'file-text' }];
        el.active = tab;
        el.addEventListener('dm-change', (e) => { tab = /** @type {any} */ (e).detail.id; render(); });
        return el;
      }

      function render() {
        if (!slots) return;
        const state = store.get();
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }) });
        const ds = state.datasets.find((d) => d.id === state.selectedId);
        const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('file-output', 20), t('export.title'), ' ', ds ? h('dm-badge', { kind: 'accent', text: ds.name }) : null));
        const loading = waits(); if (tab === 'charts' && !loading) watchDashboards();
        if (loading || (tab === 'charts' && !dashList)) {
          replace(slots.center, head, tabs(), h('p', { class: 'dm-help', role: 'status', text: t('common.loading') })); inspect([]); return;
        }
        if (tab === 'charts') {
          replace(slots.center, head, tabs(), chartsCard());
          inspect([{ id: 'hint', content: paneSections.hint(t('export.charts.right'), t('export.charts.help')) }]);
          return;
        }
        if (tab === 'documents') {
          // Loaded already, so it is made at once (waits above).
          D.ensure(['documents'], () => { if (!docPanel) docPanel = D.require('ui/docs/document-panel').create(ctx, { onEdit: () => inspectDocument() }); });
          if (wanted) { const id = wanted; wanted = null; docPanel.choose(id); }
          replace(slots.center, head, tabs(), D.require('ui/share/unapproved-note').create(ctx, ds, undefined, { answer: true }), docPanel.el);
          docPanel.render();
          inspectDocument();
          return;
        }
        if (!ds) {
          replace(slots.center, head, tabs(), h('dm-empty-state', { icon: 'file-output', heading: t('export.title'), text: state.datasets.length ? t('shell.select.dataset') : t('shell.no.datasets.hint') },
            state.datasets.length ? null : ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => shell.activate('inhamta') })));
          inspect([{ id: 'hint', content: paneSections.hint(t('mode.exportera.desc')) }]);
          return;
        }
        replace(slots.center, head, tabs(), dataForm(ds));
        inspect([{ id: 'facts', content: factsOf(ds) }]);
      }
      /** The dataset's rows, columns and size. @param {any} ds */
      function factsOf(ds) {
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('datasets.rows'), value: i18n.formatNumber(ds.rowCount || 0) }, { label: t('datasets.columns'), value: String(ds.columnCount || 0) }, { label: t('common.size'), value: i18n.formatBytes(ds.byteSize || 0) }];
        return kv;
      }
      /** Beside a document: how a template is written while it is open (E1), else the dataset's facts. */
      function inspectDocument() {
        if (!slots || !docPanel) return; const help = docPanel.helpSections(); const st = store.get(); const ds = st.datasets.find((/** @type {any} */ d) => d.id === st.selectedId);
        inspect(help.length ? help : [ds ? { id: 'facts', content: factsOf(ds) } : { id: 'hint', content: paneSections.hint(t('mode.exportera.desc')) }], help.length > 0);
      }

      /** Saved charts with export and batch actions. */
      function chartsCard() {
        // Every kind exports headless now; R and Python charts run their script in the engine.
        const exportable = chartList;
        return h('div', { class: 'dm-stack' },
          h('div', { class: 'dm-card dm-stack' },
            h('div', { class: 'dm-row' }, h('h3', { class: 'dm-grow', text: t('export.charts.saved') }), exportable.length ? ui.button({ label: t('viz.export.pptx.all'), title: t('tip.pptx.all'), icon: 'file-output', size: 'sm', onClick: () => allChartsPptx(exportable) }) : null),
            chartList.length ? h('div', { class: 'dm-list' }, chartList.map((c) => h('div', { class: 'dm-list-item dm-list-item-static' },
              ui.icon(c.kind === 'r' ? 'terminal' : c.kind === 'python' ? 'code' : c.kind === 'map' ? 'map' : 'chart-column', 16),
              h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: c.name }), h('span', { class: 'dm-list-sub dm-truncate', text: [t('viz.kind.badge.' + c.kind), c.datasetName].filter(Boolean).join(' · ') })),
              h('span', { class: 'dm-row' },
                ui.button({ title: t('tip.chart.export'), label: t('viz.export'), icon: 'file-output', size: 'sm', onClick: () => D.ensure(['chart-file'], () => D.require('ui/viz/export-dialog').exportChart(c)) }),
                ui.button({ label: t('viz.batch'), title: t('viz.batch.tool.hint'), icon: 'layers', size: 'sm', onClick: () => D.ensure(['chart-file'], () => D.require('ui/viz/export-dialog').batchChart(c)) })))))
              : h('p', { class: 'dm-help', text: t('export.charts.none') })),
          h('div', { class: 'dm-card dm-stack' },
            h('h3', { text: t('export.dashboards') }),
            dashList.length ? h('div', { class: 'dm-list' }, dashList.map((d) => h('div', { class: 'dm-list-item dm-list-item-static' },
              ui.icon('layout-grid', 16),
              h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: d.name }), h('span', { class: 'dm-list-sub dm-truncate', text: t('viz.count', { n: (d.items || []).length }) })),
              h('span', { class: 'dm-row' },
                ui.button({ label: t('dash.export.html'), title: t('dash.export.html.hint'), icon: 'file-text', size: 'sm', onClick: () => dashExport(d, 'html') }),
                ui.button({ label: t('dash.export.pptx'), title: t('dash.export.pptx.hint'), icon: 'file-output', size: 'sm', onClick: () => dashExport(d, 'pptx') })))))
              : h('p', { class: 'dm-help', text: t('export.dashboards.none') })));
      }

      async function allChartsPptx(list) {
        const toast = ui.toast.show(t('common.loading'), { kind: 'info', timeout: 0 });
        try {
          const res = await (await D.ensure(['draw'], () => D.require('viz/pptx'))).fromCharts(list, { title: t('export.charts.saved'), subtitle: t('dash.html.generated', { date: i18n.formatDateTime(new Date()) }) });
          const name = services.files.safeName('dataspatium-diagram', 'pptx');
          services.files.download(res.blob, name);
          shell.log(t('viz.export.pptx.done', { name, n: res.count }), 'ok'); ui.toast.show(t('viz.export.pptx.done', { name, n: res.count }), { kind: 'ok' });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); }
        finally { toast.remove(); }
      }

      async function dashExport(d, kind) {
        const toast = ui.toast.show(t('common.loading'), { kind: 'info', timeout: 0 });
        try {
          const dashboards = await D.ensure(['draw'], () => D.require('viz/dashboards')); const opts = { filtersLabel: t('dash.filters.label'), generatedText: t('dash.html.generated', { date: i18n.formatDateTime(new Date()) }) };
          if (kind === 'html') {
            const blob = await dashboards.toHtml(d, opts);
            const name = services.files.safeName(d.name || 'dashboard', 'html');
            services.files.download(blob, name); ui.toast.show(t('dash.exported', { name }), { kind: 'ok' });
          } else {
            const res = await dashboards.toPptx(d, opts);
            const name = services.files.safeName(d.name || 'dashboard', 'pptx');
            services.files.download(res.blob, name); ui.toast.show(t('viz.export.pptx.done', { name, n: res.count }), { kind: 'ok' });
          }
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); }
        finally { toast.remove(); }
      }

      /** The selection's file, which knows its dataset by id, cleaned as a model file of its own in the copy. @param {any} ds @param {any} tr @param {any} options */
      async function cleanedPart(ds, tr, options) {
        const part = await services.exporter.exportDataset(ds.id, 'model-selection', options);
        return D.require('data/share-scan').exportCopy(ds, 'model-original', tr, Object.assign({}, options, { model: { bytes: new Uint8Array(await part.blob.arrayBuffer()), name: part.filename } }));
      }
      /** What the chosen format lacks in the model, with the way to give it (E6). @param {any} ds @param {any} fmt */
      function lacking(ds, fmt) {
        if (!fmt.lacks) return null; const place = fmt.lacks !== 'planned'; const height = fmt.lacks === 'raised';
        const go = () => { if (place) { D.require('data/open-in').open(ctx, ds.id, { [height ? 'openModelPlace' : 'openModelGeoref']: { datasetId: ds.id } }); return; } store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'control-plan' } }); shell.activate('kontrollera'); };
        return h('div', { class: 'dm-row-wrap', 'data-export-lacks': fmt.lacks }, h('span', { class: 'dm-help dm-small', text: t('export.lacks.' + fmt.lacks) }), ui.button({ label: t(height ? 'export.lacks.raised.go' : place ? 'place.button' : 'export.lacks.planned.go'), title: t(place ? 'sitemodel.place.tip' : 'export.lacks.planned.tip'), icon: place ? 'map-pin' : 'square-check', size: 'sm', onClick: go }));
      }
      function dataForm(ds) {
        // A name typed belongs to the dataset it was typed for.
        if (form.nameFor !== ds.id) { form.nameFor = ds.id; form.filename = ''; form.personal = { choice: 'keep' }; form.scope = ''; }
        // Whether GeoJSON can be written takes a look at the data, so the form draws again when the answer is in.
        const factsKey = ds.id + ':' + ds.updatedAt;
        if (form.factsFor !== factsKey) {
          form.factsFor = factsKey; form.facts = {};
          const learn = (/** @type {any} */ facts) => { if (form.factsFor === factsKey && Object.keys(facts).length) { Object.assign(form.facts, facts); render(); } };
          exporter.geometrySource(ds.id).then((source) => learn({ geometry: !!source })).catch((err) => D.log('export', 'geometry', err));
          exporter.modelFacts(ds).then(learn).catch((err) => D.log('export', 'model', err));
        }
        const selectionNow = D.require('data/selection').get();
        const selected = selectionNow && selectionNow.datasetId === ds.id ? selectionNow : null;
        const all = exporter.formatsFor(ds, Object.assign({ selection: !!selected }, form.facts));
        // A dataset that is more than a table is first offered whole; the format chosen then stays while the kind is the same.
        const grouped = D.require('data/kinds').isCollection(ds);
        // A table without places is not offered the map's formats: Ctrl+K says what they need (P-2399, E4).
        const without = !grouped && all.some((f) => f.places && f.unavailable); const available = without ? all.filter((f) => !(f.places && f.unavailable)) : all;
        if (grouped) available.sort((a, b) => Number(!!b.kind) - Number(!!a.kind));
        // The first time what the kind is best kept in, then the format its last file was made in (E3).
        const xplan = all.some((f) => f.id === 'plan-xplan' && !f.unavailable); const slag = xplan ? 'plan-xplan' : ds.kind || 'table';
        if (form.kindFor !== ds.kind) { form.kindFor = ds.kind; const first = xplan ? 'plan-xplan' : grouped ? D.require('data/kinds').of(ds).wholeFormat || '' : 'xlsx'; const used = formatUsed.get(slag); form.format = available.some((f) => f.id === used && !f.unavailable) ? used : first; }
        if (!available.some((f) => f.id === form.format && !f.unavailable)) form.format = (available.find((f) => !f.unavailable) || available[0]).id;
        const fmt = available.find((f) => f.id === form.format) || available[0];
        const formatSel = /** @type {any} */ (h('dm-select', { label: t('export.format') }));
        const kindsMod = D.require('data/kinds');
        // A dataset that is more than a table says plainly which formats carry all of it.
        formatSel.options = available.map((f) => ({ value: f.id, label: f.unavailable || f.lacks ? `${t(f.key)}: ${t(f.unavailable || 'export.needs.' + f.lacks)}` : t(f.key), disabled: !!f.unavailable, group: t(grouped ? (f.kind ? 'export.group.whole' : 'export.group.table') : COMMON.includes(f.id) ? 'export.group.common' : 'export.group.more') }));
        formatSel.value = form.format;
        formatSel.addEventListener('change', () => { form.format = formatSel.value; form.filename = renamed(form.filename, fmt.ext, (available.find((f) => f.id === form.format) || fmt).ext); render(); });
        // The most used as buttons; every format stays in the list, under Fler alternativ, which is open when the one chosen is not among the buttons.
        const often = oftenOf(ds.kind || 'table', grouped ? kindsMod.of(ds).wholeFormat || '' : '', available); const among = often.some((f) => f.id === form.format);
        const buttons = often.length ? h('div', { class: 'dm-stack-sm' }, h('span', { class: 'dm-label', text: t('export.format') }), h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('export.format') }, often.map((f) => ui.button({ label: t(f.key), title: t('export.often.tip', { format: t(f.key) }), size: 'sm', pressed: String(f.id === form.format), 'data-format': f.id,
          onClick: () => { form.format = f.id; form.filename = renamed(form.filename, fmt.ext, f.ext); render(); const again = slots && slots.center.querySelector(`[data-format="${f.id}"] button`); if (again) /** @type {HTMLElement} */ (again).focus({ preventScroll: true }); } })))) : null;
        const more = often.length ? h('dm-collapsible', { heading: t('common.more'), closed: among && !form.moreOpen ? '' : null, 'data-format-more': '' }, h('div', { class: 'dm-form-grid' }, formatSel)) : null;
        if (more) more.addEventListener('dm-toggle', (/** @type {any} */ e) => { if (e.target === more) form.moreOpen = e.detail.open && among; });
        const profileSel = /** @type {any} */ (h('dm-select', { label: t('export.profile') }));
        profileSel.options = [{ value: 'excel-sv', label: t('export.csv.excel') }, { value: 'standard', label: t('export.csv.standard') }];
        profileSel.value = form.profile;
        profileSel.addEventListener('change', () => { form.profile = profileSel.value; });
        const filename = /** @type {any} */ (h('dm-input', { label: t('export.filename'), value: form.filename || services.files.safeName(fmt.selection ? t('export.selection.name', { name: ds.name }) : exporter.nameOf(fmt, ds.name), fmt.ext) }));
        filename.addEventListener('input', () => { form.filename = filename.value; });
        // The selection, when there is one here: everything or only that. A model's IFC file is whole, or its own format's part, and
        // a format that cannot hold a part says so below (P-643).
        // What Bearbeta's 3D view shows, when that is a part of the model (data/shown, P-431).
        const shownNow = ds.kind === 'model' ? D.require('data/shown').get(ds.id) : null;
        const scopeSel = (selected || shownNow) && exporter.takesSelection(fmt, ds) ? /** @type {any} */ (h('dm-select', { label: t('export.scope') })) : null;
        if (scopeSel) { scopeSel.options = [selected ? { value: 'selection', label: t('selection.option', { n: i18n.formatNumber(selected.rowids.length) }) } : null, shownNow ? { value: 'visible', label: t('export.scope.visible') } : null, { value: 'all', label: t('export.scope.all') }].filter(Boolean);
          // What was chosen stays when the format is changed, until something else is selected.
          if (form.scopeOf !== selected) { form.scopeOf = selected; form.scope = ''; }
          scopeSel.value = form.scope && scopeSel.options.some((o) => o.value === form.scope) ? form.scope : selected ? 'selection' : 'all'; scopeSel.addEventListener('change', () => { form.scope = scopeSel.value; left.update(); }); }
        // What the file leaves out comes first, before it is made (E4).
        const left = tableLosses.create(ds, fmt, () => (scopeSel && scopeSel.value === 'selection' && selected ? selected.rowids : null));
        // A detailed plan's sheet: paper, scale, status and date, with a preview (PLAN 26 f).
        const isSheet = /^plan-sheet/.test(form.format) && (ds.plan || {}).slag !== 'oversiktsplan';
        const sheetKey = ds.id + ':' + ds.updatedAt;
        if (!isSheet || (sheet && sheet.key !== sheetKey)) dropSheet();
        if (isSheet && !sheet) { const choice = {}; sheet = { key: sheetKey, choice, form: D.require('ui/viz/plan-sheet-form').create(ds.id, choice) }; }
        // A DXF file: its unit, and for places the columns of its layers and texts (P-455).
        const dxfUi = D.require('ui/share/dxf-choices');
        if (!dxfUi.has(form.format)) form.dxf = null;
        else if (!form.dxf || form.dxf.key !== dxfUi.keyOf(ds, form.format)) form.dxf = dxfUi.exportFields(ds, form.format, form.dxf && form.dxf.key.startsWith(ds.id + '|' + form.format + '|') ? form.dxf.state : {});
        // A model's shapes: the unit and the axis (P-431), kept between the formats.
        const meshUi = D.require('ui/share/mesh-choices'); const mesh = meshUi.has(form.format) ? (form.mesh = form.mesh || {}) : null;
        const lostKey = ds.id + ':' + ds.updatedAt + ':' + form.format;
        if (!mesh) lost = null; else if (!lost || lost.key !== lostKey) lost = { key: lostKey, made: D.require('ui/share/shape-losses').create(ctx, ds, form.format) };
        const losses = lost ? lost.made : null;
        // A model's drawings may take a while, and can be stopped (data/hidden-lines).
        // What the export told of its file stays under the button, as a long text is gone with the toast. The form may be drawn again
        // while the file is written, so the text is kept with the form and put in the line that is shown.
        const stopBtn = ui.button({ label: t('common.cancel'), icon: 'x', title: t('drawing.form.cancel.tip'), 'data-export-cancel': '', onClick: () => { if (form.job && form.job.work) form.job.work.abort(); } });
        const saidKey = `${ds.id}:${services.datasets.changedAt(ds)}:${form.format}`; const saidNow = form.said && form.said.key === saidKey ? form.said.note : '';
        const said = h('p', { class: 'dm-help dm-small', role: 'status', 'data-export-said': saidKey, hidden: !saidNow, text: saidNow });
        // An internet access that was refused is answered anew here (J139): the error stays with its button, also when the form is drawn again.
        const wayOf = (denied) => (denied && denied.key === saidKey ? [h('span', { class: 'dm-error dm-small', text: denied.text }), consentWay.button(denied.text, () => form.run())] : []);
        const way = h('div', { class: 'dm-row-wrap', 'data-export-denied': saidKey }, ...wayOf(form.denied));
        const tellDenied = (denied) => { form.denied = denied; const now = slots && slots.center.querySelector('[data-export-denied]'); if (now && now.getAttribute('data-export-denied') === saidKey) replace(now, ...wayOf(denied)); };
        const run = async () => {
          // The format as it was asked for: another may be chosen while the file is made, and the file is still the one asked for.
          const format = fmt.id; const work = /^model-drawings(-svg|-dxf)?$/.test(format) ? new AbortController() : null; const job = form.job = { key: saidKey, work };
          runBtn.loading = true; stopBtn.hidden = !work; tellDenied(null);
          try {
            const options = format === 'csv' ? (form.profile === 'excel-sv' ? { delimiter: ';', decimal: 'comma', bom: true } : { delimiter: ',', decimal: 'point', bom: false }) : {};
            const onlySelected = scopeSel && scopeSel.value === 'selection' && selected ? { only: selected.rowids } : scopeSel && scopeSel.value === 'visible' ? { only: await D.require('data/shown').rowids(ds.id) } : null;
            if (onlySelected && !onlySelected.only.length) throw Object.assign(new Error(t('export.scope.visible.none')), { told: true });
            const exportOptions = Object.assign(options, isSheet && sheet ? sheet.choice : {}, form.dxf ? form.dxf.state : {}, mesh || {}, format === 'model-storeys' ? { leaveStoreys: D.require('ui/share/storey-list').leaving(ds) } : format === 'model-bip' ? D.require('ui/share/bip-note').options(ds) : format === 'model-landxml' ? D.require('ui/share/landxml-list').options(ds) : {}, { filename: withExtension(filename.value.trim(), fmt.ext) }, work ? { signal: work.signal } : {});
            // The personal data the card names, replaced or taken out in the copy when the person has chosen it (K32).
            const cleaned = await D.require('ui/share/personal-note').transform(ds, fmt, form.personal.choice);
            if (cleaned) exportOptions.filename = await D.require('data/share-scan').inWords(ds, cleaned, exportOptions.filename);
            const { blob, filename: name, note } = cleaned && fmt.selection ? await cleanedPart(ds, cleaned, exportOptions) : onlySelected || cleaned ? await D.require('data/share-scan').exportCopy(ds, format, Object.assign({}, cleaned, onlySelected), exportOptions) : await services.exporter.exportDataset(ds.id, format, exportOptions);
            services.files.download(blob, name); if (!fmt.selection) formatUsed.set(slag, format);
            store.set({ lastExport: { at: Date.now(), datasetId: ds.id } });
            shell.log(t('export.done', { name }) + ` (${i18n.formatBytes(blob.size)})`, 'ok');
            ui.toast.show(t('export.done', { name }), { kind: 'ok' });
            if (losses && !onlySelected) losses.written().catch((err) => D.log('exportera', err));
            const fresh = note && note !== left.told() ? note : ''; form.said = { key: saidKey, note: fresh };
            const line = slots && /** @type {HTMLElement|null} */ (slots.center.querySelector('[data-export-said]'));
            if (line && line.getAttribute('data-export-said') === saidKey) { line.textContent = fresh; line.hidden = !fresh; }
            if (note) shell.log(note, 'warn');
            if (fresh && !(line && !line.hidden)) { ui.toast.show(note, { kind: 'warn', timeout: 12000 }); }
          } catch (err) {
            const message = String((err && err.message) || err);
            if (err && err.name === 'AbortError') { shell.log(message, 'info'); ui.toast.show(message, { kind: 'info' }); }
            // An error the person can mend says itself what is lacking (`told`); any other says that something went wrong.
            else { if (consentWay.refused(err)) tellDenied({ key: saidKey, text: message }); shell.log(message, 'error'); ui.toast.show(err && err.told ? message : t('common.error') + ': ' + message, { kind: 'error' }); }
          }
          // The form may have been drawn again meanwhile: the buttons that are there now are let go.
          runBtn.loading = false; stopBtn.hidden = true; if (form.job !== job) return; form.job = null;
          const now = slots && slots.center.querySelector(`[data-export-run="${CSS.escape(saidKey)}"]`); if (now) { /** @type {any} */ (now).loading = false; slots.center.querySelector('[data-export-cancel]').hidden = true; }
        };
        form.run = run;
        const runBtn = ui.button({ title: t('tip.export.run'), label: t('export.run'), icon: 'download', variant: 'primary', 'data-course': 'export', 'data-export-run': saidKey, disabled: !!fmt.lacks, onClick: run });
        const mine = form.job && form.job.key === saidKey ? form.job : null; runBtn.loading = !!mine; stopBtn.hidden = !(mine && mine.work);
        return h('div', { class: 'dm-card dm-stack' },
          buttons, more,
          h('div', { class: 'dm-form-grid' }, often.length ? null : formatSel, scopeSel, form.format === 'csv' ? profileSel : null, filename),
          lacking(ds, fmt),
          left.el,
          // The steps in Rita that are not approved are not in the file (P-3182).
          D.require('ui/share/unapproved-note').create(ctx, ds),
          fmt.selection ? h('p', { class: 'dm-help dm-small', 'data-model-part': '', text: t(selected && selected.rowids.length === 1 ? 'export.selection.hint.one' : 'export.selection.hint', { n: i18n.formatNumber(selected ? selected.rowids.length : 0) }) }) : null,
          selected && !scopeSel && !fmt.selection ? h('p', { class: 'dm-help dm-small', 'data-export-whole': '', text: t('export.scope.whole') }) : null,
          fmt.viaR ? h('p', { class: 'dm-help dm-small', text: t('export.viaR.hint') }) : null,
          // A model under a share-alike licence (the BIM4LCA sample models): the copy goes on under the same licence, with the credit.
          ds.source && ds.source.shareAlike ? h('p', { class: 'dm-warn dm-small', 'data-share-alike': '', text: t('license.sharealike', { name: ds.name, license: String(ds.source.license || ''), attribution: String(ds.source.attribution || ds.source.publisher || '') }) }) : null,
          services.exporter.creditNote(ds, form.format) ? h('p', { class: 'dm-help dm-small', 'data-export-credit': '', text: services.exporter.creditNote(ds, form.format) }) : null,
          isSheet && sheet ? sheet.form.el : null,
          form.dxf ? form.dxf.el : null,
          form.format === 'model-drawings-bonsai' ? D.require('ui/share/bonsai-note').create(ds) : null,
          /^model-view-/.test(form.format) ? h('p', { class: 'dm-help dm-small', 'data-view-note': form.format, text: t('export.view.about.' + form.format.slice(11)) }) : null,
          form.format === 'dcat' ? D.require('ui/share/portal-note').create(ctx, ds) : null,
          form.format === 'model-bip' ? D.require('ui/share/bip-note').create(ds) : null,
          mesh ? meshUi.fields(form.format, mesh) : null,
          losses ? losses.el : null,
          form.format === 'model-storeys' ? D.require('ui/share/storey-list').create(ds) : null,
          form.format === 'model-landxml' ? D.require('ui/share/landxml-list').create(ds) : null,
          // An IFC file whose georeference a step can put right (B-201), with the way there.
          fmt.kind === 'model' && fmt.ext === 'ifc' ? D.require('ui/share/georef-note').create(ctx, ds) : null,
          // The pictures on its surfaces that are files of their own: left out of the IFC file, with it in the ZIP.
          fmt.kind === 'model' && /^ifc(zip)?$/.test(fmt.ext) ? D.require('ui/share/picture-note').create(ds, fmt.ext === 'ifczip') : null,
          D.require('ui/share/file-note').FORMATS.includes(form.format) ? D.require('ui/share/file-note').create(ds) : null,
          D.require('ui/share/personal-note').create(ds, fmt, form.personal),
          h('div', { class: 'dm-row' }, runBtn, stopBtn), way, said);
      }

      // Command palette: export the selected dataset.
      if (ctx.palette) {
        ctx.palette.register(() => {
          const state = store.get();
          const ds = state.datasets.find((d) => d.id === state.selectedId);
          return !ds ? [{ id: 'export:data', label: t('palette.export.any'), off: t('palette.off.dataset'), group: t('palette.group.export'), icon: 'file-output' }] : [{ id: 'export:data', label: t('palette.export.data', { name: ds.name }), group: t('palette.group.export'), icon: 'file-output', run: () => { tab = 'data'; shell.activate('exportera'); } }];
        });
      }

      // Command palette: every format of the dataset chosen, and every template of Dokument (B-439).
      if (ctx.palette) {
        const lead = t('export.palette', { format: '' });
        const command = (/** @type {any} */ f, /** @type {any} */ ds) => ({ id: 'export:format:' + f.id, label: t('export.palette', { format: t(f.key) }), lead, group: t('palette.group.export'), icon: 'file-output', keywords: [t('mode.exportera'), f.ext], place: f.kind ? 98 : 99, hint: ds ? ds.name : '', off: !ds ? t('palette.off.dataset') : f.unavailable ? t(f.unavailable) : '',
          run: () => { store.set({ openExport: { datasetId: ds.id, format: f.id } }); return shell.activate('exportera'); } });
        ctx.palette.register(async () => {
          const state = store.get(); const ds = state.datasets.find((d) => d.id === state.selectedId);
          if (!ds) return exporter.FORMATS.filter((f) => !f.kind && !f.issues && !f.from && !f.has && !f.land).map((f) => command(f, null));
          const chosen = D.require('data/selection').get();
          const places = await exporter.geometrySource(ds.id).catch(() => null);
          return exporter.formatsFor(ds, { selection: !!(chosen && chosen.datasetId === ds.id), geometry: !!places }).map((f) => command(f, ds));
        });
        ctx.palette.register(async () => {
          const list = await D.ensure(['docgen'], () => D.require('docgen/documents')).then((d) => d.list()); const head = t('doc.palette', { name: '' });
          return list.map((/** @type {any} */ d) => ({ id: 'document:' + d.id, label: t('doc.palette', { name: d.name }), lead: head, hint: d.description || '', group: t('doc.tab.documents'), icon: 'file-text', keywords: [t('mode.exportera'), t('doc.template')], run: () => { store.set({ pendingDocument: { templateId: d.id } }); return shell.activate('exportera'); } }));
        });
      }

      return { id: 'exportera', activate, deactivate };
    }
    return { createMode, withExtension };
  });
})();
