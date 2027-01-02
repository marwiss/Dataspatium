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
 * The work area, after the rules of the model view (F585 d, F586 a, F588 a, B-150, B-151, B-154): at the top a head with only the
 * plan's title, kind and status, the views (Karta, 3D and Tabell, F148) and Redigera planen; the map filling the area below without
 * margins, a thin line at its foot that says what to do next (a tool's step, and in 3D what the view shows), and the view bar
 * (dm-view-bar, F146) wired to the map through viz/ol-plan's adapter, in the shell's row at the window's foot: the edit tools while
 * the plan is edited and Mät at its start, the navigation in the middle, and the menus Visa (Visa bakgrundskarta, Planbestämmelser,
 * Mark ur höjdmodellen, Lossa) and Data (Spara som kartvy, Exportera, Öppna i QGIS through the bridge, the volume model, the
 * hearing, Visa som tabell) at its end. The inspector holds only sections that fold (ui/bearbeta/inspector-sections): Fråga AI,
 * the tool's options (under 1100 px a panel over the bar instead), then the rest, folded while a tool works.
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
 * The view is built by functions that other modules can hook into: the text pane (plan-sections' `textPane`) and
 * `renderInspector`. A plan is edited through them (ui/bearbeta/plan-edit): a comprehensive plan's
 * areas, its plan description's sections and the links between them, exported as a delivery; a Swedish detailed plan's boundary,
 * uses and property areas with their provisions, exported as the national specification's GeoJSON.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-view', ['ui/base', 'data/datasets', 'data/plan', 'data/plan-catalog', 'data/geo', 'data/plan-links', 'viz/leaflet', 'viz/ol-plan', 'viz/plan-3d', 'viz/charts', 'viz/data', 'platform/files', 'ui/viz/basemap-choice', 'ui/viz/basemap-memory', 'ui/viz/tiles-dialog', 'platform/tier', 'ui/viz/layer-list', 'ui/bearbeta/plan-layers', 'ui/bearbeta/plan-sections', 'ui/bearbeta/plan-edit', 'ui/bearbeta/plan-measure', 'ui/bearbeta/plan-measure-3d', 'ui/collapsible', 'ui/bearbeta/plan-provisions', 'ui/view-bar', 'ui/bearbeta/edit-apps', 'ui/bearbeta/op-legend', 'viz/op-symbols', 'ui/viz/map-login', 'ui/bearbeta/inspector-sections'], (base, datasets, plan, catalog, geo, planLinks, leaflet, olPlan, plan3d, charts, vizData, files, basemapChoice, memory, tilesDialog, tier, layerList, planLayers, planSections, planEdit, planMeasure, planMeasure3d, collapsible, planProvisions, viewBar, editApps, opLegend, opSymbols, mapLogin, inspector) => {
    const opModel = D.require('data/op-model'); const xplanFp = D.require('data/plan-xplan-fp');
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
    const GRIDS = [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018, 25832, 25833, 3067, 3057, 5325, 8088, 25829, 5316];
    /** The surroundings of a detailed plan's first view: the plan sheet's (viz/plan-sheet ROOM, F514 a). */
    const sheetRoom = () => (D.has('viz/plan-sheet') ? D.require('viz/plan-sheet').ROOM : 1.3);
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      // `selected` is the area chosen last, `picked` every area chosen (Shift-click, a rectangle), `boxMode` true after Markera med rektangel,
      // `stack` everything under the point clicked or in the rectangle (the one on top first) and `stackFrom` 'point' or 'box'.
      const s = { id: null, view: 'map', viewBox: /** @type {number[]|null} */ (null), from3d: /** @type {any} */ (null), basemap: 'none', wms: null, tiles: null, projection: 'web', tone: false, grid: /** @type {number|null} */ (null), labels: true, codes: false, hidden: new Set(), selected: null, picked: [], stack: /** @type {any[]} */ ([]), stackFrom: '', boxMode: false, many: false, hiddenCats: /** @type {Set<string>} */ (new Set()), rows: [], byId: new Map(), info: null, slag: 'detaljplan', updatedAt: null, layers: [], marked: [],
        /** The catalogue's entries by UUID (their symbols: prickmark, utfart …), and the boundaries the map drew with every layer shown. */
        entries: /** @type {Map<string, any>|null} */ (null), lineTypes: /** @type {string[]|null} */ (null),
        /** A boundary line chosen on the map ({type, coords}), and whether the inspector shows what was chosen on the map once more. */
        boundary: /** @type {{type: string, coords: number[][]}|null} */ (null), reveal: false };
      let ds = null; let slots = null; let placeEl = /** @type {HTMLElement|null} */ (null); const placeMap = h('div', null); let mapEl = null; let handle = null; let seq = 0;
      /**
       * Whether the plan is being drawn again (`seq` has moved on since the last drawing that finished), and a promise of when it has
       * been: between a step and its drawing the rows, the map and the choice are not yet of one version.
       */
      let drawnSeq = 0; /** What the plan was left with in the mode before (ui/bearbeta/kept-view), until it is taken. @type {any} */ let back = options.kept || null; let waiting = /** @type {Array<() => void>} */ ([]);
      const redrawing = () => drawnSeq !== seq;
      const drawn = () => (redrawing() ? new Promise((/** @type {(v?: any) => void} */ resolve) => { waiting.push(resolve); }) : Promise.resolve());
      const settle = () => { drawnSeq = seq; const list = waiting; waiting = []; for (const done of list) done(); };
      /** The plan in 3D (viz/plan-3d) while the switch Karta / 3D is on 3D; then `handle` (the map) is null. */
      let h3 = null;
      /** Stops hearing of the datasets shown over the plan while it is in 3D. */
      let unOverlays = null;
      /** The layer list and legend of the plan drawn (ui/viz/layer-list), and the layers' symbols. */
      let layerCtl = null; let symbols = new Map();
      /** A comprehensive plan's legend in the inspector (ui/bearbeta/op-legend), kept to follow the layers shown. */
      let legendCtl = null;
      /** The view bar under the map (dm-view-bar), and the background map's part of the left panel. */
      let barEl = null; /** The background map's section of the object panel (F144 a, F589). */ let basemapEl = null;
      /** The plan's AI panel (ui/bearbeta/plan-ai, the group of scripts ai), in the inspector's Fråga AI while it is open. */
      let ai = null;
      /** The merge with another copy of the plan (ui/bearbeta/plan-merge-view) while it is open. */
      let merging = /** @type {any} */ (null);
      /** An older plan's map sheet put in its place (ui/bearbeta/plan-scan) while it is open, and the steps of its digitising. */
      let scanner = /** @type {any} */ (null); let digitise = /** @type {any} */ (null);
      /** What an AI has just changed, marked over the plan. */
      const aiMarks = D.require('ui/ai/map-marks').create({ handle: () => handle, dataset: () => ds });
      const endScan = () => { if (scanner) { const x = scanner; scanner = null; x.destroy(); } };
      const again = () => { s.updatedAt = null; if (ds && slots) render(ds, slots); };
      const letGo = () => { if (measurer.mode) measurer.stop(); editor.escape(); if (german) german.escape(); if (s.boxMode) setBoxMode(false); if (scanner) scanner.escape(); };
      /** The map sheet beside the map, with the points pointed out in both. */
      function openScan() {
        if (scanner || !ds) return;
        s.view = 'map';
        scanner = D.require('ui/bearbeta/plan-scan').create(ctx, { ds: () => ds, map: () => handle, grid: () => planGrid(), overlays: options.overlays, before: () => { if (digitise) digitise.finder.escape(); letGo(); },
          changed: () => onTool(), onClose: () => { endScan(); again(); }, placed: () => { if (digitise) digitise.reload().catch((err) => D.log('plan-view', err)); datasets.ensureOpen(ds.id).then((x) => { s.info = x.meta.plan; renderInspector(); }).catch((err) => D.log('plan-view', err)); } });
        again();
      }
      /** *Digitalisera äldre plan* in a Swedish plan's inspector, or null. */
      function digitiseBlock() {
        if (!['detaljplan', 'oversiktsplan'].includes(s.slag) || !swedish()) return null;
        if (digitise && digitise.slag !== s.slag) { digitise.destroy(); digitise = null; }
        if (!digitise) digitise = Object.assign(D.require(s.slag === 'oversiktsplan' ? 'ui/bearbeta/plan-op-digitise' : 'ui/bearbeta/plan-digitise').create(ctx, { ds: () => ds, rows: () => s.rows, info: () => s.info, picked: () => s.picked, editor, crs: () => planGrid(), openScan, scanning: () => !!scanner, editFacts: editStatus, changed: () => { if (!drawnAlready()) again(); }, ready: () => { if (slots) renderInspector(); },
          map: () => handle, overlays: options.overlays, show: (row, asked) => { void showRow(row, asked); }, before: letGo, hinted: () => onTool(), askAi: (x) => openAi(Object.assign({ reveal: true }, x)) }), { slag: s.slag });
        return digitise.refresh();
      }
      const endMerge = () => { if (merging) { merging.destroy(); merging = null; } };
      /** Öppna i QGIS in the bar's menu Data (ui/bearbeta/edit-apps), filled anew when an edit starts or ends or a bridge comes or goes. */
      const editSlot = h('div', { class: 'dm-row-wrap', 'data-edit-apps': '' });
      let unEdit = null;
      /** The listener on the theme while the view is drawn (B-118). */
      let unTheme = null;
      /** The way to stop hearing of what is drawn over the map: the tools at work snap to it (P-1074). */
      let unDrawn = /** @type {(() => void)|null} */ (null);
      /** The head's title kept to its room (ui/view-bar fitTitle). */
      let headFit = null;
      /**
       * The view's parts after the rules of the model view (F585 d, F586 a, B-150, B-154): the thin line at the view's foot that says
       * what to do next, the small panel over the bar with the tool's options under 1100 px, the edit tools' options (plan-edit's
       * bar), Mät in the bar, and the bar's menus Visa and Data with their real buttons kept out of sight.
       */
      const hintEl = viewBar.keepClear(h('div', { class: 'dm-view-hint-line', 'data-plan-hint': '', hidden: true }));
      const dockEl = h('div', { class: 'dm-view-tool-dock', 'data-plan-tools-dock': '', role: 'region', 'aria-label': t('model.edit.options'), hidden: true });
      let editBarEl = null; let measureBtn = null;
      /** The bar's menus: their buttons' places out of sight, filled anew as the view changes (map or 3D, a terrain read). */
      const menuItems = { view: h('div', { hidden: true, 'data-plan-group-items': 'view' }), data: h('div', { hidden: true, 'data-plan-group-items': 'data' }) };
      /** The 3D view's words for the hint line and its own buttons (Mark ur höjdmodellen, the volume model, the hearing). */
      let note3d = null;
      /** Under 1100 px the inspector is a sheet and the tool's options open over the bar (F585 d). */
      const narrowQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 1099px)') : null;
      const narrow = () => !!(narrowQuery && narrowQuery.matches) || inspectorShut();
      // With the inspector closed the tool's options stand over the bar too, or they would be nowhere in sight.
      let shutEye = /** @type {MutationObserver|null} */ (null);
      function inspectorShut() {
        const shell = slots && slots.right && slots.right.closest ? slots.right.closest('.dm-shell') : null;
        if (!shell) return false;
        if (!shutEye) { let was = shell.getAttribute('data-right') === 'closed'; shutEye = new MutationObserver(() => { const now = shell.getAttribute('data-right') === 'closed'; if (now !== was) { was = now; if (!(narrowQuery && narrowQuery.matches)) onNarrow(); } }); shutEye.observe(shell, { attributes: true, attributeFilter: ['data-right'] }); }
        return shell.getAttribute('data-right') === 'closed';
      }
      const onNarrow = () => { if (slots) renderInspector(); };
      if (narrowQuery) narrowQuery.addEventListener('change', onNarrow);
      /** Whether a tool works (an edit tool, Mät): the inspector's lower sections fold while it does. */
      let wasWorking = false; /** The measuring tool the inspector's heading names. */ let headed = '';
      function fillEdit() { const open = ds ? editApps.buttons(ctx, ds) : []; replace(editSlot, open); editSlot.hidden = !open.length; }
      const nameOf = (id) => { const r = s.byId.get(planLinks.key(id)); return r ? (s.slag === 'oversiktsplan' ? r.namn || r.innehallstyp : r.beteckning || plan.shownTemplate(r.formulering)) || '' : ''; };
      /** Editing a plan (ui/bearbeta/plan-edit): its buttons and bar, the map's drawing and the inspector's fields. */
      // Mät in the inspector (PLAN 29 b): it lets go of the editor's tools before it starts, and they of it (`beforeTool`).
      const measurer = planMeasure.create(ctx, { handle: () => handle, origin: () => (ds ? [ds.id] : []), pixel: () => (handle && handle.info.basemapImage ? handle.info.basemapImage.resolution : null), grid: () => planGrid(), snapSources: () => (options.overlays && options.overlays.snapSources ? options.overlays.snapSources() : []), before: () => { for (let i = 0; i < 4 && editor.escape(); i++) { /* every tool at work */ } }, changed: () => onTool(), hintLine: true, name: () => (ds ? ds.name : '') });
      /** The workspace's terrain the 3D ground was read from, for a plan of another country. */
      let groundName = ''; let groundId = '';
      const measurer3d = planMeasure3d.create(ctx, { handle: () => h3, grid: () => planGrid(), name: () => (ds ? ds.name : ''), origin: () => [ds && ds.id, groundId].filter(Boolean), source: () => ({ own: !swedish() || !!groundName, name: groundName }), changed: () => onTool(), hintLine: true });
      const editor = planEdit.create(ctx, { draw: !!options.draw, beforeTool: () => { if (measurer.mode) measurer.stop(); if (scanner) scanner.escape(); if (digitise) digitise.finder.escape(); if (german) german.escape(); }, state: () => s, dataset: () => ds, grid: () => planGrid(), snapSources: () => (options.overlays && options.overlays.snapSources ? options.overlays.snapSources() : []).concat(digitise ? digitise.finder.snapSources() : []), pick: (rows) => pick(rows), redrawing, drawn, idle: () => { const d = held; held = null; if (d && slots && ds && d.id === ds.id) render(d, slots); }, changed: () => { s.updatedAt = null; if (ds && slots) render(ds, slots); }, inspector: () => renderInspector(), syncBar: () => { if (barEl) barEl.sync(); onTool(); } });
      /** The form that changes a German plan's own file (ui/bearbeta/xplan-form), loaded with the group 'xplan' the first time such a plan is shown with Germany's package. */
      let german = /** @type {any} */ (null); let germanAsked = false;
      /** Whether the plan's own file is changed in the app. */
      const germanOwn = () => !!ds && !!(s.info || {}).xplan && D.require('data/xplan-ops').editable(ds);
      /** The form's tools in Rita's view bar, while the plan's map is shown there. */
      const germanBar = () => (options.draw && german && germanOwn() && s.view !== '3d' ? german : null);
      /** The form's sections, none for another plan or package. @returns {any[]} */
      function germanSections() {
        if (!germanOwn()) return [];
        if (!german) { void loadGerman(); return []; }
        return german.sections();
      }
      /** @type {Promise<any>|null} */ let germanComing = null;
      /** The form, loaded once. */
      function loadGerman() {
          if (!germanAsked) {
            germanAsked = true; germanComing = D.ensure(['xplan'], () => D.require('ui/bearbeta/xplan-form')).then((form) => {
              german = form.create(ctx, { draw: !!options.draw, tool: () => { onTool(); if (barEl) barEl.sync(); }, dataset: () => ds, handle: () => (s.view === 'map' ? handle : null), marker: () => String(datasets.contentMarker(ds.id) || '') + '|' + ((ds.plan || {}).andrad || 0), selected: () => (s.picked.length === 1 ? s.selected : null), picked: () => s.picked, inspector: () => renderInspector(), beforeTool: () => { if (measurer.mode) measurer.stop(); editor.escape(); if (scanner) scanner.escape(); },
                changed: () => again(), pick: async (/** @type {string} */ id) => { s.updatedAt = null; if (ds && slots) await render(ds, slots); // Its record is saved a moment later and draws the plan again.
                for (let i = 0; i < 4 && redrawing(); i++) await drawn(); const row = s.rows.find((r) => String(r.objektid) === id); if (row) pick([row]); } }); renderInspector();
            }).catch((err) => { D.log('xplan', err); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); });
          }
          return germanComing;
      }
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
      const keep = () => memory.remember('plan', s.id, { basemap: s.basemap, projection: s.projection, wms: s.basemap === 'wms' ? s.wms : null, tiles: s.basemap === 'tiles' ? s.tiles : null, tone: s.tone, grid: s.grid, land: landOf(), mapGrid: s.projection === 'plan' ? planGrid() : 3857 });
      const landOf = () => String((s.info || {}).land || 'SE');
      /** A background map chosen for a plan of another country covers that country, not this plan's; the whole world's street map fits any (G657). */
      const fitsLand = (c) => c.basemap === 'osm' || (c.land || 'SE') === landOf();
      async function loadOrtho(hd, load) {
        const status = await basemapChoice.drawView(hd, { load, redraw: () => { orthoLoad = true; draw(); } });
        if (status === 'idle') ui.toast.show(basemapChoice.viewLabels(s.basemap).idle, { kind: 'info', timeout: 9000 });
        return status;
      }
      const entryOf = (r) => (r && r.katalogreferens && s.entries ? s.entries.get(String(r.katalogreferens).toLowerCase()) || null : null);

      /** Read the plan's rows (objects) and facts. */
      async function load(dataset, latest = () => true) {
        ds = dataset;
        s.info = dataset.plan || {};
        s.slag = s.info.slag === 'oversiktsplan' ? 'oversiktsplan' : 'detaljplan';
        if (s.id !== dataset.id) {
          s.id = dataset.id; s.view = 'map'; s.viewBox = null; s.from3d = null; s.selected = null; s.picked = []; s.stack = []; s.stackFrom = ''; s.boundary = null; s.boxMode = false; s.many = false; s.hiddenCats = new Set(); s.hidden = new Set(); s.basemap = 'none'; s.tone = false; s.grid = null; restored = false;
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
            if (!ownGrid() && !(s.info || {}).fetchedCrs) ui.toast.show(t('plan.crs.assumed', { crs: geo.crsText(planGrid()) }), { kind: 'warn', timeout: 12000 });
            const grid = planGrid();
            const last = tier.shows('map.basemap') ? await memory.latest('plan', (c) => c.projection === 'plan' && Number(c.mapGrid) === grid && fitsLand(c)) : null;
            if (last && s.id === dataset.id) { s.basemap = last.basemap; if (last.wms) s.wms = last.wms; if (last.tiles) s.tiles = last.tiles; s.tone = true; restored = true; }
          }
          // The layers the person hid on this plan's map before (ui/viz/layer-list); all show the first time.
          const hidden = await layerList.recall(dataset.id);
          if (hidden && s.id === dataset.id) s.hidden = hidden;
          s.marked = [];
          // Back from another mode (ui/bearbeta/kept-view): the view it had, and the areas chosen, found again in the rows read below.
          if (back && back.id === dataset.id && s.id === dataset.id) { s.view = back.view; s.viewBox = back.viewBox; s.from3d = back.from3d; s.hiddenCats = back.hiddenCats; s.many = back.many; s.picked = back.picked; left = back.left; }
        }
        if (s.updatedAt === dataset.updatedAt && s.rows.length) return;
        const read = { of: markOf(dataset), own: (s.updatedAt === null || (!!rowsRead && rowsRead.own)) && !!rowsRead && rowsRead.id === dataset.id, id: dataset.id };
        const columns = await datasets.columns(dataset.id);
        const data = await vizData.fetchRows(dataset.id, { fields: columns.map((c) => c.name), limit: MAX_ROWS, rowid: true });
        // Two renders on each other's heels (a change, and its save): rows read for the earlier one, come last, would take the place
        // of those the map is drawn with, and an area drawn next would not find the plan's others and be refused.
        if (!latest()) return;
        rowsRead = read;
        const were = s.hiddenCats.size ? s.rows.filter((r) => categoryHidden(r)).map((r) => ({ id: planLinks.key(r.objektid), sym: opSymbols.symbolOf(r) })) : [];
        s.rows = data.rows.map((r, i) => Object.assign({ _i: i }, r));
        s.byId = new Map(s.rows.filter((r) => planLinks.key(r.objektid)).map((r) => [planLinks.key(r.objektid), r]));
        // A hidden category is known by its colour too: one whose colour was changed stays hidden.
        const keys = new Set(were.length ? s.rows.map((r) => opSymbols.symbolOf(r).key) : []);
        for (const { id, sym } of were) { const r = keys.has(sym.key) ? null : s.byId.get(id); const now = r && opSymbols.symbolOf(r); if (now && now.category === sym.category && now.planned === sym.planned) s.hiddenCats.add(now.key); }
        // The areas chosen before are the same objects in the rows read again.
        s.picked = s.picked.map((r) => s.byId.get(planLinks.key(r.objektid))).filter(Boolean);
        s.stack = s.stack.map((r) => s.byId.get(planLinks.key(r.objektid))).filter(Boolean);
        s.selected = s.picked[s.picked.length - 1] || null;
        s.layers = planLayers.of(s.rows, { slag: s.slag, name: dataset.name, shown: true });
        s.lineTypes = null;
        // The catalogue ships with the app: its symbols say which provisions are drawn as prickmark, korsmark or ringmark.
        if (s.slag === 'detaljplan' && !s.entries) { const cat = await catalog.load().catch(() => null); s.entries = cat ? cat.byId : null; }
        if (latest()) s.updatedAt = dataset.updatedAt;
      }
      /** The grid the plan map can be drawn in: the plan's own system when the app reads it, else the country's usual one. */
      function planGrid() {
        return ownGrid() || s.grid || { DK: 25832, NO: 25833, FI: 3067, IS: 3057, DE: 25832 }[(s.info || {}).land] || 3006;
      }
      /** The grid the plan names, when the app reads it; else null, and the grid is assumed (F513 a). */
      function ownGrid() {
        const own = geo.crsCode((s.info || {}).crs);
        return own && geo.proj4Def(own) ? own : null;
      }
      const labelText = (row) => (s.slag === 'oversiktsplan' ? (row.tema === 'markochvattenanvandning' ? row.innehallstyp : row.tema === xplanFp.OUTLINE ? '' : row.namn) : row.beteckning);

      /** How many times the plan has been shown or shown again, so that the latest one's rows are those kept. */
      let renders = 0;
      /**
       * What the rows drawn were read from, and whether they were read for a change made here, whose saving (a second and a half later)
       * is still to come.
       */
      let rowsRead = /** @type {{of: string, own: boolean, id: string}|null} */ (null);
      const UNSEEN = ['updatedAt', 'byteSize', 'rowCount', 'planWork'];
      /** The plan's content and facts as a mark; the times, the size and the notes of the digitising are not drawn. @param {any} x the plan's record */
      const markOf = (x) => { const at = datasets.contentMarker(x.id); return at ? JSON.stringify([at, !!editor.editing, tier.current(), Object.keys(x).filter((k) => !UNSEEN.includes(k) && x[k]).sort().map((k) => [k, x[k]])]) : ''; };
      /** A change drawn already, now saved: the map stays, so that a click or a drag begun on it is not lost. @param {any} dataset @param {any} target */
      function onlySaved(dataset, target) {
        const was = rowsRead; if (!was || !was.own || !was.of || !ds || dataset.id !== ds.id || dataset.updatedAt === s.updatedAt || redrawing() || !handle || !handle.alive() || !slots || slots.center !== target.center || was.of !== markOf(dataset)) return false;
        slots = target; ds = dataset; s.info = dataset.plan || {}; s.updatedAt = dataset.updatedAt; if (options.onLeft) options.onLeft(); fillMenus(); renderInspector();
        return true;
      }
      /**
       * A change made here that is on the map already, or on its way there: its saving came first (a slow computer), and drew it. Drawn once
       * more, the map would go away under the person.
       */
      function drawnAlready() {
        if (!rowsRead || !rowsRead.of || !ds || !slots || rowsRead.of !== markOf(ds) || !(redrawing() || (handle && handle.alive()))) return false;
        rowsRead.own = true; if (!redrawing()) { fillMenus(); renderInspector(); }
        return true;
      }
      /** The plan's record as it changed while a shape was drawn, drawn when the shape is kept or let go. */
      let held = /** @type {any} */ (null);
      /**
       * The plan shown, or shown again when its record has changed. The record changes a moment after a change already drawn (it is
       * saved then): a shape begun meanwhile would go away with the map, so the plan waits for it. @param {any} dataset @param {any} target
       */
      function show(dataset, target) {
        if (ds && slots && dataset.id === ds.id && mapEl && mapEl.isConnected && (editor.drawing || (german && german.busy))) { held = dataset; return Promise.resolve(); }
        if (onlySaved(dataset, target)) return Promise.resolve();
        return render(dataset, target);
      }
      /**
       * @param {any} dataset @param {{center: HTMLElement, right: HTMLElement, left?: HTMLElement}} target
       */
      async function render(dataset, target) {
        held = null;
        const my = ++seq;
        try { await renderNow(dataset, target, my); } finally { if (my === seq && redrawing()) settle(); }
      }
      async function renderNow(dataset, target, my) {
        slots = target;
        const mine = ++renders; D.require('ui/typing').within('plan', () => `${s.id}|${s.picked.map((r) => r.objektid).join()}`);
        if (!unEdit) unEdit = editApps.subscribe((id) => { if (slots && ds && (id === ds.id || id === '*')) { fillEdit(); fillMenus(); renderInspector(); } });
        // The map and the list of provisions are drawn again in the other theme's colours (B-118).
        if (!unDrawn && options.overlays && options.overlays.onDrawn) unDrawn = options.overlays.onDrawn(() => { editor.resnap(); measurer.resnap(); });
        if (!unTheme) unTheme = D.require('ui/theme').onChange(() => { if (!slots || !ds) return; if (s.rows.length) s.layers = planLayers.of(s.rows, { slag: s.slag, name: ds.name, shown: true }); render(ds, slots); });
        try { await load(dataset, () => mine === renders); } catch (err) { replace(target.center, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); return; }
        // The buildings tried against the plan before the app was opened (P-2607).
        await D.require('ui/kinds/checked-buildings').restore(ctx.store, dataset.id);
        if (mine !== renders || !slots) return;
        // The map alone drawn again meanwhile (a background map) has the rows from before: this one draws the plan over it.
        if (my !== seq) my = ++seq;
        // Inhämta hands over a new plan with its description (B-78): the AI panel opens in the mode Bygg från beskrivning with it.
        const askedAi = ctx.store.get().openPlanAi;
        if (askedAi && askedAi.datasetId === dataset.id) { ctx.store.set({ openPlanAi: null }); if (aiShown()) openAi({ mode: askedAi.mode || 'build', brief: askedAi.brief || '', asked: true }); }
        // Fråga AI left unfolded opens again with the plan (B-153).
        else if (aiShown() && !ai) inspector.remembered('plan').then((open) => { if (open && !ai && slots && ds === dataset) openAi({}); }).catch(() => {});
        // Inhämta hands over a new detailed plan to draw (Ny detaljplan > Rita planen): the plan opens in edit mode.
        const askedDraw = ctx.store.get().openDrawing;
        if (askedDraw && askedDraw.datasetId === dataset.id) { ctx.store.set({ openDrawing: null }); await editor.begin().catch((err) => D.require('ui/overlays').failed(shell, err)); if (my !== seq || !slots) return; }
        // Left while it was edited for another mode: it is edited again, where Rita has not the drawing (P-1068).
        else if (!options.draw && !options.onDraw && back && back.id === dataset.id && back.editing && !editor.editing) { await editor.begin().catch((err) => D.require('ui/overlays').failed(shell, err)); if (my !== seq || !slots) return; }
        const was = back && back.id === dataset.id ? back : null; back = null;
        // Kontrollera hands over a fact the plan lacks (its genomförandetid): the dialog with the facts opens over the plan.
        const askedFacts = ctx.store.get().openPlanFacts;
        if (askedFacts && askedFacts.datasetId === dataset.id) { ctx.store.set({ openPlanFacts: null }); editStatus().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })); }
        // Kontrollera hands over a building checked against the plan: the plan opens in 3D with the building in it.
        const asked3d = ctx.store.get().openPlan3d;
        if (asked3d && asked3d === dataset.id) { ctx.store.set({ openPlan3d: null }); if (s.slag === 'detaljplan') s.view = '3d'; }
        // The tab 2D or 3D chosen in the mode's head while the table was shown (B-124): the view opens as it.
        const wanted = options.subView ? options.subView() : null;
        if (wanted === 'map' || wanted === '3d') s.view = wanted;
        // In Rita the plan is open for editing on its map at once; its 3D only shows.
        if (options.draw && s.slag === 'detaljplan' && s.view === '3d') { if (editor.editing) editor.pause(); }
        else if (options.draw && (!editor.editing || editor.state.catalogueFor !== dataset.id)) { await editor.begin().catch((err) => D.require('ui/overlays').failed(shell, err)); if (my !== seq || !slots) return; }
        if (options.draw && germanOwn()) { await loadGerman(); if (my !== seq || !slots) return; }
        if (was && was.half) halfDrawn = { id: ds.id, half: was.half };
        if (halfDrawn && editor.editing) { if (halfDrawn.id === ds.id) editor.resume(halfDrawn.half); halfDrawn = null; }
        if (editor.editing || s.slag !== 'detaljplan') s.view = 'map';
        await fillLeft(dataset, target);
        if (my !== seq || !slots) return;
        mapEl = h('div', { class: 'dm-map-view dm-plan-view', 'aria-label': t('plan.view') }); attachMenu(mapEl);
        // The map alone, or beside the plan description and Filer of a delivered plan (ui/bearbeta/plan-sections).
        let body = await sections.mount(dataset, mapEl);
        if (scanner && (dataset.id !== scanner.id || s.view === '3d')) endScan();
        if (scanner) body = h('div', { class: 'dm-plan-split dm-plan-pair', 'data-plan-pair': '' }, scanner.side, body);
        if (my !== seq || !slots) return;
        // The view's frame without margins (F586 a, B-150): a head with only the name, the views (Karta, 3D, Tabell) and Redigera
        // planen; then the map, the panel with the tool's options in a narrow window, the line that says what to do next, and the
        // view bar (F585 d), which the shell shows in its own row (F588 a). The bar holds the tools at its start (the edit tools
        // while the plan is edited, and Mät), the navigation in the middle and the menus Visa and Data at its end; the fields are
        // the inspector's.
        fillEdit();
        editBarEl = editor.bar();
        measureBtn = ui.button({ label: t('measure.title'), icon: 'ruler', 'icon-only': true, variant: 'ghost', size: 'sm', title: t('plan.measure.tool.hint'), pressed: String(measuring()), 'data-plan-measure-toggle': '', onClick: toggleMeasure });
        barEl = viewBar.create({ coming: comingTools(), target: mapEl, label: t('viewbar.label'), toolAttrs: Object.assign(editor.barAttrs(), germanBar() ? germanBar().barAttrs() : {}), lead: [measureBtn], trail: menus(),
          state: () => Object.assign({ mode: s.boxMode ? 'box' : editor.busy ? '' : 'select', many: s.many, chosen: s.picked.length + (s.boxMode ? 1 : 0) + (editor.busy ? 1 : 0) + (options.overlays && options.overlays.selected ? 1 : 0) }, editor.barState(), germanBar() ? germanBar().barState() : {}) });
        const headEl = head(dataset);
        placeEl = placeSearch(dataset);
        if (headFit) headFit.disconnect();
        replace(slots.center, viewBar.frame({ attrs: { class: 'dm-plan-frame', 'data-plan-frame': '' }, head: headEl, body: h('div', { class: 'dm-plan-body' }, placeEl, body, dockEl, hintEl), bar: barEl }));
        headFit = viewBar.fitTitle(headEl, dataset.name);
        fillMenus();
        syncHint();
        if (options.onLeft) options.onLeft();
        await draw();
        renderInspector();
      }
      /** The tools of the view on its way: the plan map's, with the edit tools, or those of the plan in 3D. */
      const comingTools = () => viewBar.TURNS.concat('select', 'selectBox', 'selectMany', 'deselect', s.view === '3d' ? [] : ['textSmaller', 'textLarger', ...Object.keys(editor.barActions()), ...Object.keys(germanBar() ? germanBar().barActions() : {})]);
      /** Whether the head leads to the mode Rita (P-1065); Redigera planen is then in the menu Data, until the plan is edited here. */
      const toRita = () => !!options.onDraw && (editor.can || germanOwn()) && !editor.editing;
      /** The head (F586 a): the plan's title with its kind and status, the views, and Redigera planen (Klar while it is edited). */
      function head(dataset) {
        const info = s.info || {};
        return viewBar.head({ icon: 'layers', title: dataset.name, tabs: options.tabs ? options.tabs(options.onLoose ? { loose: false } : undefined) : viewSwitch(), attrs: { class: 'dm-plan-head', 'data-plan-head': '' }, titleClass: 'dm-plan-title', actions: options.draw ? [] : toRita() ? [ui.button({ label: t('rita.open'), icon: 'pen-tool', size: 'sm', variant: 'primary', title: t('rita.open.tip'), 'data-plan-draw-mode': '', onClick: () => options.onDraw() })] : editor.buttons(),
          badges: [D.require('data/kinds').planName({ plan: info }), info.land && info.land !== 'SE' ? t('plan.land.' + info.land) : null, info.status ? { kind: D.require('data/plan-stages').adopted(info.status) ? 'ok' : 'accent', text: info.status } : null] });
      }
      /**
       * The bar's menus Visa and Data (F585 d) as symbols with tips: each lists its real buttons, kept out of sight in the view
       * (ui/menu itemsOf), so that every button keeps its hook, its state and its tip. @returns {HTMLElement[]}
       */
      function menus() {
        const menuMod = D.require('ui/menu');
        return [['view', 'eye'], ['data', 'database']].flatMap(([id, icon]) => {
          const btn = /** @type {any} */ (h('dm-menu-button', { label: t('plan.group.' + id), icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: t('plan.group.' + id + '.tip'), 'data-plan-group': id }));
          btn.items = () => menuMod.itemsOf(Array.from(menuItems[id].children));
          return [btn, menuItems[id]];
        });
      }
      /**
       * The menus' buttons as the view stands: Visa has Visa bakgrundskarta, Planbestämmelser, Mark ur höjdmodellen (3D) and Lossa;
       * Data has Spara som kartvy, Exportera, Öppna i QGIS, the volume model and the hearing (3D) and Visa som tabell.
       */
      function fillMenus() {
        const exports = editor.exports().concat(s.slag === 'detaljplan' ? [{ id: 'provisions', label: t('plan.provisions.markdown'), icon: 'file-text', onSelect: exportProvisions }] : []);
        const exportBtn = exports.length ? /** @type {any} */ (h('dm-menu-button', { label: t('common.export'), icon: 'download', size: 'sm', title: t('plan.export.hint'), 'data-plan-export-menu': '' })) : null;
        if (exportBtn) exportBtn.items = exports;
        const n3 = s.view === '3d' && h3 ? note3d : null;
        replace(menuItems.view,
          showBasemapButton(),
          s.slag === 'detaljplan' ? ui.button({ label: t('plan.provisions'), icon: 'list', size: 'sm', title: t('plan.provisions.hint'), 'data-plan-provisions-show': '', 'data-menu-id': 'provisions', onClick: showProvisions }) : null,
          n3 ? n3.own : null, n3 ? n3.terrain : null,
          options.onLoose && options.tabs ? ui.button({ label: t('bearbeta.loose'), icon: 'external-link', size: 'sm', title: t('bearbeta.loose.hint'), 'data-table-loose': '', 'data-menu-id': 'loose', onClick: () => options.onLoose() }) : null);
        replace(menuItems.data,
          tier.shows('chart:map') ? ui.button({ label: t('map.save.chart'), icon: 'save', size: 'sm', title: t('plan.save.chart.hint'), 'data-plan-save-chart': '', 'data-menu-id': 'chart', onClick: saveChart }) : null,
          exportBtn, ...Array.from(editSlot.children),
          n3 ? n3.volumes : null, n3 ? n3.hearing : null,
          options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('bearbeta.view.table.hint'), 'data-menu-id': 'table', onClick: options.onTable }));
        for (const id of ['view', 'data']) {
          const btn = slots && slots.center ? slots.center.querySelector(`[data-plan-group="${id}"]`) : null;
          if (btn) btn.hidden = !menuItems[id].children.length;
        }
      }
      /** Whether Mät measures now, on the map or in 3D. */
      const measuring = () => !!(h3 ? measurer3d.mode : measurer.mode);
      /** Mät in the bar: measuring starts in the mode used last (length on the map, a point in 3D), and stops when pressed again. */
      const lastMeasure = { map: 'line', '3d': 'point' };
      function toggleMeasure() {
        const m = h3 ? measurer3d : measurer;
        if (m.mode) { lastMeasure[h3 ? '3d' : 'map'] = m.mode; m.stop(); } else m.start(lastMeasure[h3 ? '3d' : 'map']);
        onTool();
      }
      /** A tool started, stopped or moved a step: Mät's button, the hint line, and the inspector when a tool began or ended work. */
      function onTool() {
        if (measureBtn) measureBtn.setAttribute('pressed', String(measuring()));
        syncHint();
        const now = working(); const mode = (h3 ? measurer3d : measurer).mode || '';
        // Another of Mät's tools is another heading over its options too (G654).
        if (now !== wasWorking || (mode && mode !== headed)) { wasWorking = now; headed = mode; renderInspector(); }
      }
      /** Whether a tool works: an edit tool drawing or changing a shape, or Mät. */
      const working = () => !!(editor.busy || measuring() || (scanner && scanner.busy) || (digitise && digitise.finder.busy) || (german && german.busy));
      /**
       * The thin line at the view's foot (F585 d): what to do next while Mät measures, while the plan is edited, while Markera med
       * rektangel or Markera flera is on, and in 3D what the view shows (the volumes and their heights). Hidden with nothing to say.
       */
      function syncHint() {
        const m = h3 ? measurer3d : measurer;
        let parts = [];
        if (m.mode) parts = [h('strong', { class: 'dm-view-hint-tool', text: t('measure.title') }), h('span', { class: 'dm-view-hint-step', 'data-plan-measure-hint': m.mode, text: m.hint() })];
        else if (scanner && scanner.busy) parts = [h('strong', { class: 'dm-view-hint-tool', text: t('planscan.title') }), h('span', { class: 'dm-view-hint-step', 'data-plan-scan-hint': '', text: scanner.hint() })];
        else if (digitise && digitise.finder.busy) parts = [h('strong', { class: 'dm-view-hint-tool', text: digitise.finder.title || t('plandig.step.find') }), h('span', { class: 'dm-view-hint-step', 'data-planfind-hint': '', text: digitise.finder.hint() })];
        else if (german && german.busy) parts = [h('strong', { class: 'dm-view-hint-tool', text: german.toolLabel() }), h('span', { class: 'dm-view-hint-step', 'data-xplan-hint': '', text: german.hint() })];
        else if (editor.editing && s.view === 'map') parts = editor.hint();
        else if (s.boxMode) parts = [h('span', { class: 'dm-view-hint-step', text: t('plan.select.box.on') })];
        else if (s.many) parts = [h('span', { class: 'dm-view-hint-step', text: t('plan.select.many.on') })];
        const in3d = !parts.length && !!note3d && s.view === '3d' && !!h3;
        if (in3d) parts = note3d.parts;
        const text = parts.map((p) => p.textContent).filter(Boolean).join(' · ');
        replace(hintEl, parts.length ? h('div', Object.assign({ class: 'dm-view-hint', role: 'status', 'aria-live': 'polite' }, in3d ? { 'data-plan-3d-note': '' } : {}, text ? { 'data-tip': text } : {}), parts) : null);
        hintEl.hidden = !parts.length;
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
          const last = await memory.latest('plan', (c) => Number(c.mapGrid) === grid && (c.projection === 'plan') === (s.projection === 'plan') && fitsLand(c));
          const pick = last ? last.basemap : s.projection === 'web' ? 'osm' : null;
          if (!pick) {
            const sel = /** @type {any} */ (basemapEl && basemapEl.querySelector('[data-plan-basemap]'));
            const fold = /** @type {any} */ (basemapEl && basemapEl.querySelector('details'));
            if (fold) fold.open = true;
            if (sel) sel.focus();
            ui.toast.show(t('plan.basemap.choose', { crs: geo.crsText(grid) }), { kind: 'info', timeout: 9000 });
            return;
          }
          if (!(await basemapChoice.ensure(pick))) return;
          if (last && last.wms) s.wms = last.wms;
          if (last && last.tiles) s.tiles = last.tiles;
          s.basemap = pick; s.tone = true; choseMap = true;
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
        if (next === '3d' && ((editor.editing && !options.draw) || s.slag !== 'detaljplan')) return false;
        if (next === s.view) return;
        // Rita's 3D has no tools: what is half drawn waits until the map is shown again, and what cannot is said (P-1062).
        if (next === '3d' && options.draw) { const h = editor.half(); if (h) { halfDrawn = { id: ds.id, half: h }; if (h.lost) D.require('ui/bearbeta/kept-view').tellLost(ctx, h.lost); } }
        if (next === '3d' && handle) { try { s.viewBox = handle.ol.proj.transformExtent(handle.viewExtent(), handle.proj, 'EPSG:4326'); } catch (_e) { s.viewBox = null; } }
        else if (next === 'map' && h3) s.viewBox = h3.viewBox();
        s.from3d = null;
        s.view = next === '3d' ? '3d' : 'map';
        const sw = slots && slots.center ? slots.center.querySelector('[data-plan-view-switch]') : null;
        if (sw) for (const b of Array.from(sw.querySelectorAll('[data-plan-view]'))) b.setAttribute('pressed', String(b.getAttribute('data-plan-view') === s.view));
        // The tools come and go with the map in Rita.
        if (options.draw) return render(ds, slots);
        return draw();
      }
      /** An area marked and in view on the map; null marks none. @param {any|null} row @param {boolean} [asked] by a press: the map is shown when 3D was */
      async function showRow(row, asked) {
        if (row && asked && s.view === '3d') { await setView('map'); if (options.onView) options.onView(); }
        if (!handle || !handle.alive()) return;
        handle.mark(row ? [row] : []); if (row) handle.zoomTo([row]);
      }
      /** While the plan is edited what was clicked shows its form, Valt objekt, and its provision's line stays marked further down (G666). */
      function showChosen() {
        const el = editor.editing && s.picked.length === 1 ? slots.right.querySelector('[data-plan-selected]') : null;
        if (el) try { el.scrollIntoView({ block: 'start', behavior: 'auto' }); } catch (_e) { /* not laid out */ }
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
          s.basemap = basemapSel.value; choseMap = true;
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
          const gridSel = /** @type {any} */ (h('dm-select', { label: t((s.info || {}).fetchedCrs ? 'plan.crs.shown' : 'plan.crs.choose'), 'data-plan-grid': '' }));
          gridSel.options = GRIDS.filter((c) => geo.proj4Def(c)).map((c) => ({ value: String(c), label: geo.crsText(c) }));
          gridSel.value = String(grid);
          gridSel.addEventListener('change', () => { s.grid = Number(gridSel.value); keep(); render(dataset, target); });
          gridPart = h('div', { class: 'dm-stack-sm' }, (s.info || {}).fetchedCrs ? h('p', { class: 'dm-help', 'data-plan-crs-fetched': '', text: t('plan.crs.fetched', { from: geo.crsText(s.info.fetchedCrs), crs: geo.crsText(grid) }) })
            : h('p', { class: 'dm-help dm-warn', 'data-plan-crs-assumed': '', text: t('plan.crs.assumed', { crs: geo.crsText(grid) }) }), gridSel);
        }
        basemapEl = collapsible.create({ heading: t('map.basemap'), memory: 'plan.panel', fold: 'basemap', attrs: { 'data-plan-basemap-layer': '' } },
          gridPart, projectionSel, services ? basemapSel : null, services ? h('div', { class: 'dm-row-wrap' }, wmsEdit, tilesEdit, orthoBtn) : null);
      }
      /**
       * The background map's section of the object panel, for the mode to put under its list (F144 a); a section of its own, placed as
       * it is (ui/pane-sections, F589).
       */
      const leftPanel = () => basemapEl;
      let choseMap = false;
      /** The background map refused in the question of consent: none is chosen again; one remembered from before is still remembered. */
      function refused() {
        s.basemap = 'none'; if (choseMap) keep();
        const sel = /** @type {any} */ (basemapEl && basemapEl.querySelector('[data-plan-basemap]')); if (sel) sel.value = 'none';
        ui.toast.show(t('map.basemap.denied'), { kind: 'warn' });
      }

      /** The dataset the map was drawn for last. */
      let mapOf = '';
      /** Where the person was when the last map went, until a new one has gone there: a drawing may give way to the next before that. */
      let left = /** @type {any} */ (null);
      /** The plan's municipality as a box in degrees, from the boundaries the app ships (data/boundaries); null when none is known. */
      /** The search for a place over the map of a plan with nothing drawn (ui/viz/map-start, P-2915), with the plan's municipality written in it; nothing is sent before Sök is pressed. @param {any} dataset */
      function placeSearch(dataset) {
        if (!tier.shows('map.basemap')) return null;
        const map = () => (handle && handle.alive() ? { ol: handle.ol, proj: handle.proj, fitExtent: (/** @type {number[]} */ e, /** @type {any} */ o) => handle.view.fit(e, { size: handle.map.getSize(), maxZoom: o.maxZoom, duration: 0 }) } : null);
        const got = D.require('ui/viz/map-start').search({ map, key: 'plan.' + dataset.id }); if (!got) return null;
        const field = /** @type {any} */ (got.el.querySelector('[data-map-search]')); if (!field.value && dataset.plan && dataset.plan.kommun) field.value = dataset.plan.kommun;
        got.el.classList.add('dm-plan-place'); got.el.setAttribute('data-plan-place', ''); got.el.hidden = true; got.el.append(placeMap); return got.el;
      }
      async function homeBox() {
        const info = s.info || {};
        if (!/^\d{4}$/.test(String(info.kommunkod || '')) || (info.land && info.land !== 'SE')) return null;
        const hit = (await D.require('data/boundaries').features('kommuner').catch(() => [])).find((f) => String(f.code) === String(info.kommunkod));
        if (!hit || !hit.geometry) return null;
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        const walk = (c) => { if (typeof c[0] === 'number') { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); } else c.forEach(walk); };
        walk(hit.geometry.coordinates);
        return box;
      }
      async function draw() {
        if (!mapEl || !ds) return;
        const my = ++seq;
        if (left && left.id !== ds.id) left = null;
        const moved = handle && mapOf === ds.id ? handle.viewMoved() : null;
        if (moved) left = { id: ds.id, view: moved };
        if (handle) { handle.finalize(); handle = null; }
        if (h3) { h3.destroy(); h3 = null; }
        note3d = null;
        if (unOverlays) { unOverlays(); unOverlays = null; }
        mapEl.replaceChildren();
        if (editor.editing || s.slag !== 'detaljplan') s.view = 'map';
        if (s.view === '3d') { if (placeEl) placeEl.hidden = true; left = null; await draw3d(my); if (my === seq) settle(); return; }
        try {
          // One layer per source layer, theme or object type, each with its symbol (ui/viz/layer-list); hidden ones are drawn as hidden.
          symbols = layerList.symbols(s.layers);
          const def = { basemap: s.basemap, wms: s.wms || undefined, tiles: s.tiles || undefined, custom: { url: '', attribution: '' } };
          const hd = await olPlan.create(mapEl, {
            crs: s.projection === 'plan' ? planGrid() : 3857, rows: s.rows, slag: s.slag, layers: s.layers, symbols, hidden: s.hidden, entryOf,
            basemap: tier.shows('map.basemap') ? def : null, basemapTone: s.tone, home: (s.info || {}).land === 'DE' ? [10.3, 51.2] : null, room: s.slag === 'detaljplan' ? sheetRoom() : 1, tileFactory: options.tileFactory, labels: s.labels, codes: s.codes, labelText,
            onPick: (rows, opts) => mapPick(rows, opts), menuTook: () => !!mapMenu && mapMenu.took(), onBox: (rows, add, listed) => { setBoxMode(false); boxPick(rows, add, listed); }, boxMode: () => s.boxMode, onFit: fit, hiddenCats: s.hiddenCats,
            // While the plan is edited a click on a boundary chooses the area, as the editing tools expect.
            onPickBoundary: (b) => { if (editor.editing) return false; pickBoundary(b); return true; },
            // The buildings checked against this plan in Kontrollera, as their outlines (P4).
            buildings: checkedBuildings(),
            // The part of the map in view, for the plan sheet's *Kartvyn i Bearbeta* (F519 a), once the map has stopped moving.
            onMoved: () => { clearTimeout(viewTimer); viewTimer = setTimeout(() => { if (handle && handle.viewBox) memory.rememberView(ds.id, handle.viewBox()); }, 400); },
          });
          if (my !== seq) { hd.finalize(); return; }
          handle = hd; mapOf = ds.id;
          if (hd.info.basemapDenied) refused();
          basemapChoice.notifyKey(hd.info, () => { orthoLoad = true; draw(); });
          if (hd.info.basemapProjection) ui.toast.show(t('map.projection.osm', { crs: geo.crsLabel(planGrid()) }), { kind: 'info', timeout: 9000 });
          layerCtl = layerList.create({ layers: s.layers, symbols, hidden: s.hidden, onChange: onLayers, onAll });
          // The boundaries the plan has, for the list of provisions (when every layer shows the map drew them all).
          s.lineTypes = s.hidden.size ? null : hd.lineTypes.slice();
          // Avmarkera (Esc) lets go of the edit tool at work first (B-129), then ends Markera med rektangel, then clears the choice.
          if (barEl) barEl.actions = Object.assign({}, hd.adapter, { select: () => setBoxMode(false), selectBox: () => setBoxMode(true), selectMany, deselect: () => { if ((scanner && scanner.escape()) || (digitise && digitise.finder.escape()) || measurer.escape() || editor.escape() || (german && german.escape())) return; if (s.boxMode) setBoxMode(false); else pick([]); } }, editor.barActions(), germanBar() ? germanBar().barActions() : {});
          // The other datasets shown over the plan (ui/viz/map-overlays), before the map fits them all; a feature chosen on one
          // lets go of the plan's areas chosen.
          if (options.overlays) {
            await options.overlays.attach(hd, ds, { hostLayers: s.layers, fit, refresh: () => { renderInspector(); if (barEl) barEl.sync(); }, onSelect: (o) => { if ((o && o.add) || s.many) return; s.picked = []; s.selected = null; highlightPicked(); } });
            if (my !== seq) return;
            if (options.overlays.shown.length) fit();
          }
          editor.mapDrawn(hd);
          if (scanner) scanner.mapDrawn();
          if (digitise) { digitise.finder.mapDrawn(); if (digitise.reviewer) digitise.reviewer.mapDrawn(); }
          measurer.mapDrawn();
          // Drawn again after a change, the map stays where the person was; a plan with nothing drawn opens over its municipality.
          let atHome = false; const placed = s.rows.some((r) => r.geometri); if (placeEl) { placeEl.hidden = placed || !!(options.overlays && options.overlays.shown.length); replace(placeMap, showBasemapButton()); } const was = left && left.view; left = null;
          if (was && was.code === hd.code && was.empty === !placed && hd.map.getSize()) { hd.view.setCenter(was.center); hd.view.setResolution(was.resolution); }
          else if (!placed && !s.viewBox && !(options.overlays && options.overlays.shown.length)) {
            const home = await homeBox();
            if (my !== seq) return;
            s.viewBox = home; atHome = true;
          }
          // The part of the plan that was in view in 3D.
          if (s.viewBox) { const box = s.viewBox; s.viewBox = null; try { hd.view.fit(hd.ol.proj.transformExtent(box, 'EPSG:4326', hd.proj), { size: hd.map.getSize(), duration: 0 }); if (atHome) hd.ownView(); } catch (_e) { /* the map fits the plan */ } }
          // A section's areas stay marked, and the chosen areas chosen, when the map is drawn again (another background map or grid).
          if (s.marked.length) markObjects(s.marked, { fit: true });
          highlightPicked();
          if (ai) ai.mapDrawn();
          aiMarks.mapDrawn();
          if (merging) merging.mapDrawn();
          mapEl.setAttribute('data-plan-layers-drawn', String(s.layers.length));
          syncBox();
          openPending();
          fillMenus();
          onTool();
          renderInspector();
          settle();
          // Sweden's orthophoto for the plan's extent, under the plan objects, once the map has fitted them.
          if (hd.info.basemapView) { const ortho = orthoLoad; orthoLoad = false; await hd.ready; await loadOrtho(hd, ortho); }
        } catch (err) {
          if (my !== seq) return;
          replace(mapEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          shell.log(String((err && err.message) || err), 'error');
          settle();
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
            box: s.viewBox, from: s.from3d, label: t('plan.3d.label'), onPick: (rows, opts) => mapPick(rows, opts), menuTook: () => !!mapMenu && mapMenu.took(), groundKey: ds.id,
            onBox: (rows, add) => { setBoxMode(false); boxPick(rows, add); }, boxMode: () => s.boxMode,
            // The other datasets shown over the plan map lie on the ground, drawn again when what is shown changes.
            groundLayers: options.overlays && options.overlays.shown.length ? (ol, proj) => options.overlays.groundLayers(ol, proj) : undefined, buildings: checkedBuildings(),
            image: (ground) => basemapChoice.drawView(ground, { load: true }),
          });
          if (my !== seq) { hd.destroy(); return; }
          s.viewBox = null; s.from3d = null;
          h3 = hd;
          if (options.overlays && options.overlays.onChange) unOverlays = options.overlays.onChange(() => { if (h3 === hd) { s.from3d = hd.standpoint(); draw(); } });
          // What the 3D view shows goes to the hint line at its foot (F585 d), its actions to the bar's menus Visa and Data, never into
          // a card over the view: the volumes and their heights, the flat ground, and later the terrain read.
          const lead = h('span', { class: 'dm-view-hint-step', text: t('plan.3d.note', { n: hd.info.volumes }) });
          const absNote = hd.info.absolute ? h('span', { text: t('plan.3d.absolute', { n: hd.info.absolute }) }) : null;
          note3d = { parts: [lead, absNote].filter(Boolean), own: null, terrain: null, volumes: null, hearing: null };
          const n3 = note3d;
          // The ground from Lantmäteriet's terrain model, on the person's press only (its consent and key, api/heights), or from a
          // terrain of the workspace (data/plan-ground): the only way for a plan of another country, which that model does not cover
          // (P-748, G648), and beside it for a Swedish plan when the workspace has a terrain (P-2607).
          const abroad = !swedish(); let own = ''; let ownId = ''; groundName = ''; groundId = '';
          const ownHeights = async (pts) => {
            const got = await D.require('data/plan-ground').ofWorkspace(ctx.store.get().datasets || [], pts);
            own = got ? got.name : ''; ownId = got ? got.id : '';
            return { heights: pts.map((p) => (got ? got.at(p[0], p[1]) : null)) };
          };
          const reliefButton = (/** @type {boolean} */ here, /** @type {any} */ attrs) => { const relief = ui.button({ label: t(here ? 'plan.3d.terrain.own' : 'plan.3d.terrain'), icon: 'chart-area', size: 'sm', title: t(here ? 'plan.3d.terrain.own.hint' : 'plan.3d.terrain.hint'), ...attrs,
            onClick: async () => {
              relief.disabled = true;
              try {
                await D.ensure(['api']);
                const r = await hd.setTerrain(here ? ownHeights : (pts) => basemapChoice.withHeightKey(() => D.require('api/heights').at(pts)));
                if (h3 !== hd) return;
                if (!r.ok) { ui.toast.show(t(here ? 'plan.3d.terrain.own.none' : 'plan.3d.terrain.none'), { kind: 'warn' }); relief.disabled = false; return; }
                lead.textContent = t(here ? 'plan.3d.terrain.own.done' : 'plan.3d.terrain.done', { name: own, relief: i18n.formatNumber(Math.round(r.relief * 10) / 10), base: i18n.formatNumber(Math.round(r.base * 10) / 10) }) + (r.absolute ? ' ' + t('plan.3d.terrain.absolute', { n: r.absolute }) : '') + (r.below ? ' ' + t('plan.3d.terrain.below', { n: r.below }) : '');
                n3.parts = n3.parts.filter((p) => p !== absNote);
                n3.own = null; n3.terrain = null; groundName = here ? own : ''; groundId = here ? ownId : '';
                fillMenus();
                syncHint();
                measurer3d.viewDrawn();
              } catch (err) {
                relief.disabled = false;
                if (!err || err.code !== 'nokey') ui.toast.show(String((err && err.message) || err), { kind: 'error' });
              }
            } }); return relief; };
          n3.terrain = reliefButton(abroad, { 'data-plan-3d-terrain-button': '', 'data-menu-id': 'terrain' });
          if (!abroad && (ctx.store.get().datasets || []).some(D.require('data/plan-ground').isTerrain)) n3.own = reliefButton(true, { 'data-plan-3d-terrain-own': '', 'data-menu-id': 'terrain-own' });
          // The plan's building rights as a volume model in IFC, a model dataset of its own (P4).
          if (s.slag === 'detaljplan' && (hd.info.volumes > 0 || hd.info.absolute > 0)) {
            const volumesBtn = ui.button({ label: t('planvolumes.save'), icon: 'box', size: 'sm', title: t('planvolumes.save.hint'), 'data-plan-3d-volumes': '', 'data-menu-id': 'volumes',
              onClick: async () => {
                volumesBtn.disabled = true;
                try {
                  const made = await D.ensure(['kontrollera'], () => D.require('data/plan-volumes')).then((m) => m.create(ds.id));
                  ui.toast.show(t('planvolumes.created', { name: made.meta.name, n: made.zones }) + (made.levelled ? ' ' + t('planvolumes.levelled', { system: made.system || t('planvolumes.system.plan') }) : '') + (made.ground ? ' ' + t('planvolumes.ground', { name: made.ground }) : '')
                    + (made.absolute ? ' ' + t(made.land === 'NO' || made.land === 'DE' ? 'planvolumes.absolute.no' : 'planvolumes.absolute', { n: made.absolute }) : ''), { kind: 'ok' });
                } catch (err) {
                  D.log('plan-view', err);
                  ui.toast.show(String((err && err.message) || err), { kind: 'error' });
                }
                volumesBtn.disabled = false;
              } });
            n3.volumes = volumesBtn;
          }
          // The building checked against this plan, seen from four quarters, as a page for the neighbours' hearing (P4, L4).
          // The hearing is the Swedish building permit's (PBL 9 kap. 25 §), a part of the Swedish package (data/country SCOPES).
          if (checkedBuildings().length && D.require('data/country').shows('view:hearing')) {
            n3.hearing = ui.button({ label: t('hearing.save'), icon: 'file-output', size: 'sm', title: t('hearing.save.hint'), 'data-plan-3d-hearing': '', 'data-menu-id': 'hearing',
              onClick: () => { if (h3 === hd) saveHearing(hd).catch((err) => { D.log('plan-view', err); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }); } });
          }
          fillMenus();
          syncHint();
          if (barEl) barEl.actions = Object.assign({}, hd.adapter, { select: () => setBoxMode(false), selectBox: () => setBoxMode(true), selectMany, deselect: () => { if (measurer3d.escape()) return; if (s.boxMode) setBoxMode(false); else pick([]); } });
          measurer3d.viewDrawn();
          onTool();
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
          else if (hd.info.ground === 'cors' || hd.info.ground === 'failed') { note3d.parts.push(h('span', { 'data-plan-3d-ground-note': hd.info.ground, text: t('plan.3d.ground.' + hd.info.ground) })); syncHint(); }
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
          // Which provision, and why the building is red in the pictures (G660).
          if (c.failed && Array.isArray(c.fails) && c.fails.length) facts.push({ label: t('hearing.fails', { n: c.fails.length }), value: c.fails.join('; ') });
        }
        facts.push({ label: t('hearing.colour'), value: t(list.some((c) => c.failed) ? 'hearing.colour.fail' : 'hearing.colour.ok') });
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
        // The object chosen is the row marked in the plan's table, as on a map (F506 a, G649).
        if (options.onMark) options.onMark(s.selected && s.selected._rowid ? Number(s.selected._rowid) : null);
        renderInspector();
      }
      /**
       * The use an area is counted under in Mät (M2): a detailed plan's use by its designation, a comprehensive plan's land and
       * water use by its category; null for the rest. @param {any} r @returns {string|null}
       */
      function useOf(r) {
        if (s.slag === 'oversiktsplan') { const sy = opSymbols.symbolOf(r); return (sy.group === 'markochvattenanvandning' || xplanFp.isUse(r)) && sy.mark === 'polygon' ? sy.label : null; }
        return r.objekttyp === 'anvandning' ? String(r.beteckning || plan.shownTemplate(r.formulering) || '–') : null;
      }
      /**
       * The property provision an area is counted under in Mät: a detailed plan's by its designation and wording, shortened;
       * null for the rest. @param {any} r @returns {string|null}
       */
      function propOf(r) {
        if (s.slag === 'oversiktsplan' || r.objekttyp !== 'egenskap') return null;
        const text = [r.beteckning, plan.shownTemplate(r.formulering)].map((v) => String(v || '').trim()).filter(Boolean).join(' ') || '–';
        return text.length > 70 ? text.slice(0, 69) + '…' : text;
      }
      /** Whether a row's category is hidden by the legend's eye (a comprehensive plan's; viz/op-symbols' keys). @param {any} r */
      const categoryHidden = (r) => s.slag === 'oversiktsplan' && s.hiddenCats.has(opSymbols.symbolOf(r).key);
      /**
       * A choice made on the map: a tap or click chooses the area alone and a tap on the area that is chosen alone lets it go;
       * with Markera flera on (the view bar, for fingers), Shift or Ctrl, and from the menu of a finger held still, it is added or taken away instead.
       * @param {any[]} rows @param {{toggle?: boolean, tap?: boolean, alone?: boolean}} [opts] alone: it is chosen alone also with Markera flera on
       */
      function mapPick(rows, opts = {}) {
        const toggle = !!opts.toggle || (s.many && !opts.alone);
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
        // In a narrow window the panel is closed: what the plan says there is what was asked for (P-3183). Not while drawing or choosing several.
        if (rows.length && !toggle && !editor.editing && shell.showInspector) shell.showInspector(true);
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
      /** The map's menu for a finger or a pen held still (ui/bearbeta/view-menu; F879 a, G2). @type {any} */ let mapMenu = null;
      /** Listens on the map's element; never while something is drawn or measured, or a rectangle is. @param {HTMLElement} el */
      function attachMenu(el) {
        mapMenu = D.require('ui/bearbeta/view-menu').attach(el, { held: true, surface: () => (h3 ? h3.renderer.domElement : handle ? handle.map.getViewport() : null),
          busy: () => s.boxMode || measuring() || editor.busy || (!!handle && !h3 && !handle.interactive), open: openMapMenu });
      }
      /** What the finger held is over: marked, added to the marked or taken away, and shown whole; and what the whole map takes. @param {{x: number, y: number, clientX: number, clientY: number}} at */
      function openMapMenu(at) {
        const row = h3 ? h3.rowAt(at.x, at.y) : handle.rowAt([at.x, at.y]); const stack = row && !h3 ? handle.itemsAt(handle.map.getCoordinateFromPixel([at.x, at.y])) : undefined; const has = !!row && s.picked.includes(row); const own = /** @type {any[]} */ ([]);
        if (row && !(has && s.picked.length === 1)) own.push({ id: 'only', label: t(s.picked.length ? 'plan.menu.only' : 'plan.menu.mark'), icon: 'mouse-pointer-2', onSelect: () => mapPick([row], { alone: true, stack }) });
        if (row && s.picked.length) own.unshift({ id: 'add', label: t(has ? 'plan.menu.remove' : 'plan.menu.add'), icon: has ? 'minus' : 'plus', onSelect: () => mapPick([row], { toggle: true, stack }) });
        if (row && !h3) own.push({ id: 'zoom', label: t('plan.menu.zoom'), icon: 'search', onSelect: () => { if (handle) handle.zoomTo([row]); } });
        const rest = [{ id: 'many', label: t('viewbar.selectMany'), icon: 'list-checks', checked: s.many, onSelect: selectMany }, s.picked.length ? { id: 'none', label: t('viewbar.deselect'), icon: 'x', onSelect: () => pick([]) } : null, { id: 'fit', label: t('viewbar.fit'), icon: 'scan-line', onSelect: fit }];
        D.require('ui/bearbeta/view-menu').show(at, { label: (row && labelText(row)) || t('plan.view'), groups: [own, rest] });
      }
      /** Markera flera on or off (the view bar): every tap on an area then adds it or takes it away. */
      function selectMany() {
        s.many = !s.many;
        syncBox();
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
        // What to do next stands in the hint line (F585 d).
        syncBox();
      }
      /** The view bar and the map show whether Markera med rektangel is on. */
      function syncBox() {
        if (barEl) barEl.sync();
        if (mapEl) { mapEl.toggleAttribute('data-plan-box-mode', s.boxMode); mapEl.toggleAttribute('data-plan-many', s.many); }
        syncHint();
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
        const name = await ui.dialog.prompt(t('map.save.name'), { title: t('map.save.chart'), okLabel: t('common.save'), value: t('map.chart.default', { name: ds.name }) });
        if (!name) return;
        try {
          const cols = await datasets.columns(ds.id);
          const record = charts.create('map', ds, name.trim());
          const def = D.require('viz/plan-map').defOf(Object.assign({}, ds, { plan: Object.assign({}, ds.plan, { slag: s.slag }) }), cols);
          def.basemap = s.basemap;
          if (s.basemap === 'wms' && s.wms) def.wms = Object.assign({}, s.wms);
          if (s.basemap === 'tiles' && s.tiles) def.tiles = Object.assign({}, s.tiles);
          const measures = handle ? measurer.kept() : [];
          if (measures.length) def.measures = measures;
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
            const list = await leaflet.wmsLayers(url.value.trim(), { openView: mapEl });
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
          actions: [{ label: t('common.cancel'), value: false }, { label: t('common.ok'), variant: 'primary', value: true, primary: true, check: () => { if (leaflet.wmsSource(values())) return true; ui.toast.show(t('map.wms.incomplete'), { kind: 'warn' }); return false; } }],
        });
        return ok ? values() : null;
        /** What the fields say. */
        function values() { return { url: String(url.value || '').trim(), layers: String(layers.value || '').trim(), format: w.format || 'image/png', transparent: !!transparent.checked, attribution: String(attribution.value || '').trim(), version: w.version || '1.3.0' }; }
      }
      /** The provisions as a Markdown file (the list on a plan map). */
      function exportProvisions() {
        const labels = { plan: t('plan.slag.detaljplan'), beteckning: t('plan.field.beteckning'), kommun: t('plan.field.kommun'), status: t('plan.field.status'), lagakraft: t('plan.field.lagakraft'), tid: t('plan.field.genomforandetid'), syfte: t('plan.field.syfte'), motiv: t('plan.field.motiv') };
        for (const typ of plan.OBJECT_TYPES) labels[typ] = t('plan.type.' + typ);
        const md = plan.provisionsMarkdown(s.info || {}, s.rows, labels);
        files.download(new Blob([md], { type: 'text/markdown;charset=utf-8' }), files.safeName(ds.name, 'md'));
      }

      // ---- inspector ----
      const sight = inspector.sight(); /** The areas are chosen from the AI's answer. */ let byAi = false;
      /**
       * The inspector, only sections that fold (B-151, B-154; ui/bearbeta/inspector-sections), top to bottom: the options
       * of the tool at work (an edit tool, Mät), the edit followed in QGIS, then what the person chose (the section marked, Utpekade
       * och markerade, the area chosen, the sections of the plan that concern it), then what the plan has (P-3194): Om planen, Mät,
       * Lager, Planbestämmelser or Teckenförklaring and last Fråga AI; with nothing chosen the plan's come first, as a model's. While a tool works the lower sections fold; under 1100 px the tool's options are the panel over the bar.
       */
      function renderInspector() {
        if (!slots) return;
        const on = working();
        wasWorking = on;
        const info = s.info || {};
        // Each section folds in and out, remembered in the browser while no tool works (dm-collapsible, as Inhämta's groups).
        const fold = (id, heading, children, o = {}) => inspector.fold({ view: 'plan', id, heading, memory: 'plan.panel', working: on, held: o.held, closed: o.closed, tip: o.tip, count: o.count, attrs: o.attrs }, ...children);
        const card = (id, el, heading) => inspector.fromCard({ view: 'plan', id, heading, memory: 'plan.panel', working: on }, el);
        const top = /** @type {HTMLElement[]} */ ([]); const ofChosen = /** @type {HTMLElement[]} */ ([]); const items = /** @type {HTMLElement[]} */ ([]);
        // Fråga AI (B-153), which reads the plan and stands last of what it has: unfolding it opens the AI panel inside it.
        let askAi = null;
        if (aiShown()) {
          const st = ai ? ai.state : null;
          askAi = inspector.ai({ view: 'plan', shown: !!ai, panel: ai ? ai.el : null, working: on, held: !!(st && (st.busy || st.previewing || st.approving || st.changeset.steps.length || st.preview)), toggleAttr: 'data-plan-ai-toggle', heading: t('plan.ai.button'), tip: t('plan.ai.button.hint'),
            onOpen: () => openAi({ asked: true }), onClose: () => { if (ai) { ai.destroy(); ai = null; } renderInspector(); } });
        }
        // The tool at work: Mät's modes and result, or the edit tools' options (what is drawn, its provision, Avsluta formen …).
        const m = h3 ? measurer3d : measurer;
        const toolEl = m.mode ? m.block() : editor.editing && editBarEl ? editBarEl : null;
        const toolHeading = m.mode ? `${t('measure.title')} · ${t((h3 ? 'measure3d.mode.' : 'measure.mode.') + m.mode)}` : editor.toolLabel();
        const docked = !!toolEl && narrow();
        if (toolEl && !docked) top.push(inspector.tool({ heading: toolHeading, attrs: { 'data-plan-tools-panel': m.mode ? 'measure' : 'edit' } }, toolEl));
        if (docked) replace(dockEl, h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-small', text: toolHeading }), toolEl)); else if (dockEl.firstChild) replace(dockEl);
        dockEl.hidden = !docked;
        // The plan followed in QGIS: its state, Ta in senaste sparningen and Avsluta redigeringen.
        const edit = editApps.session(ctx, ds);
        if (edit) top.push(card('edit-app', edit, t('plan.edit.start')));
        if (scanner) top.push(card('scan', scanner.el, t('planscan.title')));
        if (merging && merging.datasetId !== ds.id) endMerge();
        if (merging) top.push(card('merge', merging.el, t('planmerge.title')));
        // The other datasets over the plan: the feature chosen on one first, else their layers and legend after the plan's.
        // What is chosen comes first after the tool (`data-plan-focus` on its first section).
        const over = options.overlays ? options.overlays.block({ hint: false }) : null;
        const overSection = over ? fold('overlays', t('overlay.title'), [over], { attrs: { 'data-plan-overlays': '' } }) : null;
        if (overSection && options.overlays.selected) ofChosen.push(overSection);
        // What the person chose comes first: the section whose areas are marked (ui/bearbeta/plan-sections) and the areas chosen
        // on the map with the sections that concern them.
        const chosen = s.marked.length ? sections.chosenBlock() : null;
        if (chosen) ofChosen.push(card('chosen', chosen, t('plan.sections.chosen')));
        // Utpekade och markerade: always there, with what lies under the click or in the rectangle and what is chosen.
        // Whatever was added to it, the list is in the map's order, the one on top first.
        const listed = s.stack.concat(s.picked.filter((r) => !s.stack.includes(r))).filter((r) => !categoryHidden(r));
        ofChosen.push(stackBlock(handle ? handle.topFirst(listed) : listed, fold));
        ofChosen[0].setAttribute('data-plan-focus', '');
        // One area chosen: what is known of it, with the comments on it.
        if (s.picked.length === 1 && s.selected) {
          const parts = [editor.inspector(s.selected) || selectedDetails(s.selected)];
          if (s.selected.objektid) {
            const block = D.require('ui/kinds/comment-block');
            const objekt = s.selected.objektid;
            parts.push(block.create(ctx, ds, block.targetOf(ds, `plan:${objekt}`, s.selected.namn || String(objekt), () => objekt)));
          }
          ofChosen.push(fold('selected', t('plan.selected'), parts, { attrs: { 'data-plan-selected': '' } }));
        } else if (s.boundary) ofChosen.push(fold('selected', t('plan.selected'), [boundaryDetails(s.boundary)], { attrs: { 'data-plan-selected': '' } }));
        const xparts = germanSections(); const xfold = (/** @type {any} */ x) => fold(x.id, x.heading, x.children, { held: !!(german && german.busy), closed: x.closed, attrs: x.attrs });
        for (const x of xparts) if (x.id === 'xplan-object' || x.id === 'xplan-join') ofChosen.push(xfold(x));
        // In edit mode the areas chosen can be given one provision or linked to a ställningstagande (ui/bearbeta/plan-edit).
        const linking = editor.selection();
        if (linking) ofChosen.push(card('linking', linking, t('plan.edit.link')));
        // The ställningstaganden and other sections that concern the areas, each with the way to its text.
        const about = s.picked.length ? sections.forObjects(s.picked) : null;
        if (about) ofChosen.push(card('object-sections', about, t('plan.sections.object')));
        // Om planen: the plan's facts, its status to change, and the archive package it came from.
        items.push(fold('about', t('plan.about'), aboutParts(info), { attrs: { 'data-plan-about': '' } }));
        for (const x of xparts) if (x.id !== 'xplan-object' && x.id !== 'xplan-join') items.push(xfold(x));
        // An older plan digitised step by step (P-1056): open for a plan that is being so, else folded.
        const digitising = digitiseBlock();
        // While its own tool chooses on the map it stays open: the choice is shown and approved in it (G628).
        // Two names in the memory, as it keeps what differs from how a section starts: opened by hand it would else be folded away when the first step is taken.
        const begun = !!(digitising && (digitise.begun || (info.status === 'laga kraft' && info.format === 'detaljplan-ny')));
        if (digitising) items.push(fold(begun ? 'digitise.begun' : 'digitise', t('plandig.title'), [digitising], { held: digitise.finder.busy, closed: !begun, tip: t('plandig.tip'), attrs: { 'data-plan-digitise-fold': '' } }));
        // Planens skeden (P-380): where the plan stands, its other stages in the workspace and what differs from them.
        const stages = D.require('ui/bearbeta/plan-stages-view').parts(ctx, ds, info, () => renderInspector(), startMerge);
        if (stages) items.push(fold('stages', t('planstages.title'), stages, { attrs: { 'data-plan-stages': '' } }));
        // A Swedish comprehensive plan: the order it is built out in (P-1268), and a change of it as a matter of its own (P-1269).
        if (s.slag === 'oversiktsplan' && (!info.land || info.land === 'SE')) {
          const own = { rows: s.rows, picked: s.picked, editing: editor.editing, pick: (rows) => pick(rows), change: editor.change, redraw: () => renderInspector() };
          const order = D.require('ui/bearbeta/plan-order-view').parts(ctx, own);
          if (order) items.push(fold('order', t('planorder.title'), order, { tip: t('planorder.tip'), attrs: { 'data-plan-order': '' } }));
          const change = D.require('ui/bearbeta/plan-change-view').parts(ctx, ds, info, own);
          if (change) items.push(fold('change', t(info.andring ? 'planchange.title' : 'planchange.start.title'), change, { tip: t('planchange.tip'), attrs: { 'data-plan-change': '' } }));
        }
        // Mät (PLAN 29 b): length, area, angle, a perpendicular distance and a point, clicked in the map, and the objects chosen
        // measured; in 3D (PLAN 30 a, M3) heights, rises, profiles and the ground's mean level. The modes stand at the top while
        // one works.
        if (!handle && h3) items.push(fold('measure', t('measure.title'), [measurer3d.mode ? null : measurer3d.block()], { tip: t('measure3d.start'), attrs: { 'data-plan-measure-fold': '' } }));
        if (handle) items.push(fold('measure', t('measure.title'), [measurer.mode ? null : measurer.block(), measurer.objects({ chosen: s.picked.filter((r) => !categoryHidden(r)), rows: s.rows, useOf: useOf, propOf: propOf, isBoundary: (r) => r.objekttyp === 'planomrade', other: overlayChosen(), others: !!(options.overlays && options.overlays.shown.length) })], { tip: t('measure.start'), attrs: { 'data-plan-measure-fold': '' } }));
        // Lager: the designations on or off, and the layers shown and hidden per file and layer, with counts and symbols
        // (ui/viz/layer-list); how to show other datasets over the plan is the heading's tip.
        const labels = /** @type {any} */ (h('dm-switch', { label: t('plan.labels'), 'data-plan-labels-toggle': '' }));
        labels.checked = s.labels;
        labels.addEventListener('change', () => { s.labels = labels.checked; updateLabels(); });
        // The land uses by their designations, for a print in greyscale and for who does not tell the colours apart (P-1573).
        const codes = s.slag === 'oversiktsplan' && s.rows.some((r) => r.geometri && opSymbols.symbolOf(r).code) ? /** @type {any} */ (h('dm-switch', { label: t('plan.labels.codes'), help: t('plan.labels.codes.help'), 'data-plan-codes-toggle': '' })) : null;
        if (codes) { codes.checked = s.codes; codes.addEventListener('change', () => { s.codes = codes.checked; if (handle) handle.setCodes(s.codes); }); }
        items.push(fold('layers', t('map.layers'), [labels, codes, h('div', { class: 'dm-stack-sm dm-plan-layers' }, layerCtl ? layerCtl.list() : null)], { tip: options.overlays ? t('overlay.hint') : undefined, attrs: { 'data-plan-layers-fold': '' } }));
        if (overSection && !options.overlays.selected) items.push(overSection);
        if (s.slag === 'detaljplan') {
          // The plan's provisions as on a paper plan map (BFS 2020:6), with the map's own symbols (ui/bearbeta/plan-provisions).
          const prov = planProvisions.create({ rows: s.rows, info, lineTypes: s.lineTypes, entryOf: (r) => (r.katalogreferens && s.entries ? s.entries.get(String(r.katalogreferens).toLowerCase()) || null : null), pick: (rows) => pick(rows),
            chosen: s.picked, chosenLine: s.boundary ? s.boundary.type : null });
          items.push(inspector.working(prov, { view: 'plan', id: 'provisions', working: on }));
        } else {
          // The legend as on a printed plan map (B-95): the groups of BFS 2024:2 in order, each category in the map's own symbol,
          // and the ställningstaganden of each group's areas; only what shows. How to choose and show is the heading's tip.
          const layerOf = new Map();
          for (const l of s.layers) for (const r of l.rows || []) layerOf.set(r, l.key);
          legendCtl = opLegend.create({ rows: s.rows, grid: planGrid(), hidden: s.hidden, layerOf: (r) => layerOf.get(r) || '', state: () => ({ hiddenCats: s.hiddenCats, picked: s.picked }),
            toggleCategory, colour: editor.can ? chooseColour : undefined, mark: (rows, add) => (add ? pick(rows, { add: true }) : pick(s.picked.filter((r) => !rows.includes(r)))), clear: () => pick([]), statementsFor: (rows) => sections.statementsFor(rows), showStatement: (st) => { sections.reveal(st); sections.choose(st); } });
          legendCtl.el.setAttribute('tip', t('plan.help.op'));
          items.push(inspector.working(legendCtl.el, { view: 'plan', id: 'legend', working: on }));
        }
        if (!s.selected) { const unplaced = withoutPlace(fold); if (unplaced) items.push(unplaced); }
        if (askAi) items.push(askAi);
        // The focus stays on the legend's eye or category pressed with a key, though the inspector is built anew.
        const act = /** @type {any} */ (document.activeElement);
        const was = act && slots.right.contains(act) ? act.closest('[data-op-eye], [data-op-entry], [data-op-colour]') : null;
        const again = was ? (was.hasAttribute('data-op-colour') ? ['data-op-colour', was.getAttribute('data-op-colour')] : was.hasAttribute('data-op-eye') ? ['data-op-eye', was.getAttribute('data-op-eye')] : ['data-op-entry', was.getAttribute('data-op-entry')]) : null;
        const feature = options.overlays && options.overlays.selected; const line = s.boundary;
        const isChosen = s.marked.length + listed.length + s.picked.length > 0 || !!line || !!feature;
        const what = isChosen ? [s.id, s.picked.map((r) => r.objektid).join('|'), s.marked.join('|'), line ? line.type + JSON.stringify(line.coords) : '', feature && feature.row ? feature.entry.id + '#' + feature.row._rowid : '', s.picked.length ? '' : listed.map((r) => r.objektid).join('|')] : [];
        sight(slots.right, what, () => inspector.place(slots.right, [...top, ...(isChosen ? [...ofChosen, ...items] : [...items, ...ofChosen])], `${s.id}|${s.selected ? s.selected.objektid : ''}`), byAi); byAi = false;
        // The provision's line is marked and its headings opened further down, while what was chosen is what is seen.
        const step = digitise && digitise.place; if (s.reveal) { s.reveal = false; if (step) step.forget(); planProvisions.reveal(slots.right, false); showChosen(); } else if (step) step.keep();
        if (again) {
          const el = /** @type {any} */ (slots.right.querySelector(`[${again[0]}="${CSS.escape(again[1])}"]`));
          if (el) (el.tagName === 'DM-BUTTON' ? el.querySelector('button') || el : el).focus();
        }
      }
      /** The municipality's own colour of a land use (P-1572), for all its areas, or the app's proposal again; one step to undo. @param {string} use @param {any[]} rows */
      async function chooseColour(use, rows) {
        const id = s.id; const now = opSymbols.symbolOf(rows[0]).fill; const own = rows.some((r) => r.farg);
        const field = /** @type {any} */ (h('dm-input', { type: 'color', label: t('op.colour.field'), help: t('op.colour.help'), value: now, 'data-op-colour-field': '' }));
        const pickedColour = await ui.dialog.open({ title: t('op.legend.colour', { name: use }), body: h('div', { class: 'dm-stack', 'data-op-colour-dialog': '' }, field),
          actions: [{ label: t('common.cancel'), value: null }].concat(own ? [{ label: t('op.colour.reset'), value: () => '' }] : [], [{ label: t('common.save'), variant: 'primary', primary: true, value: () => field.value }]) });
        if (typeof pickedColour !== 'function' || !ds || ds.id !== id) return;
        const colour = pickedColour();
        if (colour === now && !(own && rows.some((r) => !r.farg))) return;
        try { await D.require('data/plan-edit').setColour(id, rows.map((r) => String(r.objektid)), colour); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); return; }
        if (!ds || ds.id !== id || !slots) return;
        s.updatedAt = null; render(ds, slots);
      }
      /** Open the merge with another copy of the plan. @param {{id: string, name: string}} other */
      function startMerge(other) {
        endMerge();
        merging = D.require('ui/bearbeta/plan-merge-view').create(ctx, { ds, other, map: () => handle, onClose: () => { endMerge(); renderInspector(); },
          onDone: () => { endMerge(); s.updatedAt = null; if (ds && slots) render(ds, slots); } });
        renderInspector();
        // Its section comes above the stages, where the button was pressed: on a phone it was out of sight, and nothing seemed to happen.
        const el = merging.el; const seen = () => { if (el.isConnected) (el.closest('dm-collapsible') || el).scrollIntoView({ block: 'start', behavior: 'auto' }); }; seen(); requestAnimationFrame(seen);
      }
      /** Om planen's parts: the facts, a grid the app cannot convert, Ändra status, and the archive package. @param {any} info */
      function aboutParts(info) {
        const kv = /** @type {any} */ (h('dm-kv'));
        // The plan's identity without braces, and a comprehensive plan's status as its planhändelse with its date (F90 a).
        const identity = String(info.objektid || '').replace(/[{}]/g, '').trim();
        const isOp = s.slag === 'oversiktsplan'; const exchange = D.require('data/plan-exchange');
        const qualityText = (q) => [q.digitaliseringsniva || '', `${t('plan.facts.quality.lines')}: ${t(q.korrigeradeGranser ? 'common.yes' : 'common.no')}`, `${t('plan.facts.quality.basis')}: ${t(q.kontrolleratPlaneringsunderlag ? 'common.yes' : 'common.no')}`].filter(Boolean).join('; ');
        kv.items = [
          info.beteckning ? { label: t('plan.field.beteckning'), value: info.beteckning } : null,
          identity ? { label: t('plan.field.objektid'), value: identity } : null,
          info.kommun || info.kommunkod ? { label: t('plan.field.kommun'), value: [info.kommun, info.kommunkod].filter(Boolean).join(' ') } : null,
          info.bauNVO ? { label: t('plan.field.baunvo'), value: info.bauNVO } : null,
          info.typ ? { label: t('plan.field.typ'), value: info.typ } : null,
          info.status ? { label: t(isOp && info.land !== 'DE' ? 'plan.field.planhandelse' : 'plan.field.status'), value: isOp ? `${info.status} ${info.datumPlanhandelse || ''}`.trim() : info.status } : null,
          // A foreign plan's own dates and facts, under their own names.
          ...(Array.isArray(info.uppgifter) ? info.uppgifter : []).map((x) => ({ label: String(x.label), value: String(x.value) })),
          info.datumLagakraft ? { label: t(info.land && info.land !== 'SE' ? 'plan.field.force' : 'plan.field.lagakraft'), value: info.datumLagakraft } : null,
          info.datumAntagande ? { label: t('plan.field.antagande'), value: info.datumAntagande } : null,
          info.datumOverklagat ? { label: t('plan.field.overklagat'), value: info.datumOverklagat } : null,
          info.datumPaborjat ? { label: t('plan.field.paborjat'), value: info.datumPaborjat } : null,
          info.genomforandetid ? timeItem(info) : null,
          info.diarienummer ? { label: t('plan.field.diarienummer'), value: info.diarienummer } : null,
          info.beslutandeOrganisation ? { label: t('plan.field.organisation'), value: info.beslutandeOrganisation } : null,
          isOp && Array.isArray(info.underlag) && info.underlag.length ? { label: t('plan.underlag.title'), value: opModel.underlagOf(info).map((u) => [u.typ, u.dokument.map(opModel.labelOf).filter(Boolean).join(', ')].filter(Boolean).join(': ')).join('; ') } : null,
          info.digitaliseringsbeskrivning ? { label: t('plan.field.digitalisering'), value: info.digitaliseringsbeskrivning } : null,
          info.beslutstyp ? { label: t('plan.field.beslutstyp'), value: info.beslutstyp } : null,
          info.planbeskrivning ? { label: t('plan.field.planbeskrivning'), value: info.planbeskrivning } : null,
          Array.isArray(info.handlingar) && info.handlingar.length ? { label: t('plan.field.handlingar'), value: info.handlingar.map((d) => d.namn).join('; ') } : null,
          typeof info.digitaltUrsprung === 'boolean' ? { label: t('plan.field.digitalt'), value: t(info.digitaltUrsprung ? 'common.yes' : 'common.no') } : null,
          info.anvandbarhet ? { label: t('plan.field.anvandbarhet'), value: info.anvandbarhet } : null,
          exchange.quality(info.kvalitet) ? { label: t('plan.prop.kvalitetsbeskrivning'), value: qualityText(exchange.quality(info.kvalitet)) } : null,
          exchange.position(info.lagesbestamning) ? { label: t('plan.prop.geometrimetadata'), value: t('plan.facts.position.' + info.lagesbestamning.metod) } : null,
          info.anteckning ? { label: t('plan.field.note'), value: info.anteckning } : null,
          D.require('data/kinds').unreadOf(info) ? { label: t('plan.field.unread'), value: D.require('data/kinds').unreadOf(info) } : null,
          { label: t('plan.field.objects'), value: i18n.formatNumber(s.rows.length) },
          info.format ? { label: t('plan.field.format'), value: t('plan.format.' + (info.format || 'detaljplan')) } : null,
          info.crs ? { label: t('plan.field.crs'), value: geo.crsText(info.crs) } : null,
          s.rows.some((r) => known(r.underkant) || known(r.overkant)) ? { label: t('plan.field.hojdsystem'), value: geo.heightLabel(info.hojdsystem) || t('plan.hojdsystem.none') } : null,
        ].filter(Boolean);
        const parts = [kv]; const country = D.require('data/country');
        // A German plan is read and shown under every package; what the app does with it beyond that belongs to Germany's.
        if (info.land === 'DE' && !country.is('DE')) parts.push(h('div', { class: 'dm-row-wrap', role: 'status', 'data-plan-country': 'DE' }, h('span', { class: 'dm-small', text: t('plan.land.other', { owner: t('country.DE') }) }), ui.button({ label: t('country.notice.button'), icon: 'globe', size: 'sm', title: t('country.notice.button.tip'), 'data-country-change': '', onClick: () => ctx.shell.openSetting('country') })));
        // A system the app cannot convert: the objects are read, but not drawn in the wrong place.
        if (geo.crsUnknown(info.crs)) parts.push(h('p', { class: 'dm-error dm-small', 'data-plan-crs-unknown': '', text: t('plan.crs.unknown', { crs: String(info.crs) }) }));
        // A plan whose own file the app changes has its status there, not in the table beside it.
        const inFile = !!ds && !!info.xplan && D.require('data/xplan-ops').holds(ds) && D.require('data/xplan-ops').VERSIONS.includes(String(info.xplan));
        parts.push(h('div', { class: 'dm-row-wrap' }, inFile ? null : ui.button({ label: t(swedish() ? 'plan.facts.edit' : 'plan.status.edit'), icon: 'pencil', size: 'sm', title: t(!swedish() ? 'plan.status.edit.hint' : s.slag === 'oversiktsplan' ? 'plan.facts.edit.hint.op' : 'plan.facts.edit.hint'), 'data-plan-facts-edit': '', onClick: () => editStatus().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }),
          // The municipality's own description in Word, tagged with themes and motives in a copy (P-1267).
          s.slag === 'detaljplan' && swedish() ? ui.button({ label: t('planword.tags.open'), icon: 'file-text', size: 'sm', title: t('planword.tags.hint'), 'data-plan-word-tags': '', onClick: () => D.require('ui/bearbeta/plan-word').tagDescription(ctx, ds.id).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 })) }) : null));
        const archive = archiveBlock(info);
        if (archive) parts.push(archive);
        return parts;
      }
      /**
       * An object's words in a list: a comprehensive plan's name or content type, a detailed plan's designation and formulation,
       * the plan area's type.
       */
      const areaText = (r) => (s.slag === 'oversiktsplan' ? r.namn || r.innehallstyp : [r.beteckning, plan.shownTemplate(r.formulering)].filter(Boolean).join(' ')) || (r.objekttyp === 'planomrade' ? t('plan.type.planomrade') : '') || String(r.objektid || '–');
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
      async function fixOrder(list) {
        // The list may be from before the plan was drawn again (edit mode just begun): the map answers for the rows it has drawn.
        await drawn();
        if (!handle) return;
        const rows = list.map((r) => s.byId.get(planLinks.key(r.objektid)) || r);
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
       * unticking lets it go: a section of its own (B-154), how to use it in its heading's tip, and one short line while it is empty.
       * @param {any[]} stack @param {Function} fold the inspector's sections (renderInspector)
       */
      function stackBlock(stack, fold) {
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
            return ui.button(Object.assign({ label: t('plan.stack.' + dir), icon: 'arrow-' + dir, 'icon-only': true, variant: 'ghost', size: 'sm', title, disabled: !onClick, onClick, ['data-plan-stack-' + dir]: String(r.objektid || '') }, kind ? { label: s.slag === 'oversiktsplan' ? title : t('plan.kind.to.' + kind) } : {}, kind ? { 'data-plan-stack-kind': kind } : {}));
          };
          return h('div', { class: 'dm-row' }, arrow('up'), arrow('down'));
        } : null;
        // How the list is filled and used, a comprehensive plan's way to choose several with fingers, and while the plan is edited
        // what the arrows do: the heading's tip.
        const tip = [stack.length ? t('plan.stack.hint') : t('plan.stack.empty'), s.slag === 'oversiktsplan' ? t('plan.select.hint') : '',
          reorder ? t(s.slag === 'oversiktsplan' ? 'plan.stack.order.op' : 'plan.stack.order.dp') + ' ' + t(s.slag === 'oversiktsplan' ? 'plan.stack.kind.op' : 'plan.stack.kind.dp') : ''].filter(Boolean).join(' ');
        if (!stack.length) {
          return fold('stack', t('plan.stack.title'), [h('p', { class: 'dm-help dm-small', text: t('plan.stack.none') })], { tip, attrs: { 'data-plan-stack': '0', 'data-plan-select-hint': s.slag === 'oversiktsplan' ? '' : null } });
        }
        // The order a detailed plan's rules give; a comprehensive plan has none to break (G565).
        const wrong = s.slag === 'oversiktsplan' ? [] : outOfOrder(stack.slice(0, 200));
        return fold('stack', t('plan.stack.title'), [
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
          // The file's own order against the rules: said always, put right while the plan is edited.
          wrong.length ? h('div', { class: 'dm-stack-sm', 'data-plan-stack-wrong': String(wrong.length) },
            h('p', { class: 'dm-help dm-small', text: t('plan.stack.wrong', { n: wrong.length }) }),
            editor.editing ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plan.stack.fix'), icon: 'list-ordered', size: 'sm', title: t('plan.stack.fix.hint'), 'data-plan-stack-fix': '', onClick: () => fixOrder(stack).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })) : null) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('plan.select.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.select.clear.hint'), 'data-plan-picked-clear': '', onClick: () => pick([]) }))],
        { tip, count: stack.length, attrs: Object.assign({ 'data-plan-stack': String(stack.length), 'data-plan-stack-from': s.stackFrom || 'picked', 'data-plan-stack-order': reorder ? '' : null, 'data-plan-select-hint': s.slag === 'oversiktsplan' ? '' : null }, s.picked.length > 1 ? { 'data-plan-picked': String(s.picked.length) } : {}) });
      }
      /** What is known about the plan's standing, kept with the dataset: its status, when it gained legal force, and a note. */
      /** Whether the plan is Swedish: its facts are the national specifications' (ui/bearbeta/plan-facts). */
      const swedish = () => !(s.info || {}).land || s.info.land === 'SE';
      /** The dialog with the plan's facts; what is changed is a step in the plan's log. @param {{missing?: string[]}} [asked] what a step lacks, shown first */
      async function editStatus(asked = {}) {
        if (!(await D.require('ui/bearbeta/plan-facts').open(ui, { id: ds.id, slag: s.slag, info: s.info, missing: asked.missing }))) return;
        s.info = (await datasets.ensureOpen(ds.id)).meta.plan;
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
                if (!type) { files.download(await D.require('platform/turns').blob(file.bytes, 'application/octet-stream'), shown.split('/').pop() || shown); return; }
                const u = URL.createObjectURL(await D.require('platform/turns').blob(file.bytes, type));
                window.open(u, '_blank', 'noopener');
                setTimeout(() => URL.revokeObjectURL(u), 60000);
              } })));
          }
        }).catch(() => {});
        return h('details', { class: 'dm-more', open: s.archiveShut ? null : true, ontoggle: (/** @type {any} */ ev) => { s.archiveShut = !ev.target.open; }, 'data-plan-archive': bad ? 'changed' : 'ok' },
          h('summary', { text: t('plan.archive.title') }),
          h('p', { class: bad ? 'dm-error dm-small' : 'dm-help dm-small', text: bad ? t('plan.archive.bad', { n: bad }) : t('plan.archive.ok', { n: a.stammer || 0 }) }),
          a.planprovad === false ? h('p', { class: 'dm-error dm-small', 'data-plan-archive-unproved': '', text: t('plan.archive.unproved') }) : null,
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
      const HIDDEN_EXTRAS = new Set(['objektversion', 'versionGiltigFran', 'ursprungligGeometri', 'planeringsunderlag', 'bestammelsevarde']);
      function extraItems(row) {
        let extras = null;
        try { extras = row.egenskaper ? JSON.parse(row.egenskaper) : null; } catch (_e) { extras = null; }
        if (!extras || typeof extras !== 'object' || Array.isArray(extras)) return [];
        const byId = new Map(s.rows.map((r) => [String(r.objektid || '').toLowerCase(), r]));
        const nameOf = (id) => {
          const r = byId.get(String(id).toLowerCase());
          if (!r) return String(id);
          return (s.slag === 'oversiktsplan' ? [r.innehallstyp, r.namn] : [r.beteckning, plan.shownTemplate(r.formulering)]).filter(Boolean).join(' ') || String(id);
        };
        const show = (key, v) => {
          if (typeof v === 'boolean') return t(v ? 'common.yes' : 'common.no');
          if (typeof v === 'number') return i18n.formatNumber(v);
          if (Array.isArray(v)) return (/^(berorAnnatInnehall|reglerarAnvandningsbestammelse)$/.test(key) ? v.map(nameOf) : v.map((x) => show(key, x))).join('; ');
          if (key === 'externReferens' && v && typeof v === 'object') return [opModel.labelOf(v), opModel.dayOf(v.tidsstampel)].filter(Boolean).join(', ');
          if (v && typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${show(k, x)}`).join(', ');
          return String(v);
        };
        // How the positions were determined, in the schema's words; the rest of the metadata only follows the file.
        const method = D.require('data/plan-exchange').methodText(extras.geometrimetadata);
        if (method) extras.geometrimetadata = method; else delete extras.geometrimetadata;
        return Object.entries(extras).filter(([key]) => !HIDDEN_EXTRAS.has(key) && !(key === 'utanBestammelse' && extras.utanBestammelse !== true))
          .map(([key, v]) => (key === 'utanBestammelse' ? { label: t('plan.prop.utanBestammelse'), value: t('plan.prop.utanBestammelse.value') } : { label: i18n.has('plan.prop.' + key) ? t('plan.prop.' + key) : key, value: show(key, v) }));
      }
      /** The objects without a place on the map (content described only in text), to be read in the inspector. */
      /** @param {Function} fold the inspector's sections (renderInspector) */
      function withoutPlace(fold) {
        const rows = s.rows.filter((r) => !r.geometri && r.objekttyp !== 'planomrade');
        if (!rows.length) return null;
        const text = (r) => (s.slag === 'oversiktsplan' ? [r.innehallstyp, r.namn].filter(Boolean).join(' – ') : [r.beteckning, plan.shownTemplate(r.formulering)].filter(Boolean).join(' ')) || r.objektid || '–';
        return fold('unplaced', t('plan.unplaced', { n: rows.length }), [h('ul', { class: 'dm-plan-provisions' }, rows.slice(0, 200).map((r) => h('li', { onclick: () => pick([r]) }, h('span', { text: text(r) }))))], { attrs: { 'data-plan-unplaced': '' } });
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
        const span = tm.start ? t('plan.time.span', { start: tm.start, end: tm.end }) + ' ' + t(tm.over ? 'plan.time.over' : tm.ahead ? 'plan.time.ahead' : 'plan.time.running') : t('plan.time.nostart');
        return { label: t('plan.provisions.time'), value: `${length} (${t('plan.time.months', { n: tm.months })}), ${span}` };
      }
      /** A boundary line clicked: its kind and what it bounds (BFS 2020:6), and the way to let it go. @param {{type: string}} b */
      function boundaryDetails(b) {
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('plan.field.objekttyp'), value: t('plan.line.title') }, { label: t('common.name'), value: t('plan.line.' + b.type) }];
        return h('div', { class: 'dm-stack-sm', 'data-plan-boundary': b.type }, kv, h('p', { class: 'dm-small', text: t('plan.line.' + b.type + '.about') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ title: t('tip.deselect'), label: t('common.close'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => pick([]) })));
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
          row.formulering ? { label: t('plan.field.formulering'), value: plan.shownTemplate(row.formulering) } : null, row.kategori ? { label: t('plan.field.kategori'), value: row.underkategori ? `${row.kategori} / ${row.underkategori}` : row.kategori } : null,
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
          ui.button({ title: t('tip.copy.text'), label: t('plan.copy.text'), icon: 'copy', size: 'sm', onClick: async () => { try { await navigator.clipboard.writeText(isOp ? [row.innehallstyp, row.namn, row.precisering].filter(Boolean).join(' – ') : `${row.beteckning ? row.beteckning + ' ' : ''}${row.formulering || ''}`); ui.toast.show(t('plan.copied'), { kind: 'ok' }); } catch (_e) { /* clipboard unavailable */ } } }),
          ui.button({ label: t('map.edit.table'), icon: 'table', size: 'sm', title: t('map.edit.table.hint'), onClick: options.onTable }),
          ui.button({ title: t('tip.deselect'), label: t('common.close'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => pick([]) })));
        return box;
      }

      // ---- the AI panel (B-78) ----
      /**
       * The AI panel is offered in the tier BIM och GIS (platform/tier ai.panel) for a comprehensive plan and for a Swedish detailed
       * plan, whose provisions come from Boverket's catalogue and whose shapes go in a Swedish grid.
       */
      const aiShown = () => tier.shows('ai.panel') && (s.slag === 'oversiktsplan' || !((s.info || {}).land) || s.info.land === 'SE');
      /** A detailed plan's own tools and words in the panel (ai/dp-tools, P-537); a comprehensive plan has the panel's own. */
      const aiAdapter = () => (s.slag === 'oversiktsplan' ? undefined : { tools: D.require('ai/dp-tools'), key: (k) => (/^(hint|placeholder)\./.test(k) ? 'dp.ai.' : 'plan.ai.') + k });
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
       * @param {{mode?: string, brief?: string, reveal?: boolean, asked?: boolean}} opts `reveal`: asked for from elsewhere in the inspector, which is moved to it (G684); `asked`: opened by the person now, and brought into sight
       */
      function openAi(opts) {
        D.ensure(['ai'], () => {
          if (!slots || !ds) return;
          if (ai) ai.destroy();
          ai = D.require('ui/bearbeta/plan-ai').create(ctx, {
            datasetId: ds.id, mode: opts.mode, brief: opts.brief, second: () => toRita(),
            toDraw: (mode, question) => { if (mode === 'ask' || !toRita()) return false; options.onDraw({ keys: { openPlanAi: { datasetId: ds.id, mode, brief: question } } }); return true; }, rows: () => s.rows, sources: overlaySources,
            view: () => ({ picked: s.picked, marked: s.marked, feature: overlayFeature() }),
            map: () => handle, adapter: aiAdapter(),
            pick: (ids) => { byAi = true; pick(ids.map((id) => s.byId.get(planLinks.key(id))).filter(Boolean)); },
            onApproved: () => { s.updatedAt = null; if (ds && slots) render(ds, slots); },
          });
          renderInspector(); if (opts.asked) inspector.follow(ai.el);
          if (opts.reveal) { const own = ai; own.ready.then(() => { if (own !== ai || !own.el.isConnected) return; if (digitise && digitise.place) digitise.place.forget(); /* the step pressed is left: kept in its place, it moved the question out of view at the next redraw */ own.el.scrollIntoView({ block: 'start' }); const q = /** @type {any} */ (own.el.querySelector('[data-ai-question]')); if (q) { q.focus({ preventScroll: true }); if (q.scrollIntoView) q.scrollIntoView({ block: 'nearest' }); } }); }
        }).catch((err) => ctx.shell.partFailed(err));
      }

      /** What was half drawn when the map was left (for Rita's 3D, or another mode), until the plan is edited again. @type {{id: string, half: any}|null} */
      let halfDrawn = null;
      /** How the plan looks as it is left for another mode (P-994): the part of it in view, the areas chosen, and whether it is edited. */
      function leave() {
        if (!ds || !slots || s.id !== ds.id) return null;
        if (back) return back;
        const moved = handle && mapOf === ds.id ? handle.viewMoved() : null;
        const half = editor.half() || (halfDrawn && halfDrawn.id === ds.id ? halfDrawn.half : null); const lost = half && !halfDrawn ? half.lost : '';
        // Rita's plan is open for editing by the mode alone; Bearbeta opens it so when something is half drawn.
        const editing = !!editor.editing && (!options.draw || !!half.drawing);
        return { half, lost, view: s.view, viewBox: h3 ? h3.viewBox() : s.viewBox, from3d: h3 ? h3.standpoint() : s.from3d, left: moved ? { id: ds.id, view: moved } : left, hiddenCats: s.hiddenCats, many: s.many, picked: s.picked.map((r) => ({ objektid: r.objektid })), editing };
      }
      /** The name of what is half drawn in the plan, or ''. */
      const begun = () => (back ? back.begun || '' : ds && slots && s.id === ds.id ? editor.begun() || (halfDrawn && halfDrawn.id === ds.id && halfDrawn.half.drawing && halfDrawn.half.drawing.corners.length ? t('viewbar.drawArea') : '') : '');
      function destroy() { D.require('ui/typing').within('plan', null); seq++; aiMarks.destroy(); settle(); endMerge(); endScan(); if (digitise) digitise.destroy(); digitise = null; if (german) german.destroy(); german = null; germanAsked = false; if (headFit) { headFit.disconnect(); headFit = null; } if (narrowQuery) narrowQuery.removeEventListener('change', onNarrow); if (shutEye) { shutEye.disconnect(); shutEye = null; } note3d = null; editBarEl = null; measureBtn = null; if (unEdit) { unEdit(); unEdit = null; } if (unTheme) { unTheme(); unTheme = null; } if (unDrawn) { unDrawn(); unDrawn = null; } if (ai) { ai.destroy(); ai = null; } if (options.overlays) options.overlays.detach(); editor.destroy(); measurer.destroy(); measurer3d.destroy(); sections.destroy(); if (handle) { handle.finalize(); handle = null; } if (h3) { h3.destroy(); h3 = null; } if (unOverlays) { unOverlays(); unOverlays = null; } layerCtl = null; legendCtl = null; mapEl = null; slots = null; barEl = null; basemapEl = null; }
      return { render: show, destroy, keep: leave, begun, pick, selectBox, setBoxMode, renderInspector, leftPanel, fit, setView, state: s, sections, editor, measurer, measurer3d, openAi, get ai() { return ai; }, get handle() { return handle; }, get redrawing() { return redrawing(); }, get plan3d() { return h3; }, get layers() { return layerCtl; }, get legend() { return legendCtl; }, get viewBar() { return barEl; } };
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
