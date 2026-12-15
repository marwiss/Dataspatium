// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Plan view in Bearbeta for datasets of kind "plan" (PLAN 19, B-90): a detailed development plan drawn as a paper plan map in
 * OpenLayers (viz/ol-plan: uses filled with Boverket's colours, prickmark, korsmark and ringmark, the boundary lines of BFS 2020:6
 * and the designations all or none with leader lines), or a comprehensive plan by layer, in Web Mercator or in the plan's own grid,
 * with an optional background map after consent (OpenStreetMap, an orthophoto in the grids its service offers, a WMS, or OGC API –
 * Tiles in Web Mercator), remembered with the map's grid per plan (ui/viz/basemap-memory). The dataset itself is always the table
 * of plan objects; the table is one click away.
 *
 * The work area: at the top a bar with the plan's title, kind and status and its actions (Spara som kartvy, Planbestämmelser,
 * Redigera planen, Exportera, Öppna i QGIS through the bridge (ui/bearbeta/edit-apps, the edit followed at the top of the
 * inspector), Visa som tabell, Fråga AI, and for a detailed plan the switch Karta / 3D, F148), the map filling the
 * area below without margins, and at the bottom the view bar (dm-view-bar, F146) wired to the map through viz/ol-plan's adapter.
 * In 3D (viz/plan-3d, F148 a) the same area shows the plan's volumes on the ground, with the same choice, the same extent at the
 * switch, the layers shown and the background map as the ground's picture; the other datasets over the plan show on the map only.
 * The background map, its grid and its service stand at the bottom of the left panel as a map layer of their own (F144 a); the
 * plan's own layers, its designations and its provisions (ui/bearbeta/plan-provisions) stand in the inspector, each section
 * folding (dm-collapsible). A delivery's text and files are beside the map (ui/bearbeta/plan-sections). Choosing a section marks
 * its areas; clicking an area chooses it, Shift-click adds or removes one, and Markera med rektangel or Shift and drag chooses every
 * shown area a rectangle meets, with the union of their sections in the inspector. Other datasets toggled on in Bearbeta's list
 * are drawn over the plan (ui/viz/map-overlays, PLAN 19 step 2): their rasters under the plan, their features above it and under
 * the marks, each a group in the inspector; a click on one of their features chooses it instead of the plan's area beneath.
 *
 * The view is built by three functions that other modules can hook into: `toolbar` (the head's actions), the text pane
 * (plan-sections' `textPane`) and `renderInspector`. A plan is edited through them (ui/bearbeta/plan-edit): a comprehensive plan's
 * areas, its plan description's sections and the links between them, exported as a delivery; a Swedish detailed plan's boundary,
 * uses and property areas with their provisions, exported as the national specification's GeoJSON.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-view', ['ui/base', 'data/datasets', 'data/plan', 'data/plan-catalog', 'data/geo', 'data/plan-links', 'viz/leaflet', 'viz/ol-plan', 'viz/plan-3d', 'viz/charts', 'viz/data', 'platform/files', 'ui/viz/basemap-choice', 'ui/viz/basemap-memory', 'ui/viz/tiles-dialog', 'platform/tier', 'ui/viz/layer-list', 'ui/bearbeta/plan-layers', 'ui/bearbeta/plan-sections', 'ui/bearbeta/plan-edit', 'ui/bearbeta/plan-measure', 'ui/bearbeta/plan-measure-3d', 'ui/collapsible', 'ui/bearbeta/plan-provisions', 'ui/view-bar', 'ui/bearbeta/edit-apps', 'ui/bearbeta/op-legend', 'viz/op-symbols', 'ui/viz/map-login'], (base, datasets, plan, catalog, geo, planLinks, leaflet, olPlan, plan3d, charts, vizData, files, basemapChoice, memory, tilesDialog, tier, layerList, planLayers, planSections, planEdit, planMeasure, planMeasure3d, collapsible, planProvisions, viewBar, editApps, opLegend, opSymbols, mapLogin) => {
    const { h, t, i18n, replace } = base;
    const MAX_ROWS = 20000;

    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {{onTable: () => void, tileFactory?: Function, overlays?: any, onLeft?: () => void, tabs?: () => HTMLElement|null, subView?: () => string|null}} options tileFactory for tests (no tiles
     *   are fetched); overlays the other datasets of Bearbeta's list drawn over the plan (ui/viz/map-overlays: attach, bounds,
     *   block, clear, detach); onLeft asks the mode to draw the left panel again (its background map); tabs Bearbeta's tabs for
     *   the head, and subView the view (map|3d) chosen among them while the table was shown, asked once per drawing (B-124)
     */
    /** The grids a plan that names none may be given (F513 a): SWEREF 99 TM and its local zones, and the Nordic countries' own. */
    const GRIDS = [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018, 25832, 25833, 3067, 3057];
    /** The surroundings of a detailed plan's first view: the plan sheet's (viz/plan-sheet ROOM, F514 a). */
    const sheetRoom = () => (D.has('viz/plan-sheet') ? D.require('viz/plan-sheet').ROOM : 1.3);
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      // `selected` is the area chosen last, `picked` every area chosen (Shift-click, a rectangle), `boxMode` true after Markera med rektangel,
      // `stack` everything under the point clicked or in the rectangle (the one on top first) and `stackFrom` 'point' or 'box'.
      const s = { id: null, view: 'map', viewBox: /** @type {number[]|null} */ (null), basemap: 'none', wms: null, tiles: null, projection: 'web', tone: false, grid: /** @type {number|null} */ (null), labels: true, hidden: new Set(), selected: null, picked: [], stack: /** @type {any[]} */ ([]), stackFrom: '', boxMode: false, many: false, hiddenCats: /** @type {Set<string>} */ (new Set()), rows: [], byId: new Map(), info: null, slag: 'detaljplan', updatedAt: null, layers: [], marked: [],
        /** The catalogue's entries by UUID (their symbols: prickmark, utfart …), and the boundaries the map drew with every layer shown. */
        entries: /** @type {Map<string, any>|null} */ (null), lineTypes: /** @type {string[]|null} */ (null),
        /** A boundary line chosen on the map ({type, coords}), and whether the inspector shows what was chosen on the map once more. */
        boundary: /** @type {{type: string, coords: number[][]}|null} */ (null), reveal: false };
      let ds = null; let slots = null; let mapEl = null; let handle = null; let seq = 0;
      /** The plan in 3D (viz/plan-3d) while the switch Karta / 3D is on 3D; then `handle` (the map) is null. */
      let h3 = null;
      /** Stops hearing of the datasets shown over the plan while it is in 3D. */
      let unOverlays = null;
      /** The layer list and legend of the plan drawn (ui/viz/layer-list), and the layers' symbols. */
      let layerCtl = null; let symbols = new Map();
      /** A comprehensive plan's legend in the inspector (ui/bearbeta/op-legend), kept to follow the layers shown. */
      let legendCtl = null;
      /** The view bar under the map (dm-view-bar), and the background map's part of the left panel. */
      let barEl = null; const leftEl = h('div', { class: 'dm-plan-left', 'data-plan-left': '' });
      /** The plan's AI panel (ui/bearbeta/plan-ai, the group of scripts ai), in the inspector while it is open. */
      let ai = null;
      /** Öppna i QGIS in the head (ui/bearbeta/edit-apps), filled anew when an edit starts or ends or a bridge comes or goes. */
      const editSlot = h('div', { class: 'dm-row-wrap', 'data-edit-apps': '' });
      let unEdit = null;
      /** The listener on the theme while the view is drawn (B-118). */
      let unTheme = null;
      function fillEdit() { const open = ds ? editApps.buttons(ctx, ds) : []; replace(editSlot, open); editSlot.hidden = !open.length; }
      const nameOf = (id) => { const r = s.byId.get(planLinks.key(id)); return r ? (s.slag === 'oversiktsplan' ? r.namn || r.innehallstyp : r.beteckning || r.formulering) || '' : ''; };
      /** Editing a plan (ui/bearbeta/plan-edit): its buttons and bar, the map's drawing and the inspector's fields. */
      // Mät in the inspector (PLAN 29 b): it lets go of the editor's tools before it starts, and they of it (`beforeTool`).
      const measurer = planMeasure.create(ctx, { handle: () => handle, grid: () => planGrid(), snapSources: () => (options.overlays && options.overlays.snapSources ? options.overlays.snapSources() : []), before: () => { for (let i = 0; i < 4 && editor.escape(); i++) { /* every tool at work */ } } });
      const measurer3d = planMeasure3d.create(ctx, { handle: () => h3, grid: () => planGrid(), name: () => (ds ? ds.name : '') });
      const editor = planEdit.create(ctx, { beforeTool: () => { if (measurer.mode) measurer.stop(); }, state: () => s, dataset: () => ds, grid: () => planGrid(), snapSources: () => (options.overlays && options.overlays.snapSources ? options.overlays.snapSources() : []), pick: (rows) => pick(rows), changed: () => { s.updatedAt = null; if (ds && slots) render(ds, slots); }, inspector: () => renderInspector(), syncBar: () => { if (barEl) barEl.sync(); } });
      /** The plan's text and files beside the map. */
      const sections = planSections.create(ctx, { mark: (ids) => markObjects(ids), nameOf, themeOf: (ids) => themeOf(ids), shown: () => { if (handle) { handle.map.updateSize(); if (s.marked.length) handle.fitMarks(); } }, changed: () => { s.updatedAt = null; if (ds && slots) render(ds, slots); }, editor });
      /**
       * The theme most of a comprehensive plan's objects belong to (viz/op-symbols' groups, the plan's boundary aside), with the swatch
       * most of them are drawn in, for the ställningstaganden beside the map; null for a detailed plan or without objects.
       * @param {string[]} ids
       */
      function themeOf(ids) {
        if (s.slag !== 'oversiktsplan') return null;
        const by = new Map();
        for (const id of ids || []) {
          const r = s.byId.get(planLinks.key(id));
          if (!r) continue;
          const g = opSymbols.groupOf(r);
          if (g === 'plangeometri') continue;
          if (!by.has(g)) by.set(g, []);
          by.get(g).push(r);
        }
        let best = null;
        for (const [g, rows] of by) if (!best || rows.length > best.rows.length || (rows.length === best.rows.length && opSymbols.orderOf(g) < opSymbols.orderOf(best.g))) best = { g, rows };
        if (!best) return null;
        return { id: best.g, label: opSymbols.groupLabel(best.g), order: opSymbols.orderOf(best.g), swatch: opSymbols.swatch(opSymbols.shownSymbolOf(best.rows[0]), 24, 14) };
      }
      /** Sweden's orthophoto: read on the next drawing, because the person chose it (for the plan's extent, at most a square kilometre). */
      let orthoLoad = false;
      /** A background map remembered for the plan, checked against the choices once they are known. */
      let restored = false;
      /** The wait before the part of the map in view is remembered. */
      let viewTimer = 0;
      /** The plan's background map, its WMS or tiles and the map's grid, remembered for the plan when the person changes them. */
      const keep = () => memory.remember('plan', s.id, { basemap: s.basemap, projection: s.projection, wms: s.basemap === 'wms' ? s.wms : null, tiles: s.basemap === 'tiles' ? s.tiles : null, tone: s.tone, grid: s.grid, mapGrid: s.projection === 'plan' ? planGrid() : 3857 });
      async function loadOrtho(hd, load) {
        const status = await basemapChoice.drawView(hd, { load, redraw: () => { orthoLoad = true; draw(); } });
        if (status === 'idle') ui.toast.show(basemapChoice.viewLabels(s.basemap).idle, { kind: 'info', timeout: 9000 });
        return status;
      }
      const entryOf = (r) => (r && r.katalogreferens && s.entries ? s.entries.get(String(r.katalogreferens).toLowerCase()) || null : null);

      /** Read the plan's rows (objects) and facts. */
      async function load(dataset) {
        ds = dataset;
        s.info = dataset.plan || {};
        s.slag = s.info.slag === 'oversiktsplan' ? 'oversiktsplan' : 'detaljplan';
        if (s.id !== dataset.id) {
          s.id = dataset.id; s.view = 'map'; s.viewBox = null; s.selected = null; s.picked = []; s.stack = []; s.stackFrom = ''; s.boundary = null; s.boxMode = false; s.many = false; s.hiddenCats = new Set(); s.hidden = new Set(); s.basemap = 'none'; s.tone = false; s.grid = null; restored = false;
          if (ai) { ai.destroy(); ai = null; }
          // Another plan starts with the background map and grid it had last (ui/viz/basemap-memory asks nothing); a plan
          // without one keeps the grid shown, as before.
          const kept = await memory.recall('plan', dataset.id);
          if (kept && s.id === dataset.id) {
            s.basemap = kept.basemap; restored = true;
            if (kept.projection === 'web' || kept.projection === 'plan') s.projection = kept.projection;
            if (kept.wms && typeof kept.wms === 'object') s.wms = kept.wms;
            if (kept.tiles && typeof kept.tiles === 'object') s.tiles = kept.tiles;
            s.tone = !!kept.tone;
            if (Number(kept.grid) > 0 && geo.proj4Def(Number(kept.grid))) s.grid = Number(kept.grid);
          }
          // A detailed plan seen the first time is shown as on its plan sheet: in its own grid with north up (F513 a), and with the
          // background map last chosen for that grid toned down in grey, when it can be drawn without asking (F512 a).
          if (!kept && s.slag === 'detaljplan' && s.id === dataset.id) {
            s.projection = 'plan';
            if (!ownGrid()) ui.toast.show(t('plan.crs.assumed', { crs: geo.crsText(planGrid()) }), { kind: 'warn', timeout: 12000 });
            const grid = planGrid();
            const last = tier.shows('map.basemap') ? await memory.latest('plan', (c) => c.projection === 'plan' && Number(c.mapGrid) === grid) : null;
            if (last && s.id === dataset.id) { s.basemap = last.basemap; if (last.wms) s.wms = last.wms; if (last.tiles) s.tiles = last.tiles; s.tone = true; restored = true; }
          }
          // The layers the person hid on this plan's map before (ui/viz/layer-list); all show the first time.
          const hidden = await layerList.recall(dataset.id);
          if (hidden && s.id === dataset.id) s.hidden = hidden;
          s.marked = [];
        }
        if (s.updatedAt === dataset.updatedAt && s.rows.length) return;
        const columns = await datasets.columns(dataset.id);
        const data = await vizData.fetchRows(dataset.id, { fields: columns.map((c) => c.name), limit: MAX_ROWS });
        s.rows = data.rows.map((r, i) => Object.assign({ _i: i }, r));
        s.byId = new Map(s.rows.filter((r) => planLinks.key(r.objektid)).map((r) => [planLinks.key(r.objektid), r]));
        // The areas chosen before are the same objects in the rows read again.
        s.picked = s.picked.map((r) => s.byId.get(planLinks.key(r.objektid))).filter(Boolean);
        s.stack = s.stack.map((r) => s.byId.get(planLinks.key(r.objektid))).filter(Boolean);
        s.selected = s.picked[s.picked.length - 1] || null;
        s.layers = planLayers.of(s.rows, { slag: s.slag, name: dataset.name, shown: true });
        s.lineTypes = null;
        // The catalogue ships with the app: its symbols say which provisions are drawn as prickmark, korsmark or ringmark.
        if (s.slag === 'detaljplan' && !s.entries) { const cat = await catalog.load().catch(() => null); s.entries = cat ? cat.byId : null; }
        s.updatedAt = dataset.updatedAt;
      }
      /** The grid the plan map can be drawn in: the plan's own system when the app reads it, else the country's usual one. */
      function planGrid() {
        return ownGrid() || s.grid || { DK: 25832, NO: 25833, FI: 3067, IS: 3057 }[(s.info || {}).land] || 3006;
      }
      /** The grid the plan names, when the app reads it; else null, and the grid is assumed (F513 a). */
      function ownGrid() {
        const own = geo.crsCode((s.info || {}).crs);
        return own && geo.proj4Def(own) ? own : null;
      }
      const labelText = (row) => (s.slag === 'oversiktsplan' ? (row.tema === 'markochvattenanvandning' ? row.innehallstyp : row.namn) : row.beteckning);

      /**
       * @param {any} dataset @param {{center: HTMLElement, right: HTMLElement, left?: HTMLElement}} target
       */
      async function render(dataset, target) {
        slots = target;
        const my = ++seq;
        if (!unEdit) unEdit = editApps.subscribe((id) => { if (slots && ds && (id === ds.id || id === '*')) { fillEdit(); renderInspector(); } });
        // The map and the list of provisions are drawn again in the other theme's colours (B-118).
        if (!unTheme) unTheme = D.require('ui/theme').onChange(() => { if (slots && ds) render(ds, slots); });
        try { await load(dataset); } catch (err) { replace(target.center, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); return; }
        if (my !== seq || !slots) return;
        // Inhämta hands over a new plan with its description (B-78): the AI panel opens in the mode Bygg från beskrivning with it.
        const askedAi = ctx.store.get().openPlanAi;
        if (askedAi && askedAi.datasetId === dataset.id) { ctx.store.set({ openPlanAi: null }); if (aiShown()) openAi({ mode: askedAi.mode || 'build', brief: askedAi.brief || '' }); }
        // Inhämta hands over a new detailed plan to draw (Ny detaljplan > Rita planen): the plan opens in edit mode.
        const askedDraw = ctx.store.get().openDrawing;
        if (askedDraw && askedDraw.datasetId === dataset.id) { ctx.store.set({ openDrawing: null }); await editor.begin().catch((err) => shell.log(String((err && err.message) || err), 'error')); if (my !== seq || !slots) return; }
        // Kontrollera hands over a building checked against the plan: the plan opens in 3D with the building in it.
        const asked3d = ctx.store.get().openPlan3d;
        if (asked3d && asked3d === dataset.id) { ctx.store.set({ openPlan3d: null }); if (s.slag === 'detaljplan') s.view = '3d'; }
        // The tab 2D or 3D chosen in the mode's head while the table was shown (B-124): the view opens as it.
        const wanted = options.subView ? options.subView() : null;
        if (wanted === 'map' || wanted === '3d') s.view = wanted;
        if (editor.editing || s.slag !== 'detaljplan') s.view = 'map';
        await fillLeft(dataset, target);
        if (my !== seq || !slots) return;
        mapEl = h('div', { class: 'dm-map-view dm-plan-view', 'aria-label': t('plan.view') });
        // The map alone, or beside the plan description and Filer of a delivered plan (ui/bearbeta/plan-sections).
        const body = await sections.mount(dataset, mapEl);
        if (my !== seq || !slots) return;
        // The edit tools follow Markera while the plan is edited (B-129), with what the editor says is pressed and off.
        barEl = viewBar.create({ actions: {}, target: mapEl, toolAttrs: editor.barAttrs(), state: () => Object.assign({ mode: s.boxMode ? 'box' : 'select', many: s.many, chosen: s.picked.length + (s.boxMode ? 1 : 0) + (editor.busy ? 1 : 0) + (options.overlays && options.overlays.selected ? 1 : 0) }, editor.barState()) });
        replace(slots.center, viewBar.frame({ attrs: { class: 'dm-plan-frame', 'data-plan-frame': '' }, head: head(dataset), between: [editor.bar()], body: h('div', { class: 'dm-plan-body' }, body), bar: barEl }));
        if (options.onLeft) options.onLeft();
        await draw();
        renderInspector();
      }
      /** The head: the plan's title with its kind and status, and its actions. */
      function head(dataset) {
        const info = s.info || {};
        return viewBar.head({ icon: 'layers', title: dataset.name, tabs: options.tabs ? options.tabs() : null, attrs: { class: 'dm-plan-head', 'data-plan-head': '' }, titleClass: 'dm-plan-title', actions: toolbar(dataset),
          badges: [t('plan.slag.' + s.slag), info.land && info.land !== 'SE' ? t('plan.land.' + info.land) : null, info.status ? { kind: /laga kraft|antagen|vedtaget|í gildi|voimassa|^13$/i.test(info.status) ? 'ok' : 'accent', text: info.status } : null] });
      }
      /**
       * The head's actions: Spara som kartvy, Planbestämmelser (a detailed plan's list in the inspector), Redigera planen,
       * Exportera, Visa som tabell and Fråga AI, and the place of the switch Karta / 3D (F148 b). Built anew on each drawing (a hook
       * for other views). @param {any} dataset @returns {HTMLElement}
       */
      function toolbar(dataset) {
        void dataset;
        const exports = editor.exports().concat(s.slag === 'detaljplan' ? [{ id: 'provisions', label: t('plan.provisions.markdown'), icon: 'file-text', onSelect: exportProvisions }] : []);
        const exportBtn = exports.length ? /** @type {any} */ (h('dm-menu-button', { label: t('common.export'), icon: 'download', size: 'sm', title: t('plan.export.hint'), 'data-plan-export-menu': '' })) : null;
        if (exportBtn) exportBtn.items = exports;
        fillEdit();
        return h('div', { class: 'dm-toolbar dm-plan-actions' },
          viewSwitch(),
          showBasemapButton(),
          tier.shows('chart:map') ? ui.button({ label: t('map.save.chart'), icon: 'save', size: 'sm', title: t('plan.save.chart.hint'), onClick: saveChart }) : null,
          s.slag === 'detaljplan' ? ui.button({ label: t('plan.provisions'), icon: 'list', size: 'sm', title: t('plan.provisions.hint'), 'data-plan-provisions-show': '', onClick: showProvisions }) : null,
          ...editor.buttons(),
          exportBtn,
          editSlot,
          options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('bearbeta.view.table.hint'), onClick: options.onTable }),
          aiShown() ? ui.button({ label: t('plan.ai.button'), icon: 'cpu', size: 'sm', title: t('plan.ai.button.hint'), pressed: ai ? 'true' : 'false', 'data-plan-ai-toggle': '', onClick: () => { if (ai) { ai.destroy(); ai = null; renderInspector(); syncAi(); } else openAi({}); } }) : null);
      }
      /**
       * *Visa bakgrundskarta* while a detailed plan's map has none (F512 a): the background map last chosen for the map's grid,
       * else OpenStreetMap in Web Mercator, toned down, asked for when it is drawn; where there is neither, the choice in the
       * left panel. Null in 3D, without background maps in the tier, or when one is shown.
       */
      function showBasemapButton() {
        if (s.slag !== 'detaljplan' || s.view !== 'map' || s.basemap !== 'none' || !tier.shows('map.basemap')) return null;
        return ui.button({ label: t('plan.basemap.show'), icon: 'map', size: 'sm', title: t('plan.basemap.show.hint'), 'data-plan-basemap-show': '', onClick: async () => {
          const grid = s.projection === 'plan' ? planGrid() : 3857;
          const last = await memory.latest('plan', (c) => Number(c.mapGrid) === grid && (c.projection === 'plan') === (s.projection === 'plan'));
          const pick = last ? last.basemap : s.projection === 'web' ? 'osm' : null;
          if (!pick) {
            const sel = /** @type {any} */ (leftEl.querySelector('[data-plan-basemap]'));
            const fold = /** @type {any} */ (leftEl.querySelector('details'));
            if (fold) fold.open = true;
            if (sel) sel.focus();
            ui.toast.show(t('plan.basemap.choose', { crs: geo.crsText(grid) }), { kind: 'info', timeout: 9000 });
            return;
          }
          if (!(await basemapChoice.ensure(pick))) return;
          if (last && last.wms) s.wms = last.wms;
          if (last && last.tiles) s.tiles = last.tiles;
          s.basemap = pick; s.tone = true;
          keep();
          if (ds && slots) render(ds, slots);
        } });
      }
      /**
       * The switch Karta / 3D (F148): a detailed plan's map or its volumes in 3D; 3D waits while the plan is edited. A comprehensive
       * plan has no heights, so its place stays empty. In Bearbeta the switch is the tabs 2D and 3D beside Tabell (B-124, `subViews`).
       */
      function viewSwitch() {
        if (options.tabs) return null;
        const el = h('div', { class: 'dm-plan-view-switch dm-row-wrap', role: 'group', 'aria-label': t('plan.view.switch'), 'data-plan-view-switch': '' });
        if (s.slag !== 'detaljplan') return el;
        if (editor.editing) s.view = 'map';
        const locked = (id) => id === '3d' && editor.editing;
        const btn = (id, icon) => ui.button({ label: t('plan.view.' + id), icon, size: 'sm', pressed: String(s.view === id), title: t(locked(id) ? 'plan.view.3d.editing' : 'plan.view.' + id + '.hint'), disabled: locked(id) ? '' : null, 'data-plan-view': id, onClick: () => setView(id) });
        el.append(btn('map', 'map'), btn('3d', 'box'));
        return el;
      }
      /**
       * Change between the map and 3D, with the part of the plan in view carried over. @param {string} next map|3d
       * @returns {Promise<void>|false|undefined} false when 3D cannot be shown (while the plan is edited, or a comprehensive plan)
       */
      function setView(next) {
        if (next === '3d' && (editor.editing || s.slag !== 'detaljplan')) return false;
        if (next === s.view) return;
        if (next === '3d' && handle) { try { s.viewBox = handle.ol.proj.transformExtent(handle.viewExtent(), handle.proj, 'EPSG:4326'); } catch (_e) { s.viewBox = null; } }
        else if (next === 'map' && h3) s.viewBox = h3.viewBox();
        s.view = next === '3d' ? '3d' : 'map';
        const sw = slots && slots.center ? slots.center.querySelector('[data-plan-view-switch]') : null;
        if (sw) for (const b of Array.from(sw.querySelectorAll('[data-plan-view]'))) b.setAttribute('pressed', String(b.getAttribute('data-plan-view') === s.view));
        return draw();
      }
      /** Planbestämmelser: the inspector shown (a sheet in narrow windows) with the plan's provisions open and in view. */
      function showProvisions() {
        if (shell.showInspector) shell.showInspector();
        const el = /** @type {any} */ (slots && slots.right ? slots.right.querySelector('[data-plan-provisions]') : null);
        if (!el) return;
        el.open = true;
        el.scrollIntoView({ block: 'start', behavior: 'auto' });
        const summary = el.querySelector('summary');
        if (summary) summary.focus();
      }
      /**
       * The background map at the bottom of the left panel, a map layer of its own (F144 a): the map's grid (Web Mercator, or the
       * plan's own with north up as on the plan map), the background map and its service. Built on each drawing.
       */
      async function fillLeft(dataset, target) {
        const grid = planGrid();
        // The orthophotos whose service offers the map's grid (Web Mercator or the plan's own).
        const orthos = await basemapChoice.options({ grid: s.projection === 'plan' ? grid : 0 });
        const choices = [{ value: 'none', label: t('map.basemap.none') }].concat(s.projection === 'web' ? [{ value: 'osm', label: t('map.basemap.osm') }] : [], orthos, [{ value: 'wms', label: t('map.basemap.wms') }], s.projection === 'web' ? [{ value: 'tiles', label: t('map.basemap.tiles') }] : []);
        // A remembered background map that the map no longer offers, or whose service is not entered, is not drawn.
        if (restored) {
          restored = false;
          s.basemap = memory.within(s.basemap, choices.filter((c) => (c.value !== 'wms' || (s.wms && s.wms.url && s.wms.layers)) && (c.value !== 'tiles' || (s.tiles && s.tiles.template))));
        }
        if (s.basemap.startsWith('ortho-') && !orthos.some((o) => o.value === s.basemap)) { ui.toast.show(t('map.projection.ortho', { name: t('map.basemap.' + s.basemap), crs: geo.crsLabel(grid) }), { kind: 'info', timeout: 9000 }); s.basemap = 'none'; }
        const projectionSel = /** @type {any} */ (h('dm-select', { label: t('map.projection'), 'data-plan-projection': '' }));
        projectionSel.options = [{ value: 'web', label: t('map.projection.web') }, { value: 'plan', label: geo.crsLabel(grid) }];
        projectionSel.value = s.projection;
        projectionSel.addEventListener('change', () => {
          s.projection = projectionSel.value;
          if (s.projection === 'plan' && (s.basemap === 'osm' || s.basemap === 'tiles')) { ui.toast.show(t(s.basemap === 'osm' ? 'map.projection.osm' : 'map.projection.tiles', { crs: geo.crsLabel(grid) }), { kind: 'info', timeout: 9000 }); s.basemap = 'none'; }
          keep();
          render(dataset, target);
        });
        // OpenStreetMap and OGC API – Tiles exist in Web Mercator only; an orthophoto in the grids its service offers; a WMS can be
        // asked for in either system.
        const basemapSel = /** @type {any} */ (h('dm-select', { label: t('map.basemap.service'), 'data-plan-basemap': '' }));
        basemapSel.options = choices;
        basemapSel.value = s.basemap;
        basemapSel.addEventListener('change', async () => {
          if (!(await basemapChoice.ensure(basemapSel.value))) { basemapSel.value = s.basemap; return; }
          if (basemapSel.value === 'wms' && !(s.wms && s.wms.url && s.wms.layers)) {
            const w = await wmsDialog();
            if (!w) { basemapSel.value = s.basemap; return; }
            s.wms = w;
          }
          if (basemapSel.value === 'tiles' && !(s.tiles && s.tiles.template)) {
            const picked = await tilesDialog.open(s.tiles);
            if (!picked) { basemapSel.value = s.basemap; return; }
            s.tiles = picked;
          }
          s.basemap = basemapSel.value;
          s.tone = false;
          keep();
          orthoLoad = basemapChoice.isView(s.basemap);
          render(dataset, target);
        });
        // Sweden's orthophoto covers the view it was read for; after a move the person reads it for the new view.
        const orthoBtn = basemapChoice.isView(s.basemap) ? ui.button({ label: basemapChoice.viewLabels(s.basemap).label, icon: 'image', size: 'sm', title: basemapChoice.viewLabels(s.basemap).hint, 'data-map-ortho-load': '', onClick: () => { if (handle) loadOrtho(handle, true); } }) : null;
        const wmsEdit = s.basemap === 'wms' ? ui.button({ label: t('map.wms.edit'), icon: 'pencil', size: 'sm', title: t('map.wms.edit.hint'), 'data-plan-wms-edit': '', onClick: async () => { const w = await wmsDialog(); if (w) { s.wms = w; keep(); draw(); } } }) : null;
        const tilesEdit = s.basemap === 'tiles' ? ui.button({ label: t('map.tiles.edit'), icon: 'pencil', size: 'sm', title: t('map.tiles.edit.hint'), 'data-plan-tiles-edit': '', onClick: async () => { const picked = await tilesDialog.open(s.tiles); if (picked) { s.tiles = picked; keep(); draw(); } } }) : null;
        // The background maps from services belong to the tier BIM och GIS (platform/tier); the plan itself stays in Dokument.
        const services = tier.shows('map.basemap');
        // A plan that names no grid: the one assumed, said so, and the person's choice of another (F513 a).
        let gridPart = null;
        if (!ownGrid() && s.slag === 'detaljplan') {
          const gridSel = /** @type {any} */ (h('dm-select', { label: t('plan.crs.choose'), 'data-plan-grid': '' }));
          gridSel.options = GRIDS.filter((c) => geo.proj4Def(c)).map((c) => ({ value: String(c), label: geo.crsText(c) }));
          gridSel.value = String(grid);
          gridSel.addEventListener('change', () => { s.grid = Number(gridSel.value); keep(); render(dataset, target); });
          gridPart = h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-warn', 'data-plan-crs-assumed': '', text: t('plan.crs.assumed', { crs: geo.crsText(grid) }) }), gridSel);
        }
        replace(leftEl, collapsible.create({ heading: t('map.basemap'), memory: 'plan.panel', fold: 'basemap', attrs: { 'data-plan-basemap-layer': '' } },
          gridPart, projectionSel, services ? basemapSel : null, services ? h('div', { class: 'dm-row-wrap' }, wmsEdit, tilesEdit, orthoBtn) : null));
      }
      /** The background map's part of the left panel, for the mode to put under its list (F144 a). */
      const leftPanel = () => leftEl;

      async function draw() {
        if (!mapEl || !ds) return;
        const my = ++seq;
        if (handle) { handle.finalize(); handle = null; }
        if (h3) { h3.destroy(); h3 = null; }
        if (unOverlays) { unOverlays(); unOverlays = null; }
        mapEl.replaceChildren();
        if (editor.editing || s.slag !== 'detaljplan') s.view = 'map';
        if (s.view === '3d') { await draw3d(my); return; }
        try {
          // One layer per source layer, theme or object type, each with its symbol (ui/viz/layer-list); hidden ones are drawn as hidden.
          symbols = layerList.symbols(s.layers);
          const def = { basemap: s.basemap, wms: s.wms || undefined, tiles: s.tiles || undefined, custom: { url: '', attribution: '' } };
          const hd = await olPlan.create(mapEl, {
            crs: s.projection === 'plan' ? planGrid() : 3857, rows: s.rows, slag: s.slag, layers: s.layers, symbols, hidden: s.hidden, entryOf,
            basemap: tier.shows('map.basemap') ? def : null, basemapTone: s.tone, room: s.slag === 'detaljplan' ? sheetRoom() : 1, tileFactory: options.tileFactory, labels: s.labels, labelText,
            onPick: (rows, opts) => mapPick(rows, opts), onBox: (rows, add, listed) => { setBoxMode(false); boxPick(rows, add, listed); }, boxMode: () => s.boxMode, onFit: fit, hiddenCats: s.hiddenCats,
            // While the plan is edited a click on a boundary chooses the area, as the editing tools expect.
            onPickBoundary: (b) => { if (editor.editing) return false; pickBoundary(b); return true; },
            // The buildings checked against this plan in Kontrollera, as their outlines (P4).
            buildings: checkedBuildings(),
            // The part of the map in view, for the plan sheet's *Kartvyn i Bearbeta* (F519 a), once the map has stopped moving.
            onMoved: () => { clearTimeout(viewTimer); viewTimer = setTimeout(() => { if (handle && handle.viewBox) memory.rememberView(ds.id, handle.viewBox()); }, 400); },
          });
          if (my !== seq) { hd.finalize(); return; }
          handle = hd;
          if (hd.info.basemapDenied) ui.toast.show(t('map.basemap.denied'), { kind: 'warn' });
          basemapChoice.notifyKey(hd.info, () => { orthoLoad = true; draw(); });
          if (hd.info.basemapProjection) ui.toast.show(t('map.projection.osm', { crs: geo.crsLabel(planGrid()) }), { kind: 'info', timeout: 9000 });
          layerCtl = layerList.create({ layers: s.layers, symbols, hidden: s.hidden, onChange: onLayers, onAll });
          // The boundaries the plan has, for the list of provisions (when every layer shows the map drew them all).
          s.lineTypes = s.hidden.size ? null : hd.lineTypes.slice();
          // Avmarkera (Esc) lets go of the edit tool at work first (B-129), then ends Markera med rektangel, then clears the choice.
          if (barEl) barEl.actions = Object.assign({}, hd.adapter, { select: () => setBoxMode(false), selectBox: () => setBoxMode(true), selectMany, deselect: () => { if (measurer.escape() || editor.escape()) return; if (s.boxMode) setBoxMode(false); else pick([]); } }, editor.barActions());
          // The other datasets shown over the plan (ui/viz/map-overlays), before the map fits them all; a feature chosen on one
          // lets go of the plan's areas chosen.
          if (options.overlays) {
            await options.overlays.attach(hd, ds, { hostLayers: s.layers, fit, refresh: () => { renderInspector(); if (barEl) barEl.sync(); }, onSelect: (o) => { if ((o && o.add) || s.many) return; s.picked = []; s.selected = null; highlightPicked(); } });
            if (my !== seq) return;
            if (options.overlays.shown.length) fit();
          }
          editor.mapDrawn(hd);
          measurer.mapDrawn();
          // The part of the plan that was in view in 3D.
          if (s.viewBox) { const box = s.viewBox; s.viewBox = null; try { hd.view.fit(hd.ol.proj.transformExtent(box, 'EPSG:4326', hd.proj), { size: hd.map.getSize(), duration: 0 }); } catch (_e) { /* the map fits the plan */ } }
          // A section's areas stay marked, and the chosen areas chosen, when the map is drawn again (another background map or grid).
          if (s.marked.length) markObjects(s.marked, { fit: true });
          highlightPicked();
          if (ai) ai.mapDrawn();
          mapEl.setAttribute('data-plan-layers-drawn', String(s.layers.length));
          syncBox();
          openPending();
          renderInspector();
          // Sweden's orthophoto for the plan's extent, under the plan objects, once the map has fitted them.
          if (hd.info.basemapView) { const ortho = orthoLoad; orthoLoad = false; await hd.ready; await loadOrtho(hd, ortho); }
        } catch (err) {
          if (my !== seq) return;
          replace(mapEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          shell.log(String((err && err.message) || err), 'error');
        }
      }
      /**
       * The plan in 3D (viz/plan-3d): its volumes, the areas chosen and the layers shown, the background map as the ground's picture
       * (the same consent and addresses as the map; Sweden's orthophoto read for the plan's extent), and the view bar wired to it.
       */
      async function draw3d(my) {
        try {
          const def = { basemap: s.basemap, wms: s.wms || undefined, tiles: s.tiles || undefined, custom: { url: '', attribution: '' } };
          const hd = await plan3d.create(mapEl, {
            rows: s.rows, layers: s.layers, hidden: s.hidden, entryOf, basemap: tier.shows('map.basemap') ? def : null, basemapTone: s.tone, tileFactory: options.tileFactory,
            box: s.viewBox, label: t('plan.3d.label'), onPick: (rows, opts) => mapPick(rows, opts), groundKey: ds.id,
            onBox: (rows, add) => { setBoxMode(false); boxPick(rows, add); }, boxMode: () => s.boxMode,
            // The other datasets shown over the plan map lie on the ground, drawn again when what is shown changes.
            groundLayers: options.overlays && options.overlays.shown.length ? (ol, proj) => options.overlays.groundLayers(ol, proj) : undefined, buildings: checkedBuildings(),
            image: (ground) => basemapChoice.drawView(ground, { load: true }),
          });
          s.viewBox = null;
          if (my !== seq) { hd.destroy(); return; }
          h3 = hd;
          if (options.overlays && options.overlays.onChange) unOverlays = options.overlays.onChange(() => { if (h3 === hd) { s.viewBox = hd.viewBox(); draw(); } });
          const note = h('div', { class: 'dm-plan-3d-note', role: 'status', 'data-plan-3d-note': '' }, h('span', { text: t('plan.3d.note', { n: hd.info.volumes }) }), hd.info.absolute ? h('span', { class: 'dm-block', text: t('plan.3d.absolute', { n: hd.info.absolute }) }) : null);
          // The ground from Lantmäteriet's terrain model, on the person's press only (its consent and key, api/heights).
          const relief = ui.button({ label: t('plan.3d.terrain'), icon: 'chart-area', size: 'sm', title: t('plan.3d.terrain.hint'), 'data-plan-3d-terrain-button': '',
            onClick: async () => {
              relief.disabled = true;
              try {
                await D.ensure(['api']);
                const r = await hd.setTerrain((pts) => D.require('api/heights').at(pts));
                if (h3 !== hd) return;
                if (!r.ok) { ui.toast.show(t('plan.3d.terrain.none'), { kind: 'warn' }); relief.disabled = false; return; }
                lead.textContent = t('plan.3d.terrain.done', { relief: i18n.formatNumber(Math.round(r.relief * 10) / 10), base: i18n.formatNumber(Math.round(r.base * 10) / 10) }) + (r.absolute ? ' ' + t('plan.3d.terrain.absolute', { n: r.absolute }) : '');
                if (absNote) absNote.remove();
                relief.remove();
                measurer3d.viewDrawn();
              } catch (err) {
                relief.disabled = false;
                ui.toast.show(String((err && err.message) || err), { kind: 'error' });
              }
            } });
          const lead = /** @type {HTMLElement} */ (note.firstChild);
          const absNote = hd.info.absolute ? /** @type {HTMLElement} */ (note.children[1]) : null;
          note.appendChild(h('span', { class: 'dm-block' }, relief));
          // The plan's building rights as a volume model in IFC, a model dataset of its own (P4).
          if (s.slag === 'detaljplan' && hd.info.volumes > 0) {
            const volumesBtn = ui.button({ label: t('planvolumes.save'), icon: 'box', size: 'sm', variant: 'ghost', title: t('planvolumes.save.hint'), 'data-plan-3d-volumes': '',
              onClick: async () => {
                volumesBtn.disabled = true;
                try {
                  const made = await D.ensure(['kontrollera'], () => D.require('data/plan-volumes')).then((m) => m.create(ds.id));
                  ui.toast.show(t('planvolumes.created', { name: made.meta.name, n: made.zones }) + (made.absolute ? ' ' + t('planvolumes.absolute', { n: made.absolute }) : ''), { kind: 'ok' });
                } catch (err) {
                  D.log('plan-view', err);
                  ui.toast.show(String((err && err.message) || err), { kind: 'error' });
                }
                volumesBtn.disabled = false;
              } });
            note.appendChild(h('span', { class: 'dm-block' }, volumesBtn));
          }
          // The building checked against this plan, seen from four quarters, as a page for the neighbours' hearing (P4, L4).
          if (checkedBuildings().length) {
            note.appendChild(h('span', { class: 'dm-block' }, ui.button({ label: t('hearing.save'), icon: 'file-output', size: 'sm', variant: 'ghost', title: t('hearing.save.hint'), 'data-plan-3d-hearing': '',
              onClick: () => { if (h3 === hd) saveHearing(hd).catch((err) => { D.log('plan-view', err); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }); } })));
          }
          mapEl.appendChild(note);
          if (barEl) barEl.actions = Object.assign({}, hd.adapter, { select: () => setBoxMode(false), selectBox: () => setBoxMode(true), selectMany, deselect: () => { if (measurer3d.escape()) return; if (s.boxMode) setBoxMode(false); else pick([]); } });
          measurer3d.viewDrawn();
          symbols = layerList.symbols(s.layers);
          layerCtl = layerList.create({ layers: s.layers, symbols, hidden: s.hidden, onChange: onLayers, onAll });
          highlightPicked();
          mapEl.setAttribute('data-plan-layers-drawn', String(s.layers.length));
          syncBox();
          openPending();
          renderInspector();
          await hd.ready;
          if (my !== seq || h3 !== hd) return;
          if (hd.info.basemapDenied) ui.toast.show(t('map.basemap.denied'), { kind: 'warn' });
          else if (hd.info.ground === 'cors' || hd.info.ground === 'failed') note.appendChild(h('span', { class: 'dm-block', 'data-plan-3d-ground-note': hd.info.ground, text: t('plan.3d.ground.' + hd.info.ground) }));
          basemapChoice.notifyKey(hd.info, () => draw());
        } catch (err) {
          if (my !== seq) return;
          replace(mapEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          shell.log(String((err && err.message) || err), 'error');
        }
      }
      /**
       * The page for the neighbours' hearing (docgen/neighbour-page): the plan, and per building checked against it the model by
       * name, its height and area as the check measured them and the check's result; the view from four quarters; saved as an HTML
       * file. @param {any} hd the 3D view
       */
      async function saveHearing(hd) {
        const list = checkedEntries();
        if (!list.length || !ds) return;
        const nameOf = (id) => { const m = (ctx.store.get().datasets || []).find((d) => d.id === id); return m ? m.name : ''; };
        const names = list.map((c) => nameOf(c.modelId)).filter(Boolean);
        const title = names.join(', ');
        const views = hd.pictures().map((v) => ({ label: t('hearing.view.' + v.key), src: v.src }));
        const n = (v) => i18n.formatNumber(Math.round(Number(v) * 10) / 10);
        const facts = [{ label: t('hearing.plan'), value: ds.name }];
        for (const c of list) {
          const parts = [`${t('hearing.height')} ${n(c.height)} m`];
          if (Number.isFinite(c.area)) parts.push(`${t('hearing.area')} ${n(c.area)} m²`);
          parts.push(t(c.failed ? 'hearing.result.fail' : 'hearing.result.ok'));
          facts.push({ label: `${t('hearing.model')}: ${nameOf(c.modelId)}`, value: parts.join(' · ') });
        }
        const html = await D.require('docgen/neighbour-page').build({
          title: t('hearing.title', { model: title }), intro: t('hearing.intro', { model: title, plan: ds.name }), facts, views,
          note: t('hearing.note'), generatedText: D.t('dash.html.generated', { date: i18n.formatDateTime(new Date()) }),
        });
        const files = ctx.services.files;
        files.download(html, files.safeName(t('hearing.title', { model: title }), 'html'));
        ui.toast.show(t('hearing.saved'), { kind: 'ok' });
      }
      /** The buildings checked against this plan in Kontrollera, the latest for each model (else the latest check alone). */
      function checkedEntries() {
        const st = ctx.store.get();
        const all = Array.isArray(st.planBuildings) && st.planBuildings.length ? st.planBuildings : st.planCheck ? [st.planCheck] : [];
        return ds ? all.filter((c) => c && c.planId === ds.id && Array.isArray(c.ring)) : [];
      }
      /**
       * The buildings checked against this plan (data/plan-check, F169 d, P4): each footprint, height and whether a check failed,
       * for the map and the 3D view, with its own shape to load (its parts are kept per version, so the check has read them).
       * @returns {Array<{ring: number[][], height: number, failed: boolean, name: string, load?: Function}>}
       */
      function checkedBuildings() {
        return checkedEntries().map((c) => ({
          ring: c.ring, height: Number(c.height) || 0, failed: !!c.failed, name: c.name || '',
          load: c.modelId && Number.isFinite(c.base)
            ? (toLocal) => D.ensure(['kontrollera'], () => D.require('data/plan-meter')).then((meter) => meter.shapeOf(c.modelId, c.base, toLocal))
            : undefined,
        }));
      }
      /** The chosen areas drawn with a heavy edge in the error colour, above the others. */
      function highlightPicked() {
        if (handle) { handle.highlight(s.picked); if (handle.highlightBoundary) handle.highlightBoundary(s.boundary ? s.boundary.coords : null); }
        else if (h3) h3.highlight(s.picked);
        else if (mapEl) mapEl.setAttribute('data-plan-picked', String(s.picked.length));
        if (barEl) barEl.sync();
      }
      /**
       * Choose areas: `toggle` adds or removes each (Shift-click), `add` adds them (Shift and a rectangle), else they are the only
       * ones chosen; none clears the choice. The inspector lists them and the sections that concern them.
       * @param {any[]} rows @param {{toggle?: boolean, add?: boolean, keepList?: boolean}} [opts]
       */
      function pick(rows, opts = {}) {
        // A choice made elsewhere (the legend, the provisions, Avmarkera) lets go of the list of areas under the click or rectangle.
        if (!opts.keepList) { s.stack = []; s.stackFrom = ''; }
        let next;
        if (opts.toggle) { next = s.picked.slice(); for (const r of rows) { const i = next.indexOf(r); if (i >= 0) next.splice(i, 1); else next.push(r); } }
        else if (opts.add) next = s.picked.concat(rows.filter((r) => !s.picked.includes(r)));
        else next = rows.slice();
        // A category hidden by the legend's eye is never chosen.
        if (s.hiddenCats.size) next = next.filter((r) => !categoryHidden(r));
        // A choice on the plan lets go of the feature chosen on another dataset over it, unless it is added to (Mät's distance to it).
        if (options.overlays && !opts.toggle && !opts.add) options.overlays.clear();
        s.boundary = null;
        s.picked = next;
        s.selected = next[next.length - 1] || null;
        highlightPicked();
        renderInspector();
      }
      /**
       * The use an area is counted under in Mät (M2): a detailed plan's use by its designation, a comprehensive plan's land and
       * water use by its category; null for the rest. @param {any} r @returns {string|null}
       */
      function useOf(r) {
        if (s.slag === 'oversiktsplan') { const sy = opSymbols.symbolOf(r); return sy.group === 'markochvattenanvandning' && sy.mark === 'polygon' ? sy.label : null; }
        return r.objekttyp === 'anvandning' ? String(r.beteckning || r.formulering || '–') : null;
      }
      /**
       * The property provision an area is counted under in Mät: a detailed plan's by its designation and wording, shortened;
       * null for the rest. @param {any} r @returns {string|null}
       */
      function propOf(r) {
        if (s.slag === 'oversiktsplan' || r.objekttyp !== 'egenskap') return null;
        const text = [r.beteckning, r.formulering].map((v) => String(v || '').trim()).filter(Boolean).join(' ') || '–';
        return text.length > 70 ? text.slice(0, 69) + '…' : text;
      }
      /** Whether a row's category is hidden by the legend's eye (a comprehensive plan's; viz/op-symbols' keys). @param {any} r */
      const categoryHidden = (r) => s.slag === 'oversiktsplan' && s.hiddenCats.has(opSymbols.symbolOf(r).key);
      /**
       * A choice made on the map: a tap or click chooses the area alone and a tap on the area that is chosen alone lets it go;
       * with Markera flera on (the view bar, for fingers), a long press, Shift or Ctrl it is added or taken away instead.
       * @param {any[]} rows @param {{toggle?: boolean, tap?: boolean}} [opts]
       */
      function mapPick(rows, opts = {}) {
        const toggle = !!opts.toggle || s.many;
        // Everything under the point, the one on top first, listed in the inspector to choose among (with Markera flera, added to
        // the list); a click without it (the 3D view) lets the list go.
        if (Array.isArray(opts.stack)) {
          const here = rows.filter((r) => !opts.stack.includes(r)).concat(opts.stack);
          s.stack = toggle && s.stackFrom ? s.stack.concat(here.filter((r) => !s.stack.includes(r))) : here;
          s.stackFrom = toggle && s.stackFrom === 'box' ? 'box' : 'point';
        } else if (!toggle) { s.stack = []; s.stackFrom = ''; }
        if (!toggle && opts.tap && rows.length === s.picked.length && rows.every((r) => s.picked.includes(r))) { pick([], { keepList: true }); return; }
        // What was clicked is shown in Planbestämmelser too: its heading opened and its line marked and in view.
        s.reveal = true;
        pick(rows, { toggle, keepList: true });
      }
      /**
       * The objects a rectangle meets, the one on top first: chosen (added with Shift) and listed in the inspector, with the plan
       * area it meets listed but not chosen. @param {any[]} rows @param {boolean} [add] @param {any[]} [listed] rows and the plan area
       */
      function boxPick(rows, add, listed) {
        const here = listed || rows;
        s.stack = add && s.stackFrom ? s.stack.concat(here.filter((r) => !s.stack.includes(r))) : here.slice();
        s.stackFrom = 'box';
        pick(rows, { add, keepList: true });
      }
      /** A boundary line clicked on the map: chosen alone (a second click lets it go), and its line in Planbestämmelser shown. @param {{type: string, coords: number[][]}} b */
      function pickBoundary(b) {
        const same = s.boundary && s.boundary.type === b.type && JSON.stringify(s.boundary.coords) === JSON.stringify(b.coords);
        pick([]);
        if (same) return;
        s.boundary = b; s.reveal = true;
        highlightPicked();
        renderInspector();
      }
      /** Markera flera on or off (the view bar): every tap on an area then adds it or takes it away. */
      function selectMany() {
        s.many = !s.many;
        syncBox();
        if (s.many) ui.toast.show(t('plan.select.many.on'), { kind: 'info' });
      }
      /** Show or hide one category of a comprehensive plan (the legend's eye); its areas are let go when it is hidden. @param {string} key */
      function toggleCategory(key) {
        if (s.hiddenCats.has(key)) s.hiddenCats.delete(key); else s.hiddenCats.add(key);
        if (handle) handle.setHiddenCategories(s.hiddenCats);
        pick(s.picked, { add: false });
      }
      /** Visa alla in the layer list shows every category again too. @param {boolean} visible */
      function onAll(visible) {
        if (!visible || !s.hiddenCats.size) return;
        s.hiddenCats.clear();
        if (handle) handle.setHiddenCategories(s.hiddenCats);
      }
      /**
       * Choose every shown area that a rectangle meets, the plan boundary aside.
       * @param {number[]} extent [minX, minY, maxX, maxY] in the map's coordinates @param {boolean} [add] add them to the areas chosen
       */
      function selectBox(extent, add) {
        if (!handle) return [];
        const ol = handle.ol;
        const poly = ol.geom.Polygon.fromExtent(extent);
        const hits = handle.rowsIn(poly);
        boxPick(hits, add, handle.rowsIn(poly, true));
        return hits;
      }
      /** Markera med rektangel on or off: the next drag draws a rectangle; Esc or a click on Markera turns it off. @param {boolean} on */
      function setBoxMode(on) {
        s.boxMode = !!on;
        syncBox();
        if (s.boxMode) ui.toast.show(t('plan.select.box.on'), { kind: 'info' });
      }
      /** The view bar and the map show whether Markera med rektangel is on. */
      function syncBox() {
        if (barEl) barEl.sync();
        if (mapEl) { mapEl.toggleAttribute('data-plan-box-mode', s.boxMode); mapEl.toggleAttribute('data-plan-many', s.many); }
      }
      /** A search hit: the plan object chosen and in view. */
      function openPending() {
        const pending = ctx.store.get().openPlanObject;
        if (!pending || !s.id || pending.datasetId !== s.id) return;
        ctx.store.set({ openPlanObject: null });
        const row = s.byId.get(planLinks.key(pending.objektid)) || s.rows.find((r) => String(r.objektid) === String(pending.objektid));
        if (!row) return;
        pick([row]);
        if (handle) handle.zoomTo([row]);
      }
      /** Fit the map to the plan and the other datasets shown over it. */
      function fit() { if (h3) h3.fit(); else if (handle) handle.fit(options.overlays ? options.overlays.bounds() : null); }
      /** The designations shown or not. */
      function updateLabels() { if (handle) handle.setLabels(s.labels); }
      /** The layer list changed what shows: the map and the labels follow, and the plan remembers it. */
      function onLayers(hidden) {
        s.hidden = hidden;
        if (handle) handle.setHidden(hidden);
        if (h3) h3.setHidden(hidden);
        if (legendCtl) legendCtl.update(hidden);
        layerList.remember(s.id, hidden);
      }
      /**
       * Mark a section's areas on the map (above the layers, shown or not) and fit the view to them; none clears the marking.
       * @param {string[]} ids objects' identities @param {{fit?: boolean}} [opts]
       */
      function markObjects(ids, opts = { fit: true }) {
        s.marked = (ids || []).slice();
        const wanted = new Set(s.marked.map(planLinks.key));
        const rows = wanted.size ? s.rows.filter((r) => r.geometri && wanted.has(planLinks.key(r.objektid))) : [];
        const n = handle ? handle.mark(rows) : 0;
        if (mapEl) mapEl.setAttribute('data-plan-marked', String(n));
        if (n && opts.fit && handle) handle.fitMarks();
        renderInspector();
      }

      /** Save the plan as a map chart for Visualisera: uses coloured by Boverket's colour names, the rest as outlines. */
      async function saveChart() {
        const name = await ui.dialog.prompt(t('viz.name'), { title: t('map.save.chart'), value: t('map.chart.default', { name: ds.name }) });
        if (!name) return;
        try {
          const cols = await datasets.columns(ds.id);
          const record = charts.create('map', ds, name.trim());
          const def = D.require('viz/plan-map').defOf(Object.assign({}, ds, { plan: Object.assign({}, ds.plan, { slag: s.slag }) }), cols);
          def.basemap = s.basemap;
          if (s.basemap === 'wms' && s.wms) def.wms = Object.assign({}, s.wms);
          if (s.basemap === 'tiles' && s.tiles) def.tiles = Object.assign({}, s.tiles);
          record.map = def;
          // The chart is a web map; a view in the plan's grid has other zoom levels, so the chart fits the plan instead.
          if (handle && s.projection !== 'plan') record.map.view = handle.viewLeaflet();
          record.thumbnail = await leaflet.thumbnail(record).catch(() => null);
          const saved = await charts.save(record);
          shell.log(t('viz.saved.toast', { name: saved.name }), 'ok');
          ui.toast.show(t('viz.saved.toast', { name: saved.name }), { kind: 'ok', action: { label: t('map.open.visualisera'), onClick: () => { store.set({ openChartId: saved.id }); shell.activate('visualisera'); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /**
       * A WMS background: the service's address, the layer (typed, or picked from the service's capabilities after consent), and
       * the attribution. In the plan's grid a layer the service does not offer in that system is pointed out. Null when cancelled.
       */
      async function wmsDialog() {
        const w = Object.assign({ url: '', layers: '', format: 'image/png', transparent: false, attribution: '', version: '1.3.0' }, s.wms || {});
        const field = (label, value, attrs) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs || {}))); el.value = value || ''; return el; };
        const url = field(t('map.wms.url'), w.url, { placeholder: 'https://…/wms', help: t('map.wms.url.help'), 'data-plan-wms-url': '' });
        const layers = field(t('map.wms.layers'), w.layers, { help: t('map.wms.layers.help'), 'data-plan-wms-layers': '' });
        const attribution = field(t('map.custom.attribution'), w.attribution);
        const transparent = /** @type {any} */ (h('dm-switch', { label: t('map.wms.transparent') }));
        transparent.checked = !!w.transparent;
        const picked = h('div');
        const note = h('p', { class: 'dm-help dm-small', 'data-plan-wms-note': '' });
        const read = /** @type {any} */ (ui.button({ label: t('map.wms.read'), icon: 'refresh-cw', size: 'sm', title: t('map.wms.read.hint'), onClick: async () => {
          if (!url.value.trim()) return;
          read.setAttribute('loading', '');
          try {
            const list = await leaflet.wmsLayers(url.value.trim());
            const sel = /** @type {any} */ (h('dm-select', { label: t('map.wms.pick') }));
            sel.options = list.map((l) => ({ value: l.id, label: l.name !== l.id ? `${l.name} (${l.id})` : l.id }));
            sel.value = list.some((l) => l.id === layers.value) ? layers.value : list[0].id;
            const check = () => {
              layers.value = sel.value;
              const l = list.find((x) => x.id === sel.value);
              const code = 'EPSG:' + planGrid();
              note.textContent = l && s.projection === 'plan' && l.crs && l.crs.length && !l.crs.includes(code) ? t('map.wms.crs.missing', { crs: geo.crsText(planGrid()) }) : '';
            };
            sel.addEventListener('change', check);
            replace(picked, sel);
            check();
          } catch (err) {
            replace(picked, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          }
          read.removeAttribute('loading');
        } }));
        const ok = await ui.dialog.open({
          title: t('map.basemap.wms'),
          body: h('div', { class: 'dm-stack', 'data-plan-wms-dialog': '' }, h('p', { class: 'dm-help', text: t('map.wms.dialog.hint', { crs: s.projection === 'plan' ? geo.crsText(planGrid()) : 'Web Mercator (EPSG:3857)' }) }), url, h('div', { class: 'dm-row-end' }, layers, read, mapLogin.button(() => String(url.value || '').trim())), picked, note, transparent, attribution),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('common.ok'), variant: 'primary', value: true, primary: true }],
        });
        if (!ok) return null;
        const out = { url: String(url.value || '').trim(), layers: String(layers.value || '').trim(), format: w.format || 'image/png', transparent: !!transparent.checked, attribution: String(attribution.value || '').trim(), version: w.version || '1.3.0' };
        if (!leaflet.wmsSource(out)) { ui.toast.show(t('map.wms.incomplete'), { kind: 'warn' }); return null; }
        return out;
      }
      /** The provisions as a Markdown file (the list on a plan map). */
      function exportProvisions() {
        const labels = { plan: t('plan.slag.detaljplan'), beteckning: t('plan.field.beteckning'), kommun: t('plan.field.kommun'), status: t('plan.field.status'), lagakraft: t('plan.field.lagakraft') };
        for (const typ of plan.OBJECT_TYPES) labels[typ] = t('plan.type.' + typ);
        const md = plan.provisionsMarkdown(s.info || {}, s.rows, labels);
        files.download(new Blob([md], { type: 'text/markdown;charset=utf-8' }), files.safeName(ds.name, 'md'));
      }

      // ---- inspector ----
      function renderInspector() {
        if (!slots) return;
        const items = [];
        // The plan followed in QGIS first: its state, Ta in senaste sparningen and Avsluta redigeringen.
        const edit = editApps.session(ctx, ds);
        if (edit) items.push(edit);
        const info = s.info || {};
        const kv = /** @type {any} */ (h('dm-kv'));
        // The plan's identity without braces, and a comprehensive plan's status as its planhändelse with its date (F90 a).
        const identity = String(info.objektid || '').replace(/[{}]/g, '').trim();
        const isOp = s.slag === 'oversiktsplan';
        kv.items = [
          info.beteckning ? { label: t('plan.field.beteckning'), value: info.beteckning } : null,
          identity ? { label: t('plan.field.objektid'), value: identity } : null,
          info.kommun || info.kommunkod ? { label: t('plan.field.kommun'), value: [info.kommun, info.kommunkod].filter(Boolean).join(' ') } : null,
          info.typ ? { label: t('plan.field.typ'), value: info.typ } : null,
          info.status ? { label: t(isOp ? 'plan.field.planhandelse' : 'plan.field.status'), value: isOp ? `${info.status} ${info.datumPlanhandelse || ''}`.trim() : info.status } : null,
          info.datumLagakraft ? { label: t('plan.field.lagakraft'), value: info.datumLagakraft } : null,
          info.datumAntagande ? { label: t('plan.field.antagande'), value: info.datumAntagande } : null,
          info.datumOverklagat ? { label: t('plan.field.overklagat'), value: info.datumOverklagat } : null,
          info.datumPaborjat ? { label: t('plan.field.paborjat'), value: info.datumPaborjat } : null,
          info.genomforandetid ? timeItem(info) : null,
          info.diarienummer ? { label: t('plan.field.diarienummer'), value: info.diarienummer } : null,
          info.beslutstyp ? { label: t('plan.field.beslutstyp'), value: info.beslutstyp } : null,
          info.planbeskrivning ? { label: t('plan.field.planbeskrivning'), value: info.planbeskrivning } : null,
          Array.isArray(info.handlingar) && info.handlingar.length ? { label: t('plan.field.handlingar'), value: info.handlingar.map((d) => d.namn).join('; ') } : null,
          typeof info.digitaltUrsprung === 'boolean' ? { label: t('plan.field.digitalt'), value: t(info.digitaltUrsprung ? 'common.yes' : 'common.no') } : null,
          info.anvandbarhet ? { label: t('plan.field.anvandbarhet'), value: info.anvandbarhet } : null,
          info.anteckning ? { label: t('plan.field.note'), value: info.anteckning } : null,
          { label: t('plan.field.objects'), value: i18n.formatNumber(s.rows.length) },
          info.format ? { label: t('plan.field.format'), value: t('plan.format.' + (info.format || 'detaljplan')) } : null,
          info.crs ? { label: t('plan.field.crs'), value: geo.crsText(info.crs) } : null,
          s.rows.some((r) => known(r.underkant) || known(r.overkant)) ? { label: t('plan.field.hojdsystem'), value: geo.heightLabel(info.hojdsystem) || t('plan.hojdsystem.none') } : null,
        ].filter(Boolean);
        // Each section folds in and out, remembered in the browser (dm-collapsible, as Inhämta's groups).
        const fold = (id, heading, children, attrs) => collapsible.create({ heading, memory: 'plan.panel', fold: id, attrs }, children);
        const aboutParts = [kv];
        // A system the app cannot convert: the objects are read, but not drawn in the wrong place.
        if (geo.crsUnknown(info.crs)) aboutParts.push(h('p', { class: 'dm-error dm-small', 'data-plan-crs-unknown': '', text: t('plan.crs.unknown', { crs: String(info.crs) }) }));
        aboutParts.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plan.status.edit'), icon: 'pencil', size: 'sm', title: t('plan.status.edit.hint'), onClick: () => editStatus().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })));
        const archive = archiveBlock(info);
        if (archive) aboutParts.push(archive);
        items.push(fold('about', t('plan.about'), aboutParts, { 'data-plan-about': '' }));
        // What the person chose comes first: the section whose areas are marked (ui/bearbeta/plan-sections) and the areas chosen
        // on the map with the sections that concern them.
        const focus = [];
        const chosen = s.marked.length ? sections.chosenBlock() : null;
        if (chosen) focus.push(chosen);
        // Utpekade och markerade: always there, with what lies under the click or in the rectangle and what is chosen.
        // Whatever was added to it, the list is in the map's order, the one on top first.
        const listed = s.stack.concat(s.picked.filter((r) => !s.stack.includes(r))).filter((r) => !categoryHidden(r));
        focus.push(stackBlock(handle ? handle.topFirst(listed) : listed));
        // One area chosen: what is known of it, under the list when there is one.
        if (s.picked.length === 1 && s.selected) {
          focus.push(fold('selected', t('plan.selected'), [editor.inspector(s.selected) || selectedDetails(s.selected), s.slag === 'oversiktsplan' ? h('p', { class: 'dm-help dm-small', text: t('plan.select.hint') }) : null]));
        } else if (s.boundary) focus.push(fold('selected', t('plan.selected'), [boundaryDetails(s.boundary)]));
        // In edit mode the areas chosen can be linked to a ställningstagande (ui/bearbeta/plan-edit).
        const linking = editor.selection();
        if (linking) focus.push(linking);
        // The ställningstaganden and other sections that concern the areas, each with the way to its text.
        const about = s.picked.length ? sections.forObjects(s.picked) : null;
        if (about) focus.push(about);
        if (s.picked.length === 1 && s.selected && s.selected.objektid) {
          const block = D.require('ui/kinds/comment-block');
          const objekt = s.selected.objektid;
          focus.push(block.create(ctx, ds, block.targetOf(ds, `plan:${objekt}`, s.selected.namn || String(objekt), () => objekt)));
        }
        if (focus.length) items.unshift(h('div', { class: 'dm-stack-sm', 'data-plan-focus': '' }, focus));
        if (ai) items.unshift(ai.el);
        // Layers: the designations on or off, and the layers shown and hidden per file and layer, with counts and symbols
        // (ui/viz/layer-list).
        const labels = /** @type {any} */ (h('dm-switch', { label: t('plan.labels'), 'data-plan-labels-toggle': '' }));
        labels.checked = s.labels;
        labels.addEventListener('change', () => { s.labels = labels.checked; updateLabels(); });
        // Mät (PLAN 29 b): length, area, angle, a perpendicular distance and a point, clicked in the map.
        // Mät in 3D (PLAN 30 a, M3): heights, rises, profiles and the ground's mean level, clicked in the 3D view.
        if (!handle && h3) items.push(fold('measure', t('measure.title'), [measurer3d.block()]));
        if (handle) items.push(fold('measure', t('measure.title'), [measurer.block(), measurer.objects({ chosen: s.picked.filter((r) => !categoryHidden(r)), rows: s.rows, useOf: useOf, propOf: propOf, isBoundary: (r) => r.objekttyp === 'planomrade', other: overlayChosen(), others: !!(options.overlays && options.overlays.shown.length) })], { 'data-plan-measure-fold': '' }));
        items.push(fold('layers', t('map.layers'), [labels, h('div', { class: 'dm-stack-sm dm-plan-layers' }, layerCtl ? layerCtl.list() : null)]));
        // The other datasets over the plan: the feature chosen on one first, else their layers and legend after the plan's.
        const over = options.overlays ? options.overlays.block() : null;
        if (over) { if (options.overlays.selected) items.unshift(over); else items.push(over); }
        if (s.slag === 'detaljplan') {
          // The plan's provisions as on a paper plan map (BFS 2020:6), with the map's own symbols (ui/bearbeta/plan-provisions).
          items.push(planProvisions.create({ rows: s.rows, info, lineTypes: s.lineTypes, entryOf: (r) => (r.katalogreferens && s.entries ? s.entries.get(String(r.katalogreferens).toLowerCase()) || null : null), pick: (rows) => pick(rows),
            chosen: s.picked, chosenLine: s.boundary ? s.boundary.type : null }));
        } else {
          // The legend as on a printed plan map (B-95): the groups of BFS 2024:2 in order, each category in the map's own symbol,
          // and the ställningstaganden of each group's areas; only what shows.
          const layerOf = new Map();
          for (const l of s.layers) for (const r of l.rows || []) layerOf.set(r, l.key);
          legendCtl = opLegend.create({ rows: s.rows, hidden: s.hidden, layerOf: (r) => layerOf.get(r) || '', state: () => ({ hiddenCats: s.hiddenCats, picked: s.picked }),
            toggleCategory, mark: (rows, on) => (on ? pick(rows, { add: true }) : pick(s.picked.filter((r) => !rows.includes(r)))), clear: () => pick([]), statementsFor: (rows) => sections.statementsFor(rows), showStatement: (st) => { sections.reveal(st.avsnitt); sections.choose(st); } });
          items.push(legendCtl.el, h('p', { class: 'dm-help dm-small', 'data-plan-select-hint': '', text: t('plan.select.hint') }), h('p', { class: 'dm-help dm-small', text: t('plan.help.op') }));
        }
        if (!s.selected) { const unplaced = withoutPlace(); if (unplaced) items.push(unplaced); }
        // The focus stays on the legend's eye or category pressed with a key, though the inspector is built anew.
        const act = /** @type {any} */ (document.activeElement);
        const was = act && slots.right.contains(act) ? act.closest('[data-op-eye], [data-op-entry]') : null;
        const again = was ? (was.hasAttribute('data-op-eye') ? ['data-op-eye', was.getAttribute('data-op-eye')] : ['data-op-entry', was.getAttribute('data-op-entry')]) : null;
        replace(slots.right, items);
        if (s.reveal) { s.reveal = false; planProvisions.reveal(slots.right); }
        if (again) {
          const el = /** @type {any} */ (slots.right.querySelector(`[${again[0]}="${CSS.escape(again[1])}"]`));
          if (el) (el.tagName === 'DM-BUTTON' ? el.querySelector('button') || el : el).focus();
        }
      }
      /**
       * An object's words in a list: a comprehensive plan's name or content type, a detailed plan's designation and formulation,
       * the plan area's type.
       */
      const areaText = (r) => (s.slag === 'oversiktsplan' ? r.namn || r.innehallstyp : [r.beteckning, r.formulering].filter(Boolean).join(' ')) || (r.objekttyp === 'planomrade' ? t('plan.type.planomrade') : '') || String(r.objektid || '–');
      /**
       * The list's rows in runs of one level each, in order. @param {any[]} rows @param {(r: any) => {key: string}|null} levelOf
       * @returns {Array<{key: string, rows: any[]}>}
       */
      function levels(rows, levelOf) {
        const out = [];
        for (const r of rows) {
          const l = levelOf(r); const key = l ? l.key : '';
          if (!out.length || out[out.length - 1].key !== key) out.push({ key, rows: [] });
          out[out.length - 1].rows.push(r);
        }
        return out;
      }
      /**
       * The listed rows the plan file stores against the plan map's rules: a row of a lower level (a use, a comprehensive plan's
       * earlier group, an area under its group's lines) after one of a higher level it is listed with, so that a program drawing
       * the file's order puts it on top. The map itself always draws by the rules. @param {any[]} rows @returns {any[]}
       */
      function outOfOrder(rows) {
        if (!handle || !handle.fileRankOf) return [];
        const placed = rows.map((r) => ({ r, l: handle.levelOfRow(r) })).filter((x) => x.l).map((x) => ({ r: x.r, z: x.l.z, at: handle.fileRankOf(x.r) }));
        return placed.filter((a) => placed.some((b) => (a.z < b.z && a.at > b.at) || (a.z > b.z && a.at < b.at))).map((x) => x.r);
      }
      /**
       * Store the listed rows in the plan file in the map's order: they keep the places in the file they had among themselves, but
       * take them level by level, the lowest first, and within a level in the order they had. Every row of the plan then has its
       * place as `ordning` (editor.putInOrder). @param {any[]} rows
       */
      async function fixOrder(rows) {
        const placed = rows.map((r) => ({ r, l: handle.levelOfRow(r) })).filter((x) => x.l).map((x) => ({ r: x.r, z: x.l.z, at: handle.fileRankOf(x.r) }));
        const file = s.rows.slice().sort((a, b) => handle.fileRankOf(a) - handle.fileRankOf(b));
        const slots = placed.map((x) => x.at).sort((a, b) => a - b);
        const wanted = placed.slice().sort((a, b) => a.z - b.z || a.at - b.at);
        slots.forEach((at, i) => { file[at] = wanted[i].r; });
        const n = await editor.putInOrder(file);
        shell.log(t('plan.stack.fixed', { n }), 'ok');
      }
      /** A level's heading: a detailed plan's kind of object, a comprehensive plan's group as the legend names it. @param {string} key */
      const levelText = (key) => (key.startsWith('op:') ? opSymbols.groupLabel(key.slice(3)) : t('plan.stack.level.' + key));
      /**
       * Utpekade och markerade: everything under the point Markera clicked, or that the rectangle met, the one on top of the map
       * first, and whatever else is chosen, each with a box that is ticked while it is chosen: ticking chooses it as well,
       * unticking lets it go. Empty, it says how to fill it. @param {any[]} stack
       */
      function stackBlock(stack) {
        // While the plan is edited each object can be put over or under its neighbour in the list, where both are drawn at the same
        // level (data/plan-edit's ordning); the levels themselves (the uses under the property areas, a comprehensive plan's
        // groups) stay as the plan map's symbols have them.
        const levelOf = (r) => (handle ? handle.levelOfRow(r) : null);
        const level = (r) => { const l = levelOf(r); return l ? l.z : null; };
        // Past a heading an arrow changes the object's kind to that heading's (B-128): a detailed plan's use to a property provision
        // or back, a comprehensive plan's area to the group above or below; where its kind cannot change, the arrow is off.
        const kindAt = (r, other) => {
          const a = levelOf(r); const b = other ? levelOf(other) : null;
          if (!a || !b || a.key === b.key) return '';
          if (a.key.startsWith('op:') && b.key.startsWith('op:')) return editor.NO_GROUP.has(a.key.slice(3)) || editor.NO_GROUP.has(b.key.slice(3)) ? '' : b.key.slice(3);
          return a.key === 'use' && b.key === 'prop' ? 'egenskap' : a.key === 'prop' && b.key === 'use' ? 'anvandning' : '';
        };
        const failed = (err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' });
        const reorder = editor.editing && handle ? (list, i) => {
          const r = list[i]; const z = level(r);
          const next = { up: i > 0 ? list[i - 1] : null, down: i < list.length - 1 ? list[i + 1] : null };
          const arrow = (dir) => {
            const other = next[dir];
            const same = other && z !== null && level(other) === z ? other : null;
            const kind = same || !other ? '' : kindAt(r, other);
            const heading = other && !same && levelOf(other) ? levelText(levelOf(other).key) : '';
            const title = same || !heading ? t('plan.stack.' + dir + '.hint') : kind ? t('plan.stack.kind.' + dir, { heading }) : t('plan.stack.kind.no', { heading });
            const onClick = same ? () => editor.restack(r, same, dir === 'up').catch(failed) : kind ? () => editor.changeKind(r, kind).catch(failed) : undefined;
            return ui.button(Object.assign({ label: t('plan.stack.' + dir), icon: 'arrow-' + dir, 'icon-only': true, variant: 'ghost', size: 'sm', title, disabled: !onClick, onClick, ['data-plan-stack-' + dir]: String(r.objektid || '') }, kind ? { 'data-plan-stack-kind': kind } : {}));
          };
          return h('div', { class: 'dm-row' }, arrow('up'), arrow('down'));
        } : null;
        if (!stack.length) {
          return h('div', { class: 'dm-stack-sm', 'data-plan-stack': '0' }, h('h4', { text: t('plan.stack.title') }), h('p', { class: 'dm-help dm-small', text: t('plan.stack.empty') }));
        }
        const wrong = outOfOrder(stack.slice(0, 200));
        return h('div', Object.assign({ class: 'dm-stack-sm', 'data-plan-stack': String(stack.length), 'data-plan-stack-from': s.stackFrom || 'picked' }, s.picked.length > 1 ? { 'data-plan-picked': String(s.picked.length) } : {}),
          h('h4', { text: t('plan.stack.title.n', { n: stack.length }) }),
          // Under a heading per level of the map (a detailed plan's lines and points, property areas and uses, a comprehensive
          // plan's groups), in the map's order.
          levels(stack.slice(0, 200), levelOf).map((part) => h('div', { class: 'dm-stack-sm', 'data-plan-stack-level': part.key },
            part.key ? h('h5', { class: 'dm-plan-stack-level', text: levelText(part.key) }) : null,
            h('ul', { class: 'dm-plan-provisions dm-plan-stack' }, part.rows.map((r) => h('li', { 'data-plan-stack-area': String(r.objektid || ''), 'data-plan-stack-chosen': s.picked.includes(r) ? '' : null },
              h('div', { class: 'dm-row' },
                h('label', { class: 'dm-check dm-grow' },
                  h('input', { type: 'checkbox', checked: s.picked.includes(r) ? true : null, onchange: () => pick([r], { toggle: true, keepList: true }) }),
                  h('span', { text: areaText(r) })),
                reorder ? reorder(stack, stack.indexOf(r)) : null)))))),
          stack.length > 200 ? h('p', { class: 'dm-help dm-small', text: t('plan.select.more', { n: stack.length - 200 }) }) : null,
          h('p', { class: 'dm-help dm-small', text: t('plan.stack.hint') }),
          reorder ? h('p', { class: 'dm-help dm-small', 'data-plan-stack-order': '', text: t(s.slag === 'oversiktsplan' ? 'plan.stack.order.op' : 'plan.stack.order.dp') + ' ' + t(s.slag === 'oversiktsplan' ? 'plan.stack.kind.op' : 'plan.stack.kind.dp') }) : null,
          // The file's own order against the rules: said always, put right while the plan is edited.
          wrong.length ? h('div', { class: 'dm-stack-sm', 'data-plan-stack-wrong': String(wrong.length) },
            h('p', { class: 'dm-help dm-small', text: t('plan.stack.wrong', { n: wrong.length }) }),
            editor.editing ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plan.stack.fix'), icon: 'list-ordered', size: 'sm', title: t('plan.stack.fix.hint'), 'data-plan-stack-fix': '', onClick: () => fixOrder(stack).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })) : null) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plan.select.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.select.clear.hint'), 'data-plan-picked-clear': '', onClick: () => pick([]) })));
      }
      /** What is known about the plan's standing, kept with the dataset: its status, when it gained legal force, and a note. */
      async function editStatus() {
        const info = s.info || {};
        const field = (label, value) => { const el = /** @type {any} */ (h('dm-input', { label })); el.value = value || ''; return el; };
        const status = field(t('plan.field.status'), info.status);
        const date = field(t('plan.field.lagakraft'), info.datumLagakraft);
        const note = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('plan.field.note') }));
        note.value = info.anteckning || '';
        const ok = await ui.dialog.open({ title: t('plan.status.edit'), body: h('div', { class: 'dm-stack' }, status, date, note), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }] });
        if (!ok) return;
        const next = Object.assign({}, info, { status: status.value.trim(), datumLagakraft: date.value.trim(), anteckning: note.value.trim() });
        const handle = await datasets.ensureOpen(ds.id);
        handle.meta.plan = next;
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(next)]);
        await datasets.save(ds.id);
        datasets.notify('changed', { id: ds.id });
        s.info = next;
        renderInspector();
      }
      /**
       * The archive package the plan came from: how its files stood against PREMIS when it was read, and the package's
       * documents (plan map, plan description …) to open from the dataset.
       */
      function archiveBlock(info) {
        const a = info && info.arkivpaket;
        if (!a) return null;
        const bad = (a.andrade || []).length + (a.saknas || []).length;
        const line = (key, list) => (list && list.length ? h('p', { class: 'dm-small', text: t(key, { files: list.join(', ') }) }) : null);
        const docs = h('ul', { class: 'dm-plan-provisions', 'data-plan-archive-docs': '' });
        const dsFiles = D.require('data/dataset-files');
        dsFiles.list(ds.id, 'original').then((list) => {
          for (const f of list) {
            if (!/^content\//i.test(f.name) || f.name === a.planfil || /\.(gpkg|json|geojson)$/i.test(f.name)) continue;
            const shown = f.name.replace(/^content\//i, '');
            // Only a PDF or a picture opens in a tab (with a type chosen here, never the stored one); every other file is downloaded.
            const opens = !!dsFiles.tabType(f.name);
            docs.appendChild(h('li', null, h('span', { class: 'dm-truncate', text: shown + ' ' }),
              ui.button({ label: t(opens ? 'plan.archive.open' : 'common.download'), icon: opens ? 'external-link' : 'download', size: 'sm', title: t(opens ? 'plan.archive.open.hint' : 'plan.archive.download.hint'), 'data-plan-archive-open': f.name, onClick: async () => {
                const file = await dsFiles.read(ds.id, f.name);
                if (!file) return;
                const type = dsFiles.tabType(f.name, file.bytes);
                if (!type) { files.download(new Blob([file.bytes], { type: 'application/octet-stream' }), shown.split('/').pop() || shown); return; }
                const u = URL.createObjectURL(new Blob([file.bytes], { type }));
                window.open(u, '_blank', 'noopener');
                setTimeout(() => URL.revokeObjectURL(u), 60000);
              } })));
          }
        }).catch(() => {});
        return h('details', { class: 'dm-more', open: true, 'data-plan-archive': bad ? 'changed' : 'ok' },
          h('summary', { text: t('plan.archive.title') }),
          h('p', { class: bad ? 'dm-error dm-small' : 'dm-help dm-small', text: bad ? t('plan.archive.bad', { n: bad }) : t('plan.archive.ok', { n: a.stammer || 0 }) }),
          line('plan.archive.changed', a.andrade), line('plan.archive.missing', a.saknas), line('plan.archive.unchecked', a.okontrollerade), line('plan.archive.extra', a.ovriga),
          h('p', { class: 'dm-help dm-small', text: t('plan.archive.checked', { date: String(a.kontrollerat || '').slice(0, 10), name: a.namn || '' }) }), docs);
      }
      const known = (v) => v !== null && v !== undefined && v !== '';
      const metres = (v) => `${i18n.formatNumber(Number(v))} m`;
      /** A provision's height limits in metres, in the height system the file names (RH 2000 for plans to NGP), when it is limited in height. */
      function heightItem(row) {
        const lo = known(row.underkant);
        const hi = known(row.overkant);
        if (!lo && !hi) return null;
        const value = lo && hi ? t('plan.height.range', { lower: metres(row.underkant), upper: metres(row.overkant) }) : lo ? t('plan.height.lower', { h: metres(row.underkant) }) : t('plan.height.upper', { h: metres(row.overkant) });
        const system = geo.heightLabel((s.info || {}).hojdsystem);
        return { label: system ? t('plan.field.hojd.in', { system }) : t('plan.field.hojd'), value };
      }
      /** Facts the dataset keeps without a column of their own (`egenskaper`), with other objects named by their text. */
      const HIDDEN_EXTRAS = new Set(['objektversion', 'versionGiltigFran']);
      function extraItems(row) {
        let extras = null;
        try { extras = row.egenskaper ? JSON.parse(row.egenskaper) : null; } catch (_e) { extras = null; }
        if (!extras || typeof extras !== 'object' || Array.isArray(extras)) return [];
        const byId = new Map(s.rows.map((r) => [String(r.objektid || '').toLowerCase(), r]));
        const nameOf = (id) => {
          const r = byId.get(String(id).toLowerCase());
          if (!r) return String(id);
          return (s.slag === 'oversiktsplan' ? [r.innehallstyp, r.namn] : [r.beteckning, r.formulering]).filter(Boolean).join(' ') || String(id);
        };
        const show = (key, v) => {
          if (typeof v === 'boolean') return t(v ? 'common.yes' : 'common.no');
          if (typeof v === 'number') return i18n.formatNumber(v);
          if (Array.isArray(v)) return (/^(berorAnnatInnehall|reglerarAnvandningsbestammelse)$/.test(key) ? v.map(nameOf) : v.map((x) => show('', x))).join('; ');
          if (v && typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${show(k, x)}`).join(', ');
          return String(v);
        };
        return Object.entries(extras).filter(([key]) => !HIDDEN_EXTRAS.has(key) && !(key === 'utanBestammelse' && extras.utanBestammelse !== true))
          .map(([key, v]) => (key === 'utanBestammelse' ? { label: t('plan.prop.utanBestammelse'), value: t('plan.prop.utanBestammelse.value') } : { label: i18n.has('plan.prop.' + key) ? t('plan.prop.' + key) : key, value: show(key, v) }));
      }
      /** The objects without a place on the map (content described only in text), to be read in the inspector. */
      function withoutPlace() {
        const rows = s.rows.filter((r) => !r.geometri && r.objekttyp !== 'planomrade');
        if (!rows.length) return null;
        const text = (r) => (s.slag === 'oversiktsplan' ? [r.innehallstyp, r.namn].filter(Boolean).join(' – ') : [r.beteckning, r.formulering].filter(Boolean).join(' ')) || r.objektid || '–';
        return h('details', { class: 'dm-more', 'data-plan-unplaced': '' }, h('summary', { text: t('plan.unplaced', { n: rows.length }) }),
          h('ul', { class: 'dm-plan-provisions' }, rows.slice(0, 200).map((r) => h('li', { onclick: () => pick([r]) }, h('span', { text: text(r) })))));
      }
      /**
       * The genomförandetid in the facts: its length in years (NS Detaljplan keeps months), from when and to when, and whether it
       * has run out (data/plan-legend timeOf); a value that is no number as it stands.
       * @param {any} info
       */
      function timeItem(info) {
        const tm = D.require('data/plan-legend').timeOf(info);
        if (!tm) return { label: t('plan.field.genomforandetid'), value: String(info.genomforandetid) };
        const length = tm.years !== null ? t('plan.time.years', { n: tm.years }) : t('plan.time.months', { n: tm.months });
        const span = tm.start ? t('plan.time.span', { start: tm.start, end: tm.end }) + ' ' + t(tm.over ? 'plan.time.over' : 'plan.time.running') : t('plan.time.nostart');
        return { label: t('plan.provisions.time'), value: `${length} (${t('plan.time.months', { n: tm.months })}), ${span}` };
      }
      /** A boundary line clicked: its kind and what it bounds (BFS 2020:6), and the way to let it go. @param {{type: string}} b */
      function boundaryDetails(b) {
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('plan.field.objekttyp'), value: t('plan.line.title') }, { label: t('common.name'), value: t('plan.line.' + b.type) }];
        return h('div', { class: 'dm-stack-sm', 'data-plan-boundary': b.type }, kv, h('p', { class: 'dm-small', text: t('plan.line.' + b.type + '.about') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('common.close'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => pick([]) })));
      }
      /** The clicked object: its facts, and the catalogue's facts about the provision it refers to. */
      function selectedDetails(row) {
        const kv = /** @type {any} */ (h('dm-kv'));
        const isOp = s.slag === 'oversiktsplan';
        kv.items = (isOp ? [
          { label: t('plan.field.tema'), value: planLayers.themeLabel(row.tema) }, { label: t('plan.field.innehallstyp'), value: row.innehallstyp }, row.namn ? { label: t('common.name'), value: row.namn } : null,
          row.precisering ? { label: t('plan.field.precisering'), value: row.precisering } : null, row.kompletterande ? { label: t('plan.field.kompletterande'), value: row.kompletterande } : null,
          row.anvandningsstatus ? { label: t('plan.field.anvandningsstatus'), value: row.anvandningsstatus } : null, row.planhandelse ? { label: t('plan.field.planhandelse'), value: `${row.planhandelse} ${row.planhandelse_datum || ''}`.trim() } : null,
          row.utbyggnadsordning ? { label: t('plan.prop.utbyggnadsordning'), value: row.utbyggnadsordning } : null,
          ...extraItems(row),
        ] : [
          { label: t('plan.field.objekttyp'), value: t('plan.type.' + (row.objekttyp || 'annan')) }, row.beteckning ? { label: t('plan.field.beteckning'), value: row.beteckning } : null,
          row.formulering ? { label: t('plan.field.formulering'), value: row.formulering } : null, row.kategori ? { label: t('plan.field.kategori'), value: row.underkategori ? `${row.kategori} / ${row.underkategori}` : row.kategori } : null,
          row.anvandningsform ? { label: t('plan.field.anvandningsform'), value: row.anvandningsform } : null, row.varde ? { label: t('plan.field.varde'), value: `${row.vardetyp ? row.vardetyp + ' ' : ''}${row.varde}${row.enhet ? ' ' + row.enhet : ''}` } : null,
          row.farg ? { label: t('plan.field.farg'), value: row.farg } : null, row.kod ? { label: t('plan.field.kod'), value: row.kod } : null, heightItem(row), row.etikett && row.objekttyp !== 'planomrade' ? { label: t('plan.field.motiv'), value: row.etikett } : null,
          ...extraItems(row),
        ]).filter(Boolean);
        const box = h('div', { class: 'dm-stack-sm' }, kv);
        if (!isOp && row.katalogreferens) {
          const note = h('p', { class: 'dm-help dm-small', text: t('common.loading') });
          box.appendChild(note);
          catalog.get(row.katalogreferens).then((entry) => {
            if (!entry) { note.textContent = t('plan.catalog.unknown', { id: row.katalogreferens }); return; }
            const period = entry.start ? `${entry.start} – ${catalog.isCurrent(entry) ? t('plan.catalog.current') : entry.slut}` : '';
            replace(note, h('span', { text: t('plan.catalog.entry', { kod: entry.kod || entry.beteckning, typ: t(catalog.typeKey(entry.typ)), period }) }), entry.formulering && entry.formulering !== row.formulering ? h('span', { class: 'dm-block', text: t('plan.catalog.template', { text: entry.formulering }) }) : null);
          }).catch(() => { note.textContent = ''; });
        }
        box.appendChild(h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('plan.copy.text'), icon: 'copy', size: 'sm', onClick: async () => { try { await navigator.clipboard.writeText(isOp ? [row.innehallstyp, row.namn, row.precisering].filter(Boolean).join(' – ') : `${row.beteckning ? row.beteckning + ' ' : ''}${row.formulering || ''}`); ui.toast.show(t('plan.copied'), { kind: 'ok' }); } catch (_e) { /* clipboard unavailable */ } } }),
          ui.button({ label: t('map.edit.table'), icon: 'table', size: 'sm', title: t('map.edit.table.hint'), onClick: options.onTable }),
          ui.button({ label: t('common.close'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => pick([]) })));
        return box;
      }

      // ---- the AI panel (B-78) ----
      /** The AI panel is offered for a comprehensive plan in the tier BIM och GIS (platform/tier ai.panel). */
      const aiShown = () => s.slag === 'oversiktsplan' && tier.shows('ai.panel');
      /** The toolbar's toggle follows the panel. */
      function syncAi() { const b = slots && slots.center ? slots.center.querySelector('[data-plan-ai-toggle]') : null; if (b) b.setAttribute('pressed', ai ? 'true' : 'false'); }
      /** The other datasets shown on the map, as the AI's tools read them (ui/viz/map-overlays). */
      const overlaySources = () => (options.overlays && options.overlays.features ? options.overlays.shown.map((id) => options.overlays.features(id)).filter(Boolean) : []);
      /**
       * The feature chosen on another dataset over the plan, for Mät's distance to it: its dataset's name, and the position
       * uncertainty in metres when one of its attributes gives it (a column like site-layers' ACCURACY), else its words.
       */
      function overlayChosen() {
        const sel = options.overlays ? options.overlays.selected : null;
        if (!sel || !sel.feature) return null;
        const acc = (sel.items || []).find((x) => /l[äa]gesos[äa]kerhet|noggrannhet|n[øo]yaktighet|n[øo]jagtighed|tarkkuus|accuracy|uncertainty|precision/i.test(String(x.label)));
        const raw = acc ? String(acc.value).replace(/[\s\u00a0\u202f]/g, '').replace(/[,\u2212]/g, (c) => (c === ',' ? '.' : '-')) : '';
        const m = /^-?\d+(\.\d+)?/.exec(raw);
        return { feature: sel.feature, name: sel.entry.name, loading: !sel.items, accuracy: m ? Number(m[0]) : null, accuracyText: acc && !m ? String(acc.value) : null };
      }
      /** The feature of another dataset clicked on the map, with its ref for copying its shape. */
      function overlayFeature() {
        const sel = options.overlays ? options.overlays.selected : null;
        return sel && sel.row && sel.entry ? { ref: `${sel.entry.id}#${sel.row._rowid}`, dataset: sel.entry.name, label: sel.entry.label ? sel.row[sel.entry.label] : null } : null;
      }
      /**
       * Open the AI panel (its group of scripts loaded first), in a mode and with a brief when given.
       * @param {{mode?: string, brief?: string}} opts
       */
      function openAi(opts) {
        D.ensure(['ai'], () => {
          if (!slots || !ds) return;
          if (ai) ai.destroy();
          ai = D.require('ui/bearbeta/plan-ai').create(ctx, {
            datasetId: ds.id, mode: opts.mode, brief: opts.brief, rows: () => s.rows, sources: overlaySources,
            view: () => ({ picked: s.picked, marked: s.marked, feature: overlayFeature() }),
            map: () => handle,
            pick: (ids) => pick(ids.map((id) => s.byId.get(planLinks.key(id))).filter(Boolean)),
            onApproved: () => { s.updatedAt = null; if (ds && slots) render(ds, slots); },
          });
          renderInspector(); syncAi();
        }).catch((err) => ctx.shell.partFailed(err));
      }

      function destroy() { seq++; if (unEdit) { unEdit(); unEdit = null; } if (unTheme) { unTheme(); unTheme = null; } if (ai) { ai.destroy(); ai = null; } if (options.overlays) options.overlays.detach(); editor.destroy(); measurer.destroy(); measurer3d.destroy(); sections.destroy(); if (handle) { handle.finalize(); handle = null; } if (h3) { h3.destroy(); h3 = null; } if (unOverlays) { unOverlays(); unOverlays = null; } layerCtl = null; legendCtl = null; mapEl = null; slots = null; barEl = null; leftEl.replaceChildren(); }
      return { render, destroy, pick, selectBox, setBoxMode, toolbar, renderInspector, leftPanel, fit, setView, state: s, sections, editor, measurer, measurer3d, openAi, get ai() { return ai; }, get handle() { return handle; }, get plan3d() { return h3; }, get layers() { return layerCtl; }, get legend() { return legendCtl; }, get viewBar() { return barEl; } };
    }
    /**
     * The views of a plan that Bearbeta shows as tabs beside Tabell (B-124): a detailed plan's 2D map and its volumes in 3D; a
     * comprehensive plan has no heights, and only its map; `locked` is said when the part cannot be shown (3D while the plan is
     * edited). @param {any} ds @returns {Array<{id: string, label: string, icon: string, hint: string, locked?: string}>|null}
     */
    function subViews(ds) {
      if (ds && ds.plan && ds.plan.slag === 'oversiktsplan') return null;
      return [{ id: 'map', label: t('bearbeta.tab.plan.map'), icon: 'map', hint: t('plan.view.map.hint') },
        { id: '3d', label: t('bearbeta.tab.plan.3d'), icon: 'box', hint: t('plan.view.3d.hint'), locked: t('plan.view.3d.editing') }];
    }
    return { create, subViews };
  });
})();
