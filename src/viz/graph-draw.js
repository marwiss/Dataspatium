// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Drawing of graph datasets, shared by the graph view in Bearbeta and graph charts in Visualisera, dashboards and
 * Publicera. A definition `def` says what to draw: {datasetId, mode: 'overview'|'focus'|'whole', focus: [node ids],
 * layout: 'fcose'|'dagre'|'grid'|'circle'|'concentric', labels: true, height}. The overview groups nodes by label
 * (Cytoscape with expand-collapse) up to data/graph.MAX_VIEW elements, otherwise one node per label with edge counts;
 * the focus draws a subgraph that grows by neighbourhoods; the whole graph is drawn with sigma (WebGL) in the chosen
 * layout, the force layout kept in `_layout` and reused. Export draws an SVG from positions (own writer: cytoscape-svg is GPL), headless when
 * needed. The libraries are vendored classic scripts (MIT) loaded on first use.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/graph-draw', ['data/graph', 'data/datasets', 'viz/export', 'viz/forceatlas2'], (graph, datasets, vizExport, fa2) => {
    const CY_SCRIPTS = ['vendor/cytoscape/cytoscape.min.js', 'vendor/layout-base/layout-base.js', 'vendor/cose-base/cose-base.js', 'vendor/cytoscape-fcose/cytoscape-fcose.js', 'vendor/cytoscape-dagre/cytoscape-dagre.js', 'vendor/cytoscape-expand-collapse/cytoscape-expand-collapse.js'];
    const SIGMA_SCRIPTS = ['vendor/graphology/graphology.umd.min.js', 'vendor/sigma/sigma.min.js'];
    const LAYOUTS = ['fcose', 'forceatlas2', 'dagre', 'grid', 'circle', 'concentric'];
    const MODES = ['overview', 'focus', 'whole'];
    const FOCUS_LIMIT = 2000;
    /** The most nodes that the whole graph is drawn with dots large enough to have their names. */
    const NAMED = 200;
    let cyLoading = null; let sigmaLoading = null;
    const t = (k, p) => D.t(k, p);
    const fmt = (n) => D.require('ui/i18n').formatNumber(n);
    /** The length of the camera's moves in ms: none when the person asks for less motion. */
    const motion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200; } catch (_e) { return 200; } };

    /** Load the Cytoscape scripts in order and register the extensions once. */
    function ensureCytoscape() {
      if (globalThis.cytoscape && globalThis.cytoscape.__dmReady) return Promise.resolve(globalThis.cytoscape);
      if (!cyLoading) {
        cyLoading = CY_SCRIPTS.reduce((p, path) => p.then(() => D.assets.loadVendorScript(path)), Promise.resolve()).then(() => {
          const cy = globalThis.cytoscape;
          if (!cy) throw new Error(t('graph.err.load'));
          if (globalThis.cytoscapeFcose) cy.use(globalThis.cytoscapeFcose);
          if (globalThis.cytoscapeDagre) cy.use(globalThis.cytoscapeDagre);
          if (globalThis.cytoscapeExpandCollapse) cy.use(globalThis.cytoscapeExpandCollapse);
          // ForceAtlas2 is the app's own (viz/forceatlas2), registered as a layout of its own.
          fa2.register(cy);
          cy.__dmReady = true;
          return cy;
        }).catch((err) => { cyLoading = null; throw err; });
      }
      return cyLoading;
    }
    function ensureSigma() {
      if (globalThis.Sigma && globalThis.graphology) return Promise.resolve(true);
      if (!sigmaLoading) sigmaLoading = SIGMA_SCRIPTS.reduce((p, path) => p.then(() => D.assets.loadVendorScript(path)), Promise.resolve()).then(() => { if (!globalThis.Sigma || !globalThis.graphology) throw new Error(t('graph.err.load')); return true; }).catch((err) => { sigmaLoading = null; throw err; });
      return sigmaLoading;
    }
    /** The app's categorical palette from the design tokens. */
    function palette() {
      const cs = getComputedStyle(document.documentElement); const out = [];
      for (let i = 1; i <= 12; i++) { const v = cs.getPropertyValue(`--dm-cat-${i}`).trim(); if (!v) break; out.push(v); }
      return out.length ? out : ['#0072b2', '#e69f00', '#009e73', '#d55e00', '#56b4e9', '#cc79a7', '#f0e442', '#999999'];
    }
    /** A design token as the drawing needs it: a picture that is saved is drawn on paper (viz/theme). */
    const token = (/** @type {string} */ name, /** @type {string} */ fallback) => (D.has('viz/theme') ? D.require('viz/theme').token(name, fallback) : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);
    /** An edge's colour: the line that keeps 3:1 against every surface in both themes; the plain border could not be seen in the dark one (P-939). */
    const edgeColor = () => token('--dm-border-input', '#7a8494');
    /** A colour map label → colour, in the order of the summary's labels (largest first). */
    function colorMap(info) {
      const map = new Map(); const p = palette();
      for (const l of (info && info.labels) || []) { const key = l.name || ''; if (!map.has(key)) map.set(key, p[map.size % p.length]); }
      return { colors: map, of: (label) => { const key = label || ''; if (!map.has(key)) map.set(key, p[map.size % p.length]); return map.get(key); } };
    }
    /** A drawing's names, lines and edges in the theme's own colours, also when the theme is changed while it is shown. @returns {() => void} stops it */
    function followTheme(h, colors, directed) {
      return D.require('ui/theme').onChange(() => {
        if (h.cy) h.cy.style(styleSheet(colors, h.labels, directed));
        if (h.sigma) { const line = edgeColor(); h.sigma.getGraph().updateEachEdgeAttributes((_id, a) => { a.color = line; return a; }, { attributes: ['color'] }); h.sigma.setSetting('labelColor', { color: token('--dm-text', '#222') }); }
      });
    }
    /** Default definition for a graph dataset. */
    function defaultDef(dataset) {
      return { datasetId: dataset.id, datasetName: dataset.name, mode: 'overview', layout: 'fcose', labels: true, focus: [], height: null };
    }

    /** The node chosen when the view changes to the focus comes along into it, beside those already there. @param {any} def @param {any} selected */
    function keepChoice(def, selected) {
      if (def.mode === 'focus' && selected && selected.kind === 'node' && !(def.focus || []).map(String).includes(String(selected.id))) def.focus = (def.focus || []).concat([String(selected.id)]);
    }
    /** Whether what is chosen still stands in the drawing: a focus has only its own nodes. @param {any} def @param {any} selected */
    const keepsChoice = (def, selected) => !selected || def.mode !== 'focus' || (selected.kind === 'node' ? (def.focus || []).map(String).includes(String(selected.id)) : (def.focus || []).length > 1);
    /** The node under the pointer in the whole graph: its name on a plate in the theme's own surface (sigma's is always white). */
    function nodeUnderPointer(context, data, settings) {
      const size = settings.labelSize; const pad = 3; const r = data.size + pad;
      context.font = `${settings.labelWeight} ${size}px ${settings.labelFont}`;
      context.fillStyle = token('--dm-surface', '#fff'); context.strokeStyle = token('--dm-accent', '#0072b2'); context.lineWidth = 1.5;
      context.beginPath();
      if (typeof data.label === 'string' && data.label) context.rect(data.x, data.y - size / 2 - pad, r + context.measureText(data.label).width + 2 * pad, size + 2 * pad);
      context.fill();
      context.beginPath(); context.arc(data.x, data.y, r, 0, Math.PI * 2); context.fill(); context.stroke();
      settings.defaultDrawNodeLabel(context, data, settings);
    }
    const nodeEl = (n) => ({ data: { id: n.id, namn: n.name || n.id, etikett: n.label || '', egenskaper: n.properties, kind: 'node' } });
    const edgeEl = (e) => ({ data: { id: 'e:' + e.id, source: e.source, target: e.target, typ: e.type || '', egenskaper: e.properties, kind: 'edge' } });
    function styleSheet(colors, labels, directed) {
      const text = token('--dm-text', '#222'); const border = token('--dm-border', '#999'); const surface = token('--dm-surface', '#fff'); const accent = token('--dm-accent', '#0072b2');
      const groupStyle = { 'shape': 'round-rectangle', 'width': 'label', 'height': 34, 'padding': '10px', 'background-color': (ele) => colors.of(ele.data('etikett')), 'background-opacity': 0.9, 'color': surface, 'label': 'data(namn)', 'text-valign': 'center', 'text-background-opacity': 0, 'font-size': 12, 'font-weight': 600, 'border-width': 0, 'min-zoomed-font-size': 0 };
      return [
        { selector: 'node', style: { 'background-color': (ele) => colors.of(ele.data('etikett')), 'label': labels ? 'data(namn)' : '', 'font-size': 10, 'color': text, 'text-wrap': 'ellipsis', 'text-max-width': '120px', 'text-valign': 'bottom', 'text-margin-y': 4, 'text-background-color': surface, 'text-background-opacity': 0.8, 'text-background-padding': '1px', 'width': 22, 'height': 22, 'border-width': 1, 'border-color': border, 'min-zoomed-font-size': 8 } },
        { selector: 'node:parent', style: { 'background-opacity': 0.08, 'background-color': (ele) => colors.of(ele.data('etikett')), 'border-color': (ele) => colors.of(ele.data('etikett')), 'border-width': 1.5, 'label': 'data(namn)', 'text-valign': 'top', 'font-weight': 600, 'font-size': 12 } },
        { selector: 'node.cy-expand-collapse-collapsed-node', style: groupStyle },
        { selector: 'node.dm-group', style: groupStyle },
        { selector: 'edge', style: { 'width': (ele) => Math.min(8, 1 + Math.log2(1 + (Number(ele.data('antal')) || 1))), 'line-color': edgeColor(), 'target-arrow-color': edgeColor(), 'target-arrow-shape': directed === false ? 'none' : 'triangle', 'arrow-scale': 0.8, 'curve-style': 'bezier', 'label': labels ? 'data(typ)' : '', 'font-size': 8, 'color': text, 'text-rotation': 'autorotate', 'text-background-color': surface, 'text-background-opacity': 0.8, 'text-background-padding': '1px', 'min-zoomed-font-size': 9 } },
        { selector: ':selected', style: { 'border-width': 3, 'border-color': accent, 'line-color': accent, 'target-arrow-color': accent } },
        // The edge being drawn with the mouse: a dashed line to a point under the pointer.
        { selector: '.dm-ghost', style: { 'width': 4, 'height': 4, 'label': '', 'line-style': 'dashed', 'line-color': accent, 'target-arrow-color': accent, 'background-color': accent, 'border-width': 0, 'opacity': 0.8 } },
      ];
    }
    function layoutOptions(name) {
      if (name === 'fcose') return { name: 'fcose', quality: 'default', animate: false, randomize: true, nodeRepulsion: 6000, idealEdgeLength: 70, nodeSeparation: 100 };
      if (name === 'dagre') return { name: 'dagre', rankDir: 'TB', nodeSep: 30, rankSep: 60, animate: false };
      if (name === 'forceatlas2') return { name: 'forceatlas2', animate: false, fit: false };
      return { name: LAYOUTS.includes(name) ? name : 'grid', animate: false, avoidOverlap: true, minNodeSpacing: 40, spacingFactor: name === 'concentric' ? 1.2 : undefined, padding: 20 };
    }
    /** Deterministic placement for a node without a cached position: labels on a ring, members in a disc. */
    function ringPlacer(labels, counts) {
      const perLabel = new Map(); const R = 100 + 60 * Math.sqrt(labels.length);
      return (label) => { const li = labels.indexOf(label); const k = perLabel.get(label) || 0; perLabel.set(label, k + 1); const total = counts.get(label) || 1; const r = 10 + 4 * Math.sqrt(total); const ang = (2 * Math.PI * li) / Math.max(1, labels.length); const a2 = k * 2.399963; const rr = r * Math.sqrt(k / Math.max(1, total)); return [R * Math.cos(ang) + rr * Math.cos(a2), R * Math.sin(ang) + rr * Math.sin(a2)]; };
    }
    /** The ring placement of a whole graph, Map id → [x, y]. */
    function ringPositions(g) {
      const labels = Array.from(new Set(g.nodes.map((n) => n.label || ''))); const counts = new Map();
      for (const n of g.nodes) counts.set(n.label || '', (counts.get(n.label || '') || 0) + 1);
      const place = ringPlacer(labels, counts);
      return new Map(g.nodes.map((n) => [n.id, place(n.label || '')]));
    }
    /** True when saved positions are only the ring placement that earlier versions kept on drawing the whole graph, not a layout. */
    function isRingPlacement(g, saved) {
      if (!g.nodes.length) return false;
      const ring = ringPositions(g);
      return g.nodes.every((n) => { const p = saved.get(n.id); const q = ring.get(n.id); return !!p && Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6; });
    }
    /** Grid, circle and concentric by formula for graphs too large for Cytoscape; nodes in label order, the concentric by degree. */
    function formulaPositions(g, name) {
      const out = new Map(); const gap = 30; const n = g.nodes.length;
      if (name === 'grid' || name === 'circle') {
        const order = g.nodes.slice().sort((a, b) => String(a.label || '').localeCompare(String(b.label || '')));
        const cols = Math.ceil(Math.sqrt(n)); const r = (n * gap) / (2 * Math.PI);
        order.forEach((node, i) => out.set(node.id, name === 'grid' ? [(i % cols) * gap, Math.floor(i / cols) * gap] : [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]));
        return out;
      }
      const degree = new Map();
      for (const e of g.edges) { degree.set(e.source, (degree.get(e.source) || 0) + 1); degree.set(e.target, (degree.get(e.target) || 0) + 1); }
      const order = g.nodes.map((node) => node.id).sort((a, b) => (degree.get(b) || 0) - (degree.get(a) || 0));
      let ring = 0; let k = 0; let room = 1;
      for (const id of order) {
        if (k >= room) { ring++; k = 0; room = Math.floor(2 * Math.PI * ring); }
        const a = (2 * Math.PI * k) / room; out.set(id, [ring * gap * Math.cos(a), ring * gap * Math.sin(a)]); k++;
      }
      return out;
    }
    /**
     * Positions of a whole graph for a layout, Map id → [x, y]: Cytoscape headless up to FOCUS_LIMIT nodes, as in the focus; beyond that grid,
     * circle and concentric by formula, the force layout through `force` (the worker in analysis/graph), and null where the layout cannot be
     * drawn at that size (the hierarchical one, or the force layout without a worker).
     * @param {{nodes: any[], edges: any[]}} g @param {string} name @param {(() => Promise<Array<[string, number, number]>>)|null} force
     */
    async function wholePositions(g, name, force) {
      if (g.nodes.length <= FOCUS_LIMIT) {
        await ensureCytoscape();
        const ids = new Set(g.nodes.map((n) => n.id));
        const cy = globalThis.cytoscape({ headless: true, styleEnabled: true, elements: g.nodes.map(nodeEl).concat(g.edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map(edgeEl)) });
        try {
          try { cy.layout(layoutOptions(name)).run(); } catch (_e) { cy.layout({ name: 'grid', animate: false }).run(); }
          const out = new Map(); cy.nodes().forEach((n) => { out.set(n.id(), [n.position('x'), n.position('y')]); });
          return out;
        } finally { cy.destroy(); }
      }
      if (name === 'fcose' || name === 'forceatlas2') return force ? new Map((await force()).map((p) => [String(p[0]), [p[1], p[2]]])) : null;
      if (name === 'dagre') return null;
      return formulaPositions(g, name);
    }

    /**
     * Draw a graph definition into a container. Returns a handle with the drawing, legend and export functions, and `adapter`, the
     * callbacks of dm-view-bar for what is drawn (`onChoose` hears the nodes chosen by a click or the rectangle).
     * @param {HTMLElement} container @param {any} def
     * `forceLayout` computes the force layout of a whole graph larger than FOCUS_LIMIT nodes off the main thread (analysis/graph).
     * @param {{onSelect?: (sel: any) => void, onFocus?: (ids: string[]) => void, onBusy?: (busy: boolean) => void, onChoose?: (ids: string[]) => void, forceLayout?: (datasetId: string) => Promise<Array<[string, number, number]>>}} [options]
     */
    async function render(container, def, options = {}) {
      const info = await graph.summary(def.datasetId);
      const meta = await datasets.get(def.datasetId);
      const colors = colorMap(info);
      const directed = info.directed !== false;
      const h = { mode: def.mode || 'overview', cy: null, ec: null, sigma: null, info, legend: (info.labels || []).map((l) => ({ label: l.name || '', color: colors.of(l.name), count: l.count })), colors, labels: def.labels !== false, graphData: null, destroyed: false };
      const unTheme = followTheme(h, colors, directed);
      container.replaceChildren();
      const select = (sel) => { if (options.onSelect) options.onSelect(sel); };
      // Drawing edges with the mouse (Bearbeta's Rita kanter): press on a node, drag to another and let go; `onEdge` gets the two
      // ids, and the person says the type. Nodes stand still and the view does not pan while it is on.
      const tool = { on: false, onEdge: null, source: null };
      const ghostOff = () => { if (h.cy && !h.cy.destroyed()) h.cy.remove('#dm-ghost, #dm-ghost-edge'); };
      h.edgeTool = {
        /** @param {boolean} on @param {((source: string, target: string) => void)|null} [onEdge] */
        set(on, onEdge) {
          tool.on = !!on && !!h.cy; tool.onEdge = onEdge || null; tool.source = null; ghostOff();
          if (h.cy) { h.cy.autoungrabify(tool.on); h.cy.userPanningEnabled(!tool.on); }
          container.classList.toggle('dm-graph-drawing', tool.on);
          return tool.on;
        },
        active: () => tool.on,
        /** Begin at a node. @param {string} id @param {{x: number, y: number}} [pos] */
        start(id, pos) {
          if (!tool.on || !h.cy) return false;
          const n = h.cy.getElementById(id);
          if (n.empty() || n.isParent() || n.data('kind') !== 'node') return false;
          ghostOff(); tool.source = id;
          h.cy.add([{ group: 'nodes', data: { id: 'dm-ghost', kind: 'ghost' }, position: Object.assign({}, pos || n.position()), classes: 'dm-ghost' }, { group: 'edges', data: { id: 'dm-ghost-edge', source: id, target: 'dm-ghost', kind: 'ghost' }, classes: 'dm-ghost' }]);
          return true;
        },
        /** Follow the pointer. @param {{x: number, y: number}} pos */
        move(pos) { if (tool.source && h.cy) h.cy.getElementById('dm-ghost').position(Object.assign({}, pos)); },
        /** End at a node (or nowhere): true when an edge was asked for. @param {string|null} id */
        end(id) {
          const source = tool.source; tool.source = null; ghostOff();
          if (!source || !id || id === source || id === 'dm-ghost' || !h.cy || h.cy.getElementById(id).data('kind') !== 'node') return false;
          if (tool.onEdge) tool.onEdge(source, id);
          return true;
        },
      };
      /** The drawn node under a point of the model, the uppermost, or null. */
      const nodeAt = (p) => {
        const hit = h.cy.nodes().filter((n) => n.data('kind') === 'node' && !n.isParent() && (() => { const b = n.boundingBox(); return p.x >= b.x1 && p.x <= b.x2 && p.y >= b.y1 && p.y <= b.y2; })());
        return hit.length ? hit[hit.length - 1].id() : null;
      };
      async function mountCy(elements) {
        await ensureCytoscape();
        if (h.destroyed) return null;
        container.replaceChildren();
        h.cy = globalThis.cytoscape({ container, elements, style: styleSheet(colors, def.labels !== false, directed), wheelSensitivity: 0.3, minZoom: 0.05, maxZoom: 6 });
        h.cy.on('tap', 'node, edge', (ev) => { const d = ev.target.data(); if (d.kind === 'node' || d.kind === 'edge') select({ kind: d.kind, id: d.kind === 'edge' ? String(d.id).slice(2) : d.id, data: d }); });
        h.cy.on('tap', (ev) => { if (ev.target === h.cy) select(null); });
        h.cy.on('tapstart', 'node', (ev) => { if (tool.on) h.edgeTool.start(ev.target.id(), ev.position); });
        h.cy.on('tapdrag', (ev) => { if (tool.on) h.edgeTool.move(ev.position); });
        h.cy.on('tapend', (ev) => { if (tool.on && tool.source) h.edgeTool.end(nodeAt(ev.position)); });
        return h.cy;
      }
      const fitAll = () => fitWhole(h.cy);
      async function runLayout(name) {
        if (!h.cy) return;
        const cached = await graph.layoutGet(def.datasetId).catch(() => new Map());
        const movable = h.cy.nodes().filter((n) => !n.isParent());
        let used = 0;
        if ((name || def.layout) === 'fcose' && cached.size) movable.forEach((n) => { const p = cached.get(n.id()); if (p) { n.position({ x: p[0], y: p[1] }); used++; } });
        if (used && used === movable.length) { fitAll(); return; }
        try { h.cy.layout(layoutOptions(name || def.layout)).run(); } catch (_e) { h.cy.layout({ name: 'grid', animate: false }).run(); }
        fitAll();
      }
      /**
       * The nodes where the drawing before had them (`options.places`), so that a change does not throw the picture about: only in a
       * force layout, whose places are random, and when half of the nodes were drawn. New ones start beside a neighbour, or to the
       * right of the rest. @returns {boolean} whether the places were taken
       */
      function keepPlaces() {
        const places = options.places; const layout = def.layout || 'fcose';
        if (!places || !places.size || (layout !== 'fcose' && layout !== 'forceatlas2')) return false;
        const nodes = h.cy.nodes().filter((n) => !n.isParent()); const known = nodes.filter((n) => places.has(n.id())); const fresh = nodes.filter((n) => !places.has(n.id()));
        if (!known.length || known.length < nodes.length / 2) return false;
        known.forEach((n) => { const p = places.get(n.id()); n.position({ x: p[0], y: p[1] }); });
        const box = known.boundingBox(); let bound = 0;
        const taken = known.map((n) => Object.assign({}, n.position()));
        /** The place around a node that is the farthest from the others. @param {{x: number, y: number}} p */
        const freeBeside = (p) => {
          const tries = Array.from({ length: 12 }, (_, i) => ({ x: p.x + 80 * Math.cos(i * Math.PI / 6), y: p.y + 80 * Math.sin(i * Math.PI / 6) }));
          const room = (a) => Math.min(...taken.map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
          const at = tries.reduce((best, a) => (room(a) > room(best) + 1e-6 ? a : best)); taken.push(at); return at;
        };
        fresh.forEach((n, i) => {
          const near = n.neighborhood('node').filter((x) => places.has(x.id()));
          if (near.length) { bound++; n.position(freeBeside(near[0].position())); } else n.position({ x: box.x2 + 60, y: box.y1 + 70 * i });
        });
        // Several that hang together with the rest are spread from where they stand.
        if (bound > 1) h.cy.layout(Object.assign(layoutOptions(layout), { randomize: false })).run();
        return true;
      }
      async function drawOverview() {
        const small = (info.nodes || 0) + (info.edges || 0) <= graph.MAX_VIEW;
        if (small) {
          const g = await graph.whole(def.datasetId); h.graphData = g;
          const labels = Array.from(new Set(g.nodes.map((n) => n.label || '')));
          const elements = labels.map((l) => ({ data: { id: 'grp:' + l, namn: `${l || t('graph.nolabel')} (${fmt(g.nodes.filter((n) => (n.label || '') === l).length)})`, etikett: l, kind: 'group' } }))
            .concat(g.nodes.map((n) => { const el = nodeEl(n); el.data.parent = 'grp:' + (n.label || ''); return el; }))
            .concat(g.edges.map(edgeEl));
          await mountCy(elements);
          if (!h.cy) return;
          // The extension lays out again a moment after a collapse or an expand (setTimeout 0): by then the view may be gone, and a
          // layout on a destroyed core throws from inside cytoscape (seen in Firefox when the person leaves the graph at once).
          const rearrange = () => { if (h.destroyed || !h.cy || h.cy.destroyed()) return; h.cy.layout(layoutOptions(def.layout)).run(); fitWhole(h.cy); };
          h.ec = h.cy.expandCollapse({ layoutBy: rearrange, fisheye: false, animate: false, undoable: false, cueEnabled: false, groupEdgesOfSameTypeOnCollapse: true, allowNestedEdgeCollapse: false, zIndex: 999 });
          const folds = labels.length > 1 || g.nodes.length > 60;
          if (folds || !keepPlaces()) h.cy.layout(layoutOptions(def.layout)).run();
          if (folds) h.ec.collapseAll();
          h.cy.on('dbltap', 'node', (ev) => { const n = ev.target; if (h.ec.isCollapsible(n)) h.ec.collapse(n); else if (h.ec.isExpandable(n)) h.ec.expand(n); });
          fitWhole(h.cy);
          return;
        }
        const handle = await datasets.ensureOpen(def.datasetId);
        const res = await handle.engine.exec("select coalesce(a.etikett, '') as fran, coalesce(b.etikett, '') as till, count(*) as antal from _edges e join data a on a.id = e.kalla join data b on b.id = e.mal group by 1, 2 order by antal desc limit 400");
        const pairs = res[0] ? res[0].values : [];
        const elements = (info.labels || []).map((l) => ({ data: { id: 'grp:' + (l.name || ''), namn: `${l.name || t('graph.nolabel')} (${fmt(l.count)})`, etikett: l.name || '', kind: 'label', count: l.count }, classes: 'dm-group' }))
          .concat(pairs.map((p, i) => ({ data: { id: 'pe:' + i, source: 'grp:' + p[0], target: 'grp:' + p[1], typ: fmt(p[2]), antal: p[2], kind: 'pair' } })));
        await mountCy(elements);
        if (!h.cy) return;
        h.cy.on('dbltap', 'node', async (ev) => { const label = ev.target.data('etikett'); const nodes = await graph.nodes(def.datasetId, { label, limit: FOCUS_LIMIT }); if (options.onFocus) options.onFocus(nodes.map((n) => n.id)); });
        h.cy.layout({ name: 'circle', animate: false, padding: 30 }).run();
        fitWhole(h.cy);
      }
      async function drawFocus() {
        const ids = (def.focus || []).slice(0, FOCUS_LIMIT);
        if (!ids.length) { container.replaceChildren(Object.assign(document.createElement('div'), { className: 'dm-graph-empty', textContent: t('graph.focus.empty') })); return; }
        const sub = await graph.subgraph(def.datasetId, ids); h.graphData = sub;
        await mountCy(sub.nodes.map(nodeEl).concat(sub.edges.map(edgeEl)));
        if (!h.cy) return;
        h.cy.on('dbltap', 'node', (ev) => h.expandNeighbours([ev.target.id()]));
        if (keepPlaces()) fitAll(); else await runLayout();
      }
      /**
       * The whole graph's positions for a layout, as the focus does it: the force layout from the saved positions when every node has one,
       * computed and saved otherwise; the other layouts computed. Null when the layout cannot be drawn at this size, or when it would need the
       * worker and `quick` asks for an answer at once.
       */
      async function wholeLayout(name, quick = false) {
        const g = h.graphData;
        const saved = await graph.layoutGet(def.datasetId).catch(() => new Map());
        if (name === 'fcose' && g.nodes.every((n) => saved.has(n.id)) && !isRingPlacement(g, saved)) return saved;
        if (quick && name === 'fcose' && g.nodes.length > FOCUS_LIMIT) return null;
        const out = await wholePositions(g, name, options.forceLayout ? () => options.forceLayout(def.datasetId) : null);
        if (out && name === 'fcose' && !h.destroyed) await graph.layoutSet(def.datasetId, Array.from(out, ([id, p]) => [id, p[0], p[1]])).catch(() => {});
        return out;
      }
      async function drawWhole() {
        await ensureSigma();
        if (h.destroyed) return;
        container.replaceChildren();
        const g = await graph.whole(def.datasetId); h.graphData = g;
        // A large graph is drawn at once in the ring or its saved places, and its force layout follows from the worker.
        let positions = await wholeLayout(def.layout || 'fcose', true);
        if (h.destroyed) return;
        const later = !positions && (def.layout || 'fcose') === 'fcose' && !!options.forceLayout;
        if (!positions) { const saved = await graph.layoutGet(def.datasetId).catch(() => new Map()); const ring = ringPositions(g); positions = new Map(g.nodes.map((n) => [n.id, saved.get(n.id) || ring.get(n.id)])); }
        const dot = g.nodes.length <= NAMED ? 9 : 3; // a small graph has room for its names
        const G = new globalThis.graphology.Graph({ multi: true, type: directed ? 'directed' : 'undirected' });
        for (const n of g.nodes) { const p = positions.get(n.id) || [0, 0]; G.addNode(n.id, { x: p[0], y: p[1], size: dot, label: n.name || n.id, color: colors.of(n.label) }); }
        for (const e of g.edges) if (G.hasNode(e.source) && G.hasNode(e.target)) G.addEdgeWithKey('e:' + e.id, e.source, e.target, { label: e.type || '', color: edgeColor(), size: 0.6 });
        h.sigma = new globalThis.Sigma(G, container, { renderLabels: def.labels !== false, labelRenderedSizeThreshold: 8, labelDensity: 0.1, stagePadding: g.nodes.length <= NAMED ? 90 : 30, labelFont: token('--dm-font-sans', 'sans-serif'), labelColor: { color: token('--dm-text', '#222') }, defaultDrawNodeHover: nodeUnderPointer, defaultEdgeType: directed ? 'arrow' : 'line', minCameraRatio: 0.02, maxCameraRatio: 20 });
        h.sigma.on('clickNode', ({ node }) => { const n = g.nodes.find((x) => x.id === node); if (n) select({ kind: 'node', id: n.id, data: { id: n.id, namn: n.name, etikett: n.label, egenskaper: n.properties } }); });
        h.sigma.on('clickStage', () => select(null));
        // A node is drawn to another place with the pointer, as in the overview (G525); the picture keeps its scale meanwhile.
        let held = '';
        h.sigma.on('downNode', ({ node }) => { held = node; if (!h.sigma.getCustomBBox()) h.sigma.setCustomBBox(h.sigma.getBBox()); });
        h.sigma.on('moveBody', ({ event, preventSigmaDefault }) => {
          if (!held) return;
          const p = h.sigma.viewportToGraph(event);
          G.setNodeAttribute(held, 'x', p.x); G.setNodeAttribute(held, 'y', p.y);
          preventSigmaDefault(); if (event.original && event.original.cancelable) { event.original.preventDefault(); event.original.stopPropagation(); }
        });
        for (const over of ['upNode', 'upStage', 'leaveStage']) h.sigma.on(over, () => { held = ''; });
        h.sigma.getCamera().setState(roomForNames());
        if (later) h.runLayout('fcose').catch(() => {});
      }
      h.expandNeighbours = async (ids) => {
        const before = (def.focus || []).length;
        const more = await graph.neighborhood(def.datasetId, ids, 1, FOCUS_LIMIT);
        const next = Array.from(new Set((def.focus || []).concat(more))).slice(0, FOCUS_LIMIT);
        if (next.length === before) return false;
        if (options.onFocus) options.onFocus(next);
        return true;
      };
      /**
       * The camera that shows the whole of a small graph with its names (G590): a name stands to the right of its node, so the node farthest to the
       * right may have the longest way out. The margin grows and the picture moves to the left until every name is inside, the names' size kept.
       */
      function roomForNames() {
        const base = { x: 0.5, y: 0.5, angle: 0, ratio: 1 }; const s = h.sigma; const G = s.getGraph();
        if (G.order > NAMED || !G.order) return base;
        const { width, height } = s.getDimensions(); if (!width || !height) return base;
        const pen = document.createElement('canvas').getContext('2d'); if (!pen) return base; pen.font = `${s.getSetting('labelWeight')} ${s.getSetting('labelSize')}px ${s.getSetting('labelFont')}`;
        const nodes = G.mapNodes((/** @type {string} */ _id, /** @type {any} */ a) => ({ x: a.x, y: a.y, size: a.size, name: s.getSetting('renderLabels') && a.label ? pen.measureText(a.label).width + 3 : 0 }));
        const EDGE = 6; const least = Math.min(width, height); let padding = Math.min(90, least * 0.25); let aside = 0;
        for (;; padding += 10) {
          let lo = -Infinity; let hi = Infinity;
          for (const n of nodes) { const p = s.graphToViewport(n, { cameraState: base, padding }); lo = Math.max(lo, EDGE + n.size - p.x); hi = Math.min(hi, width - EDGE - n.size - n.name - p.x); }
          aside = lo <= hi ? Math.max(lo, Math.min(hi, 0)) : lo;
          if (lo <= hi || padding + 10 > least * 0.42) break;
        }
        // Drawn at once: until then sigma holds neither the graph's own size nor the edges a change of theme paints again.
        s.setSetting('stagePadding', padding); s.refresh();
        return Object.assign(base, { x: s.viewportToFramedGraph({ x: width / 2 - aside, y: height / 2 }, { cameraState: base, padding }).x });
      }
      h.fit = () => { if (h.cy) fitAll(); if (h.sigma) h.sigma.getCamera().animate(roomForNames(), { duration: motion() }); };

      // ---- the view bar's adapter (dm-view-bar, F146): the only place that knows Cytoscape and sigma ----------------
      const size = () => ({ w: container.clientWidth || 1, ht: container.clientHeight || 1 });
      /** Pans by a share of the view's width and height; negative looks left or up. */
      const panBy = (fx, fy) => {
        const { w, ht } = size();
        if (h.cy) h.cy.panBy({ x: -fx * w, y: -fy * ht });
        else if (h.sigma) { const p = h.sigma.viewportToFramedGraph({ x: w / 2 + fx * w, y: ht / 2 + fy * ht }); h.sigma.getCamera().animate({ x: p.x, y: p.y }, { duration: motion() }); }
      };
      /** Zooms about the middle of the view. */
      const zoomBy = (k) => {
        const { w, ht } = size();
        if (h.cy) h.cy.zoom({ level: h.cy.zoom() * k, renderedPosition: { x: w / 2, y: ht / 2 } });
        else if (h.sigma) { const cam = h.sigma.getCamera(); if (k > 1) cam.animatedZoom({ factor: k, duration: motion() }); else cam.animatedUnzoom({ factor: 1 / k, duration: motion() }); }
      };
      let boxMode = false;
      /** The rectangle: a drag on the background chooses what it covers instead of moving the view (Cytoscape only). */
      const setBox = (on) => { boxMode = !!on && !!h.cy; if (h.cy) { h.cy.boxSelectionEnabled(boxMode); h.cy.userPanningEnabled(!boxMode); } };
      h.boxMode = () => boxMode;
      /** The nodes chosen in the drawing (a click or the rectangle). */
      h.chosen = () => (h.cy ? h.cy.nodes(':selected').filter((n) => n.data('kind') === 'node').map((n) => n.id()) : []);
      function makeAdapter() {
        if (!h.cy && !h.sigma) return {};
        const a = {
          panLeft: () => panBy(-1 / 3, 0), panRight: () => panBy(1 / 3, 0), panUp: () => panBy(0, -1 / 3), panDown: () => panBy(0, 1 / 3),
          zoomIn: () => zoomBy(1.25), zoomOut: () => zoomBy(0.8), fit: () => h.fit(),
          select: () => setBox(false),
          deselect: () => { if (h.cy) h.cy.elements().unselect(); select(null); },
        };
        if (h.cy) {
          a.selectBox = () => setBox(true);
          // The choice is told once a click or a rectangle has settled.
          let timer = 0;
          h.cy.on('select unselect', () => { clearTimeout(timer); timer = setTimeout(() => { if (!h.destroyed && options.onChoose) options.onChoose(h.chosen()); }, 0); });
        }
        return a;
      }
      h.setLabels = (on) => { h.labels = !!on; if (h.cy) { h.cy.style().selector('node').style('label', on ? 'data(namn)' : '').update(); h.cy.style().selector('edge').style('label', on ? 'data(typ)' : '').update(); } if (h.sigma) h.sigma.setSetting('renderLabels', on); };
      /** Run a layout on what is drawn; the whole graph gets new positions, and false says the layout cannot be drawn at its size. */
      h.runLayout = async (name) => {
        if (!h.sigma) { await runLayout(name); return true; }
        const my = h.layoutSeq = (h.layoutSeq || 0) + 1;
        const positions = await wholeLayout(name || def.layout);
        if (my !== h.layoutSeq) return true;
        if (!positions || h.destroyed || !h.sigma) return false;
        h.sigma.setCustomBBox(null);
        h.sigma.getGraph().updateEachNodeAttributes((id, attr) => { const p = positions.get(id); if (p) { attr.x = p[0]; attr.y = p[1]; } return attr; }, { attributes: ['x', 'y'] });
        h.sigma.refresh();
        h.sigma.getCamera().animate(roomForNames());
        return true;
      };
      /** Positions of the drawn nodes: [id, x, y]. */
      h.positions = () => {
        if (h.cy) return h.cy.nodes().filter((n) => !n.isParent() && n.data('kind') === 'node').map((n) => [n.id(), Math.round(n.position('x') * 100) / 100, Math.round(n.position('y') * 100) / 100]);
        if (h.sigma) { const G = h.sigma.getGraph(); return G.nodes().map((id) => [id, G.getNodeAttribute(id, 'x'), G.getNodeAttribute(id, 'y')]); }
        return [];
      };
      h.svg = async () => svgFor(h.graphData || await graph.whole(def.datasetId), new Map(h.positions().map((p) => [p[0], [p[1], p[2]]])), colors, { labels: def.labels !== false, directed, title: def.datasetName });
      h.png = async (scale = 2) => vizExport.svgToPng(await h.svg(), { scale });
      h.destroy = () => { h.destroyed = true; unTheme(); if (h.cy) { try { h.cy.destroy(); } catch (_e) { /* ignore */ } h.cy = null; h.ec = null; } if (h.sigma) { try { h.sigma.kill(); } catch (_e) { /* ignore */ } h.sigma = null; } };
      if (options.onBusy) options.onBusy(true);
      try {
        if (h.mode === 'whole') await drawWhole();
        else if (h.mode === 'focus') await drawFocus();
        else await drawOverview();
      } finally { if (options.onBusy) options.onBusy(false); }
      h.adapter = makeAdapter();
      h.meta = meta;
      return h;
    }

    /** The largest a fitted drawing is shown, so that a few nodes are no larger than they are read at. */
    const FIT_ZOOM = 1.6;
    /** The whole drawing in view. @param {any} cy */
    function fitWhole(cy) { cy.fit(undefined, 30); if (cy.zoom() > FIT_ZOOM) { cy.zoom(FIT_ZOOM); cy.center(); } }
    /**
     * Draw a graph held in memory, such as a query's answer from a server, with nothing stored. The nodes are coloured by `colorKey` and the
     * drawing can grow without moving what is already placed more than the layout needs.
     * @param {HTMLElement} container @param {{nodes: any[], edges: any[], directed?: boolean}} g
     * @param {{layout?: string, labels?: boolean, colorKey?: (node: any) => string, onSelect?: (sel: any) => void, onExpand?: (id: string) => void}} [options]
     * @returns {Promise<any>} handle with cy, legend(), merge(g, anchor), fit(), setLabels(on), runLayout(name), destroy()
     */
    async function renderLive(container, g, options = {}) {
      await ensureCytoscape();
      const keyOf = options.colorKey || ((n) => n.label || '');
      const count = new Map();
      const tally = (nodes) => { for (const n of nodes) { const k = keyOf(n); count.set(k, (count.get(k) || 0) + 1); } };
      tally(g.nodes);
      const colors = colorMap({ labels: Array.from(count.entries()).sort((a, b) => b[1] - a[1]).map(([name]) => ({ name })) });
      const liveNode = (n) => { const el = nodeEl(n); el.data.klass = n.label || ''; el.data.etikett = keyOf(n); return el; };
      container.replaceChildren();
      const h = { cy: null, layout: options.layout || 'fcose', labels: options.labels !== false, destroyed: false };
      const unTheme = followTheme(h, colors, g.directed !== false);
      h.cy = globalThis.cytoscape({ container, elements: g.nodes.map(liveNode).concat(g.edges.map(edgeEl)), style: styleSheet(colors, options.labels !== false, g.directed !== false), wheelSensitivity: 0.3, minZoom: 0.05, maxZoom: 6 });
      const picked = (d) => (d.kind === 'edge' ? { kind: 'edge', id: String(d.id).slice(2), data: d } : { kind: 'node', id: d.id, data: Object.assign({}, d, { etikett: d.klass }) });
      h.cy.on('tap', 'node, edge', (ev) => { if (options.onSelect) options.onSelect(picked(ev.target.data())); });
      h.cy.on('tap', (ev) => { if (ev.target === h.cy && options.onSelect) options.onSelect(null); });
      h.cy.on('dbltap', 'node', (ev) => { if (options.onExpand) options.onExpand(ev.target.id()); });
      /** Run a layout; a force layout that continues from where the nodes stand keeps the picture recognisable when it grows. */
      h.runLayout = (name, keepPlaces) => {
        if (name) h.layout = name;
        const opts = layoutOptions(h.layout);
        if (keepPlaces && (h.layout === 'fcose' || h.layout === 'forceatlas2')) opts.randomize = false;
        try { h.cy.layout(opts).run(); } catch (_e) { h.cy.layout({ name: 'grid', animate: false }).run(); }
        fitWhole(h.cy);
      };
      /** Add what is new in a graph; new nodes start beside the node they were asked from. Returns how many elements were added. */
      h.merge = (more, anchor) => {
        const start = anchor && h.cy.getElementById(anchor).nonempty() ? h.cy.getElementById(anchor).position() : { x: 0, y: 0 };
        const nodes = more.nodes.filter((n) => h.cy.getElementById(n.id).empty());
        const fresh = nodes.map((n, i) => Object.assign(liveNode(n), { position: { x: start.x + 40 * Math.cos(i * 2.399963), y: start.y + 40 * Math.sin(i * 2.399963) } }));
        tally(nodes);
        const links = more.edges.filter((e) => h.cy.getElementById('e:' + e.id).empty()).map(edgeEl);
        if (!fresh.length && !links.length) return 0;
        h.cy.add(fresh.concat(links));
        h.runLayout(null, true);
        return fresh.length + links.length;
      };
      h.legend = () => Array.from(count.entries()).sort((a, b) => b[1] - a[1]).map(([key, n]) => ({ key, color: colors.of(key), count: n }));
      h.fit = () => fitWhole(h.cy);
      h.setLabels = (on) => { h.labels = !!on; h.cy.style().selector('node').style('label', on ? 'data(namn)' : '').update(); h.cy.style().selector('edge').style('label', on ? 'data(typ)' : '').update(); };
      h.destroy = () => { h.destroyed = true; unTheme(); if (h.cy) { try { h.cy.destroy(); } catch (_e) { /* ignore */ } h.cy = null; } };
      // The view bar's adapter (dm-view-bar, PLAN 19), as the stored graph's Cytoscape drawing has it: a third of the view a step.
      let boxMode = false;
      const setBox = (on) => { boxMode = !!on; if (h.cy) { h.cy.boxSelectionEnabled(boxMode); h.cy.userPanningEnabled(!boxMode); } };
      h.boxMode = () => boxMode;
      const pan = (fx, fy) => { if (h.cy) h.cy.panBy({ x: -fx * (container.clientWidth || 1), y: -fy * (container.clientHeight || 1) }); };
      const zoom = (k) => { if (h.cy) h.cy.zoom({ level: h.cy.zoom() * k, renderedPosition: { x: (container.clientWidth || 1) / 2, y: (container.clientHeight || 1) / 2 } }); };
      h.adapter = {
        panLeft: () => pan(-1 / 3, 0), panRight: () => pan(1 / 3, 0), panUp: () => pan(0, -1 / 3), panDown: () => pan(0, 1 / 3),
        zoomIn: () => zoom(1.25), zoomOut: () => zoom(0.8), fit: () => h.fit(),
        select: () => setBox(false), selectBox: () => setBox(true),
        deselect: () => { if (h.cy) h.cy.elements().unselect(); if (options.onSelect) options.onSelect(null); },
      };
      h.runLayout();
      return h;
    }

    // ---- SVG from positions (own writer) ---------------------------------------------------------------------------
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    /** A node's box or rhombus with its lines in it, at the scale of the drawing. */
    function boxSvg(n, x, y, s, stroke, fill, text) {
      const w = (n.box.w * s) / 2; const hh = (n.box.h * s) / 2; const size = 10 * s;
      const shape = n.box.rhombus ? `M ${x - w} ${y} L ${x} ${y - hh} L ${x + w} ${y} L ${x} ${y + hh} Z` : `M ${x - w} ${y - hh} H ${x + w} V ${y + hh} H ${x - w} Z`;
      const lines = n.box.lines.map((l, i) => `<text x="${x.toFixed(1)}" y="${(y + size * (0.35 + 1.2 * (i - (n.box.lines.length - 1) / 2))).toFixed(1)}">${esc(l)}</text>`).join('');
      return `<path d="${shape}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${Math.max(0.5, 2 * s).toFixed(2)}"/><g font-size="${size.toFixed(1)}" fill="${esc(text)}" text-anchor="middle">${lines}</g>`;
    }
    /** An attribute's line in EXPRESS-G: to the edge of the box it points to, with an open circle there and its name along it. */
    function openEdge(e, x1, y1, x2, y2, box, s, color, fill) {
      const dx = x1 - x2; const dy = y1 - y2; const d = Math.hypot(dx, dy) || 1; const r = 3 * s;
      const w = box ? (box.w * s) / 2 : 0; const hh = box ? (box.h * s) / 2 : 0;
      const k = !box ? 0 : box.rhombus ? 1 / (Math.abs(dx) / w + Math.abs(dy) / hh || 1) : Math.min(dx ? w / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
      const at = Math.min(1, k + r / d); const cx = x2 + dx * at; const cy = y2 + dy * at;
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI; const flat = angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle;
      const mx = ((x1 + cx) / 2).toFixed(1); const my = ((y1 + cy) / 2).toFixed(1);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${esc(color)}"${e.dashed ? ` stroke-dasharray="${(4 * s).toFixed(1)}"` : ''}/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" stroke="${esc(color)}" fill="${esc(fill)}"/>`
        + (e.label ? `<text x="${mx}" y="${my}" transform="rotate(${flat.toFixed(1)} ${mx} ${my})" font-size="${(8 * s).toFixed(1)}" stroke="none" fill="${esc(color)}" text-anchor="middle" dy="-2">${esc(e.label)}</text>` : '');
    }
    /**
     * SVG of a graph from node positions: circles coloured by label, lines (arrows when directed), labels when asked.
     * A node with a `box` {w, h, rhombus, lines} is drawn as EXPRESS-G has it, a box or a rhombus with its lines in it, and an edge with
     * `open` with an open circle at its end, its `label` along it and `dashed` when it is.
     * @param {{nodes: any[], edges: any[]}} g @param {Map<string, [number, number]>} positions @param {{of: Function}} colors
     * @param {{width?: number, height?: number, labels?: boolean, directed?: boolean, title?: string}} [options]
     */
    function svgFor(g, positions, colors, options = {}) {
      const W = options.width || 960; const Hh = options.height || 640; const pad = 30;
      const pts = g.nodes.map((n) => positions.get(n.id)).filter(Boolean);
      const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
      if (!pts.length) { xs.push(0, 1); ys.push(0, 1); }
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const sx = (W - 2 * pad) / Math.max(1e-9, maxX - minX); const sy = (Hh - 2 * pad) / Math.max(1e-9, maxY - minY); const s = Math.min(sx, sy);
      const X = (x) => pad + (x - minX) * s + ((W - 2 * pad) - (maxX - minX) * s) / 2; const Y = (y) => pad + (y - minY) * s + ((Hh - 2 * pad) - (maxY - minY) * s) / 2;
      const r = Math.max(2, Math.min(9, 400 / Math.sqrt(Math.max(1, g.nodes.length))));
      const text = token('--dm-text', '#222'); const border = edgeColor(); const font = token('--dm-font-sans', 'sans-serif');
      const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" font-family="${esc(font)}">`];
      if (options.title) out.push(`<title>${esc(options.title)}</title>`);
      out.push(`<rect width="${W}" height="${Hh}" fill="${esc(token('--dm-surface', '#fff'))}"/>`);
      if (options.directed !== false) out.push(`<defs><marker id="dm-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${esc(border)}"/></marker></defs>`);
      const boxes = new Map(g.nodes.filter((n) => n.box).map((n) => [n.id, n.box])); const muted = token('--dm-text-muted', '#666'); const surface = token('--dm-surface', '#fff');
      out.push(`<g stroke="${esc(border)}" stroke-width="1" fill="none">`);
      for (const e of g.edges) {
        const a = positions.get(e.source); const b = positions.get(e.target); if (!a || !b) continue;
        const x1 = X(a[0]), y1 = Y(a[1]), x2 = X(b[0]), y2 = Y(b[1]);
        if (e.open) { out.push(openEdge(e, x1, y1, x2, y2, boxes.get(e.target), s, muted, surface)); continue; }
        const d = Math.hypot(x2 - x1, y2 - y1) || 1; const ex = x2 - ((x2 - x1) / d) * (r + 2); const ey = y2 - ((y2 - y1) / d) * (r + 2);
        out.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}"${options.directed !== false ? ' marker-end="url(#dm-arrow)"' : ''}/>`);
      }
      out.push('</g><g>');
      for (const n of g.nodes) { const p = positions.get(n.id); if (!p) continue; if (n.box) { out.push(boxSvg(n, X(p[0]), Y(p[1]), s, n.box.rhombus ? token('--dm-cat-5', '#56b4e9') : colors.of(n.label), surface, text)); continue; } out.push(`<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="${r}" fill="${esc(colors.of(n.label))}" stroke="${esc(border)}" stroke-width="0.8"><title>${esc(n.name || n.id)}</title></circle>`); }
      out.push('</g>');
      if (options.labels !== false && g.nodes.length <= 400) {
        out.push(`<g font-size="10" fill="${esc(text)}" text-anchor="middle">`);
        for (const n of g.nodes) { const p = positions.get(n.id); if (!p || n.box) continue; out.push(`<text x="${X(p[0]).toFixed(1)}" y="${(Y(p[1]) + r + 11).toFixed(1)}">${esc(String(n.name || n.id).slice(0, 40))}</text>`); }
        out.push('</g>');
      }
      out.push('</svg>');
      return out.join('');
    }
    /** Positions for a definition without a live drawing, as the drawing places them: the saved force layout, else computed, else the ring. */
    async function headlessPositions(def, g) {
      const cached = await graph.layoutGet(def.datasetId).catch(() => new Map());
      const name = def.layout || 'fcose';
      if (name === 'fcose' && g.nodes.every((n) => cached.has(n.id))) return cached;
      const computed = await wholePositions(g, name, null).catch(() => null);
      if (computed) return computed;
      const ring = ringPositions(g); const out = new Map();
      for (const n of g.nodes) out.set(n.id, cached.get(n.id) || ring.get(n.id));
      return out;
    }
    /** The graph a definition shows: the focus subgraph or the whole graph. */
    async function graphFor(def) {
      if (def.mode === 'focus' && def.focus && def.focus.length) return graph.subgraph(def.datasetId, def.focus.slice(0, FOCUS_LIMIT));
      return graph.whole(def.datasetId);
    }
    /** SVG text for a definition, headless. */
    async function toSvg(def, options = {}) {
      const g = await graphFor(def);
      const info = await graph.summary(def.datasetId);
      const positions = await headlessPositions(def, g);
      return svgFor(g, positions, colorMap(info), { width: options.width, height: options.height, labels: def.labels !== false, directed: info.directed !== false, title: options.title || def.datasetName });
    }
    /** Export a graph chart headless to SVG, PNG or PDF. */
    async function toBlob(chart, format, options = {}) {
      const svgText = await toSvg(chart.graph, { width: options.width || 960, height: options.height || 640, title: chart.name });
      if (format === 'png') return vizExport.svgToPng(svgText, { scale: options.scale || 2 });
      if (format === 'pdf') return vizExport.svgToPdf(svgText, { title: chart.name });
      return vizExport.svgBlob(await vizExport.svgWithFonts(svgText));
    }
    /** HTML for a published page or dashboard: the drawing as inline SVG (no libraries needed). */
    async function htmlFor(id, chart, options = {}) {
      const svg = await toSvg(chart.graph, { width: options.width || 960, height: options.height || 560, title: chart.name });
      return `<div id="${esc(id)}" class="dm-graph-html">${D.require('viz/svg-clean').inline(svg)}</div>`;
    }

    /** The bar's tools of a drawing, known before it is drawn (P-2029): no rectangle in WebGL, and none at all in a focus without nodes. @param {any} def @returns {string[]} */
    const barTools = (def) => (def.mode === 'focus' && !(def.focus || []).length ? [] : ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'select', ...(def.mode === 'whole' ? [] : ['selectBox']), 'deselect']);
    return { barTools, keepChoice, keepsChoice, nodeUnderPointer, LAYOUTS, MODES, FOCUS_LIMIT, ensureCytoscape, ensureSigma, palette, colorMap, defaultDef, render, renderLive, svgFor, toSvg, toBlob, htmlFor, layoutOptions, wholePositions, ringPositions };
  });
})();
