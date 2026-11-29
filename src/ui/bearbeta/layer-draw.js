// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Drawing in a map layer made in Inhämta (data/layer-new) on the map in Bearbeta (ui/bearbeta/map-view, OpenLayers through
 * viz/ol-map): *Rita i lagret* and *Klar* in the toolbar, and in drawing mode a bar with *Rita punkt*, *Rita linje* or *Rita yta*
 * (the layer's kind of geometry) and *Ångra*. A shape is drawn with OpenLayers' Draw, with Snap to the layer's vertices and edges:
 * click the points and finish with a double click, on the first point (an area) or with *Avsluta formen*. A feature clicked shows
 * its values to change, *Ändra formen* (vertices to drag with Modify; Alt and a click removes one) or *Flytta* (the whole feature,
 * a point too, with Translate) and *Ta bort* in the inspector. Every change is a recipe step through data/layer-new, undone with
 * the app's undo; the map is drawn again afterwards. Values reach the page only as text.
 *
 * The map view hands over what it knows (`api`): the dataset, the map drawn again, the inspector drawn again, a feature chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/layer-draw', ['ui/base', 'ui/basic', 'data/layer-new', 'data/recipes', 'data/datasets', 'viz/theme', 'viz/ol'], (base, basic, layerNew, recipes, datasets, theme, olMod) => {
    const { h, t, replace } = base;
    /** OpenLayers' types of the shapes drawn, and the buttons' icons, by the kind of geometry. */
    const TYPES = { polygon: 'Polygon', line: 'LineString', point: 'Point' };
    const ICONS = { polygon: 'square', line: 'trending-up', point: 'map-pin' };

    /**
     * The map view's drawing tools.
     * @param {any} ctx shell context
     * @param {{dataset: () => any, changed: () => void, inspector: () => void, select: (sel: any) => void}} api
     */
    function create(ctx, api) {
      const { ui, shell } = ctx;
      const st = { editing: false, drawing: false, shape: /** @type {any} */ (null), pending: 0, for: '' };
      /** The map's handle (viz/ol-map), the shape being drawn and the copy being edited. */
      let handle = null; let drawing = null; let copy = null; let barEl = null;
      const ds = () => api.dataset();
      const available = () => layerNew.isLayer(ds());
      const kind = () => layerNew.kindOf(ds());
      /** An action from a button: its error as a toast, the details in the log. */
      const guard = (fn) => async (...args) => {
        try { await fn(...args); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); shell.log(String((err && err.message) || err), 'error'); }
      };

      /** *Rita i lagret* or *Klar*, for the map view's toolbar. */
      function buttons() {
        if (!available()) return [];
        const toggle = basic.button({ label: t(st.editing ? 'layer.draw.done' : 'layer.draw.start'), icon: st.editing ? 'check' : 'pencil', title: t(st.editing ? 'layer.draw.done.hint' : 'layer.draw.start.hint'), 'data-layer-edit': st.editing ? 'done' : 'start',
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

      /** The bar below the page's head, or null outside drawing mode. */
      function bar() {
        if (!st.editing || !available()) { barEl = null; return null; }
        barEl = h('div', { class: 'dm-stack-sm dm-plan-edit', 'data-layer-edit-bar': '' });
        fillBar();
        return barEl;
      }
      function fillBar() {
        if (!barEl) return;
        const k = kind();
        const busy = st.drawing || !!st.shape;
        const id = ds().id;
        const can = recipes.canUndo(id);
        replace(barEl,
          h('div', { class: 'dm-toolbar' },
            basic.button({ label: t('plan.edit.draw.' + k), icon: ICONS[k], size: 'sm', title: t('layer.draw.' + k + '.hint'), disabled: busy ? true : null, 'data-layer-draw': k, onClick: guard(startDraw) }),
            st.drawing && k !== 'point' ? basic.button({ label: t('plan.edit.draw.finish'), icon: 'check', size: 'sm', title: t('plan.edit.draw.finish.hint'), 'data-layer-draw-finish': '', onClick: () => finishDraw() }) : null,
            st.drawing ? basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.edit.draw.cancel.hint'), 'data-layer-draw-cancel': '', onClick: () => stopDrawing() }) : null,
            basic.button({ label: t('common.undo'), icon: 'history', size: 'sm', disabled: can && !busy ? null : true, title: can ? t('bearbeta.undo.title', { label: recipes.undoLabel(id) }) : t('bearbeta.undo.none'), 'data-layer-edit-undo': '', onClick: guard(undo) })),
          h('p', { class: 'dm-help dm-small', text: t(st.drawing ? 'layer.draw.drawing.hint.' + k : st.shape ? 'plan.edit.shape.hint' : 'layer.draw.hint') }));
      }

      /** The map drawn (again): in drawing mode a new feature is chosen, and a shape being edited stays so. @param {any} hd viz/ol-map's handle */
      function mapDrawn(hd) {
        handle = hd; drawing = null; copy = null;
        // A shape or a feature waiting to be chosen belongs to the layer it was made in.
        const id = ds() ? ds().id : '';
        if (st.for !== id) { st.for = id; st.shape = null; st.pending = 0; st.drawing = false; }
        if (!st.editing || !available() || !handle) return;
        if (st.pending) { const sel = featureOf(st.pending); st.pending = 0; if (sel) api.select(sel); }
        if (st.shape) setupShape();
      }
      /** A feature drawn on the map by its rowid, as the map view's choice gives it ({layer, properties, geometry}), or null. */
      function featureOf(rowid) {
        for (const g of (handle && handle.groups) || []) {
          const f = g.source.getFeatures().find((x) => Number(x.get('dm').properties._rowid) === Number(rowid));
          if (f) { const d = f.get('dm'); return { layer: d.layer, properties: d.properties, geometry: d.geometry }; }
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
      /** Snap to every vertex and edge of the layer, added last so that it sees the pointer first. */
      const snaps = () => handle.groups.map((g) => new handle.ol.interaction.Snap({ source: g.source }));
      function startDraw() {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing();
        const ol = handle.ol;
        const source = new ol.source.Vector();
        const layer = new ol.layer.Vector({ source, style: accent(ol), zIndex: handle.nextZ() });
        const draw = new ol.interaction.Draw({ source, type: TYPES[kind()], style: accent(ol) });
        draw.on('drawend', (e) => {
          const g = geometryOut(e.feature.getGeometry());
          // After Draw's own handling of the event, so that the source can be left behind.
          setTimeout(() => { stopDrawing(); onCreate(g).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 })); }, 0);
        });
        const snap = snaps();
        handle.map.addLayer(layer);
        handle.map.addInteraction(draw);
        for (const x of snap) handle.map.addInteraction(x);
        drawing = { draw, snap, layer };
        st.drawing = true;
        setInteractive(false);
        handle.el.setAttribute('data-layer-drawing', kind());
        fillBar();
      }
      function finishDraw() { if (drawing) drawing.draw.finishDrawing(); }
      function stopDrawing() {
        if (drawing && handle) { handle.map.removeInteraction(drawing.draw); for (const x of drawing.snap) handle.map.removeInteraction(x); handle.map.removeLayer(drawing.layer); }
        drawing = null;
        if (handle) handle.el.removeAttribute('data-layer-drawing');
        st.drawing = false;
        if (!st.shape) setInteractive(true);
        fillBar();
      }
      /** A shape drawn: a new feature of the layer, in its own system, chosen when the map is drawn again. @param {any} g GeoJSON */
      async function onCreate(g) {
        if (!g) return;
        st.pending = await layerNew.addFeature(ds().id, g);
        shell.log(t('layer.draw.added'), 'ok');
        api.changed();
      }

      // ---- a feature's shape and place ----------------------------------------------------------------------
      function editShape(sel, mode) {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing();
        st.shape = { rowid: Number(sel.properties._rowid), geometry: sel.geometry, mode };
        setupShape();
        fillBar();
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
          : [new ol.interaction.Modify({ source, deleteCondition: (e) => ol.events.condition.altKeyOnly(e) && ol.events.condition.singleClick(e) })].concat(snaps());
        handle.map.addLayer(layer);
        for (const x of interactions) handle.map.addInteraction(x);
        copy = { source, layer, interactions, feature };
        setInteractive(false);
        handle.el.setAttribute('data-layer-edit-shape', st.shape.mode);
      }
      function removeCopy() {
        if (copy && handle) { for (const x of copy.interactions) handle.map.removeInteraction(x); handle.map.removeLayer(copy.layer); }
        copy = null;
        if (handle) handle.el.removeAttribute('data-layer-edit-shape');
      }
      function dropShape() { removeCopy(); st.shape = null; setInteractive(true); }
      async function saveShape() {
        if (!copy || !st.shape) return;
        const geometry = geometryOut(copy.feature.getGeometry());
        const rowid = st.shape.rowid;
        dropShape();
        await layerNew.setGeometry(ds().id, rowid, geometry);
        st.pending = rowid;
        ui.toast.show(t('plan.edit.shape.saved'), { kind: 'ok' });
        api.changed();
      }

      /**
       * The chosen feature in drawing mode: its values to change, its shape and place, and *Ta bort*; null outside drawing mode
       * (the view then shows its values as before). @param {any} sel the map view's choice
       */
      function inspector(sel) {
        if (!st.editing || !available() || !sel || !sel.properties || sel.properties._rowid === undefined) return null;
        const rowid = Number(sel.properties._rowid);
        const props = sel.properties;
        const box = h('div', { class: 'dm-stack-sm', 'data-layer-feature': String(rowid) });
        datasets.columns(ds().id).then((cols) => {
          const own = cols.filter((c) => c.name !== layerNew.GEOMETRY);
          const inputs = own.map((c) => { const el = /** @type {any} */ (h('dm-input', { label: c.label || c.name, 'data-layer-value': c.name })); el.value = props[c.name] === null || props[c.name] === undefined ? '' : String(props[c.name]); return { c, el }; });
          const save = own.length ? basic.button({ label: t('common.save'), icon: 'save', variant: 'primary', size: 'sm', title: t('layer.draw.values.save.hint'), 'data-layer-values-save': '', onClick: guard(async () => {
            for (const { c, el } of inputs) {
              const was = props[c.name] === null || props[c.name] === undefined ? '' : String(props[c.name]);
              if (String(el.value) !== was) await recipes.apply(ds().id, 'edit_cell', { rowid, column: c.name, value: el.value });
            }
            await datasets.flushSaves();
            st.pending = rowid;
            ui.toast.show(t('layer.draw.values.saved'), { kind: 'ok' });
            api.changed();
          }) }) : null;
          const mine = st.shape && st.shape.rowid === rowid;
          const shapeButtons = mine
            ? [basic.button({ label: t('plan.edit.shape.save'), icon: 'check', size: 'sm', 'data-layer-shape-save': '', onClick: guard(saveShape) }),
              basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', 'data-layer-shape-cancel': '', onClick: () => { dropShape(); fillBar(); api.inspector(); } })]
            : [kind() !== 'point' ? basic.button({ label: t('plan.edit.shape.edit'), icon: 'pencil', size: 'sm', title: t('plan.edit.shape.edit.hint'), disabled: st.drawing ? true : null, 'data-layer-shape-edit': 'vertices', onClick: guard(() => editShape(sel, 'vertices')) }) : null,
              basic.button({ label: t('plan.edit.shape.move'), icon: 'arrow-right-left', size: 'sm', title: t('plan.edit.shape.move.hint'), disabled: st.drawing ? true : null, 'data-layer-shape-edit': 'move', onClick: guard(() => editShape(sel, 'move')) })];
          const remove = basic.button({ label: t('layer.draw.delete'), icon: 'trash-2', size: 'sm', variant: 'danger', title: t('layer.draw.delete.hint'), 'data-layer-delete': '', onClick: guard(async () => {
            if (!(await ui.dialog.confirm(t('layer.draw.delete.confirm'), { okLabel: t('common.delete'), danger: true }))) return;
            if (st.shape && st.shape.rowid === rowid) dropShape();
            await layerNew.deleteFeature(ds().id, rowid);
            api.select(null);
            ui.toast.show(t('layer.draw.deleted'), { kind: 'ok' });
            api.changed();
          }) });
          replace(box, ...inputs.map((x) => x.el), save ? h('div', { class: 'dm-row-wrap' }, save) : null, h('div', { class: 'dm-row-wrap' }, ...shapeButtons, remove));
        }).catch((err) => replace(box, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })));
        return box;
      }

      function destroy() { stopDrawing(); removeCopy(); handle = null; barEl = null; }
      return { buttons, bar, mapDrawn, inspector, destroy, begin, start, stop, state: st, get editing() { return st.editing && available(); }, get copy() { return copy; }, get drawing() { return drawing; } };
    }
    return { create };
  });
})();
