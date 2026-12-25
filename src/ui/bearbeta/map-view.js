// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Map view in Bearbeta for tables with a geometry column or coordinate columns: the dataset drawn with OpenLayers (viz/ol-map,
 * B-90 step 2; zoom and pan, click on a feature shows its attributes in the inspector, its label as a tooltip), an optional background map after
 * consent (OpenStreetMap or an orthophoto, ui/viz/basemap-choice; Sweden's orthophoto shown can be kept as a raster), remembered
 * per dataset (ui/viz/basemap-memory) so that it is there again when the person comes back to the dataset. The dataset itself
 * is always the table; what is done there (filter, correct, remove rows) shows here too.
 * It is also a raster's own view (the kind raster): the previews of its files under their outlines, with the raster's facts,
 * the opacity of its pictures and the files that have no place in the inspector; a hit in Söka (`openRaster`) goes to its file.
 * Other datasets toggled on in Bearbeta's list are drawn over it (`options.overlays`, ui/viz/map-overlays), each a group in the
 * inspector's layer list and legend beside this dataset's own, and the map fits them all.
 * As every view with a map (F145 a, F586 a): the head with the name, the views and *Rita i lagret*, the map below without margins
 * with *Anpassa till alla lager* beside its zoom, and the view bar (dm-view-bar) with the navigation, the drawing tools and the
 * menus Visa and Data (saved as a chart for Visualisera, what shows as the choice). The background map is a section of the object
 * panel.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/map-view', ['ui/base', 'data/datasets', 'viz/leaflet', 'viz/ol-map', 'viz/charts', 'data/kinds', 'ui/viz/basemap-choice', 'ui/viz/basemap-memory', 'platform/tier', 'ui/bearbeta/layer-draw', 'ui/view-bar', 'ui/collapsible', 'ui/bearbeta/map-ai', 'ui/bearbeta/map-measure'], (base, datasets, leaflet, olMap, charts, kinds, basemapChoice, memory, tier, layerDraw, viewBar, collapsible, mapAi, mapMeasure) => {
    /** More marks than this say nothing that the list of rows does not say better. */
    const MAX_MARKS = 5000;
    const { h, t, i18n, replace } = base;

    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {{onTable: (() => void)|null, draw?: boolean, onDraw?: (() => void)|null, onOwnView?: () => void, onLeft?: () => void, onLoose?: () => void, tabs?: Function, tileFactory?: Function, overlays?: any}} options tileFactory for tests (no tiles
     *   are fetched); overlays the other datasets drawn over the map (ui/viz/map-overlays)
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      const overlays = options.overlays || null;
      /** The map fitted to its own place and the other datasets shown over it. */
      const fitAll = () => { if (handle) handle.fit(overlays ? overlays.bounds() : null); };
      const s = { id: null, basemap: 'none', selected: null, chart: null };
      /** The dataset the map was last drawn of, and how many rows it had. */ let drawnId = ''; let drawnRows = 0; /** The part of the map that the next drawing is to show. @type {any} */ let seen = null;
      /** The way to stop hearing of what is drawn over the map: *Mät* and *Rita i lagret* snap to it (P-1074, P-1331). */
      let unDrawn = /** @type {(() => void)|null} */ (null);
      let ds = null; let columns = []; let slots = null; let mapEl = null; let handle = null; let seq = 0; let barEl = null;
      /** The background map's section of the object panel, and the line over the bar that says what to do next. @type {HTMLElement|null} */
      let basemapEl = null; let hintLine = viewBar.hintLine({ 'data-map-hint': '' });
      /**
       * Sweden's orthophoto: read on the next drawing (the person chose it), the button that reads it for the view and the one
       * beside it that keeps the image shown as a raster (*Spara ortofotot*).
       */
      let orthoLoad = false; let orthoBtn = null; let orthoSave = null;
      /** The part of the map in view, kept when a change of the layer or of the background map draws it again. @type {any} */
      let stay = null; let drawnOf = '';
      /** Drawing in a map layer made in Inhämta or read from a map file (ui/bearbeta/layer-draw): its button, its bar, the map's drawing and the inspector. */
      const editor = layerDraw.create(ctx, {
        dataset: () => ds,
        changed: async () => { if (!ds || !slots) return; const fresh = await datasets.get(ds.id); if (fresh && slots) await render(fresh, slots); },
        inspector: () => renderInspector(),
        select: (sel) => { s.selected = sel; markOut(sel); renderInspector(); syncBar(); },
        sync: () => syncTools(),
        snapSources: () => (overlays && overlays.snapSources ? overlays.snapSources() : []),
      });
      /** Fråga AI at the top of the inspector (P-537). */
      const ai = mapAi.create(ctx, { dataset: () => ds, handle: () => handle, overlays, busy: () => editor.busy, inspector: () => renderInspector(), toRita: (/** @type {any} */ how) => { if (!toRita()) return false; options.onDraw(how); return true; },
        chosen: () => (s.selected && s.selected.properties ? { id: s.selected.properties._rowid } : null), changed: (fresh) => { if (slots) { s.selected = null; render(fresh, slots).catch((err) => D.log('map', err)); } } });
      /** *Mät* (P-418), which lets go of the drawing before it starts, and the drawing of it. */
      const measurer = mapMeasure.create(ctx, { handle: () => handle, dataset: () => ds, sources: () => (overlays && overlays.snapSources ? overlays.snapSources() : []),
        before: () => { for (let i = 0; i < 4 && editor.escape(); i++) { /* every tool at work */ } }, changed: () => syncBar() });
      /** A raster saved from the map opens in Bearbeta. */
      const openSaved = (meta) => { D.require('data/open-in').open({ store, shell }, meta.id); };
      /** Sweden's orthophoto for the map's view; read only with `load`, otherwise one read before for the same view. */
      async function loadOrtho(hd, load) {
        const status = await basemapChoice.drawView(hd, { load, redraw: () => { orthoLoad = true; draw(); } });
        if (status === 'idle') ui.toast.show(basemapChoice.viewLabels(s.basemap).idle, { kind: 'info', timeout: 9000 });
        return status;
      }

      /** What the map was left with in the mode before (ui/bearbeta/kept-view), until it is drawn. @type {any} */
      let back = options.kept || null;
      /** What the map was left with in Rita, half drawn there. @type {any} */ let carried = null;
      /** How the map looks as it is left for another mode (P-994): the part of it in view, the feature chosen, and whether it is drawn in. */
      function keep() {
        if (!ds || !slots || s.id !== ds.id) return null;
        if (back) return back;
        // What is half drawn in Rita waits there while the layer is only looked at here.
        const half = editor.editing || !carried || carried.id !== ds.id ? editor.half() : carried.half;
        // Rita's layer is open for drawing by the mode alone; Bearbeta opens it so when a shape is half drawn.
        return { half, lost: half ? half.lost : '', view: handle ? olMap.seen(handle) : null, selected: s.selected, updatedAt: ds.updatedAt, editing: !!editor.editing && (!options.draw || !!(half && half.corners)) };
      }
      /** The name of what is half drawn in the layer, or ''. */
      const begun = () => (back ? back.begun || '' : carried && carried.id === s.id && !editor.editing ? carried.begun || '' : ds && slots && s.id === ds.id ? editor.begun() : '');
      /** Whether the head leads to the mode Rita (P-1066); Rita i lagret is then in the menu Data, until the layer is drawn in here. */
      const toRita = () => !!options.onDraw && editor.can && !editor.editing;
      async function load(dataset) {
        ds = dataset;
        // Another dataset starts with the background map it had last, or none (ui/viz/basemap-memory asks nothing).
        const [cols, kept] = await Promise.all([datasets.columns(dataset.id), memory.recall('map', dataset.id)]);
        columns = cols;
        if (s.id !== dataset.id || !s.chart) {
          s.id = dataset.id; s.selected = null; s.basemap = kept ? kept.basemap : 'none';
          s.chart = { kind: 'map', name: dataset.name, datasetId: dataset.id, datasetName: dataset.name, datasetShort: dataset.shortName || '', map: leaflet.defaultMap(columns, dataset), options: {} };
        } else {
          // The dataset changed (an edit): the layer keeps its settings, the features are read again.
          s.chart.datasetName = dataset.name; s.chart.name = dataset.name;
        }
        s.chart.map.basemap = s.basemap;
        // The places remember their rows, for comments and for marking what is chosen.
        for (const layer of s.chart.map.layers) if (layer.kind === 'dataset') layer.withRowid = true;
      }

      /**
       * @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target
       */
      async function render(dataset, target) {
        slots = target;
        const my = ++seq;
        if (!unDrawn && overlays && overlays.onDrawn) unDrawn = overlays.onDrawn(() => { measurer.resnap(); editor.resnap(); });
        await load(dataset); await editor.read().catch((err) => D.log('map', err)); if (my !== seq || !slots) return;
        // Inhämta hands over a new map layer to draw in (Nytt kartlager > Rita i lagret).
        const asked = store.get().openDrawing;
        if (asked && asked.datasetId === dataset.id) store.set({ openDrawing: null });
        // Left while it was drawn in, for another mode: it is drawn in again.
        if ((options.draw && editor.can && !editor.editing) || (asked && asked.datasetId === dataset.id) || (!options.onDraw && back && back.id === dataset.id && back.editing && !editor.editing)) await editor.begin().catch((err) => D.require('ui/overlays').failed(shell, err));
        if (back && back.id === dataset.id && back.half) { if (editor.editing) editor.resume(back.half); else carried = back; }
        const orthos = await basemapChoice.options();
        if (my !== seq || !slots) return;
        const basemapSel = /** @type {any} */ (h('dm-select', { label: t('map.basemap.service'), 'data-map-basemap': '' }));
        const choices = [{ value: 'none', label: t('map.basemap.none') }, { value: 'osm', label: t('map.basemap.osm') }].concat(orthos);
        basemapSel.options = choices;
        // A remembered background map that the choice no longer has is not drawn.
        s.basemap = memory.within(s.basemap, choices); s.chart.map.basemap = s.basemap;
        basemapSel.value = s.basemap;
        basemapSel.addEventListener('change', async () => {
          // An orthophoto that needs a key asks for it before anything is drawn; a cancelled key keeps the map as it was.
          if (!(await basemapChoice.ensure(basemapSel.value))) { basemapSel.value = s.basemap; return; }
          s.basemap = basemapSel.value; s.chart.map.basemap = s.basemap; choseMap = true;
          memory.remember('map', s.id, { basemap: s.basemap });
          // Sweden's orthophoto is read for the view because the person chose it.
          orthoLoad = basemapChoice.isView(s.basemap);
          draw();
        });
        // Sweden's orthophoto covers the view it was read for; after a move the person reads it for the new view.
        const labels = basemapChoice.viewLabels(s.basemap);
        orthoBtn = ui.button({ label: labels.label, icon: 'image', size: 'sm', title: labels.hint, 'data-map-ortho-load': '', onClick: () => { if (handle) loadOrtho(handle, true); } });
        orthoSave = basemapChoice.saveButton(() => handle, { onOpen: openSaved });
        orthoBtn.hidden = !basemapChoice.isView(s.basemap);
        orthoSave.hidden = orthoBtn.hidden || !labels.keep;
        basemapEl = collapsible.create({ heading: t('map.basemap'), memory: 'map.panel', fold: 'basemap', attrs: { 'data-map-basemap-section': '' } }, basemapSel, h('div', { class: 'dm-row-wrap' }, orthoBtn, orthoSave));
        mapEl = h('div', { class: 'dm-map-view', 'aria-label': t('map.view') });
        // A click in the map gives it the keys of the view bar.
        mapEl.addEventListener('pointerdown', () => { if (mapEl && document.activeElement !== mapEl) mapEl.focus({ preventScroll: true }); });
        const showMenu = viewBar.menuOf({ id: 'view', buttons: [viewBar.looseButton(options),
          options.onOwnView && !options.tabs ? ui.button({ label: t('bearbeta.view.' + dataset.kind), icon: 'chevron-left', size: 'sm', title: t('bearbeta.view.' + dataset.kind + '.hint'), onClick: options.onOwnView }) : null] });
        const dataMenu = viewBar.menuOf({ id: 'data', buttons: [
          tier.shows('chart:map') ? ui.button({ label: t('map.save.chart'), icon: 'save', size: 'sm', title: t('map.save.chart.hint'), 'data-map-save-chart': '', onClick: saveChart }) : null,
          ui.button({ label: t('selection.use.map'), icon: 'list-checks', size: 'sm', title: t('selection.use.map.hint'), 'data-map-use': '', onClick: () => useWhatShows().catch((err) => D.require('ui/overlays').failed(shell, err)) }),
          options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('bearbeta.view.table.hint'), onClick: options.onTable })] });
        hintLine = viewBar.hintLine({ 'data-map-hint': '' });
        barEl = viewBar.create({ coming: viewBar.MOVES.concat('deselect', Object.keys(editor.barActions())), target: mapEl, toolAttrs: editor.barAttrs(), trail: [...showMenu.nodes, ...dataMenu.nodes],
          state: () => Object.assign({ mode: '', chosen: s.selected || editor.busy || (overlays && overlays.selected) ? 1 : 0 }, editor.barState()) });
        syncHint();
        replace(slots.center, viewBar.frame({ attrs: { 'data-map-frame': '' }, body: mapEl, foot: [hintLine.el], bar: barEl,
          // A collection counts itself in its own units (files and resolution for a raster), a table in rows.
          head: viewBar.head({ icon: 'map', title: dataset.name, fit: true, tabs: options.tabs ? options.tabs({ loose: false }) : null, badges: [kinds.isCollection(dataset) ? kinds.summary(dataset) : t('common.rows', { n: i18n.formatNumber(dataset.rowCount || 0) })],
            actions: options.draw ? [] : toRita() ? [ui.button({ label: t('rita.open'), icon: 'pen-tool', size: 'sm', variant: 'primary', title: t('rita.open.tip'), 'data-layer-draw-mode': '', onClick: () => options.onDraw() })] : editor.buttons() }) }));
        if (options.onLeft) options.onLeft();
        await draw();
        renderInspector();
        ai.rendered();
      }
      /** The background map's section of the object panel, for the mode to put under its list (F144 a, F589). */
      const leftPanel = () => basemapEl;
      let choseMap = false;
      /** The background map refused in the question of consent: none is chosen again, so that nothing says it is shown. One remembered from before is still remembered. */
      function refused() {
        s.basemap = 'none'; s.chart.map.basemap = 'none'; if (choseMap) memory.remember('map', s.id, { basemap: 'none' });
        const sel = /** @type {any} */ (basemapEl && basemapEl.querySelector('[data-map-basemap]')); if (sel) sel.value = 'none';
        renderInspector();
        ui.toast.show(t('map.basemap.denied'), { kind: 'warn' });
      }
      function syncHint() { const now = editor.hint(); hintLine.show(now ? now.tool : '', now ? now.step : ''); }
      /** The bar and the line over it as the drawing goes on: Avsluta formen and Avbryt while a shape is drawn. */
      function syncTools() { if (measurer.mode && (editor.state.drawing || editor.state.shape)) { measurer.stop(); if (handle) handle.setInteractive(false); } if (barEl) { barEl.lead = editor.drawTools(); syncHint(); } }
      async function draw() {
        if (!mapEl || !ds) return;
        const my = ++seq;
        if (drawnOf !== ds.id) stay = null;
        else if (handle && (handle.info.rows || editor.editing)) stay = olMap.seen(handle);
        drawnOf = ds.id;
        // Drawn anew after an object is drawn or changed, the map stays where it was (P-1297); the first object is fitted to.
        if (handle || drawnId !== ds.id) seen = handle && editor.editing && drawnId === ds.id && drawnRows ? olMap.seen(handle) : null;
        if (handle) { handle.finalize(); handle = null; }
        mapEl.replaceChildren();
        try {
          // A raster can be a drone's image of a few metres: its map may come as close as the background maps go.
          const hd = await olMap.create(mapEl, s.chart, Object.assign({ onSelect: (sel) => { s.selected = sel; if (overlays) overlays.clear(); renderInspector(); syncBar(); markOut(sel); }, onFit: fitAll, tileFactory: options.tileFactory }, isRaster() ? { fitMaxZoom: 19 } : {}));
          if (my !== seq) { hd.finalize(); return; }
          handle = hd; drawnId = ds.id; drawnRows = ds.rowCount || 0;
          if (seen) olMap.show(hd, seen);
          // Avmarkera (Esc) lets go of the feature chosen, on this dataset or on one over it.
          if (barEl) barEl.actions = Object.assign({}, hd.adapter, { deselect: () => { if (measurer.escape() || editor.escape()) return; s.selected = null; unmark(); markOut(null); if (overlays) overlays.clear(); renderInspector(); syncBar(); } }, editor.barActions());
          // The other datasets shown over this one, before the map fits them all (and before Sweden's orthophoto is read for the view).
          if (overlays) {
            await overlays.attach(hd, ds, { listHost: true, fit: fitAll, refresh: () => { renderInspector(); syncBar(); }, onSelect: () => { s.selected = null; } });
            if (my !== seq) return;
            fitAll();
            if (seen) olMap.show(hd, seen);
          }
          if (stay) olMap.show(hd, stay);
          stay = null;
          seen = null;
          if (orthoBtn) {
            orthoBtn.hidden = !hd.info.basemapView;
            // The orthophoto's or the topographic map's words, by the background chosen now.
            if (hd.info.basemapView) { const labels = basemapChoice.viewLabels(hd.info.basemapView); orthoBtn.setAttribute('label', labels.label); orthoBtn.setAttribute('title', labels.hint); }
          }
          if (orthoSave) orthoSave.hidden = !hd.info.basemapView || !basemapChoice.viewLabels(hd.info.basemapView).keep;
          if (hd.info.basemapDenied) refused();
          basemapChoice.notifyKey(hd.info, () => { orthoLoad = true; draw(); });
          if (hd.info.basemapView) { const load = orthoLoad; orthoLoad = false; await loadOrtho(hd, load); if (my !== seq) return; }
          if (hd.info.crsUnknown.length) ui.toast.show(t('map.crs.unknown', { crs: hd.info.crsUnknown.join(', ') }), { kind: 'warn', timeout: 9000 });
          await markSelection();
          // The row marked in the table (F506 a) stays marked on the map.
          const markedRow = options.marked ? options.marked(ds.id) : null;
          if (markedRow !== null && markedRow !== undefined) { rowMark = null; await mark(markedRow, false); if (my !== seq) return; }
          if (back && back.id === ds.id) {
            olMap.show(hd, back.view);
            // The feature is the same one as long as the dataset has not changed.
            if (back.selected && back.updatedAt === ds.updatedAt) s.selected = back.selected;
          }
          back = null;
          await showPending();
          measurer.mapDrawn();
          editor.mapDrawn(hd);
          ai.mapDrawn();
          syncTools();
          renderInspector();
        } catch (err) {
          if (my !== seq) return;
          replace(mapEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          shell.log(String((err && err.message) || err), 'error');
        }
      }
      /** The feature chosen outlined on the map in the accent colour, not while its shape is changed (a copy of it shows then). */
      let own = null; let ownOf = /** @type {any} */ ([]);
      function markChosen() {
        const sel = editor.state.shape ? null : s.selected;
        if (ownOf[0] === handle && ownOf[1] === sel) return;
        if (own && ownOf[0] === handle) own.remove();
        if (ownOf[0] === handle) unmark();
        own = null; ownOf = [handle, sel];
        if (handle && sel && sel.geometry) own = handle.mark([sel.geometry], { width: 4, fillOpacity: 0.15, radius: 9 });
      }
      const syncBar = () => { if (barEl) barEl.sync(); };
      async function saveChart() {
        const name = await ui.dialog.prompt(t('map.save.name'), { title: t('map.save.chart'), okLabel: t('common.save'), value: t('map.chart.default', { name: ds.name }) });
        if (!name) return;
        try {
          const record = charts.create('map', ds, name.trim());
          record.map = JSON.parse(JSON.stringify(s.chart.map));
          for (const layer of record.map.layers) delete layer.withRowid;
          const measures = measurer.kept();
          if (measures.length) record.map.measures = measures;
          if (handle) record.map.view = handle.view();
          record.thumbnail = await leaflet.thumbnail(record).catch(() => null);
          const saved = await charts.save(record);
          shell.log(t('viz.saved.toast', { name: saved.name }), 'ok');
          ui.toast.show(t('viz.saved.toast', { name: saved.name }), { kind: 'ok', action: { label: t('map.open.visualisera'), onClick: () => { store.set({ openChartId: saved.id }); shell.activate('visualisera'); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      /** The coordinate system the dataset's file named, when it named one. */
      function crsItem() {
        const geoMod = D.require('data/geo');
        const crs = geoMod.crsOfMeta(ds);
        return crs ? { label: t('map.crs'), value: geoMod.crsText(crs) } : null;
      }
      /** Whether the dataset is drawn as pictures (the kind raster) rather than as features only. */
      const isRaster = () => !!ds && kinds.of(ds).mapLayer === 'raster';
      /**
       * A raster's block in the inspector: its facts (system, resolution, pixels, the original, the attribution), the opacity of
       * its pictures, applied at once and kept in the map's definition, and the files the map cannot place.
       */
      function rasterBlock(info) {
        const layer = s.chart.map.layers.find((l) => l.kind === 'raster');
        if (!layer) return null;
        const facts = /** @type {any} */ (h('dm-kv', { 'data-raster-facts': '' }));
        facts.items = kinds.facts(ds);
        const opacity = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', max: '1', step: '0.05', label: t('map.style.opacity'), 'data-raster-opacity': '' }));
        opacity.value = layer.style && layer.style.opacity !== undefined ? layer.style.opacity : 1;
        opacity.addEventListener('input', () => {
          const v = Number(opacity.value);
          if (opacity.value === '' || !Number.isFinite(v)) return;
          layer.style = Object.assign({}, layer.style, { opacity: Math.max(0, Math.min(1, v)) });
          if (handle) handle.setRasterOpacity(layer.id, layer.style.opacity);
        });
        const unplaced = info && info.rasterUnplaced ? info.rasterUnplaced.length : 0;
        return { id: 'raster', title: t('datasets.kind.raster'), content: [facts, opacity,
          unplaced ? h('p', { class: 'dm-help dm-small', 'data-raster-unplaced': '', text: t('raster.unplaced', { n: i18n.formatNumber(unplaced) }) }) : null] };
      }
      /**
       * The inspector as sections (ui/pane-sections, B-154): the layer (how the map is used in its tip), a raster's pictures, the
       * feature chosen with its comments, and the other datasets on the map (ui/viz/map-overlays).
       */
      function renderInspector() {
        markChosen();
        if (!slots) return;
        const items = []; const tools = /** @type {any[]} */ ([]);
        const info = handle ? handle.info : null;
        const draw = () => {
          const sections = D.require('ui/pane-sections');
          const all = [ai.section()].filter(Boolean).concat(items, tools, overlays ? overlays.sections() : []);
          sections.render(slots.right, 'pane.right.bearbeta', all.length ? all : [{ id: 'hint', content: sections.hint(t('map.help')) }]);
        };
        if (info) {
          const kv = /** @type {any} */ (h('dm-kv'));
          // The layer of features: the dataset's own, or a raster's outlines of its files (its pictures are a layer of their own).
          const layer = s.chart.map.layers.find((l) => l.kind === 'dataset') || {};
          kv.items = [
            { label: t('map.features'), value: i18n.formatNumber(info.rows) + (info.truncated ? ` ${t('map.truncated', { n: i18n.formatNumber(layer.maxRows || 0) })}` : '') },
            layer.geometry ? { label: t('op.geo_repair.column'), value: layer.geometry } : layer.lon ? { label: t('map.coordinates'), value: `${layer.lon}, ${layer.lat}` } : null,
            { label: t('map.basemap'), value: t('map.basemap.' + (s.basemap || 'none')) },
            crsItem(),
          ].filter(Boolean);
          items.push({ id: 'layer', title: t('map.layer'), tip: t('map.help'), content: [kv,
            info.crsUnknown && info.crsUnknown.length ? h('p', { class: 'dm-error dm-small', 'data-map-crs-unknown': '', text: t('map.crs.unknown', { crs: info.crsUnknown.join(', ') }) }) : null] });
        }
        if (isRaster()) items.push(rasterBlock(info));
        const system = editor.system(); if (system) items.unshift({ id: 'layer-crs', title: t('map.crs'), content: [system] });
        const exact = editor.exactSection(); if (exact) items.unshift(exact);
        // The feature chosen stands before what can be measured, so that it is seen without scrolling.
        if (handle) tools.push(...measurer.sections());
        if (s.selected) {
          const props = s.selected.properties || {};
          // The picture of a place: its own when this is a photo, or the ones the row names.
          const pictures = h('div', { class: 'dm-photos dm-map-photos', hidden: '' });
          showPictures(pictures, props).catch((err) => D.log('map', err));
          // While the layer is drawn in, the feature's values, shape and place can be changed (ui/bearbeta/layer-draw).
          const own = editor.inspector(s.selected);
          if (own) { items.push({ id: 'selected', title: t('map.selected'), content: [pictures, own] }); draw(); return; }
          const kv2 = /** @type {any} */ (h('dm-kv'));
          kv2.items = Object.keys(props).filter((k) => k !== '_rowid').slice(0, 40).map((k) => ({ label: k, value: props[k] === null || props[k] === undefined ? '' : String(props[k]) }));
          items.push({ id: 'selected', title: t('map.selected'), tip: t('map.selected.geometry', { type: s.selected.geometry ? s.selected.geometry.type : '' }), content: [pictures, kv2,
            !options.onTable ? null : h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('map.edit.table'), icon: 'table', size: 'sm', title: t('map.edit.table.hint'), onClick: options.onTable }))] });
          if (props._rowid !== undefined && !kinds.isCollection(ds)) {
            const block = D.require('ui/kinds/comment-block');
            const label = Object.values(props).find((v) => typeof v === 'string' && v) || String(props._rowid);
            items.push({ id: 'comments', title: t('comments.title'), content: block.create(ctx, ds, block.placeTarget(ds, props._rowid, String(label)), { heading: false }) });
          }
        }
        // The other datasets on the map: a feature chosen on one of them, their layers and legend with this one's.
        draw();
      }

      function openPicture(albumId, name) {
        store.set({ selectedId: albumId, openImage: { datasetId: albumId, name } });
        if (albumId === ds.id && options.onOwnView) options.onOwnView(); else shell.activate('bearbeta');
      }
      async function showPictures(el, props) {
        const list = ds.kind === 'images' && props.fil
          ? [{ name: props.fil, albumId: ds.id, url: await D.require('data/dataset-files').url(ds.id, props.fil, 'thumb').catch(() => null) }].filter((p) => p.url)
          : await D.require('data/media').picturesOf(ds.id, (column) => props[column]);
        el.hidden = !list.length;
        D.require('ui/kinds/row-pictures').fill(el, list, openPicture);
      }
      /** What is chosen elsewhere is marked on the map, above the other places. */
      let marks = null;
      async function markSelection() {
        if (marks) { marks.remove(); marks = null; }
        const chosen = D.require('data/selection').get();
        if (!handle || !ds || !chosen || chosen.datasetId !== ds.id || !chosen.rowids.length) return;
        const shapes = await shapesOf(chosen.rowids.slice(0, MAX_MARKS));
        if (!shapes.length || !handle) return;
        marks = handle.mark(shapes, { width: 3, fillOpacity: 0.2, radius: 8 });
      }
      /** The feature chosen on the map is the row marked in the dataset's table (F506 a). */
      function markOut(sel) {
        if (!options.onMark) return;
        const rowid = sel && sel.properties ? sel.properties._rowid : undefined;
        options.onMark(rowid === undefined || rowid === null ? null : Number(rowid));
      }
      /** The row marked in the table floating over the map: its place marked and in view. */
      let rowMark = null;
      function unmark() { if (rowMark) { rowMark.remove(); rowMark = null; } }
      async function mark(rowid, fit = true) {
        unmark();
        if (!handle || !ds) return;
        const shapes = await shapesOf([rowid]);
        if (!shapes.length || !handle) return;
        rowMark = handle.mark(shapes, { width: 3, fillOpacity: 0.3, radius: 9 });
        if (fit && rowMark && rowMark.extent && handle.fitExtent) handle.fitExtent(rowMark.extent, { pad: 0.5, maxZoom: 18 });
      }
      /** The places of rows, in WGS 84, from their geometry or their longitude and latitude. @param {number[]} rowids */
      async function shapesOf(rowids) {
        const geoMod = D.require('data/geo');
        const dsHandle = await D.require('data/datasets').ensureOpen(ds.id);
        const geometry = leaflet.geometryColumn(dsHandle.columns);
        const coords = geometry ? null : leaflet.coordinateColumns(dsHandle.columns);
        if (!geometry && !coords) return [];
        const name = (c) => '"' + String(c).replace(/"/g, '""') + '"';
        const cols = geometry ? name(geometry) : `${name(coords.lon)}, ${name(coords.lat)}`;
        const r = await dsHandle.engine.exec(`select ${cols} from data where rowid in (${rowids.map(Number).join(',')})`);
        const features = [];
        for (const row of r[0] ? r[0].values : []) {
          const shape = geometry ? geoMod.parseGeometry(row[0]) : (typeof row[0] === 'number' && typeof row[1] === 'number' ? { type: 'Point', coordinates: [row[0], row[1]] } : null);
          const place = shape && geoMod.isProjected([shape]) ? geoMod.toWgs84(shape, geoMod.crsOfMeta(ds) || undefined) : shape;
          if (place) features.push(place);
        }
        return features;
      }
      /** What the map shows right now becomes the selection, so that it can follow to the other modes. */
      async function useWhatShows() {
        if (!handle) return;
        const [west, south, east, north] = handle.viewBox();
        const rowids = await D.require('data/spatial-search').rowsWithin(ds.id, { type: 'box', west, east, south, north });
        const made = D.require('data/selection').set({ datasetId: ds.id, rowids: rowids || [] });
        await markSelection();
        ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
      }
      /**
       * A search hit: the map goes to the row's place and marks it. A hit in a raster (`openRaster`) names its file, whose
       * outline is marked; the map may come closer then, since a file can be small.
       */
      async function showPending() {
        const state = store.get();
        const row = state.openMapRow && ds && state.openMapRow.datasetId === ds.id ? state.openMapRow : null;
        const file = state.openRaster && ds && state.openRaster.datasetId === ds.id ? state.openRaster : null;
        if ((!row && !file) || !handle) return;
        store.set(row ? { openMapRow: null } : { openRaster: null });
        const dsHandle = await D.require('data/datasets').ensureOpen(ds.id);
        const leaflet2 = D.require('viz/leaflet');
        const geoMod = D.require('data/geo');
        const name = (c) => '"' + String(c).replace(/"/g, '""') + '"';
        const geometry = file ? 'geometri' : leaflet2.geometryColumn(dsHandle.columns);
        const coords = geometry ? null : leaflet2.coordinateColumns(dsHandle.columns);
        if (!geometry && !coords) return;
        const cols = geometry ? name(geometry) : `${name(coords.lon)}, ${name(coords.lat)}`;
        const r = file ? await dsHandle.engine.exec(`select ${cols} from data where fil = ? limit 1`, [String(file.name)])
          : await dsHandle.engine.exec(`select ${cols} from data where rowid = ?`, [Number(row.rowid)]);
        if (!r[0] || !r[0].values.length || !handle) return;
        const values = r[0].values[0];
        const shape = geometry ? geoMod.parseGeometry(values[0]) : (typeof values[0] === 'number' && typeof values[1] === 'number' ? { type: 'Point', coordinates: [values[0], values[1]] } : null);
        if (!shape) return;
        const place = geoMod.isProjected([shape]) ? geoMod.toWgs84(shape, geoMod.crsOfMeta(ds) || undefined) : shape;
        if (!place) return;
        const marked = handle.mark([place], { width: 4, fillOpacity: 0.1, radius: 9 });
        if (marked.extent) handle.fitExtent(marked.extent, { pad: file ? 0.1 : 0.5, maxZoom: file ? 19 : 15 });
      }

      function destroy() { seq++; if (unDrawn) { unDrawn(); unDrawn = null; } ai.destroy(); measurer.destroy(); editor.destroy(); if (overlays) overlays.detach(); if (handle) { handle.finalize(); handle = null; } mapEl = null; slots = null; barEl = null; basemapEl = null; }
      return { render, destroy, keep, begun, mark, leftPanel, state: s, editor, ai, measurer, get handle() { return handle; }, get marks() { return marks; }, get viewBar() { return barEl; } };
    }
    return { create };
  });
})();
