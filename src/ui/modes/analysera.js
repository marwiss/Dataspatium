// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Analysera": code and statistics, in five tabs that share the same layout:
 *   R      (WebR): editor on top, console output with inline plots below, saved R scripts in the object
 *                  panel, session info and snippets in the inspector.
 *   Python (Pyodide, a component fetched on first use): the same console for Python (data/python-bridge).
 *   SQL    (SQLite): editor on top, result table below; SELECT shows rows, other statements change the
 *                  selected dataset as a logged recipe step. Saved SQL scripts, dataset columns in the inspector.
 *   Regex: regular expressions tried on a column and applied as recipe steps (ui/analysis/regex-panel.js).
 *   Anteckningsbok: notebooks with text, R, Python and SQL cells (ui/analysis/notebook-panel.js); always last.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/analysera', ['ui/base', 'data/r-bridge', 'data/python-bridge', 'data/recipes', 'presets', 'analysis/notebooks', 'ui/analysis/notebook-panel', 'ui/analysis/regex-panel', 'ui/analysis/stats-panel', 'ui/analysis/text-panel', 'ui/analysis/images-panel', 'ui/analysis/geo-panel', 'ui/analysis/plan-panel', 'ui/analysis/graph-panel', 'ui/analysis/model-tools', 'viz/leaflet', 'data/kinds', 'platform/tier', 'ui/pane-sections', 'ui/analysis/tool-list'], (base, rb, pb, recipes, presets, notebooks, notebookPanel, regexPanelModule, statsPanelModule, textPanelModule, imagesPanelModule, geoPanelModule, planPanelModule, graphPanelModule, modelTools, leaflet, kinds, tier, paneSections, toolListModule) => {
    const { h, t, i18n, replace } = base;
    /** The two code consoles share one implementation; these are their bridges and texts. */
    const bridges = { r: rb.bridge, python: pb.bridge };
    const CONSOLE = {
      r: { icon: 'terminal', title: 'analysera.tabs.r', status: 'analysera.status.', restart: 'analysera.restart', restarted: 'analysera.restarted', restartHint: 'analysera.restart.hint', stopHint: 'analysera.stop.hint', stopping: 'analysera.stopping', noSab: 'analysera.no.sab', outputEmpty: 'analysera.output.empty', placeholder: 'analysera.editor.placeholder', session: 'analysera.session', functions: 'analysera.functions', fn: 'analysera.fn.', datasetCreated: 'analysera.dataset.created', snippets: 'rSnippets', readSnippet: (name) => `df <- dm_read(${JSON.stringify(name)})\n`, prefix: 'R' },
      python: { icon: 'code', title: 'python.title', status: 'python.status.', restart: 'python.restart', restarted: 'python.restarted', restartHint: 'python.restart.hint', stopHint: 'python.stop.hint', stopping: 'python.stopping', noSab: 'python.no.sab', outputEmpty: 'python.output.empty', placeholder: 'python.editor.placeholder', session: 'python.session', functions: 'python.functions', fn: 'python.fn.', datasetCreated: 'python.dataset.created', snippets: 'pythonSnippets', readSnippet: (name) => `df = dm_read(${JSON.stringify(name)})\n`, prefix: 'Python' },
    };
    const CODE_LANGS = ['r', 'python'];
    /** R ships in the folder and starts when its tab opens; Python is fetched on the user's action (Start or Run). */
    const AUTOSTART = { r: true, python: false };
    const SCRIPT_LANGS = ['r', 'python', 'sql'];
    const SQL_LIMIT = 5000;
    const SQL_FUNCTIONS = ['regexp', 'regexp_replace', 'dm_parse_number', 'dm_parse_date', 'dm_fix_encoding', 'dm_title', 'dm_squish', 'dm_round', 'dm_pad', 'dm_date_part', 'dm_date_diff', 'dm_valid_id', 'dm_regex_test', 'dm_regex_extract', 'dm_regex_count', 'dm_regex_split'];

    function createMode(ctx) {
      const { ui, services, store, shell } = ctx;
      let slots = null; let unsubStore = null; const unsubBridges = [];
      let tab = 'stats';
      /** Per-language editor state (scripts, current script, unsaved draft, live elements). */
      const consoleState = () => ({ scripts: [], current: { id: null, name: '', code: '' }, draft: '', editor: null, nameInput: null, outputEl: null, statusEl: null, runBtn: null, stopBtn: null, startBtn: null });
      const st = {
        r: consoleState(),
        python: consoleState(),
        sql: { scripts: [], current: { id: null, name: '', code: '' }, draft: '', editor: null, nameInput: null, target: 'local' },
      };
      let sqlOut = null; let sqlSaveBtn = null; let sqlResult = null; let sqlTurn = 0; let sqlRunBtn = null; let sqlBadge = null;
      let nbList = []; let nbView = null; let notebook = null; let unsubNb = null;
      /** The Regex tab keeps its pattern and choices while the mode is open in other tabs. */
      let rxPanel = null;
      function regexPanel() {
        if (!rxPanel) {
          rxPanel = regexPanelModule.create(ctx, {
            openTab: (lang, code) => store.set({ pendingCode: { lang, code } }),
            rerender: () => { if (slots && tab === 'regex') { renderCenter(); renderRight(); } },
            rerenderRight: () => { if (slots && tab === 'regex') renderRight(); },
          });
        }
        return rxPanel;
      }
      /** Tools per dataset kind (after Regex, before the notebook): Text for documents, Bilder for image collections. */
      /** The tool tab a kind brings with it; which kind has which comes from data/kinds. */
      const KIND_TABS = { model: { id: 'model', label: 'analysera.tabs.model', icon: 'ruler' }, text: { id: 'text', label: 'analysera.tabs.text', icon: 'text-search' }, images: { id: 'images', label: 'analysera.tabs.images', icon: 'images' }, plan: { id: 'plan', label: 'analysera.tabs.plan', icon: 'layers' }, graph: { id: 'graph', label: 'analysera.tabs.graph', icon: 'share-2' } };
      let txPanel = null; let imPanel = null; let plPanel = null; let grPanel = null; let cyPanel = null; let tabsEl = null; /** @type {any} */ let codeEl = null;
      function textPanel() { if (!txPanel) txPanel = textPanelModule.create(ctx, { rerenderRight: () => { if (slots && tab === 'text') renderRight(); } }); return txPanel; }
      function imagesPanel() { if (!imPanel) imPanel = imagesPanelModule.create(ctx, { rerenderRight: () => { if (slots && tab === 'images') renderRight(); } }); return imPanel; }
      function planPanel() { if (!plPanel) plPanel = planPanelModule.create(ctx, { rerenderRight: () => { if (slots && tab === 'plan') renderRight(); } }); return plPanel; }
      let stPanel = null;
      function statsPanel() { if (!stPanel) stPanel = statsPanelModule.create(ctx, { rerenderRight: () => { if (slots && tab === 'stats') renderRight(); } }); return stPanel; }
      let moPanel = null;
      /** The model's tools are a group of their own, far larger than the rest, loaded the first time one is opened (A7). */
      let modelComing = false; /** The tool pressed in the list while they were on their way. */ let toolComing = '';
      const WAITING = { center: () => ({ head: null, body: h('div', { class: 'dm-stack', 'data-model-tools-loading': '' }, h('dm-progress', { indeterminate: true, label: t('common.loading') })) }), inspector: () => [], datasetChanged() {} };
      function modelPanel() {
        if (D.groups.loaded('analysera')) { if (!moPanel) moPanel = D.require('ui/analysis/model-panel').create(ctx, { rerenderRight: () => { if (slots && tab === 'model') renderRight(); } }); return moPanel; }
        if (!modelComing) {
          modelComing = true;
          D.ensure(['analysera']).then(() => { const tool = toolComing; toolComing = ''; if (!slots || tab !== 'model') return; renderCenter(); renderLeft(); renderRight(); if (tool) goTool('model', tool); },
            (err) => { D.require('ui/overlays').failed(shell, err); const at = slots && tab === 'model' ? slots.center.querySelector('[data-model-tools-loading]') : null; if (at) replace(at, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); }).finally(() => { modelComing = false; });
        }
        return WAITING;
      }
      // Graphs get two tabs: Cypher (a query language, placed after SQL) and Graf (the code-free tools, after Regex).
      function graphPanel() { if (!grPanel) grPanel = graphPanelModule.create(ctx, { mode: 'tools', rerenderRight: () => { if (slots && tab === 'graph') renderRight(); } }); return grPanel; }
      function cypherPanel() { if (!cyPanel) cyPanel = graphPanelModule.create(ctx, { mode: 'cypher', rerenderRight: () => { if (slots && tab === 'cypher') renderRight(); } }); return cyPanel; }
      /** The Geo tab appears for tables with geometry or coordinates (checked when the selection changes). */
      let gPanel = null; let geoOk = false; let geoFor = ''; let userChose = false;
      function geoPanel() { if (!gPanel) gPanel = geoPanelModule.create(ctx, { rerenderRight: () => { if (slots && tab === 'geo') renderRight(); } }); return gPanel; }
      /** What the data is good for decides which tabs are offered and, until the user has chosen, which one opens. */
      async function checkGeo() {
        const ds = selectedDataset();
        const key = ds ? ds.id + ':' + ds.updatedAt : '';
        if (key === geoFor) return;
        geoFor = key; geoOk = false; startAt = '';
        if (ds) {
          const facetsMod = D.require('data/facets');
          const list = await facetsMod.detect(ds.id).catch(() => []);
          if (geoFor !== key) return;
          geoOk = list.some((f) => f.id === 'spatial' && f.on);
          if (slots) {
            const next = await facetsMod.startTab(ds.id).catch(() => null);
            if (geoFor !== key || !slots) return;
            startAt = next && areaOf(next) === 'tools' ? next : '';
            // A tab chosen while the start tab was being worked out stays.
            if (next && !userChose && chosenFor !== ds.id && next !== tab && tier.shows('tab:' + next)) { tab = next; renderCenter(); renderLeft(); renderRight(); return; }
          }
        }
        refreshTabs();
      }
      /** Whether a kind's tool has something to do for a dataset. Text reads collections of documents; a table's own text is for Regex. */
      const servesKind = (id, ds) => kinds.ownTab(ds) === id || (id === 'cypher' && !!kinds.of(ds).cypher);
      const KIND_TAB_IDS = ['text', 'images', 'plan', 'geo', 'graph', 'cypher', 'model', 'stats'];
      const kindPanel = () => (tab === 'stats' ? statsPanel() : tab === 'model' ? modelPanel() : tab === 'text' ? textPanel() : tab === 'images' ? imagesPanel() : tab === 'plan' ? planPanel() : tab === 'geo' ? geoPanel() : tab === 'graph' ? graphPanel() : tab === 'cypher' ? cypherPanel() : null);
      /** Kod: R, Python, SQL (then Cypher for a graph) and Regex, in this order; those the tier in effect hides left out (platform/tier, the entries `tab:<id>`). */
      function codeTabs() {
        const ds = selectedDataset(); const isGraph = (!!ds && !!kinds.of(ds).cypher) || tab === 'cypher';
        return [{ id: 'r', label: t('analysera.tabs.r'), icon: 'terminal' }, { id: 'python', label: t('analysera.tabs.python'), icon: 'code' }, { id: 'sql', label: t('analysera.tabs.sql'), icon: 'database' }].concat(isGraph ? [{ id: 'cypher', label: t('analysera.tabs.cypher'), icon: 'git-branch' }] : []).concat([{ id: 'regex', label: t('analysera.tabs.regex'), icon: 'regex' }])
          .filter((x) => tier.shows('tab:' + x.id));
      }
      const CODE_TABS = ['r', 'python', 'sql', 'cypher', 'regex'];
      /** The one row over everything (A1): the tools, which the object panel lists, the code, and the notebook, always last because it joins pieces from the others. @param {string} id a tab @returns {'tools'|'code'|'notebook'} */
      const areaOf = (id) => (id === 'notebook' ? 'notebook' : CODE_TABS.includes(id) ? 'code' : 'tools');
      const areas = () => [{ id: 'tools', label: t('analysera.tabs.tools'), icon: 'ruler' }].concat(codeTabs().length ? [{ id: 'code', label: t('analysera.tabs.code'), icon: 'code' }] : []).concat(tier.shows('tab:notebook') ? [{ id: 'notebook', label: t('analysera.tabs.notebook'), icon: 'file-text' }] : []);
      /** The language used last, kept in the browser. */
      let lang = '';
      services.idb.getSetting('analysera.lang', '').then((v) => { if (!lang && CODE_TABS.includes(v)) lang = v; }).catch(() => {});
      /** The tools left for code or the notebook, and the dataset they were open for: they are the ones to come back to. */ let left = { tab: '', id: '' };
      /** The dataset a tool was last chosen for: its start tools do not take that place when they are known late. */ let chosenFor = '';
      /** The tools the dataset chosen starts with (data/facets), once it is known. */ let startAt = '';
      /** The tab an area opens with. @param {string} area */
      function tabIn(area) {
        if (area === 'notebook') return 'notebook';
        if (area === 'code') { const list = codeTabs().map((x) => x.id); return list.includes(lang) ? lang : list[0]; }
        const ds = selectedDataset(); if (!ds) return 'stats'; const to = left.id === ds.id && left.tab ? left.tab : startAt || kinds.ownTab(ds); return tier.shows('tab:' + to) ? to : 'stats';
      }
      /** The tools of each kind's tab, as their panels list them; the model's are apart, since they take their wish from the store. */
      const FAMILIES = /** @type {Array<[string, any, string]>} */ ([['stats', statsPanelModule, 'stats.tool.'], ['text', textPanelModule, 'text.tool.'], ['images', imagesPanelModule, 'images.tool.'], ['geo', geoPanelModule, 'geo.tool.'], ['plan', planPanelModule, 'plan.tool.'], ['graph', graphPanelModule, 'graph.tool.']]);
      const KIND_LABEL = { stats: 'analysera.tabs.stats', geo: 'analysera.tabs.geo' };
      const labelOf = (id) => t(KIND_LABEL[id] || KIND_TABS[id].label);
      /** The tools for the dataset chosen: its kind's own, and Geo where it has places. The tab that is open is always among them. */
      function toolGroups() {
        const ds = selectedDataset(); const own = ds ? kinds.ownTab(ds) : 'stats'; const at = [own];
        if (geoOk || tab === 'geo') at.push('geo');
        if (areaOf(tab) === 'tools' && !at.includes(tab)) at.push(tab);
        return at.filter((id) => tier.shows('tab:' + id)).flatMap((id) => {
          if (id === 'model') return modelTools.groupsFor(ds).map((g) => ({ id: 'model:' + g.id, label: g.label, tools: g.tools.filter((x) => !modelTools.CHECK_TOOLS.includes(x)).map((x) => ({ id: 'model:' + x, label: modelTools.toolText(x), at: id, tool: x })) }));
          const family = FAMILIES.find((f) => f[0] === id); if (!family) return [];
          const ids = id === 'geo' ? family[1].TOOLS.filter((x) => tier.shows('geo:' + x)) : id === 'plan' ? D.require('analysis/plan-tables').toolsFor(ds) : family[1].TOOLS;
          return [{ id, label: labelOf(id), tools: ids.map((x) => ({ id: id + ':' + x, label: t(family[2] + x), at: id, tool: x })) }];
        });
      }
      const pickEl = () => (slots ? /** @type {any} */ (slots.center.querySelector('[data-tool-pick]')) : null);
      const toolNow = () => { const el = areaOf(tab) === 'tools' ? pickEl() : null; return el && el.active ? tab + ':' + el.active : ''; };
      /** @type {any} */ let toolsView = null;
      const toolsList = () => toolsView || (toolsView = toolListModule.create({ groups: toolGroups, active: toolNow, open: (at, tool) => goTool(at, tool) }));
      /** A tool opened in the mode as it stands. @param {string} at @param {string} tool */
      function goTool(at, tool) {
        if (tab !== at) { leaveTab(); tab = at; userChose = true; renderCenter(); renderLeft(); renderRight(); }
        if (at === 'model' && !D.groups.loaded('analysera')) { toolComing = tool; return; }
        const el = pickEl(); if (el) { el.active = tool; el.dispatchEvent(new CustomEvent('dm-change', { detail: { id: tool }, bubbles: true })); }
      }
      /** The list marks the tool that is open, and the page is named after it. */
      function markTool() {
        if (!slots || areaOf(tab) !== 'tools') return;
        if (toolsView) toolsView.refresh();
        const el = pickEl(); if (el) el.beside(labelOf(tab), toolGroups().flatMap((g) => g.tools.filter((x) => x.at !== tab).map((x) => Object.assign({ group: g.label }, x))));
        const on = el && el.tabs.find((/** @type {any} */ x) => x.id === el.active); const head = slots.center.querySelector('.dm-page-head h1');
        const word = on && head ? Array.from(head.childNodes).find((n) => n.nodeType === 3 && String(n.nodeValue).trim()) : null; if (word) word.nodeValue = on.label;
      }

      /** The workspace that is listened to for a tool chosen. @type {any} */ let toolEvents = null;
      function activate(s) {
        slots = s; if (toolEvents !== s.center) { toolEvents = s.center; s.center.addEventListener('dm-change', (/** @type {any} */ e) => { if (slots && e.target === pickEl()) { chosenFor = (selectedDataset() || { id: '' }).id; toolsList().used(tab + ':' + e.detail.id); markTool(); } });
          s.center.addEventListener('dm-tool', (/** @type {any} */ e) => { if (slots) goTool(e.detail.at, e.detail.tool); }); }
        // Opens in the dataset's own tool, so R does not start for someone who came to read a document.
        const opening = selectedDataset();
        // With nothing chosen the forms open rather than a console of code (P-2394).
        if (!userChose) tab = opening ? kinds.ownTab(opening) : 'stats';
        // A check asked for in Hantera (the card Validera modellen) opens the model tools, as a tab the user chose.
        const askedTool = store.get().openModelTool;
        if (askedTool && opening && askedTool.datasetId === opening.id && kinds.shown(opening)) { tab = 'model'; userChose = true; }
        // A tab the tier hides now (after the tier was lowered) gives way to the statistics.
        if (!tier.shows('tab:' + tab)) tab = 'stats';
        geoFor = '';
        unsubStore = store.subscribe((state, changed) => {
          if (changed.includes('pendingCode')) takePending();
          if (!changed.includes('datasets') && !changed.includes('selectedId')) return;
          // Another kind's own tool has nothing to do for the dataset now chosen: that one's own takes over, also from a tab chosen by hand.
          const now = changed.includes('selectedId') ? selectedDataset() : null;
          // Geo measures what has places: a document, a building model or a graph chosen from there has its own tool instead.
          if (now && (KIND_TABS[tab] || tab === 'cypher' || (tab === 'geo' && ['text', 'model', 'graph'].includes(kinds.ownTab(now)))) && !servesKind(tab, now)) {
            const own = kinds.ownTab(now); tab = tier.shows('tab:' + own) ? own : 'stats'; userChose = false;
            renderCenter(); renderLeft(); renderRight(); checkGeo(); return;
          }
          renderLeft(); waits();
          checkGeo();
          refreshTabs();
          if (tab === 'sql') { updateSqlHead(); if (changed.includes('selectedId')) renderRight(); }
          if (tab === 'notebook' && changed.includes('datasets')) renderRight();
          if (tab === 'regex') { regexPanel().datasetChanged(); if (changed.includes('selectedId')) { renderCenter(); renderRight(); } }
          if (KIND_TAB_IDS.includes(tab)) { kindPanel().datasetChanged(); if (changed.includes('selectedId')) { renderCenter(); renderRight(); } }
        });
        for (const lang of CODE_LANGS) unsubBridges.push(bridges[lang].on((type, payload) => onBridgeEvent(lang, type, payload)));
        unsubNb = notebooks.subscribe(async () => { nbList = await notebooks.list(); if (tab === 'notebook') { renderLeft(); if (!notebook) renderCenter(); } });
        render();
        for (const lang of SCRIPT_LANGS) services.idb.listScripts(lang).then((list) => { st[lang].scripts = list; renderLeft(); });
        notebooks.list().then((list) => { nbList = list; renderLeft(); if (tab === 'notebook' && !notebook) renderCenter(); });
        if (AUTOSTART[tab]) startEngine(tab);
        takePending();
        takeNotebook();
        checkGeo();
      }
      function deactivate() {
        for (const lang of SCRIPT_LANGS) { const v = st[lang]; if (v.editor) v.draft = v.editor.value; v.editor = null; v.nameInput = null; }
        for (const lang of CODE_LANGS) { const v = st[lang]; v.statusEl = null; v.runBtn = null; v.stopBtn = null; v.startBtn = null; }
        // What the consoles said is kept, as the answer of SQL is: a person goes to look at something and comes back.
        if (nbView) { notebook = nbView.notebook; nbView.destroy(); nbView = null; }
        if (rxPanel) rxPanel.destroy();
        if (txPanel) txPanel.destroy();
        if (imPanel) imPanel.destroy();
        if (gPanel) gPanel.destroy();
        slots = null; tabsEl = null; codeEl = null; sqlOut = null; sqlSaveBtn = null; sqlRunBtn = null; sqlBadge = null;
        if (unsubStore) unsubStore();
        while (unsubBridges.length) unsubBridges.pop()();
        if (unsubNb) unsubNb();
      }

      // ---- notebooks ----
      async function newNotebook() {
        const name = await ui.dialog.prompt(t('nb.new.prompt'), { title: t('nb.new'), value: '', required: true });
        if (!name || !name.trim()) return;
        const saved = await notebooks.save(notebooks.create(name.trim(), selectedDataset()));
        shell.log(t('nb.saved', { name: saved.name }), 'ok');
        openNotebook(saved);
      }
      function openNotebook(record) {
        // As a tab the user chose: the start tab worked out meanwhile (checkGeo) does not take its place.
        notebook = record; tab = 'notebook'; userChose = true;
        renderCenter(); renderLeft(); renderRight();
      }
      async function importNotebook() {
        const [file] = await services.files.pick({ accept: '.json' });
        if (!file) return;
        try {
          const read = await notebooks.importJson(await file.text());
          // A number after the name when another has it, as for charts and dashboards (L47).
          const taken = new Set((await notebooks.list()).filter((x) => x.id !== read.id).map((x) => x.name)); let name = read.name; for (let n = 2; taken.has(name); n++) name = `${read.name} (${n})`;
          const nb = name === read.name ? read : await notebooks.save(Object.assign({}, read, { name })); const msg = t('nb.imported', { name });
          shell.log(msg, 'ok'); ui.toast.show(msg, { kind: 'ok' }); openNotebook(nb);
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** The saved notebooks as rows, in the panel and, while none is open, in the middle. */
      const notebookList = () => h('div', { class: 'dm-list' }, nbList.map((n) => h('button', { type: 'button', class: 'dm-list-item', 'aria-current': notebook && notebook.id === n.id ? 'true' : null, onclick: () => openNotebook(n) },
        ui.icon('file-text', 16), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: n.name }), h('span', { class: 'dm-list-sub dm-truncate', text: [t('nb.cells', { n: (n.cells || []).length }), n.datasetName].filter(Boolean).join(' · ') })))));
      /** The notebooks, a section of the object panel (F589). */
      function notebookSection() {
        return { id: 'notebooks', title: t('nb.title'), actions: [ui.button({ label: t('nb.new'), icon: 'plus', size: 'sm', 'icon-only': true, variant: 'ghost', onClick: newNotebook })],
          content: [notebookList(),
          h('div', { class: 'dm-row' }, ui.button({ title: t('tip.nb.import'), label: t('nb.import'), icon: 'upload', size: 'sm', onClick: importNotebook }))] };
      }
      function renderNotebook() {
        if (nbView) { nbView.destroy(); nbView = null; }
        if (!notebook) {
          const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('file-text', 20), t('nb.title')));
          if (nbList.length) {
            head.append(h('span', { class: 'dm-grow' }), ui.button({ title: t('tip.nb.new'), label: t('nb.new'), icon: 'plus', variant: 'primary', onClick: newNotebook }));
            return { head, body: h('div', { class: 'dm-stack', 'data-notebooks': '' }, notebookList()) };
          }
          return { head, body: h('dm-empty-state', { icon: 'file-text', heading: t('nb.title'), text: t('nb.empty') }, ui.button({ title: t('tip.nb.new'), label: t('nb.new'), icon: 'plus', variant: 'primary', onClick: newNotebook })) };
        }
        nbView = notebookPanel.create(ctx, { notebook, onDeleted: () => { notebook = null; renderCenter(); renderLeft(); renderRight(); }, onSaved: (saved) => { if (notebook && notebook.id === saved.id) notebook = saved; }, log: (m, k) => shell.log(m, k) });
        nbView.start();
        return { head: nbView.headEl, body: nbView.bodyEl };
      }
      /** Start a console's engine when its tab opens; a failure is told, and shown in the badge. */
      function startEngine(lang) { bridges[lang].start().catch((err) => D.require('ui/overlays').failed(shell, err, CONSOLE[lang].prefix)); }
      /** A notebook handed over through the store (Härkomst). */
      async function takeNotebook() {
        const id = store.get().openNotebookId;
        if (!id || !slots) return;
        store.set({ openNotebookId: null });
        const record = await notebooks.get(id);
        if (record) openNotebook(record);
      }
      /** Code handed over through the store (the beginner's course, the Regex tab): added to its tab's editor and optionally run. */
      function takePending() {
        const p = store.get().pendingCode;
        if (!p || !st[p.lang] || !slots) return;
        store.set({ pendingCode: null });
        const v = st[tab]; if (v && v.editor) v.draft = v.editor.value;
        const target = st[p.lang];
        const existing = (target.draft || target.current.code || '').trim();
        if (!existing.includes(p.code.trim())) target.draft = existing ? existing + '\n\n' + p.code : p.code;
        tab = p.lang;
        userChose = true;
        render();
        if (AUTOSTART[tab]) startEngine(tab);
        if (p.run) { if (tab === 'sql') runSql({ code: p.code }); else run(tab, { code: p.code }); }
      }
      function selectedDataset() { const state = store.get(); return state.datasets.find((d) => d.id === state.selectedId) || null; }

      function onBridgeEvent(lang, type, payload) {
        if (type === 'state' || type === 'progress') updateStatus(lang);
        // webR's canvas device sends drawing batches while a command runs; show them at once.
        if (type === 'plot' && payload.key === null && st[lang].outputEl) appendEntries(lang, [{ kind: 'plot', canvas: payload.canvas, key: null }]);
        if (type === 'state' && payload.state === 'ready' && tab === lang) renderRight();
      }

      function render() { if (!slots) return; checkGeo(); renderLeft(); renderCenter(); renderRight(); }

      // ---- left: datasets and scripts of the active language ----
      function renderLeft() {
        if (!slots) return;
        const state = store.get();
        const v = st[tab];
        const host = paneSections.host(slots.left, 'datasets');
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }), host });
        // The datasets and the tab's own lists, each a section that folds (F589); the datasets alone have none.
        const datasets = { id: 'datasets', title: t('shell.datasets'), content: [host] };
        const draw = (...more) => paneSections.render(slots.left, 'pane.left.analysera', [datasets, ...more]);
        if (tab === 'notebook') { draw(notebookSection()); return; }
        if (tab === 'regex') { draw(...regexPanel().leftSections(renderLeft)); return; }
        if (tab === 'cypher') { draw(); return; }
        // The tools before the datasets: a long list of datasets would leave them out of sight.
        if (KIND_TAB_IDS.includes(tab)) { const list = toolsList(); list.refresh(); paneSections.render(slots.left, 'pane.left.analysera', [{ id: 'tools', title: t('analysera.tools'), content: list.el }, datasets]); return; }
        const selected = selectedDataset();
        if (CONSOLE[tab]) datasets.content.push(h('div', { class: 'dm-row' }, ui.button({ label: t('analysera.insert.read'), title: t('tip.insert.read'), icon: 'braces', size: 'sm', disabled: !selected, onClick: () => selected && insertCode(tab, CONSOLE[tab].readSnippet(selected.shortName || selected.name)) })));
        draw({ id: 'scripts-' + tab, title: t('analysera.scripts.' + tab), actions: [ui.button({ label: t('analysera.new.script'), icon: 'plus', size: 'sm', 'icon-only': true, variant: 'ghost', onClick: () => newScript(tab) })],
          content: h('div', { class: 'dm-list' }, v.scripts.map((sc) => h('button', { type: 'button', class: 'dm-list-item', 'aria-current': sc.id === v.current.id ? 'true' : null, onclick: () => openScript(tab, sc) },
            ui.icon('file-text', 16), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: sc.name }), h('span', { class: 'dm-list-sub', text: i18n.formatDateTime(sc.updatedAt) }))))) });
      }

      /** Code to start from for the chosen dataset, inserted where the cursor is. */
      function starterPicker(lang) {
        const el = /** @type {any} */ (h('dm-select', { 'aria-label': t('starter.title'), inline: true }));
        const ds = selectedDataset();
        el.options = [{ value: '', label: t('starter.title') }];
        if (!ds) return el;
        let pieces = [];
        D.require('analysis/starters').forDataset(ds, lang).then((list) => {
          pieces = list;
          el.options = [{ value: '', label: t('starter.title') }].concat(list.map((p, i) => ({ value: String(i), label: t(p.key) })));
          el.value = '';
        }).catch((err) => D.log('starters', err));
        el.addEventListener('change', () => {
          const piece = pieces[Number(el.value)];
          if (el.value !== '' && piece) insertCode(lang, piece.code);
          el.value = '';
        });
        return el;
      }
      function insertCode(lang, code) { const v = st[lang]; if (v.editor) v.editor.insert(code); }

      /** An example from the inspector, written for the chosen dataset (analysis/starters example). */
      async function insertExample(lang, sn) {
        const ds = selectedDataset(); const v = st[lang];
        const cols = ds ? await services.datasets.columns(ds.id).catch(() => []) : [];
        insertCode(lang, D.require('analysis/starters').example(sn.labelKey, sn.code, ds, cols, lang, !!v.editor && !/dm_read\(/.test(v.editor.value)) + '\n');
      }

      /** Code typed but not saved gives way to another script; it can be taken back. */
      function keepDraft(lang) {
        const v = st[lang];
        const code = v.editor ? v.editor.value : v.draft;
        if (!code.trim() || code === v.current.code) return;
        const was = { current: Object.assign({}, v.current), draft: code };
        ui.toast.show(t('analysera.draft.replaced'), { kind: 'info', timeout: 12000, action: { label: t('common.undo'), onClick: () => { v.current = was.current; v.draft = was.draft; if (slots && tab === lang) { renderCenter(); renderLeft(); } } } });
      }

      function newScript(lang) {
        const v = st[lang];
        keepDraft(lang);
        v.draft = '';
        v.current = { id: null, name: '', code: '' };
        renderCenter(); renderLeft();
        if (v.editor) v.editor.focus();
      }
      function openScript(lang, sc) {
        const v = st[lang];
        keepDraft(lang);
        v.current = { id: sc.id, name: sc.name, code: sc.code, createdAt: sc.createdAt };
        v.draft = sc.code;
        renderCenter(); renderLeft();
      }
      async function saveScript(lang) {
        const v = st[lang];
        const code = v.editor ? v.editor.value : v.draft;
        let name = v.nameInput ? v.nameInput.value.trim() : v.current.name;
        if (!name) {
          name = await ui.dialog.prompt(t('analysera.script.name'), { title: t('analysera.save'), value: v.current.name || t('analysera.script.untitled') });
          if (!name) return;
          if (v.nameInput) v.nameInput.value = name;
        }
        const now = new Date().toISOString();
        const record = { id: v.current.id || ('sc_' + Date.now().toString(36)), name, language: lang, code, updatedAt: now, createdAt: v.current.createdAt || now };
        await services.idb.putScript(record);
        const first = !v.current.id;
        v.current = { id: record.id, name: record.name, code, createdAt: record.createdAt };
        v.draft = code;
        v.scripts = await services.idb.listScripts(lang);
        renderLeft();
        if (first && slots && tab === lang) renderCenter(); // a script that is kept can be removed
        shell.log(t('analysera.saved', { name }), 'ok');
        ui.toast.show(t('analysera.saved', { name }), { kind: 'ok' });
      }
      async function deleteScript(lang) {
        const v = st[lang];
        if (!v.current.id) return;
        if (!(await ui.dialog.confirm(t('analysera.delete.confirm', { name: v.current.name }), { okLabel: t('common.delete'), danger: true }))) return;
        await services.idb.deleteScript(v.current.id);
        v.scripts = await services.idb.listScripts(lang);
        shell.log(t('analysera.deleted'), 'ok');
        v.current.code = v.editor ? v.editor.value : v.draft;
        newScript(lang);
      }

      /** The line about the chosen model's steps that are not approved, in place of the one before. @type {HTMLElement|null} */ let waitsEl = null;
      function waits() {
        const next = D.require('ui/share/unapproved-note').create(ctx, selectedDataset(), undefined, { answer: true }) || h('div', { hidden: true });
        if (waitsEl && waitsEl.isConnected) waitsEl.replaceWith(next);
        return (waitsEl = next);
      }
      // ---- centre: tabs plus the active console ----
      function renderCenter() {
        if (!slots) return;
        const tabs = /** @type {any} */ (h('dm-tabs', { 'data-areas': '' }));
        tabs.tabs = areas(); tabs.active = areaOf(tab); tabsEl = tabs;
        tabs.addEventListener('dm-change', (e) => { const id = tabIn(/** @type {any} */ (e).detail.id); changeTab(id, id !== 'r' || lang === 'r'); });
        codeEl = areaOf(tab) === 'code' ? /** @type {any} */ (h('dm-tabs', { 'data-code-tabs': '' })) : null;
        if (codeEl) { codeEl.tabs = codeTabs(); codeEl.active = tab; codeEl.addEventListener('dm-change', (e) => changeTab(/** @type {any} */ (e).detail.id)); if (lang !== tab) { lang = tab; services.idb.setSetting('analysera.lang', lang).catch(() => {}); } }
        if (tab !== 'notebook' && nbView) { notebook = nbView.notebook; nbView.destroy(); nbView = null; }
        const view = CONSOLE[tab] ? renderConsole(tab) : tab === 'sql' ? renderSql() : tab === 'regex' ? regexPanel().center() : KIND_TAB_IDS.includes(tab) ? kindPanel().center() : renderNotebook();
        // The tabs first: the heads differ in height, and the row must not move from tool to tool (L45). What is counted leaves out the steps in Rita that are not approved (P-3182).
        replace(slots.center, tabs, codeEl, waits(), view.head, view.body);
        markTool();
      }
      /** What is typed in the tab that is left is kept. */
      function leaveTab() { if (areaOf(tab) === 'tools') left = { tab, id: (selectedDataset() || { id: '' }).id }; const v = st[tab]; if (v && v.editor) v.draft = v.editor.value; if (nbView) notebook = nbView.notebook; }
      /** Kod opened for the first time shows R without starting it: who came for SQL has no use for it, and Run starts it. @param {string} id @param {boolean} [start] */
      function changeTab(id, start = true) {
        leaveTab(); tab = id; userChose = true;
        renderCenter(); renderLeft(); renderRight();
        if (start && AUTOSTART[tab]) startEngine(tab);
      }
      /** The dataset chosen offers other tabs and tools. */
      function refreshTabs() { if (tabsEl) tabsEl.tabs = areas(); if (codeEl) codeEl.tabs = codeTabs(); markTool(); }

      /** The R and Python consoles: editor, run/stop/save/clear/restart, output with plots. */
      function renderConsole(lang) {
        const v = st[lang];
        const bridge = bridges[lang];
        const text = CONSOLE[lang];
        v.statusEl = h('dm-badge', { text: '' });
        v.runBtn = ui.button({ label: t('analysera.run'), icon: 'play', variant: 'primary', title: t('analysera.run.hint'), onClick: () => run(lang) });
        // Running code can be stopped when the page is cross-origin isolated (served from a web server); on file://
        // only a restart helps.
        v.stopBtn = bridge.canInterrupt ? ui.button({ label: t('analysera.stop'), icon: 'square', title: t(text.stopHint), onClick: () => { if (bridge.interrupt()) shell.log(t(text.stopping)); } }) : null;
        v.nameInput = /** @type {any} */ (h('dm-input', { class: 'dm-script-name', placeholder: t('analysera.script.untitled'), 'aria-label': t('analysera.script.name'), inline: true }));
        v.nameInput.value = v.current.typed === undefined ? v.current.name : v.current.typed;
        v.nameInput.addEventListener('input', () => { v.current.typed = v.nameInput.value; });
        v.editor = /** @type {any} */ (h('dm-code', { language: lang, placeholder: t(text.placeholder) }));
        v.editor.value = v.draft || v.current.code;
        v.editor.addEventListener('dm-run', (e) => run(lang, /** @type {any} */ (e).detail));
        v.editor.addEventListener('dm-change', () => { v.draft = v.editor.value; });
        v.outputEl = v.outputEl || h('div', { class: 'dm-console', role: 'log', 'aria-live': 'polite' }, h('p', { class: 'dm-help dm-console-empty', text: t(text.outputEmpty) }));
        // An engine that is not started automatically gets a Start button (Run starts it too); hidden once started.
        v.startBtn = AUTOSTART[lang] ? null : ui.button({ label: t('python.start'), icon: 'download', title: t('python.start.hint'), onClick: () => startEngine(lang) });
        const head = h('div', { class: 'dm-page-head' },
          h('h1', null, ui.icon(text.icon, 20), t(text.title), ' ', v.statusEl),
          h('div', { class: 'dm-row-wrap' },
            v.runBtn,
            v.startBtn,
            v.stopBtn,
            starterPicker(lang),
            ui.button({ title: t('tip.script.save'), label: t('analysera.save'), icon: 'save', onClick: () => saveScript(lang) }),
            v.current.id ? ui.button({ label: t('common.delete'), icon: 'trash-2', variant: 'ghost', 'icon-only': true, onClick: () => deleteScript(lang) }) : null,
            ui.button({ label: t('analysera.clear'), title: t('tip.clear.output'), icon: 'x', variant: 'ghost', onClick: () => clearOutput(lang) }),
            ui.button({ label: t(text.restart), icon: 'refresh-cw', variant: 'ghost', title: bridge.canInterrupt ? undefined : t(text.restartHint), onClick: () => restart(lang) })));
        updateStatus(lang);
        return { head, body: [h('div', { class: 'dm-row' }, v.nameInput, h('span', { class: 'dm-help', text: t('analysera.run.hint') })), h('div', { class: 'dm-editor-wrap' }, v.editor), v.outputEl] };
      }

      function updateStatus(lang) {
        const v = st[lang];
        const bridge = bridges[lang];
        if (!v.statusEl) return;
        const map = { idle: ['idle', ''], starting: ['starting', 'accent'], ready: ['ready', 'ok'], busy: ['busy', 'accent'], error: ['error', 'error'] };
        const [key, kind] = map[bridge.state] || map.idle;
        let label = t(CONSOLE[lang].status + key);
        // Python is downloaded the first time: show how far the components have come.
        if (bridge.state === 'starting' && bridge.progress && bridge.progress.total) label = t('python.status.downloading', { pct: Math.min(99, Math.round(100 * bridge.progress.received / bridge.progress.total)) });
        // R is decoded from the app folder the first time: say which file, so a long start is not a frozen app.
        if (lang === 'r' && bridge.state === 'starting' && bridge.progress && bridge.progress.name) label = t('analysera.status.loading', { name: bridge.progress.name.split('/').pop(), size: D.require('ui/i18n').formatBytes(bridge.progress.size || 0) });
        v.statusEl.textContent = label;
        if (kind) v.statusEl.setAttribute('kind', kind); else v.statusEl.removeAttribute('kind');
        if (v.runBtn) { v.runBtn.disabled = bridge.state === 'busy' || bridge.state === 'starting'; v.runBtn.loading = bridge.state === 'busy'; }
        if (v.stopBtn) v.stopBtn.disabled = bridge.state !== 'busy';
        if (v.startBtn) v.startBtn.hidden = !(bridge.state === 'idle' || bridge.state === 'error');
      }

      /** Kör with an empty editor: it says so, and the caret stands where the code goes. @param {any} editor */
      function nothingToRun(editor) { ui.toast.show(t('analysera.run.empty'), { kind: 'warn' }); editor.focus(); }

      async function run(lang, detail) {
        const v = st[lang];
        const editor = v.editor;
        if (!editor) return;
        const selection = detail && detail.selection && editor.cm && editor.cm.somethingSelected() ? detail.selection : '';
        const code = ((detail && detail.code) || selection || editor.value).trim();
        if (!code) { nothingToRun(editor); return; }
        v.draft = editor.value;
        const empty = v.outputEl.querySelector('.dm-console-empty');
        if (empty) empty.remove();
        try {
          const res = await bridges[lang].run(code, { commands: true, frame: store.get().datasets.find((d) => d.id === store.get().selectedId) || null });
          appendEntries(lang, res.entries);
          appendEntries(lang, [{ kind: 'meta', text: t(res.entries.some((e) => e.kind === 'error') ? 'analysera.stopped' : 'analysera.took', { ms: i18n.formatNumber(Math.round(res.ms)) }) }]);
          for (const e of res.entries) if (e.kind === 'dataset') { shell.log(t(CONSOLE[lang].datasetCreated, { name: e.meta.name, rows: i18n.formatNumber(e.meta.rowCount) }), 'ok'); }
          for (const e of res.entries) if (e.kind === 'changeset') shell.log(t('python.changeset.ready', { n: i18n.formatNumber(e.changeset.steps.length), name: e.changeset.name }), 'ok');
          store.set({ lastRun: { lang, at: Date.now(), ok: !res.entries.some((e) => e.kind === 'error') } });
        } catch (err) {
          appendEntries(lang, [{ kind: 'error', text: (err && err.message) || String(err) }]);
        }
      }

      function clearOutput(lang) { const v = st[lang]; if (v.outputEl) replace(v.outputEl, h('p', { class: 'dm-help dm-console-empty', text: t(CONSOLE[lang].outputEmpty) })); }

      async function restart(lang) {
        try { await bridges[lang].restart(); shell.log(t(CONSOLE[lang].restarted), 'ok'); } catch (err) { D.require('ui/overlays').failed(shell, err, CONSOLE[lang].prefix); }
      }

      /**
       * A change set from dm_changeset().preview(): its steps go to the model's AI panel in Bearbeta, which checks them as the
       * AI's and lists them in the change set; the person previews and approves them there (fas 1 c).
       * @param {{dataset: string, name: string, steps: any[]}} cs
       */
      function changesetEntry(cs) {
        const open = () => {
          const ds = store.get().datasets.find((d) => d.id === cs.dataset);
          if (!ds || kinds.of(ds).view !== 'model') { D.require('ui/overlays').failed(shell, t('python.changeset.notmodel', { name: cs.name })); return; }
          D.require('data/open-in').open({ store, shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps: cs.steps, from: 'python' } });
        };
        return h('div', { class: 'dm-console-dataset', 'data-console-changeset': '' }, ui.icon('box', 14),
          h('span', { text: t('python.changeset.ready', { n: i18n.formatNumber(cs.steps.length), name: cs.name }) }),
          ui.button({ label: t('python.changeset.open'), size: 'sm', title: t('python.changeset.open.hint'), onClick: open }));
      }

      function appendEntries(lang, entries) {
        const outputEl = st[lang].outputEl;
        if (!outputEl) return;
        for (const e of entries) {
          let node;
          if (e.kind === 'input') node = h('pre', { class: 'dm-console-input', text: e.text });
          else if (e.kind === 'stdout' || e.kind === 'stderr') {
            // The bridge's own mark is not for reading. R says a line at a time: those that follow each other are one block, so that a wide table scrolls as one (L46).
            const said = e.kind === 'stdout' ? String(e.text).replace(/^\[dataspatium:write\].*\n?/gm, '') : String(e.text); const cls = 'dm-console-' + e.kind; const before = outputEl.lastElementChild;
            if (said && before && before.tagName === 'PRE' && before.classList.contains(cls)) before.textContent += (before.textContent.endsWith('\n') ? '' : '\n') + said;
            else if (said) node = h('pre', { class: cls, text: said });
          }
          else if (e.kind === 'error') node = h('pre', { class: 'dm-console-error', text: e.text });
          else if (e.kind === 'meta') node = h('div', { class: 'dm-console-meta', text: e.text });
          else if (e.kind === 'packages') node = h('div', { class: 'dm-console-meta', text: t('analysera.packages.installed', { names: e.names.join(', ') }) });
          else if (e.kind === 'plot') node = plotEntry(lang, e);
          else if (e.kind === 'changeset') node = changesetEntry(e.changeset);
          else if (e.kind === 'dataset') node = h('div', { class: 'dm-console-dataset' }, ui.icon('table', 14), h('span', { text: t(CONSOLE[lang].datasetCreated, { name: e.meta.name, rows: i18n.formatNumber(e.meta.rowCount) }) }), ui.button({ title: t('tip.open.bearbeta'), label: t('analysera.open.bearbeta'), size: 'sm', onClick: () => { D.require('data/open-in').open({ store, shell }, e.meta.id); } }));
          if (node) outputEl.appendChild(node);
          // What an AI's code earlier in the session holds back is given by a new one.
        }
        outputEl.scrollTop = outputEl.scrollHeight;
      }

      /** A plot: R gives a canvas, Python an SVG (shown) and a PNG (for notebooks); both export through their bridge. */
      function plotEntry(lang, e) {
        let image;
        if (e.canvas) { image = e.canvas; image.classList.add('dm-console-plot'); }
        else if (e.plotly) {
          // A plotly figure from Python is drawn by plotly.js (a component fetched on first use) once the node is attached.
          image = h('div', { class: 'dm-console-plot dm-plotly', style: { height: (e.height || 480) + 'px' } });
          D.ensure(['draw'], () => D.require('viz/plotly').render(image, e.plotly)).catch((err) => replace(image, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })));
        } else {
          image = h('img', { class: 'dm-console-plot', alt: '', width: String(e.width || 672), height: String(e.height || 480) });
          image.src = e.svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(e.svg) : 'data:image/png;base64,' + (e.png || '');
        }
        const tools = e.key ? h('div', { class: 'dm-row' }, ['svg', 'png', 'pdf'].map((fmt) => ui.button({ title: t('tip.plot.export'), label: t('analysera.plot.export', { format: fmt.toUpperCase() }), size: 'sm', icon: 'download', onClick: () => exportPlot(lang, e.key, fmt) }))) : null;
        return h('figure', { class: 'dm-console-figure' }, image, tools);
      }

      async function exportPlot(lang, key, format) {
        try {
          const blob = await bridges[lang].exportPlot(key, format);
          const name = services.files.safeName(`dataspatium-diagram-${key}`, format);
          services.files.download(blob, name);
          shell.log(t('analysera.plot.exported', { name }), 'ok');
        } catch (err) { shell.log(CONSOLE[lang].prefix + ': ' + ((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      // ---- SQL console ----
      function renderSql() {
        const v = st.sql;
        sqlRunBtn = ui.button({ label: t('sql.run'), icon: 'play', variant: 'primary', title: t('analysera.run.hint'), onClick: () => runSql() });
        sqlBadge = h('dm-badge', { text: '' });
        sqlSaveBtn = ui.button({ label: t('sql.save.dataset'), title: t('tip.sql.save'), icon: 'table', disabled: !(sqlResult && sqlResult.sql), onClick: saveSqlResult });
        // Where the SQL runs: the datasets here (SQLite) or the source last opened in the database bridge.
        const bridgeSource = D.require('api/bridge').getCurrent();
        if (!bridgeSource) v.target = 'local';
        const sqlTarget = /** @type {any} */ (h('dm-select', { 'aria-label': t('sql.target'), inline: true }));
        sqlTarget.options = [{ value: 'local', label: t('sql.target.local') }].concat(bridgeSource ? [{ value: 'bridge', label: t('sql.target.bridge', { name: D.require('api/bridge').sourceLabel(bridgeSource) }) }] : []);
        sqlTarget.value = v.target || 'local';
        sqlTarget.addEventListener('change', () => { v.target = sqlTarget.value; updateSqlHead(); });
        sqlTarget.hidden = !bridgeSource;
        updateSqlHead();
        v.nameInput = /** @type {any} */ (h('dm-input', { class: 'dm-script-name', placeholder: t('analysera.script.untitled'), 'aria-label': t('analysera.script.name'), inline: true }));
        v.nameInput.value = v.current.typed === undefined ? v.current.name : v.current.typed;
        v.nameInput.addEventListener('input', () => { v.current.typed = v.nameInput.value; });
        v.editor = /** @type {any} */ (h('dm-code', { language: 'sql', placeholder: t('sql.editor.placeholder') }));
        v.editor.value = v.draft || v.current.code;
        v.editor.addEventListener('dm-run', (e) => runSql(/** @type {any} */ (e).detail));
        v.editor.addEventListener('dm-change', () => { v.draft = v.editor.value; });
        sqlOut = h('div', { class: 'dm-sql-result dm-center-fill' });
        const head = h('div', { class: 'dm-page-head' },
          h('h1', null, ui.icon('database', 20), t('sql.title'), ' ', sqlBadge),
          h('div', { class: 'dm-row-wrap' },
            sqlRunBtn,
            sqlTarget,
            starterPicker('sql'),
            ui.button({ title: t('tip.script.save'), label: t('analysera.save'), icon: 'save', onClick: () => saveScript('sql') }),
            v.current.id ? ui.button({ label: t('common.delete'), icon: 'trash-2', variant: 'ghost', 'icon-only': true, onClick: () => deleteScript('sql') }) : null,
            sqlSaveBtn));
        renderSqlResult();
        return { head, body: [h('div', { class: 'dm-row-wrap' }, v.nameInput, h('span', { class: 'dm-help', text: t('sql.hint'), 'data-tip': t('sql.hint.more') })), h('div', { class: 'dm-editor-wrap' }, v.editor), sqlOut] };
      }

      /** Badge with the selected dataset and run-button state; cheap enough to call on every store change. */
      function updateSqlHead() {
        const ds = selectedDataset();
        if (sqlBadge) { sqlBadge.textContent = ds ? ds.name : t('sql.no.dataset'); if (ds) sqlBadge.removeAttribute('kind'); else sqlBadge.setAttribute('kind', 'warn'); }
        if (sqlRunBtn) sqlRunBtn.disabled = !ds && st.sql.target !== 'bridge';
      }

      async function runSql(detail) {
        const editor = st.sql.editor;
        if (!editor) return;
        const ds = selectedDataset();
        const bridge = D.require('api/bridge');
        const viaBridge = st.sql.target === 'bridge' ? bridge.getCurrent() : null;
        if (!ds && !viaBridge) { ui.toast.show(t('sql.no.dataset'), { kind: 'warn' }); return; }
        const selection = detail && detail.selection && editor.cm && editor.cm.somethingSelected() ? detail.selection : '';
        const code = ((detail && detail.code) || selection || editor.value).trim().replace(/;\s*$/, '');
        if (!code) { nothingToRun(editor); return; }
        st.sql.draft = editor.value;
        const t0 = performance.now();
        // A slow question asked before does not lay its answer over a later one's.
        const my = ++sqlTurn; let answer = /** @type {any} */ (null);
        try {
          if (viaBridge) {
            answer = await runBridgeSql(bridge, viaBridge, code, t0);
          } else if (D.require('data/query').reads(code)) {
            // Other datasets named by their short names are attached for the query (joins across datasets).
            const r = await D.require('data/query').select(ds.id, code, { limit: SQL_LIMIT });
            answer = { sql: code, datasetId: ds.id, columns: r.columns, values: r.values, booleans: r.booleans, truncated: r.truncated, ms: performance.now() - t0, sorted: null, others: r.others };
          } else {
            const result = await recipes.apply(ds.id, 'sql', { statement: code });
            answer = { message: t('sql.changed', { n: i18n.formatNumber(result.rows || 0) }), undo: { id: ds.id, mark: recipes.undoMark(ds.id) } };
            shell.log(recipes.describe('sql', { statement: code }, result), 'ok');
          }
          store.set({ lastRun: { lang: 'sql', at: Date.now(), ok: true } });
        } catch (err) {
          answer = { error: t('sql.error', { message: viaBridge ? (err && err.message) || String(err) : D.require('data/query').words(err) }) };
        }
        if (my !== sqlTurn) return;
        sqlResult = answer;
        renderSqlResult();
      }

      /** SQL against the database bridge's current source: SELECT shows rows; other statements are approved first. */
      async function runBridgeSql(bridge, source, code, t0) {
        const shape = (r) => ({ sql: code, datasetId: null, bridge: source, columns: r.columns.map((c) => c.name), values: r.rows, truncated: !!r.truncated, ms: performance.now() - t0, sorted: null });
        try {
          const r = await bridge.query(source, code, { limit: SQL_LIMIT });
          if (r.affected !== undefined) return { message: t('bridge.sql.affected', { n: i18n.formatNumber(r.affected) }) };
          return shape(r);
        } catch (err) {
          if (!err || err.status !== 428) throw err;
          const ok = await ui.dialog.open({
            title: t('bridge.approve.title'), careful: 'bridge.sql',
            body: h('div', { class: 'dm-stack-sm' }, h('p', { text: t('bridge.approve.text', { name: bridge.sourceLabel(source) }) }), h('pre', { class: 'dm-help-code', text: code })),
            actions: [{ label: t('common.cancel'), value: false }, { label: t('bridge.approve.ok'), variant: 'primary', value: true, primary: true }],
          });
          if (ok !== true) return { message: t('bridge.approve.cancelled') };
          const r = await bridge.query(source, code, { limit: SQL_LIMIT, approved: true });
          if (r.affected === undefined) return shape(r); // a read that could reach further than its transaction
          const text = t('bridge.sql.affected', { n: i18n.formatNumber(r.affected || 0) });
          shell.log(text, 'ok');
          return { message: text };
        }
      }
      /** The tables beside `data`, which a click writes a question about. */
      async function sideTables(ds) {
        const names = D.require('data/kinds').of(ds).sideTables || [];
        if (!names.length) return null;
        // The dataset may be removed while the panel draws, as for its columns: no side tables then.
        const engine = await services.datasets.ensureOpen(ds.id).then((x) => x.engine, () => null);
        if (!engine) return null;
        const rows = [];
        for (const name of names) {
          const known = await engine.exec("select count(*) from sqlite_master where type = 'table' and name = ?", [name]);
          if (!known[0] || !Number(known[0].values[0][0])) continue;
          const cols = await engine.exec(`pragma table_info(${name})`);
          rows.push(h('button', { type: 'button', class: 'dm-list-item', title: t('sql.sidetable.hint'), onclick: () => insertCode('sql', `select * from ${name} limit 50`) },
            ui.icon('table', 14), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: name }), h('span', { class: 'dm-list-sub dm-truncate', text: (cols[0] ? cols[0].values : []).map((r) => r[1]).join(', ') }))));
        }
        return rows.length ? h('div', { class: 'dm-list' }, rows) : null;
      }
      /** Takes the statement just run back, while nothing else has been changed since. */
      function undoButton(u) {
        return ui.button({ title: t('tip.sql.undo'), label: t('common.undo'), icon: 'undo-2', size: 'sm', onClick: async () => {
          if (recipes.undoMark(u.id) !== u.mark) { ui.toast.show(t('sql.undo.later'), { kind: 'info' }); return; }
          await recipes.undo(u.id);
          sqlResult = { message: t('sql.undone') };
          shell.log(t('sql.undone'), 'ok');
          renderSqlResult();
        } });
      }
      function renderSqlResult() {
        if (!sqlOut) return;
        if (sqlSaveBtn) sqlSaveBtn.disabled = !(sqlResult && sqlResult.sql && sqlResult.columns.length);
        if (!sqlResult) { replace(sqlOut, h('p', { class: 'dm-help dm-console-empty', text: t('sql.empty') })); return; }
        if (sqlResult.error) { replace(sqlOut, h('pre', { class: 'dm-console-error', text: sqlResult.error })); return; }
        if (sqlResult.message) { replace(sqlOut, h('div', { class: 'dm-console-dataset' }, ui.icon('circle-check', 14), h('span', { text: sqlResult.message }), sqlResult.undo ? undoButton(sqlResult.undo) : null)); return; }
        const result = sqlResult;
        const table = /** @type {any} */ (h('dm-table'));
        table.setData({
          columns: result.columns.map((name, i) => ({ key: name, label: name, type: (result.booleans || []).includes(i) ? 'boolean' : guessType(result.values, i) })),
          rowCount: result.values.length,
          rowProvider: async (start, count, sort) => sortedRows(result, sort).slice(start, start + count),
        });
        replace(sqlOut,
          h('div', { class: 'dm-row' },
            h('span', { class: 'dm-help', text: t('sql.result', { n: i18n.formatNumber(result.values.length), ms: i18n.formatNumber(Math.round(result.ms)) }) }),
            result.truncated ? h('span', { class: 'dm-warn dm-small', text: t('sql.result.truncated', { n: i18n.formatNumber(SQL_LIMIT) }) }) : null),
          h('div', { class: 'dm-table-wrap dm-center-fill' }, table));
      }

      /** Sort an in-memory result (cached per sort key) for the result table's header clicks. */
      function sortedRows(result, sort) {
        if (!sort) return result.values;
        if (result.sorted && result.sorted.key === sort.key && result.sorted.dir === sort.dir) return result.sorted.rows;
        const i = result.columns.indexOf(sort.key);
        const dir = sort.dir === 'desc' ? -1 : 1;
        const rows = result.values.slice().sort((a, b) => {
          const x = a[i]; const y = b[i];
          if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
          if (y === null || y === undefined) return -1;
          if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
          return String(x).localeCompare(String(y), 'sv') * dir;
        });
        result.sorted = { key: sort.key, dir: sort.dir, rows };
        return rows;
      }

      function guessType(values, i) {
        let n = 0; let num = 0; let int = 0;
        for (let r = 0; r < values.length && r < 200; r++) {
          const v = values[r][i];
          if (v === null || v === undefined) continue;
          n++;
          if (typeof v === 'number') { num++; if (Number.isInteger(v)) int++; }
        }
        if (n && num === n) return int === n ? 'integer' : 'number';
        return 'text';
      }

      async function saveSqlResult() {
        if (!sqlResult || !sqlResult.sql) return;
        const name = await ui.dialog.prompt(t('sql.dataset.name'), { title: t('sql.save.dataset'), value: t('sql.dataset.default') });
        if (!name || !name.trim()) return;
        try {
          const meta = sqlResult.bridge
            ? await D.require('api/bridge').importTable(sqlResult.bridge, { sql: sqlResult.sql, name: name.trim() })
            : await D.require('data/query').createDataset(sqlResult.datasetId, sqlResult.sql, { name: name.trim(), source: { kind: 'sql', from: sqlResult.datasetId, sql: sqlResult.sql } });
          const text = t('derive.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) });
          shell.log(text, 'ok');
          ui.toast.show(text, { kind: 'ok', action: { label: t('analysera.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      // ---- right: session info and snippets (R, Python) or schema and functions (SQL) ----
      /** The inspector as sections (ui/pane-sections, B-154), their folds kept per tab: one part alone without a heading. */
      const inspect = (sections) => paneSections.render(slots.right, 'pane.right.analysera.' + tab, sections);
      async function renderRight() {
        if (!slots) return;
        if (tab === 'notebook') { inspect(nbView ? nbView.inspector() : [{ id: 'hint', content: paneSections.hint(t('nb.pick'), t('nb.help')) }]); return; }
        if (tab === 'regex') { inspect(regexPanel().inspector()); return; }
        if (KIND_TAB_IDS.includes(tab)) { inspect(kindPanel().inspector()); markTool(); return; }
        if (tab === 'sql') {
          const ds = selectedDataset();
          let cols = [];
          // The dataset may be removed while we wait; show the panel without columns in that case.
          try { cols = ds ? await services.datasets.columns(ds.id) : []; } catch (_err) { cols = []; }
          const side = ds ? await sideTables(ds) : null;
          if (!slots || tab !== 'sql') return;
          const quote = (name) => (/^[a-z_][a-z0-9_]*$/i.test(name) ? name : '"' + name.replace(/"/g, '""') + '"');
          // Every dataset by short name: click to insert, so that joins across datasets are a few clicks away.
          const all = store.get().datasets;
          inspect([
            { id: 'columns', title: t('sql.columns'), content: ds ? h('div', { class: 'dm-list' }, cols.map((c) => h('button', { type: 'button', class: 'dm-list-item', onclick: () => insertCode('sql', quote(c.name)) },
              ui.icon('columns-3', 14), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: c.name }), h('span', { class: 'dm-list-sub', text: t('type.' + c.type) })))))
              : paneSections.hint(t('sql.no.dataset')) },
            side ? { id: 'sidetables', title: t('sql.sidetables'), content: side } : null,
            { id: 'shortnames', title: t('sql.shortnames'), tip: t('sql.shortnames.hint'), content: h('div', { class: 'dm-list' }, all.map((d) => h('button', { type: 'button', class: 'dm-list-item', 'aria-current': ds && d.id === ds.id ? 'true' : null, title: d.name, onclick: () => insertCode('sql', d.shortName || '') },
              ui.icon('table', 14), h('span', { class: 'dm-list-main' }, h('code', { class: 'dm-list-code dm-truncate', text: d.shortName || '' }), h('span', { class: 'dm-list-sub dm-truncate', text: d.name }))))) },
            { id: 'functions', title: t('sql.functions'), content: h('ul', { class: 'dm-stack-sm' }, SQL_FUNCTIONS.map((f) => h('li', { class: 'dm-small', text: t('sql.fn.' + f) }))) },
          ]);
          return;
        }
        const lang = CONSOLE[tab] ? tab : 'r';
        const bridge = bridges[lang];
        const text = CONSOLE[lang];
        const kv = /** @type {any} */ (h('dm-kv'));
        const packageCount = lang === 'r' ? D.require('engines/r/packages').all().length : D.require('engines/python/catalog').all().length;
        kv.items = [
          { label: t('analysera.session.version'), value: bridge.version || '–' },
          { label: t('analysera.session.startup'), value: bridge.startupMs ? i18n.formatNumber(Math.round(bridge.startupMs)) + ' ms' : '–' },
          { label: t('analysera.session.mirrored'), value: String(bridge.mirrored.size) },
          { label: t(lang === 'r' ? 'analysera.session.packages' : 'python.session.packages'), value: packageCount ? String(packageCount) : '–' },
        ];
        const fns = ['dm_list', 'dm_read', 'dm_write', 'theme'].map((k) => h('li', { class: 'dm-small', text: t(text.fn + k) }));
        const snippets = h('div', { class: 'dm-list' }, (presets[text.snippets] || []).map((sn) => h('button', { type: 'button', class: 'dm-list-item', 'data-snippet': sn.labelKey, onclick: () => (sn.asset ? D.assets.loadText(sn.asset).then((code) => insertCode(lang, code)).catch((err) => D.require('ui/overlays').failed(shell, err)) : insertExample(lang, sn)) }, ui.icon('braces', 14), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: t(sn.labelKey) })))));
        // What explains the session (where Python comes from, how code is stopped) is the tip of its heading (B-151).
        inspect([
          { id: 'session', title: t(text.session), tip: [lang === 'python' ? t('python.components.hint') : '', t(text.noSab)].filter(Boolean).join(' '),
            content: [kv, bridge.state === 'error' && bridge.error ? h('p', { class: 'dm-error dm-small', text: bridge.error }) : null] },
          { id: 'functions', title: t(text.functions), content: h('ul', { class: 'dm-stack-sm' }, fns) },
          { id: 'snippets', title: t('analysera.snippets'), content: snippets },
        ]);
      }

      /** A tab asked for by name is one the user chose: the dataset's own tool does not take its place. */
      function openTab(id) { tab = id; userChose = true; shell.activate('analysera'); }
      /** A tool of a tab opened as by a press on it. @param {string} at @param {string} tool */
      async function openTool(at, tool) { tab = at; userChose = true; await shell.activate('analysera'); if (slots) goTool(at, tool); }
      /** The analyses as commands (B-439): the model's, and those of the tabs that have something to do for the dataset chosen. */
      async function toolCommands() {
        const ds = selectedDataset(); const lead = t('analysera.palette', { tool: '' }); const model = !!ds && ds.kind === 'model' && kinds.shown(ds);
        const make = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ off, /** @type {() => any} */ run) => ({ id: 'analysis:' + id, label: t('analysera.palette', { tool: name }), lead, group: t('palette.group.analyses'), icon: 'ruler', keywords: [t('mode.analysera')], hint: off || !ds ? '' : ds.name, off, place: 50, run });
        const out = modelTools.IFC_TOOLS.filter((/** @type {string} */ id) => !modelTools.CHECK_TOOLS.includes(id) && D.require('data/country').shows('model-tool:' + id) && (id !== 'road' || modelTools.lined(ds)) && (!model || !kinds.isDxf(ds) || modelTools.DXF_TOOLS.includes(id)))
          .map((/** @type {string} */ id) => make('model:' + id, modelTools.toolText(id), model ? '' : t('palette.off.model'), () => { store.set({ openModelTool: { datasetId: /** @type {any} */ (ds).id, tool: id } }); return shell.activate('analysera'); }));
        for (const [at, panel, key] of FAMILIES) {
          if (!tier.shows('tab:' + at)) continue;
          if (at !== 'stats' && !(ds && (at === 'geo' ? await D.require('data/facets').has(ds.id, 'spatial').catch(() => false) : servesKind(at, ds)))) continue;
          for (const id of panel.TOOLS) if (at !== 'geo' || tier.shows('geo:' + id)) out.push(make(at + ':' + id, t(key + id), ds ? '' : t('palette.off.dataset'), () => openTool(at, id)));
        }
        return out;
      }
      // Command palette: the consoles, every analysis and every notebook.
      if (ctx.palette) {
        ctx.palette.register(async () => {
          const cmds = [
            { id: 'analysera:r', label: t('palette.analyze.r'), group: t('palette.group.modes'), icon: 'terminal', run: () => openTab('r') },
            { id: 'analysera:python', label: t('palette.analyze.python'), group: t('palette.group.modes'), icon: 'code', run: () => openTab('python') },
            { id: 'analysera:sql', label: t('palette.analyze.sql'), group: t('palette.group.modes'), icon: 'database', run: () => openTab('sql') },
            { id: 'analysera:regex', label: t('palette.analyze.regex'), group: t('palette.group.modes'), icon: 'regex', run: () => openTab('regex') },
            { id: 'nb:new', label: t('nb.new'), group: t('palette.group.notebooks'), icon: 'plus', run: async () => { shell.activate('analysera'); await newNotebook(); } },
          ];
          cmds.push(...await toolCommands());
          for (const n of await notebooks.list()) cmds.push({ id: 'nb:' + n.id, label: t('palette.nb.open', { name: n.name }), hint: n.datasetName || '', group: t('palette.group.notebooks'), icon: 'file-text', run: () => { notebook = n; openTab('notebook'); if (slots) render(); } });
          return cmds;
        });
      }

      return { id: 'analysera', activate, deactivate, openTool, get toolList() { return toolsView; }, get sqlTarget() { return st.sql.target; }, setSqlTarget(v) { st.sql.target = v; if (slots && tab === 'sql') render(); } };
    }
    return { createMode };
  });
})();
