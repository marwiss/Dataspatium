// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The view in Bearbeta of the kind `layers` (kartlager): one or more GeoPackages with many layers kept as one dataset, a row per
 * feature with its layer (`lager`), file (`fil`), geometry in WGS 84 and attributes (`egenskaper`, JSON), and the layers described
 * in `_meta.layers` = {filer, lager: [{namn, fil, geometrityp, antal, crs}]}. The layers are drawn on one map in OpenLayers
 * (viz/ol-map, B-90 step 2), each with its own
 * symbol, and are shown and hidden with the shared list and legend (ui/viz/layer-list), remembered per dataset with the
 * background map (ui/viz/basemap-memory, asked for nothing at start). A clicked feature shows its attributes in the inspector;
 * the table is a tab away, and what is done there shows here. As every view with a map (F145 a, F586 a): the head with the name
 * and the views, the map without margins with *Anpassa till alla lager* beside its zoom, and the view bar (dm-view-bar) with the
 * navigation and the menus Visa and Data; the background map is a section of the object panel. The features are drawn, changed and
 * removed with the tools of a layer of one's own (ui/bearbeta/layer-draw over data/layer-rows, P-1278), in the layer chosen at the top
 * of the inspector: at once in Rita, and with *Rita i lagret* here. Öppna i QGIS (Data) opens the layers as a GeoPackage in QGIS through the bridge (ui/bearbeta/edit-apps), the edit followed at the top of the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/layers-view', ['ui/base', 'data/datasets', 'data/geo', 'data/kinds', 'viz/ol', 'viz/ol-map', 'viz/data', 'ui/viz/basemap-choice', 'ui/viz/basemap-memory', 'ui/viz/layer-list', 'platform/tier', 'ui/view-bar', 'ui/bearbeta/edit-apps', 'ui/collapsible', 'ui/bearbeta/map-ai', 'ui/bearbeta/map-measure', 'ui/bearbeta/layer-draw', 'data/layer-rows', 'ui/bearbeta/inspector-sections'], (base, datasets, geo, kinds, olMod, olMap, vizData, basemapChoice, memory, layerList, tier, viewBar, editApps, collapsible, mapAi, mapMeasure, layerDraw, layerRows, inspector) => {
    const { h, t, i18n, replace } = base;
    /** More features than this are left out of the map; the table has them all. */
    const MAX_ROWS = 20000;
    const SEP = '::';
    const FIELDS = ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'];
    const fileName = (fil) => String(fil || '').split(/[\\/]/).pop() || String(fil || '');
    const geometryOf = (row) => geo.parseGeometry(row.geometri);
    const keyOf = (fil, namn) => `${fil || ''}${SEP}${namn || ''}`;

    /**
     * The layers of a `layers` dataset in the order `_meta.layers` gives them, then any other its rows name; a layer whose rows
     * were all removed is left out, unless `empty` asks for it (to draw in it again). @param {any} ds @param {any[]} rows
     * @param {{empty?: boolean}} [o] @returns {any[]} ui/viz/layer-list's LayerInfo
     */
    function layersOf(ds, rows, o = {}) {
      const described = ds && ds.layers && Array.isArray(ds.layers.lager) ? ds.layers.lager : [];
      const byKey = new Map();
      for (const m of described) {
        if (!m || !m.namn) continue;
        const key = keyOf(m.fil, m.namn);
        if (!byKey.has(key)) byKey.set(key, { key, fil: String(m.fil || ''), namn: String(m.namn), typ: m.geometrityp, crs: m.crs, kolumner: m.kolumner, rows: [] });
      }
      for (const r of rows) {
        const key = keyOf(r.fil, r.lager);
        if (!byKey.has(key)) byKey.set(key, { key, fil: String(r.fil || ''), namn: String(r.lager || ''), typ: r.geometrityp, crs: null, rows: [] });
        byKey.get(key).rows.push(r);
      }
      return Array.from(byKey.values()).filter((l) => o.empty || l.rows.length).map((l) => ({
        key: l.key, group: l.fil, groupLabel: fileName(l.fil) || (ds && ds.name) || '', label: l.namn || t('layers.unnamed'), title: l.fil, count: l.rows.length,
        mark: layerList.markOf(l.typ) || layerList.markOfRows(l.rows, geometryOf), rows: l.rows, crs: l.crs, namn: l.namn, fil: l.fil, typ: l.typ, kolumner: l.kolumner,
      }));
    }
    /** A feature's attributes from `egenskaper` as label and text, for the inspector. @param {any} row */
    function attributesOf(row) {
      let props = null;
      try { props = row.egenskaper ? JSON.parse(row.egenskaper) : null; } catch (_e) { props = null; }
      if (!props || typeof props !== 'object' || Array.isArray(props)) return [];
      const show = (v) => (v === null || v === undefined ? '' : typeof v === 'boolean' ? t(v ? 'common.yes' : 'common.no') : typeof v === 'number' ? i18n.formatNumber(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
      return Object.entries(props).slice(0, 80).map(([k, v]) => ({ label: k, value: show(v) }));
    }

    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {any} options `onTable`; tileFactory for tests (no tiles are fetched); `draw` in the mode Rita and `onDraw` the way there;
     *   overlays the other datasets drawn over the layers (ui/viz/map-overlays: attach, extend, block, detach)
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      const s = { id: null, basemap: 'none', hidden: new Set(), selected: null, rows: [], layers: [], updatedAt: null, truncated: false, /** The key of the layer drawn in. */ into: '' };
      let ds = null; let slots = null; let mapEl = null; let handle = null; let seq = 0; let groups = []; let ctl = null; let picked = null; let barEl = null; let hintLine = viewBar.hintLine({ 'data-map-hint': '' });
      /** The dataset the map was last drawn for, whose place on the map stays as it is drawn in. */
      let drawnId = '';
      /** The background map's section of the object panel. @type {HTMLElement|null} */
      let basemapEl = null;
      /** Sweden's orthophoto: read on the next drawing, because the person chose it. */
      let orthoLoad = false;
      /** The menu Data: Öppna i QGIS (ui/bearbeta/edit-apps), filled anew when an edit starts or ends or a bridge comes or goes. @type {any} */
      let dataMenu = null;
      let unEdit = null;
      /** The way to stop hearing of what is drawn over the layers: *Mät* snaps to it (P-1074). */
      let unDrawn = /** @type {(() => void)|null} */ (null);
      /** Fråga AI, last in the inspector (P-537, P-3194). */
      const ai = mapAi.create(ctx, { dataset: () => ds, handle: () => handle, overlays: options.overlays, busy: () => editor.busy, inspector: () => renderInspector(), second: () => toRita(), toRita: (/** @type {any} */ how) => { if (!toRita()) return false; options.onDraw(how); return true; },
        chosen: () => (s.selected ? { id: s.selected._rowid } : null), changed: (fresh) => { if (slots) { s.selected = null; render(fresh, slots).catch((err) => D.log('layers', err)); } } });
      /** *Mät* (P-418), snapping to the layers that show and the datasets over them. */
      const measurer = mapMeasure.create(ctx, { handle: () => handle, dataset: () => ds, changed: () => { if (barEl) barEl.sync(); },
        before: () => { for (let i = 0; i < 4 && editor.escape(); i++) { /* every tool at work */ } },
        sources: () => groups.filter((g) => g.source && g.group.getVisible()).map((g) => g.source).concat(options.overlays && options.overlays.snapSources ? options.overlays.snapSources() : []) });
      /** The layer drawn in: the one chosen, else that of the feature chosen, else the first that shows and has one kind of geometry. */
      function intoLayer() {
        const kept = s.layers.find((l) => l.key === s.into);
        if (kept) return kept;
        const own = s.selected ? s.layers.find((l) => l.rows.includes(s.selected)) : null;
        const l = own || s.layers.find((x) => !s.hidden.has(x.key) && kindOf(x)) || s.layers[0] || null;
        s.into = l ? l.key : '';
        return l;
      }
      /** What data/layer-rows reads out of a layer's rows, once for each reading of them. */
      const known = new WeakMap();
      const once = (what) => (l) => { let of = known.get(l); if (!of) known.set(l, of = {}); if (!(what in of)) of[what] = layerRows[what](l); return of[what]; };
      const kindOf = once('kindOf'); const fieldsOf = once('fieldsOf');
      /** A feature as the drawing tools take it: its attributes by name, and its place. */
      /** What an AI has just changed, marked on the map. */
      const aiMarks = D.require('ui/ai/map-marks').create({ handle: () => handle, dataset: () => ds });
      const asFeature = (row) => ({ layer: keyOf(row.fil, row.lager), properties: Object.assign({}, layerRows.attributes(row), { _rowid: row._rowid }), geometry: geometryOf(row) });
      const layerOf = (sel) => s.layers.find((l) => l.key === sel.layer) || { rows: [] };
      /** The drawing tools (ui/bearbeta/layer-draw) on the rows of this dataset's layers (data/layer-rows). */
      const editor = layerDraw.create(ctx, {
        dataset: () => ds,
        changed: async () => { if (!ds || !slots) return; const fresh = await datasets.get(ds.id); if (fresh && slots) await render(fresh, slots); },
        inspector: () => renderInspector(),
        select: (sel) => { if (sel) pick(sel.properties._rowid); else select(null, null); },
        sync: () => syncTools(),
        store: {
          available: () => ds.kind === 'layers' && kinds.shown(ds), kind: () => { const l = s.truncated ? null : intoLayer(); return l && kindOf(l); },
          title: () => { const l = intoLayer(); return l ? t('layers.draw.into', { layer: l.label }) : t('layer.draw.start'); }, why: () => t(s.truncated ? 'layers.draw.truncated' : 'layers.draw.mixed'),
          empty: () => { const l = intoLayer(); return !s.truncated && !!l && !l.rows.length; },
          data: (f) => asFeature(f.get('row')), rowid: (f) => Number(f.get('row')._rowid), groups: () => groups.filter((g) => g.group.getVisible()),
          // What is drawn shows, also in a layer that was hidden.
          add: (g) => { const l = intoLayer(); if (ctl && l && s.hidden.has(l.key)) ctl.setVisible([l.key], true); return layerRows.addFeature(ds.id, l, g); },
          set: (rowid, g) => layerRows.setGeometry(ds.id, rowid, g), remove: (rowid) => layerRows.deleteFeature(ds.id, rowid),
          fields: async (sel) => fieldsOf(layerOf(sel)).map((f) => ({ name: f.name, label: f.name })), save: (rowid, values, sel) => layerRows.setValues(ds.id, rowid, values, fieldsOf(layerOf(sel))),
        },
      });
      const toRita = () => !!options.onDraw && editor.can && !editor.editing;
      /** The bar's tools: the map's, and those of the layer drawn in. */
      function setActions() {
        if (!barEl || !handle) return;
        barEl.toolAttrs = editor.barAttrs();
        barEl.actions = Object.assign({}, handle.adapter, { deselect: () => { if (measurer.escape() || editor.escape()) return; select(null, null); if (options.overlays) options.overlays.clear(); renderInspector(); } }, editor.barActions());
      }
      function syncHint() { const now = editor.hint(); hintLine.show(now ? now.tool : '', now ? now.step : ''); }
      function syncTools() { if (measurer.mode && editor.busy) { measurer.stop(); if (handle) handle.setInteractive(false); } if (barEl) { barEl.lead = editor.drawTools(); syncHint(); } }
      /** Another layer to draw in; what was half drawn is let go. @param {string} key */
      function drawInto(key) {
        editor.release();
        s.into = key;
        if (ctl && s.hidden.has(key)) ctl.setVisible([key], true);
        setActions(); syncTools(); renderInspector();
      }
      /** A feature chosen by its rowid. @param {any} rowid */
      function pick(rowid) {
        for (const g of groups) { const f = g.source.getFeatures().find((x) => Number(x.get('row')._rowid) === Number(rowid)); if (f) { select(f.get('row'), f, g.group); return true; } }
        return false;
      }
      function fillEdit() {
        if (dataMenu) dataMenu.fill([...(ds ? editApps.buttons(ctx, ds) : []), options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('bearbeta.view.table.hint'), onClick: options.onTable })]);
      }

      /** What the map was left with in the mode before (ui/bearbeta/kept-view), until it is drawn. @type {any} */
      let back = options.kept || null;
      /** What the map was left with in Rita, half drawn there. @type {any} */ let carried = null;
      /** How the map looks as it is left for another mode (P-994): the part of it in view and the feature chosen. */
      function keep() {
        if (!ds || !slots || s.id !== ds.id) return null;
        if (back) return back;
        const half = editor.editing || !carried || carried.id !== ds.id ? editor.half() : carried.half;
        return { half, lost: half ? half.lost : '', editing: !!editor.editing && (!options.draw || !!(half && half.corners)), into: s.into, view: handle ? olMap.seen(handle) : null, row: s.selected ? s.selected._rowid : null, updatedAt: ds.updatedAt };
      }
      /** The name of what is half drawn, or ''. */
      const begun = () => (back ? back.begun || '' : carried && carried.id === s.id && !editor.editing ? carried.begun || '' : ds && slots && s.id === ds.id ? editor.begun() : '');
      async function load(dataset) {
        ds = dataset;
        if (!unDrawn && options.overlays && options.overlays.onDrawn) unDrawn = options.overlays.onDrawn(() => measurer.resnap());
        if (s.id !== dataset.id) {
          Object.assign(s, { id: dataset.id, selected: null, hidden: new Set(), basemap: 'none', updatedAt: null, rows: [], into: '' });
          // The background map and the hidden layers it had last (ui/viz/basemap-memory asks nothing).
          const [kept, hidden] = await Promise.all([memory.recall('map', dataset.id), layerList.recall(dataset.id)]);
          if (s.id !== dataset.id) return;
          if (kept) s.basemap = kept.basemap;
          if (hidden) s.hidden = hidden;
        }
        if (s.updatedAt === dataset.updatedAt && s.rows.length) return;
        const columns = await datasets.columns(dataset.id);
        const data = await vizData.fetchRows(dataset.id, { fields: FIELDS.filter((f) => columns.some((c) => c.name === f)), limit: MAX_ROWS, rowid: true });
        s.rows = data.rows.map((r, i) => Object.assign({ _i: i }, r));
        s.truncated = (Number(dataset.rowCount) || 0) > s.rows.length;
        s.layers = layersOf(dataset, s.rows, { empty: true });
        s.updatedAt = dataset.updatedAt;
        // The feature chosen is the one with its rowid, as it stands now.
        if (s.selected) { const rowid = s.selected._rowid; s.selected = s.rows.find((r) => r._rowid === rowid) || null; }
      }

      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target @param {boolean} [now] the person's own choice: not held back by a shape being drawn */
      async function render(dataset, target, now = false) {
        slots = target;
        const my = ++seq;
        if (!unEdit) unEdit = editApps.subscribe((id) => { if (slots && ds && (id === ds.id || id === '*')) { fillEdit(); renderInspector(); } });
        try { await load(dataset); } catch (err) { replace(target.center, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); return; }
        if (!now) await editor.settled();
        if (my !== seq || !slots) return;
        const mine = back && back.id === dataset.id ? back : null;
        if (mine && mine.into) s.into = mine.into;
        // In Rita the layers are open for drawing at once; what was half drawn in another mode goes on.
        if (editor.can && !editor.editing && (options.draw || (!options.onDraw && mine && mine.editing))) await editor.begin().catch((/** @type {any} */ err) => D.require('ui/overlays').failed(shell, err));
        if (mine && mine.half) { if (editor.editing) editor.resume(mine.half); else carried = mine; }
        const orthos = await basemapChoice.options();
        if (my !== seq || !slots) return;
        const choices = [{ value: 'none', label: t('map.basemap.none') }, { value: 'osm', label: t('map.basemap.osm') }].concat(orthos);
        s.basemap = memory.within(s.basemap, choices);
        const basemapSel = /** @type {any} */ (h('dm-select', { label: t('map.basemap.service'), 'data-layers-basemap': '' }));
        basemapSel.options = choices;
        basemapSel.value = s.basemap;
        basemapSel.addEventListener('change', async () => {
          if (!(await basemapChoice.ensure(basemapSel.value))) { basemapSel.value = s.basemap; return; }
          s.basemap = basemapSel.value; choseMap = true;
          memory.remember('map', s.id, { basemap: s.basemap });
          orthoLoad = basemapChoice.isView(s.basemap);
          render(ds, target, true);
        });
        const orthoBtn = basemapChoice.isView(s.basemap) ? ui.button({ label: basemapChoice.viewLabels(s.basemap).label, icon: 'image', size: 'sm', title: basemapChoice.viewLabels(s.basemap).hint, 'data-map-ortho-load': '', onClick: () => { if (handle) basemapChoice.drawView(handle, { load: true, redraw: () => { orthoLoad = true; draw(); } }); } }) : null;
        mapEl = h('div', { class: 'dm-map-view dm-layers-view', 'aria-label': t('layers.view') });
        // A click in the map gives it the keys of the view bar.
        mapEl.addEventListener('pointerdown', () => { if (mapEl && document.activeElement !== mapEl) mapEl.focus({ preventScroll: true }); });
        // The background maps from services belong to the tier BIM och GIS (platform/tier).
        basemapEl = tier.shows('map.basemap') ? collapsible.create({ heading: t('map.basemap'), memory: 'map.panel', fold: 'basemap', attrs: { 'data-map-basemap-section': '' } }, basemapSel, orthoBtn ? h('div', { class: 'dm-row-wrap' }, orthoBtn) : null) : null;
        const showMenu = viewBar.menuOf({ id: 'view', buttons: [viewBar.looseButton(options)] });
        dataMenu = viewBar.menuOf({ id: 'data' });
        fillEdit();
        hintLine = viewBar.hintLine({ 'data-map-hint': '' });
        barEl = viewBar.create({ coming: viewBar.MOVES.concat('deselect', Object.keys(editor.barActions())), target: mapEl, toolAttrs: editor.barAttrs(), trail: [...showMenu.nodes, ...dataMenu.nodes],
          state: () => Object.assign({ mode: '', chosen: s.selected || editor.busy || (options.overlays && options.overlays.selected) ? 1 : 0 }, editor.barState()) });
        syncHint();
        replace(slots.center, viewBar.frame({ attrs: { 'data-layers-frame': '' }, body: mapEl, foot: [hintLine.el], bar: barEl,
          head: viewBar.head({ icon: 'layers', title: dataset.name, badges: kinds.badges(dataset), fit: true, tabs: options.tabs ? options.tabs({ loose: false }) : null,
            actions: options.draw ? [] : toRita() ? [ui.button({ label: t('rita.open'), icon: 'pen-tool', size: 'sm', variant: 'primary', title: t('rita.open.tip'), 'data-layer-draw-mode': '', onClick: () => options.onDraw() })] : editor.buttons() }) }));
        if (options.onLeft) options.onLeft();
        await draw();
        renderInspector();
        ai.rendered();
      }

      /** The background map's section of the object panel, for the mode to put under its list (F144 a, F589). */
      const leftPanel = () => basemapEl;
      let choseMap = false;
      async function draw() {
        if (!mapEl || !ds) return;
        const my = ++seq;
        // Drawn anew after a change, the map stays where it was.
        const seen = handle && editor.editing && drawnId === ds.id ? olMap.seen(handle) : null;
        if (handle) { handle.finalize(); handle = null; }
        groups = []; picked = null;
        mapEl.replaceChildren();
        try {
          const hd = await olMap.create(mapEl, { kind: 'map', name: ds.name, map: { layers: [], basemap: s.basemap, custom: { url: '', attribution: '' }, legend: false } }, { tileFactory: options.tileFactory, onFit: fit });
          if (my !== seq) { hd.finalize(); return; }
          handle = hd;
          drawnId = ds.id;
          setActions();
          if (hd.info.basemapDenied) {
            // Refused: none is chosen again, so that nothing says it is shown; one remembered from before is still remembered.
            s.basemap = 'none'; if (choseMap) memory.remember('map', s.id, { basemap: 'none' });
            const sel = /** @type {any} */ (basemapEl && basemapEl.querySelector('[data-layers-basemap]')); if (sel) sel.value = 'none';
            ui.toast.show(t('map.basemap.denied'), { kind: 'warn' });
          }
          basemapChoice.notifyKey(hd.info, () => { orthoLoad = true; draw(); });
          const syms = layerList.symbols(s.layers);
          groups = layerList.draw(hd, s.layers, syms, s.hidden, { geometryOf, onClick: (row, f, _e, layer) => select(row, f, layer) });
          ctl = layerList.create({ layers: s.layers, symbols: syms, hidden: s.hidden, onChange: (hidden) => { if (handle) layerList.apply(groups, hidden); layerList.remember(s.id, hidden); } });
          if (options.overlays) { await options.overlays.attach(hd, ds, { hostLayers: s.layers, fit, refresh: renderInspector, onSelect: () => select(null, null, true) }); if (my !== seq) return; }
          mapEl.setAttribute('data-layers-drawn', String(groups.length));
          measurer.mapDrawn();
          fit();
          if (seen) olMap.show(hd, seen);
          if (s.selected) pick(s.selected._rowid);
          if (back && back.id === ds.id) {
            olMap.show(hd, back.view);
            // The feature is the same one as long as the dataset has not changed.
            const row = back.row !== null && back.row !== undefined && back.updatedAt === ds.updatedAt ? s.rows.find((r) => r._rowid === back.row) : null;
            const at = row ? groups.map((g) => ({ g, f: g.source.getFeatures().find((x) => x.get('row') === row) })).find((x) => x.f) : null;
            if (row && at) select(row, at.f, at.g.group);
          }
          back = null;
          showPending();
          editor.mapDrawn(hd);
          ai.mapDrawn(); aiMarks.mapDrawn();
          syncTools();
          renderInspector();
          if (hd.info.basemapView) { const load = orthoLoad; orthoLoad = false; await basemapChoice.drawView(hd, { load, redraw: () => { orthoLoad = true; draw(); } }); }
        } catch (err) {
          if (my !== seq) return;
          replace(mapEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
          shell.log(String((err && err.message) || err), 'error');
        }
      }
      /** The layers that show and the datasets over them, in view. */
      function fit() {
        if (!handle) return;
        const ext = handle.ol.extent;
        let box = ext.createEmpty();
        for (const g of groups) if (g.group.getVisible()) ext.extend(box, g.source.getExtent());
        box = ext.isEmpty(box) ? null : box;
        if (options.overlays) box = options.overlays.extend(box);
        if (box) handle.fitExtent(box, { maxZoom: 18 });
      }
      /**
       * A feature chosen: marked in the accent colour, its attributes in the inspector; none lets go of it (`quiet`: another dataset's
       * feature was chosen, and the inspector follows from there).
       */
      function select(row, feature, layer, quiet) {
        if (picked) picked();
        picked = null;
        s.selected = row;
        if (row && options.overlays) options.overlays.clear();
        if (feature && handle) picked = olMod.emphasize(feature, layer, handle.map.getView().getResolution());
        if (barEl) barEl.sync();
        if (!quiet) renderInspector();
      }
      /** A search hit (`openLayerObject`): its feature chosen and in view. */
      function showPending() {
        const pending = store.get().openLayerObject;
        if (!pending || !ds || pending.datasetId !== ds.id) return;
        store.set({ openLayerObject: null });
        const row = s.rows.find((r) => String(r.objektid) === String(pending.objektid) && (!pending.lager || String(r.lager) === String(pending.lager)));
        if (!row) return;
        for (const g of groups) {
          const f = g.source.getFeatures().find((x) => x.get('row') === row);
          if (!f) continue;
          select(row, f, g.group);
          if (handle) handle.fitExtent(f.getGeometry().getExtent(), { maxZoom: 16 });
        }
      }

      /** The layer drawn in, to choose among the dataset's; none outside drawing. */
      function drawSection() {
        const into = editor.editing ? intoLayer() : null;
        if (!into) return null;
        const el = /** @type {any} */ (h('dm-select', { label: t('layers.field.layer'), 'data-layers-into': '' }));
        const several = new Set(s.layers.map((l) => l.group)).size > 1;
        el.options = s.layers.map((l) => { const k = kindOf(l); return { value: l.key, label: `${several ? l.groupLabel + ': ' : ''}${l.label}${k ? ` (${t('layers.mark.' + k)})` : ''}` }; });
        el.value = into.key;
        el.addEventListener('change', () => drawInto(String(el.value)));
        return { id: 'layers-into', title: t('layers.draw.layer'), tip: t('layers.draw.layer.help'), content: [el] };
      }

      const sight = inspector.sight();
      /**
       * The inspector as sections (ui/pane-sections, B-154): what is drawn and an edit followed in another program, the feature chosen,
       * of these layers or of another dataset, then what the layers have (P-3194): their facts (how the map is used in its tip), the
       * layer list, what is measured, the legend while nothing is chosen, the other datasets on the map and last Fråga AI.
       */
      function renderInspector() {
        if (!slots || !ds) return;
        const files = Array.from(new Set(s.layers.map((l) => fileName(l.group)).filter(Boolean)));
        const crs = Array.from(new Set(s.layers.map((l) => l.crs).filter(Boolean).map((c) => geo.crsText(c))));
        const facts = /** @type {any} */ (h('dm-kv', { 'data-layers-facts': '' }));
        facts.items = [
          { label: t('layers.field.layers'), value: i18n.formatNumber(s.layers.length) },
          { label: t('layers.field.objects'), value: i18n.formatNumber(Number(ds.rowCount) || s.rows.length) },
          files.length ? { label: t('layers.field.files'), value: files.join(', ') } : null,
          crs.length ? { label: t('layers.field.crs'), value: crs.join(', ') } : null,
        ].filter(Boolean);
        const edit = editApps.session(ctx, ds, { heading: false });
        const work = [drawSection(), editor.exactSection(), edit ? { id: 'edit-app', title: editApps.title(ds), content: edit } : null];
        const ofFeature = /** @type {any[]} */ ([]);
        const items = [
          { id: 'layers-facts', title: t('datasets.kind.layers'), tip: t('layers.help'), content: [facts,
            s.truncated ? h('p', { class: 'dm-help dm-small', 'data-layers-truncated': '', text: t('layers.truncated', { n: i18n.formatNumber(s.rows.length) }) }) : null] },
          ctl ? { id: 'layers-list', title: t('map.layers'), content: ctl.list() } : null,
          ...(handle ? measurer.sections() : []),
        ];
        if (s.selected) {
          const row = s.selected;
          // Drawn in, its attributes, shape and place can be changed.
          const own = editor.inspector(asFeature(row));
          const kv = /** @type {any} */ (h('dm-kv', { 'data-layers-selected': '' }));
          kv.items = [
            { label: t('layers.field.layer'), value: row.lager }, row.fil ? { label: t('layers.field.file'), value: fileName(row.fil) } : null,
            row.geometrityp ? { label: t('viz.channel.geometry'), value: row.geometrityp } : null, row.objektid ? { label: t('layers.field.id'), value: row.objektid } : null,
            ...(own ? [] : attributesOf(row)),
          ].filter(Boolean);
          ofFeature.push({ id: 'selected', title: t('map.selected'), content: [kv, own,
            own ? null : h('div', { class: 'dm-row-wrap' },
              ui.button({ label: t('map.edit.table'), icon: 'table', size: 'sm', title: t('map.edit.table.hint'), onClick: options.onTable }),
              ui.button({ title: t('tip.deselect'), label: t('common.close'), icon: 'x', size: 'sm', variant: 'ghost', onClick: () => select(null, null) }))] });
        } else if (ctl) {
          items.push({ id: 'legend', title: t('map.legend'), content: ctl.legend() });
        }
        const other = options.overlays && options.overlays.selected;
        for (const x of options.overlays ? options.overlays.sections() : []) (x.id === 'overlay-selected' ? ofFeature : items).push(x);
        sight(slots.right, s.selected ? [ds.id, s.selected._rowid] : other && other.row ? [ds.id, other.entry.id, other.row._rowid] : [],
          () => D.require('ui/pane-sections').render(slots.right, 'pane.right.bearbeta', [...work, ...ofFeature, ...items, ai.section()]));
      }

      function destroy() { seq++; if (unDrawn) { unDrawn(); unDrawn = null; } ai.destroy(); aiMarks.destroy(); measurer.destroy(); editor.destroy(); if (unEdit) { unEdit(); unEdit = null; } if (options.overlays) options.overlays.detach(); if (handle) { handle.finalize(); handle = null; } groups = []; ctl = null; mapEl = null; slots = null; barEl = null; basemapEl = null; dataMenu = null; }
      return { render, destroy, keep, begun, leftPanel, state: s, editor, drawInto, ai, measurer, get handle() { return handle; }, get layers() { return ctl; }, get groups() { return groups; }, get viewBar() { return barEl; } };
    }
    return { create, layersOf, attributesOf };
  });
})();
