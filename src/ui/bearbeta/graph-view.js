// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Graph view in Bearbeta for graph datasets: the drawing of viz/graph-draw (overview per label, focus that grows by
 * neighbourhoods, whole graph with sigma) under a head with the title and the actions (view, layout, labels, save layout, save
 * as chart, table) and over the view bar (dm-view-bar, F146: pan, zoom, fit, choose, the rectangle in Cytoscape), the inspector (search, legend, the selected node or edge) and editing: add, change and remove nodes and
 * edges, connect two nodes, merge nodes, relabel. Every edit is a recipe step (data/graph-ops through data/recipes),
 * logged and undoable; the view redraws when the dataset changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/graph-view', ['ui/base', 'data/datasets', 'data/graph', 'viz/graph-draw', 'data/recipes', 'viz/charts', 'analysis/graph', 'ui/view-bar', 'data/graph-ops'], (base, datasets, graph, draw, recipes, charts, measures, viewBar) => {
    const { h, t, i18n, replace } = base;

    /**
     * @param {any} ctx shell context @param {{onTable: () => void, onChanged?: () => void}} options
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      const s = { id: null, def: null, selected: null, search: '', hits: [], info: null, busy: '', error: '', count: { nodes: 0, edges: 0 }, picked: [], chosen: [] };
      let ds = null; let slots = null; let handle = null; let canvasEl = null; let barEl = null; let seq = 0;

      async function load(dataset) {
        if (s.id !== dataset.id) { s.id = dataset.id; s.def = draw.defaultDef(dataset); s.selected = null; s.search = ''; s.hits = []; s.picked = []; s.error = ''; }
        ds = dataset; s.def.datasetName = dataset.name;
        // A search hit: the node with its neighbours, chosen.
        const pending = store.get().openNode;
        if (pending && pending.datasetId === dataset.id) {
          store.set({ openNode: null });
          s.def.focus = [String(pending.id)]; s.def.mode = 'focus';
          s.selected = { kind: 'node', id: String(pending.id), data: pending.data };
        }
        s.info = await graph.summary(dataset.id);
        s.count = { nodes: s.info.nodes || dataset.rowCount || 0, edges: s.info.edges || 0 };
      }
      function destroy() { seq++; if (handle) { handle.destroy(); handle = null; } canvasEl = null; barEl = null; slots = null; }

      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target */
      async function render(dataset, target) {
        slots = target;
        const my = ++seq;
        await load(dataset);
        if (my !== seq || !slots) return;
        const modeSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('graph.mode'), inline: true }));
        modeSel.options = draw.MODES.map((m) => ({ value: m, label: t('graph.mode.' + m) }));
        modeSel.value = s.def.mode;
        modeSel.addEventListener('change', () => { s.def.mode = modeSel.value; redraw(); });
        const layoutSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('graph.layout'), inline: true }));
        layoutSel.options = draw.LAYOUTS.map((l) => ({ value: l, label: t('graph.layout.' + l) }));
        layoutSel.value = s.def.layout;
        layoutSel.addEventListener('change', () => {
          const prev = s.def.layout; s.def.layout = layoutSel.value;
          relayout().then((ok) => { if (ok === false) { s.def.layout = prev; layoutSel.value = prev; } });
        });
        const labels = /** @type {any} */ (h('dm-switch', { label: t('graph.labels.show') }));
        labels.checked = s.def.labels !== false;
        labels.addEventListener('change', () => { s.def.labels = labels.checked; if (handle) handle.setLabels(labels.checked); });
        canvasEl = h('div', { class: 'dm-graph-view', 'aria-label': t('graph.view'), tabindex: '0' });
        // A click in the drawing gives it the keys of the view bar.
        canvasEl.addEventListener('pointerdown', () => { if (canvasEl && document.activeElement !== canvasEl) canvasEl.focus({ preventScroll: true }); });
        barEl = viewBar.create({ actions: {}, target: canvasEl, state: () => ({ mode: handle && handle.boxMode && handle.boxMode() ? 'box' : 'select', chosen: s.chosen.length || (s.selected ? 1 : 0) }) });
        replace(slots.center, viewBar.frame({ attrs: { 'data-graph-frame': '' }, body: canvasEl, bar: barEl,
          head: viewBar.head({ icon: 'share-2', title: dataset.name, tabs: options.tabs ? options.tabs() : null,
            badges: [t('graph.nodes.n', { n: i18n.formatNumber(s.count.nodes) }), t('graph.edges.n', { n: i18n.formatNumber(s.count.edges) }), s.info && s.info.directed === false ? { kind: 'accent', text: t('graph.undirected') } : null],
            actions: [modeSel, layoutSel, labels,
              ui.button({ label: t('selection.use'), icon: 'list-checks', title: t('selection.use.graph.hint'), onClick: async () => {
                // The nodes chosen in the drawing, else those in focus.
                const ids = s.chosen.length ? s.chosen : (s.def.focus || []);
                const made = await D.require('data/selection').setFromWhere(dataset.id, `id in (${ids.map(() => '?').join(',') || "''"})`, ids);
                ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
              } }),
              ui.button({ label: t('graph.layout.save'), icon: 'save', title: t('graph.layout.save.hint'), onClick: saveLayout }),
              ui.button({ label: t('viz.save.as.chart'), icon: 'chart-column', title: t('graph.chart.save.hint'), onClick: saveChart }),
              options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', title: t('graph.table.hint'), onClick: options.onTable })] }) }));
        renderInspector();
        await redraw();
      }
      async function redraw() {
        const my = seq;
        if (handle) { handle.destroy(); handle = null; }
        if (!canvasEl) return;
        s.error = ''; s.busy = t('common.loading'); s.chosen = []; renderInspector();
        if (barEl) barEl.actions = {};
        try {
          handle = await draw.render(canvasEl, s.def, {
            onSelect: (sel) => { s.selected = sel; renderInspector(); if (barEl) barEl.sync(); },
            onChoose: (ids) => { s.chosen = ids; if (barEl) barEl.sync(); },
            onFocus: (ids) => { s.def.focus = ids; s.def.mode = 'focus'; redraw(); },
            forceLayout: (id) => measures.layout(id, { save: false }),
          });
        } catch (err) { s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        if (my !== seq) return;
        // The view bar answers for what is drawn: Cytoscape with the rectangle, sigma without (viz/graph-draw's adapter).
        if (barEl) barEl.actions = handle ? handle.adapter || {} : {};
        // Rita kanter stays on across a new drawing (an edge added draws the graph again); the whole graph in WebGL has none.
        if (s.drawEdges) s.drawEdges = !!(handle && handle.edgeTool && handle.edgeTool.set(true, connectNodes));
        s.busy = ''; renderInspector();
      }
      /** The chosen layout on what is drawn, the whole graph included; the hierarchical one only up to FOCUS_LIMIT nodes. */
      async function relayout() {
        if (!handle) { await redraw(); return true; }
        const my = seq; const drawn = handle;
        s.busy = t('graph.layout.busy'); renderInspector();
        const ok = await drawn.runLayout(s.def.layout).catch((err) => { shell.log(String((err && err.message) || err), 'error'); return true; });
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
        await charts.save(record);
        shell.log(t('viz.saved.toast', { name: record.name }), 'ok');
        ui.toast.show(t('viz.saved.toast', { name: record.name }), { kind: 'ok', action: { label: t('map.open.visualisera'), onClick: () => { store.set({ openChartId: record.id }); shell.activate('visualisera'); } } });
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
      const propsArea = (label, props) => { const el = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: 4, label, placeholder: 'nyckel: värde' })); el.value = Object.entries(props || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'); return el; };
      /** A small form in a dialog; resolves with the values or null. */
      function formDialog(title, fields, okLabel) {
        let done = null;
        const body = h('div', { class: 'dm-stack-sm' }, fields.map((f) => f.el), h('div', { class: 'dm-row' }, ui.button({ label: okLabel, icon: 'check', variant: 'primary', onClick: () => { const out = {}; for (const f of fields) out[f.name] = f.el.value; if (done) done(out); } })));
        return ui.dialog.open({ title, help: 'grafer#redigera-grafen', body: (finish) => { done = finish; return body; }, actions: [{ label: t('common.cancel'), value: null }] }).then((v) => (v && typeof v === 'object' ? v : null));
      }
      async function addNode() {
        const v = await formDialog(t('graph.edit.addnode'), [{ name: 'id', el: field(t('graph.field.id'), '') }, { name: 'etikett', el: field(t('graph.field.label'), (s.info.labels[0] || {}).name || '') }, { name: 'namn', el: field(t('common.name'), '') }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), {}) }], t('common.add'));
        if (!v) return;
        const id = v.id.trim() || ('n' + Date.now().toString(36));
        const r = await applyOp('graph_add_node', { id, etikett: v.etikett.trim(), namn: v.namn.trim(), egenskaper: v.egenskaper });
        if (r) { s.def.focus = Array.from(new Set((s.def.focus || []).concat([id]))); s.def.mode = 'focus'; s.selected = { kind: 'node', id, data: { id, namn: v.namn.trim() || id, etikett: v.etikett.trim(), egenskaper: {} } }; }
      }
      async function editSelected() {
        const sel = s.selected; if (!sel) return;
        const props = graph.parseProps(sel.data.egenskaper);
        if (sel.kind === 'node') {
          const v = await formDialog(t('graph.edit.node'), [{ name: 'etikett', el: field(t('graph.field.label'), sel.data.etikett) }, { name: 'namn', el: field(t('common.name'), sel.data.namn) }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), props) }], t('common.save'));
          if (!v) return;
          const newProps = D.require('data/graph-ops').linesToProps(v.egenskaper);
          const removed = Object.keys(props).filter((k) => !(k in newProps));
          await applyOp('graph_set_node', { ids: [sel.id], etikett: v.etikett.trim(), namn: v.namn.trim(), egenskaper: JSON.stringify(newProps), remove: removed.join('\n') });
        } else {
          const v = await formDialog(t('graph.edit.edge'), [{ name: 'typ', el: field(t('graph.field.type'), sel.data.typ) }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), props) }], t('common.save'));
          if (!v) return;
          const newProps = D.require('data/graph-ops').linesToProps(v.egenskaper);
          const removed = Object.keys(props).filter((k) => !(k in newProps));
          await applyOp('graph_set_edge', { ids: [sel.id], typ: v.typ.trim(), egenskaper: JSON.stringify(newProps), remove: removed.join('\n') });
        }
      }
      async function deleteSelected() {
        const sel = s.selected; if (!sel) return;
        const ok = await ui.dialog.confirm(t(sel.kind === 'node' ? 'graph.edit.delete.node.confirm' : 'graph.edit.delete.edge.confirm', { name: sel.kind === 'node' ? (sel.data.namn || sel.id) : (sel.data.typ || sel.id) }), { okLabel: t('common.delete') });
        if (!ok) return;
        if (sel.kind === 'node') { await applyOp('graph_delete_nodes', { ids: [sel.id], detach: true }); s.def.focus = (s.def.focus || []).filter((id) => id !== sel.id); }
        else await applyOp('graph_delete_edges', { ids: [sel.id] });
        s.selected = null;
      }
      /** Pick the selected node as the start of a connection or a merge; the next pick completes it. */
      function pick() { if (s.selected && s.selected.kind === 'node' && !s.picked.includes(s.selected.id)) { s.picked.push(s.selected.id); renderInspector(); } }
      async function connectPicked() {
        const target = s.selected && s.selected.kind === 'node' ? s.selected.id : null;
        if (s.picked.length !== 1 || !target || target === s.picked[0]) { ui.toast.show(t('graph.edit.connect.pick'), { kind: 'info' }); return; }
        if (await connectNodes(s.picked[0], target)) s.picked = [];
      }
      /** An edge from one node to another: its type and properties asked for, then the step graph_add_edge. */
      async function connectNodes(source, target) {
        const v = await formDialog(t('graph.edit.connect'), [{ name: 'typ', el: field(t('graph.field.type'), (s.info.types[0] || {}).name || '') }, { name: 'egenskaper', el: propsArea(t('graph.field.props'), {}) }], t('common.add'));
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
          row.appendChild(ui.button({ label: t('graph.dupes.merge'), size: 'sm', onClick: async () => {
            await applyOp('graph_merge_nodes', { ids: g.ids.slice(1), into: g.ids[0] });
            row.remove();
          } }));
          return row;
        }));
        await ui.dialog.open({ title: t('graph.dupes'), body, size: 'lg', actions: [{ label: t('common.close'), value: true }] });
      }
      async function mergePicked() {
        const target = s.selected && s.selected.kind === 'node' ? s.selected.id : null;
        const others = s.picked.filter((id) => id !== target);
        if (!target || !others.length) { ui.toast.show(t('graph.edit.merge.pick'), { kind: 'info' }); return; }
        const ok = await ui.dialog.confirm(t('graph.edit.merge.confirm', { n: i18n.formatNumber(others.length), name: s.selected.data.namn || target }), { okLabel: t('graph.edit.merge') });
        if (!ok) return;
        await applyOp('graph_merge_nodes', { ids: others, into: target });
        s.def.focus = (s.def.focus || []).filter((id) => !others.includes(id));
        s.picked = [];
      }

      // ---- inspector ------------------------------------------------------------------------------------------------
      function renderInspector() {
        if (!slots) return;
        const items = [];
        if (s.busy) items.push(h('dm-progress', { indeterminate: true, label: s.busy }));
        if (s.error) items.push(h('p', { class: 'dm-error dm-small', text: s.error }));
        const search = /** @type {any} */ (h('dm-input', { label: t('graph.search'), placeholder: t('graph.search.placeholder') }));
        search.value = s.search;
        search.addEventListener('input', () => { s.search = search.value; });
        search.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') doSearch(); });
        items.push(h('h4', { text: t('graph.search') }), h('div', { class: 'dm-row' }, search, ui.button({ label: t('common.search'), icon: 'search', size: 'sm', onClick: doSearch })));
        const colorOf = (label) => (handle ? handle.colors.of(label) : '#999');
        if (s.hits.length) items.push(h('div', { class: 'dm-list dm-graph-hits' }, s.hits.slice(0, 50).map((n) => h('button', { type: 'button', class: 'dm-list-item', onclick: () => { s.def.focus = [n.id]; s.def.mode = 'focus'; s.selected = { kind: 'node', id: n.id, data: { id: n.id, namn: n.name, etikett: n.label, egenskaper: n.properties } }; redraw(); } }, h('span', { class: 'dm-graph-swatch', style: { background: colorOf(n.label) } }), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: n.name || n.id }), h('span', { class: 'dm-list-sub dm-truncate', text: n.label || t('graph.nolabel') }))))));
        if (s.def.mode === 'focus') items.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('graph.focus.expand'), icon: 'plus', size: 'sm', disabled: !(s.def.focus || []).length, title: t('graph.focus.expand.hint'), onClick: () => expandNeighbours(s.selected && s.selected.kind === 'node' ? [s.selected.id] : (s.def.focus || []).slice(0, 50)) }), ui.button({ label: t('graph.focus.clear'), icon: 'x', size: 'sm', onClick: () => { s.def.focus = []; s.def.mode = 'overview'; redraw(); } }), h('span', { class: 'dm-help dm-xs', text: t('graph.focus.n', { n: i18n.formatNumber((s.def.focus || []).length) }) })));
        // Editing: add a node always; change, remove, connect and merge from the selection.
        items.push(h('h4', { text: t('graph.edit.title') }), h('div', { class: 'dm-row-wrap dm-graph-edit' },
          ui.button({ label: t('graph.edit.addnode'), icon: 'plus', size: 'sm', onClick: addNode }),
          ui.button({ label: t('graph.dupes'), icon: 'copy', size: 'sm', title: t('graph.dupes.hint'), onClick: () => findDuplicates().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }),
          ui.button({ label: t('common.edit'), icon: 'pencil', size: 'sm', disabled: !s.selected, onClick: editSelected }),
          ui.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'danger', disabled: !s.selected, onClick: deleteSelected }),
          ui.button({ label: t('graph.edit.pick'), icon: 'circle-dot', size: 'sm', disabled: !(s.selected && s.selected.kind === 'node'), title: t('graph.edit.pick.hint'), onClick: pick }),
          ui.button({ label: t('graph.edit.connect'), icon: 'git-branch', size: 'sm', disabled: s.picked.length !== 1 || !(s.selected && s.selected.kind === 'node'), title: t('graph.edit.connect.hint'), onClick: connectPicked }),
          ui.button({ label: t('graph.edit.draw'), icon: 'pencil', size: 'sm', 'aria-pressed': s.drawEdges ? 'true' : 'false', disabled: !(handle && handle.cy), title: t('graph.edit.draw.hint'), 'data-graph-draw': '', onClick: toggleDraw }),
          ui.button({ label: t('graph.edit.merge'), icon: 'layers', size: 'sm', disabled: !s.picked.length || !(s.selected && s.selected.kind === 'node'), title: t('graph.edit.merge.hint'), onClick: mergePicked })));
        if (s.picked.length) items.push(h('p', { class: 'dm-help dm-xs', text: t('graph.edit.picked', { ids: s.picked.join(', ') }) }));
        if (s.selected) {
          const d = s.selected.data;
          const kv = /** @type {any} */ (h('dm-kv'));
          const props = graph.parseProps(d.egenskaper);
          kv.items = (s.selected.kind === 'node'
            ? [{ label: t('graph.field.id'), value: d.id }, { label: t('graph.field.label'), value: d.etikett || t('graph.nolabel') }, { label: t('common.name'), value: d.namn || '' }]
            : [{ label: t('graph.field.id'), value: s.selected.id }, { label: t('graph.field.type'), value: d.typ || t('graph.notype') }, { label: t('graph.field.source'), value: d.source }, { label: t('graph.field.target'), value: d.target }])
            .concat(Object.entries(props).map(([k, v]) => ({ label: k, value: typeof v === 'object' ? JSON.stringify(v) : String(v) })));
          items.push(h('h4', { text: t(s.selected.kind === 'node' ? 'graph.selected.node' : 'graph.selected.edge') }), kv);
          if (s.selected.kind === 'node') {
            const block = D.require('ui/kinds/comment-block');
            const fields = { id: d.id, etikett: d.etikett, namn: d.namn, egenskaper: d.egenskaper };
            items.push(block.create(ctx, ds, block.targetOf(ds, `node:${d.id}`, d.namn || d.id, (c) => fields[c])));
          }
          if (s.selected.kind === 'node') items.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('graph.focus.here'), icon: 'circle-dot', size: 'sm', onClick: () => { s.def.focus = [s.selected.id]; s.def.mode = 'focus'; redraw().then(() => expandNeighbours([s.selected.id])); } })));
        }
        if (s.info && s.info.labels) {
          items.push(h('h4', { text: t('graph.labels') }), h('ul', { class: 'dm-map-legend-list dm-graph-legend' }, s.info.labels.slice(0, 40).map((l) => h('li', null, h('span', { class: 'dm-graph-swatch', style: { background: colorOf(l.name) } }), h('button', { type: 'button', class: 'dm-link', text: `${l.name || t('graph.nolabel')} · ${i18n.formatNumber(l.count)}`, onclick: async () => { const nodes = await graph.nodes(s.id, { label: l.name, limit: draw.FOCUS_LIMIT }); s.def.focus = nodes.map((n) => n.id); s.def.mode = 'focus'; redraw(); } })))));
          if (s.info.types && s.info.types.length) items.push(h('h4', { text: t('graph.types') }), h('ul', { class: 'dm-map-legend-list dm-graph-legend' }, s.info.types.slice(0, 40).map((l) => h('li', null, h('span', { class: 'dm-truncate', text: `${l.name || t('graph.notype')} · ${i18n.formatNumber(l.count)}` })))));
        }
        items.push(h('p', { class: 'dm-help dm-xs', text: t(s.def.mode === 'whole' ? 'graph.help.whole' : s.def.mode === 'focus' ? 'graph.help.focus' : 'graph.help.overview') }));
        replace(slots.right, h('div', { class: 'dm-inspector dm-stack' }, items));
      }
      async function doSearch() {
        const text = s.search.trim();
        if (!text) { s.hits = []; renderInspector(); return; }
        s.hits = await graph.nodes(s.id, { search: text, limit: 50 });
        if (!s.hits.length) ui.toast.show(t('graph.search.none'), { kind: 'info' });
        renderInspector();
      }

      return { render, destroy, state: s, ensureCytoscape: draw.ensureCytoscape, ensureSigma: draw.ensureSigma, applyOp };
    }
    return { create, ensureCytoscape: draw.ensureCytoscape, ensureSigma: draw.ensureSigma, LAYOUTS: draw.LAYOUTS };
  });
})();
