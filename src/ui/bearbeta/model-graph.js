// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Graf: the model as a graph in the model view's centre beside 3D, 2D and STEP-kod (B-185, B-186, F613 a, UL-130). The questions are
 * answered in data/ifc-step's worker from the file it holds (graphAsk), and only the drawing (Cytoscape, through viz/graph-draw)
 * happens here. Eight modes:
 * - Översikt: the spatial structure from IfcProject down, a storey folded with its count per class; a click unfolds it into its spaces
 *   and a group per class, a group into its elements. Detail level 1–4 adds the elements, then their types, property sets, materials
 *   and classification, then all their neighbours but geometry.
 * - Struktur: the structure chosen in the panel Struktur as a graph, one node per object, following the panel; or one of IFC's 50
 *   structures (data/ifc-structures, P-97), each relationship a node with a line per attribute.
 * - Rum: the rooms with their doors, openings and the outside, and Flöde: the installations' network along the flow (data/derived-graph,
 *   P-234); an edge with a door chooses it, and Flöde keeps to the part the chosen elements are in.
 * - Grannskap: the chosen elements and their neighbours, a step further with *Visa grannar*; an objectified relationship is an edge
 *   with its class (Fler alternativ: a node of its own).
 * - Poster: the records around the chosen in IFC-DB's form, the edges named after their attributes; each representation and placement
 *   one folded node until it is unfolded. One of IFC's structures chosen keeps to its relationships and attributes.
 * - Klasser: a node per class with its count, grouped, and an edge per relationship class and reference with its count.
 * - Ändringar: what Jämför versioner or Ändringar changed, with its neighbours; what only the other version has is dashed.
 * IFC's structures and Poster are drawn as EXPRESS-G draws a schema (P-98, B-187): a box with the name in it, a relationship as a
 * rhombus, a line per attribute with an open circle at the end it points to, dashed when the attribute is optional.
 * A group of more than 50 alike nodes is one node with its count, and no answer has more than 2 000 nodes. The choice follows the
 * other views both ways, and the keyboard goes between the nodes (ui/bearbeta/graph-keys); a node's card has *Visa grannar*, *Visa i 3D* and Fäll ut/ihop. The colours of the change kinds are the
 * tokens `--dm-change-*`, as in STEP-kod. The tools in the view bar: the mode, the detail level, *Visa grannar*, a search among the
 * nodes drawn, Återställ, and under Fler alternativ the layout, the relationships as nodes, the inverse attributes and Exportera bild.
 * A model with linked models (data/model-links, B-199) gets Fil first in the bar: the graph of the model or of one linked model. The
 * model view knows elements by federated id (data/federation): the ids it gives are kept to the file shown and made STEP ids, the
 * ids given back are made federated, and an element of another file chosen in 3D or Struktur shows that file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-graph', ['ui/base', 'data/ifc-step', 'data/derived-graph', 'viz/graph-draw', 'viz/export', 'platform/files', 'data/model-structure', 'data/federation', 'data/datasets', 'data/model', 'data/model-links', 'ui/bearbeta/graph-keys', 'data/ifc-structures', 'ui/bearbeta/ifc-links', 'data/step-attr'], (base, ifcStep, derived, graphDraw, vizExport, files, modelStructure, federation, datasets, model, modelLinks, graphKeys, ifcStructures, ifcLinks, stepAttr) => {
    const { h, t, i18n, replace } = base;
    /** The modes in the order of the menu. */
    const MODES = ['overview', 'structure', 'rooms', 'flow', 'near', 'records', 'classes', 'changes'];
    const MODE_ICONS = { overview: 'layout-grid', structure: 'git-branch', rooms: 'house', flow: 'route', near: 'network', records: 'braces', classes: 'layers', changes: 'history' };
    /** The layouts that can be chosen; `auto` is the mode's own. */
    const LAYOUTS = ['auto', 'dagre', 'fcose', 'concentric', 'grid'];
    /** The change kinds a node can be coloured in, besides the chosen. */
    const KINDS = ['added', 'removed', 'changed', 'conflict'];
    /** The categories of Klasser, as groups. */
    const CATEGORIES = ['spatial', 'element', 'type', 'property', 'resource', 'geometry'];
    const LIMIT = graphDraw.FOCUS_LIMIT;
    const fmt = (n) => i18n.formatNumber(n);

    /** A CSS custom property's value at the root (the design tokens). @param {string} name @param {string} fallback */
    const token = (name, fallback) => ((globalThis.getComputedStyle ? getComputedStyle(document.documentElement).getPropertyValue(name) : '') || '').trim() || fallback;

    /**
     * The mode's own layout: hierarchical for trees, from the left for Poster and IFC's structures, force-based for networks.
     * @param {string} mode @param {string} structure @param {string} [ifcStructure] one of IFC's structures, when it is what Struktur shows
     */
    function layoutOf(mode, structure, ifcStructure = '') {
      if (mode === 'overview') return 'dagre';
      if (mode === 'records') return 'dagre-lr';
      if (mode === 'structure' && ifcStructure) return ['membership', 'network'].includes((ifcStructures.byId(ifcStructure) || {}).group) ? 'fcose' : 'dagre-lr';
      if (mode === 'structure') {
        const kind = modelStructure.KINDS.find((k) => k.structures.includes(structure));
        return kind && (kind.id === 'membership' || kind.id === 'network') ? 'fcose' : 'dagre';
      }
      return 'fcose';
    }
    /** Cytoscape's options for a layout name. @param {string} name */
    function layoutOptions(name) {
      if (name === 'dagre-lr') return Object.assign(graphDraw.layoutOptions('dagre'), { rankDir: 'LR', nodeSep: 16, rankSep: 80, nodeDimensionsIncludeLabels: true });
      // A label under its node counts, so that those of neighbours never lie over each other.
      if (name === 'dagre') return Object.assign(graphDraw.layoutOptions('dagre'), { nodeSep: 20, rankSep: 40, nodeDimensionsIncludeLabels: true });
      return graphDraw.layoutOptions(name);
    }

    /** Whether a node is an objectified relationship drawn as a node of its own. @param {any} n */
    const isRelation = (n) => !!n.rel || (!n.group && !n.more && !!n.step && /^IfcRel[A-Z]/.test(n.c || ''));
    /** The size of a box that holds a label in the drawing's type, a relationship's rhombus wider. @param {string} label @param {boolean} rel */
    function boxOf(label, rel) {
      const lines = String(label).split('\n');
      const w = Math.max(40, Math.min(200, Math.max(...lines.map((x) => x.length)) * 5.8 + 12));
      return rel ? { w: Math.round(w * 1.35 + 16), h: 44 } : { w: Math.round(w), h: 12 * lines.length + 10 };
    }

    /**
     * A node's label: a group its class and count, a folded representation its count, a folded place its counts per class.
     * @param {any} n @param {string} mode
     */
    function labelOf(n, mode) {
      if (n.cls) return `${n.abs ? '(ABS) ' : ''}${n.c} ${fmt(n.count || 0)}`;
      if (isRelation(n)) return n.c;
      if (n.more) return t('model.graph.more', { n: fmt(n.count) });
      if (n.group || mode === 'classes') return `${n.c} ${fmt(n.count || 0)}`;
      if (n.fold) return t('model.graph.fold', { name: [n.c, n.n].filter(Boolean).join(' '), n: fmt(n.count || 0) });
      if (n.id === derived.OUT && n.out) return t('model.graph.rooms.out');
      if (mode === 'rooms') return [n.n || '#' + n.step, n.doors === null || n.doors === undefined ? '' : t('model.graph.rooms.doors', { n: n.doors })].filter(Boolean).join('\n');
      const head = n.n ? `${n.n}\n${n.c}` : `${n.c}${n.step ? ' #' + n.step : ''}`;
      if (n.counts && n.counts.length && !n.open) {
        const top = n.counts.slice().sort((a, b) => b[1] - a[1]);
        return head + '\n' + top.slice(0, 3).map((x) => `${x[0]} ${fmt(x[1])}`).join(' · ') + (top.length > 3 ? ' …' : '');
      }
      return head;
    }

    /**
     * The files of a model whose graph can be shown: the model itself (slot 0), then its linked models in data/model-links' order
     * (slot 1 and up, data/federation), each with its name and a key per version; a link gone from the workspace keeps its slot
     * but is left out.
     * @param {string} id the model dataset @param {string} [name] its name
     * @returns {Promise<Array<{slot: number, datasetId: string, name: string, key?: string}>>}
     */
    async function filesOf(id, name) {
      const out = [{ slot: 0, datasetId: id, name: name || '' }];
      const ids = await modelLinks.read(id);
      for (let i = 0; i < ids.length; i++) {
        const meta = await datasets.get(ids[i]);
        if (meta && !meta.trashed && !modelLinks.isMesh(meta)) out.push({ slot: i + 1, datasetId: ids[i], name: meta.name || ids[i], key: 'link:' + ids[i] + ':' + (meta.updatedAt || '') });
      }
      return out;
    }

    /**
     * The view for one model view. `files` gives the files whose graph can be shown (filesOf); without it, or with the model alone,
     * the view shows the model's file only and its ids are STEP ids.
     * @param {any} ctx shell context
     * @param {{choose: (node: any) => any, isElement: (id: number) => Promise<boolean>|boolean, show3d: (id: number) => any,
     *   structure: () => string, changes: () => ({groups: Array<{kind: string, ids: number[]}>, other: {key: string, bytes: () => Promise<Uint8Array|null>, groups: Array<{kind: string, ids: number[]}>}|null}|null),
     *   name?: () => string, files?: () => Array<{slot: number, datasetId: string, name: string, key?: string}>|Promise<Array<{slot: number, datasetId: string, name: string, key?: string}>>}} options
     */
    function create(ctx, options) {
      const { ui } = ctx;
      const st = {
        mode: 'overview', level: 2, layout: 'auto', key: /** @type {string|null} */ (null), bytes: /** @type {(() => Promise<Uint8Array|null>)|null} */ (null),
        /** The files that can be shown (the model's first, slot 0) and the slot of the one shown. */
        files: /** @type {Array<{slot: number, datasetId: string, name: string, key?: string}>} */ ([]), slot: 0,
        /** The model view's chosen and change colours as it gave them (federated ids when there are links). */
        given: /** @type {number[]} */ ([]), givenColors: /** @type {Array<{kind: string, ids: number[]}>} */ ([]),
        /** The records chosen in the model (or here), by STEP id. */ focus: /** @type {number[]} */ ([]),
        /** Grannskap and Poster: how many steps out from the chosen, and the records grown from one step each. */ depth: 1, more: /** @type {Set<number>} */ (new Set()),
        open: /** @type {Set<string>} */ (new Set()), shut: /** @type {Set<string>} */ (new Set()),
        /** The one of IFC's structures that Struktur draws ('': the panel's) and Poster keeps to ('': all), and which the file has. */
        ifc: '', present: /** @type {Map<string, number>|null} */ (null), presentKey: '',
        relNodes: false, inverse: false, colors: /** @type {Array<{kind: string, ids: number[]}>} */ ([]),
        /** The graph drawn, its node chosen, the note shown, and whether it is stale (asked again when it shows). */
        graph: /** @type {any} */ (null), chosen: /** @type {string|null} */ (null), note: '', stale: true, busy: false, error: '',
        query: '', hits: /** @type {string[]} */ ([]), hit: -1, /** What the search found that is not drawn, by STEP id, and the reading of it. */ far: /** @type {number[]} */ ([]), farther: Promise.resolve(),
      };
      let seq = 0; let searchTimer = 0;
      /** The node unfolded or folded last, and when. */ let lastToggle = { key: '', at: 0 };
      /** @type {any} */ let cy = null;
      let colors = graphDraw.colorMap({ labels: [] });

      const noteEl = h('p', { class: 'dm-help dm-small dm-graph-note', 'data-model-graph-note': '', 'aria-live': 'polite', hidden: true });
      const canvas = h('div', { class: 'dm-graph-canvas', 'data-model-graph-canvas': '' });
      const cardEl = h('div', { class: 'dm-graph-card', 'data-model-graph-card': '', role: 'group', 'aria-label': t('model.graph.card'), hidden: true });
      // The keyboard between the nodes (P-96).
      const keys = graphKeys.attach(canvas, { cy: () => cy, choose: (d) => chooseNode(d).catch(fail), toggle: (d) => toggle(d), actions: () => actions(), escape: () => { const was = !cardEl.hidden; cardEl.hidden = true; return was; } });
      cardEl.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cardEl.hidden = true; canvas.focus({ preventScroll: true }); } });
      const el = h('div', { class: 'dm-model-host dm-graph-host', 'data-model-graph': '', role: 'region', 'aria-label': t('model.graph.view') }, noteEl, canvas, keys.saidEl, cardEl);

      // ---- the tools in the view bar ---------------------------------------------------------------------------------------------
      /** Fil: the model or a linked model, shown only when there are links. */
      const fileSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.graph.file'), inline: true, title: t('model.graph.file.tip'), 'data-model-graph-file': '', 'data-bar-slim': '' }));
      fileSel.addEventListener('change', () => { void useFile(Number(fileSel.value)); });
      const modeBtn = /** @type {any} */ (h('dm-menu-button', { label: t('model.graph.mode.' + st.mode), icon: MODE_ICONS[st.mode], size: 'sm', variant: 'ghost', title: t('model.graph.mode.tip'), 'data-model-graph-mode': st.mode, 'data-bar-word': '' }));
      modeBtn.items = () => MODES.map((m) => ({ id: 'model-graph-mode-' + m, label: t('model.graph.mode.' + m), icon: MODE_ICONS[m], tip: t('model.graph.mode.' + m + '.tip'), checked: st.mode === m, onSelect: () => setMode(m) }));
      const ifcBtn = /** @type {any} */ (h('dm-menu-button', { label: '', icon: 'list', size: 'sm', variant: 'ghost', title: t('model.graph.ifc.tip'), 'data-model-graph-ifc': '', 'data-bar-word': '', 'data-bar-overflow': '' }));
      ifcBtn.items = () => ifcItems();
      const levelBtn = /** @type {any} */ (h('dm-menu-button', { label: t('model.graph.level', { n: st.level }), icon: 'list-ordered', size: 'sm', variant: 'ghost', title: t('model.graph.level.tip'), 'data-model-graph-level': String(st.level), 'data-bar-word': '', 'data-bar-overflow': '' }));
      levelBtn.items = () => [1, 2, 3, 4].map((n) => ({ id: 'model-graph-level-' + n, label: t('model.graph.level.' + n), checked: st.level === n, onSelect: () => setLevel(n) }));
      const nearBtn = ui.button({ label: t('model.graph.grow'), icon: 'network', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.graph.grow.tip'), 'data-model-graph-grow': '', 'data-bar-overflow': '', onClick: () => grow() });
      const search = /** @type {any} */ (h('dm-input', { 'aria-label': t('model.graph.search'), placeholder: t('model.graph.search'), class: 'dm-graph-search', 'data-model-graph-search': '', 'data-bar-slim': '' }));
      search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => find(String(search.value || '')), 200); });
      search.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); const q = String(search.value || ''); if (q !== st.query) find(q); stepHit(e.shiftKey ? -1 : 1); }
      });
      const countEl = h('span', { class: 'dm-small dm-muted dm-graph-count', 'data-model-graph-count': '', 'aria-live': 'polite' });
      const resetBtn = ui.button({ label: t('model.graph.reset'), icon: 'rotate-ccw', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.graph.reset.tip'), 'data-model-graph-reset': '', 'data-bar-overflow': '', onClick: () => reset() });
      const layoutBtn = /** @type {any} */ (h('dm-menu-button', { label: t('graph.layout'), icon: 'spline', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.graph.layout.tip'), 'data-model-graph-layout': '', 'data-bar-overflow': '' }));
      layoutBtn.items = () => LAYOUTS.map((l) => ({ id: 'model-graph-layout-' + l, label: l === 'auto' ? t('model.graph.layout.auto') : t('graph.layout.' + l), checked: st.layout === l, onSelect: () => setLayout(l) }));
      const relBtn = ui.button({ label: t('model.graph.relnodes'), icon: 'circle-dot', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: 'false', title: t('model.graph.relnodes.tip'), 'data-model-graph-relnodes': '', 'data-bar-overflow': '', onClick: () => { st.relNodes = !st.relNodes; relBtn.setAttribute('pressed', String(st.relNodes)); if (st.mode === 'near' || st.mode === 'changes') refresh(); } });
      const invBtn = ui.button({ label: t('model.graph.inverse'), icon: 'arrow-right-left', 'icon-only': true, size: 'sm', variant: 'ghost', pressed: 'false', title: t('model.graph.inverse.tip'), 'data-model-graph-inverse': '', 'data-bar-overflow': '', onClick: () => { st.inverse = !st.inverse; invBtn.setAttribute('pressed', String(st.inverse)); if (st.mode === 'records') refresh(); } });
      const exportBtn = /** @type {any} */ (h('dm-menu-button', { label: t('model.graph.export'), icon: 'download', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.graph.export.tip'), 'data-model-graph-export': '', 'data-bar-overflow': '' }));
      exportBtn.items = () => [
        { id: 'model-graph-export-png', label: t('model.graph.export.png'), icon: 'image', onSelect: () => { exportImage('png').catch(fail); } },
        { id: 'model-graph-export-svg', label: t('model.graph.export.svg'), icon: 'file-output', onSelect: () => { exportImage('svg').catch(fail); } },
      ];
      const tools = h('div', { class: 'dm-step-tools dm-graph-tools', role: 'group', 'aria-label': t('model.graph.tools'), 'data-model-graph-tools': '' });

      function fail(err) { const text = String((err && err.message) || err); ctx.shell.log(text, 'error'); ui.toast.show(text, { kind: 'error' }); }
      function note(text) { st.note = text || ''; noteEl.textContent = st.note; noteEl.hidden = !st.note; }
      const visible = () => el.isConnected && !el.hidden && el.offsetParent !== null;
      /** The tools that belong to the mode shown. */
      function syncTools() {
        modeBtn.setAttribute('label', t('model.graph.mode.' + st.mode));
        modeBtn.setAttribute('icon', MODE_ICONS[st.mode]);
        modeBtn.setAttribute('data-model-graph-mode', st.mode);
        levelBtn.setAttribute('label', t('model.graph.level', { n: st.level }));
        levelBtn.setAttribute('data-model-graph-level', String(st.level));
        ifcBtn.setAttribute('label', st.ifc ? ifcStructures.label(st.ifc) : t(st.mode === 'records' ? 'model.graph.ifc.all' : 'model.graph.ifc.panel'));
        ifcBtn.setAttribute('data-model-graph-ifc', st.ifc);
        // Only the mode's own tools are in the bar (the bar shows and hides its folding tools itself).
        const near = st.mode === 'near' || st.mode === 'records';
        replace(tools, linked() ? fileSel : null, modeBtn, st.mode === 'overview' ? levelBtn : null, withStructures() ? ifcBtn : null, near ? nearBtn : null, search, countEl, resetBtn, layoutBtn,
          st.mode === 'near' || st.mode === 'changes' ? relBtn : null, st.mode === 'records' ? invBtn : null, exportBtn);
      }
      /** Whether the mode has a choice among IFC's structures. */
      function withStructures() { return st.mode === 'structure' || st.mode === 'records'; }
      /** The menu of IFC's structures: the panel's own (all of them in Poster), then those the file has, by group, with their number. */
      function ifcItems() {
        const out = [{ id: 'model-graph-ifc-none', label: t(st.mode === 'records' ? 'model.graph.ifc.all' : 'model.graph.ifc.panel'), checked: !st.ifc, onSelect: () => setIfc('') }];
        for (const group of ifcStructures.GROUPS) {
          const list = ifcStructures.STRUCTURES.filter((x) => x.group === group && !(st.mode === 'records' && x.tree) && (!st.present || st.present.has(x.id)));
          if (!list.length) continue;
          out.push(/** @type {any} */ ({ separator: true, label: ifcStructures.groupLabel(group) }));
          for (const x of list) out.push(/** @type {any} */ ({ id: 'model-graph-ifc-' + x.id, label: ifcStructures.label(x.id), hint: st.present ? fmt(st.present.get(x.id) || 0) : '', tip: x.names.join(', '), checked: st.ifc === x.id, onSelect: () => setIfc(x.id) }));
        }
        return out;
      }
      /** Which of IFC's structures the file has, asked once per file when a mode with them shows. */
      async function askPresent() {
        const key = st.key;
        if (!key || !withStructures() || st.presentKey === key) return;
        st.presentKey = key; st.present = null;
        try {
          const got = await ifcStep.graphAsk('ifcStructures', key, /** @type {any} */ (st.bytes), { specs: ifcStructures.STRUCTURES });
          if (st.presentKey === key) st.present = new Map(got.present.map((x) => [x.id, x.count]));
        } catch (err) { D.log('model-graph', err); }
      }
      syncTools();

      // ---- the questions -----------------------------------------------------------------------------------------------------
      /**
       * Shows a file: `key` names it (the dataset's version, or the preview's candidate), `bytes` gives it the first time the worker
       * needs it. Another key asks again. @param {string} key @param {() => Promise<Uint8Array|null>} bytes
       */
      async function show(key, bytes) {
        own = { key, bytes };
        if (options.files) {
          try { setFiles(await options.files()); } catch (err) { D.log('model-graph', err); setFiles([]); }
        }
        const file = fileOf(st.slot);
        if (st.key !== file.key) { st.key = file.key; st.bytes = file.bytes; st.stale = true; }
        if (cy && visible()) { cy.resize(); }
        if (st.stale) return refresh();
        return undefined;
      }

      // ---- the files (B-199) -------------------------------------------------------------------------------------------------------
      /** The model's own file as the model view gives it (the version, or the preview's candidate). */
      let own = { key: /** @type {string|null} */ (null), bytes: /** @type {(() => Promise<Uint8Array|null>)|null} */ (null) };
      /** Whether the model has linked models to choose among. */
      function linked() { return st.files.length > 1; }
      /** The key and the bytes of a file by its slot: the model's own as given, a linked model's from its dataset. @param {number} slot */
      function fileOf(slot) {
        const f = slot ? st.files.find((x) => x.slot === slot) : null;
        if (!f) return own;
        return { key: f.key || 'link:' + f.datasetId, bytes: async () => ((await model.original(f.datasetId)) || {}).bytes || null };
      }
      /**
       * The files that can be shown: Fil lists them when there is more than one; the file shown stays when it is still there.
       * @param {Array<{slot: number, datasetId: string, name: string, key?: string}>} list
       */
      function setFiles(list) {
        const was = linked();
        st.files = (Array.isArray(list) ? list : []).filter((f) => f && Number.isInteger(f.slot) && f.slot >= 0);
        if (!st.files.some((f) => f.slot === st.slot)) st.slot = 0;
        fileSel.options = st.files.map((f) => ({ value: String(f.slot), label: f.name || f.datasetId }));
        fileSel.value = String(st.slot);
        fileSel.setAttribute('data-model-graph-file', String(st.slot));
        if (was !== linked()) syncTools();
        mapGiven();
      }
      /**
       * Shows another file's graph: the chosen and the colours kept to it, the unfolding of the file before forgotten.
       * @param {number} slot @param {{quiet?: boolean}} [opts] quiet: not asked now (the caller asks)
       */
      function useFile(slot, opts = {}) {
        if (!st.files.some((f) => f.slot === slot) || slot === st.slot) { fileSel.value = String(st.slot); return Promise.resolve(); }
        st.slot = slot;
        fileSel.value = String(slot);
        fileSel.setAttribute('data-model-graph-file', String(slot));
        const file = fileOf(slot);
        st.key = file.key; st.bytes = file.bytes; st.stale = true;
        st.open = new Set(); st.shut = new Set(); st.more = new Set(); st.depth = 1; st.chosen = null;
        cardEl.hidden = true;
        mapGiven();
        return opts.quiet ? Promise.resolve() : refresh();
      }
      /** The STEP ids of the file shown among federated ids. @param {number[]} ids */
      function local(ids) {
        if (!linked()) return ids;
        const out = [];
        for (const id of ids) { const p = federation.split(id); if (p.slot === st.slot && p.id > 0) out.push(p.id); }
        return out;
      }
      /** The federated id of a STEP id of the file shown. @param {number} id */
      const fedId = (id) => (linked() ? federation.idOf(st.slot, Number(id)) : Number(id));
      /** The model view's chosen and colours, kept to the file shown. */
      function mapGiven() {
        st.focus = local(st.given);
        st.colors = st.givenColors.map((g) => ({ kind: g.kind, ids: local(g.ids) })).filter((g) => g.ids.length);
      }
      /** The seeds of Grannskap and Poster: the chosen. */
      const seeds = () => st.focus.slice(0, LIMIT);
      /** The question of the mode shown. @returns {Promise<any>} */
      async function ask() {
        const key = /** @type {string} */ (st.key); const bytes = /** @type {any} */ (st.bytes);
        const open = Array.from(st.open);
        switch (st.mode) {
          case 'overview': return ifcStep.graphAsk('overview', key, bytes, { level: st.level, open, shut: Array.from(st.shut), reveal: st.focus.slice(0, 20) });
          case 'structure': if (st.ifc) return ifcStep.graphAsk('ifcStructure', key, bytes, { spec: ifcStructures.byId(st.ifc), open, ids: st.focus.slice(0, 20), reveal: st.focus.slice(0, 20) }); return ifcStep.graphAsk('structure', key, bytes, { structure: structureId(), open, reveal: st.focus.slice(0, 20) });
          case 'near': if (!seeds().length) return null; return ifcStep.graphAsk('near', key, bytes, { ids: seeds(), depth: st.depth, more: Array.from(st.more), relNodes: st.relNodes, open });
          case 'records': if (!seeds().length) return null; return ifcStep.graphAsk('records', key, bytes, { ids: seeds(), depth: st.depth + 1, more: Array.from(st.more), inverse: st.inverse, open, spec: st.ifc ? ifcStructures.byId(st.ifc) : null });
          case 'rooms': return askRooms(key, bytes);
          case 'flow': return ifcStep.graphAsk('flow', key, bytes, { ids: seeds() });
          case 'classes': return ifcStep.graphAsk('classes', key, bytes, {});
          case 'changes': return askChanges();
          default: return null;
        }
      }
      /**
       * Rum: the rooms by their space boundaries, and by the geometry where those say too little; the geometry is the saved file's, so
       * a preview's candidate has the boundaries alone. @param {string} key @param {any} bytes
       */
      async function askRooms(key, bytes) {
        const facts = await ifcStep.graphAsk('rooms', key, bytes, {});
        if (!facts.rooms.length) return null;
        const file = st.files.find((f) => f.slot === st.slot); const saved = file && (st.slot > 0 || key.startsWith(file.datasetId + ':')) ? file.datasetId : '';
        let ways = null;
        if (saved && (derived.unclear(facts).length || !facts.boundaries)) {
          note(t('model.graph.rooms.measuring'));
          try { ways = await D.require('analysis/design-checks').ways(saved); } catch (err) { D.log('model-graph', err); }
        }
        return Object.assign(derived.roomGraph(facts, ways, LIMIT), { schema: facts.schema, measured: !!ways });
      }
      /** What Rum and Flöde say above the graph. @param {any} g */
      function derivedNote(g) {
        if (st.mode === 'rooms') return [t('model.graph.rooms.note', { rooms: fmt(g.nodes.filter((n) => !n.out).length), doors: fmt(g.doors) }), g.outside ? '' : t('model.graph.rooms.noout'), g.stuck ? t('model.graph.rooms.stuck', { n: g.stuck }) : '', g.loose ? t('model.graph.rooms.loose', { n: g.loose }) : ''].filter(Boolean).join(' ');
        return [t('model.graph.flow.note', { n: fmt(g.elements), parts: fmt(g.parts) }), g.chosen ? t('model.graph.flow.part') : '', g.folded ? t('model.graph.flow.folded', { n: fmt(g.folded) }) : '', g.undirected ? t('model.graph.flow.undirected', { n: fmt(g.undirected) }) : ''].filter(Boolean).join(' ');
      }
      /** The structure the panel Struktur shows. */
      const structureId = () => (options.structure && options.structure()) || 'spatial';
      /** The name of the structure Struktur draws. */
      const structureName = () => (st.ifc ? ifcStructures.label(st.ifc) : modelStructure.label(structureId()));
      /**
       * Ändringar: the changed records of the file shown with their neighbours, and what only the other version has (dashed), each
       * with its kind. @returns {Promise<any>}
       */
      async function askChanges() {
        // The changes are the model's own file's (a linked model's are not compared here).
        const ch = options.changes && st.slot === 0 ? options.changes() : null;
        const groups = ch ? ch.groups.filter((g) => KINDS.includes(g.kind) && g.ids.length) : [];
        const otherGroups = ch && ch.other ? ch.other.groups.filter((g) => KINDS.includes(g.kind) && g.ids.length) : [];
        if (!groups.length && !otherGroups.length) return null;
        const kindOf = new Map();
        for (const g of groups) for (const id of g.ids) kindOf.set(String(id), g.kind);
        const ids = Array.from(kindOf.keys()).map(Number).slice(0, LIMIT);
        const here = ids.length ? await ifcStep.graphAsk('near', /** @type {string} */ (st.key), /** @type {any} */ (st.bytes), { ids, depth: 1, relNodes: st.relNodes, open: Array.from(st.open) }) : { nodes: [], edges: [], missing: [], capped: false };
        for (const n of here.nodes) if (kindOf.has(n.id)) n.change = kindOf.get(n.id);
        // What the file shown lacks comes from the other version, dashed: its own groups and the ids missing here.
        const there = new Map();
        for (const g of otherGroups) for (const id of g.ids) there.set(String(id), g.kind);
        for (const id of here.missing || []) if (!there.has(String(id))) there.set(String(id), kindOf.get(String(id)) || 'removed');
        if (there.size && ch && ch.other) {
          const away = await ifcStep.graphAsk('near', ch.other.key, ch.other.bytes, { ids: Array.from(there.keys()).map(Number).slice(0, LIMIT), depth: 0 });
          for (const n of away.nodes) {
            const id = here.nodes.some((x) => x.id === n.id) ? 'o:' + n.id : n.id;
            here.nodes.push(Object.assign({}, n, { id, other: 1, change: there.get(String(n.step)) || 'removed' }));
          }
        }
        return here;
      }
      /** Asks the mode's question again and draws the answer, when the view shows (otherwise when it shows next). */
      async function refresh() {
        if (!st.key) return;
        if (!visible()) { st.stale = true; return; }
        st.stale = false;
        const my = ++seq;
        st.busy = true; st.error = '';
        note(t('model.graph.reading'));
        let g = null;
        try { g = await ask(); } catch (err) {
          if (my !== seq) return;
          st.busy = false; st.error = String((err && err.message) || err);
          clear(); note(st.error); return;
        }
        if (my !== seq) return;
        st.busy = false;
        if (!g || !g.nodes.length) { st.graph = null; clear(); note(emptyNote()); return; }
        await draw(g, my);
        if (my !== seq) return;
        note(g.capped ? t('model.graph.capped', { n: fmt(LIMIT) }) : st.mode === 'rooms' || st.mode === 'flow' ? derivedNote(g) : st.mode === 'structure' ? t(st.ifc ? 'model.graph.ifc.note' : 'model.graph.structure.note', { name: structureName() }) : '');
        void askPresent();
        el.dispatchEvent(new CustomEvent('dm-graph-drawn', { bubbles: false }));
      }
      function emptyNote() {
        if (st.mode === 'near' || st.mode === 'records') return t('model.graph.near.none');
        if (st.mode === 'changes') return t('model.graph.changes.none');
        if (st.mode === 'rooms' || st.mode === 'flow') return t(`model.graph.${st.mode}.none`);
        if (st.mode === 'structure') return t('model.graph.structure.empty', { name: structureName() });
        return t('model.graph.empty');
      }
      function clear() {
        if (cy) { try { cy.destroy(); } catch (_e) { /* gone */ } cy = null; }
        replace(canvas);
        cardEl.hidden = true;
        el.dispatchEvent(new CustomEvent('dm-graph-drawn', { bubbles: false }));
      }

      // ---- the drawing ---------------------------------------------------------------------------------------------------------
      /** The style sheet: the class's colour, groups as labelled boxes, the change kinds and the chosen in their tokens. */
      function styleSheet() {
        const text = token('--dm-text', '#222'); const border = token('--dm-border', '#999'); const edge = token('--dm-border-input', '#7a8494'); const surface = token('--dm-surface', '#fff');
        const muted = token('--dm-text-muted', '#666'); const font = token('--dm-font-sans', 'sans-serif');
        const sheet = [
          { selector: 'node', style: { 'background-color': (ele) => colors.of(ele.data('key')), 'label': 'data(label)', 'font-family': font, 'font-size': 10, 'color': text, 'text-wrap': 'wrap', 'text-max-width': '160px', 'text-valign': 'bottom', 'text-margin-y': 4, 'text-background-color': surface, 'text-background-opacity': 0.85, 'text-background-padding': '1px', 'width': 20, 'height': 20, 'border-width': 1, 'border-color': border, 'min-zoomed-font-size': 7 } },
          { selector: 'node.dm-g-group', style: { 'shape': 'round-rectangle', 'width': 'label', 'height': 'label', 'padding': '8px', 'text-valign': 'center', 'text-margin-y': 0, 'text-background-opacity': 0, 'color': surface, 'font-weight': 600, 'background-opacity': 0.9 } },
          { selector: 'node.dm-g-more, node.dm-g-fold', style: { 'shape': 'round-rectangle', 'width': 'label', 'height': 'label', 'padding': '6px', 'text-valign': 'center', 'text-margin-y': 0, 'text-background-opacity': 0, 'background-color': surface, 'border-style': 'dashed', 'border-color': muted, 'color': muted } },
          // EXPRESS-G (P-98): the name in a box, a relationship in a rhombus, an attribute's line with an open circle, dashed when optional.
          { selector: 'node.dm-g-xg, node.dm-g-rel', style: { 'shape': 'rectangle', 'width': 'data(w)', 'height': 'data(h)', 'text-valign': 'center', 'text-margin-y': 0, 'text-background-opacity': 0, 'text-max-width': '190px', 'background-color': surface, 'border-width': 2, 'border-color': (ele) => colors.of(ele.data('key')) } },
          { selector: 'node.dm-g-rel', style: { 'shape': 'round-diamond', 'border-color': token('--dm-cat-5', '#56b4e9') } },
          { selector: 'node.dm-g-abs', style: { 'font-style': 'italic' } },
          { selector: 'node.dm-g-place', style: { 'shape': 'round-rectangle', 'width': 26, 'height': 26 } },
          { selector: ':parent', style: { 'background-opacity': 0.06, 'background-color': muted, 'border-color': border, 'label': 'data(label)', 'text-valign': 'top', 'font-weight': 600, 'font-size': 12 } },
          { selector: 'edge', style: { 'width': (ele) => Math.min(6, 1 + Math.log2(1 + (Number(ele.data('count')) || 1)) / 2), 'line-color': edge, 'target-arrow-color': edge, 'target-arrow-shape': 'triangle', 'arrow-scale': 0.8, 'curve-style': 'bezier', 'label': 'data(label)', 'font-family': font, 'font-size': 8, 'color': muted, 'text-rotation': 'autorotate', 'text-background-color': surface, 'text-background-opacity': 0.85, 'text-background-padding': '1px', 'min-zoomed-font-size': 8 } },
          { selector: 'edge.dm-g-xg', style: { 'width': 1, 'line-color': muted, 'target-arrow-color': muted, 'target-arrow-shape': 'circle', 'target-arrow-fill': 'hollow' } },
          { selector: 'edge.dm-g-opt', style: { 'line-style': 'dashed' } },
          { selector: 'edge.dm-g-sub', style: { 'width': 3, 'line-color': token('--dm-cat-1', '#0072b2'), 'target-arrow-color': token('--dm-cat-1', '#0072b2') } },
          { selector: 'edge.dm-g-und', style: { 'target-arrow-shape': 'none' } },
          { selector: 'edge.dm-g-inv', style: { 'line-style': 'dotted' } },
          { selector: 'node.dm-g-other', style: { 'border-style': 'dashed', 'background-opacity': 0.45 } },
          { selector: 'node.dm-g-hit', style: { 'border-width': 3, 'border-color': token('--dm-change-changed', '#e69f00') } },
        ];
        for (const k of KINDS) sheet.push({ selector: 'node.dm-g-' + k, style: { 'border-width': 4, 'border-color': token('--dm-change-' + k, '#999') } });
        sheet.push({ selector: 'node.dm-g-chosen, node:selected', style: { 'border-width': 4, 'border-color': token('--dm-change-selection', '#0072b2'), 'underlay-color': token('--dm-change-selection', '#0072b2'), 'underlay-opacity': 0.18, 'underlay-padding': 6 } });
        // The node the keyboard is at: a ring outside its own border.
        sheet.push({ selector: 'node.dm-g-current', style: { 'outline-width': 3, 'outline-color': token('--dm-focus', '#7fb0ea'), 'outline-offset': 3 } });
        return sheet;
      }
      /** The colour key of a node: its class, or in Klasser its category. @param {any} n */
      const keyOf = (n) => (st.mode === 'classes' ? n.cat || '' : n.c || '');
      /** A way between two rooms: its door with the width, or what it is. @param {any} e */
      const wayLabel = (e) => (e.door ? [e.door.n || e.door.c, e.door.w ? i18n.formatNumber(e.door.w, { maximumFractionDigits: 2 }) + ' m' : ''].filter(Boolean).join(' · ') : t('model.graph.way.' + e.type));
      /** @param {any} g @param {number} my */
      async function draw(g, my) {
        const cytoscape = await graphDraw.ensureCytoscape();
        if (my !== seq) return;
        st.graph = g;
        colors = graphDraw.colorMap({ labels: [] });
        const ids = new Set(g.nodes.map((n) => n.id));
        const express = st.mode === 'records' || (st.mode === 'structure' && !!st.ifc);
        const boxed = (n) => !n.group && !n.more && !n.fold && (express || isRelation(n));
        const nodes = g.nodes.map((n) => ({
          data: Object.assign({}, n, { id: n.id, label: labelOf(n, st.mode), key: keyOf(n) }, boxed(n) ? boxOf(labelOf(n, st.mode), isRelation(n)) : {}, st.mode === 'classes' && n.cat ? { parent: 'cat:' + n.cat } : {}),
          classes: [n.group ? 'dm-g-group' : '', n.more ? 'dm-g-more' : '', n.fold ? 'dm-g-fold' : '', n.s && !express ? 'dm-g-place' : '', boxed(n) ? (isRelation(n) ? 'dm-g-rel' : 'dm-g-xg') : '', n.abs ? 'dm-g-abs' : '', n.stuck ? 'dm-g-other' : '', n.other ? 'dm-g-other' : '', n.change ? 'dm-g-' + n.change : ''].filter(Boolean).join(' '),
        }));
        if (st.mode === 'classes') {
          const used = new Set(g.nodes.map((n) => n.cat).filter(Boolean));
          for (const c of CATEGORIES) if (used.has(c)) nodes.unshift({ data: /** @type {any} */ ({ id: 'cat:' + c, label: t('model.graph.cat.' + c), key: '', cat: c, kind: 'category' }), classes: '' });
        }
        const edges = g.edges.filter((e) => ids.has(e.s) && ids.has(e.t)).map((e, i) => ({
          data: { id: 'e' + i, source: e.s, target: e.t, type: e.type || '', count: e.count || 1, step: e.door ? e.door.id : null, door: e.door || null, label: st.mode === 'rooms' ? wayLabel(e) : st.mode === 'flow' ? (e.n ? t('model.graph.flow.run', { n: e.n }) : '') : e.count && st.mode === 'classes' ? [e.type, fmt(e.count)].filter(Boolean).join(' ') : e.type || '' },
          classes: [e.u ? 'dm-g-und' : '', express ? 'dm-g-xg' : '', e.o ? 'dm-g-opt' : '', e.sub ? 'dm-g-sub' : '', e.inv ? 'dm-g-inv' : ''].filter(Boolean).join(' '),
        }));
        if (cy) { try { cy.destroy(); } catch (_e) { /* gone */ } cy = null; }
        replace(canvas);
        cy = cytoscape({ container: canvas, elements: nodes.concat(edges), style: styleSheet(), wheelSensitivity: 0.3, minZoom: 0.05, maxZoom: 6, boxSelectionEnabled: false });
        cy.on('tap', 'node', (ev) => { const d = ev.target.data(); if (d.kind !== 'category') { keys.at(ev.target.id()); void chooseNode(d).catch(fail); } });
        // A double click unfolds or folds a place or an unfolded representation; a group, a rest and a folded node unfold with one.
        cy.on('dbltap', 'node', (ev) => { const d = ev.target.data(); if (d.kind !== 'category' && !d.group && !d.more && !d.fold) void toggle(d); });
        // A door between two rooms is an edge: chosen in the model, with its own card.
        cy.on('tap', 'edge', (ev) => { const d = ev.target.data('door'); if (d) void chooseNode({ id: String(d.id), step: d.id, c: d.c, n: d.n, g: d.g, x: 1, width: d.w }).catch(fail); });
        cy.on('tap', (ev) => { if (ev.target === cy) { st.chosen = null; cardEl.hidden = true; } });
        cy.on('resize', () => { if (cy && visible() && fitted === stands()) whole(); });
        runLayout();
        paint();
        if (st.query) find(st.query);
        if (st.chosen && cy.getElementById(st.chosen).nonempty()) card(cy.getElementById(st.chosen).data()); else cardEl.hidden = true;
        keys.drawn();
      }
      /** The layout chosen, or the mode's own. */
      function runLayout() {
        if (!cy) return;
        const name = st.layout === 'auto' ? layoutOf(st.mode, structureId(), st.ifc) : st.layout;
        try { cy.layout(layoutOptions(name)).run(); } catch (_e) { cy.layout({ name: 'grid', animate: false }).run(); }
        whole();
      }
      /** The whole graph in the view, and where that put it: another width shows it whole again as long as nobody has moved it. */
      let fitted = ''; const stands = () => JSON.stringify([cy.zoom(), cy.pan()]);
      function whole() {
        const at = cardEl.hidden ? null : besideCard();
        if (at) cy.viewport(at); else { cy.fit(undefined, 30); if (cy.zoom() > 1.5) { cy.zoom(1.5); cy.center(); } }
        fitted = stands();
      }
      /** The whole graph beside the card or over it, whichever shows it larger (G440); null while neither has room. */
      function besideCard() {
        const all = cy.elements().boundingBox(); const [w, h_] = [cy.width(), cy.height()]; const pad = 30; if (!all.w || !all.h) return null;
        const [right, top] = [cardEl.offsetLeft + cardEl.offsetWidth, cardEl.offsetTop];
        const fits = [{ x: right, y: 0, w: w - right, h: h_ }, { x: 0, y: 0, w, h: top }].filter((r) => r.w > 4 * pad && r.h > 4 * pad)
          .map((r) => ({ r, zoom: Math.min(1.5, (r.w - 2 * pad) / all.w, (r.h - 2 * pad) / all.h) })).sort((a, b) => b.zoom - a.zoom);
        if (!fits.length || fits[0].zoom < cy.minZoom()) return null;
        const { r, zoom } = fits[0];
        return { zoom, pan: { x: r.x + r.w / 2 - zoom * (all.x1 + all.w / 2), y: r.y + r.h / 2 - zoom * (all.y1 + all.h / 2) } };
      }
      /** The graph out from under the card, as long as nobody has moved it; after the time a second click of a double click has. */
      let aside = 0;
      function giveWay() {
        clearTimeout(aside);
        aside = window.setTimeout(() => {
          if (!cy || cy.destroyed() || cardEl.hidden || !visible() || fitted !== stands()) return;
          const [right, top] = [cardEl.offsetLeft + cardEl.offsetWidth, cardEl.offsetTop];
          if (cy.nodes().some((/** @type {any} */ n) => { const b = n.renderedBoundingBox(); return b.x1 < right && b.y2 > top; })) whole();
        }, 500);
      }
      /** The chosen records and the change kinds on the nodes drawn. */
      function paint() {
        if (!cy) return;
        const chosen = new Set(st.focus.map(String));
        const kinds = new Map();
        if (st.mode !== 'changes') for (const g of st.colors) for (const id of g.ids) kinds.set(String(id), g.kind);
        cy.batch(() => {
          cy.nodes().forEach((n) => {
            const step = n.data('step') !== undefined && n.data('step') !== null ? String(n.data('step')) : '';
            n.toggleClass('dm-g-chosen', (!!step && chosen.has(step) && !n.data('other')) || (st.chosen !== null && n.id() === st.chosen));
            if (st.mode !== 'changes') for (const k of KINDS) n.toggleClass('dm-g-' + k, !!step && kinds.get(step) === k);
          });
        });
      }

      // ---- the nodes -------------------------------------------------------------------------------------------------------------
      /**
       * A node clicked: a group, a rest or a folded representation unfolds; a record is chosen, in the model when it is an element
       * (or another object the inspector can show), and its card shows. @param {any} d
       */
      async function chooseNode(d) {
        if (d.group || d.more || d.fold) { await toggle(d); return; }
        st.chosen = d.id;
        card(d);
        paint();
        if (d.step && !d.other) await options.choose(linked() ? Object.assign({}, d, { step: fedId(d.step), slot: st.slot }) : d);
      }
      /** Unfolds or folds a node: a place, a group, the rest of a group, a folded or unfolded representation. @param {any} d */
      async function toggle(d) {
        const key = d.shut || d.id;
        // The two clicks of a double click are one unfolding, not two.
        const now = performance.now();
        if (lastToggle.key === key && now - lastToggle.at < 500) return;
        lastToggle = { key, at: now };
        if (d.shut) { st.open.delete(d.shut); }
        else if (d.more || d.fold || d.group) { if (st.open.has(key)) st.open.delete(key); else { st.open.add(key); st.shut.delete(key); } }
        else if (d.can) {
          if (d.open) { st.open.delete(key); st.shut.add(key); } else { st.shut.delete(key); st.open.add(key); }
        } else return;
        await refresh();
      }
      /** The card of the node chosen: its class, name, STEP id and GlobalId, its attributes in Poster, and what can be done with it. @param {any} d */
      function card(d) {
        const rows = [[t('model.graph.card.class'), d.c], d.n ? [t('model.graph.card.name'), d.n] : null, d.step ? [t('model.graph.card.step'), '#' + d.step] : null,
          d.g ? [t('model.graph.card.guid'), d.g] : null, d.count ? [t('model.graph.card.count'), fmt(d.count)] : null,
          d.width ? [t('model.graph.card.width'), i18n.formatNumber(d.width, { maximumFractionDigits: 3 }) + ' m'] : null,
          d.change ? [t('model.graph.card.change'), t('model.graph.change.' + d.change)] : null].filter(Boolean).concat((d.attrs || []).slice(0, 12));
        const facts = h('dl', { class: 'dm-graph-card-facts' }, ...rows.flatMap((r) => [h('dt', { text: String(r[0]) }), h('dd', { text: String(r[1]) })]));
        const buttons = [];
        if (d.step && !d.other) buttons.push(ui.button({ label: t('model.graph.grow'), icon: 'network', size: 'sm', title: t('model.graph.grow.node.tip'), 'data-model-graph-card-grow': '', onClick: () => growFrom(Number(d.step)) }));
        if (d.can || d.shut || d.group || d.more || d.fold) buttons.push(ui.button({ label: d.open || d.shut ? t('model.graph.fold.close') : t('model.graph.fold.open'), icon: d.open || d.shut ? 'minus' : 'plus', size: 'sm', title: t('model.graph.fold.tip'), 'data-model-graph-card-toggle': '', onClick: () => { void toggle(d); } }));
        if (d.step && !d.other) buttons.push(ui.button({ label: t('model.graph.show3d'), icon: 'box', size: 'sm', title: t('model.graph.show3d.tip'), 'data-model-graph-card-3d': '', onClick: () => { void Promise.resolve(options.show3d(fedId(d.step))).catch(fail); } }));
        const close = ui.button({ label: t('common.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('common.close'), onClick: () => { cardEl.hidden = true; } });
        replace(cardEl, h('div', { class: 'dm-graph-card-head' }, h('strong', { text: d.n || d.c || d.id }), close), facts, d.group || d.more ? null : ifcLinks.row(stepAttr.releaseOf((st.graph && st.graph.schema) || ''), d.c), buttons.length ? h('div', { class: 'dm-row-wrap' }, ...buttons) : null);
        cardEl.hidden = false; giveWay();
      }

      // ---- the tools -------------------------------------------------------------------------------------------------------------
      /** @param {string} mode */
      function setMode(mode) {
        if (!MODES.includes(mode) || mode === st.mode) return Promise.resolve();
        st.mode = mode;
        // A hierarchy of classes has no records to keep to.
        if (mode === 'records' && st.ifc && /** @type {any} */ (ifcStructures.byId(st.ifc)).tree) st.ifc = '';
        st.open = new Set(); st.shut = new Set(); st.more = new Set(); st.depth = 1; st.chosen = null;
        syncTools();
        cardEl.hidden = true;
        return refresh();
      }
      /** One of IFC's structures for Struktur and Poster, or '' for the panel's (all in Poster). @param {string} id */
      function setIfc(id) {
        const next = ifcStructures.byId(id) ? id : '';
        if (next === st.ifc) return Promise.resolve();
        st.ifc = next;
        st.open = new Set(); st.shut = new Set(); st.chosen = null;
        syncTools();
        cardEl.hidden = true;
        return withStructures() ? refresh() : Promise.resolve();
      }
      /** @param {number} n */
      function setLevel(n) {
        st.level = Math.max(1, Math.min(4, n));
        syncTools();
        return refresh();
      }
      /** @param {string} name */
      function setLayout(name) { st.layout = LAYOUTS.includes(name) ? name : 'auto'; runLayout(); }
      /** *Visa grannar*: a step further out from the chosen (in another mode than Grannskap and Poster: Grannskap from the chosen). */
      function grow() {
        if (st.mode !== 'near' && st.mode !== 'records') return setMode('near');
        st.depth = Math.min(6, st.depth + 1);
        return refresh();
      }
      /** *Visa grannar* on one record: its neighbours too, in Grannskap (or Poster when it shows). @param {number} id */
      function growFrom(id) {
        st.more.add(id);
        if (st.mode !== 'near' && st.mode !== 'records') {
          const keep = st.more;
          st.mode = 'near'; st.open = new Set(); st.shut = new Set(); st.depth = 1; st.more = keep;
          if (!st.focus.length) st.focus = [id];
          syncTools();
        }
        return refresh();
      }
      /** Återställ: the mode as it opens, everything folded and unfolded as it was, the mode's own layout. */
      function reset() {
        st.open = new Set(); st.shut = new Set(); st.more = new Set(); st.depth = 1; st.layout = 'auto'; st.chosen = null;
        cardEl.hidden = true;
        return refresh();
      }
      /** The nodes drawn whose name, class, STEP id or GlobalId hold the text, marked. @param {string} q */
      function find(q) {
        st.query = q; st.hits = []; st.hit = -1;
        if (!cy) { countEl.textContent = ''; return; }
        const low = q.trim().toLocaleLowerCase('sv');
        cy.batch(() => cy.nodes().forEach((n) => {
          const d = n.data();
          const hit = !!low && [d.n, d.c, d.g, d.step ? '#' + d.step : ''].some((x) => typeof x === 'string' && x.toLocaleLowerCase('sv').includes(low));
          n.toggleClass('dm-g-hit', hit);
          if (hit) st.hits.push(n.id());
        }));
        const said = () => { countEl.textContent = !low ? '' : st.hits.length + st.far.length ? t('model.graph.search.count', { n: fmt(st.hits.length + st.far.length) }) : t('model.graph.search.none'); };
        // The elements folded away in a group are found too, where the drawing can open the way to them.
        st.far = []; said(); st.farther = low && (st.mode === 'overview' || st.mode === 'structure') ? hidden(low).then((ids) => { if (st.query === q) { st.far = ids; if (st.hit < 0) said(); else told(); } }).catch((err) => D.log('model-graph', err)) : Promise.resolve();
      }
      /** The elements of the file shown whose name, class, tag or GlobalId hold the text and that are not drawn. @param {string} low @returns {Promise<number[]>} */
      async function hidden(low) {
        const file = st.files.find((f) => f.slot === st.slot); if (!file || !file.datasetId) return [];
        const like = `%${low.replace(/[%_]/g, ' ')}%`; const columns = ['namn', 'typ', 'tagg', 'guid'];
        const got = await (await D.require('data/datasets').ensureOpen(file.datasetId)).engine.exec(`select id from data where id is not null and (${columns.map((c) => c + ' like ?').join(' or ')}) order by id limit ${LIMIT}`, columns.map(() => like));
        const drawn = new Set(cy ? cy.nodes().map((n) => String(n.data('step') || '')) : []);
        return (got[0] ? got[0].values.map((r) => Number(r[0])) : []).filter((id) => !drawn.has(String(id)));
      }
      /** Which hit of how many. */
      const told = () => { countEl.textContent = t('model.graph.search.at', { i: fmt(st.hit + 1), n: fmt(st.hits.length + st.far.length) }); };
      /** The next hit (or the one before) chosen and in the middle. @param {number} dir */
      async function stepHit(dir) {
        // Among what is drawn it goes at once; past it, it waits for what lies folded away.
        const to = st.hit + dir; if (st.hit < 0 && dir < 0 || !(to >= 0 && to < st.hits.length)) await st.farther;
        const n0 = st.hits.length + st.far.length; if (!cy || !n0) return;
        const next = (st.hit < 0 && dir < 0 ? n0 - 1 : st.hit + dir + n0) % n0;
        if (next >= st.hits.length) {
          // Folded away: the way to it is opened, and the search goes on from there among what is drawn then.
          const id = st.far[next - st.hits.length]; const q = st.query;
          st.focus = [id]; st.chosen = null; await refresh(); if (!cy) return; find(q); await st.farther; if (!cy) return;
          const at = st.hits.findIndex((x) => String(cy.getElementById(x).data('step')) === String(id)); if (at < 0) return;
          st.hit = at;
        } else st.hit = next;
        const n = cy.getElementById(st.hits[st.hit]);
        if (n.empty()) return;
        cy.center(n);
        told();
        void chooseNode(n.data()).catch(fail);
      }
      /** Exportera bild: what is drawn, where it is drawn, as PNG or SVG. @param {'png'|'svg'} format */
      async function exportImage(format) {
        if (!cy || !st.graph) { ui.toast.show(t('model.graph.export.none'), { kind: 'info' }); return null; }
        const shown = cy.nodes().filter((n) => !n.isParent());
        const g = { nodes: shown.map((n) => ({ id: n.id(), name: String(n.data('label') || '').replace(/\n/g, ' '), label: n.data('key'), box: n.data('w') ? { w: n.data('w'), h: n.data('h'), rhombus: n.hasClass('dm-g-rel'), lines: String(n.data('label') || '').split('\n') } : null })),
          edges: cy.edges().map((e) => ({ source: e.data('source'), target: e.data('target'), label: e.hasClass('dm-g-xg') ? e.data('label') : '', open: e.hasClass('dm-g-xg'), dashed: e.hasClass('dm-g-opt') })) };
        const positions = new Map(shown.map((n) => [n.id(), [n.position('x'), n.position('y')]]));
        const shownFile = st.slot ? st.files.find((f) => f.slot === st.slot) : null;
        const title = t('model.graph.export.title', { name: shownFile ? shownFile.name : options.name ? options.name() : '', mode: t('model.graph.mode.' + st.mode) });
        const svg = graphDraw.svgFor(g, positions, colors, { labels: true, directed: true, title });
        const blob = format === 'png' ? await vizExport.svgToPng(svg, { scale: 2 }) : vizExport.svgBlob(await vizExport.svgWithFonts(svg));
        const filename = files.safeName(title, format);
        files.download(blob, filename);
        ui.toast.show(t('model.graph.export.done', { name: filename }), { kind: 'ok' });
        return { blob, filename };
      }

      // ---- with the model view -----------------------------------------------------------------------------------------------
      /**
       * The model's chosen elements, chosen here too: marked where they are drawn; Grannskap and Poster grow from them anew, Översikt
       * and Struktur unfold the way to them. `from: 'graph'` (a click here) changes nothing but the marks. With links the ids are
       * federated: those of the file shown are kept, and an element of another file chosen in 3D or Struktur (`from` 'draw' or
       * 'structure') shows its file. @param {number[]} ids @param {{from?: string}} [opts]
       */
      function select(ids, opts = {}) {
        const all = (ids || []).map(Number).filter((x) => x > 0);
        st.given = all;
        if (linked() && all.length && (opts.from === 'draw' || opts.from === 'structure')) {
          const slot = federation.split(all[all.length - 1]).slot;
          if (slot !== st.slot && st.files.some((f) => f.slot === slot)) {
            void useFile(slot, { quiet: true });
            void refresh();
            return;
          }
        }
        const next = local(all);
        const same = next.length === st.focus.length && next.every((x, i) => x === st.focus[i]);
        st.focus = next;
        if (opts.from !== 'graph') st.chosen = null;
        if (same || opts.from === 'graph') { paint(); return; }
        const drawn = cy ? next.every((id) => cy.nodes().some((n) => String(n.data('step')) === String(id))) : false;
        if (st.mode === 'near' || st.mode === 'records') { st.more = new Set(); st.depth = 1; void refresh(); return; }
        if ((st.mode === 'overview' || st.mode === 'structure' || st.mode === 'flow') && next.length && !drawn) { void refresh(); return; }
        paint();
        const last = next.length ? next[next.length - 1] : null;
        if (cy && last !== null && visible()) { const n = cy.nodes().filter((x) => String(x.data('step')) === String(last)); if (n.nonempty()) cy.center(n); }
      }
      /**
       * The change kinds by STEP id (federated with links): [{kind, ids}], kept to the file shown; Ändringar asks again.
       * @param {Array<{kind: string, ids: number[]}>} groups
       */
      function setColors(groups) {
        st.givenColors = (groups || []).filter((g) => g && KINDS.includes(g.kind) && Array.isArray(g.ids) && g.ids.length);
        st.colors = linked() ? st.givenColors.map((g) => ({ kind: g.kind, ids: local(g.ids) })).filter((g) => g.ids.length) : st.givenColors;
        if (st.mode === 'changes') void refresh(); else paint();
      }
      /** The panel Struktur chose another structure: Struktur follows. */
      function structureChanged() { if (st.mode === 'structure' && !st.ifc) void refresh(); }
      /** The navigation of the view bar over the drawing: a third of the view a step, zoom about the middle, fit, choose. */
      function actions() {
        const size = () => ({ w: canvas.clientWidth || 1, ht: canvas.clientHeight || 1 });
        const pan = (fx, fy) => { if (cy) { const { w, ht } = size(); cy.panBy({ x: -fx * w, y: -fy * ht }); } };
        const zoom = (k) => { if (cy) { const { w, ht } = size(); cy.zoom({ level: cy.zoom() * k, renderedPosition: { x: w / 2, y: ht / 2 } }); } };
        return {
          panLeft: () => pan(-1 / 3, 0), panRight: () => pan(1 / 3, 0), panUp: () => pan(0, -1 / 3), panDown: () => pan(0, 1 / 3),
          zoomIn: () => zoom(1.25), zoomOut: () => zoom(0.8), fit: () => { if (cy) whole(); },
        };
      }
      // The colours are read when the graph is drawn: the other theme's are put on the nodes as they stand.
      const unTheme = D.require('ui/theme').onChange(() => { if (cy) { colors = graphDraw.colorMap({ labels: [] }); cy.style(styleSheet()); paint(); } });
      function destroy() {
        seq++; unTheme();
        clearTimeout(searchTimer);
        if (cy) { try { cy.destroy(); } catch (_e) { /* gone */ } cy = null; }
        ifcStep.graphStop();
        el.remove();
      }

      return { el, tools, show, refresh, select, setColors, useFile, setMode, setIfc, setLevel, setLayout, structureChanged, grow, growFrom, reset, toggle, find, exportImage, actions, destroy, state: st, get cy() { return cy; } };
    }

    return { create, filesOf, MODES, KINDS, LAYOUTS, labelOf, layoutOf };
  });
})();
