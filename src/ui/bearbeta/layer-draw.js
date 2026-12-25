// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Drawing in a map layer made in Inhämta or read from a map file (data/layer-new, P-1506) on the map in Bearbeta and Rita (ui/bearbeta/map-view, OpenLayers through
 * viz/ol-map; in Rita the layer is open for drawing at once, P-1066): *Rita i lagret* and *Klar* in the view's head, and in drawing mode *Rita punkt*, *Rita linje* or *Rita område* (the
 * layer's kind of geometry) and *Ångra* in the view bar, with what to do next on the line over it (F586 a). A shape is drawn with OpenLayers' Draw, with Snap to the layer's vertices and edges:
 * click the points and finish with a double click, on the first point (an area) or with *Avsluta formen*. A feature clicked shows
 * its values to change, *Ändra formen* (vertices to drag with Modify; Alt and a click removes one) or *Flytta* (the whole feature,
 * a point too, with Translate) and *Ta bort* in the inspector. Every change is a recipe step through data/layer-new, undone with
 * the app's undo; the map is drawn again afterwards. Values reach the page only as text.
 *
 * The view hands over what it knows (`api`): the dataset, the map drawn again, the inspector drawn again, a feature chosen. Where the
 * features are kept is `api.store`: a layer of one's own unless the view gives another (ui/bearbeta/layers-view, whose layers come
 * from a GeoPackage, P-1278); a layer whose kind of geometry is not one has no tool to draw with, only shapes to change.
 *
 * A layer whose numbers are metres in a system nobody has named waits with everything until the person says which it is, in the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/layer-draw', ['ui/base', 'ui/basic', 'data/layer-new', 'data/recipes', 'data/datasets', 'viz/theme', 'viz/ol', 'ui/view-bar', 'ui/bearbeta/unsaved'], (base, basic, layerNew, recipes, datasets, theme, olMod, viewBar, unsaved) => {
    const { h, t, replace } = base;
    /** OpenLayers' types of the shapes drawn, by the kind of geometry. */
    const TYPES = { polygon: 'Polygon', line: 'LineString', point: 'Point' };
    /** The view bar's tool (ui/view-bar) for the kind of geometry. */
    const TOOL = { polygon: 'drawArea', line: 'drawLine', point: 'drawPoint' };

    /** The metres to a unit of the map's plane at a shape, and the shape's box with what may lie beside it. @param {any} ol @param {any} map @param {any} geometry */
    function nearPlane(ol, map, geometry) {
      const box = geometry.getExtent(); const unit = ol.proj.getPointResolution(map.getView().getProjection(), 1, ol.extent.getCenter(box), 'm');
      return { unit, reach: ol.extent.buffer(box, 5 / unit) };
    }

    /**
     * The map view's drawing tools.
     * @param {any} ctx shell context
     * @param {{dataset: () => any, changed: () => void, inspector: () => void, select: (sel: any) => void, sync: () => void, snapSources?: () => any[], store?: any}} api
     */
    function create(ctx, api) {
      const { ui, shell } = ctx;
      const st = { editing: false, drawing: false, shape: /** @type {any} */ (null), pending: 0, for: '', /** The corners to go on drawing from when the map is drawn. */ again: /** @type {number[][]|null} */ (null) };
      /** The map's handle (viz/ol-map), the shape being drawn and the copy being edited. */
      let handle = null; let drawing = null; let copy = null;
      const ds = () => api.dataset();
      /**
       * Where the features are: whether the dataset can be drawn in, the kind of geometry drawn (null: none given, `why` says so), what
       * a feature of the map holds ({layer, properties, geometry}), the features to snap to, the fields of the one chosen, and the steps.
       */
      /** What the layer holds (data/layer-new's read), with the dataset and the version of it that was read. @type {any} */ let held = null;
      const read = async () => { const d = ds(); if (api.store || !d || (held && held.id === d.id && held.at === d.updatedAt)) return; const got = await layerNew.read(d.id); held = { id: d.id, at: d.updatedAt, layer: got }; };
      const layer = () => (held && ds() && held.id === ds().id ? held.layer : null);
      const store = Object.assign({
        available: () => layerNew.isLayer(ds()) && !!layer() && !!layer().column, kind: () => (layer() && layer().crs ? layer().kind : null), title: () => t('layer.draw.start'), empty: () => !!ds() && ds().rowCount === 0,
        why: () => (layer() ? t(layer().crs ? 'layers.draw.mixed' : 'layer.draw.crs.hint') : ''), asks: () => !!layer() && !!layer().column && !layer().crs,
        data: (/** @type {any} */ f) => f.get('dm'), rowid: (/** @type {any} */ f) => Number(f.get('dm').properties._rowid), groups: () => (handle && handle.groups) || [],
        add: (/** @type {any} */ g) => layerNew.addFeature(ds().id, g), set: (/** @type {number} */ rowid, /** @type {any} */ g) => layerNew.setGeometry(ds().id, rowid, g),
        remove: (/** @type {number} */ rowid) => layerNew.deleteFeature(ds().id, rowid),
        fields: async (/** @type {any} */ _sel) => (await datasets.columns(ds().id)).filter((c) => !layer() || (c.name !== layer().column && c.name !== layer().type)).map((c) => ({ name: c.name, label: D.require('data/column-names').labelOf(c, ds()) })),
        save: async (/** @type {number} */ rowid, /** @type {Record<string, any>} */ values) => { for (const [column, value] of Object.entries(values)) await recipes.apply(ds().id, 'edit_cell', { rowid, column, value }); await datasets.flushSaves(); },
      }, api.store || {});
      const available = () => !!ds() && store.available();
      const kind = () => store.kind();
      const isPoint = (/** @type {any} */ sel) => !!sel.geometry && /Point$/.test(sel.geometry.type);
      /** An action from a button: its error as a toast, the details in the log. */
      const guard = (fn) => async (...args) => {
        try { await fn(...args); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); shell.log(String((err && err.message) || err), 'error'); }
      };

      /** *Rita i lagret* or *Klar*, the main action in the map view's head. */
      function buttons() {
        if (!available()) return [];
        const toggle = basic.button({ label: t(st.editing ? 'layer.draw.done' : 'layer.draw.start'), icon: st.editing ? 'check' : 'pencil', size: 'sm', title: t(st.editing ? 'layer.draw.done.hint' : 'layer.draw.start.hint'), 'data-layer-edit': st.editing ? 'done' : 'start',
          onClick: guard(async () => { toggle.setAttribute('loading', ''); try { await (st.editing ? stop() : start()); } finally { toggle.removeAttribute('loading'); } }) });
        return [toggle];
      }
      /** Drawing mode on, without drawing the map again (the view draws it next). */
      async function begin() { await olMod.ensure(); st.editing = true; }
      async function start() { await begin(); api.changed(); }
      async function stop() { stopDrawing(); dropShape(); st.editing = false; api.changed(); }
      async function undo() {
        stopDrawing(); dropShape();
        const label = await layerNew.undo(ds().id);
        shell.log(t('bearbeta.undone', { label }), 'ok');
        api.select(null);
        api.changed();
      }

      /** *Gör om*: the last change undone done again, as in a plan. */
      async function redo() {
        stopDrawing(); dropShape();
        const label = await layerNew.redo(ds().id);
        shell.log(t('plan.edit.redone', { label }), 'ok');
        api.select(null);
        api.changed();
      }

      const active = () => st.editing && available();
      /** The corners given by their numbers while a shape is drawn, as in a plan and in Mät (G469). */
      const exact = D.require('ui/bearbeta/measure-exact').create(ctx, { grid: gridOf, mode: () => (st.drawing && kind() ? { polygon: 'area', line: 'line', point: 'point' }[kind()] : ''), add: addExact, finish: () => finishDraw(),
        last: () => { const c = D.require('ui/bearbeta/draw-lock').fixed(drawing && drawing.sketch); return c.length ? handle.ol.proj.transform(c[c.length - 1], handle.proj, 'EPSG:4326') : null; } });
      /** The system the corners are written in: the layer's own, SWEREF 99 TM for one in degrees or without a system. @returns {number} */
      function gridOf() { const geo = D.require('data/geo'); const code = geo.crsCode((layer() && layer().crs) || geo.crsOfMeta(ds())); return code && ![4326, 4258, 3857].includes(code) ? code : 3006; }
      /** A corner written: the shape's next, or the point itself. @param {number[]} ll */
      function addExact(ll) {
        if (!drawing) return;
        if (kind() === 'point') { stopDrawing(); guard(onCreate)({ type: 'Point', coordinates: ll.slice(0, 2) }); return; }
        const lock = D.require('ui/bearbeta/draw-lock'); const c = handle.ol.proj.transform(ll.slice(0, 2), 'EPSG:4326', handle.proj);
        lock.show(handle, lock.fixed(drawing.sketch).concat([c])); lock.append(handle.map, drawing.draw, c);
      }
      /** The inspector's section with them, while a shape is drawn. */
      const exactSection = () => (active() && st.drawing && kind() ? { id: 'layer-exact', title: t('viewbar.' + TOOL[kind()]), content: [exact.el] } : null);
      /** The drawing tools of the view bar (ui/view-bar): the layer's kind of shape, which pressed again stops, Ångra and Gör om; none else. */
      function barActions() {
        if (!active()) return {};
        return Object.assign(kind() ? { [TOOL[kind()]]: guard(() => (st.drawing ? stopDrawing() : startDraw())) } : {}, { undo: guard(undo), redo: guard(redo) });
      }
      function barAttrs() {
        if (!active()) return {};
        const k = kind(); const id = ds().id;
        return Object.assign(k ? { [TOOL[k]]: { 'data-layer-draw': k, title: t('layer.draw.' + k + '.hint') } } : {}, {
          undo: { 'data-layer-edit-undo': '', title: recipes.canUndo(id) ? t('bearbeta.undo.title', { label: recipes.undoLabel(id) }) : t('bearbeta.undo.none') },
          redo: { 'data-layer-edit-redo': '', title: recipes.canRedo(id) ? t('plan.edit.redo.title', { label: recipes.redoLabel(id) }) : t('plan.edit.redo.none') } });
      }
      /** The tools pressed and those off just now, for the bar's state. @returns {{pressed: string[], off: string[]}} */
      function barState() {
        if (!active()) return { pressed: [], off: [] };
        const tool = kind() ? TOOL[kind()] : '';
        return { pressed: st.drawing ? [tool] : [], off: [st.shape ? tool : '', st.drawing || st.shape || !recipes.canUndo(ds().id) ? 'undo' : '', st.drawing || st.shape || !recipes.canRedo(ds().id) ? 'redo' : ''].filter(Boolean) };
      }
      /** *Avsluta formen* and *Avbryt* beside the tools while a shape is drawn. @returns {any[]} */
      function drawTools() {
        if (!active() || !st.drawing) return [];
        return [
          kind() !== 'point' ? viewBar.tool({ label: t('plan.edit.draw.finish'), icon: 'check', title: t('plan.edit.draw.finish.hint'), 'data-layer-draw-finish': '', onClick: () => finishDraw() }) : null,
          viewBar.tool({ label: t('common.cancel'), icon: 'x', title: t('plan.edit.draw.cancel.hint'), 'data-layer-draw-cancel': '', onClick: () => stopDrawing() }),
        ].filter(Boolean);
      }
      /** The tool at work and what to do next, for the line over the bar; null outside drawing mode. @returns {{tool: string, step: string}|null} */
      function hint() {
        if (!active()) return null;
        const k = kind(); const tool = k ? t('viewbar.' + TOOL[k]) : '';
        if (st.drawing) return { tool, step: t('layer.draw.drawing.hint.' + k) };
        if (st.shape) return { tool: store.title(), step: t('plan.edit.shape.hint') };
        // A layer without features has none to click on: what to press first is said instead (P-1328).
        return { tool: store.title(), step: store.asks && store.asks() ? store.why() : store.empty() ? t(k ? 'layer.draw.empty' : 'layer.draw.empty.none', { tool }) : (!k && store.why()) || t('layer.draw.hint') };
      }
      /** Lets go of what works (Esc): the shape being drawn, or the one being changed. @returns {boolean} whether something did */
      function escape() {
        if (st.drawing) { stopDrawing(); return true; }
        if (st.shape) { dropShape(); api.sync(); api.inspector(); return true; }
        return false;
      }

      /** Whether the pointer is held down on the map, and the redraws that wait for it or for the shape being drawn. */
      let dragging = false; let waiting = /** @type {(() => void)[]} */ ([]);
      const wake = () => { const list = waiting; waiting = []; for (const go of list) go(); };
      /** The map is not taken away from under a pointer held down on it: a change is drawn twice, and the second time may come as the next drag goes on. */
      function hold() {
        if (dragging) return;
        dragging = true;
        const ENDS = ['pointerup', 'pointercancel', 'blur', 'pointermove'];
        const end = (/** @type {any} */ e) => {
          // A move with no button down: the release was outside the window and never came.
          if (e.type === 'pointermove' && e.buttons) return;
          for (const x of ENDS) window.removeEventListener(x, end, true);
          // After OpenLayers' own handling of the release, which keeps what was dragged.
          setTimeout(() => { dragging = false; wake(); }, 0);
        };
        for (const x of ENDS) window.addEventListener(x, end, true);
      }
      /** Waited for before a change is drawn: until the drag ends, and the shape being drawn is finished or given up. Another dataset does not wait. */
      async function settled() { while ((dragging || drawing) && ds() && st.for === ds().id) await new Promise((resolve) => { waiting.push(() => resolve(undefined)); }); }
      /** The map drawn (again): in drawing mode a new feature is chosen, and a shape being edited stays so. @param {any} hd viz/ol-map's handle */
      function mapDrawn(hd) {
        hd.el.addEventListener('pointerdown', hold);
        // A shape dragged before the map was drawn again stands where it was dragged to.
        if (copy && copy.changed && st.shape && handle) st.shape = Object.assign({}, st.shape, { geometry: geometryOut(copy.feature.getGeometry()), changed: true });
        // Drawn anew by the person's own choice (a background map): the corners given so far come along.
        const corners = drawing && handle && !st.again ? half() : null;
        handle = hd; drawing = null; copy = null;
        // A shape or a feature waiting to be chosen belongs to the layer it was made in.
        const id = ds() ? ds().id : '';
        if (st.for !== id) { st.for = id; st.shape = null; st.pending = 0; st.drawing = false; } else if (corners) st.again = corners.corners;
        wake();
        if (!st.editing || !available() || !handle) return;
        if (st.pending) { const sel = featureOf(st.pending); st.pending = 0; if (sel) api.select(sel); }
        if (st.shape) setupShape();
        const a = st.again; st.again = null;
        if (a && kind()) { startDraw(); for (const c of a) D.require('ui/bearbeta/draw-lock').append(handle.map, drawing.draw, handle.ol.proj.transform(c, 'EPSG:4326', handle.proj)); }
      }
      /**
       * What is half drawn as the layer is left for another mode (P-1062): the corners given so far (WGS 84), and in `lost` the name of
       * what cannot come along, a shape dragged and not kept.
       */
      function half() {
        if (!active()) return null;
        const corners = drawing && handle ? D.require('ui/bearbeta/draw-lock').fixed(drawing.sketch).map((c) => handle.ol.proj.transform(c, handle.proj, 'EPSG:4326')) : null;
        return { corners: corners || st.again, lost: copy && copy.changed && st.shape ? t(st.shape.mode === 'move' ? 'viewbar.moveShape' : 'viewbar.editVertices') : '' };
      }
      /** The name of what is half drawn: a shape with corners given, or one changed and not kept; '' for nothing. */
      const begun = () => { const h = half(); return h ? h.lost || (h.corners && h.corners.length && kind() ? t('viewbar.' + TOOL[kind()]) : '') : ''; };
      /** The corners `half` gave, drawn on when the map is drawn. @param {any} h */
      function resume(h) { st.again = h.corners; }
      /** A feature drawn on the map by its rowid, as the map view's choice gives it ({layer, properties, geometry}), or null. */
      function featureOf(rowid) {
        for (const g of handle ? store.groups() : []) {
          const f = g.source.getFeatures().find((x) => store.rowid(x) === Number(rowid));
          if (f) { const d = store.data(f); return { layer: d.layer, properties: d.properties, geometry: d.geometry }; }
        }
        return null;
      }
      /** The layer's features answer clicks, or not while a shape is drawn or edited (a click must reach the drawing then). */
      const setInteractive = (on) => { if (handle) handle.setInteractive(on); };
      /** A geometry of the map as GeoJSON in WGS 84, as data/layer-new takes it. */
      const geometryOut = (g) => new handle.ol.format.GeoJSON().writeGeometryObject(g, { featureProjection: handle.proj, dataProjection: 'EPSG:4326', decimals: 9 });
      /** The style of a shape being drawn or edited: the accent colour. */
      function accent(ol, fill = 0.2) {
        const color = theme.tokens().accent;
        return new ol.style.Style({ stroke: new ol.style.Stroke({ color, width: 3 }), fill: new ol.style.Fill({ color: olMod.rgba(color, fill) }), image: new ol.style.Circle({ radius: 7, fill: new ol.style.Fill({ color: olMod.rgba(color, 0.4) }), stroke: new ol.style.Stroke({ color, width: 2 }) }) });
      }
      /** Snap to every vertex and edge of the layer and of the datasets shown over it (P-1331), added last so that it sees the pointer first. */
      const snaps = () => store.groups().map((g) => g.source).concat(api.snapSources ? api.snapSources() : []).map((source) => new handle.ol.interaction.Snap({ source }));
      /** What is shown over the layer has changed: the drawing or the corners at work snap to what is there now, and go on. */
      function resnap() {
        if (!handle) return;
        const again = (old) => { for (const x of old) handle.map.removeInteraction(x); const fresh = snaps(); for (const x of fresh) handle.map.addInteraction(x); return fresh; };
        if (drawing) drawing.snap = again(drawing.snap);
        else if (copy && st.shape && st.shape.mode !== 'move') copy.interactions = copy.interactions.slice(0, 1).concat(again(copy.interactions.slice(1)));
      }
      function startDraw() {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing();
        if (!kind()) return;
        const ol = handle.ol;
        const source = new ol.source.Vector();
        const layer = new ol.layer.Vector({ source, style: accent(ol), zIndex: handle.nextZ() });
        const draw = new ol.interaction.Draw({ source, type: TYPES[kind()], style: accent(ol) });
        draw.on('drawstart', (e) => { if (drawing) drawing.sketch = e.feature.getGeometry(); });
        draw.on('drawabort', () => { if (drawing) drawing.sketch = null; });
        draw.on('drawend', (e) => {
          const g = geometryOut(e.feature.getGeometry());
          // After Draw's own handling of the event, so that the source can be left behind.
          setTimeout(() => {
            // The shape stays on the map until the map is drawn with it, which waits while the next one is drawn.
            const on = handle && handle.map; stopDrawing(); if (on) on.addLayer(layer);
            onCreate(g).catch((err) => { if (on) on.removeLayer(layer); ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); });
          }, 0);
        });
        const snap = snaps().concat([D.require('ui/bearbeta/draw-lock').enter(ol, { sketch: () => (drawing ? drawing.sketch : null), finish: finishDraw })]);
        handle.map.addLayer(layer);
        handle.map.addInteraction(draw);
        for (const x of snap) handle.map.addInteraction(x);
        drawing = { draw, snap, layer, sketch: null };
        st.drawing = true;
        setInteractive(false);
        handle.el.setAttribute('data-layer-drawing', kind());
        api.sync(); exact.render(); api.inspector();
      }
      function finishDraw() {
        if (!drawing) return;
        if (kind() !== 'point' && !D.require('ui/bearbeta/draw-lock').enough(drawing.sketch)) { ui.toast.show(t('measure.exact.err.few'), { kind: 'warn' }); return; }
        drawing.draw.finishDrawing();
      }
      function stopDrawing(gone = false) {
        const was = st.drawing;
        if (drawing && handle) { handle.map.removeInteraction(drawing.draw); for (const x of drawing.snap) handle.map.removeInteraction(x); handle.map.removeLayer(drawing.layer); }
        drawing = null; wake();
        if (handle) handle.el.removeAttribute('data-layer-drawing');
        st.drawing = false;
        if (!st.shape) setInteractive(true);
        api.sync();
        if (was && !gone) { exact.render(); api.inspector(); }
      }
      /** A shape drawn: a new feature of the layer, in its own system, chosen when the map is drawn again. @param {any} g GeoJSON */
      async function onCreate(g) {
        if (!g) return;
        st.pending = await store.add(g);
        shell.log(t('layer.draw.added'), 'ok');
        api.changed();
      }

      // ---- a feature's shape and place ----------------------------------------------------------------------
      function editShape(sel, mode) {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing();
        st.shape = { rowid: Number(sel.properties._rowid), geometry: sel.geometry, mode };
        setupShape();
        api.sync();
        api.inspector();
      }
      /** The feature being edited drawn above the layer as a copy: its vertices to drag (Modify, Snap), or the whole to move (Translate). */
      function setupShape() {
        removeCopy();
        const g = handle && st.shape ? handle.readGeometry(st.shape.geometry) : null;
        if (!g) { st.shape = null; return; }
        const ol = handle.ol;
        const feature = new ol.Feature({ geometry: g });
        const source = new ol.source.Vector({ features: [feature] });
        const layer = new ol.layer.Vector({ source, style: accent(ol, 0.15), zIndex: handle.nextZ() });
        const interactions = st.shape.mode === 'move'
          ? [new ol.interaction.Translate({ features: new ol.Collection([feature]) })]
          : [new ol.interaction.Modify({ source, deleteCondition: olMod.dropsCorner(ol) })].concat(snaps());
        for (const type of ['modifyend', 'translateend']) interactions[0].on(type, () => { if (copy) copy.changed = true; });
        handle.map.addLayer(layer);
        const corners = st.shape.mode === 'move' ? null : olMod.cornerMarks(ol, [feature], accent(ol));
        if (corners) { corners.setZIndex(handle.nextZ()); handle.map.addLayer(corners); }
        for (const x of interactions) handle.map.addInteraction(x);
        copy = { source, layer, corners, interactions, feature, changed: !!st.shape.changed };
        setInteractive(false);
        handle.el.setAttribute('data-layer-edit-shape', st.shape.mode);
      }
      function removeCopy() {
        if (copy && handle) { for (const x of copy.interactions) handle.map.removeInteraction(x); handle.map.removeLayer(copy.layer); if (copy.corners) handle.map.removeLayer(copy.corners); }
        copy = null;
        if (handle) handle.el.removeAttribute('data-layer-edit-shape');
      }
      function dropShape() { removeCopy(); st.shape = null; setInteractive(true); }
      async function saveShape() {
        if (!copy || !st.shape) return;
        const geometry = geometryOut(copy.feature.getGeometry());
        const rowid = st.shape.rowid;
        dropShape();
        await store.set(rowid, geometry);
        st.pending = rowid;
        ui.toast.show(t('plan.edit.shape.saved'), { kind: 'ok' });
        api.changed();
      }

      /** What the feature chosen leaves almost done against the layer's others (P-998), with the button that puts it right. @param {any} sel */
      function nearNotes(sel) {
        const rowid = Number(sel.properties._rowid); if (!handle || isPoint(sel)) return null;
        const json = new handle.ol.format.GeoJSON(); const isOwn = (/** @type {any} */ f) => store.rowid(f) === rowid;
        const group = store.groups().find((g) => g.source.getFeatures().some(isOwn)); const own = group && group.source.getFeatures().find(isOwn);
        if (!own || !own.getGeometry()) return null;
        const { unit, reach } = nearPlane(handle.ol, handle.map, own.getGeometry()); const list = [];
        for (const f of group.source.getFeatures()) {
          if (f === own || !f.getGeometry() || !f.getGeometry().intersectsExtent(reach)) continue;
          const p = store.data(f).properties; if (Number(p._rowid) === 0 || Number(p._rowid) === rowid) continue;
          list.push({ key: String(p._rowid), name: Object.keys(p).filter((k) => k !== '_rowid').map((k) => p[k]).find((v) => typeof v === 'string' && v.trim()) || '', geometry: json.writeGeometryObject(f.getGeometry()) });
        }
        return D.require('ui/bearbeta/near-notes').shapes(D.require('data/near-shapes').find(json.writeGeometryObject(own.getGeometry()), list, { unit }), { scope: ds().id + '|' + rowid + '|', again: () => api.inspector(),
          save: guard(async (/** @type {any} */ g) => { await store.set(rowid, geometryOut(json.readGeometry(g))); st.pending = rowid; api.changed(); }) });
      }

      /**
       * The chosen feature in drawing mode: its values to change, its shape and place, and *Ta bort*; null outside drawing mode
       * (the view then shows its values as before). @param {any} sel the map view's choice
       */
      function inspector(sel) {
        if (!st.editing || !available() || !sel || !sel.properties || sel.properties._rowid === undefined) return null;
        const rowid = Number(sel.properties._rowid);
        if (store.asks && store.asks()) return null;
        const props = sel.properties;
        const box = h('div', { class: 'dm-stack-sm', 'data-layer-feature': String(rowid) });
        store.fields(sel).then((/** @type {Array<{name: string, label: string}>} */ own) => {
          const inputs = own.map((c) => { const el = /** @type {any} */ (h('dm-input', { label: c.label, 'data-layer-value': c.name })); el.value = props[c.name] === null || props[c.name] === undefined ? '' : String(props[c.name]); return { c, el }; });
          const save = own.length ? basic.button({ label: t('common.save'), icon: 'save', variant: 'primary', size: 'sm', title: t('layer.draw.values.save.hint'), 'data-layer-values-save': '', onClick: guard(async () => {
            const values = /** @type {Record<string, any>} */ ({});
            for (const { c, el } of inputs) {
              const was = props[c.name] === null || props[c.name] === undefined ? '' : String(props[c.name]);
              if (String(el.value) !== was) values[c.name] = el.value;
            }
            if (Object.keys(values).length) await store.save(rowid, values, sel);
            st.pending = rowid;
            ui.toast.show(t('layer.draw.values.saved'), { kind: 'ok' });
            api.changed();
          }) }) : null;
          const mine = st.shape && st.shape.rowid === rowid;
          const shapeButtons = mine
            ? [basic.button({ title: t('tip.shape.save'), label: t('plan.edit.shape.save'), icon: 'check', size: 'sm', 'data-layer-shape-save': '', onClick: guard(saveShape) }),
              basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', 'data-layer-shape-cancel': '', onClick: () => { dropShape(); api.sync(); api.inspector(); } })]
            : [!isPoint(sel) ? basic.button({ label: t('plan.edit.shape.edit'), icon: 'pencil', size: 'sm', title: t('plan.edit.shape.edit.hint'), disabled: st.drawing ? true : null, 'data-layer-shape-edit': 'vertices', onClick: guard(() => editShape(sel, 'vertices')) }) : null,
              basic.button({ label: t('plan.edit.shape.move'), icon: 'arrow-right-left', size: 'sm', title: t('plan.edit.shape.move.hint'), disabled: st.drawing ? true : null, 'data-layer-shape-edit': 'move', onClick: guard(() => editShape(sel, 'move')) })];
          const remove = basic.button({ label: t('layer.draw.delete'), icon: 'trash-2', size: 'sm', variant: 'danger', title: t('layer.draw.delete.hint'), 'data-layer-delete': '', onClick: guard(async () => {
            if (!(await ui.dialog.confirm(t('layer.draw.delete.confirm'), { okLabel: t('common.delete'), danger: true }))) return;
            if (st.shape && st.shape.rowid === rowid) dropShape();
            await store.remove(rowid);
            api.select(null);
            ui.toast.show(t('layer.draw.deleted'), { kind: 'ok' });
            api.changed();
          }) });
          replace(box, mine ? null : nearNotes(sel), ...inputs.map((x) => x.el), save ? h('div', { class: 'dm-row-wrap' }, save) : null, h('div', { class: 'dm-row-wrap' }, ...shapeButtons, remove));
          if (own.length) unsaved.form({ datasetId: ds().id, key: 'values:' + rowid, name: t('map.selected'), el: box, fields: inputs.map((x) => x.el) });
        }).catch((/** @type {any} */ err) => replace(box, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })));
        return box;
      }

      /** The question of the layer's system, while it is drawn in and has none that is known, or one the person has said and may put right; null otherwise. @returns {HTMLElement|null} */
      function system() {
        if (!active() || !layer() || !layer().column || (layer().crs && !layer().said)) return null;
        const { named, said } = layer();
        const sel = /** @type {any} */ (h('dm-select', { label: t('import.q.crs'), 'data-layer-crs': '' }));
        sel.options = [{ value: '', label: t('dxf.geo.crs.pick') }].concat(layerNew.systems()); sel.value = said;
        sel.addEventListener('change', guard(async () => { if (!sel.value) return; await layerNew.setCrs(ds().id, sel.value); shell.log(t('layer.draw.crs.set', { crs: D.require('data/geo').crsText('EPSG:' + sel.value) }), 'ok'); api.select(null); api.changed(); }));
        return h('div', { class: 'dm-stack-sm', 'data-layer-crs-ask': '' }, h('p', { class: 'dm-small', text: said ? t('layer.draw.crs.said') : named ? t('layer.draw.crs.unread', { crs: named }) : t('layer.draw.crs.ask') }), sel);
      }

      /** Lets go of what is being drawn or changed, for another layer. */
      function release() { stopDrawing(true); dropShape(); }
      function destroy() { stopDrawing(true); removeCopy(); handle = null; dragging = false; wake(); }
      return { get can() { return available(); }, settled, buttons, barActions, barAttrs, barState, drawTools, hint, escape, release, exactSection, mapDrawn, resnap, inspector, system, read, destroy, begin, start, stop, half, begun, resume, state: st, get editing() { return active(); }, get busy() { return st.drawing || !!st.shape; }, get copy() { return copy; }, get drawing() { return drawing; } };
    }
    return { create, nearPlane };
  });
})();
