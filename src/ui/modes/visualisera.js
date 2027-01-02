// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Visualisera": Vega-Lite builder, D3 templates and R scripts with live preview, saved charts
 * (shareable viz files), export to SVG/PNG/PDF, batch generation per group and a gallery/panel view. A chart is shown as the other
 * views (F586 a): the head with its name and Spara, what is done with it in the view bar, its name and table in the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/visualisera', ['ui/base', 'ui/viz/vega-controls', 'ui/viz/d3-controls', 'ui/viz/r-panel', 'ui/viz/python-panel', 'ui/viz/map-panel', 'ui/viz/graph-chart-panel', 'ui/viz/model-chart-panel', 'ui/viz/gallery', 'ui/viz/export-dialog', 'viz/charts', 'viz/render', 'viz/vega-builder', 'viz/leaflet', 'platform/files', 'ui/theme', 'ui/viz/dashboard-view', 'viz/dashboards', 'viz/model-dashboard', 'ui/pane-sections', 'ui/view-bar'],
    (base, vegaControls, d3Controls, rPanel, pyPanel, mapPanel, graphChartPanel, modelChartPanel, galleryMod, exportDialog, charts, vizRender, builder, leaflet, files, uiTheme, dashboardView, dashboards, modelDash, paneSections, viewBar) => {
      /** Charts drawn by code (R, Python) have their own panel instead of the controls and the live preview. */
      const isCode = (kind) => kind === 'r' || kind === 'python';
      /** Kinds with a panel of their own (code charts and maps); the others use the builder controls and the preview. */
      const isPanel = (kind) => isCode(kind) || kind === 'map' || kind === 'graph' || kind === 'model';
      const kindIcon = (kind) => (kind === 'r' ? 'terminal' : kind === 'python' ? 'code' : kind === 'd3' ? 'trending-up' : kind === 'map' ? 'map' : kind === 'graph' ? 'share-2' : kind === 'model' ? 'box' : 'chart-column');
      const { h, t, i18n, replace } = base;

      function createMode(ctx) {
        const { ui, services, store, shell } = ctx;
        let slots = null; let unsubStore = null; let unsubCharts = null; let unsubTheme = null;
        let view = 'gallery';
        let chart = null; /** The chart as it was read or saved last, which says what has been changed here (P-2090). @type {any} */ let chartBase = null; let dirty = false; let columns = [];
        /** The chart is saved by itself once something in it has been changed (V3): the timer, the save going on, what it was after the last save, and what Ångra goes back to. */
        let keepTimer = 0; let keeping = Promise.resolve(); let building = false; /** @type {any} */ let settled = null; /** The last save went wrong: Spara is there to try again. */ let failed = false; let steps = /** @type {any[]} */ ([]);
        /** What the head says of it: Spara for one not in the list yet, else Sparat and Ångra. @type {{save: any, said: HTMLElement, undo: any}|null} */ let headKeep = null;
        let controls = null; let rpanel = null; let gallery = null; let handle = null; let renderTimer = 0; let renderSeq = 0;
        let list = []; /** The chart's dataset has a place, so that a map is among its types (V4). */ let located = false;
        let previewEl = null; let infoEl = null; let nameInput = null; let tableSel = null;
        /** The settings of the chart shown, a section of the inspector (P-1124); null for one written as code. @type {HTMLElement|null} */ let settingsEl = null;
        let dashList = []; let dashView = null; let dashboard = null; let unsubDash = null;

        async function activate(s) {
          slots = s;
          unsubStore = store.subscribe((state, changed) => { if (changed.includes('datasets') || changed.includes('selectedId')) { renderLeft(); if (view === 'gallery' && gallery) gallery.act(); } if (changed.includes('openChartId')) takeOpenChart(); if (changed.includes('openModelDrawings')) takeModelDrawings(); });
          unsubCharts = charts.subscribe(async () => { list = await charts.list(); renderLeft(); if (view === 'gallery' && gallery) gallery.update(list); if (view === 'dashboard' && dashView) dashView.reload(); });
          unsubDash = dashboards.subscribe(async () => { dashList = await dashboards.list(); renderLeft(); });
          unsubTheme = uiTheme.onChange(() => { if (view === 'chart' && chart && !isPanel(chart.kind)) schedulePreview(0); if (view === 'chart' && rpanel && rpanel.redraw) rpanel.redraw(); if (view === 'dashboard' && dashView) dashView.reload(); });
          list = await charts.list();
          dashList = await dashboards.list();
          render();
          // A chart opened before the lists finished loading (command palette) needs its preview drawn again.
          if (view === 'chart' && chart && !isPanel(chart.kind)) schedulePreview(0);
          takeOpenChart();
          takeOpenDashboard();
          takeModelDrawings();
          // Göra ett diagram, right after an import (ui/modes/inhamta wayOn).
          const asked = store.get().openNewChart;
          if (asked) { store.set({ openNewChart: null }); if (slots && asked === store.get().selectedId) await newChart(); }
        }
        /** A dashboard handed over through the store (Härkomst). */
        async function takeOpenDashboard() {
          const id = store.get().openDashboardId;
          if (!id || !slots) return;
          store.set({ openDashboardId: null });
          const record = (await dashboards.list()).find((d) => d.id === id);
          if (record) await openDashboard(record);
        }
        /** A chart handed over through the store (the beginner's course) is opened in the builder. */
        async function takeOpenChart() {
          const id = store.get().openChartId;
          if (!id || !slots) return;
          store.set({ openChartId: null });
          // The chart shown answers nothing while the one asked for is read (P-2028).
          shell.holdView('visualisera'); const record = await charts.get(id).catch(() => null);
          // The person has gone to another mode meanwhile: it is opened when they come back, and nothing is asked there (P-2882).
          if (!slots) { if (record && !store.get().openChartId) store.set({ openChartId: id }); return; }
          if (record) await openChart(record); else shell.letView();
        }
        /**
         * Ritningar from a model's head in Bearbeta (G8, B-143): the model's saved picture that shows its drawings, else a new one
         * showing them (unsaved), so that its plans, sections and sheets are one press from the model.
         */
        async function takeModelDrawings() {
          const asked = store.get().openModelDrawings;
          if (!asked || !slots) return;
          store.set({ openModelDrawings: null });
          const ds = store.get().datasets.find((d) => d.id === asked.datasetId);
          if (!ds) return;
          if (!(await leave())) return;
          const saved = (await charts.list()).find((c) => c.kind === 'model' && c.model && c.model.datasetId === ds.id && typeof c.model.drawing === 'number');
          if (!slots) { if (!store.get().openModelDrawings) store.set({ openModelDrawings: asked }); return; }
          // The drawing asked for by its place in the definition (Hantera's tree); the form keeps the choice when the picture is saved.
          const drawing = Number.isInteger(asked.drawing) ? asked.drawing : 0;
          if (saved) { if (asked.drawing !== undefined) saved.model.drawing = drawing; await openChart(saved); return; }
          const record = charts.create('model', ds, `${ds.name}: ${t('drawing.title')}`);
          record.model = { datasetId: ds.id, visible: null, filter: { typ: '', vaning: '', lager: '', search: '' }, view: null, drawing };
          await openChart(record, true);
        }
        function deactivate() {
          fieldsIn(); if (dirty) void keep();
          slots = null; shell.restInspector(false);
          if (unsubStore) unsubStore(); if (unsubCharts) unsubCharts(); if (unsubTheme) unsubTheme(); if (unsubDash) unsubDash();
          disposePreview(); if (rpanel) { rpanel.destroy(); rpanel = null; } if (gallery) { gallery.destroy(); gallery = null; } if (dashView) { dashView.destroy(); dashView = null; }
        }
        function disposePreview() { if (handle) { try { handle.finalize(); } catch (_e) { /* ignore */ } handle = null; } }
        function selectedDataset() { const st = store.get(); return st.datasets.find((d) => d.id === st.selectedId) || null; }

        function render() { if (!slots) return; renderLeft(); renderCenter(); renderRight(); }

        // ---- left: datasets, new chart, saved charts ----
        function renderLeft() {
          if (!slots) return;
          const st = store.get();
          const host = paneSections.host(slots.left, 'datasets');
          ui.datasetList.render(slots.left, { datasets: st.datasets, selectedId: st.selectedId, onSelect: (id) => store.set({ selectedId: id }), host });
          // The datasets, the charts and the dashboards, each a section that folds (F589), with Ny on its heading's row.
          paneSections.render(slots.left, 'pane.left.visualisera', [
            { id: 'datasets', title: t('shell.datasets'), content: host },
            { id: 'charts', title: t('viz.saved'), actions: [ui.button({ title: t('tip.chart.new'), label: t('viz.new'), icon: 'plus', size: 'sm', 'data-course': 'new-chart', onClick: newChart })],
              content: [h('div', { class: 'dm-list' },
                h('button', { type: 'button', class: 'dm-list-item', 'data-viz-gallery': '', 'aria-current': view === 'gallery' ? 'true' : null, onclick: () => openGallery() }, ui.icon('layout-grid', 16), h('span', { class: 'dm-list-main' }, h('span', { text: t('viz.gallery') }), h('span', { class: 'dm-list-sub', text: t('viz.count', { n: list.length }) }))),
                list.map((c) => h('button', { type: 'button', class: 'dm-list-item', 'data-viz-chart': c.id, 'aria-current': view === 'chart' && chart && chart.id === c.id ? 'true' : null, onclick: () => openChart(c) },
                  ui.icon(kindIcon(c.kind), 16),
                  h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', title: c.name, text: c.name }), h('span', { class: 'dm-list-sub dm-truncate', text: c.datasetName || '' }))))),
              h('div', { class: 'dm-row' }, ui.button({ title: t('tip.chart.import'), label: t('viz.import'), icon: 'upload', size: 'sm', onClick: importChart }))] },
            { id: 'dashboards', title: t('dash.title'), actions: [ui.button({ title: t('tip.dash.new'), label: t('dash.new'), icon: 'plus', size: 'sm', onClick: newDashboard })],
              // The chosen model's own comes first: the head has room for one action only (F586 a).
              content: [modelOf() ? h('div', { class: 'dm-row' }, ui.button({ label: t('modeldash.make'), icon: 'layout-grid', size: 'sm', title: t('modeldash.make.hint', { name: modelOf().name }), 'data-model-dashboard': '', onClick: () => modelDashboard(modelOf()) })) : null, h('div', { class: 'dm-list' }, dashList.map((d) => h('button', { type: 'button', class: 'dm-list-item', 'data-viz-dashboard': d.id, 'aria-current': view === 'dashboard' && dashboard && dashboard.id === d.id ? 'true' : null, onclick: () => openDashboard(d) },
                ui.icon('layout-grid', 16), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', title: d.name, text: d.name }), h('span', { class: 'dm-list-sub dm-truncate', text: t('viz.count', { n: (d.items || []).length }) }))))),
              h('div', { class: 'dm-row-wrap' },
                ui.button({ title: t('tip.dash.import'), label: t('dash.import'), icon: 'upload', size: 'sm', onClick: importDashboard }))] },
          ]);
        }

        /** The chosen dataset when it is a model that can have a ready dashboard (viz/model-dashboard), else null. */
        const modelOf = () => { const st = store.get(); const ds = (st.datasets || []).find((d) => d.id === st.selectedId); return ds && modelDash.fits(ds) ? ds : null; };
        let making = false;
        /** The model's dashboard, made or read anew, and opened. @param {any} ds */
        async function modelDashboard(ds) {
          if (making || !ds || !(await leave())) return;
          making = true;
          const toast = ui.toast.show(t('modeldash.busy'), { kind: 'info', timeout: 0 });
          try {
            const got = await modelDash.make(ds);
            shell.log(t(got.renewed ? 'modeldash.renewed' : 'modeldash.made', { name: got.dash.name }), 'ok');
            if (got.gross) ui.toast.show(t('modeldash.gross', { n: i18n.formatNumber(got.gross) }), { kind: 'info' });
            if (got.missing.length) ui.toast.show(t('modeldash.missing', { list: got.missing.map((p) => t('modeldash.' + p)).join(', ') }), { kind: 'info' });
            if (slots) await openDashboard(got.dash, true);
          } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); } finally { making = false; toast.remove(); }
        }
        async function newDashboard() {
          if (!(await leave())) return;
          const name = await ui.dialog.prompt(t('dash.new.prompt'), { title: t('dash.new'), value: '', required: true });
          if (!name || !name.trim()) return;
          const saved = await dashboards.save(dashboards.create(name.trim()));
          shell.log(t('dash.saved', { name: saved.name }), 'ok');
          await openDashboard(saved, true);
        }
        async function openDashboard(record, fresh = false) {
          if (!fresh && !(await leave())) return;
          view = 'dashboard'; chart = null; dirty = false; dashboard = record;
          disposePreview(); if (rpanel) { rpanel.destroy(); rpanel = null; }
          render();
        }
        /** What was read from a file under a name of its own: a number after it when the list has the name already. @param {any} store @param {any} record */
        async function ownName(store, record) {
          const taken = new Set((await store.list()).filter((/** @type {any} */ x) => x.id !== record.id).map((/** @type {any} */ x) => x.name));
          if (!taken.has(record.name)) return record;
          let n = 2; while (taken.has(`${record.name} (${n})`)) n++;
          return store.save(Object.assign({}, record, { name: `${record.name} (${n})` }));
        }
        async function importDashboard() {
          const [file] = await services.files.pick({ accept: '.json' });
          if (!file) return;
          try { const d = await ownName(dashboards, await dashboards.importJson(await file.text())); shell.log(t('dash.imported', { name: d.name }), 'ok'); await openDashboard(d); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        }

        /**
         * The charts that fit a dataset, a heading and a grid of them as real pictures, for the dialog and the empty gallery; null when none does.
         * The pictures are drawn one at a time while the grid is shown. @param {any} ds @param {(chart: any) => void} pick @returns {Promise<HTMLElement[]|null>}
         */
        async function suggestionsOf(ds, pick) {
          const suggest = D.require('viz/suggest'); const found = await suggest.forDataset(ds); if (!found.length) return null;
          const pictures = found.map(() => h('div', { class: 'dm-suggest-picture' }));
          const grid = h('div', { class: 'dm-suggest-grid' }, found.map((item, i) => h('button', { type: 'button', class: 'dm-suggest', onclick: () => pick(item.chart) }, pictures[i], h('span', { class: 'dm-small', text: t(item.key, item.params) }))));
          (async () => {
            for (const [i, item] of found.entries()) {
              const text = await suggest.preview(item.chart).catch((err) => { D.log('suggest', err); return null; });
              if (!grid.isConnected) return;
              pictures[i].appendChild(text ? D.require('ui/kinds/sketches').imageOfSvg(text, t(item.key, item.params)) : ui.icon(D.require('data/kinds').of(ds).icon, 32));
            }
          })().catch((err) => D.log('suggest', err));
          return [h('h4', { text: t('viz.suggest.title') }), grid];
        }

        async function newChart() {
          const ds = selectedDataset();
          if (!ds) { shell.needDataset(); return; }
          if (!(await leave())) return;
          let kind = null;
          const all = store.get().datasets;
          const facetsMod = D.require('data/facets');
          const onMap = await facetsMod.has(ds.id, 'spatial').catch(() => false);
          /** A chart of its own kind needs a dataset of that kind; the panel can pick another one than the selected. */
          const drawn = (d, k) => (k === 'graph' ? D.require('data/kinds').isGraph(d) : d.kind === k);
          const stands = (k) => ((k === 'graph' || k === 'model') && !drawn(ds, k) && !all.some((d) => drawn(d, k))) || (k === 'pictures' && ds.kind !== 'images' && !all.some((d) => d.kind === 'images'));
          const fits = (k) => k === D.require('data/kinds').of(ds).chart || (k === 'map' && onMap);
          // A height profile along the lines of a geometry column (F37 c) is offered where a geometry is likely.
          const profiles = !drawn(ds, 'graph') && ds.kind !== 'model' && await D.require('viz/profile').likely(ds.id).catch(() => false);
          // The chart types the tier in effect shows (platform/tier, the entries `chart:<kind>`); a map only where there is a place, and the
          // ready-made ones among the builder's types (V4).
          const order = ['vega', 'map', 'graph', 'model', 'pictures', 'r', 'python'].concat(profiles ? ['profile'] : []).filter((k) => (k !== 'map' || fits(k)) && D.require('platform/tier').shows('chart:' + k)).sort((a, b) => (Number(stands(a)) - Number(stands(b))) || (Number(fits(b)) - Number(fits(a))));
          // What fits this dataset comes first, as real pictures, drawn one at a time while the dialog is open.
          let suggested = null;
          let closeDialog = null;
          const suggestions = h('div', { class: 'dm-stack' });
          suggestionsOf(ds, (item) => { suggested = item; if (closeDialog) closeDialog(false); }).then((found) => { if (found) replace(suggestions, ...found); }).catch((err) => D.log('suggest', err));
          const body = (finish) => { closeDialog = finish; return h('div', { class: 'dm-stack' }, suggestions, h('h4', { text: t('viz.suggest.own') }), kindTiles); };
          const kindTiles = h('div', { class: 'dm-stack-sm' }, order.map((k) => h('button', { type: 'button', class: 'dm-op-tile', 'data-kind': k, disabled: stands(k) ? '' : null, onclick: () => { kind = k; if (closeDialog) closeDialog(false); } },
            h('strong', { text: t('viz.kind.' + k) }), h('span', { class: 'dm-help', text: stands(k) ? t('viz.kind.need.' + k) : t('viz.kind.' + k + '.help') }))));
          await ui.dialog.open({ title: t('viz.new.title'), help: 'visualisera', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }] });
          if (suggested) { await openChart(suggested, true); return; }
          if (!kind) return;
          if (kind === 'profile') { const made = await D.require('ui/viz/profile-dialog').open({ shell }, ds); if (made) await openChart(made.chart); return; }
          // A graph or model chart starts from a dataset it can draw.
          const source = (kind === 'graph' || kind === 'model') && !drawn(ds, kind) ? store.get().datasets.find((d) => drawn(d, kind))
            : kind === 'pictures' && ds.kind !== 'images' ? store.get().datasets.find((d) => d.kind === 'images') : ds;
          const record = charts.create(kind, source, `${source.name}: ${t('viz.kind.badge.' + kind)}`);
          // A chart of a time series starts as one.
          if (kind === 'vega' && await facetsMod.has(source.id, 'timeseries').catch(() => false)) record.vega.type = 'timeseries';
          await openChart(record, true);
        }
        async function importChart() {
          const [file] = await services.files.pick({ accept: '.json' });
          if (!file) return;
          try { const c = await ownName(charts, await charts.importJson(await file.text())); shell.log(t('viz.imported', { name: c.name }), 'ok'); await openChart(c); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        }
        /** Whether an unsaved chart may be left. When not, its dataset is the chosen one again, as the chart stands. */
        async function confirmDiscard() {
          const leave = await ui.dialog.confirm(t('viz.unsaved'), { okLabel: t('viz.unsaved.leave') });
          const st = store.get();
          if (!leave && chart && chart.datasetId !== st.selectedId && st.datasets.some((d) => d.id === chart.datasetId)) store.set({ selectedId: chart.datasetId });
          return leave;
        }

        async function openGallery() {
          if (!(await leave())) return;
          view = 'gallery'; chart = null; dirty = false; dashboard = null;
          disposePreview(); if (rpanel) { rpanel.destroy(); rpanel = null; }
          render();
        }
        /** @param {any} record @param {boolean} [fresh] not saved yet */
        async function openChart(record, fresh = false) {
          const was = chart && chart.id;
          // For a new one that was asked about before its kind was chosen.
          if (fresh) { fieldsIn(); await keep(); } else if (!(await leave())) { shell.letView(); return; }
          // The one shown was saved on the way: it is opened as it is kept now, not as the list had it.
          if (record.id && record.id === was && chart && chart.updatedAt !== record.updatedAt) record = (await charts.get(record.id)) || record;
          view = 'chart'; chart = JSON.parse(JSON.stringify(record)); chartBase = fresh ? null : JSON.parse(JSON.stringify(record)); dirty = false; dashboard = null; steps = []; settled = null; failed = false;
          const mine = chart; await showChart(); if (chart === mine) settled = JSON.parse(JSON.stringify(chart));
        }
        /** The chart drawn with its settings, from the start: one just opened, one of another table, or one as it was before. */
        async function showChart() {
          disposePreview(); if (rpanel) { rpanel.destroy(); rpanel = null; } controls = null;
          if (shell.holdView) shell.holdView('visualisera');
          const mine = chart;
          const got = mine.datasetId ? await D.require('viz/data').columnsOf(mine.datasetId, mine.kind === 'vega' && mine.vega ? mine.vega.table : null).catch(() => []) : [];
          // The person has gone to the gallery, a dashboard or another chart meanwhile: what they chose stands.
          if (chart !== mine) { if (!chart && shell.letView) shell.letView(); return; }
          const place = ['vega', 'd3'].includes(mine.kind) && mine.datasetId && D.require('platform/tier').shows('chart:map') ? await D.require('data/facets').has(mine.datasetId, 'spatial').catch(() => false) : false;
          if (chart !== mine) { if (!chart && shell.letView) shell.letView(); return; }
          columns = got; located = place;
          if (chart.kind === 'vega' && !chart.vega.state) chart.vega.state = builder.defaultState(chart.vega.type || 'bar', columns);
          // The dataset's kind decides its layers: a raster's pictures and outlines, a table's features.
          if (chart.kind === 'map' && !chart.map) chart.map = leaflet.defaultMap(columns, { id: chart.datasetId, name: chart.datasetName, shortName: chart.datasetShort, kind: (store.get().datasets.find((d) => d.id === chart.datasetId) || {}).kind });
          render();
          if (!isPanel(chart.kind)) schedulePreview(0);
        }

        /** The chart drawn as a type of another kind (viz/chart-types): a ready-made one, the map, or back with the builder. Ångra goes back. @param {string} type */
        async function retype(type) {
          fieldsIn(); if (!chart) return;
          chart = D.require('viz/chart-types').to(chart, type, columns); const mine = chart; await showChart(); if (chart !== mine || !slots) return;
          touched(); const field = /** @type {any} */ (settingsEl && settingsEl.querySelector('[data-viz-field="type"]')); if (field && field.focus) field.focus({ preventScroll: true });
        }
        /** A chart with another table, a list or its own specification stays with the builder: no other kind has them. @param {any} state @param {boolean} own */
        const typesOf = (state, own) => D.require('viz/chart-types').list({ value: state.type, located, others: !own && !state.listId && !chart.vega.table });

        // ---- centre ----
        function renderCenter() {
          if (view !== 'dashboard' && dashView) { dashView.destroy(); dashView = null; }
          if (view === 'dashboard' && dashboard) {
            if (dashView) dashView.destroy();
            dashView = dashboardView.create({ dashboard, onOpenChart: (c) => openChart(c), onDeleted: () => openGallery(), onChange: () => renderRight(), log: (m, k) => shell.log(m, k) });
            replace(slots.center, dashView.el);
            dashView.start().then(() => renderRight()).catch((err) => D.require('ui/overlays').failed(shell, err));
            return;
          }
          if (view === 'gallery') {
            if (gallery) gallery.destroy();
            gallery = galleryMod.create({ charts: list, chosen: selectedDataset, suggestions: (ds) => suggestionsOf(ds, (made) => { openChart(made, true).catch((err) => D.require('ui/overlays').failed(shell, err)); }), onOpen: (c) => openChart(c), onExport: (c) => exportDialog.exportChart(c), onDelete: (c) => removeChart(c),
              // Ritningar for the chosen model (P-868), as Bearbeta's 2D has it.
              action: () => (modelOf() ? ui.button({ label: t('model.drawings'), icon: 'file-output', size: 'sm', title: t('viz.drawings.tip', { name: modelOf().name }), 'data-viz-drawings': '', onClick: () => store.set({ openModelDrawings: { datasetId: modelOf().id } }) }) : null), first: (after) => (store.get().datasets.length ? ui.button({ title: t('tip.chart.new'), label: t('viz.new'), icon: 'plus', variant: after ? 'default' : 'primary', onClick: newChart }) : ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => shell.activate('inhamta') })) });
            replace(slots.center, gallery.el);
            return;
          }
          if (!chart) return;
          // A type of chart the tier hides (platform/tier: the map view, the 3D model, the height profile) is kept and opens as the
          // tier's notice, from the list, the gallery, the palette, a dashboard or a link alike.
          const hiddenKind = !D.require('platform/tier').shows('chart:' + chart.kind);
          const missing = !columns.length;
          nameInput = /** @type {any} */ (h('dm-input', { label: t('viz.name'), 'data-chart-name': '' }));
          nameInput.value = chart.name || '';
          // Code is run first, and the run saves the chart: there Kör is the coloured one (X6).
          const saveBtn = hiddenKind ? null : ui.button({ label: t('viz.save'), icon: 'save', size: 'sm', variant: chart.kind === 'r' || chart.kind === 'python' ? 'default' : 'primary', title: t('viz.save.hint'), 'data-chart-save': '', onClick: () => saveChart() });
          const said = h('span', { class: 'dm-help', role: 'status', 'data-chart-saved': '' });
          const undoBtn = hiddenKind ? null : ui.button({ label: t('common.undo'), icon: 'undo-2', size: 'sm', variant: 'ghost', title: t('viz.undo.tip'), 'data-chart-undo': '', onClick: undoChart });
          headKeep = hiddenKind ? null : { save: saveBtn, said, undo: undoBtn }; showKeep();
          // A graph's edges and a model's quantities can be charted as well as its main table.
          const chartTables = chart.kind === 'vega' ? (D.require('data/kinds').of(store.get().datasets.find((d) => d.id === chart.datasetId)).chartTables || []) : [];
          tableSel = chartTables.length && !hiddenKind ? /** @type {any} */ (h('dm-select', { label: t('viz.table'), 'data-chart-table': '' })) : null;
          if (tableSel) {
            tableSel.options = [{ value: '', label: t('viz.table.data') }].concat(chartTables.map((x) => ({ value: x, label: t('viz.table.' + x) })));
            tableSel.value = chart.vega.table || '';
            tableSel.addEventListener('change', () => { chart.vega.table = tableSel.value || null; chart.vega.state = null; chart.vega.customSpec = null; const mine = chart; showChart().then(() => { if (chart === mine) touched(); }).catch((err) => D.require('ui/overlays').failed(shell, err)); });
          }
          // The drawings of a model are printed where they are shown (X2); in the 3D view the button is away.
          const printBtn = chart.kind === 'model' && !hiddenKind ? ui.button({ label: t('drawing.print'), icon: 'file-text', size: 'sm', title: t('drawing.print.tip'), 'data-drawing-print': '', onClick: () => printDrawing(printBtn) }) : null;
          if (printBtn) printBtn.hidden = true;
          const head = viewBar.head({ icon: kindIcon(chart.kind), title: chart.name || t('viz.name'), badges: [t('viz.kind.badge.' + chart.kind)], fit: true, actions: [printBtn, hiddenKind ? null : said, undoBtn, saveBtn] });
          nameInput.addEventListener('input', () => { chart.name = nameInput.value; touched(); /** @type {HTMLElement} */ (head.querySelector('.dm-view-title .dm-truncate')).textContent = chart.name || t('viz.name'); });
          const settingsTool = viewBar.tool({ label: t('viz.settings'), icon: 'settings', title: t('viz.settings.tool.hint'), 'data-chart-tool': 'settings', onClick: showSettings });
          const tools = [
            hiddenKind ? null : viewBar.tool({ label: t('viz.export'), icon: 'file-output', title: t('viz.export.tool.hint'), 'data-chart-tool': 'export', onClick: () => exportDialog.exportChart(chart, { rExport: rpanel ? rpanel.exportBlob : undefined, onAll: chart.kind === 'model' ? () => { store.set({ openExport: { datasetId: chart.model.datasetId || chart.datasetId, format: 'model-drawings' } }); shell.activate('exportera'); } : undefined }) }),
            hiddenKind ? null : viewBar.tool({ label: t('viz.batch'), icon: 'layers', title: t('viz.batch.tool.hint'), 'data-chart-tool': 'batch', onClick: () => exportDialog.batchChart(chart, { rExport: rpanel ? rpanel.exportBlob : undefined }) }),
            viewBar.tool({ label: t('api.export'), icon: 'braces', title: t('viz.config.tool.hint'), fold: true, 'data-chart-tool': 'config', onClick: () => files.download(new Blob([charts.exportJson(chart)], { type: 'application/json' }), files.safeName(chart.name || 'diagram', 'viz.json')) }),
            chart.id ? viewBar.tool({ label: t('common.delete'), icon: 'trash-2', title: t('viz.delete.tool.hint'), fold: true, 'data-chart-tool': 'delete', onClick: () => removeChart(chart) }) : null,
          ].filter(Boolean);
          /** The chart in its frame. A panel with a bar of its own (the map, the graph, the model) takes the chart's tools into it. */
          const show = (...content) => {
            const own = rpanel && rpanel.bar;
            if (settingsEl) tools.unshift(settingsTool);
            if (own) own.lead = tools;
            replace(slots.center, viewBar.frame({ attrs: { 'data-chart-frame': chart.kind }, head, body: h('div', { class: 'dm-view-body' }, ...content), bar: own ? null : viewBar.create({ label: t('viz.tools'), lead: tools }) }));
          };
          settingsEl = null;
          if (hiddenKind) { previewEl = null; infoEl = null; show(D.require('ui/settings/tier').notice(ctx, 'chart:' + chart.kind)); return; }
          if (missing) { show(h('div', { class: 'dm-card' }, h('p', { class: 'dm-error', text: t('viz.dataset.missing') }))); return; }
          previewEl = h('div', { class: 'dm-chart-preview' }, h('p', { class: 'dm-help', text: t('viz.preview.empty') }));
          infoEl = h('p', { class: 'dm-help' });
          let controlsEl; building = true; const own = chart;
          if (chart.kind === 'vega') {
            controls = vegaControls.create({ columns, datasetId: chart.datasetId, state: chart.vega.state, customSpec: chart.vega.customSpec || null, types: typesOf, onType: retype, onChange: (state, customSpec) => { if (chart !== own) return; chart.vega.state = state; chart.vega.customSpec = customSpec; touched(); schedulePreview(); } });
            controlsEl = controls.el;
          } else if (chart.kind === 'd3') {
            controls = d3Controls.create({ columns, template: chart.d3.template, params: chart.d3.params, filters: (chart.options && chart.options.filters) || [], types: () => D.require('viz/chart-types').list({ value: 'd3:' + chart.d3.template, located }), onType: retype, onChange: (template, params, filters) => { if (chart !== own) return; chart.d3.template = template; chart.d3.params = params; chart.options = Object.assign({}, chart.options, { filters }); touched(); schedulePreview(); } });
            chart.d3.params = controls.params; // the columns the form proposes are the chart's from the start
            controlsEl = controls.el;
          } else if (chart.kind === 'python') {
            rpanel = pyPanel.create({ chart, columns, onChange: (code, plotly) => { chart.python.code = code; chart.python.plotly = plotly; touched(); }, log: (m, k) => shell.log(m, k) });
            controlsEl = null;
          } else if (chart.kind === 'map') {
            rpanel = mapPanel.create({ chart, columns, onChange: (def) => { chart.map = def; touched(); }, log: (m, k) => shell.log(m, k), onInspect: () => renderRight(), onOpenDataset: (meta) => { D.require('data/open-in').open({ store, shell }, meta.id); } });
            controlsEl = null;
          } else if (chart.kind === 'pictures') {
            controlsEl = picturesControls(columns);
          } else if (chart.kind === 'model') {
            rpanel = modelChartPanel.create({ chart, onChange: (def) => { chart.model = def; touched(); }, log: (m, k) => shell.log(m, k), onInspect: () => renderRight(), onShown: (drawing) => { if (printBtn) printBtn.hidden = !drawing; }, ctx: { store, shell } });
            controlsEl = null;
          } else if (chart.kind === 'graph') {
            rpanel = graphChartPanel.create({ chart, onChange: (def) => { chart.graph = def; touched(); }, log: (m, k) => shell.log(m, k), onInspect: () => renderRight() });
            controlsEl = null;
          } else {
            rpanel = rPanel.create({ chart, columns, onChange: (code) => { chart.r.code = code; touched(); }, log: (m, k) => shell.log(m, k) });
            controlsEl = null;
          }
          building = false;
          // The settings stand in the inspector, so that the chart has the whole workspace.
          settingsEl = isPanel(chart.kind) ? rpanel.side || null : h('div', { class: 'dm-viz-side' }, controlsEl);
          if (settingsEl) settingsEl.remove();
          show(isPanel(chart.kind) ? rpanel.el : h('div', { class: 'dm-viz-layout' }, h('div', { class: 'dm-viz-main' }, previewEl, infoEl)));
        }
        /** The drawing shown, on the printer (ui/viz/print-sheets). @param {any} btn */
        async function printDrawing(btn) {
          const def = chart && chart.model; if (!def || btn.loading) return;
          btn.loading = true;
          try { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); D.require('ui/viz/print-sheets').print(await sheets.pagesOf(def.datasetId || chart.datasetId, { only: def.drawing })); }
          catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); } finally { btn.loading = false; }
        }
        /** The inspector shown with the chart's settings unfolded and in view, from the view bar. */
        function showSettings() {
          if (shell.showInspector) shell.showInspector();
          const section = /** @type {any} */ (settingsEl && settingsEl.closest('dm-collapsible'));
          if (section && section.reveal) section.reveal();
          const first = settingsEl && /** @type {HTMLElement|null} */ (settingsEl.querySelector('select:not([hidden]), input, button'));
          if (first) first.focus();
        }

        /** The settings of a picture collection's grid: how many, columns, caption and order. */
        function picturesControls(columns) {
          const def = chart.pictures || (chart.pictures = D.require('viz/pictures').defaults());
          const changed = () => { touched(); schedulePreview(); };
          const num = (key, label, min, max) => { const el = /** @type {any} */ (h('dm-input', { label, type: 'number', min: String(min), max: String(max), 'data-pictures-field': key })); el.value = String(def[key]); el.addEventListener('input', () => { def[key] = Number(el.value) || def[key]; changed(); }); return el; };
          const caption = /** @type {any} */ (h('dm-select', { label: t('pictures.caption'), 'data-pictures-field': 'caption' }));
          caption.options = (columns || []).map((c) => ({ value: c.name, label: c.name }));
          caption.value = def.caption;
          caption.addEventListener('change', () => { def.caption = caption.value; changed(); });
          const order = /** @type {any} */ (h('dm-select', { label: t('pictures.order'), 'data-pictures-field': 'order' }));
          order.options = ['newest', 'oldest'].map((v) => ({ value: v, label: t('pictures.order.' + v) }));
          order.value = def.order;
          order.addEventListener('change', () => { def.order = order.value; changed(); });
          return h('div', { class: 'dm-stack-sm' }, num('limit', t('pictures.limit'), 1, 200), num('columns', t('pictures.columns'), 1, 8), caption, order, h('p', { class: 'dm-help dm-xs', text: t('pictures.help') }));
        }
        function schedulePreview(delay = 300) { clearTimeout(renderTimer); renderTimer = setTimeout(renderPreview, delay); }
        async function renderPreview() {
          if (!previewEl || !chart || isPanel(chart.kind)) return;
          const seq = ++renderSeq;
          if (chart.kind === 'vega' && !chart.vega.customSpec) {
            // Another table was just chosen and its columns are being read: the chart is drawn when it opens with them.
            if (!chart.vega.state) return;
            const problems = builder.validate(chart.vega.state);
            if (problems.length) { replace(previewEl, h('p', { class: 'dm-help', text: t('viz.problem', { text: problems.join(' ') }) })); infoEl.textContent = ''; return; }
          }
          previewEl.classList.add('dm-rendering');
          try {
            disposePreview();
            const hd = await vizRender.renderInto(chart, previewEl, {});
            if (seq !== renderSeq) { hd.finalize(); return; }
            handle = hd;
            const info = hd.info || {};
            infoEl.textContent = [t('viz.rows.used', { rows: i18n.formatNumber(info.rows || 0), total: i18n.formatNumber(info.total || 0) }), info.aggregated ? t('viz.rows.aggregated') : '', info.truncated && !info.aggregated ? t('viz.rows.truncated', { rows: i18n.formatNumber(info.rows || 0) }) : ''].filter(Boolean).join(' · ');
            renderRight();
          } catch (err) {
            if (seq === renderSeq) { infoEl.textContent = ''; replace(previewEl, h('p', { class: vizRender.isNotice(err) ? 'dm-help' : 'dm-error dm-small', text: String((err && err.message) || err) })); }
          } finally { previewEl.classList.remove('dm-rendering'); }
        }

        /** What of a chart its maker has chosen, without its picture and its times. @param {any} c */
        const wordsOf = (c) => JSON.stringify([c.name, c.datasetId, c.datasetName, c.options, c[c.kind]]);
        /** Why the chart cannot be drawn, and so is not saved yet; '' when it can. */
        const faulty = () => {
          if (chart && chart.kind === 'd3') return D.require('viz/d3-templates').missing(chart.d3.template, chart.d3.params);
          return chart && chart.kind === 'vega' && !chart.vega.customSpec && chart.vega.state ? builder.validate(chart.vega.state).join(' ') : '';
        };
        /** Something in the chart was changed: it is saved in a moment. What a panel fills in itself as it is made is no change. */
        function touched() {
          if (building || !chart) return;
          dirty = true; showKeep(); clearTimeout(keepTimer); keepTimer = setTimeout(() => { void keep(); }, isPanel(chart.kind) ? 1500 : 600);
        }
        /** Spara, or Sparat and Ångra, as the chart stands. */
        function showKeep() {
          if (!headKeep || !chart) return;
          const kept = (!!chart.id || dirty) && !failed; const why = dirty && !!faulty();
          headKeep.save.hidden = kept; headKeep.undo.hidden = !kept; headKeep.undo.disabled = !steps.length && !dirty;
          headKeep.said.textContent = !kept ? '' : why ? t('viz.save.waits') : dirty ? t('viz.saving') : t('viz.saved.now');
        }
        /** What was chosen in the settings a moment ago is the chart's before it is left. */
        const fieldsIn = () => { if (controls && controls.flush) controls.flush(); };
        /** Saves what has been changed, one save at a time. A panel's picture is asked for at once, while the panel stands. @param {boolean} [asked] by Spara, which says it is done @returns {Promise<void>} */
        function keep(asked = false) {
          clearTimeout(keepTimer); const picture = (dirty || asked) && chart && rpanel && isPanel(chart.kind) ? rpanel.thumbnail() : null;
          keeping = keeping.then(() => keepNow(asked, picture)); return keeping;
        }
        /** @param {boolean} asked @param {Promise<string|null>|null} picture */
        async function keepNow(asked, picture) {
          const mine = chart; if (!mine || (!dirty && !asked)) return;
          const why = faulty(); if (why) { if (asked) ui.toast.show(why, { kind: 'warn' }); showKeep(); return; }
          try {
            const sent = JSON.parse(JSON.stringify(mine)); const words = wordsOf(sent);
            sent.thumbnail = isPanel(mine.kind) ? (picture ? await picture : mine.thumbnail) : await vizRender.thumbnail(sent);
            const saved = await charts.save(sent, chartBase);
            mine.id = saved.id; mine.createdAt = saved.createdAt; mine.updatedAt = saved.updatedAt; mine.thumbnail = saved.thumbnail;
            if (asked) { shell.log(t('viz.saved.toast', { name: saved.name }), 'ok'); ui.toast.show(t('viz.saved.toast', { name: saved.name }), { kind: 'ok' }); }
            if (chart !== mine) return;
            const theirs = !!chartBase && wordsOf(saved) !== wordsOf(Object.assign({}, sent, { name: (sent.name || '').trim() || t('viz.untitled') })); chartBase = sent;
            if (settled && wordsOf(settled) !== words) { steps.push(settled); if (steps.length > 50) steps.shift(); } settled = sent;
            dirty = wordsOf(mine) !== words; failed = false;
            // What another tab has changed since is shown, as it is kept now.
            if (theirs && !dirty && slots) { chart = JSON.parse(JSON.stringify(saved)); chartBase = JSON.parse(JSON.stringify(saved)); settled = JSON.parse(JSON.stringify(saved)); await showChart(); }
          } catch (err) { if (chart === mine) failed = true; ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          showKeep();
        }
        const saveChart = () => keep(true);
        /** Ångra: the chart as it was before the last change, which is saved like any other. */
        async function undoChart() {
          fieldsIn(); await keep(); if (!chart || failed) return;
          // What cannot be drawn was never saved: the chart goes back to what was.
          const back = dirty ? settled : steps.pop(); if (!back) return; settled = back;
          chart = Object.assign(JSON.parse(JSON.stringify(back)), { id: chart.id, createdAt: chart.createdAt, updatedAt: chart.updatedAt, thumbnail: chart.thumbnail });
          const mine = chart; await showChart(); if (chart !== mine) return;
          dirty = !!chart.id; await keep(); showKeep(); if (headKeep && !headKeep.undo.disabled) headKeep.undo.focus();
        }
        /** Before the chart is left: what has been changed is saved. Asked about only when that cannot be done. */
        async function leave() {
          fieldsIn(); if (chart && dirty) await keep();
          return !dirty || confirmDiscard();
        }
        async function removeChart(c) {
          if (!c.id) return;
          const used = (await dashboards.list()).filter((/** @type {any} */ d) => (d.items || []).some((/** @type {any} */ it) => it.chartId === c.id)).map((/** @type {any} */ d) => d.name);
          if (!(await ui.dialog.confirm([t('viz.delete.confirm', { name: c.name }), used.length ? t('viz.delete.used', { names: used.join(', ') }) : ''].filter(Boolean).join(' '), { okLabel: t('common.delete'), danger: true }))) return;
          if (chart && chart.id === c.id) { clearTimeout(keepTimer); dirty = false; await keeping; dirty = false; }
          await charts.remove(c.id);
          shell.log(t('viz.deleted'), 'ok');
          if (chart && chart.id === c.id) { dirty = false; await openGallery(); }
        }

        // ---- right ----
        /**
         * The inspector as sections (ui/pane-sections, B-154): the chart (what its kind is in the heading's tip, B-151), what is chosen
         * in it, its settings, the panel's other sections (a map's legend) and the specification, folded; a dashboard's one part alone.
         */
        function renderRight() {
          if (!slots) return;
          const inspect = (sections) => paneSections.render(slots.right, 'pane.right.visualisera', sections);
          if (view === 'dashboard' && dashView) { shell.restInspector(false); inspect(dashView.inspector()); return; }
          // The gallery has nothing to choose there: the column makes way for the cards until a chart or a dashboard is opened (V6).
          shell.restInspector(view === 'gallery');
          if (view === 'gallery' || !chart) { inspect([{ id: 'hint', content: paneSections.hint(t('mode.visualisera.desc')) }]); return; }
          const kv = /** @type {any} */ (h('dm-kv'));
          // A map of several layers names each dataset it draws.
          const drawn = [chart.datasetName].concat(chart.kind === 'map' && chart.map ? (chart.map.layers || []).map((l) => { const own = store.get().datasets.find((d) => d.id === l.datasetId); return own ? own.name : l.datasetName; }) : []);
          kv.items = [{ label: t('shell.datasets'), value: Array.from(new Set(drawn.filter(Boolean))).join(', ') || '–' }, { label: t('common.type'), value: t('viz.kind.' + chart.kind) }, chart.updatedAt ? { label: t('common.updated'), value: i18n.formatDateTime(chart.updatedAt) } : null].filter(Boolean);
          const spec = handle && handle.info && handle.info.spec ? JSON.stringify(Object.assign({}, handle.info.spec, { data: { values: '…' } }), null, 2) : null;
          const own = rpanel && rpanel.inspector ? rpanel.inspector() : [];
          inspect([
            { id: 'chart', title: t('viz.chart'), tip: [t('viz.kind.' + chart.kind + '.help'), rpanel && rpanel.about ? rpanel.about() : ''].filter(Boolean).join(' '), content: [nameInput, tableSel, kv] },
            ...own.filter((/** @type {any} */ s) => s.id === 'selected'),
            settingsEl ? { id: 'settings', title: t('viz.settings'), content: settingsEl } : null,
            ...own.filter((/** @type {any} */ s) => s.id !== 'selected'),
            spec ? { id: 'spec', title: t('viz.spec'), closed: true, content: h('pre', { class: 'dm-viz-spec', text: spec }) } : null,
          ]);
        }

        // Command palette: new chart, gallery, every saved chart and every dashboard.
        if (ctx.palette) {
          ctx.palette.register(async () => {
            const ds = selectedDataset();
            const cmds = [];
            if (!ds) cmds.push({ id: 'viz:new', label: t('viz.new'), off: t('palette.off.dataset'), group: t('palette.group.charts'), icon: 'plus' });
            else cmds.push({ id: 'viz:new', label: t('viz.new'), hint: ds.name, group: t('palette.group.charts'), icon: 'plus', run: async () => { shell.activate('visualisera'); await newChart(); } });
            cmds.push({ id: 'viz:gallery', label: t('viz.gallery'), group: t('palette.group.charts'), icon: 'layout-grid', run: async () => { shell.activate('visualisera'); await openGallery(); } });
            // The charts of a type the tier hides are kept, and left out of the palette.
            for (const c of (await charts.list()).filter((x) => D.require('platform/tier').shows('chart:' + x.kind))) cmds.push({ id: 'chart:' + c.id, label: t('palette.chart.open', { name: c.name }), hint: c.datasetName || '', group: t('palette.group.charts'), icon: kindIcon(c.kind), run: async () => { shell.activate('visualisera'); await openChart(c); } });
            cmds.push({ id: 'dash:new', label: t('dash.new'), group: t('palette.group.dashboards'), icon: 'plus', run: async () => { shell.activate('visualisera'); await newDashboard(); } });
            { const st = store.get(); const m = (st.datasets || []).find((d) => d.id === st.selectedId); if (!(m && modelDash.fits(m))) { if (D.require('data/kinds').shown('model')) cmds.push({ id: 'dash:model', label: t('modeldash.make'), off: t('palette.off.model'), group: t('palette.group.dashboards'), icon: 'layout-grid' }); } else cmds.push({ id: 'dash:model', label: t('modeldash.make'), hint: m.name, group: t('palette.group.dashboards'), icon: 'layout-grid', run: async () => { shell.activate('visualisera'); await modelDashboard(m); } }); }
            for (const d of await dashboards.list()) cmds.push({ id: 'dash:' + d.id, label: t('palette.dash.open', { name: d.name }), hint: t('viz.count', { n: (d.items || []).length }), group: t('palette.group.dashboards'), icon: 'layout-grid', run: async () => { shell.activate('visualisera'); await openDashboard(d); } });
            for (const d of await dashboards.list()) cmds.push({ id: 'present:' + d.id, label: t('present.palette', { name: d.name }), group: t('palette.group.dashboards'), icon: 'monitor', run: async () => { const fresh = await dashboards.get(d.id); if (fresh) await D.require('ui/viz/present').open(fresh, { log: (m, k) => shell.log(m, k) }); } });
            return cmds;
          });
        }

        return { id: 'visualisera', activate, deactivate, /** Whether the chart has changes that are not saved yet. */ begun: () => dirty };
      }
      return { createMode };
    });
})();
