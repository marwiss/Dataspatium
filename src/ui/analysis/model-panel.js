// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Mängder tab in Analysera for datasets of kind "model": a summary of the model, quantities per type, storey and
 * material (from the file's quantity sets or measured on the geometry), every quantity name, the values of a property
 * and the entity types of the file. For a DXF drawing: count, length and area per layer and type. Every result can be
 * saved as a dataset. The logic lives in analysis/model. The tool Ärenden counts the issues of a saved issue table (from the
 * model view's panel) per status, type, element type or storey; data/issues does the counting. The tool Klimatdeklaration is
 * ui/analysis/climate-panel, the tool Materialinventering ui/analysis/inventory-panel and Kollisioner ui/analysis/clash-panel; IDS-kontroll lists the app's own IDS files
 * (analysis/ids-presets) beside the person's, and for a model of a project on a server the IDS its PIR set for the model's file type
 * (F502 d, PLAN 25 step 7 f), read from the server when the person presses Projektets IDS. The tool Förteckning (K6) shows a
 * schedule of the model from a definition (analysis/schedule: the elements as IDS's applicability, the columns as IfcTableColumn's
 * paths), starting from one of the app's own, and saves it as a dataset that keeps its definition and is counted again when the model
 * changes (analysis/quantity-list).
 * Instrumentpanel (P-431) gathers the key figures of the other tools, the checks, the plan and the schedule (ui/analysis/board-panel).
 * The tool Areor (G8) sums what the model says of its rooms' and storeys' areas per storey or per room (analysis/areas), or measures
 * them and the temperature-controlled area on the geometry (P-386, analysis/area-measure); the tool
 * Energi (G8) the envelope's Um against BFS 2026:9 or BBR 29, per part or per element (analysis/energy), and the energy performance
 * number and electric power by BFS 2026:9 from written figures (P-387, ui/analysis/energy-panel); Byggnadsanalys (P-432) daylight,
 * escape, air, reverberation, heating, cooling and solar cells on the geometry (ui/analysis/building-panel); Luftflöde (P-1610) the flow and
 * velocity in the ducts from the terminals to the unit (ui/analysis/air-panel), and Tryckfall (P-1611) the
 * worst way, what to throttle and proposed sizes for air and water (ui/analysis/pressure-panel). Elgrupper (P-1612) lists the electrical circuits with load and voltage drop (ui/analysis/electric-panel), and Ljud (P-1613)
 * the sound from units and fans through the ducts in each room (ui/analysis/sound-panel).
 * Vattnets väg (Väg 28) shows where water runs on the model's ground (ui/analysis/runoff-panel).
 * The model's checks (validation against the schema, IDS-kontroll and Krockar, CHECK_TOOLS) are the same panel in Kontrollera
 * (B-143): created there with `tools: CHECK_TOOLS` and a way back to the model's cards; Analysera keeps the other tools.
 * *Räkna mängder i modellen* under Mängder (PLAN 19 a) hands the step compute_quantities for the whole model to its change set in
 * Bearbeta, where the person previews and approves it; it shows only when the catalogue has the operation (catalogue 1.37.0).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/model-panel', ['ui/base', 'ui/basic', 'data/datasets', 'data/model', 'analysis/model', 'data/issues', 'ui/analysis/climate-panel', 'ui/analysis/energy-panel', 'ui/analysis/building-panel', 'ui/analysis/inventory-panel', 'ui/analysis/clash-panel', 'ui/analysis/board-panel', 'ui/analysis/rule-date', 'analysis/ids-presets', 'platform/tier', 'analysis/schedule', 'data/country', 'analysis/areas', 'analysis/area-measure', 'analysis/energy', 'ai/write-tools', 'analysis/quantity-list', 'analysis/quantity-coverage', 'ui/sign-in', 'data/ruleset-choice'], (base, basic, datasets, model, analysis, issuesLogic, climateModule, energyModule, buildingModule, inventoryModule, clashModule, boardModule, ruleDate, idsPresets, tier, schedule, country, areas, areaMeasure, energy, writeTools, quantityList, quantityCoverage, signIn, choice) => {
    const { h, t, i18n, replace } = base;
    /** The OpenCDE family, with the group 'cde' (src/boot.js) loaded the first time a tool talks to the server. */
    const openCde = () => D.ensure(['cde'], () => D.require('api/families/opencde'));
    const PREVIEW_ROWS = 2000;
    const IFC_TOOLS = ['summary', 'board', 'quantities', 'road', 'areas', 'energy', 'building', 'list', 'schedule', 'climate', 'inventory', 'service', 'air', 'pressure', 'sound', 'electric', 'properties', 'entities', 'issues', 'validate', 'ids', 'clash', 'structure', 'psets', 'select', 'geometry', 'graph', 'runoff'];
    /** The tools that try the model against requirements: they open in Kontrollera, not in Analysera (B-143). */
    const CHECK_TOOLS = ['validate', 'ids', 'clash'];
    /** The tools of Analysera in groups (P-1324): the first row of tabs is the group, the second its tools. */
    const GROUPS = [['overview', ['summary', 'board', 'structure', 'entities', 'issues']], ['amounts', ['quantities', 'road', 'areas', 'list', 'schedule', 'geometry']],
      ['climate', ['energy', 'building', 'air', 'pressure', 'sound', 'electric', 'climate', 'inventory', 'service']], ['ground', ['runoff']], ['data', ['properties', 'psets', 'select', 'graph']]];
    /** The tools that rest on a country's rules, by the subject that tells. Without Swedish rules they have words of their own (B-289). */
    const RULED = { climate: 'climate', inventory: 'waste', energy: 'energy' };
    /** A tool's name, or what it is about ('about.'), as it is in the country in effect. @param {string} id @param {string} [what] */
    const toolText = (id, what = '') => {
      const key = 'model.tool.' + what + id; if (!RULED[id] || choice.ruledBy(RULED[id], 'SE')) return t(key);
      const own = choice.figures(RULED[id]).values && i18n.has(key + '.country') ? '.country' : '.plain'; return t(i18n.has(key + own) ? key + own : key);
    };
    /** What the figures of another country's energy rules are for, in a sentence, or '' (P-1504). */
    const energyWord = () => { const set = choice.figures('energy').set; const key = set && !energy.ruled() ? 'energy.country.' + set.country : ''; return key && i18n.has(key) ? t(key) : ''; };
    /** The group a tool stands in, or '' for a check. @param {string} id @returns {string} */
    const groupOf = (id) => { const g = GROUPS.find(([, tools]) => tools.includes(id)); return g ? String(g[0]) : ''; };
    /** Whether a model has a road's or a railway's line, which the quantities along it need (analysis/road-quantities). @param {any} ds */
    const lined = (ds) => !!(ds && ds.model && (ds.model.types || []).some((/** @type {any} */ x) => x && x.name === 'IfcAlignment' && x.count > 0));
    const DXF_TOOLS = ['summary', 'quantities', 'entities'];
    /** The choice among the properties that shows how far all of them are filled in (analysis/fill-rate). */
    const FILL = '*';
    /** The prefix of an IDS dataset's id among the IDS files offered. */
    const DS = 'ds:';
    /** The prefix of the IDS document of a PIR on the server (F502 d). */
    const PIR = 'pir:';
    /**
     * The IDS file of a dataset of the kind ids (its original), as a picked file ({name, bytes}), or null.
     * @param {string} id @returns {Promise<{name: string, bytes: Uint8Array}|null>}
     */
    async function idsOf(id) {
      const dsFiles = D.require('data/dataset-files');
      const first = (await dsFiles.list(id, 'original'))[0];
      const got = first ? await dsFiles.read(id, first.name) : null;
      return got ? { name: first.name, bytes: got.bytes } : null;
    }

    /**
     * @param {any} ctx shell context
     * @param {{rerenderRight?: () => void, tools?: string[], back?: () => void}} [options] tools: the tools offered (CHECK_TOOLS in
     *   Kontrollera; by default every other tool); back: a button in the head that leaves the tools
     */
    function create(ctx, options = {}) {
      const { ui, store, shell } = ctx;
      const s = { tool: 'summary', group1: 'typ', group2: '', source: 'file', against: '', category: 'byggdel', property: '', layer1: 'lager', layer2: '', issuesId: '', igroup1: 'topic_status', igroup2: 'element_typ', express: true, validator: 'ifclite', idsEngine: 'app', ifcClass: 'IfcElement', qtos: false, query: '', ids: null, idsPreset: '', pirs: /** @type {any[]|null} */ (null), pirBusy: false, pirError: '',
        /** The tool last open in each group. */ lastIn: /** @type {Record<string, string>} */ ({}),
        schedule: { template: 'doors', text: '', open: false, columns: false, groups: /** @type {string[]} */ ([]) }, areasBy: 'storeys', areasWarm: 'warm', energyBy: 'parts', energyRules: 'bfs2026', energyFrom: 'bfs2026', energyBuilding: 'multi',
        graph: { busy: false, progress: '', error: '', result: /** @type {any} */ (null), resultFor: '' }, };
      let fieldsEl = null; let resultEl = null; let seq = 0;
      /** @type {{id: string, list: any[]}|null} */ let names = null;
      /** The lint shown for the IDS file chosen (ui/bearbeta/ids-lint-view), kept while the file stays. @type {{bytes: Uint8Array, el: HTMLElement}|null} */ let lintShown = null;
      /** @type {any} */ let clPanel = null;
      const climatePanel = () => clPanel || (clPanel = climateModule.create(ctx, { told: () => { if (options.rerenderRight) options.rerenderRight(); }, refresh: () => { renderFields(); run(); if (options.rerenderRight) options.rerenderRight(); } }));
      /** @type {any} */ let enPanel = null;
      const energyPanel = () => enPanel || (enPanel = energyModule.create({ refresh: () => run(), redraw: () => { renderFields(); } }));
      /** @type {any} */ let buPanel = null;
      const buildingPanel = () => buPanel || (buPanel = buildingModule.create({ refresh: () => run(), redraw: () => { renderFields(); run(); }, place: (ds) => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelGeoref: { datasetId: ds.id } }); }, change: (ds, steps) => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } }); } }));
      /** @type {any} */ let invPanel = null;
      const inventoryPanel = () => invPanel || (invPanel = inventoryModule.create(ctx, { refresh: () => { renderFields(); run(); if (options.rerenderRight) options.rerenderRight(); }, openIds: (name) => openIds(name) }));
      /** @type {any} */ let roPanel = null;
      // The promise is kept, not what it gives: the fields and the result ask at once and must have the same panel.
      const roadPanel = async () => roPanel || (roPanel = D.ensure(['road'], () => D.require('ui/analysis/road-quantity-panel').create({ shell, refresh: () => { renderFields(); run(); } })));
      /** @type {any} */ let clashView = null;
      const clashPanel = () => clashView || (clashView = clashModule.create(ctx, { refresh: () => { renderFields(); }, createDataset, openCde, selected }));
      /** Marks the tabs of the tool that is open. */
      let showTool = () => {};

      const selected = () => { const st = store.get(); return st.datasets.find((d) => d.id === st.selectedId) || null; };
      const usable = (ds) => !!ds && ds.kind === 'model';
      // The tools are the same in every country (B-289); one that belongs to a package would have its row in data/country SCOPES (F590 a).
      const offered = options.tools || IFC_TOOLS.filter((id) => !CHECK_TOOLS.includes(id));
      const toolsFor = (ds) => (model.isDxf(ds) ? DXF_TOOLS.filter((id) => offered.includes(id)) : offered.filter((id) => country.shows('model-tool:' + id) && (id !== 'road' || lined(ds))));
      /** A check asked of the panel that does not offer it opens in Kontrollera, with the same wish. */
      function elsewhere(asked) {
        store.set({ openModelTool: asked });
        shell.activate('kontrollera');
      }

      function center() {
        const checks = !!options.tools && options.tools.every((id) => CHECK_TOOLS.includes(id));
        const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon(checks ? 'list-checks' : 'ruler', 20), checks && selected() ? selected().name : t('model.tool.title')),
          options.back ? h('div', { class: 'dm-toolbar' }, ui.button({ label: t('kontrollera.checks.back'), icon: 'chevron-left', variant: 'ghost', title: t('kontrollera.checks.back.hint'), 'data-model-checks-back': '', onClick: options.back })) : null);
        const tabs = /** @type {any} */ (h('dm-tabs', { 'data-model-analysis-tools': '' }));
        const list = toolsFor(selected());
        const asked = store.get().openModelTool; let answer = false;
        if (asked) {
          store.set({ openModelTool: null });
          if (selected() && asked.datasetId === selected().id && list.includes(asked.tool)) { s.tool = asked.tool; if (asked.tool === 'energy' && asked.by) s.energyBy = asked.by; answer = !!asked.run && asked.tool === 'clash'; }
          else if (CHECK_TOOLS.includes(asked.tool) && !offered.includes(asked.tool)) { queueMicrotask(() => elsewhere(asked)); }
          // An IDS dataset (Kontrollera) is checked as a picked file once its file is read, and one of the app's IDS files by its name.
          if (s.tool === 'ids' && (asked.ids || asked.preset || asked.file)) { s.ids = null; s.idsPreset = asked.ids ? DS + asked.ids : asked.preset || ''; (asked.file ? idsNamed(asked.file) : Promise.resolve(s.idsPreset)).then(choosePreset).then(() => { renderFields(); run(); }); }
        }
        if (!list.includes(s.tool)) s.tool = 'summary';
        // A building model has some twenty tools, which made three rows of tabs without an order; a drawing's three need no groups.
        const grouped = !checks && list.length > 6;
        const groups = /** @type {any} */ (grouped ? h('dm-tabs', { 'data-model-analysis-groups': '' }) : null);
        const labelled = (ids) => ids.map((id) => ({ id, label: toolText(id) }));
        const inGroup = (group) => (GROUPS.find(([id]) => id === group) || ['', []])[1].filter((id) => list.includes(id));
        showTool = () => {
          if (groups) {
            s.lastIn[groupOf(s.tool)] = s.tool;
            groups.active = groupOf(s.tool);
            tabs.tabs = labelled(inGroup(groupOf(s.tool)));
          }
          tabs.active = s.tool;
        };
        if (groups) groups.tabs = GROUPS.map(([id]) => ({ id, label: t('model.toolgroup.' + id), hint: inGroup(id).map((x) => toolText(x)).join(', ') })).filter((g) => inGroup(g.id).length);
        else tabs.tabs = labelled(list);
        showTool();
        const changed = () => { showTool(); renderFields(); run(); if (options.rerenderRight) options.rerenderRight(); };
        tabs.addEventListener('dm-change', (e) => { s.tool = /** @type {any} */ (e).detail.id; changed(); });
        if (groups) groups.addEventListener('dm-change', (e) => { const offers = inGroup(/** @type {any} */ (e).detail.id); const last = s.lastIn[/** @type {any} */ (e).detail.id]; s.tool = offers.includes(last) ? last : offers[0]; changed(); });
        fieldsEl = h('div', { class: 'dm-stack-sm' });
        resultEl = h('div', { class: 'dm-tool-result dm-center-fill' });
        renderFields(); run();
        // Asked as a question it is answered at once; the choices stand over the answer, for another try.
        if (answer) { const ds = selected(); queueMicrotask(() => { if (ds && s.tool === 'clash') datasets.unlessRemoved(clashPanel().ask(ds)); }); }
        return { head, body: [groups, tabs, fieldsEl, resultEl].filter(Boolean) };
      }

      const select = basic.select;
      const groupOptions = (list, none) => (none ? [{ value: '', label: t('map.none') }] : []).concat(list.map((g) => ({ value: g, label: t('model.col.' + g) })));

      /** Nobody waits for the fields or the result, which may be read still when the model is removed (P-2522). */
      const renderFields = () => datasets.unlessRemoved(drawFields());
      const run = () => datasets.unlessRemoved(drawResult());
      async function drawFields() {
        if (!fieldsEl) return;
        const ds = selected();
        if (!usable(ds)) { replace(fieldsEl); return; }
        const parts = [];
        if (s.tool === 'quantities' && !model.isDxf(ds)) {
          const row = h('div', { class: 'dm-row-wrap' },
            select(t('model.group.first'), groupOptions(analysis.IFC_GROUPS), s.group1, (v) => { s.group1 = v; run(); }),
            select(t('model.group.second'), groupOptions(analysis.IFC_GROUPS, true), s.group2, (v) => { s.group2 = v; run(); }),
            select(t('model.source'), quantityList.SOURCES.map((v) => ({ value: v, label: t('model.source.' + v) })), s.source, (v) => { s.source = v; run(); if (options.rerenderRight) options.rerenderRight(); }, { 'data-model-source': '' }),
            select(t('model.category'), ['byggdel', 'rum', ''].map((c) => ({ value: c, label: t('model.category.' + (c || 'all')) })), s.category, (v) => { s.category = v; run(); }));
          parts.push(row);
          againstField(ds).then((el) => { if (el && row.isConnected) row.append(el); }).catch((err) => D.log('model', err));
          // The base quantities written into the model, measured on the geometry: a step of its change set in Bearbeta.
          if (writeTools.has('compute_quantities')) {
            parts.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.quantities.compute'), icon: 'ruler', size: 'sm', title: t('model.quantities.compute.tip'), 'data-model-quantities-compute': '',
              onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps: [{ tool: 'compute_quantities', args: { ids: null } }] } }); } })));
          }
        } else if (s.tool === 'quantities') {
          parts.push(h('div', { class: 'dm-row-wrap' },
            select(t('model.group.first'), groupOptions(analysis.DXF_GROUPS), s.layer1, (v) => { s.layer1 = v; run(); }),
            select(t('model.group.second'), groupOptions(analysis.DXF_GROUPS, true), s.layer2, (v) => { s.layer2 = v; run(); })));
        } else if (s.tool === 'issues') {
          const tables = issuesLogic.tablesFor(store.get().datasets, ds);
          if (!tables.length) {
            parts.push(h('p', { class: 'dm-help', text: t('model.issues.none') }),
              !tier.shows('cde.bcf', { server: ds.source && ds.source.cde ? ds.source.cde.connectorId : '' }) ? null : h('div', null, ui.button({ label: t('issues.title'), icon: 'message-square', size: 'sm', title: t('model.issues.open.hint'), onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelIssues: { datasetId: ds.id } }); } })));
          } else {
            if (!tables.some((x) => x.id === s.issuesId)) s.issuesId = tables[0].id;
            const groupOpts = (none) => (none ? [{ value: '', label: t('map.none') }] : []).concat(issuesLogic.SUMMARY_GROUPS.map((g) => ({ value: g, label: t('issues.field.' + g) })));
            parts.push(h('div', { class: 'dm-row-wrap' },
              select(t('model.issues.table'), tables.map((x) => ({ value: x.id, label: x.name })), s.issuesId, (v) => { s.issuesId = v; run(); }),
              select(t('model.group.first'), groupOpts(false), s.igroup1, (v) => { s.igroup1 = v; run(); }),
              select(t('model.group.second'), groupOpts(true), s.igroup2, (v) => { s.igroup2 = v; run(); })));
          }
        } else if (s.tool === 'validate') {
          // IFClite's validation runs in the browser without Python; IfcOpenShell stays a choice while the two are compared (F566).
          const sw = /** @type {any} */ (h('dm-switch', { label: t('model.validate.express'), 'data-ifc-express': '' }));
          sw.checked = s.express;
          sw.addEventListener('change', () => { s.express = sw.checked; run(); });
          parts.push(h('div', { class: 'dm-row-wrap' },
            select(t('model.validate.engine'), analysis.VALIDATORS.map((v) => ({ value: v, label: t('model.validate.engine.' + v) })), s.validator, (v) => { s.validator = v; renderFields(); run(); }, { 'data-ifc-validator': '', title: t('model.validate.engine.hint') }),
            sw, h('span', { class: 'dm-help', text: t(s.validator === 'ifclite' ? 'model.validate.ifclite.note' : 'model.ifc.python.note') })));
        } else if (s.tool === 'ids') {
          // The IDS file stays in the browser: the app reads it, or it is written into Python's file system for ifctester.
          const input = /** @type {any} */ (h('input', { type: 'file', accept: '.ids,.xml', hidden: '', 'data-ifc-ids-input': '' }));
          input.addEventListener('change', async () => {
            const file = input.files && input.files[0];
            if (!file) return;
            s.ids = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
            s.idsPreset = '';
            renderFields(); run();
          });
          // The app's IDS files, then the IDS datasets of the workspace (kind ids, io/importers/ids).
          const presets = (await idsPresets.list().catch(() => [])).concat(store.get().datasets.filter((d) => d.kind === 'ids').map((d) => ({ name: DS + d.id, title: d.name })));
          if (!fieldsEl || s.tool !== 'ids') return;
          if (presets.length) {
            parts.push(h('div', { class: 'dm-row-wrap' },
              select(t('model.ids.preset'), [{ value: '', label: t('model.ids.preset.own') }].concat(presets.map((p) => ({ value: p.name, label: p.title }))), s.idsPreset || '', (v) => { choosePreset(v).then(() => { renderFields(); run(); }); }, { 'data-ifc-ids-preset': '', title: t('model.ids.preset.hint') }),
              s.idsPreset && s.ids ? ui.button({ label: t('model.ids.preset.save'), icon: 'download', size: 'sm', variant: 'ghost', title: t('model.ids.preset.save.hint'), 'data-ifc-ids-save': '', onClick: () => D.require('platform/files').download(new Blob([s.ids.bytes], { type: 'application/xml' }), s.ids.name) }) : null));
          }
          const cde = ds.source && ds.source.cde && ds.source.cde.connectorId && ds.source.cde.projectId ? ds.source.cde : null;
          if (cde) {
            const many = s.pirs && s.pirs.length > 1;
            parts.push(h('div', { class: 'dm-row-wrap', 'data-ifc-ids-pirs': s.pirs ? String(s.pirs.length) : '' },
              ui.button({ label: t('model.ids.pir'), icon: 'list-checks', size: 'sm', variant: 'ghost', loading: s.pirBusy, title: t('model.ids.pir.hint', { host: cde.host || '' }), 'data-ifc-ids-pir': '', onClick: signIn.onPress(cde.connectorId, () => projectIdsFor(ds).then(() => { renderFields(); if (s.ids) run(); })) }),
              many ? select(t('model.ids.pir.which'), s.pirs.map((p) => ({ value: p.key, label: [p.level === 'PIR' ? '' : p.level, p.code, p.title].filter(Boolean).join(' ') })), s.idsPreset.startsWith(PIR) ? s.idsPreset.slice(PIR.length) : '', (v) => { pirIds(ds, s.pirs.find((p) => p.key === v)).then(() => { renderFields(); run(); }); }, { 'data-ifc-ids-pir-which': '' }) : null,
              s.pirError ? h('span', { class: 'dm-warn dm-xs', 'data-ifc-ids-pir-error': '', text: s.pirError }) : null));
          }
          parts.push(h('div', { class: 'dm-row-wrap' },
            ui.button({ title: t('tip.ids.pick'), label: t('model.ids.pick'), icon: 'folder-open', size: 'sm', 'data-ifc-ids-pick': '', onClick: () => input.click() }),
            h('span', { class: 'dm-help', text: s.ids ? t('model.ids.file', { name: s.ids.name }) : t('model.ids.none') }),
            s.ids ? ui.button({ title: t('tip.ids.run'), label: t('model.ids.run'), icon: 'circle-check', size: 'sm', 'data-ifc-ids-run': '', onClick: () => run() }) : null,
            select(t('model.validate.engine'), analysis.IDS_ENGINES.map((v) => ({ value: v, label: t('model.ids.engine.' + v) })), s.idsEngine, (v) => { s.idsEngine = v; renderFields(); if (s.ids) run(); }, { 'data-ifc-ids-engine': '', title: t('model.ids.engine.hint') }),
            h('span', { class: 'dm-help', text: t(s.idsEngine === 'app' ? 'model.ids.app.note' : 'model.ifc.python.note') }), input));
          // The file's lint without Python (data/ids-lint), once per file chosen, before and beside the check.
          if (s.ids) {
            const bytes = s.ids.bytes;
            if (!lintShown || lintShown.bytes !== bytes) lintShown = { bytes, el: D.require('ui/bearbeta/ids-lint-view').mount(bytes) };
            parts.push(lintShown.el);
          }
        } else if (s.tool === 'areas') {
          parts.push(h('div', { class: 'dm-row-wrap' },
            select(t('areas.by'), ['storeys', 'rooms', 'measured', 'measuredRooms'].concat(choice.ruledBy('area', 'DE') ? ['living'] : []).map((v) => ({ value: v, label: t('areas.by.' + v) })), s.areasBy, (v) => { s.areasBy = v; renderFields(); run(); }, { 'data-areas-by': '' }),
            s.areasBy.startsWith('measured') ? select(t('areas.warm'), ['warm', 'none'].map((v) => ({ value: v, label: t('areas.warm.assume.' + v) })), s.areasWarm, (v) => { s.areasWarm = v; run(); }, { 'data-areas-warm': '', title: t('areas.warm.hint') }) : null));
        } else if (s.tool === 'energy') {
          // Without Swedish rules there is no edition, no kind of building to ask about and no primary energy: Um is measured alone (B-289).
          if (!energy.ruled()) {
            const more = energyModule.views(); // the energy frame and the windows' balance, where the country's rules have them
            if (s.energyBy === 'number' || (energyModule.VIEWS.includes(s.energyBy) && !more.includes(s.energyBy))) { s.energyBy = s.energyBy === 'number' && more.includes('frame') ? 'frame' : 'parts'; run(); }
            const apart = more.includes(s.energyBy);
            const bridges = await (apart ? energyPanel().viewFields(s.energyBy, ds) : energyPanel().bridgeFields(ds)); if (!fieldsEl || s.tool !== 'energy') return;
            const f = choice.figures('energy'); const kinds = Object.keys(f.own).some((k) => k.startsWith('um.')) || Object.keys((f.values && f.values.um) || {}).length > 0;
            replace(fieldsEl, h('div', { class: 'dm-row-wrap' }, select(t('energy.by'), ['parts', 'elements'].concat(more).map((v) => ({ value: v, label: t('energy.by.' + v) })), s.energyBy, (v) => { s.energyBy = v; if (more.length) renderFields(); run(); }, { 'data-energy-by': '' }),
              kinds && !apart ? select(t('energy.building'), energy.BUILDINGS.map((v) => ({ value: v, label: t('energy.building.' + v) })), s.energyBuilding, (v) => { s.energyBuilding = v; run(); }, { 'data-energy-building': '' }) : null), ...bridges);
            return;
          }
          if (energyModule.VIEWS.includes(s.energyBy)) { s.energyBy = 'number'; run(); }
          const own = s.energyBy === 'number' ? await energyPanel().fields(ds) : await energyPanel().bridgeFields(ds);
          const again = () => { renderFields(); run(); };
          // The edition chosen in Hantera is the one the tool begins with, and again when the choice there has changed.
          const pick = choice.current('energy'); const from = pick.chosen ? pick.set.key : 'bfs2026';
          if (s.energyFrom !== from) { s.energyFrom = from; if (s.energyRules !== from) { s.energyRules = from; run(); } }
          let when = await ruleDate.create(ds, 'energy', s.energyBy === 'number' ? 'bfs2026' : s.energyRules, again);
          if (!fieldsEl || s.tool !== 'energy') return;
          // An edition that no longer may be used, or not yet, gives way to the one that holds on the case's day (P-364).
          if (s.energyBy !== 'number' && !when.open.includes(s.energyRules)) { s.energyRules = when.open[0]; when = await ruleDate.create(ds, 'energy', s.energyRules, again); if (!fieldsEl || s.tool !== 'energy') return; run(); }
          own.unshift(when.el);
          const by = select(t('energy.by'), ['parts', 'elements', 'number'].map((v) => ({ value: v, label: t('energy.by.' + v) })), s.energyBy, (v) => { s.energyBy = v; renderFields(); run(); }, { 'data-energy-by': '' });
          if (s.energyBy === 'number') parts.push(h('div', { class: 'dm-row-wrap' }, by), ...own);
          else parts.push(h('div', { class: 'dm-row-wrap' }, by,
            select(t('energy.rules'), when.open.map((v) => ({ value: v, label: t('energy.rules.' + v) })), s.energyRules, (v) => { s.energyRules = v; run(); }, { 'data-energy-rules': '' }),
            select(t('energy.building'), energy.BUILDINGS.map((v) => ({ value: v, label: t('energy.building.' + v) })), s.energyBuilding, (v) => { s.energyBuilding = v; run(); }, { 'data-energy-building': '' })), ...own);
        } else if (s.tool === 'building') {
          const own = await buildingPanel().fields(ds);
          if (!fieldsEl || s.tool !== 'building') return;
          parts.push(...own);
        } else if (s.tool === 'schedule') {
          parts.push(...scheduleFields());
        } else if (s.tool === 'clash') {
          const own = await clashPanel().fields(ds);
          if (!fieldsEl || s.tool !== 'clash') return;
          parts.push(...own);
        } else if (s.tool === 'climate') {
          const own = await climatePanel().fields(ds);
          if (!fieldsEl || s.tool !== 'climate') return;
          parts.push(...own);
        } else if (s.tool === 'inventory') {
          const own = await inventoryPanel().fields(ds);
          if (!fieldsEl || s.tool !== 'inventory') return;
          parts.push(...own);
        } else if (s.tool === 'road') {
          parts.push(...(await roadPanel()).fields());
          if (!fieldsEl || /** @type {string} */ (s.tool) !== 'road') return;
        } else if (s.tool === 'psets' || s.tool === 'geometry') {
          const classes = ['IfcElement', 'IfcProduct'].concat(((ds.model && ds.model.elementTypes) || []).map((x) => String(x.name))).filter((v, i, a) => a.indexOf(v) === i);
          if (!classes.includes(s.ifcClass)) s.ifcClass = 'IfcElement';
          const qtos = /** @type {any} */ (h('dm-switch', { label: t('model.psets.qtos') }));
          qtos.checked = s.qtos;
          qtos.addEventListener('change', () => { s.qtos = qtos.checked; run(); });
          parts.push(h('div', { class: 'dm-row-wrap' },
            select(t('model.psets.class'), classes.map((c) => ({ value: c, label: c })), s.ifcClass, (v) => { s.ifcClass = v; run(); }, { 'data-ifc-class': '' }),
            s.tool === 'psets' ? qtos : null, h('span', { class: 'dm-help', text: t('model.ifc.python.note') })));
          // Python starts on the person's press, never on a tab's (as IFC-urval); after that the fields answer by themselves.
          if (!s.ifcAsked) parts.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.ifc.run'), icon: 'play', size: 'sm', title: t('model.ifc.run.tip'), 'data-ifc-tool-run': '', onClick: () => { s.ifcAsked = true; renderFields(); run(); } })));
        } else if (s.tool === 'select') {
          const input = /** @type {any} */ (h('dm-input', { label: t('model.select.query'), placeholder: t('model.select.placeholder'), mono: true, help: t('model.select.help'), 'data-ifc-query': '' }));
          input.value = s.query;
          input.addEventListener('keydown', (e) => { if (/** @type {any} */ (e).key === 'Enter') { s.query = input.value; run(); } });
          parts.push(h('div', { class: 'dm-row-wrap' }, input, ui.button({ title: t('tip.model.select'), label: t('model.select.run'), icon: 'search', size: 'sm', 'data-ifc-select': '', onClick: () => { s.query = input.value; run(); } })));
        } else if (s.tool === 'properties') {
          const list = await propertiesOf(ds);
          if (!fieldsEl || s.tool !== 'properties') return;
          parts.push(select(t('model.property'), [{ value: FILL, label: t('fillrate.title') }].concat(list.map((p) => ({ value: JSON.stringify([p.set, p.name]), label: `${p.set} · ${p.name} (${i18n.formatNumber(p.count)})` }))), s.property, (v) => { s.property = v; run(); }));
        }
        replace(fieldsEl, ...parts);
      }

      /** The model's properties, and the one shown: the first, unless one of this model was chosen. The form and the result both wait for it. */
      async function propertiesOf(ds) {
        const own = names && names.id === ds.id ? names : { id: ds.id, list: await analysis.propertyNames(ds.id) };
        names = own;
        const keys = own.list.map((p) => JSON.stringify([p.set, p.name]));
        if (s.property !== FILL && !keys.includes(s.property)) s.property = keys[0] || '';
        return own.list;
      }
      const refKey = (c) => (c.snapshot ? 'v' + c.snapshot : c.datasetId);
      /** The version the quantities are held against (P-238): a saved version of the model or another model, or none. */
      async function againstField(ds) {
        const list = await D.require('data/model-diff').choices(ds.id);
        if (!list.some((c) => refKey(c) === s.against)) s.against = '';
        if (!list.length) return null;
        return select(t('quantitydiff.against'), [{ value: '', label: t('map.none') }].concat(list.map((c) => ({ value: refKey(c), label: c.label }))), s.against, (v) => { s.against = v; run(); }, { 'data-model-against': '', title: t('quantitydiff.against.hint') });
      }
      /** The elements of a condition marked, and Bearbeta's model view with them. */
      async function markWhere(ds, where, label) {
        const selection = D.require('data/selection');
        const made = where ? await selection.setFromWhere(ds.id, where, [], label) : null;
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: i18n.formatNumber(made.rowids.length) }), { kind: 'ok' });
        D.require('data/open-in').open({ store, shell }, ds.id);
      }

      async function drawResult() {
        pickRow(null);  // the row belongs to the result that goes
        if (!resultEl) return;
        const ds = selected();
        const my = ++seq;
        if (clashView) clashView.hide();
        if (s.tool !== 'climate') resultEl.style.minHeight = ''; // the climate tool holds its height while it is drawn anew
        if (!usable(ds)) { replace(resultEl, h('p', { class: 'dm-help', text: t('model.tool.needs') })); return; }
        // Clash detection is heavy, so it runs on the button, not on choosing the tool.
        if (s.tool === 'clash') { clashPanel().show(ds, resultEl); return; }
        if (s.tool === 'graph') { renderGraph(ds); return; }
        if (s.tool === 'board') { await boardModule.show(ctx, ds, resultEl, { isCurrent: () => my === seq && !!resultEl, open: (card) => openCard(ds, card), save: (out) => { void createDataset(out); } }); return; }
        if (s.tool === 'service') { await D.require('ui/analysis/service-panel').show(ctx, ds, resultEl, { isCurrent: () => my === seq && !!resultEl, save: (out) => { void createDataset(out); } }); return; }
        if (s.tool === 'air' || s.tool === 'pressure' || s.tool === 'sound' || s.tool === 'electric' || s.tool === 'runoff') {
          const mark = (ids, label) => markWhere(ds, `id in (${ids.map(Number).join(', ')})`, label);
          await D.ensure(['draw'], () => D.require(`ui/analysis/${s.tool}-panel`)).then((m) => m.show(ctx, ds, /** @type {any} */ (resultEl), { isCurrent: () => my === seq && !!resultEl, mark, save: (out) => { void createDataset(out); } }))
            .catch((err) => { const text = String((err && err.message) || err); shell.log(text, 'error'); if (my === seq && resultEl) replace(resultEl, h('p', { class: 'dm-error dm-small', text })); });
          return;
        }
        if (s.tool === 'climate') { await climatePanel().run(ds, resultEl, { isCurrent: () => my === seq && !!resultEl, showTable, createDataset }); return; }
        if (s.tool === 'inventory') { await inventoryPanel().run(ds, resultEl, { isCurrent: () => my === seq && !!resultEl, showTable }); return; }
        if (s.tool === 'road') { await (await roadPanel()).run(ds, resultEl, { isCurrent: () => my === seq && !!resultEl, showTable }); return; }
        const facts = ds.model || {};
        try {
          let out;
          if (s.tool === 'summary') out = summary(ds);
          else if (s.tool === 'entities') out = Object.assign(analysis.entityTypes(ds), { note: t('model.entities.note', { n: i18n.formatNumber(facts.entities || 0) }) });
          else if (s.tool === 'quantities' && model.isDxf(ds)) out = await analysis.drawing(ds.id, [s.layer1, s.layer2]);
          else if (s.tool === 'quantities') {
            const groups = [s.group1, s.group2];
            if (s.source !== 'file') replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
            const ref = s.against ? (await D.require('data/model-diff').choices(ds.id)).find((c) => refKey(c) === s.against) : null;
            if (ref) {
              const diff = D.require('analysis/quantity-diff');
              out = await diff.against(ds.id, ref, { groups, category: s.category, source: s.source });
              out.note = [diff.summary(out), t(out.fromFile ? 'quantitydiff.note.file' : 'quantitydiff.note', { name: ref.label })].join(' ');
              out.name = `${ds.name}: ${t('quantitydiff.title')}`;
              if (my !== seq || !resultEl) return;
              showTable(out);
              return;
            }
            out = await quantityList.compute(ds.id, { groups, category: s.category, source: s.source });
            out.note = s.source === 'file' && !facts.quantities ? t('model.source.file.none') : t(`model.source.${s.source}.note`);
            out.listOf = { modelId: ds.id, settings: { groups, category: s.category, source: s.source } };
          } else if (s.tool === 'issues') {
            const tables = issuesLogic.tablesFor(store.get().datasets, ds);
            if (!tables.some((x) => x.id === s.issuesId)) s.issuesId = tables[0] ? tables[0].id : '';
            if (!s.issuesId) { replace(resultEl); return; } // the form says what is missing
            else {
              out = await issuesLogic.summary(s.issuesId, [s.igroup1, s.igroup2]);
              out.columns = out.columns.map((c, i) => Object.assign({}, c, { label: t(issuesLogic.SUMMARY_GROUPS.includes(c.name) ? 'issues.field.' + c.name : 'model.issues.col.' + c.name) }, BCF_LISTS.includes(c.name) ? { said: new Map(out.rows.map((r) => [r[i], D.require('data/bcf-words').word(c.name, r[i], out.rows.map((x) => x[i]))])) } : {}));
              out.note = t('model.issues.note', { name: (tables.find((x) => x.id === s.issuesId) || {}).name || '' });
            }
          } else if (s.tool === 'schedule') {
            if (!s.schedule.text) s.schedule.text = JSON.stringify(schedule.compact(schedule.template(s.schedule.template)), null, 2);
            out = await quantityList.compute(ds.id, s.schedule.text, schedule.TOOL);
            out.note = t('schedule.note', { n: i18n.formatNumber(out.elements), rows: i18n.formatNumber(out.rows.length) });
            out.name = `${ds.name}: ${out.definition.name || t('model.tool.schedule')}`;
            out.listOf = { modelId: ds.id, settings: out.definition, tool: schedule.TOOL };
            out.saveLabel = t('schedule.save');
          } else if (s.tool === 'areas') {
            replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
            if (s.areasBy === 'living' && !choice.ruledBy('area', 'DE')) { s.areasBy = 'measured'; renderFields(); }
            if (s.areasBy === 'living') {
              const living = D.require('analysis/living-area');
              const got = living.reckon((await areaMeasure.measure(ds.id, { living: true })).rooms);
              out = living.tableOf(got, t); out.note = living.noteOf(got, t, (n) => i18n.formatNumber(n));
            } else if (s.areasBy.startsWith('measured')) {
              const got = await areaMeasure.measure(ds.id, { assume: s.areasWarm });
              out = areaMeasure.tableOf(got, s.areasBy, t);
              out.note = areaMeasure.noteOf(got, t, (n) => i18n.formatNumber(n)); if (choice.ruledBy('area', 'SE')) out.rules = choice.stamp(['area']);
            } else {
              const got = await areas.areasOf(ds.id);
              out = areas.tableOf(got, s.areasBy, t);
              out.note = got.rooms.length ? t(choice.ruledBy('area', 'SE') ? 'areas.note' : 'areas.note.plain', { n: i18n.formatNumber(got.rooms.length) }) : t('areas.none');
            }
          } else if (s.tool === 'energy' && s.energyBy === 'number' && energy.ruled()) {
            replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
            out = await energyPanel().compute(ds); out.rules = choice.stamp(['energy'], { energy: 'se-energy-bfs2026' });
          } else if (s.tool === 'energy' && !energy.ruled() && energyModule.views().includes(s.energyBy)) {
            replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
            out = await energyPanel().viewOut(s.energyBy, ds); out.rules = choice.stamp(['energy']);
            out.note = [out.note, choice.basis(choice.figures('energy'), 'energy', t)].join(' ');
          } else if (s.tool === 'building') {
            replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
            out = await buildingPanel().compute(ds);
          } else if (s.tool === 'energy') {
            replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
            const kase = await energyPanel().partCase(ds); const env = await energyPanel().partEnv(ds, await energy.envelopeOf(ds.id));
            const sum = energy.summary(env, s.energyRules, s.energyBuilding, await energyPanel().bridges(ds), kase.id, await energyPanel().onDay(ds)); const extra = await energyPanel().partExtra(ds, env, sum);
            out = energy.tableOf(env, sum, s.energyBy === 'elements' ? 'elements' : 'parts', t); const day = await energyPanel().onDay(ds); const held = choice.current('energy', day).set; if (held || !day) out.rules = choice.stamp(['energy'], energy.ruled() ? { energy: 'se-energy-' + s.energyRules } : day && held ? { energy: held.id } : {}); if (s.energyBy !== 'elements') out.rows.push(...extra.rows);
            const num = (v, d) => (v === null ? '' : i18n.formatNumber(v, { maximumFractionDigits: d }));
            out.note = [t('energy.verdict.' + (sum.um !== null ? sum.verdict : /** @type {Record<string, string>} */ ({ incomplete: 'unknown', measured: 'measured.unknown' })[sum.verdict] || sum.verdict), { um: num(sum.um, 3), limit: num(sum.limit, 2), source: sum.source, building: t('energy.building.' + s.energyBuilding), n: i18n.formatNumber(sum.withoutU + sum.withoutArea), missing: sum.missing.map((m) => t('energy.missing.' + m)).join(', ') }), extra.note,
              env.unknown ? t('energy.unknown', { n: i18n.formatNumber(env.unknown) }) : '', D.require('data/element-standing').goneText(env.gone), sum.verdict === 'empty' ? '' : !energy.ruled() ? t('energy.caveat.measured') : t(sum.bridges === null ? 'energy.caveat' : 'energy.caveat.bridges'), energy.basis(s.energyRules, t, day), energyWord(), kase.note].filter(Boolean).join(' ');
          } else if (s.tool === 'list') {
            out = await analysis.quantityList(ds.id);
            out.note = (out.rows.length ? t('model.list.note') : t('model.source.file.none')) + (out.provisions ? ' ' + t('coverage.provisions', { n: i18n.formatNumber(out.provisions) }) : '');
          } else if (s.tool === 'properties') {
            await propertiesOf(ds);
            if (my !== seq || !resultEl) return;
            if (s.property === FILL) {
              out = await D.require('analysis/fill-rate').table(ds.id);
              out.note = t('fillrate.note');
              out.name = `${ds.name}: ${t('fillrate.title')}`;
              out.pick = { label: t('fillrate.mark'), title: t('fillrate.mark.hint'), run: (row) => markWhere(ds, out.whereMissing(row), out.rows[row].slice(0, 3).join(' · ')) };
            } else if (!s.property) out = { columns: [], rows: [], note: t('model.properties.none') };
            else { const [set, name] = JSON.parse(s.property); out = await analysis.propertyValues(ds.id, set, name); out.note = `${set} · ${name}`; }
          } else if (s.tool === 'validate' && s.validator === 'ifclite') {
            replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.validate.progress') }));
            out = await analysis.schemaCheck(ds.id, { rules: s.express });
            const validation = D.require('data/ifc-validation');
            validation.record(ds.id, 'schema', validation.localResult('validate', out, { express: s.express })).catch((err) => D.log('validation', err));
            out.note = t(out.total > out.rows.length ? 'model.validate.note.more' : 'model.ifc.note.validate', { n: i18n.formatNumber(out.total), shown: i18n.formatNumber(out.rows.length) })
              + ' · ' + t(out.summary.file && out.summary.file !== out.summary.schema.toUpperCase() ? 'model.validate.note.tables' : 'model.validate.note.schema', { schema: out.summary.schema, file: out.summary.file });
          } else if (analysis.IFC_TOOLS.includes(s.tool)) {
            // In Python with IfcOpenShell: the first time Python starts and the wheels are fetched after consent.
            if (s.tool === 'select' && !s.query.trim()) out = { columns: [], rows: [], note: t('model.select.empty') };
            else if ((s.tool === 'psets' || s.tool === 'geometry') && !s.ifcAsked) out = { columns: [], rows: [], note: t('model.ifc.waiting') };
            else if (s.tool === 'ids' && !s.ids) out = { columns: [], rows: [], note: t('model.ids.empty') };
            else {
              const catalog = D.require('engines/python/catalog'); const inApp = s.tool === 'ids' && s.idsEngine === 'app';
              if (inApp) replace(resultEl, h('dm-progress', { indeterminate: true, label: t('model.ids.progress') }));
              // Python's own check of a large model takes minutes: it says how far it has come, and Avbryt ends it (P-2142).
              const stopping = new AbortController(); const bar = /** @type {any} */ (h('dm-progress', { indeterminate: true, said: true, 'data-ifc-tool-progress': '', label: t('model.ifc.loading', { mb: Math.round((catalog.RUNTIME_SIZE + catalog.IFC_SIZE) / 1048576) }) }));
              if (!inApp) {
                const stays = !!(D.capabilities && D.capabilities.sharedArrayBuffer);
                replace(resultEl, bar, h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t(stays ? 'model.ifc.stop.tip' : 'model.ifc.stop.tip.restart'), 'data-ifc-tool-stop': '', onClick: () => stopping.abort() })));
              }
              const onProgress = (/** @type {{done: number, total: number}} */ p) => {
                const all = p.done >= p.total; bar.toggleAttribute('indeterminate', all); if (!all) bar.setAttribute('value', String(Math.floor(100 * p.done / p.total)));
                bar.setAttribute('label', all ? t('model.validate.progress') : t('model.validate.progress.n', { done: i18n.formatNumber(p.done), total: i18n.formatNumber(p.total) }));
              };
              let params = s.tool === 'validate' ? { express: s.express } : s.tool === 'psets' ? { ifc_class: s.ifcClass, qtos: s.qtos } : s.tool === 'geometry' ? { ifc_class: s.ifcClass } : s.tool === 'select' ? { query: s.query } : {};
              if (s.tool === 'ids' && !inApp) {
                const path = '/data/ids/' + s.ids.name.replace(/[^\w.-]+/g, '_');
                await D.require('data/python-bridge').bridge.writeFile(path, await D.require('platform/turns').copy(s.ids.bytes));
                params = { ids: path };
              }
              out = inApp ? await analysis.idsCheck(ds.id, s.ids.bytes) : await analysis.ifcTool(ds.id, s.tool, params, { signal: stopping.signal, onProgress });
              // The latest result shows on the card Validera modellen in Hantera; keeping it changes nothing in the dataset.
              if (s.tool === 'validate' || s.tool === 'ids') {
                const validation = D.require('data/ifc-validation');
                validation.record(ds.id, s.tool === 'ids' ? 'ids' : 'schema', validation.localResult(s.tool, out, { file: s.ids ? s.ids.title || s.ids.name : '', fileName: s.ids ? s.ids.name : '', express: s.express })).catch((err) => D.log('validation', err));
              }
              const sum = out.summary;
              // A specification whose applicability matched nothing is not tested, told apart from those that passed.
              const needsPython = (sum && sum.python) || 0;
              const untested = s.tool === 'ids' ? D.require('data/ifc-validation').verdicts(out).filter((v) => v.verdict === 'untested').length - needsPython : 0;
              out.note = s.tool === 'ids' && sum
                ? t('model.ids.note', { specs: i18n.formatNumber(sum.specifications || 0), checks: i18n.formatNumber(sum.checks || 0), pass: i18n.formatNumber(sum.checks_pass || 0), fail: i18n.formatNumber(sum.checks_fail || 0) })
                  + (untested ? ' · ' + t('ids.untested.n', { n: i18n.formatNumber(untested) }) : '') + (needsPython ? ' · ' + t('model.ids.python.n', { n: needsPython }) : '')
                : t('model.ifc.note.' + s.tool, { n: i18n.formatNumber(out.total) });
              if (s.tool === 'ids') out.issues = await D.ensure(['kontrollera'], () => D.require('ui/share/ids-send')).then((m) => m.button(ctx, ds, out, s.ids.name));
            }
          }
          if (my !== seq || !resultEl) return;
          out.name = out.name || `${ds.name}: ${toolText(s.tool)}`;
          // A requirement without a value ends in a colon in ifctester's label. The issues keep the label, which their topics are known by.
          const need = s.tool === 'ids' ? out.columns.findIndex((c) => c.name === 'krav') : -1;
          showTable(need < 0 ? out : Object.assign({}, out, { rows: out.rows.map((r) => r.map((v, i) => (i === need && v ? String(v).replace(/:\s*$/, '') : v))) }));
        } catch (err) {
          if (my !== seq || !resultEl) return;
          if (err && err.name === 'AbortError') {
            replace(resultEl, h('p', { class: 'dm-help', 'data-ifc-tool-stopped': '', text: t('model.ifc.stopped') }), h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.ifc.again'), icon: 'play', size: 'sm', title: t('model.ifc.again.tip'), 'data-ifc-tool-again': '', onClick: () => { run(); } })));
            return;
          }
          // A Python traceback ends with the line that matters; the whole text goes to the log.
          const text = String((err && err.message) || err).trim();
          // The lint above has already said that the file is no IDS (L56).
          const told = s.tool === 'ids' && text === t('import.err.ids');
          replace(resultEl, told ? null : h('p', { class: 'dm-error dm-small', text: text.split('\n').pop() || text }));
          shell.log(text, 'error');
        }
      }
      /** Where a card of Instrumentpanel has its figures: another tool here, or another mode (P-431). @param {any} ds @param {string} card */
      function openCard(ds, card) {
        const tool = { elements: 'quantities', areas: 'areas', issues: 'issues', climate: 'climate' }[card];
        if (tool) { s.tool = tool; showTool(); renderFields(); run(); if (options.rerenderRight) options.rerenderRight(); return; }
        if (card === 'checks') { elsewhere({ datasetId: ds.id, tool: 'validate' }); return; }
        if (card === 'control') { store.set({ selectedId: ds.id }); shell.activate('kontrollera'); return; }
        D.require('data/open-in').open({ store, shell }, ds.id, { openModelStrip: { datasetId: ds.id, kind: card === 'cost' ? 'costs5d' : 'schedule4d' } });
      }
      // ---- the IFC graph in the browser (IB-07) -----------------------------------------------------------------
      function renderGraph(ds) {
        const g = s.graph;
        const done = g.result && g.resultFor === ds.id ? g.result : null;
        // The IFC5 graph beside it, kept while the tool is drawn again (P-809).
        if (!g.ifc5 || g.ifc5For !== ds.id) { g.ifc5 = D.require('ui/kinds/ifc5-saved').create({ shell, store }, ds); g.ifc5For = ds.id; }
        const ifc5 = g.ifc5;
        replace(resultEl,
          h('p', { class: 'dm-help', text: t('model.graph.help') }),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('model.graph.run'), icon: 'network', size: 'sm', loading: g.busy, title: t('model.graph.run.hint'), 'data-ifc-graph-run': '', onClick: () => runGraph() }),
            done ? ui.button({ label: t('model.graph.open'), icon: 'share-2', size: 'sm', title: t('model.graph.open.hint'), 'data-ifc-graph-open': '', onClick: () => { store.set({ selectedId: done.meta.id }); shell.activate('analysera'); } }) : null),
          g.busy ? h('dm-progress', { indeterminate: true, label: g.progress || t('model.graph.progress.start'), 'data-ifc-graph-progress': '' }) : null,
          g.error ? h('p', { class: 'dm-error dm-small', text: g.error }) : null,
          done ? h('p', { class: 'dm-small', 'data-ifc-graph-done': '', text: t('model.graph.done', { name: done.meta.name, nodes: i18n.formatNumber(done.nodes), edges: i18n.formatNumber(done.edges), skipped: i18n.formatNumber(done.skipped), schema: done.schema }) }) : null, ifc5);
      }
      async function runGraph() {
        const ds = selected();
        const g = s.graph;
        if (!usable(ds) || g.busy) return;
        g.busy = true; g.error = ''; g.progress = '';
        renderGraph(ds);
        try {
          const local = await D.ensure(['families'], () => D.require('data/ifc-local-graph'));
          g.result = await local.build(ds.id, { name: t('model.graph.name', { name: ds.name }), onProgress: (p) => {
            g.progress = t('model.graph.progress', { done: i18n.formatNumber(p.done), total: i18n.formatNumber(p.total) });
            const bar = resultEl && resultEl.querySelector('[data-ifc-graph-progress]');
            if (bar) bar.setAttribute('label', g.progress);
          } });
          g.resultFor = ds.id;
          shell.log(t('model.graph.done', { name: g.result.meta.name, nodes: i18n.formatNumber(g.result.nodes), edges: i18n.formatNumber(g.result.edges), skipped: i18n.formatNumber(g.result.skipped), schema: g.result.schema }), 'ok');
        } catch (err) {
          g.error = String((err && err.message) || err);
          shell.log(g.error, 'error');
        } finally {
          g.busy = false;
          const now = selected();
          if (resultEl && s.tool === 'graph' && now && now.id === ds.id) renderGraph(ds);
        }
      }
      function summary(ds) {
        const f = ds.model || {};
        const col = (name) => ({ name, type: 'text', label: t('model.summary.' + name) });
        const rows = model.isDxf(ds)
          ? [[t('model.field.format'), 'DXF ' + (f.version || '')], [t('model.field.units'), f.units || '–'], [t('model.field.entities'), i18n.formatNumber(f.entities || 0)], [t('model.field.blocks'), i18n.formatNumber(f.blocks || 0)], [t('model.layers'), i18n.formatNumber((f.layers || []).length)], [t('model.field.file'), f.file || '']]
          : [[t('model.field.format'), f.schema || ''], [t('model.field.project'), f.project || ''], [t('model.field.building'), f.building || ''], [t('model.field.application'), f.application || ''], [t('model.field.elements'), i18n.formatNumber(f.elements || 0)], [t('model.field.rooms'), i18n.formatNumber(f.rooms || 0)], [t('model.field.storeys'), (f.storeys || []).map((x) => x.name).join(', ')], [t('model.properties'), i18n.formatNumber(f.properties || 0)], [t('model.quantities'), i18n.formatNumber(f.quantities || 0)], [t('model.field.entities'), i18n.formatNumber(f.entities || 0)], [t('model.field.units'), f.units ? f.units.LENGTHUNIT : ''], [t('model.field.file'), f.file || '']];
        return { columns: [col('field'), col('value')], rows: rows.filter((r) => r[1] !== ''), note: t('model.tool.about.summary') };
      }
      const labelOf = (c) => (c.label && c.label !== c.name ? c.label : i18n.has('model.col.' + c.name) ? t('model.col.' + c.name) : c.name);
      /** The columns of issues with a list of the project's, whose default values are shown in words while the rows keep them as they are (P-2473). */
      const BCF_LISTS = ['topic_status', 'topic_type', 'priority'];
      const CODED = new Set(['niva', 'kategori', 'slag']);
      /** The words of the codes in a table (error, unique_rule, langd), here where they are read; the dataset made keeps the codes. */
      const wordOf = (c, v) => (c.said ? c.said.get(v) || v : typeof v === 'string' && CODED.has(c.name) && i18n.has('model.code.' + v) ? t('model.code.' + v) : v);
      /** The row chosen in the table, whole: every value and, where the row is about an element, the way to it in Bearbeta. */
      let picked = /** @type {{tool: string, out: any, row: any[]}|null} */ (null);
      const pickRow = (row) => { const had = !!picked; picked = row; if ((row || had) && options.rerenderRight) options.rerenderRight(); };
      function pickedView() {
        const { out, row } = /** @type {any} */ (picked);
        const kv = /** @type {any} */ (h('dm-kv', { 'data-model-row': '' }));
        kv.items = out.columns.map((c, i) => [c, row[i]]).filter(([, v]) => v !== null && v !== undefined && v !== '')
          .map(([c, v]) => ({ label: labelOf(c), value: typeof v === 'number' && c.name !== 'id' && c.name !== 'step_id' ? i18n.formatNumber(v) : String(wordOf(c, v)) }));
        const guid = row[out.columns.findIndex((c) => c.name === 'guid' || c.name === 'global_id')];
        const show = async () => {
          const ds = selected();
          const engine = (await ctx.services.datasets.ensureOpen(ds.id)).engine;
          const res = await engine.exec('select id from data where guid = ? limit 1', [guid]);
          if (!res[0]) { ui.toast.show(t('model.row.notpart'), { kind: 'info' }); return; }
          store.set({ selectedId: ds.id, openElement: { datasetId: ds.id, id: res[0].values[0][0] } }); shell.activate('bearbeta');
        };
        return h('div', { class: 'dm-stack-sm' }, kv, guid ? h('div', null, ui.button({ label: t('soka.open.element'), icon: 'box', size: 'sm', title: t('kontrollera.federated.show.hint'), 'data-model-row-show': '', onClick: () => show().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) })) : null);
      }
      /**
       * The volumes a file states for what is swept along an alignment and that the shape does not have (P-1876): no error against the
       * schema, so they stand for themselves beside its findings, with the file's own unit (P-1901). Those larger than a
       * box round the shape stand first and are wrong; the others may be right, measured in another way (P-1894). Null without any. @param {any[]|undefined} list
       */
      function volumesAlong(list) {
        if (!list || !list.length) return null;
        const n = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 3 }); const unit = list[0].enhet; const ds = selected();
        const part = (/** @type {string} */ kind, /** @type {any[]} */ rows) => {
          if (!rows.length) return null;
          const again = Array.from(new Set(rows.filter((x) => x.raknas).map((x) => x.guid))); const kept = rows.filter((x) => !x.raknas).length;
          return h('div', { class: 'dm-stack-sm', 'data-model-volumes-part': kind },
            h('p', { class: (kind === 'over' ? 'dm-warn' : 'dm-help') + ' dm-small', text: t('model.volumes.' + kind, { n: rows.length }) }),
            h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table' },
              h('thead', null, h('tr', null, ...[t('model.col.typ'), t('model.col.guid'), t('model.volumes.quantity')].map((text) => h('th', { scope: 'col', text })), ...[t('model.volumes.was'), t('model.volumes.now')].map((text) => h('th', { scope: 'col', class: 'dm-num', text: unit ? `${text} (${unit})` : text })))),
              h('tbody', null, ...rows.slice(0, 200).map((x) => h('tr', null, h('td', { text: x.typ || '' }), h('td', { text: x.guid || '#' + x.id }), h('td', { text: x.mangd || '' }), h('td', { class: 'dm-num', text: n(x.anges) }), h('td', { class: 'dm-num', text: n(x.formen) })))))),
            kept ? h('p', { class: 'dm-help dm-small', text: t('model.volumes.kept', { n: kept }) }) : null,
            again.length && ds && writeTools.has('compute_quantities') ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.volumes.measure'), icon: 'ruler', size: 'sm', title: t('model.volumes.measure.tip'), 'data-model-volumes-measure': kind,
              onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps: [{ tool: 'compute_quantities', args: { ids: again } }] } }); } })) : null);
        };
        return h('section', { class: 'dm-stack-sm', 'data-model-volumes': String(list.length), 'aria-label': t('model.volumes.title') }, h('h3', { class: 'dm-small', text: t('model.volumes.title') }),
          part('over', list.filter((x) => x.omojlig)), part('other', list.filter((x) => !x.omojlig)),
          h('p', { class: 'dm-help dm-small', text: t('model.volumes.schema') + (unit ? '' : ' ' + t('model.volumes.nounit')) }));
      }
      function showTable(out) {
        const table = /** @type {any} */ (h('dm-table'));
        const coded = out.columns.some((c) => c.said || CODED.has(c.name));
        pickRow(null);
        table.addEventListener('dm-row', (e) => { const r = out.rows[/** @type {any} */ (e).detail.index]; if (r) pickRow({ tool: s.tool, out, row: r }); });
        // What is done with a row of the table, once one is chosen.
        let row = -1;
        const act = out.pick ? /** @type {any} */ (ui.button({ label: out.pick.label, icon: 'scan-line', size: 'sm', disabled: true, title: out.pick.title, 'data-model-pick': '', onClick: () => out.pick.run(row) })) : null;
        if (act) table.addEventListener('dm-row', (e) => { row = /** @type {any} */ (e).detail.index; act.removeAttribute('disabled'); });
        replace(resultEl,
          h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-grow', text: out.lead || out.note || '' }), act, out.issues || null,
            ui.button({ label: out.saveLabel || t('text.create.dataset'), icon: 'table', size: 'sm', disabled: !out.rows.length, title: out.listOf && out.listOf.tool === schedule.TOOL ? t('schedule.save.hint') : undefined, 'data-model-save': '', onClick: () => createDataset(out) })),
          volumesAlong(s.tool === 'validate' && out.summary ? out.summary.volumes : undefined),
          out.coverage && quantityCoverage.warning(out.coverage) ? h('p', { class: 'dm-warn dm-small', 'data-model-doubles': '', text: quantityCoverage.warning(out.coverage) }) : null,
          out.coverage ? h('details', { class: 'dm-more', 'data-model-covers': '' }, h('summary', { text: t('coverage.title') }), ...quantityCoverage.lines(out.coverage).map((line) => h('p', { class: 'dm-small', text: line }))) : null,
          out.how ? h('details', { class: 'dm-more', 'data-model-how': '' }, h('summary', { text: t('banalys.sun.how') }), ...out.how.map((/** @type {string} */ line) => h('p', { class: 'dm-help dm-small', text: line }))) : null,
          // A result without columns is its sentence alone: a frame with only # says nothing more.
          h('div', { class: 'dm-table-wrap', 'data-model-result': s.tool, hidden: !out.columns.length }, table));
        requestAnimationFrame(() => {
          if (!table.isConnected) return;
          table.setData({ columns: D.require('ui/table').fitWidths(out.columns.map((c) => ({ key: c.name, label: labelOf(c), type: c.type, width: c.width })), out.rows.slice(0, 200).map((r) => (coded ? r.map((v, i) => wordOf(out.columns[i], v)) : r))), rowCount: Math.min(out.rows.length, PREVIEW_ROWS), rowProvider: async (start, count) => out.rows.slice(start, start + count).map((r) => (coded ? r.map((v, i) => wordOf(out.columns[i], v)) : r)) });
        });
      }
      async function createDataset(out) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: out.name });
        if (!name) return;
        try {
          const label = (c) => (c.label && c.label !== c.name ? c.label : (i18n.has('model.col.' + c.name) ? t('model.col.' + c.name) : c.name));
          // A take-off of an IFC model is a quantity list that knows its model and is counted again when the model changes (T6).
          const meta = out.listOf ? await quantityList.create(out.listOf.modelId, out.listOf.settings, name, out.listOf.tool)
            : await datasets.create({ name, columns: out.columns.map((c) => ({ name: c.name, type: c.type, label: label(c) })), rows: out.rows, description: out.note || '', source: Object.assign({ kind: 'derived', beside: true }, out.rules ? { rules: choice.bare(out.rules) } : {}) });
          const msg = t('text.dataset.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /**
       * The schedule's fields: one of the app's schedules to start from, and the definition as JSON to change (the columns with their
       * short paths); Visa (or Ctrl+Enter) shows it.
       */
      function scheduleFields() {
        if (!s.schedule.text) s.schedule.text = JSON.stringify(schedule.compact(schedule.template(s.schedule.template)), null, 2);
        const editor = /** @type {any} */ (h('dm-code', { language: 'json', label: t('schedule.definition'), 'data-schedule-definition': '' }));
        editor.value = s.schedule.text;
        editor.addEventListener('dm-change', () => { s.schedule.text = editor.value; });
        editor.addEventListener('dm-run', () => { s.schedule.text = editor.value; run(); });
        const more = /** @type {any} */ (h('details', { class: 'dm-more', open: !!s.schedule.open, 'data-schedule-more': '' }, h('summary', { text: t('schedule.definition.more') }), h('p', { class: 'dm-help', text: t('schedule.help') }), editor));
        more.addEventListener('toggle', () => { s.schedule.open = more.open; if (more.open && editor.cm) editor.cm.refresh(); });
        return [
          h('div', { class: 'dm-row-wrap' },
            select(t('schedule.template'), Object.keys(schedule.TEMPLATES).map((k) => ({ value: k, label: t('schedule.template.' + k) })), s.schedule.template, (v) => {
              s.schedule.template = v; s.schedule.text = ''; s.schedule.groups = []; renderFields(); run();
            }, { 'data-schedule-template': '', title: t('schedule.template.hint') }),
            ui.button({ label: t('schedule.run'), icon: 'play', size: 'sm', title: t('schedule.run.hint'), 'data-schedule-run': '', onClick: () => { s.schedule.text = editor.value; run(); } })),
          h('div', { class: 'dm-row-wrap' }, ...['geometry', 'yesNo', 'dash'].map((key) => scheduleChoice(key, editor))),
          D.require('ui/analysis/schedule-columns').create({ modelId: selected().id, editor, open: s.schedule.columns, onOpen: (open) => { s.schedule.columns = open; }, changed: (text) => { s.schedule.text = text; editor.dispatchEvent(new CustomEvent('dm-change')); run(); }, fail: (err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' }) }),
          headingsField(editor),
          cuttingFields(editor),
          wasteFields(editor),
          // The definition is for the one who writes a selection or a formula of their own; the choices above are enough for the rest.
          more,
        ];
      }
      /**
       * A choice of the definition as a switch (P-130, P-134): the definition's text gets or loses the key, so that the two say the same.
       * A definition that is no JSON is left as it is; showing it then says what is wrong. @param {string} key @param {any} editor
       */
      function scheduleChoice(key, editor) {
        const read = () => { try { const d = JSON.parse(editor.value); return d && typeof d === 'object' && !Array.isArray(d) ? d : null; } catch (_err) { return null; } };
        const sw = /** @type {any} */ (h('dm-switch', { label: t('schedule.choice.' + key), title: t('schedule.choice.' + key + '.hint'), ['data-schedule-' + key.toLowerCase()]: '' }));
        sw.checked = !!(read() || {})[key];
        sw.addEventListener('change', () => {
          const d = read();
          if (d) { if (sw.checked) d[key] = true; else delete d[key]; editor.value = JSON.stringify(d, null, 2); }
          s.schedule.text = editor.value; run();
        });
        editor.addEventListener('dm-change', () => { const d = read(); if (d) sw.checked = !!d[key]; });
        return sw;
      }
      /**
       * Which column the schedule has its headings and subtotals by, with the rows kept under them (P-817). Without headings the
       * definition gets back the groups it had. Nothing for a cutting plan, whose rows are lengths to buy. @param {any} editor
       */
      function headingsField(editor) {
        const read = () => { try { const d = JSON.parse(editor.value); return d && Array.isArray(d.columns) ? d : null; } catch (_err) { return null; } };
        const holder = h('div', { class: 'dm-row-wrap' }); let shown = '';
        const show = () => {
          const d = read();
          if (!d) return;
          const cols = d.cutting ? [] : d.columns.filter((c) => c && c.Identifier).map((c) => ({ value: String(c.Identifier), label: String(c.Name || c.Identifier) }));
          const now = d.headings && Array.isArray(d.groupBy) ? String(d.groupBy[0] || '') : ''; const key = JSON.stringify([now, cols]);
          if (key === shown) return;
          shown = key;
          replace(holder, cols.length ? select(t('schedule.headings'), [{ value: '', label: t('schedule.headings.none') }].concat(cols), now, (v) => {
            const def = read();
            if (!def) return;
            if (!def.headings) s.schedule.groups = def.groupBy || [];
            if (v) { def.headings = true; def.groupBy = [v]; } else { delete def.headings; def.groupBy = s.schedule.groups || []; }
            editor.value = JSON.stringify(def, null, 2); s.schedule.text = editor.value; show(); run();
          }, { 'data-schedule-headings': '', title: t('schedule.headings.hint') }) : null);
        };
        editor.addEventListener('dm-change', show); show();
        return holder;
      }
      /** The stock lengths and the kerf of a cutting plan (P-433) as fields that write the definition, in the unit of its
       * column of lengths; what is no number is said beside the field and changes nothing. Null for other schedules. @param {any} editor */
      function cuttingFields(editor) {
        const read = () => { try { const d = JSON.parse(editor.value); return d && d.cutting && typeof d.cutting === 'object' ? d : null; } catch (_err) { return null; } };
        const now = read();
        if (!now) return null;
        /** The unit the lengths are read in. @param {any} d */
        const labelOf = (key, d) => { const c = (Array.isArray(d.columns) ? d.columns : []).find((x) => x && x.Identifier === d.cutting.length); return t('schedule.cutting.' + key, { unit: (c && c.Unit) || '–' }); };
        const field = (key, value, parse) => {
          const input = /** @type {any} */ (h('dm-input', { label: labelOf(key, now), title: t('schedule.cutting.' + key + '.hint'), value, inline: '', ['data-schedule-cutting-' + key]: '' }));
          input.addEventListener('change', () => {
            const d = read();
            if (!d) return;
            const got = parse(String(input.value));
            input.error = got === null ? t('field.err.number') : '';
            if (got === null) return;
            d.cutting[key] = got; editor.value = JSON.stringify(d, null, 2); s.schedule.text = editor.value; run();
          });
          editor.addEventListener('dm-change', () => { const d = read(); if (d) input.setAttribute('label', labelOf(key, d)); });
          return input;
        };
        const number = (text) => { const v = Number(text.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) && v >= 0 ? v : null; };
        const several = (text) => { const list = text.split(';').filter((x) => x.trim()).map(number); return list.length && list.every(Boolean) ? list : null; };
        return h('div', { class: 'dm-row-wrap' },
          field('stock', (now.cutting.stock || []).join('; '), several),
          field('kerf', String(now.cutting.kerf || 0).replace('.', ','), number));
      }
      /** What is wasted of each kind (P-816), per cent, written into the definition; null for a schedule without waste. @param {any} editor */
      function wasteFields(editor) {
        const read = () => { try { const d = JSON.parse(editor.value); return d && d.waste && typeof d.waste === 'object' ? d : null; } catch (_err) { return null; } };
        const now = read();
        if (!now) return null;
        return h('div', { class: 'dm-row-wrap' }, Object.keys(now.waste).map((kind) => {
          const name = i18n.has('schedule.part.' + kind) ? t('schedule.part.' + kind) : kind;
          const input = /** @type {any} */ (h('dm-input', { label: t('schedule.waste', { part: name }), title: t('schedule.waste.hint'), value: String(now.waste[kind]).replace('.', ','), inline: '', 'data-schedule-waste': kind }));
          input.addEventListener('change', () => {
            const d = read();
            if (!d) return;
            const text = String(input.value).replace(/\s/g, '').replace(',', '.'); const v = Number(text); const ok = text !== '' && v >= 0 && v <= 100;
            input.error = ok ? '' : t('schedule.err.waste');
            if (!ok) return;
            d.waste[kind] = v; editor.value = JSON.stringify(d, null, 2); s.schedule.text = editor.value; run();
          });
          return input;
        }));
      }
      /**
       * The inspector's sections (ui/pane-sections, B-154): the tool with its explanation inside, the climate declaration's or the
       * inventory's sources and limits, and the model.
       * @returns {Array<{id: string, title: string, content: any}>}
       */
      function inspector() {
        const ds = selected();
        return [
          ...(picked && picked.tool === s.tool && usable(ds) ? [{ id: 'row', title: t('model.row'), content: pickedView() }] : []),
          { id: 'tool', title: toolText(s.tool), content: h('p', { class: 'dm-help dm-small', text: toolText(s.tool, 'about.') }) },
          ...(s.tool === 'climate' ? climatePanel().inspector() : s.tool === 'inventory' ? inventoryPanel().inspector() : []),
          { id: 'dataset', title: t('text.dataset'), content: h('p', { class: 'dm-help dm-small', 'data-pane-hint': usable(ds) ? null : '', text: usable(ds) ? ds.name : t('shell.select.dataset') }) },
        ];
      }
      /** Choose one of the app's IDS files for IDS-kontroll ('' for the person's own file). @param {string} name */
      /** The server's connection for a model of a project there, signed in. */
      async function cdeConnector(cde) {
        const opencde = await openCde();
        return { opencde, connector: await signIn.ensure(cde.connectorId, { host: cde.host, opencde }) };
      }
      /** Projektets IDS: the PIR of the model's project that set an IDS for its file type; one is taken at once, several are offered. */
      async function projectIdsFor(ds) {
        const cde = ds.source.cde;
        if (s.pirBusy) return;
        s.pirBusy = true; s.pirError = ''; renderFields();
        try {
          const { opencde, connector } = await cdeConnector(cde);
          const file = (ds.model && ds.model.file) || (ds.source && ds.source.fileName) || 'model.ifc';
          s.pirs = await opencde.projectIds(connector, cde.projectId, file);
          if (!s.pirs.length) s.pirError = t('model.ids.pir.none');
          else if (s.pirs.length === 1) await pirIds(ds, s.pirs[0], { opencde, connector });
        } catch (err) { s.pirError = String((err && err.message) || err); }
        s.pirBusy = false;
      }
      /** The IDS file of a PIR (its IDS container) or of an OIR or AIR (its organisation's file), fetched from the server, as the file the check runs with. */
      async function pirIds(ds, pir, got) {
        if (!pir) return;
        try {
          const { opencde, connector } = got || (await cdeConnector(ds.source.cde));
          const file = await opencde.requirementIdsFile(connector, pir);
          if (!file) throw new Error(t('model.ids.pir.nofile', { code: pir.code || pir.title }));
          s.ids = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
          s.idsPreset = PIR + pir.key;
        } catch (err) { s.pirError = String((err && err.message) || err); }
      }
      /** The IDS file of an earlier check by its name: one of the workspace's, else one of the app's, or '' when it is no longer here. @param {string} file @returns {Promise<string>} */
      async function idsNamed(file) {
        const bare = (x) => String(x || '').replace(/\.ids$/i, '').trim().toLowerCase();
        const own = store.get().datasets.find((d) => d.kind === 'ids' && bare(d.name) === bare(file)); if (own) return DS + own.id;
        const preset = (await idsPresets.list().catch(() => [])).find((p) => bare(p.file) === bare(file)); return preset ? preset.name : '';
      }
      async function choosePreset(name) {
        if (!name) { s.idsPreset = ''; s.ids = null; return; }
        try {
          if (name.startsWith(DS)) {
            const file = await idsOf(name.slice(DS.length));
            if (!file) throw new Error(t('ids.err.nofile'));
            // Its result is kept under the dataset's name, as when it is run from the list of checks (J142).
            s.ids = Object.assign({ title: (store.get().datasets.find((d) => d.id === name.slice(DS.length)) || {}).name || '' }, file); s.idsPreset = name;
            return;
          }
          const p = await idsPresets.load(name);
          s.ids = { name: p.name, bytes: p.bytes };
          s.idsPreset = name;
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** Open IDS-kontroll with one of the app's IDS files, from another tool (Materialinventering); the check runs as on a picked file. */
      async function openIds(name) {
        const ds = selected();
        if (!offered.includes('ids')) { if (ds) elsewhere({ datasetId: ds.id, tool: 'ids', preset: name }); return; }
        await choosePreset(name);
        s.tool = 'ids';
        showTool();
        renderFields(); run();
        if (options.rerenderRight) options.rerenderRight();
      }
      function datasetChanged() { names = null; picked = null; if (fieldsEl) { renderFields(); run(); } }
      function destroy() { seq++; if (clashView) clashView.hide(); fieldsEl = null; resultEl = null; }
      return { center, inspector, datasetChanged, destroy, state: s };
    }
    return { create, CHECK_TOOLS, IFC_TOOLS, GROUPS, groupOf };
  });
})();
