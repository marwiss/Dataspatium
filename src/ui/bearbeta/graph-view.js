// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Graph view in Bearbeta for graph datasets: the drawing of viz/graph-draw (overview per label, focus that grows by
 * neighbourhoods, whole graph with sigma) under a head with the name and the views (F586 a). The view bar (dm-view-bar, F146) has
 * the edit tools (add, change and remove nodes and edges, find duplicates, connect two nodes, draw edges, merge), the navigation (pan,
 * zoom, fit, choose, the rectangle in Cytoscape) and the menus Visa (labels, Lossa) and Data (the choice,
 * save layout, save as chart). The inspector has the search, what is drawn and its layout, the legend, and the
 * selected node or edge. Every edit is a recipe step (data/graph-ops through data/recipes),
 * logged and undoable; the view redraws when the dataset changes. An IFC5 model with shapes has a part 3D beside the graph (P-803): the
 * triangles of the graph itself in the models' 3D view, with the same choice and the same inspector. Such a model is changed in one of its
 * layers (P-805, ui/bearbeta/ifcx-edit-tools).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /* loaded only: data/graph-ops */
  D.define('ui/bearbeta/graph-view', ['ui/base', 'data/datasets', 'data/graph', 'viz/graph-draw', 'data/recipes', 'viz/charts', 'analysis/graph', 'ui/view-bar', 'data/kinds', 'ui/bearbeta/inspector-sections', 'data/graph-ops'], (base, datasets, graph, draw, recipes, charts, measures, viewBar, kinds, inspector) => {
    const { h, t, i18n, replace } = base;

    /**
     * @param {any} ctx shell context @param {{onTable: () => void, onChanged?: () => void}} options
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      /** The most nodes that a new one is drawn together with, out of the overview. */
      const WITH_ALL = 200;
      /** The hits of a search shown at first, so that what is chosen among them is seen under them, and the most that are read. */
      const FIRST_HITS = 8; const MOST_HITS = 50;
      const s = { id: null, def: null, selected: null, search: '', hits: [], /** What was chosen while one goes through the hits; null when one does not. @type {string|null} */ finding: null, /** All hits are shown. */ allHits: false, /** There are more hits than were read. */ moreHits: false, info: null, busy: '', error: '', count: { nodes: 0, edges: 0 }, picked: [], chosen: [], fixed: false, layers: [], against: [], versions: [], from: 1, listed: 0, moving: null, arranging: false, inherited: null, me: '', view: 'graph' };
      /** The button of the layer list that was pressed, which has the focus again when the list is drawn anew. */
      let pressed = '';
      /** The shapes last worked out, kept while the dataset is as it was. @type {{key: string, elements: any[], byPath: Map<string, number>, glb: ArrayBuffer|null}|null} */
      let shapes = null;
      /** @type {any} */ let drawnIn = null; /** Where the camera stood in 3D, for the same model drawn again. @type {{id: string, view: any}|null} */ let stood = null; let drawnOf = null;
      /** Where the nodes stood in the drawing before, for the same graph drawn again. @type {{id: string, of: Map<string, number[]>}|null} */ let places = null;
      /** The places of the graph drawn, with those of nodes no longer in it: one that is put back stands where it stood. */
      function keepPlaces() { const id = String(drawnOf); places = { id, of: new Map(/** @type {any[]} */ (places && places.id === id ? Array.from(places.of) : []).concat(handle.positions().map((/** @type {any[]} */ p) => [p[0], [p[1], p[2]]]))) }; }
      const in3d = () => s.view === '3d';
      let ds = null; let slots = null; let handle = null; let canvasEl = null; let barEl = null; let seq = 0; /** The view asked for last: a drawing asked for while it is read does not stop it (G522). */ let turn = 0;
      /** What is drawn and how it is laid out, lists of the inspector kept over its redraws. @type {any} */
      let modeSel = null; let layoutSel = null;
      /** The edit tools of the bar by id, and the line under the drawing that says what the next press does. @type {Record<string, any>} */
      let tools = {}; /** The tools of an IFC5 model, which is changed in its layers (P-805). @type {any} */ let layered = null; const hint = viewBar.hintLine({ 'data-graph-hint': '' });

      async function load(dataset) {
        if (s.id !== dataset.id) { s.id = dataset.id; s.def = draw.defaultDef(dataset); s.selected = null; s.search = ''; s.hits = []; s.finding = null; s.picked = []; s.error = ''; s.view = 'graph'; }
        const asked = options.subView ? options.subView() : null;
        if (asked) s.view = asked;
        if (!hasShapes(dataset)) s.view = 'graph';
        ds = dataset; s.def.datasetName = dataset.name;
        // A search hit: the node with its neighbours, chosen.
        const pending = store.get().openNode;
        if (pending && pending.datasetId === dataset.id) {
          store.set({ openNode: null });
          s.def.focus = await graph.neighborhood(dataset.id, [String(pending.id)], 1); s.def.mode = 'focus';
          s.selected = { kind: 'node', id: String(pending.id), data: pending.data };
        }
        s.info = await graph.summary(dataset.id);
        s.count = { nodes: s.info.nodes || dataset.rowCount || 0, edges: s.info.edges || 0 };
        // An IFC5 model is worked out from its layers: they are listed, and the graph is not drawn by hand.
        s.fixed = !!kinds.of(dataset).computed; s.inherited = null;
        s.layers = dataset.kind === 'ifcx' ? await D.ensure(['ifcx'], () => D.require('data/ifcx-store').layers(dataset.id)) : [];
        s.against = s.layers.length > 1 ? await D.ensure(['ifcx'], () => D.require('data/ifcx-store').disagreements(dataset.id)) : [];
        s.versions = s.layers.length ? await D.ensure(['ifcx'], () => D.require('data/ifcx-store').receipts(dataset.id)) : []; s.from = (dataset.ifcx || {}).from || 1;
        s.me = s.layers.length ? await D.ensure(['ifcx'], () => D.require('data/ifcx-edit').me()) : '';
        s.server = (dataset.ifcx || {}).remote ? await D.require('ui/bearbeta/ifcx-server').read(dataset.id) : null;
        // The graph may have been changed or worked out anew: the node chosen as it is now.
        const was = s.selected;
        if (was && was.kind === 'node') {
          const [n] = await graph.nodes(dataset.id, { ids: [was.id] });
          // Another may have been chosen while it was read, which then stands.
          if (s.selected === was) s.selected = n ? selectionOf(n) : null;
        }
      }
      function destroy() { seq++; turn++; if (handle) { if (handle.cy) keepPlaces(); handle.destroy(); handle = null; } canvasEl = null; barEl = null; slots = null; }

      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target */
      async function render(dataset, target) {
        slots = target;
        const my = ++turn; seq++;
        await load(dataset);
        if (my !== turn || !slots) return;
        const three = in3d();
        modeSel = three ? null : h('dm-select', { label: t('graph.mode.label'), 'data-graph-mode': '' });
        if (modeSel) {
        modeSel.options = draw.MODES.map((m) => ({ value: m, label: t('graph.mode.' + m) }));
        modeSel.value = s.def.mode;
        modeSel.addEventListener('change', () => { s.def.mode = modeSel.value; draw.keepChoice(s.def, s.selected); redraw(); });
        layoutSel = h('dm-select', { label: t('graph.layout'), 'data-graph-layout': '' });
        layoutSel.options = draw.LAYOUTS.map((l) => ({ value: l, label: t('graph.layout.' + l) }));
        layoutSel.value = s.def.layout;
        layoutSel.addEventListener('change', () => {
          const prev = s.def.layout; s.def.layout = layoutSel.value;
          relayout().then((ok) => { if (ok === false) { s.def.layout = prev; layoutSel.value = prev; } });
        });
        }
        const labels = ui.button({ label: t('graph.labels.show'), icon: 'tag', size: 'sm', pressed: String(s.def.labels !== false), title: t('graph.labels.show.hint'), 'data-graph-labels': '', onClick: () => {
          s.def.labels = s.def.labels === false;
          labels.setAttribute('pressed', String(s.def.labels));
          if (handle) handle.setLabels(s.def.labels);
        } });
        const rooms = three && (s.info.labels || []).some((/** @type {any} */ x) => x.name === 'IfcSpace') ? ui.button({ label: t('ifcxgraph.rooms.show'), icon: 'box', size: 'sm', pressed: String(s.roomMode === 'fill'), title: t('ifcxgraph.rooms.show.tip'), 'data-graph-rooms': '', onClick: () => {
          s.roomMode = s.roomMode === 'fill' ? 'hidden' : 'fill'; rooms.setAttribute('pressed', String(s.roomMode === 'fill'));
          if (handle && handle.setRoomMode) handle.setRoomMode(s.roomMode);
        } }) : null;
        const showMenu = viewBar.menuOf({ id: 'view', buttons: [three ? rooms : labels, viewBar.looseButton(options)].filter(Boolean) });
        const dataMenu = viewBar.menuOf({ id: 'data', buttons: three ? [] : [
          ui.button({ label: t('selection.use'), icon: 'list-checks', size: 'sm', title: t('selection.use.graph.hint'), 'data-graph-use': '', onClick: async () => {
            // The nodes chosen in the drawing, else those in focus.
            const ids = s.chosen.length ? s.chosen : (s.def.focus || []);
            const made = await D.require('data/selection').setFromWhere(dataset.id, `id in (${ids.map(() => '?').join(',') || "''"})`, ids);
            ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
          } }),
          ui.button({ label: t('graph.layout.save'), icon: 'save', size: 'sm', title: t('graph.layout.save.hint'), 'data-graph-layout-save': '', onClick: saveLayout }),
          ui.button({ label: t('viz.save.as.chart'), icon: 'chart-column', size: 'sm', title: t('graph.chart.save.hint'), 'data-graph-save-chart': '', onClick: saveChart }),
          options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('graph.table.hint'), onClick: options.onTable }),
        ] });
        canvasEl = h('div', Object.assign({ class: 'dm-graph-view', 'aria-label': t(three ? 'model.view.ifc' : 'graph.view'), tabindex: '0' }, three ? { 'data-ifcx-3d': '' } : {}));
        // A click in the drawing gives it the keys of the view bar.
        canvasEl.addEventListener('pointerdown', () => { if (canvasEl && document.activeElement !== canvasEl) canvasEl.focus({ preventScroll: true }); });
        layered = s.layers.length ? D.require('ui/bearbeta/ifcx-edit-tools').create({ ui, shell, state: s, hint, form: formDialog, goTo }) : null;
        tools = layered ? layered.tools : s.fixed ? {} : editTools();
        barEl = viewBar.create({ label: t('graph.tools'), coming: comingTools(), target: canvasEl, lead: Object.values(tools), trail: [...showMenu.nodes, ...dataMenu.nodes], state: () => ({ mode: handle && handle.boxMode && handle.boxMode() ? 'box' : 'select', chosen: s.chosen.length || (s.selected || s.picked.length ? 1 : 0), off: [recipes.canUndo(s.id) ? '' : 'undo', recipes.canRedo(s.id) ? '' : 'redo'].filter(Boolean) }) });
        replace(slots.center, viewBar.frame({ attrs: { 'data-graph-frame': '' }, body: canvasEl, foot: [hint.el], bar: barEl,
          head: viewBar.head({ icon: 'share-2', title: dataset.name, fit: true, tabs: options.tabs ? options.tabs({ loose: false }) : null,
            badges: [t('graph.nodes.n', { n: i18n.formatNumber(s.count.nodes) }), t('graph.edges.n', { n: i18n.formatNumber(s.count.edges) }), s.info && s.info.directed === false ? { kind: 'accent', text: t('graph.undirected') } : null] }) }));
        renderInspector();
        await redraw();
      }
      async function redraw() {
        if (in3d() && handle && handle.kind === 'model' && drawnIn === canvasEl) { mark(true); renderInspector(); return; }
        // One drawing at a time: the one before, when it is still at work, gives way.
        const my = ++seq;
        if (handle) { if (handle.kind === 'model') stood = { id: String(drawnOf), view: handle.view() }; else if (handle.cy) keepPlaces(); handle.destroy(); handle = null; }
        if (!canvasEl) return;
        // Several nodes marked stay marked in the drawing made anew, as the one of the inspector does (P-2330): a save or a step taken back
        // draws the graph again a moment later, while the person is marking.
        const marked = s.chosen.length > 1 && (!s.selected || s.chosen.map(String).includes(String(s.selected.id))) ? s.chosen.map(String) : [];
        s.error = ''; s.busy = t('common.loading'); s.chosen = []; renderInspector();
        if (barEl) barEl.wait(comingTools());
        try {
          const made = in3d() ? await draw3d(my) : await draw.render(canvasEl, s.def, {
            onSelect: (sel) => { s.selected = sel; renderInspector(); if (barEl) barEl.sync(); },
            onChoose: (ids) => {
              const many = s.chosen.length > 1 || ids.length > 1; s.chosen = ids; if (ids.length > 1) s.finding = null;
              // The node of the inspector, which Ändra and Ta bort work on, is always one that is marked in the drawing.
              if (s.selected && s.selected.kind === 'node' && ids.length && !ids.map(String).includes(String(s.selected.id))) { s.selected = null; renderInspector(); } else if (many) renderInspector();
              if (barEl) barEl.sync();
              // A rectangle round one node is that node, as a click on it is.
              if (ids.length === 1 && !s.selected) { const only = String(ids[0]); graph.nodes(s.id, { ids: [only] }).then(([n]) => { if (n && !s.selected && s.chosen.length === 1 && String(s.chosen[0]) === only) { s.selected = selectionOf(n); renderInspector(); if (barEl) barEl.sync(); } }).catch((err) => D.log('graph', err)); }
            },
            onFocus: (ids) => { s.def.focus = ids; s.def.mode = 'focus'; redraw(); },
            places: places && places.id === String(s.id) ? places.of : null,
            forceLayout: (id) => measures.layout(id, { save: false }),
          });
          // Another drawing has come since.
          if (my !== seq) { if (made) made.destroy(); return; }
          handle = made; drawnIn = canvasEl; drawnOf = s.id;
          if (!in3d() && !draw.keepsChoice(s.def, s.selected)) s.selected = null;
          // The node chosen before the drawing, as a hit in Söka is, is marked in it.
          if (made && made.cy && s.selected && s.selected.kind === 'node') made.cy.getElementById(String(s.selected.id)).select();
          if (made && made.cy && marked.length) { const again = made.cy.nodes().filter((/** @type {any} */ n) => n.data('kind') === 'node' && marked.includes(String(n.id()))); again.select(); s.chosen = again.map((/** @type {any} */ n) => n.id()); }
        } catch (err) { if (my !== seq) return; s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        if (my !== seq) return;
        if (in3d()) mark(false);
        // The view bar answers for what is drawn: Cytoscape with the rectangle, sigma without (viz/graph-draw's adapter).
        const adapter = handle ? handle.adapter || {} : {};
        // Avmarkera lets go of the start as well, not only of what is marked.
        if (barEl && s.error) barEl.wait(comingTools(), history()); // not drawn: the navigation stays turned off
        else if (barEl) barEl.actions = Object.assign({}, adapter, adapter.deselect ? { deselect: () => { s.picked = []; adapter.deselect(); renderInspector(); if (barEl) barEl.sync(); } } : {}, history());
        // Rita kanter stays on across a new drawing (an edge added draws the graph again); the whole graph in WebGL has none.
        if (s.drawEdges) s.drawEdges = !!(handle && handle.edgeTool && handle.edgeTool.set(true, connectNodes));
        s.busy = ''; renderInspector();
        // After a change from a dialog the keys (Ctrl+Z, the arrows) go to the graph again, as the button that opened it may be off now.
        const at = document.activeElement; if (canvasEl && canvasEl.isConnected && (!at || at === document.body) && !document.querySelector('dialog[open]')) canvasEl.focus({ preventScroll: true });
      }
      /** The bar's tools of the drawing on its way. */
      const comingTools = () => (in3d() ? viewBar.TURNS : draw.barTools(s.def).concat(tools.add ? ['undo', 'redo'] : []));
      /** *Ångra* and *Gör om* in the bar of a graph changed by hand, with what they take back in their tips. */
      function history() {
        if (!tools.add || in3d()) return {};
        const id = s.id;
        barEl.toolAttrs = { undo: { 'data-graph-undo': '', title: recipes.canUndo(id) ? t('bearbeta.undo.title', { label: recipes.undoLabel(id) }) : t('bearbeta.undo.none') },
          redo: { 'data-graph-redo': '', title: recipes.canRedo(id) ? t('plan.edit.redo.title', { label: recipes.redoLabel(id) }) : t('plan.edit.redo.none') } };
        const go = (/** @type {any} */ step, /** @type {string} */ key) => async () => {
          try { const label = await step(id); s.selected = null; s.picked = []; shell.log(t(key, { label }), 'ok'); if (options.onChanged) options.onChanged(); } catch (err) { ui.toast.show(String((err && /** @type {any} */ (err).message) || err), { kind: 'error' }); }
        };
        return { undo: go(recipes.undo, 'bearbeta.undone'), redo: go(recipes.redo, 'plan.edit.redone') };
      }
      /** The shapes of the graph in the models' 3D view (viz/model-draw); null when another drawing has come since. */
      async function draw3d(my) {
        const key = `${s.id}|${ds.updatedAt}|${(ds.ifcx || {}).changes}|${s.layers.map((x) => x.nr + (x.off ? '-' : ''))}`;
        if (!shapes || shapes.key !== key) {
          s.busy = t('model.loading'); renderInspector();
          const got = await D.ensure(['ifcx'], () => D.require('data/ifcx-store').shapes(s.id));
          if (my !== seq) return null;
          shapes = { key, elements: got.elements, byPath: new Map(got.elements.map((e) => [e[1], e[0]])), glb: got.glb, rooms: got.rooms };
        }
        if (!shapes.glb) throw new Error(t('ifcxgraph.shapes.none'));
        const rooms = shapes.rooms; const hd = await D.require('viz/model-draw').render(/** @type {HTMLElement} */ (canvasEl), { gltf: shapes.glb, view: stood && stood.id === s.id ? stood.view : undefined }, { navigation: true, label: t('model.canvas'), onSelect: (id) => choose3d(id) });
        // Hidden until they are asked for or one is chosen, as in a model's 3D view (B-189).
        if (hd && rooms.length) { hd.setRooms(rooms); hd.setRoomMode(s.roomMode || 'hidden'); }
        return hd;
      }
      /** An element pressed in 3D is the node with its path. @param {number|null} id */
      async function choose3d(id) {
        const path = id && shapes ? shapes.elements[id - 1][1] : null;
        const [n] = path ? await graph.nodes(s.id, { ids: [path] }) : [null];
        s.selected = n ? selectionOf(n) : null;
        mark(false); renderInspector(); if (barEl) barEl.sync();
      }
      /** The chosen node marked in 3D with all that lies under it (a storey is its walls). @param {boolean} fit */
      function mark(fit) {
        if (!handle || !handle.select || !shapes) return;
        const at = s.selected && s.selected.kind === 'node' ? shapes.byPath.get(s.selected.id) : 0;
        const under = new Set(at ? [at] : []);
        // An element comes after the one above it.
        if (at) for (const e of shapes.elements) if (under.has(e[3])) under.add(e[0]);
        handle.select(Array.from(under), { fit: fit && !!at });
      }
      const selectionOf = (n) => ({ kind: 'node', id: n.id, data: { id: n.id, namn: n.name, etikett: n.label, egenskaper: n.properties } });
      /** The part shown, the graph or 3D; the choice goes along. @param {string} view */
      function setView(view) {
        if (!ds || !slots || view === s.view) return true;
        if (in3d() && s.selected && s.selected.kind === 'node') { s.def.focus = [s.selected.id]; s.def.mode = 'focus'; }
        s.view = view;
        render(ds, slots);
        return true;
      }
      /** The chosen layout on what is drawn, the whole graph included; the hierarchical one only up to FOCUS_LIMIT nodes. */
      async function relayout() {
        if (!handle) { await redraw(); return true; }
        const my = seq; const drawn = handle;
        s.busy = t('graph.layout.busy'); renderInspector();
        const ok = await drawn.runLayout(s.def.layout).catch((err) => { D.require('ui/overlays').failed(shell, err); return true; });
        if (my !== seq) return ok;
        s.busy = ''; renderInspector();
        if (ok === false) ui.toast.show(t('graph.layout.whole.large', { n: i18n.formatNumber(draw.FOCUS_LIMIT) }), { kind: 'info', timeout: 8000 });
        return ok;
      }
      async function expandNeighbours(ids) {
        if (!handle) return;
        const grew = await handle.expandNeighbours(ids);
        if (!grew) ui.toast.show(t('graph.focus.nomore'), { kind: 'info' });
      }
      async function saveLayout() {
        if (!handle) return;
        const positions = handle.positions();
        if (!positions.length) { ui.toast.show(t('graph.layout.saved.whole'), { kind: 'info' }); return; }
        await graph.layoutSet(s.id, positions);
        ui.toast.show(t('graph.layout.saved', { n: i18n.formatNumber(positions.length) }), { kind: 'ok' });
      }
      /** The current view as a graph chart in Visualisera (dashboards, Publicera, export). */
      async function saveChart() {
        const record = charts.create('graph', ds, `${ds.name}: ${t('viz.kind.badge.graph')}`);
        record.graph = Object.assign({}, s.def, { focus: (s.def.focus || []).slice(0, draw.FOCUS_LIMIT) });
        // The force layout is random, so its positions go with the chart; the other layouts come out the same when drawn again.
        if (handle && (handle.cy || handle.sigma) && s.def.layout === 'fcose') await graph.layoutSet(s.id, handle.positions()).catch(() => {});
        const saved = await charts.save(record);
        shell.log(t('viz.saved.toast', { name: record.name }), 'ok');
        ui.toast.show(t('viz.saved.toast', { name: record.name }), { kind: 'ok', action: { label: t('map.open.visualisera'), onClick: () => { store.set({ openChartId: saved.id }); shell.activate('visualisera'); } } });
      }

      // ---- editing -------------------------------------------------------------------------------------------------
      async function applyOp(op, params) {
        try {
          const r = await recipes.apply(s.id, op, params);
          shell.log(t('graph.edit.done', { op: t('op.' + op), n: i18n.formatNumber((r && r.rows) || 0) }), 'ok');
          if (options.onChanged) options.onChanged();
          return r;
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 }); return null; }
      }
      const field = (label, value, attrs = {}) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs))); el.value = value === undefined || value === null ? '' : String(value); return el; };
      const propsArea = (label, props) => { const el = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: 4, mono: true, label, placeholder: 'nyckel: värde' })); el.value = Object.entries(props || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'); return el; };
      /** A small form in a dialog; resolves with the values or null. */
      function formDialog(title, fields, okLabel, check) {
        const read = () => { const out = /** @type {Record<string, string>} */ ({}); for (const f of fields) out[f.name] = f.el.value; return out; };
        const body = h('div', { class: 'dm-stack-sm' }, fields.map((f) => f.el));
        // Enter in a field of one line is the button, as in the app's other forms.
        body.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return; e.preventDefault(); const go = /** @type {HTMLElement|null|undefined} */ (body.closest('dialog')?.querySelector('.dm-dialog-actions dm-button[variant="primary"] button')); if (go) go.click(); });
        return ui.dialog.open({ title, help: 'grafer', body, actions: [{ label: t('common.cancel'), value: null }, { label: okLabel, title: t('tip.graph.form'), value: 'ok', variant: 'primary', primary: true, check: () => !check || check(read()) }] }).then((v) => (v === 'ok' ? read() : null));
      }
      async function addNode() {
        const v = await formDialog(t('graph.edit.addnode'), [{ name: 'id', el: field(t('graph.field.id'), '') }, { name: 'etikett', el: field(t('graph.field.label'), (s.info.labels[0] || {}).name || '') }, { name: 'namn', el: field(t('common.name'), '') }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), {}) }], t('common.add'), async (out) => { const named = !!(out.id.trim() || out.namn.trim()); const own = out.id.trim(); if (own && (await graph.nodes(s.id, { ids: [own] })).length) { ui.toast.show(t('graph.op.err.exists', { id: own }), { kind: 'warn' }); return false; } if (!named) ui.toast.show(t('graph.edit.addnode.name'), { kind: 'warn' }); return named; });
        if (!v) return;
        const id = v.id.trim() || ('n' + Date.now().toString(36));
        // Chosen and in the part drawn before the step is taken: the step draws the graph again by itself, and it is drawn with it.
        // A small graph is drawn whole with the new node in it; a large one gets it into the part drawn.
        const was = { focus: s.def.focus, mode: s.def.mode, selected: s.selected };
        const all = s.def.mode === 'overview' && s.count.nodes <= WITH_ALL ? (await graph.nodes(s.id, { limit: WITH_ALL })).map((n) => n.id) : s.def.focus || [];
        s.def.focus = Array.from(new Set(all.concat([id]))); s.def.mode = 'focus';
        s.selected = { kind: 'node', id, data: { id, namn: v.namn.trim() || id, etikett: v.etikett.trim(), egenskaper: D.require('data/graph-ops').linesToProps(v.egenskaper) } };
        if (!(await applyOp('graph_add_node', { id, etikett: v.etikett.trim(), namn: v.namn.trim(), egenskaper: v.egenskaper }))) { s.def.focus = was.focus; s.def.mode = was.mode; s.selected = was.selected; }
      }
      async function editSelected() {
        const sel = s.selected; if (!sel) return;
        const props = graph.parseProps(sel.data.egenskaper);
        if (sel.kind === 'node') {
          // A file often keeps the name as a property too: it follows the name, and is asked for once.
          const same = Object.keys(props).filter((k) => ['namn', 'name'].includes(k.toLowerCase()) && String(props[k]) === String(sel.data.namn)); for (const k of same) delete props[k];
          const v = await formDialog(t('graph.edit.node'), [{ name: 'etikett', el: field(t('graph.field.label'), sel.data.etikett) }, { name: 'namn', el: field(t('common.name'), sel.data.namn) }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), props) }], t('common.save'));
          if (!v) return;
          const newProps = D.require('data/graph-ops').linesToProps(v.egenskaper);
          const removed = Object.keys(props).filter((k) => !(k in newProps));
          for (const k of same) if (!(k in newProps)) newProps[k] = v.namn.trim();
          await applyOp('graph_set_node', { ids: [sel.id], etikett: v.etikett.trim(), namn: v.namn.trim(), egenskaper: JSON.stringify(newProps), remove: removed.join('\n') });
        } else {
          const v = await formDialog(t('graph.edit.edge'), [{ name: 'typ', el: field(t('graph.field.type'), sel.data.typ) }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), props) }], t('common.save'));
          if (!v) return;
          const newProps = D.require('data/graph-ops').linesToProps(v.egenskaper);
          const removed = Object.keys(props).filter((k) => !(k in newProps));
          if (await applyOp('graph_set_edge', { ids: [sel.id], typ: v.typ.trim(), egenskaper: JSON.stringify(newProps), remove: removed.join('\n') })) { s.selected = Object.assign({}, sel, { data: Object.assign({}, sel.data, { typ: v.typ.trim(), egenskaper: newProps }) }); renderInspector(); }
        }
      }
      async function deleteSelected() {
        if (s.chosen.length > 1) {
          const ids = s.chosen.map(String);
          if (!(await ui.dialog.confirm(t('graph.edit.delete.nodes.confirm', { n: ids.length }), { okLabel: t('common.delete') }))) return;
          await applyOp('graph_delete_nodes', { ids, detach: true }); s.def.focus = (s.def.focus || []).filter((id) => !ids.includes(String(id))); s.picked = s.picked.filter((id) => !ids.includes(String(id)));
          s.selected = null;
          return;
        }
        const sel = s.selected; if (!sel) return;
        const ok = await ui.dialog.confirm(t(sel.kind === 'node' ? 'graph.edit.delete.node.confirm' : 'graph.edit.delete.edge.confirm', { name: sel.kind === 'node' ? (sel.data.namn || sel.id) : (sel.data.typ || sel.id) }), { okLabel: t('common.delete') });
        if (!ok) return;
        if (sel.kind === 'node') { await applyOp('graph_delete_nodes', { ids: [sel.id], detach: true }); s.def.focus = (s.def.focus || []).filter((id) => id !== sel.id); s.picked = s.picked.filter((id) => id !== sel.id); }
        else await applyOp('graph_delete_edges', { ids: [sel.id] });
        s.selected = null;
      }
      /** Pick the selected node as the start of a connection or a merge, or let go of it when it is picked already; the next pick completes it. */
      function pick() {
        if (!s.selected || s.selected.kind !== 'node') return;
        const id = s.selected.id;
        s.picked = s.picked.includes(id) ? s.picked.filter((x) => x !== id) : s.picked.concat([id]);
        renderInspector(); if (barEl) barEl.sync();
      }
      async function connectPicked() {
        if (!s.picked.length && s.chosen.length === 2) { await connectNodes(String(s.chosen[0]), String(s.chosen[1])); return; }
        const target = s.selected && s.selected.kind === 'node' ? s.selected.id : null;
        if (s.picked.length !== 1 || !target || target === s.picked[0]) { ui.toast.show(t('graph.edit.connect.pick'), { kind: 'info' }); return; }
        if (await connectNodes(s.picked[0], target)) s.picked = [];
      }
      /** A drawn node's name, or its id. @param {string} id */
      const nameOf = (id) => { const n = handle && handle.cy ? handle.cy.getElementById(String(id)) : null; return String((n && n.nonempty() && n.data('namn')) || id); };
      /** A node found: marked and brought to the middle where the overview shows it, else alone in focus. @param {any} n */
      function showHit(n) {
        s.selected = selectionOf(n); s.finding = pointed();
        const at = s.def.mode === 'overview' && !in3d() && handle && handle.cy ? handle.cy.getElementById(String(n.id)) : null;
        if (!at || at.empty()) { s.def.focus = [n.id]; s.def.mode = 'focus'; redraw(); return; }
        handle.cy.elements(':selected').unselect(); at.select(); handle.cy.center(at); renderInspector(); if (barEl) barEl.sync();
      }
      /** An edge from one node to another: its type and properties asked for, then the step graph_add_edge. */
      async function connectNodes(source, target) {
        const v = await formDialog(`${t('graph.edit.connect')}: ${nameOf(source)} → ${nameOf(target)}`, [{ name: 'typ', el: field(t('graph.field.type'), (s.info.types[0] || {}).name || '') }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), {}) }], t('common.add'));
        if (!v) return false;
        return !!(await applyOp('graph_add_edge', { kalla: source, mal: target, typ: v.typ.trim(), egenskaper: v.egenskaper }));
      }
      /** Rita kanter: on or off; on, a press on a node dragged to another asks for an edge between them. */
      function toggleDraw() {
        s.drawEdges = !s.drawEdges && !!(handle && handle.edgeTool && handle.edgeTool.set(true, connectNodes));
        if (!s.drawEdges && handle && handle.edgeTool) handle.edgeTool.set(false);
        renderInspector();
      }
      /** Nodes that look like the same thing, each group merged only when the user says so. */
      async function findDuplicates() {
        const groups = await D.require('data/graph-ops').duplicates(ds.id);
        if (!groups.length) { ui.toast.show(t('graph.dupes.none'), { kind: 'info' }); return; }
        const body = h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help', text: t('graph.dupes.help') }), groups.map((g) => {
          const row = h('div', { class: 'dm-sort-row dm-card' },
            h('div', { class: 'dm-list-main' }, h('strong', { class: 'dm-truncate', text: g.name }), h('span', { class: 'dm-list-sub dm-truncate', text: g.ids.join(', ') })));
          row.appendChild(ui.button({ title: t('tip.graph.merge'), label: t('graph.dupes.merge'), size: 'sm', onClick: async () => {
            if (!(await applyOp('graph_merge_nodes', { ids: g.ids.slice(1), into: g.ids[0] }))) return;
            row.remove(); if (!body.querySelector('.dm-sort-row')) replace(body, h('p', { class: 'dm-help', text: t('graph.dupes.none') }));
          } }));
          return row;
        }));
        await ui.dialog.open({ title: t('graph.dupes'), body, size: 'lg', actions: [{ label: t('common.close'), value: true }] });
      }
      async function mergePicked() {
        if (!s.picked.length && s.chosen.length > 1) {
          // Marked together: which one the others become is asked.
          const ids = s.chosen.map(String);
          const keep = /** @type {any} */ (h('dm-select', { label: t('graph.edit.merge.keep') })); keep.options = ids.map((id) => ({ value: id, label: nameOf(id) })); keep.value = ids[0];
          const v = await formDialog(t('graph.edit.merge'), [{ name: 'keep', el: keep }], t('graph.edit.merge'));
          if (!v) return;
          const gone = ids.filter((id) => id !== v.keep);
          await applyOp('graph_merge_nodes', { ids: gone, into: v.keep });
          s.def.focus = (s.def.focus || []).filter((id) => !gone.includes(String(id)));
          return;
        }
        const target = s.selected && s.selected.kind === 'node' ? s.selected.id : null;
        const others = s.picked.filter((id) => id !== target);
        if (!target || !others.length) { ui.toast.show(t('graph.edit.merge.pick'), { kind: 'info' }); return; }
        const ok = await ui.dialog.confirm(t('graph.edit.merge.ask', { n: i18n.formatNumber(others.length), nodes: others.length > 5 ? t('graph.nodes.n', { n: i18n.formatNumber(others.length) }) : others.map(nameOf).join(', '), name: s.selected.data.namn || target }), { okLabel: t('graph.edit.merge') });
        if (!ok) return;
        await applyOp('graph_merge_nodes', { ids: others, into: target });
        s.def.focus = (s.def.focus || []).filter((id) => !others.includes(id));
        s.picked = [];
      }

      /** The edit tools in the bar: adding always, the rest by what is chosen (syncTools). @returns {Record<string, any>} */
      function editTools() {
        const tool = (/** @type {string} */ id, /** @type {any} */ o) => viewBar.tool(Object.assign({ fold: id !== 'add', 'data-graph-tool': id }, o));
        return {
          add: tool('add', { label: t('graph.edit.addnode'), icon: 'plus', title: t('graph.edit.addnode.hint'), onClick: addNode }),
          draw: tool('draw', { label: t('graph.edit.draw'), icon: 'spline', title: t('graph.edit.draw.hint'), 'data-graph-draw': '', onClick: toggleDraw }),
          edit: tool('edit', { label: t('common.edit'), icon: 'pencil', title: t('graph.edit.change.hint'), onClick: editSelected }),
          delete: tool('delete', { label: t('common.delete'), icon: 'trash-2', title: t('graph.edit.delete.hint'), onClick: deleteSelected }),
          pick: tool('pick', { label: t('graph.edit.pick'), icon: 'circle-dot', title: t('graph.edit.pick.hint'), onClick: pick }),
          connect: tool('connect', { label: t('graph.edit.connect'), icon: 'git-branch', title: t('graph.edit.connect.hint'), onClick: connectPicked }),
          merge: tool('merge', { label: t('graph.edit.merge'), icon: 'combine', title: t('graph.edit.merge.hint'), onClick: mergePicked }),
          dupes: tool('dupes', { label: t('graph.dupes'), icon: 'copy', title: t('graph.dupes.hint'), onClick: () => findDuplicates().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }),
        };
      }
      /** The edit tools on or off by what is chosen, and what the next press does on the line over them. */
      function syncTools() {
        if (layered) { layered.sync(); return; }
        if (!tools.add) return;
        const node = !!(s.selected && s.selected.kind === 'node');
        const many = s.chosen.length > 1;
        tools.edit.disabled = !s.selected;
        tools.delete.disabled = !s.selected && !many;
        tools.pick.disabled = !node;
        tools.pick.setAttribute('pressed', String(node && s.picked.includes(s.selected.id)));
        tools.connect.disabled = !(s.picked.length === 1 && node && s.picked[0] !== s.selected.id) && !(!s.picked.length && s.chosen.length === 2);
        tools.merge.disabled = !(s.picked.length && node && s.picked.some((id) => id !== s.selected.id)) && !(!s.picked.length && many);
        tools.draw.disabled = !(handle && handle.cy);
        tools.draw.setAttribute('pressed', String(!!s.drawEdges));
        if (s.drawEdges) hint.show(t('graph.edit.draw'), t('graph.edit.draw.step'));
        else if (s.picked.length) hint.show(t('graph.edit.picked', { ids: s.picked.map(nameOf).join(', ') }), t('graph.edit.picked.step'));
        else hint.show('', '');
      }

      /** What the chosen node of an IFC5 model inherits, read once for each node and then shown. */
      async function readInherited(path) {
        s.inherited = { path, groups: [], words: [], error: '' };
        const mine = s.inherited;
        try { const kept = D.require('data/ifcx-store'); if (s.layers.length > 1) mine.words = await kept.opinions(s.id, path); mine.groups = await kept.inherited(s.id, path); } catch (err) { mine.error = String((err && err.message) || err); }
        if (s.inherited === mine && slots) renderInspector();
      }
      /** The layers in another order, or on and off: the graph worked out anew, and then this view is drawn again. */
      async function arrange(next, key) {
        s.arranging = true; pressed = key;
        try { await D.require('data/ifcx-store').arrange(s.id, next); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 }); } finally { s.arranging = false; }
      }
      /** A node chosen and shown, in the graph with its neighbours or in 3D. @param {string} path */
      async function goTo(path) {
        const [n] = await graph.nodes(s.id, { ids: [path] });
        if (!n) return;
        s.def.focus = [n.id]; s.def.mode = 'focus'; s.selected = selectionOf(n); redraw();
      }
      /** A property as a row of the inspector; in an IFC5 model by its own name, with what the file says in the tip. @param {string} k @param {any} v @param {string[]} among */
      function said(k, v, among) {
        if (!ds || ds.kind !== 'ifcx') return { label: graph.propLabel(k), value: typeof v === 'object' ? JSON.stringify(v) : String(v) };
        const words = D.require('ui/bearbeta/ifcx-words'); const label = words.nameOf(k, among);
        return { label, value: words.valueOf(v), tip: words.rawOf(k, v, label) };
      }
      /** A section for each node something is inherited from: its values and parts, and the way to it. */
      function inheritedSections() {
        const got = s.inherited;
        if (got.error) return [{ id: 'inherited', title: t('ifcxgraph.inherited'), content: h('p', { class: 'dm-error dm-small', 'data-ifcx-inherited-error': '', text: got.error }) }];
        return got.groups.map((g, i) => {
          const kv = /** @type {any} */ (h('dm-kv', { 'data-ifcx-inherited': g.from }));
          kv.items = g.attributes.map((x) => (x.size ? Object.assign(said(x.name, '', []), { value: t('ifcxgraph.large', { size: i18n.formatBytes(x.size) }) }) : said(x.name, x.value, g.attributes.map((y) => y.name))))
            .concat(g.children.map((x) => ({ label: t('ifcxgraph.part', { name: x.name }), value: x.target })));
          return { id: 'inherited' + (i ? '-' + i : ''), title: t('ifcxgraph.inherited.from', { name: g.name }), tip: t('ifcxgraph.inherited.tip'), content: [kv,
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('ifcxgraph.inherited.open'), icon: 'circle-dot', size: 'sm', title: t('ifcxgraph.inherited.open.tip'), 'data-ifcx-inherited-open': g.from, onClick: () => goTo(g.from) }))] };
        });
      }

      // ---- inspector ------------------------------------------------------------------------------------------------
      const sight = inspector.sight();
      /** The one node or edge shown, for `s.finding`: '' when there is none. */
      const pointed = () => (s.selected ? `${s.selected.kind}|${s.selected.id}` : '');
      /** What is chosen, as `sight` compares it. @returns {string[]} */
      const chosenNow = () => (s.chosen.length > 1 ? s.chosen.map(String).sort() : []).concat(s.selected ? [s.selected.kind, String(s.selected.id)] : []);
      /**
       * The inspector as sections (ui/pane-sections, B-154): the nodes marked, the node or edge chosen and its comments, then what the
       * graph has (P-3257): finding nodes (with the work under way and how the drawing is used in the heading's tip), how it is drawn,
       * its layers, and the labels and types. While one goes through the hits of a search (`s.finding`, what was chosen from them) the search
       * stands first, so that the next hit is where it was; something chosen elsewhere takes the first place again.
       */
      function renderInspector() {
        if (!slots) return;
        syncTools();
        const items = [];
        const sections = []; const ofChosen = /** @type {any[]} */ ([]);
        const what = chosenNow(); if (s.finding !== null && s.finding !== pointed()) s.finding = null; const finding = s.finding !== null;
        const at0 = /** @type {any} */ (document.activeElement); const onHit = at0 && slots.right.contains(at0) ? at0.getAttribute('data-graph-hit') : null;
        const state = [s.busy ? h('dm-progress', { indeterminate: true, label: s.busy }) : null, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null].filter(Boolean);
        if (!finding) items.push(...state);
        const search = /** @type {any} */ (h('dm-input', { label: t('graph.search'), placeholder: t('graph.search.placeholder') }));
        search.value = s.search;
        search.addEventListener('input', () => { s.search = search.value; });
        search.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') doSearch(); });
        items.push(h('div', { class: 'dm-row' }, search, ui.button({ title: t('tip.graph.search'), label: t('common.search'), icon: 'search', size: 'sm', onClick: doSearch })));
        const colorOf = (label) => (handle && handle.colors ? handle.colors.of(label) : '#999');
        if (s.hits.length) items.push(h('div', { class: 'dm-list dm-graph-hits' }, s.hits.slice(0, s.allHits ? MOST_HITS : FIRST_HITS).map((n) => h('button', { type: 'button', class: 'dm-list-item', 'data-graph-hit': String(n.id), onclick: () => showHit(n) }, h('span', { class: 'dm-graph-swatch', style: { background: colorOf(n.label) } }), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: n.name || n.id }), h('span', { class: 'dm-list-sub dm-truncate', text: n.label || t('graph.nolabel') }))))));
        if (s.hits.length > FIRST_HITS && !s.allHits) items.push(h('div', null, ui.button({ label: s.moreHits ? t('api.pxweb.more') : t('xplan.schema.all', { n: i18n.formatNumber(s.hits.length) }), title: t('tip.more'), size: 'sm', variant: 'ghost', 'data-graph-hits-all': '', onClick: showAllHits })));
        if (finding) items.push(...state); // under the hits, which stay where they are while the graph is drawn anew
        if (s.def.mode === 'focus' && !in3d()) items.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('graph.focus.expand'), icon: 'plus', size: 'sm', disabled: !(s.def.focus || []).length, title: t('graph.focus.expand.hint'), onClick: () => expandNeighbours(s.selected && s.selected.kind === 'node' ? [s.selected.id] : (s.def.focus || []).slice(0, 50)) }), ui.button({ label: t('graph.focus.clear'), title: t('tip.graph.unfocus'), icon: 'x', size: 'sm', onClick: () => { s.def.focus = []; s.def.mode = 'overview'; redraw(); } }), h('span', { class: 'dm-help dm-xs', text: t('graph.focus.n', { n: i18n.formatNumber(handle && handle.cy ? handle.cy.nodes().filter((/** @type {any} */ n) => n.data('kind') === 'node').length : (s.def.focus || []).length) }) })));
        sections.push({ id: 'search', title: t('graph.search'), tip: in3d() ? t('ifcxgraph.shapes.tip') : t(s.def.mode === 'whole' ? 'graph.help.whole' : s.def.mode === 'focus' ? 'graph.help.focus' : 'graph.help.overview'), content: items });
        if (modeSel) {
          modeSel.value = s.def.mode;
          sections.push({ id: 'drawing', title: t('graph.mode'), content: [modeSel, layoutSel] });
        }
        if (s.chosen.length > 1) ofChosen.push({ id: 'chosen', title: t('graph.selected.many', { n: i18n.formatNumber(s.chosen.length) }), content: h('p', { class: 'dm-small', 'data-graph-chosen': String(s.chosen.length), text: s.chosen.slice(0, 50).map(nameOf).join(', ') + (s.chosen.length > 50 ? ' …' : '') }) });
        if (s.selected) {
          const d = s.selected.data;
          const kv = /** @type {any} */ (h('dm-kv'));
          const props = graph.parseProps(d.egenskaper);
          kv.items = (s.selected.kind === 'node'
            ? [{ label: t('graph.field.id'), value: d.id }, { label: t('graph.field.label'), value: d.etikett || t('graph.nolabel') }, { label: t('common.name'), value: d.namn || '' }]
            : [{ label: t('graph.field.id'), value: s.selected.id }, { label: t('graph.field.type'), value: d.typ || t('graph.notype') }, { label: t('graph.field.source'), value: nameOf(d.source) }, { label: t('graph.field.target'), value: nameOf(d.target) }])
            // A file often keeps the name as a property too: it is said once.
            .concat(Object.entries(props).filter(([k, v]) => !(['namn', 'name'].includes(k.toLowerCase()) && String(v) === String(d.namn))).filter(([k, v]) => !(s.layers.length && k === 'bsi::ifc::prop::Name' && String(v) === String(d.namn))).map(([k, v]) => said(k, v, Object.keys(props))));
          const node = s.selected.kind === 'node';
          ofChosen.push({ id: 'selected', title: t(node ? 'graph.selected.node' : 'graph.selected.edge'), content: [kv,
            node ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('graph.focus.here'), title: t('tip.graph.focus'), icon: 'circle-dot', size: 'sm', onClick: () => { s.def.focus = [s.selected.id]; s.def.mode = 'focus'; if (in3d()) { setView('graph'); if (options.onParts) options.onParts(); return; } redraw().then(() => expandNeighbours([s.selected.id])); } })) : null] });
          if (node && s.layers.length) {
            if (!s.inherited || s.inherited.path !== s.selected.id) readInherited(s.selected.id); else ofChosen.push(D.require('ui/bearbeta/ifcx-panel').wordsSection({ layers: s.layers, opinions: s.inherited.words }), ...inheritedSections());
          }
          if (node) {
            const block = D.require('ui/kinds/comment-block');
            const fields = { id: d.id, etikett: d.etikett, namn: d.namn, egenskaper: d.egenskaper };
            ofChosen.push({ id: 'comments', title: t('comments.title'), content: block.create(ctx, ds, block.targetOf(ds, `node:${d.id}`, d.namn || d.id, (c) => fields[c]), { heading: false }) });
          }
        }
        if (s.layers.length) {
          const panel = D.require('ui/bearbeta/ifcx-panel');
          sections.push(panel.layersSection({ layers: s.layers, disagreements: s.against, busy: s.arranging, me: s.me, onArrange: arrange }), panel.againstSection({ layers: s.layers, disagreements: s.against, onNode: goTo }));
          if (s.server) sections.push(D.require('ui/bearbeta/ifcx-server').section({ state: s.server, ctx: { ui, shell }, id: s.id }));
          if (s.server) { const id = s.id; D.require('ui/bearbeta/ifcx-server').listen(id).then((read) => { if (read && slots && s.id === id) renderInspector(); }).catch(() => {}); }
          const history = D.require('ui/bearbeta/ifcx-history'); s.listed = s.listed || history.STEP;
          sections.push(history.section({ versions: s.server ? D.require('ui/bearbeta/ifcx-server').written(s.id, s.versions) : s.versions, from: s.from, me: s.me, shown: s.listed, ui, onMore: () => { s.listed += history.STEP * 5; renderInspector(); },
            onReceive: () => D.require('ui/bearbeta/ifcx-receive').take({ ui, shell }, s.id).then((got) => { if (got) D.require('ui/bearbeta/ifcx-edit-tools').remember(s.id, got.version); }).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 })),
            onOpen: (n) => history.open({ ui, shell }, { id: s.id, name: ds.name, n, onChanged: (made) => D.require('ui/bearbeta/ifcx-edit-tools').remember(s.id, made) }).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }));
        }
        if (s.info && s.info.labels && !in3d()) {
          sections.push({ id: 'labels', title: t('graph.labels'), content: h('ul', { class: 'dm-map-legend-list dm-graph-legend' }, s.info.labels.slice(0, 40).map((l) => h('li', null, h('span', { class: 'dm-graph-swatch', style: { background: colorOf(l.name) } }), h('button', { type: 'button', class: 'dm-link', text: `${l.name || t('graph.nolabel')} · ${i18n.formatNumber(l.count)}`, onclick: async () => { const nodes = await graph.nodes(s.id, { label: l.name, limit: draw.FOCUS_LIMIT }); s.def.focus = nodes.map((n) => n.id); s.def.mode = 'focus'; redraw(); } })))) });
          if (s.info.types && s.info.types.length) sections.push({ id: 'types', title: t('graph.types'), content: h('ul', { class: 'dm-map-legend-list dm-graph-legend' }, s.info.types.slice(0, 40).map((l) => h('li', null, h('span', { class: 'dm-truncate', text: `${l.name || t('graph.notype')} · ${i18n.formatNumber(l.count)}` })))) });
        }
        const order = finding ? [sections[0], ...ofChosen, ...sections.slice(1)] : [...ofChosen, ...sections];
        sight(slots.right, what.length ? [s.id, ...what] : [], () => D.require('ui/pane-sections').render(slots.right, 'pane.right.bearbeta', order.filter(Boolean)), finding ? '.dm-graph-hits' : undefined);
        if (onHit !== null && base.nowhere()) { const hit = Array.from(slots.right.querySelectorAll('[data-graph-hit]')).find((x) => x.getAttribute('data-graph-hit') === onHit); if (hit) /** @type {HTMLElement} */ (hit).focus({ preventScroll: true }); }
        // The button pressed in the layer list keeps the focus, until the person goes elsewhere.
        if (pressed) {
          const at = document.activeElement;
          if (at && !base.nowhere() && at.isConnected && !(at.closest && at.closest('[data-ifcx-key]'))) pressed = '';
          else { const one = slots.right.querySelector(`[data-ifcx-key="${pressed}"]:not([disabled])`) || slots.right.querySelector(`[data-ifcx-key="eye-${pressed.split('-')[1]}"]`); if (one) one.focus(); }
        }
      }
      /** The rest of the hits under the first, with the focus on the first of them. */
      function showAllHits() {
        s.allHits = true; renderInspector();
        const next = slots && slots.right.querySelectorAll('[data-graph-hit]')[FIRST_HITS]; if (next) /** @type {HTMLElement} */ (next).focus({ preventScroll: true });
      }
      async function doSearch() {
        const text = s.search.trim();
        if (!text) { s.hits = []; s.finding = null; renderInspector(); return; }
        const found = await graph.nodes(s.id, { search: text, limit: MOST_HITS + 1 }); s.hits = found.slice(0, MOST_HITS); s.moreHits = found.length > MOST_HITS; s.allHits = false;
        if (!s.hits.length) ui.toast.show(t('graph.search.none'), { kind: 'info' });
        // The search comes first with its hits, over what is chosen, and is what is seen.
        const moves = s.hits.length > 0 && s.finding === null && chosenNow().length > 0; s.finding = s.hits.length ? pointed() : null;
        renderInspector(); if (moves && slots) slots.right.scrollTop = 0;
      }

      return { render, destroy, setView, state: s, ensureCytoscape: draw.ensureCytoscape, ensureSigma: draw.ensureSigma, applyOp };
    }
    const hasShapes = (d) => !!(d && d.kind === 'ifcx' && d.ifcx && d.ifcx.shapes && !d.ifcx.left);
    /** The parts Bearbeta shows as tabs: the graph, and an IFC5 model's shapes. @param {any} d */
    const subViews = (d) => (hasShapes(d) ? [{ id: 'graph', label: t('bearbeta.tab.graph'), icon: 'share-2', hint: t('bearbeta.view.graph.hint') }, { id: '3d', label: t('bearbeta.tab.model'), icon: 'box', hint: t('ifcxgraph.shapes.hint') }] : null);
    return { create, subViews, ensureCytoscape: draw.ensureCytoscape, ensureSigma: draw.ensureSigma, LAYOUTS: draw.LAYOUTS };
  });
})();
