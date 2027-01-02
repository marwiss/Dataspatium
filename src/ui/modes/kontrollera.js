// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Kontrollera": data tried against requirements. A table is tried against simple rules, every column's type and
 * number of empty values and the number of duplicate rows, counted in the dataset's SQL engine: at once for a small table,
 * on the button for a large one. An IFC model shows the checks that exist elsewhere, reused as they are: the card Validera
 * modellen (the server's check of the file, the schema, IDS and clash detection with their latest results; its buttons open the
 * checks themselves here, as the tools of ui/analysis/model-panel with CHECK_TOOLS in place of the cards, B-143) and the panel Jämför versioner, and the card Dubbletter mellan modeller (the model
 * against other IFC models of the building in the workspace, on the button; ui/kinds/federated-card), and the card Topologi (the rooms the walls
 * enclose per storey, open wall ends and the external walls per compass direction, on the button), and the card IFC-klasser (the
 * model against the right IFC class, on the button; decision B-57.2), and the card Grunduppgifter (the basic requirements of the
 * guidance Praxi in the app's own words, on the button), and the card Beteckningar och system (the reference designations in the
 * elements' Tag and the systems' members, on the button; ui/kinds/designations-card, IB-19), the card Georeferering (where the model and its linked models lie on the map and what deviates, on the
 * button; ui/kinds/georef-card, B-201), the cards Rum, Installationernas nät, Punktmoln mot modellen and Namnregler (ui/kinds/rooms-card, network-card,
 * cloud-card, shown with a point cloud in the workspace, and naming-card), and the card Foto i modellen (a photo of the building placed in the model as a
 * BCF topic with the model drawn from the photo's camera; ui/kinds/photo-place), and the card Pröva mot detaljplanen (the building against a
 * detailed plan of the workspace: placement, height and building area; ui/kinds/plan-check-card) and Redo för bygglov (the IDS for
 * building permits, the schema, the georeference and the place in one report; ui/kinds/permit-card, PLAN 25 step 9 L1), and the card Regler med paragraf (the measurable rules of the building
 * regulations with their sections; ui/kinds/rules-card, PLAN 28 step 7 P5) and Byggt enligt lovet (the as-built model against the
 * granted one; ui/kinds/as-built-card, PLAN 28.8 L5); a model received as an application's package first has Granska lovmodellen
 * (ui/kinds/permit-review-card, L4). While web-ifc and IFClite are both in the app the card Jämför motorerna makes the geometry with
 * each and shows where they differ (ui/kinds/engine-compare-card, F561 a). Other kinds have no checks yet. The inspector shows the chosen finding.
 * A table of findings from Kontrollera med AI also gets, from the tier BIM och GIS, the card Rapport och underhållsplan, whose
 * buttons open the document generator with the table and the template for findings (docgen/findings), and Jämför med en annan inspektion
 * (ui/kinds/inspection-compare).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/kontrollera', ['ui/base', 'data/kinds', 'ui/kinds/insight-cards', 'ui/bearbeta/model-compare', 'ui/kinds/federated-card', 'ui/kinds/health-card', 'ui/kinds/design-card', 'ui/kinds/furniture-card', 'ui/kinds/import-card', 'ui/kinds/rooms-card', 'ui/kinds/network-card', 'ui/kinds/void-provision-card', 'ui/kinds/cloud-card', 'ui/kinds/drawing-diff-card', 'ui/kinds/naming-card', 'ui/kinds/quality-cards', 'ui/kinds/handover-cards', 'ui/kinds/defects-card', 'ui/settings/tier', 'ui/kinds/photo-place', 'ui/kinds/plan-check-card', 'ui/kinds/site-trial-card', 'ui/kinds/control-plan', 'ui/kinds/permit-card', 'ui/kinds/rules-card', 'ui/kinds/as-built-card', 'ui/kinds/permit-review-card', 'ui/kinds/designations-card', 'ui/kinds/georef-card', 'data/country', 'ui/settings/country', 'ui/kinds/norway-check-card', 'ui/kinds/engine-compare-card', 'ui/pane-sections', 'ui/bearbeta/ids-lint-view', 'ui/tree', 'ui/kinds/ventilation-card', 'ui/modes/model-checks', 'ui/kinds/check-memory', 'ui/consent-way'], (base, kinds, cards, compareModule, federatedModule, healthCard, designCard, furnitureCard, importCard, roomsCard, networkCard, voidCard, cloudCard, drawingCard, namingCard, qualityCards, handoverCards, defectsCard, tierUi, photoModule, planCheckCard, siteTrialCard, controlPlan, permitCard, rulesCard, asBuiltCard, permitReviewCard, designationsCard, georefCard, country, countryUi, norwayCard, engineCompare, paneSections, idsLintView, tree, ventilationCard, modelChecks, memory, consentWay) => {
    const { h, t, i18n, replace } = base;
    /**
     * The cards of a model that belong to a national package (data/country SCOPES; B-131, F590 a), with the text keys of their names.
     * Kontrollera shows those the package in effect shows; where another package than the default is chosen, one notice names the
     * default package's cards it hides and says where the package is chosen (ui/settings/country).
     */
    const NATIONAL = { 'card:basics': 'kontrollera.basics', 'card:permit-review': 'permitreview.title',
      'card:plan-check': 'plancheck.title', 'card:site-trial': 'sitetrial.title', 'card:permit': 'permit.title', 'card:norway-check': 'norway.title', 'card:germany-check': 'germany.name', 'card:floor-area-dk': 'floorarea.title.dk', 'card:floor-area-fi': 'floorarea.title.fi', 'card:floor-area-ax': 'floorarea.title.ax', 'card:floor-area-fo': 'floorarea.title.fo', 'card:floor-area-gl': 'floorarea.title.gl', 'card:as-built': 'asbuilt.title', 'card:ventilation': 'ovk.title', 'card:bridge-list': 'bridgelist.title' };
    /** A national card when the package in effect shows it. @param {string} entry @param {() => HTMLElement} make */
    const national = (entry, make) => (country.shows(entry) ? make() : null);
    /** The check of a base map before a detailed plan (P-1052), which shows itself for a dataset with geometry. */
    const baseMapOf = (ctx, ds) => national('card:base-map', () => D.require('ui/kinds/base-map-card').create(ctx, ds).el);
    /** The notice of the default package's cards that the package in effect hides, or null. */
    function nationalNotice(/** @type {any} */ ctx) {
      const hidden = country.hiddenBy(Object.keys(NATIONAL)).find((g) => g.scope === country.DEFAULT);
      return hidden ? countryUi.notice(hidden.entries.map((e) => NATIONAL[e]), hidden.scope, ctx) : null;
    }
    /** A table with fewer rows than this is checked as soon as it is chosen; a larger one waits for the button. */
    const AUTO_ROWS = 10000;
    const ICON = 'list-checks';
    /** The compass sectors the topology names, in the order of kontrollera.topology.facings. */
    const FACINGS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    /** The checks of the class report (python/dataspatium.py `_ifc_class_report`), in the card's order. */
    const CLASS_CHECKS = ['proxies', 'userdefined', 'untyped', 'type_conflicts', 'outside'];
    const NATIVE_CHECKS = ['status', 'classification', 'material', 'land', 'georef', 'own_sets', 'groups', 'styles', 'templates', 'leftovers', 'structure', 'hand', 'people', 'names'];
    /** The checks of the basic requirements (python/dataspatium.py `_ifc_basics`), in the card's order, and the badge per status. */
    const BASICS_CHECKS = ['header', 'crs', 'names', 'rooms', 'psets', 'units'];
    const BASICS_BADGE = { ok: 'ok', warn: 'warn', fail: 'error' };
    /** The tools that try a model against requirements (ui/analysis/model-panel CHECK_TOOLS), opened here in place of the cards. */
    const CHECK_TOOLS = ['validate', 'ids', 'clash'];

    /**
     * The rules a table is tried against, counted in its SQL engine: the empty values of every column (null, or text that
     * is blank), the texts written in more than one way (they differ only in capitals or spaces) and the rows that are copies of
     * another row (every column equal).
     * @param {any} datasets the datasets service
     * @param {string} id the dataset
     * @returns {Promise<{rows: number, duplicates: number, columns: Array<{name: string, label: string, type: string, empty: number, variants: Array<{values: string[], most: string, rows: number}>}>}>}
     */
    async function checkTable(datasets, id) {
      const cols = await datasets.columns(id);
      const engine = (await datasets.ensureOpen(id)).engine;
      const empty = (c) => `sum(case when ${emptyWhere(c.name)} then 1 else 0 end)`;
      const res = await engine.exec(`select count(*)${cols.map((c) => ', ' + empty(c)).join('')} from data`);
      const row = (res[0] && res[0].values[0]) || [];
      const rows = Number(row[0]) || 0;
      let distinct = rows;
      if (cols.length) {
        const d = await engine.exec(`select count(*) from (select distinct ${cols.map((c) => q(c.name)).join(', ')} from data)`);
        distinct = Number(d[0] && d[0].values[0] && d[0].values[0][0]) || 0;
      }
      // A delivery that is not ticked off lacks nothing (data/delivery-marks).
      const marks = D.require('data/delivery-marks'); const unsaid = marks.isPlan(cols.map((c) => c.name)) ? marks.MARKS : [];
      const columns = [];
      for (const [i, c] of cols.entries()) { const variants = c.type === 'text' ? await variantsOf(engine, c.name) : []; columns.push({ name: c.name, label: c.label || c.name, type: c.type, empty: unsaid.includes(c.name) ? 0 : Number(row[i + 1]) || 0, variants: variants || [], ...(variants ? {} : { untold: true }) }); }
      return { rows, duplicates: rows - distinct, columns };
    }
    /** A column name in SQL. @param {string} name */
    const q = (name) => '"' + String(name).replace(/"/g, '""') + '"';
    /** The condition of a value that is missing or blank. @param {string} name */
    const emptyWhere = (name) => D.require('data/rules').missing(name);
    /** A column with more different texts than this is not a column of names that are repeated. */
    const MOST_TEXTS = 5000;
    /**
     * The texts of a column that are the same apart from capitals and spaces: every group's rarer spellings, the commonest and how many
     * rows have a rarer one; null when the column has too many texts to be looked through.
     * @param {any} engine @param {string} name @returns {Promise<Array<{values: string[], most: string, rows: number}>|null>}
     */
    async function variantsOf(engine, name) {
      const res = await engine.exec(`select ${q(name)}, count(*) from data where not (${emptyWhere(name)}) and length(${q(name)}) <= 200 group by ${q(name)} limit ${MOST_TEXTS + 1}`);
      const values = (res[0] && res[0].values) || [];
      if (values.length > MOST_TEXTS) return null;
      const groups = new Map();
      for (const [value, n] of values) {
        const key = String(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase('sv');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push([String(value), Number(n)]);
      }
      return [...groups.values()].filter((g) => g.length > 1).map((g) => {
        // Of two as common the one without spaces at its ends is taken as the right one.
        const [most, ...rest] = g.sort((a, b) => b[1] - a[1] || a[0].length - b[0].length);
        return { most: most[0], values: rest.map((r) => r[0]), rows: rest.reduce((s, r) => s + r[1], 0) };
      });
    }
    /** The condition of a row that is a copy of an earlier one. @param {any[]} columns */
    const copiesWhere = (columns) => `rowid not in (select min(rowid) from data group by ${columns.map((c) => q(c.name)).join(', ')})`;
    const variantRows = (c) => c.variants.reduce((s, v) => s + v.rows, 0);

    function createMode(ctx) {
      const { ui, services, store, shell } = ctx;
      let slots = null; let unsubscribe = null; let currentId = null; let lastUpdated = null;
      /**
       * The inspector (B-154, F589): the finding chosen as one part alone without a heading, or one short line whose tip says
       * more (B-151).
       */
      const lone = (id, content) => paneSections.render(slots.right, 'pane.right.kontrollera', [{ id, content }]);
      const hintRight = (text, tip) => lone('hint', paneSections.hint(text, tip));
      /** The result of the table check for the current dataset while it is unchanged, and the error of the last run. */
      let result = null; let error = '';
      /** The datasets whose check is running now. */
      const running = new Set();
      /** The chosen finding: a column name, or null for the whole table. */
      let chosen = null;
      /** The `updatedAt` of a rule this view itself has written. */ let ownWrites = '';
      /** The panel Jämför versioner, reused from Bearbeta's model view. */
      let compare = null;
      /** The card Dubbletter mellan modeller, while a model is shown. */
      let federated = null;
      /** The placement of a photo in the model (Foto i modellen), while it is open. */
      let photo = null;
      let trial = /** @type {any} */ (null);
      /** The model's checks as tools (validation, IDS, Krockar; ui/analysis/model-panel), while they are open. */
      let checks = null;
      /** The model's checks as a list (ui/modes/model-checks), and the person's place in it: the check shown, those chosen to run and how far the page was scrolled. */
      let list = /** @type {any} */ (null);
      let kept = /** @type {any} */ (null);

      function activate(s) {
        slots = s;
        unsubscribe = store.subscribe((state, changed) => { if (changed.includes('datasets') || changed.includes('selectedId')) render(); if (changed.includes('openCheck')) showAsked(); });
        render();
      }
      /** A check asked for that has nothing to try in this model: said, as the list opens without it. @param {string} id */
      function notHere(id) { const e = entriesOf(current()).find((x) => x.id === id); if (e) ui.toast.show(t('kontrollera.palette.none', { check: t(e.title) }), { kind: 'info' }); }
      /** The check another part of the app asks for (the process guide's step), once its model is shown. */
      function showAsked() {
        const asked = store.get().openCheck;
        if (!asked || !list || asked.datasetId !== currentId) return;
        store.set({ openCheck: null }); if (list.open(asked.check, true)) list.reveal(asked.check); else notHere(asked.check);
      }
      function deactivate() { if (list && kept && slots) { kept.top = slots.center.scrollTop; kept.side = slots.right.scrollTop; } slots = null; currentId = null; result = null; error = ''; chosen = null; if (unsubscribe) { unsubscribe(); unsubscribe = null; } dropCompare(); }
      function dropCompare() { if (list) { list.destroy(); list = null; } if (trial) { trial.destroy(); trial = null; } if (compare) { compare.destroy(); compare = null; } federated = null; if (photo) { photo.destroy(); photo = null; } if (checks) { checks.destroy(); checks = null; } }
      function current() { const state = store.get(); return state.datasets.find((d) => d.id === state.selectedId) || null; }
      const typeLabel = (type) => (i18n.has('type.' + type) ? t('type.' + type) : String(type || ''));

      function render() {
        if (!slots) return;
        const state = store.get();
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }) });
        // The issue a placed photo was just saved as is chosen by the app as every new dataset is; the placement stays open instead.
        if (photo && currentId && state.selectedId !== currentId && photo.holds(state.selectedId)) { store.set({ selectedId: currentId }); return; }
        const ds = current();
        if (!ds) {
          currentId = null; result = null; error = ''; chosen = null; dropCompare();
          replace(slots.center, h('dm-empty-state', { icon: ICON, heading: t('kontrollera.empty'), text: state.datasets.length ? t('shell.select.dataset') : t('shell.no.datasets.hint') },
            state.datasets.length ? null : ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => shell.activate('inhamta') })));
          hintRight(t('shell.select.dataset'), t('kontrollera.empty.hint'));
          return;
        }
        // The work area is drawn anew for another dataset, or when the dataset's content has changed; otherwise it stays, and the
        // card Dubbletter mellan modeller follows the models in the workspace.
        // The checks follow the dataset as Analysera's tools do, and stay open.
        if (checks && currentId === ds.id) { lastUpdated = ds.updatedAt; checks.datasetChanged(); return; }
        // A card that keeps something in the dataset is up to date itself.
        const wrote = currentId === ds.id ? slots.right.querySelector('[data-card-writes]') || slots.center.querySelector('[data-card-writes]') : null;
        if (wrote && ['now', String(ds.updatedAt)].includes(String(wrote.getAttribute('data-card-writes')))) lastUpdated = ds.updatedAt;
        if (currentId === ds.id && ds.updatedAt === lastUpdated) { if (federated) federated.refresh(); if (list) list.refresh(); return; }
        currentId = ds.id; lastUpdated = ds.updatedAt; result = null; error = ''; chosen = null; kindResult = null; kindChosen = null; dropCompare();
        renderMain(ds);
      }

      /** What is checked is the model's file: the steps in Rita that are not approved are not in the answers (P-3182). @param {any} ds */
      const unapproved = (ds) => D.require('ui/share/unapproved-note').create(ctx, ds, undefined, { answer: true });
      const head = (ds, ...actions) => h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon(ICON, 20), ds.name), h('div', { class: 'dm-toolbar' }, ...actions));

      /**
       * The checks of the dataset's kind: rules for a table and for a kind that is checked as its table (a raster's table of
       * files), the model's cards for an IFC model, an IDS file's model check, and the kind's own checks for the rest (data/kinds'
       * `checks: 'kind'` with its `checker`, data/kind-checks: a plan, map layers, a graph, documents, pictures).
       */
      function renderMain(ds) {
        const profile = kinds.of(ds);
        if (profile === kinds.PROFILES.table || profile.checks === 'table') { renderTable(ds); return; }
        // The model's cards belong to the tier BIM och GIS (platform/tier); below it the page says so and how to raise the tier.
        if (profile === kinds.PROFILES.model && !kinds.isDxf(ds) && !kinds.shown(ds)) { replace(slots.center, head(ds), tierUi.notice(ctx, 'kind:model', { empty: true })); hintRight(t('kontrollera.tier.right'), t('tier.hint')); return; }
        if (profile === kinds.PROFILES.model && isCloud(ds)) { renderCloud(ds); return; }
        if (profile === kinds.PROFILES.model && !kinds.isDxf(ds)) { renderModel(ds); return; }
        if (kinds.isDxf(ds)) { replace(slots.center, head(ds), h('div', { class: 'dm-stack', 'data-kontrollera-drawing': '' }, drawingCard.create(ctx, ds).el, baseMapOf(ctx, ds))); hintRight(t('drawdiff.inspector')); return; }
        if (profile.checks === 'ids') { renderIds(ds); return; }
        if (profile.checks === 'kind') { renderKind(ds, profile); return; }
        replace(slots.center, head(ds), h('dm-empty-state', { icon: ICON, heading: t('kontrollera.none'), text: t('kontrollera.none.hint'), 'data-kontrollera-none': '' }));
        hintRight(t('kontrollera.none.hint'));
      }

      // ---- point clouds ---------------------------------------------------------------------------------------
      /** Points alone: the checks of a building have nothing to try in them. @param {any} ds */
      const isCloud = (ds) => !!(ds.model && ds.model.geometry === 'mesh' && !ds.model.splats && !(Number(ds.model.triangles) > 0) && (ds.model.points || ds.model.format === 'las' || ds.model.format === 'laz'));
      /** A point cloud is tried against a model: the way to that check, where the model is chosen (G803). */
      function renderCloud(ds) {
        const models = store.get().datasets.filter((/** @type {any} */ d) => d.kind === 'model' && !d.trashed && d.model && d.model.geometry !== 'mesh' && !kinds.isDxf(d));
        const parts = [h('h3', { text: t('cloudcheck.title') }), h('p', { class: 'dm-help dm-small', text: t('cloudcheck.from', { name: ds.name }) })];
        if (!models.length) parts.push(h('p', { class: 'dm-warn dm-small', 'data-cloud-from-none': '', text: t('cloudcheck.from.none') }));
        else {
          const sel = /** @type {any} */ (h('dm-select', { label: t('cloudcheck.from.model'), 'data-cloud-from-model': '' }));
          sel.options = models.map((/** @type {any} */ m) => ({ value: m.id, label: m.name })); sel.value = models[0].id;
          const go = () => { const id = sel.value || models[0].id; store.set({ openCheck: { datasetId: id, check: 'cloud', cloudId: ds.id } }); store.set({ selectedId: id }); };
          parts.push(h('div', { class: 'dm-row-wrap' }, sel, ui.button({ label: t('cloudcheck.from.open'), icon: 'scan-line', variant: 'primary', title: t('cloudcheck.from.open.tip'), 'data-cloud-from-open': '', onClick: go })));
        }
        replace(slots.center, head(ds), h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'cloud-from' }, ...parts)); hintRight(t('cloudcheck.help'));
      }

      // ---- tables ---------------------------------------------------------------------------------------------
      function renderTable(ds) {
        if (!slots) return;
        const large = (ds.rowCount || 0) >= AUTO_ROWS;
        const busy = running.has(ds.id);
        const runBtn = ui.button({ label: t('kontrollera.run'), icon: 'play', variant: 'primary', title: t('kontrollera.run.hint'), loading: busy, 'data-kontrollera-run': '', onClick: () => runCheck(ds) });
        // A table that lists requirements becomes an IDS (P-1110): by its card where the columns look it, else by the button in the head.
        const toIds = ui.button({ label: t('reqsheet.open'), icon: 'list-checks', variant: 'ghost', title: t('reqsheet.open.tip'), 'data-reqsheet-head': '', onClick: () => D.require('ui/kinds/requirement-sheet-card').dialog(ctx, ds) }); toIds.hidden = true;
        const parts = [kinds.shown('model') ? head(ds, toIds, runBtn) : head(ds, runBtn)];
        if (result && kinds.shown('model')) parts.push(D.require('ui/kinds/requirement-sheet-card').card(ctx, ds, (yes) => { toIds.hidden = yes; }));
        // A control plan received as kontrollplan.json: the building committee's checklist first (KPL-12).
        if (ds.source && ds.source.format === 'kontrollplan') parts.push(controlPlan.committeeCard(ctx, ds));
        // A table that is a matrix of the information need (P-434): what its rows lack.
        if (result && D.require('data/loin-matrix').isMatrix(result.columns.map((c) => c.name))) parts.push(D.require('ui/kinds/loin-card').create(ctx, ds).el, qualityCards.matrixCard(ds));
        // A delivery plan is ticked off as the deliveries come (P-3336).
        if (kinds.shown('model') && result && D.require('data/delivery-plan').isPlan(result.columns.map((c) => c.name))) parts.push(D.require('ui/kinds/delivery-card').create(ctx, ds).el);
        // A delivery plan or such a matrix as a document for a procurement (P-1095).
        if (kinds.shown('model') && result && [D.require('data/loin-matrix').isMatrix, D.require('data/delivery-plan').isPlan].some((is) => is(result.columns.map((c) => c.name)))) parts.push(handoverCards.requirementsCard(ctx, ds).el);
        const findings = D.require('docgen/findings');
        // The reports of findings belong to BIM och GIS (DS-55), as their templates do in the document generator (docgen/documents).
        if (kinds.shown('model') && (findings.isFindings(ds) || (result && findings.hasFindingColumns(result.columns.map((c) => c.name))))) parts.push(reportCard(ds));
        if (busy) parts.push(h('dm-progress', { indeterminate: true, label: t('kontrollera.running') }));
        else if (error) parts.push(h('p', { class: 'dm-error dm-small', text: error }));
        else if (!result) parts.push(h('p', { class: 'dm-help', 'data-kontrollera-waiting': '', text: large ? t('kontrollera.large', { n: i18n.formatNumber(ds.rowCount || 0) }) : t('kontrollera.running') }));
        else parts.push(askCard(ds), ownRulesCard(ds), rulesTable(ds));
        parts.splice(1, 0, baseMapOf(ctx, ds));
        replace(slots.center, ...parts.filter(Boolean));
        renderInspector(ds);
        // A small table is checked at once; a large one only on the button, and none again after an error.
        if (!result && !busy && !error && !large) runCheck(ds);
      }

      async function runCheck(ds) {
        if (running.has(ds.id)) return;
        running.add(ds.id);
        const stamp = ds.updatedAt;
        result = null; error = ''; chosen = null;
        renderTable(ds);
        let r = null; let failed = '';
        try {
          r = await checkTable(services.datasets, ds.id);
          r.own = (await D.require('data/rules').run(ds.id, undefined, { quiet: true })).results;
        } catch (err) { failed = String((err && err.message) || err); } finally { running.delete(ds.id); }
        if (!slots || currentId !== ds.id) return;
        const now = current() || ds;
        // The content changed while the check ran: the result is stale, and a small table is checked again.
        if (lastUpdated !== stamp) { renderTable(now); return; }
        if (failed) {
          // The dataset can be removed while the check runs; only other errors are shown, and only while it is still chosen.
          if (!(await services.datasets.get(ds.id).catch(() => null)) || !slots || currentId !== ds.id) return;
          error = failed;
        } else {
          result = r;
          shell.log(t('kontrollera.done', { name: ds.name, empty: i18n.formatNumber(r.columns.reduce((s, c) => s + c.empty, 0)), duplicates: i18n.formatNumber(r.duplicates) }), 'ok');
        }
        renderTable(now);
      }

      /** Rapport och underhållsplan: a table of findings in the document generator, with the template for findings. */
      function reportCard(ds) {
        const findings = D.require('docgen/findings');
        const comparison = findings.isComparison(ds);
        const open = (templateId) => D.ensure(['documents'], () => D.require('ui/docs/document-panel').open(ctx, ds.id, templateId));
        // The model the findings are about, when it is here: the conditions go to its change set.
        const from = findings.isInspection(ds) || comparison ? store.get().datasets.find((d) => d.id === ds.source.from && d.kind === 'model') : null;
        async function conditions() {
          const { steps, missing } = await findings.conditionSteps(ds.id, from.id);
          if (missing) shell.log(t('kontrollera.condition.missing', { n: missing }), 'warn');
          if (!steps.length) { ui.toast.show(t('kontrollera.condition.none'), { kind: 'warn' }); return; }
          D.require('data/open-in').open({ store, shell }, from.id, { openModelAi: { datasetId: from.id, mode: 'change', steps } });
        }
        return h('div', { class: 'dm-card dm-stack-sm', 'data-kontrollera-report': '' },
          h('h3', { text: t('kontrollera.report') }),
          h('p', { class: 'dm-help', text: t(comparison ? 'kontrollera.report.compared' : 'kontrollera.report.help') }),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t(comparison ? 'inspcompare.report' : 'ai.check.report'), icon: 'file-text', size: 'sm', title: t(comparison ? 'inspcompare.report.tip' : 'kontrollera.report.hint'), 'data-kontrollera-report-open': 'report', onClick: () => open(comparison ? findings.COMPARISON : findings.REPORT) }),
            ui.button({ label: t('ai.check.plan'), icon: 'list-ordered', size: 'sm', title: t('kontrollera.plan.hint'), 'data-kontrollera-report-open': 'plan', onClick: () => open(findings.PLAN) }),
            from ? ui.button({ label: t('kontrollera.condition'), icon: 'list-checks', size: 'sm', title: t('kontrollera.condition.tip', { name: from.name }), 'data-kontrollera-condition': '', onClick: () => { conditions().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })); } }) : null,
            findings.isInspection(ds) ? ui.button({ label: t('inspcompare.open'), icon: 'images', size: 'sm', title: t('inspcompare.open.tip'), 'data-kontrollera-compare': '', onClick: () => D.require('ui/kinds/inspection-compare').open(ctx, ds) }) : null));
      }

      const findingsBadge = (n) => h('dm-badge', { text: n ? t('kontrollera.findings', { n: i18n.formatNumber(n) }) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' });

      /** What a table is asked (K6), as a model is (ui/modes/model-checks): each question with its answer, and a press on one that found something shows its rows. */
      function askCard(ds) {
        const r = result; const sum = (/** @type {(c: any) => number} */ of) => r.columns.reduce((/** @type {number} */ s, /** @type {any} */ c) => s + of(c), 0); const some = (/** @type {(c: any) => number} */ of) => r.columns.filter(of);
        const empty = sum((c) => c.empty); const spelled = sum(variantRows); const untold = sum((c) => (c.untold ? 1 : 0)); const nr = i18n.formatNumber;
        const asks = [
          { id: 'empty', n: empty, icon: 'square-dashed', label: t('kontrollera.rule.empty'), said: t('kontrollera.ask.cells', { n: nr(empty) }), where: async () => ({ sql: some((c) => c.empty).map((c) => `(${emptyWhere(c.name)})`).join(' or '), params: [] }) },
          { id: 'variants', n: spelled, icon: 'text-search', label: t('kontrollera.col.variants'), said: nr(spelled), more: untold ? t('kontrollera.ask.untold', { n: untold }) : '',
            where: async () => { const found = some(variantRows); return { sql: found.map((c) => `${q(c.name)} in (select value from json_each(?))`).join(' or '), params: found.map((c) => JSON.stringify(c.variants.flatMap((/** @type {any} */ v) => v.values))) }; } },
          { id: 'duplicates', n: r.duplicates, icon: 'copy', label: t('kontrollera.duplicates'), said: nr(r.duplicates), where: async () => ({ sql: copiesWhere(r.columns), params: [] }) },
        ];
        return h('div', { class: 'dm-card dm-stack-sm dm-asks', role: 'group', 'aria-label': t('checks.ask'), 'data-kontrollera-summary': '', 'data-kontrollera-rows': String(r.rows), 'data-kontrollera-empty': String(empty), 'data-kontrollera-variants': String(spelled), 'data-kontrollera-duplicates': String(r.duplicates) },
          h('h2', { class: 'dm-who-title', text: t('checks.ask') }),
          h('div', { class: 'dm-draw-start-ways' }, asks.map((x) => h('div', { class: 'dm-stack-xs', 'data-kontrollera-asked': x.id },
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: `${t('kontrollera.ask.' + x.id)} ${x.n ? x.said : x.more ? '–' : t('kontrollera.ask.no')}`, icon: x.icon, disabled: !x.n, title: x.n ? t('kontrollera.rows.show.tip', { what: x.label }) : '', 'data-kontrollera-ask': x.id, onClick: () => showRows(ds, x.label, x.where) })),
            x.more ? h('p', { class: 'dm-help dm-small', text: x.more }) : null))));
      }

      /**
       * The person's own rules for the table (Regler in Bearbeta) and what they found, with the dialog where they are written: a rule
       * is a requirement, so it is tried here with the rest.
       */
      function ownRulesCard(ds) {
        const rules = D.require('data/rules');
        const own = result.own || []; const read = D.require('data/column-names').readerOf(result.columns, ds); const words = (/** @type {any} */ rule) => rules.describe(rule, read);
        const broken = own.filter((x) => !x.ok); const unread = broken.filter((x) => x.error).length; const failed = broken.length - unread;
        const where = async (rule) => { const handle = await services.datasets.ensureOpen(ds.id); return rules.violation(rule, handle.columns, await rules.prepare(rule, handle)); };
        const open = async () => {
          const before = JSON.stringify(await rules.list(ds.id));
          await D.require('ui/dialogs').rulesDialog({ datasetId: ds.id, kind: ds.kind, columns: await services.datasets.columns(ds.id), onDerived: (meta) => store.set({ selectedId: meta.id }) });
          const now = current();
          if (slots && now && now.id === ds.id && JSON.stringify(await rules.list(ds.id)) !== before) runCheck(now);
        };
        // The rows that break a rule, as a table of their own to look at; the table checked stays chosen until the person opens it.
        const failing = async (rule) => {
          try {
            const meta = await rules.failingRows(ds.id, rule);
            ui.toast.show(t('rules.failing.created', { name: meta.name }), { kind: 'ok', timeout: 8000, action: { label: t('recipe.replay.open'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
          } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        };
        return h('div', { class: 'dm-card dm-stack-sm', 'data-kontrollera-own': '', 'data-kontrollera-own-rules': String(own.length), 'data-kontrollera-own-broken': String(broken.length) },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.own') }), own.length ? h('dm-badge', { text: broken.length ? [failed ? t('kontrollera.own.broken', { n: failed, total: own.length }) : '', unread ? t('kontrollera.own.unread', { n: unread }) : ''].filter(Boolean).join(', ') : t('kontrollera.own.ok', { n: own.length }), kind: broken.length ? 'warn' : 'ok' }) : null,
            ui.button({ label: t('bearbeta.rules'), icon: 'circle-alert', size: 'sm', title: t('bearbeta.rules.hint'), 'data-kontrollera-own-open': '', onClick: open })),
          own.length ? null : h('p', { class: 'dm-help dm-small', text: t('kontrollera.own.none') }),
          broken.length ? h('ul', { class: 'dm-stack-sm' }, broken.map((x) => h('li', { class: 'dm-small dm-row-wrap' },
            h('span', { class: 'dm-grow', title: rules.codeNames(x.rule, read), text: x.error ? `${words(x.rule)}: ${x.error}` : t('kontrollera.own.line', { rule: words(x.rule), n: i18n.formatNumber(x.failures) }) }),
            x.error ? null : showButton(ds, 'rule', x.failures, words(x.rule), () => where(x.rule)),
            x.error ? null : ui.button({ label: t('rules.failing.rows'), icon: 'plus', size: 'sm', title: t('kontrollera.own.rows.tip'), 'data-kontrollera-own-rows': '', onClick: () => failing(x.rule) })))) : null);
      }

      /** One row per column: its type and its empty values; a chosen row shows the finding in the inspector. */
      function rulesTable(ds) {
        const r = result;
        const table = /** @type {any} */ (h('dm-table', { 'data-kontrollera-rules': '', 'aria-label': t('kontrollera.rules') }));
        table.setData({
          columns: [
            { key: 'column', label: t('kontrollera.col.column'), type: 'text' },
            { key: 'type', label: t('kontrollera.col.type'), type: 'text' },
            { key: 'empty', label: t('kontrollera.col.empty'), type: 'integer' },
            { key: 'variants', label: t('kontrollera.col.variants'), type: 'integer' },
          ],
          rowCount: r.columns.length,
          rowProvider: async (start, count) => r.columns.slice(start, start + count).map((c) => [c.label, typeLabel(c.type), c.empty, c.untold ? '–' : variantRows(c)]),
        });
        table.addEventListener('dm-row', (e) => { const c = r.columns[/** @type {any} */ (e).detail.index]; chosen = c ? c.name : null; renderInspector(ds); });
        return h('div', { class: 'dm-table-wrap dm-center-fill' }, table);
      }

      /** A finding made a rule of (K2): the column must be filled in. The rule is tried at once and stands under Dina regler, and the finding stays chosen. @param {any} ds @param {any} col */
      function requireButton(ds, col) {
        const rules = D.require('data/rules'); const held = (/** @type {any[]} */ own) => own.some((x) => x.rule.type === 'notnull' && x.rule.column === col.name);
        if (!col.empty || held(result.own || [])) return null;
        /** Changes the rules and draws only what shows them. @param {(own: any[]) => Promise<any[]>} work */
        const change = async (work) => {
          const asked = slots && currentId === ds.id ? result : null; const at = () => asked && slots && currentId === ds.id && result === asked;
          // The dataset is written by this view itself: the check is not made again for it (data-card-writes).
          const box = asked && slots.right.querySelector('[data-kontrollera-finding]'); if (box) box.setAttribute('data-card-writes', 'now');
          try { const own = await work((asked && asked.own) || []); if (asked) asked.own = own; ownWrites = String((await services.datasets.get(ds.id)).updatedAt); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          if (!at()) return;
          const card = slots.center.querySelector('[data-kontrollera-own]'); if (card) card.replaceWith(ownRulesCard(ds)); renderInspector(ds);
        };
        return ui.button({ label: t('kontrollera.require'), icon: 'circle-alert', size: 'sm', title: t('kontrollera.require.tip'), 'data-kontrollera-require': '', onClick: async () => {
          let rule = /** @type {any} */ (null);
          await change(async (own) => { rule = await rules.add(ds.id, { type: 'notnull', column: col.name }); return own.concat((await rules.run(ds.id, [rule], { quiet: true })).results); });
          if (rule) ui.toast.show(t('kontrollera.require.done', { column: col.label }), { kind: 'ok', timeout: 8000, action: { label: t('common.undo'), onClick: () => change(async (own) => { await rules.remove(ds.id, rule.id); return own.filter((x) => x.rule.id !== rule.id); }) } });
        } });
      }

      /** A button to the rows of a finding, in Bearbeta's table narrowed to them. @param {() => Promise<{sql: string, params: any[]}>} where */
      const showButton = (ds, attr, n, label, where) => (n ? ui.button({ label: t('kontrollera.rows.show', { n: i18n.formatNumber(n) }), icon: 'table', size: 'sm', title: t('kontrollera.rows.show.tip', { what: label }), 'data-kontrollera-show': attr,
        onClick: () => showRows(ds, label, where) }) : null);
      /** Opens Bearbeta's table narrowed to the rows of a condition. @param {any} ds @param {string} label @param {() => Promise<{sql: string, params: any[]}>} where */
      async function showRows(ds, label, where) {
        try {
          const w = await where();
          await D.require('data/selection').setFromWhere(ds.id, w.sql, w.params, label);
          store.set({ selectedId: ds.id, openRows: ds.id }); shell.activate('bearbeta');
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      /** The chosen finding: a column's empty values, or the table's duplicates when no row is chosen. */
      function renderInspector(ds) {
        if (!slots) return;
        if (!result) { hintRight(t('kontrollera.inspector.hint')); return; }
        const r = result;
        const col = chosen ? r.columns.find((c) => c.name === chosen) : null;
        const share = (n) => (r.rows ? i18n.formatNumber((100 * n) / r.rows, { maximumFractionDigits: 1 }) + ' %' : '–');
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = col ? [
          { label: t('kontrollera.rule'), value: t('kontrollera.rule.empty') },
          { label: t('kontrollera.col.column'), value: D.require('data/column-names').readerOf(r.columns, ds)(col.name) },
          { label: t('kontrollera.col.type'), value: typeLabel(col.type) },
          { label: t('kontrollera.col.empty'), value: i18n.formatNumber(col.empty) },
          { label: t('kontrollera.share'), value: share(col.empty) },
          ...(col.variants.length ? [{ label: t('kontrollera.col.variants'), value: i18n.formatNumber(variantRows(col)) }] : []),
        ] : [
          { label: t('kontrollera.rule'), value: t('kontrollera.rule.duplicates') },
          { label: t('kontrollera.rows'), value: i18n.formatNumber(r.rows) },
          { label: t('kontrollera.duplicates'), value: i18n.formatNumber(r.duplicates) },
          { label: t('kontrollera.share'), value: share(r.duplicates) },
        ];
        // What the rule means, and how another column's finding is chosen, is the tip of the facts (B-151).
        kv.setAttribute('title', [col && col.label !== col.name ? t('colname.code', { name: col.name }) + '.' : '', t(col ? 'kontrollera.rule.empty.help' : 'kontrollera.rule.duplicates.help'), col && col.variants.length ? t('kontrollera.rule.variants.help') : '', col ? '' : t('kontrollera.select')].filter(Boolean).join(' '));
        const show = (attr, n, label, where, params = []) => showButton(ds, attr, n, label, async () => ({ sql: where, params }));
        const spelled = col ? col.variants.flatMap((v) => v.values) : [];
        lone('finding', h('div', { class: 'dm-stack-sm', 'data-kontrollera-finding': col ? col.name : '', 'data-item': `${currentId}|${col ? col.name : ''}`, ...(ownWrites ? { 'data-card-writes': ownWrites } : {}) },
          h('div', null, findingsBadge(col ? col.empty + variantRows(col) : r.duplicates)),
          kv,
          col ? h('div', { class: 'dm-row-wrap' }, show('empty', col.empty, t('kontrollera.rule.empty'), emptyWhere(col.name)), requireButton(ds, col))
            : show('duplicates', r.duplicates, t('kontrollera.duplicates'), copiesWhere(r.columns)),
          col && col.untold ? h('p', { class: 'dm-help dm-small', 'data-kontrollera-untold': '', text: t('kontrollera.variants.untold', { n: i18n.formatNumber(MOST_TEXTS) }) }) : null,
          // What is written in more than one way: each rarer spelling and the commonest, with the spaces seen.
          spelled.length ? h('div', { class: 'dm-stack-xs', 'data-kontrollera-spelled': '' }, h('strong', { class: 'dm-small', text: t('kontrollera.col.variants') }),
            h('ul', { class: 'dm-stack-xs' }, col.variants.slice(0, 20).map((v) => h('li', { class: 'dm-small', text: t('kontrollera.variants.line', { values: v.values.map((x) => `”${x}”`).join(', '), most: `”${v.most}”`, n: v.rows }) }))),
            col.variants.length > 20 ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.variants.more', { n: col.variants.length - 20 }) }) : null,
            show('variants', variantRows(col), t('kontrollera.col.variants'), `${q(col.name)} in (${spelled.map(() => '?').join(', ')})`, spelled)) : null,
          h('div', null, ui.button({ label: t('import.open.bearbeta'), icon: 'wand-sparkles', size: 'sm', title: t('kontrollera.open.bearbeta.hint'), onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id); } }))));
      }

      // ---- the other kinds (F169 b) ------------------------------------------------------------------------------
      /** The checks of a kind run for the dataset now shown, and the finding chosen in it. */
      let kindResult = null; let kindChosen = null;
      const STATUS = { fail: 'error', warn: 'warn', info: 'accent', ok: 'ok' };
      const STATUS_ICONS = { fail: 'circle-alert', warn: 'triangle-alert', info: 'info', ok: 'circle-check' };
      /** The sections folded, kept while the mode lives. */
      const folded = new Set();
      const kindFolds = { isOpen: (id) => !folded.has(id), setOpen: (id, on) => { if (on) folded.delete(id); else folded.add(id); } };
      /**
       * A kind's checks (data/kind-checks) as a tree: a folder per section with its findings, each chosen to show it in the inspector with
       * its objects, which open in the kind's own view (its `hit`). Run at once, as the table's check of a small table is.
       */
      function renderKind(ds, profile) {
        if (!slots) return;
        const busy = running.has(ds.id);
        const runBtn = ui.button({ label: t('kontrollera.run'), icon: 'play', variant: 'primary', title: t('kontrollera.run.kind.hint'), loading: busy, 'data-kontrollera-run': '', onClick: () => runKind(ds, profile) });
        const parts = [head(ds, runBtn), h('p', { class: 'dm-help', text: t('kindcheck.help.' + (ds.kind === 'plan' && ds.plan && ds.plan.land && ds.plan.land !== 'SE' ? (D.require('data/kind-checks').inXplan(ds) ? 'plan.xplan' : 'plan.abroad') : ds.plan && ds.plan.slag === 'oversiktsplan' ? 'oversiktsplan' : profile.checker)) })];
        // The file's own checks and the schema files belong to Germany: a German plan elsewhere says where they are, as it does in Bearbeta.
        const country = D.require('data/country'); if (ds.kind === 'plan' && ds.plan && ds.plan.land === 'DE' && !country.is('DE')) parts.push(h('div', { class: 'dm-row-wrap', role: 'status', 'data-kontrollera-country': 'DE' }, h('span', { class: 'dm-small', text: t('kindcheck.help.plan.country', { owner: t('country.DE') }) }), ui.button({ label: t('country.notice.button'), icon: 'globe', size: 'sm', title: t('country.notice.button.tip'), 'data-country-change': '', onClick: () => ctx.shell.openSetting('country') })));
        if (busy) parts.push(h('dm-progress', { indeterminate: true, label: t('kontrollera.running') }));
        else if (error) parts.push(h('p', { class: 'dm-error dm-small', text: error }));
        else if (kindResult) parts.push(h('div', { class: 'dm-stack', 'data-kontrollera-kind': profile.checker }, kindTree(ds)));
        if (profile.checker === 'layers') parts.push(baseMapOf(ctx, ds)); if (ds.kind === 'plan' && D.require('data/kind-checks').inXplan(ds)) parts.push(schemaCard(ds));
        replace(slots.center, ...parts.filter(Boolean));
        renderKindInspector(ds, profile);
        if (!kindResult && !busy && !error) runKind(ds, profile);
      }
      /** A German plan against the person's own schema files; the card stays while the plan does. @type {{id: string, at: any, el: HTMLElement}|null} */ let schemaFor = null;
      function schemaCard(ds) {
        if (schemaFor && schemaFor.id === ds.id && schemaFor.at === ds.updatedAt) return schemaFor.el;
        const el = h('div'); schemaFor = { id: ds.id, at: ds.updatedAt, el }; const mine = schemaFor;
        D.ensure(['xplan'], () => D.require('ui/kinds/xplan-schema-card')).then(async (/** @type {any} */ card) => {
          const handle = await services.datasets.ensureOpen(ds.id); const got = await handle.engine.exec('select distinct objektid from data'); const ids = new Set((got[0] ? got[0].values : []).map((/** @type {any[]} */ r) => String(r[0]))); if (schemaFor !== mine) return;
          el.replaceWith(mine.el = card.create(ds, (/** @type {string} */ id) => D.require('data/open-in').open(ctx, ds.id, { openPlanObject: { datasetId: ds.id, objektid: id } }), (/** @type {string} */ id) => ids.has(id)).el);
        }).catch((/** @type {any} */ err) => D.log('kontrollera', err));
        return el;
      }
      async function runKind(ds, profile) {
        if (running.has(ds.id)) return;
        running.add(ds.id); error = ''; kindResult = null; kindChosen = null; const stamp = ds.updatedAt;
        if (currentId === ds.id) renderKind(ds, profile);
        let got = null; let fault = '';
        try { got = await D.require('data/kind-checks').run(ds, profile.checker); } catch (err) { fault = String((err && err.message) || err); D.log('kontrollera', err); }
        running.delete(ds.id);
        // Another dataset was chosen meanwhile: the findings are not its own (P-2239).
        if (!slots || currentId !== ds.id) return;
        // The content changed while the check ran: it is checked again, as a table is.
        const now = current() || ds; if (lastUpdated === stamp) { kindResult = got; error = fault; } renderKind(now, kinds.of(now));
      }
      /** The numbers of a finding as the language writes them; `n` stays a number, as the plural form is chosen by it. */
      const findingText = (f) => t(f.key, Object.fromEntries(Object.entries(f.params || {}).map(([k, v]) => [k, typeof v === 'number' && k !== 'n' ? i18n.formatNumber(v) : v])));
      /** The sections as folders, with how many findings need a look, and the findings to choose in them. */
      function kindTree(ds) {
        const nodes = kindResult.map((sec) => {
          const open = sec.findings.filter((f) => f.status === 'fail' || f.status === 'warn').length;
          // Nothing to mend is still not nothing found: what is missing or only said has its number, and never the green word.
          const notes = sec.findings.filter((f) => f.status === 'info').length;
          const said = open ? { kind: 'warn', text: t('kindcheck.open', { n: open }) } : !notes ? { kind: 'ok', text: t('kindcheck.none') }
            : { kind: 'accent', text: sec.id === 'themes' ? t('kindcheck.missing', { n: notes, all: sec.findings.length }) : t('kindcheck.infos', { n: notes }) };
          return {
            id: 's:' + sec.id, label: t(sec.title), rowAttrs: { 'data-card': 'kind-' + sec.id }, badges: [said],
            children: sec.findings.map((f, i) => ({
              id: sec.id + ':' + i, icon: STATUS_ICONS[f.status] || 'info', label: findingText(f) + ((f.requirements || []).length ? ` (${f.requirements.join(', ')})` : ''),
              badges: [{ kind: STATUS[f.status] || null, text: t('kindcheck.status.' + f.status) }], mainAttrs: { 'data-kindcheck-finding': f.key, 'data-kindcheck-status': f.status }, data: f,
            })),
          };
        });
        const view = tree.create({ label: t('mode.kontrollera'), nodes, simple: true, guides: true, wrap: true, activeId: kindChosen, expansion: kindFolds,
          onActivate: (node) => { if (!node.data) return false; kindChosen = node.id; view.update({ activeId: node.id }); renderKindInspector(ds, kinds.of(ds)); return true; } });
        return view.el;
      }
      /** The way on from a finding about the whole, with no object to open: a Swedish plan opens to be edited, another dataset as it is. */
      function toDataset(ds, f) {
        const plan = ds.kind === 'plan' && (!(ds.plan || {}).land || ds.plan.land === 'SE');
        // A fact the plan lacks is filled in where its facts are, not in the drawing.
        if (plan && /^kindcheck\.plan\.(time|facts)\./.test(f.key)) {
          return h('div', null, ui.button({ label: t('plan.facts.edit'), icon: 'pencil', size: 'sm', title: t('plan.facts.edit.hint'), 'data-kindcheck-mend': 'facts',
            onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openPlanFacts: { datasetId: ds.id } }); } }));
        }
        return h('div', null, ui.button({ label: t(plan ? 'plan.edit.start' : 'import.open.bearbeta'), icon: plan ? 'pencil' : 'wand-sparkles', size: 'sm', title: t(plan ? 'plan.edit.start.hint' : 'mode.bearbeta.desc'), 'data-kindcheck-mend': '',
          onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, plan ? { openDrawing: { datasetId: ds.id } } : {}); } }));
      }
      /** The finding chosen: its words and its objects, each opening in the kind's own view (data/kinds' `hit`). */
      function renderKindInspector(ds, profile) {
        if (!slots) return;
        const [secId, idx] = String(kindChosen || '').split(':');
        const sec = kindResult ? kindResult.find((s) => s.id === secId) : null;
        const f = sec ? sec.findings[Number(idx)] : null;
        if (!f) { hintRight(t('kindcheck.inspector.hint')); return; }
        const open = (o) => {
          const hit = profile.hit ? profile.hit((col) => o[col], ds.id) : null;
          if (!hit) return;
          D.require('data/open-in').open({ store, shell }, ds.id, hit.store);
        };
        // One part alone (F589): the card the finding is from is the tip of its badge rather than a heading.
        lone('finding', h('div', { class: 'dm-stack-sm', 'data-kindcheck-chosen': f.key, 'data-item': `${ds.id}|${kindChosen}|${f.key}` },
          h('div', null, h('dm-badge', { kind: STATUS[f.status] || null, text: t('kindcheck.status.' + f.status), title: t(sec.title) })),
          h('p', { class: 'dm-small', text: findingText(f) }),
          // The requirement of the national specification the finding answers to, as Dataregium's check names it (data/natspec-dp; a comprehensive plan's: data/natspec-op).
          (f.requirements || []).map((id) => { const r = D.require('data/natspec-dp').requirement(id); const op = r ? null : D.require('data/op-check').requirement(id); return op ? { id: op.id, words: t('kindcheck.op.requirement', { id: op.id, text: op.text }) } : r && { id: r.id, words: t('kindcheck.requirement.' + r.level, { id: r.id, text: r.text }) }; }).filter(Boolean).map((r) => h('p', { class: 'dm-help dm-small', 'data-kindcheck-requirement': r.id, text: r.words })),
          f.objects.length ? h('ul', { class: 'dm-stack-xs' }, f.objects.map((o) => h('li', null, profile.hit
            ? h('button', { type: 'button', class: 'dm-plan-provision', title: t('kindcheck.open.hint'), 'data-kindcheck-object': o.label, onclick: () => open(o) }, h('span', { class: 'dm-plan-provision-text', text: o.label }))
            : h('span', { class: 'dm-small', text: o.label })))) : null,
          (f.objects.length && !/^kindcheck\.plan\.gaps/.test(f.key)) || f.status === 'ok' ? null : toDataset(ds, f), // a gap has its places, and is mended by drawing
          f.count > f.objects.length ? h('p', { class: 'dm-help dm-small', text: t('plan.select.more', { n: f.count - f.objects.length }) }) : null));
      }

      // ---- IDS files -------------------------------------------------------------------------------------------
      /**
       * The card Informationsbehov (LOIN, ISO 7817-1; PLAN 28 step 4, phase 5 of modelling): the IDS file's need per specification in
       * the standard's three parts, against what a model of the workspace has achieved in its latest IDS check against this file
       * (data/loin). The alphanumeric part is counted from the check; the geometry and the documentation are a person's to judge.
       * Saving makes a dataset of it. The model is the page's one choice: `choose` shows another, `save` stands under Fler alternativ.
       */
      function loinCard(ds, models, first) {
        const loin = D.require('data/loin');
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'loin' });
        const state = { model: first, needs: /** @type {any} */ (null), got: /** @type {any} */ (null), error: '' };
        const STATE_KIND = { met: 'ok', unmet: 'warn', none: '', unchecked: '' };
        async function load() {
          // Another model chosen while the first one's result is read: the older writes nothing, and is not saved under the new name (P-2239).
          const id = state.model; state.got = null;
          try {
            const needs = await loin.needsOf(ds.id); const got = loin.achieved(needs, await loin.idsResultOf(id));
            if (state.model !== id) return;
            Object.assign(state, { needs, got, error: '' });
          } catch (err) { if (state.model !== id) return; state.error = String((err && err.message) || err); }
          draw();
        }
        async function save() {
          if (!state.got) return;
          const model = models.find((m) => m.id === state.model) || models[0];
          const table = loin.tableOf(state.needs, state.got, model.name);
          const meta = await D.require('data/datasets').create({
            name: t('loin.table.name', { ids: ds.name, model: model.name }),
            description: t('loin.table.description', { ids: ds.name, model: model.name }),
            columns: table.columns.map((c) => Object.assign({ label: t('loin.col.' + c.name) }, c)), rows: table.rows,
            source: { kind: 'derived', from: [ds.id, model.id] },
          });
          const done = t('loin.table.saved', { name: meta.name });
          shell.log(done, 'ok');
          ui.toast.show(done, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        }
        function spec(s, g) {
          const counted = g.state === 'unchecked' ? '' : ' · ' + t('loin.counted', { pass: i18n.formatNumber(g.pass), fail: i18n.formatNumber(g.fail) });
          return h('li', { class: 'dm-stack-xs', 'data-loin-spec': String(s.nr), 'data-loin-state': g.state },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: [s.nr, s.name || t('ids.spec.unnamed')].join('. ') }), h('dm-badge', { text: t('loin.state.' + g.state), kind: STATE_KIND[g.state] || null })),
            h('span', { class: 'dm-help dm-xs', text: t('loin.alphanumeric', { n: i18n.formatNumber(s.requirements) }) + counted }),
            h('span', { class: 'dm-help dm-xs', 'data-loin-geometry': '', text: t('loin.geometri') + ': ' + (s.geometry || t('loin.unset')) }),
            h('span', { class: 'dm-help dm-xs', 'data-loin-documentation': '', text: t('loin.dokumentation') + ': ' + (s.documentation || t('loin.unset')) }));
        }
        function draw() {
          const n = state.needs; const g = state.got;
          const facts = n ? [n.purpose ? t('loin.purpose', { v: n.purpose }) : '', n.milestone ? t('loin.milestone', { v: n.milestone }) : '', n.actor ? t('loin.actor', { v: n.actor }) : ''].filter(Boolean).join(' · ') : '';
          replace(el,
            h('h3', { text: t('loin.title') }),
            h('p', { class: 'dm-help dm-small', text: t('loin.help') }),
            facts ? h('p', { class: 'dm-small', 'data-loin-facts': '', text: facts }) : null,
            state.error ? h('p', { class: 'dm-error dm-small', text: state.error }) : null,
            g ? h('p', { class: 'dm-help dm-small', 'data-loin-checked': g.checked ? '1' : '0', text: g.checked ? t('loin.checked', { date: i18n.formatDateTime(g.at) }) : t('loin.unchecked') }) : null,
            n && g ? h('ul', { class: 'dm-stack-sm' }, n.specs.map((s, i) => spec(s, g.specs[i]))) : null);
        }
        draw();
        load();
        return { el, save, choose: (/** @type {string} */ id) => { state.model = id; load(); } };
      }

      /**
       * An IDS file (kind ids): a model of the workspace, chosen once and the one shown last from the start, and Kontrollera; then the
       * file's lint and its information need. What is saved or made of it stands under Fler alternativ, its facts in the inspector (K4). The check
       * is IDS-kontroll in Analysera (ifctester in Python), opened on the chosen model with this file as a picked one, so that its
       * result shows there and on the card Validera modellen as every IDS check does. The model tools belong to BIM och GIS.
       */
      function renderIds(ds) {
        const models = store.get().datasets.filter((d) => kinds.of(d) === kinds.PROFILES.model && !kinds.isDxf(d));
        const info = ds.ids || {};
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = kinds.idsFacts(info);
        /** The need as a matrix of its own (data/loin-matrix), a table to complete, check and send as CSV. */
        async function saveMatrix() {
          const table = await D.require('data/loin-matrix').ofIds(ds.id);
          const meta = await D.require('data/datasets').create({ name: t('loin.matrix.name', { ids: ds.name }), description: t('loin.matrix.description', { ids: ds.name }), columns: table.columns, rows: table.rows, source: { kind: 'derived', from: [ds.id] } });
          shell.log(t('loin.table.saved', { name: meta.name }), 'ok');
          ui.toast.show(t('loin.table.saved', { name: meta.name }), { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        }
        /** The chosen model's file with only the properties the IDS file names (P-435), to the person's own computer. */
        async function saveNeeded(modelId) {
          const model = models.find((m) => m.id === modelId) || models[0];
          const got = await D.require('data/ifc-needed').forIds(model.id, ds.id);
          const name = services.files.safeName(t('needed.file', { model: model.name }), 'ifc');
          services.files.download(await D.require('platform/turns').blob(got.bytes, 'application/x-step'), name);
          const done = t('needed.done', { name, kept: i18n.formatNumber(got.count.properties - got.count.propertiesGone), n: i18n.formatNumber(got.count.properties) });
          shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
        }
        const told = (/** @type {Promise<void>} */ work) => { work.catch((err) => { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }); };
        const more = [ui.button({ label: t('loin.matrix.save'), icon: 'table', title: t('loin.matrix.save.tip'), 'data-loin-matrix-save': '', onClick: () => told(saveMatrix()) }),
          ui.button({ label: t('import.open.bearbeta'), icon: 'list-checks', title: t('kontrollera.ids.open.hint'), onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id); } })];
        const parts = [head(ds), h('p', { class: 'dm-help', text: t('kontrollera.ids.help') })];
        const lint = idsLintView.mount(() => idsLintView.originalOf(ds.id));
        if (!kinds.shown('model')) parts.push(tierUi.notice(ctx, 'kind:model'), lint);
        else if (!models.length) parts.push(h('p', { class: 'dm-help', 'data-kontrollera-ids-none': '', text: t('kontrollera.ids.nomodel') }), lint);
        else {
          const sel = /** @type {any} */ (h('dm-select', { label: t('kontrollera.ids.model'), 'data-kontrollera-ids-model': '' }));
          sel.options = models.map((m) => ({ value: m.id, label: m.name }));
          sel.value = (models.find((m) => m.id === shell.shownModelId) || models[0]).id;
          const need = loinCard(ds, models, sel.value);
          sel.addEventListener('change', () => { shell.shownModelId = sel.value; need.choose(sel.value); });
          const run = () => { const id = sel.value || models[0].id; store.set({ selectedId: id, openModelTool: { datasetId: id, tool: 'ids', ids: ds.id } }); shell.activate('kontrollera'); };
          parts.push(h('div', { class: 'dm-row-wrap', 'data-card': 'ids' }, sel, ui.button({ label: t('kontrollera.ids.run'), icon: 'play', variant: 'primary', title: t('kontrollera.ids.run.hint'), 'data-kontrollera-ids-run': '', onClick: run })), lint, need.el);
          more.unshift(ui.button({ label: t('needed.save'), icon: 'download', title: t('needed.save.tip'), 'data-kontrollera-needed': '', onClick: () => told(saveNeeded(sel.value)) }),
            ui.button({ label: t('loin.save'), icon: 'table', title: t('loin.save.hint'), 'data-loin-save': '', onClick: () => told(need.save()) }));
        }
        parts.push(h('details', { class: 'dm-more', 'data-kontrollera-ids-more': '' }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-row-wrap' }, more), kinds.shown('model') ? handoverCards.requirementsCard(ctx, ds).el : null));
        replace(slots.center, ...parts);
        lone('ids-info', [kv, paneSections.hint(t('kontrollera.ids.inspector'))]);
      }

      // ---- IFC models ------------------------------------------------------------------------------------------
      /** Jämför versioner goes on in Bearbeta, where the model is drawn (G532). @param {any} ds @param {any} start */
      const showCompared = (ds, start) => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelCompare: { datasetId: ds.id, start } }, 'look'); };
      /**
       * The checks of a model, for the list and for the command palette; `make` and `run` are for the model given.
       * @param {any} ds @param {() => void} [hint] puts the inspector's own words back @returns {any[]}
       */
      function entriesOf(ds, hint = () => {}) {
        const message = (err) => String((err && err.message) || err); const told = (err) => { shell.log(message(err), 'error'); ui.toast.show(message(err), { kind: 'error' }); };
        const lazy = (name, make = (m) => m.card(ctx, ds)) => () => make(D.require(name));
        /** The model's checks in the list's order; a national one only where the package in effect shows it. @type {any[]} */
        const entries = [
          { id: 'defects', group: 'overview', title: 'defects.title', run: true, make: () => defectsCard.create(ctx, ds) },
          { id: 'model-quality', group: 'overview', title: 'modelquality.title', make: () => qualityCards.reportCard(ctx, ds) },
          { id: 'validation', group: 'file', title: 'validation.title', make: () => cards.validationCard(ctx, ds), run: () => D.require('data/version-checks').one('schema', ds.id) },
          { id: 'health', group: 'file', title: 'modelhealth.title', run: true, make: () => healthCard.create(ctx, ds) },
          { id: 'loin-need', group: 'file', title: 'loin.title', make: lazy('ui/kinds/loin-card', (m) => m.create(ctx, ds)) },
          { id: 'import', group: 'file', title: 'importcheck.title', run: true, make: () => importCard.create(ctx, ds) },
          { id: 'native', group: 'file', title: 'kontrollera.native', run: true, make: () => nativeCard(ds) },
          { id: 'basics', group: 'file', title: 'kontrollera.basics', run: true, make: () => basicsCard(ds) },
          { id: 'georef', group: 'file', title: 'georef.title', run: true, make: () => georefCard.card(ctx, ds), maybe: true },
          { id: 'design', group: 'model', title: 'designcheck.title', run: true, make: () => designCard.create(ctx, ds) },
          { id: 'rooms', group: 'model', title: 'roomcheck.title', run: true, make: () => roomsCard.create(ctx, ds) },
          { id: 'furniture', group: 'model', title: 'furniture.title', run: true, make: () => furnitureCard.create(ctx, ds) },
          { id: 'topology', group: 'model', title: 'kontrollera.topology', run: true, make: () => topologyCard(ds) },
          { id: 'network', group: 'model', title: 'netcheck.title', run: true, make: () => networkCard.create(ctx, ds) },
          { id: 'buried', group: 'model', title: 'buried.title', run: true, make: lazy('ui/kinds/buried-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'clash', group: 'model', title: 'model.tool.clash', untried: true, make: () => clashCard(ds) },
          { id: 'sheet-clashes', group: 'model', title: 'sheetclash.title', run: true, make: lazy('ui/kinds/sheet-clash-card', (m) => m.create(ctx, ds)) },
          { id: 'void-provisions', group: 'model', title: 'voidprov.title', run: true, make: () => voidCard.create(ctx, ds) },
          { id: 'fire-penetrations', group: 'model', title: 'firepen.title', run: true, make: lazy('ui/kinds/fire-penetration-card', (m) => m.create(ctx, ds)) },
          { id: 'cloud', group: 'model', title: 'cloudcheck.title', run: true, make: () => cloudCard.create(ctx, ds), maybe: true },
          { id: 'terrain', group: 'model', title: 'tincheck.title', run: true, make: lazy('ui/kinds/terrain-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'logcheck', group: 'model', title: 'logcheck.title', run: true, make: lazy('ui/kinds/logbook-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'ventilation', group: 'model', title: 'ovk.title', make: () => ventilationCard.card(ctx, ds) },
          { id: 'road-delivery', group: 'road', title: 'road.delivery.title', run: true, make: lazy('ui/kinds/road-delivery-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'line-report', group: 'road', title: 'road.report.title', run: true, make: lazy('ui/kinds/line-report-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'clearance', group: 'road', title: 'clearance.title', run: true, make: lazy('ui/kinds/clearance-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'road-parts', group: 'road', title: 'road.parts.title', run: true, make: lazy('ui/kinds/road-parts-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'line-check', group: 'road', title: 'road.line.title', run: true, make: lazy('ui/kinds/line-check-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'sight', group: 'road', title: 'sight.title', run: true, make: lazy('ui/kinds/sight-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'linedev', group: 'road', title: 'linedev.title', run: true, make: lazy('ui/kinds/line-deviation-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'cant', group: 'road', title: 'rail.cant.title', run: true, make: lazy('ui/kinds/cant-card', (m) => m.create(ctx, ds)), maybe: true },
          { id: 'classes', group: 'names', title: 'kontrollera.classes', run: true, make: () => classCard(ds) },
          { id: 'suspects', group: 'names', title: 'suspects.title', run: true, make: lazy('ui/kinds/suspects-card', (m) => m.create(ctx, ds)) },
          { id: 'naming', group: 'names', title: 'naming.title', run: true, make: () => namingCard.create(ctx, ds) },
          { id: 'designations', group: 'names', title: 'designations.title', run: true, make: () => designationsCard.card(ctx, ds) },
          { id: 'bsdd', group: 'names', title: 'bsddcheck.title', make: lazy('ui/kinds/bsdd-card') },
          { id: 'class-edition', group: 'names', title: 'classedition.title', make: lazy('ui/kinds/class-edition-card') },
          { id: 'permit-review', group: 'law', title: 'permitreview.title', make: () => permitReviewCard.card(ctx, ds), maybe: true },
          { id: 'plan-check', group: 'law', title: 'plancheck.title', run: true, make: () => planCheckCard.card(ctx, ds) },
          { id: 'site-trial', group: 'law', title: 'sitetrial.title', wide: true, help: 'sitetrial.help', make: () => { trial = siteTrialCard.create(ctx, ds); return trial; } },
          { id: 'rules', group: 'law', title: 'rulelib.title', run: true, make: () => rulesCard.card(ctx, ds) },
          { id: 'permit', group: 'law', title: 'permit.title', run: true, make: () => permitCard.card(ctx, ds) },
          { id: 'control-plan', group: 'law', title: 'controlplan.title', wide: true, help: 'controlplan.help', make: () => controlPlan.card(ctx, ds) },
          { id: 'as-built', group: 'law', title: 'asbuilt.title', run: true, make: () => asBuiltCard.card(ctx, ds) },
          { id: 'norway-check', group: 'law', title: 'norway.title', run: true, make: () => norwayCard.card(ctx, ds) },
          { id: 'germany-check', group: 'law', title: 'germany.name', run: true, make: lazy('ui/kinds/germany-check-card', (m) => m.card(ctx, ds)) },
          ...['dk', 'fi', 'ax', 'fo', 'gl'].map((c) => ({ id: 'floor-area-' + c, group: 'law', title: 'floorarea.title.' + c, make: lazy('ui/kinds/floor-area-card', (m) => m.card(ctx, ds, c.toUpperCase())) })),
          { id: 'bridge-list', group: 'law', title: 'bridgelist.title', wide: true, help: 'bridgelist.help', make: lazy('ui/kinds/bridge-list-card', (m) => m.create(ctx, ds)) },
          { id: 'compare', group: 'versions', title: 'compare.title', wide: true, help: 'compare.button.hint', make: () => { compare = compareModule.create(ctx, ds, { open: (start) => showCompared(ds, start) }); return compare; } },
          { id: 'drawing', group: 'versions', title: 'drawcheck.title', run: true, make: lazy('ui/kinds/drawing-check-card', (m) => m.create(ctx, ds)) },
          { id: 'version-checks', group: 'versions', title: 'versioncheck.title', make: lazy('ui/kinds/version-checks-card') },
          { id: 'federated', group: 'versions', title: 'kontrollera.federated', wide: true, help: 'kontrollera.federated.help', run: true, make: () => { federated = federatedModule.create(ctx, ds, { inspect: (x) => { if (slots) { if (x) lone('finding', x); else hint(); } } }); return federated; } },
          { id: 'engine-compare', group: 'versions', title: 'enginecompare.title', run: true, make: () => engineCompare.card(ctx, ds) },
          { id: 'model-description', group: 'site', title: 'modeldesc.card', make: () => handoverCards.descriptionCard(ctx, ds) },
          { id: 'site-checklist', group: 'site', title: 'sitecheck.title', make: lazy('ui/kinds/site-checklist', (m) => m.create(ctx, ds)) },
          { id: 'plan-remarks', group: 'site', title: 'remark.title', make: lazy('ui/kinds/remark-card', (m) => m.create(ctx, ds)) },
          { id: 'photo', group: 'site', title: 'photo.title', make: () => photoModule.card(ctx, () => openPhoto(ds), () => { photoModule.sendToPhone(ctx, ds).catch(told); }, () => { D.require('ui/kinds/inspection-photos').open(ctx, ds).catch(told); }) },
        ].filter((e) => !NATIONAL['card:' + e.id] || country.shows('card:' + e.id));
        return entries;
      }
      /**
       * The model's checks as a list in groups (ui/modes/model-checks, P-1231): the check chosen shows its card in the inspector, a wide one
       * in the work area, and what the cards found last is kept with them (ui/kinds/check-memory, P-1255).
       */
      function renderModel(ds) {
        dropCompare();
        const asked = store.get().openModelTool;
        if (asked && asked.datasetId === ds.id && CHECK_TOOLS.includes(asked.tool)) {
          // Should the tools' part not load, the wish is dropped and the cards come back with the error in the log.
          openChecks(ds).catch((err) => { D.require('ui/overlays').failed(shell, err); store.set({ openModelTool: null }); if (slots && currentId === ds.id) renderModel(current() || ds); });
          return;
        }
        /** A check that has the work area to itself is named and told of in the inspector (J140); else the way to choose one. */
        let about = /** @type {any} */ (null);
        const hint = () => { if (about) lone('about', [h('h3', { text: about.title }), h('p', { class: 'dm-help', 'data-check-about': about.id, text: about.help })]); else hintRight(t('kontrollera.model.right'), t('kontrollera.model.inspector')); };
        const openBtn = ui.button({ label: t('import.open.bearbeta'), icon: 'box', title: t('kontrollera.model.open.hint'), onClick: () => { if (compare && compare.state.result && compare.el.isConnected) showCompared(ds, compare.handOver('here')); else D.require('data/open-in').open({ store, shell }, ds.id); } });
        // The model's issues (BCF) are reviewed in Bearbeta's view, beside the model; from here one press opens them (B-143).
        const issuesBtn = D.require('platform/tier').shows('cde.bcf', { server: ds.source && ds.source.cde ? ds.source.cde.connectorId : '' })
          ? ui.button({ label: t('issues.title'), icon: 'message-square', title: t('kontrollera.model.issues.hint'), 'data-kontrollera-issues': '', onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id, { openModelIssues: { datasetId: ds.id } }); } }) : null;
        const entries = entriesOf(ds, hint).map((e) => {
          const made = e.maybe ? e.make() : null; // these three say themselves whether the model has them
          return e.maybe && !made ? null : Object.assign({}, e, { title: t(e.title) }, e.maybe ? { make: () => made } : {});
        }).filter(Boolean);
        if (!kept || kept.id !== ds.id) kept = { id: ds.id, open: 'defects', checked: new Set(), top: 0, side: 0 };
        const here = kept;
        list = modelChecks.create(ctx, ds, { entries, head: head(ds, issuesBtn, openBtn), notice: nationalNotice(ctx), keep: here,
          right: (parts, key) => { if (!slots) return; const wide = parts || !key ? null : entries.find((e) => e.id === key && e.help); about = wide ? { id: wide.id, title: wide.title, help: t(wide.help) } : null; if (parts) paneSections.render(slots.right, 'pane.right.kontrollera', [{ id: 'check', content: parts }], `${ds.id}|${key}`); else hint(); } });
        const page = list.el;
        const wanted = store.get().openCheck; const say = store.get().openModelDefects;
        const first = wanted && wanted.datasetId === ds.id ? wanted.check : say && say.datasetId === ds.id ? 'defects' : '';
        if (first) store.set({ openCheck: null });
        if (!list.open(first || here.open || 'defects', !!first)) { list.open('defects'); if (first) notHere(first); }
        // The card is made while the one before it still stands: what that one was doing or has said goes on in the new (ui/kinds/control-plan).
        replace(slots.center, page[0], unapproved(ds), ...page.slice(1));
        for (const [slot, at] of /** @type {Array<[HTMLElement, number]>} */ ([[slots.center, here.top], [slots.right, here.side]])) if (at && !first) slot.scrollTop = at;
        if (first && here.open === first) list.reveal(first);
        // A photo placed on the phone that has just arrived (ui/field/receive), or one whose camera Modell ur foton solved, opens placed.
        const pending = store.get().photoPending;
        if (pending && pending.modelId === ds.id) {
          store.set({ photoPending: null });
          const view = openPhoto(ds);
          if (view) (pending.solved ? view.openSolved(pending.solved) : view.openPlaced(pending)).catch((err) => { D.require('ui/overlays').failed(shell, err); });
        }
      }

      /**
       * The model's checks as tools (B-143): validation against the schema, IDS-kontroll and Krockar take the work area and the
       * inspector, as in Analysera, until the person goes back to the cards. The tools' part (the group analysera) loads on first use.
       */
      async function openChecks(ds) {
        shell.closeSheets();
        replace(slots.center, head(ds), h('dm-progress', { indeterminate: true, label: t('kontrollera.checks.loading'), 'data-model-checks-loading': '' }));
        const mod = await D.ensure(['analysera'], () => D.require('ui/analysis/model-panel'));
        if (!slots || currentId !== ds.id || checks) return;
        const inspect = () => { if (slots && checks) paneSections.render(slots.right, 'pane.right.kontrollera.checks', checks.inspector()); };
        checks = mod.create(ctx, { tools: mod.CHECK_TOOLS, rerenderRight: inspect, back: () => { if (checks) { checks.destroy(); checks = null; } if (slots && currentId === ds.id) renderModel(current() || ds); } });
        const view = checks.center();
        replace(slots.center, view.head, unapproved(ds), h('div', { class: 'dm-stack', 'data-model-checks': '' }, ...view.body));
        inspect();
      }

      /** Foto i modellen: the placement takes the work area and the inspector until the person goes back to the checks. */
      function openPhoto(ds) {
        if (!slots) return;
        dropCompare(); shell.closeSheets(); // the button lies in the inspector, which on a narrow window covers the work area
        photo = photoModule.create(ctx, ds, { onClose: () => { if (slots && currentId === ds.id) renderModel(current() || ds); }, inspect: (x) => { if (slots) lone('photo', x); } });
        replace(slots.center, photo.el);
        return photo;
      }

      /**
       * The button of a card whose check is read in Python, and what is said when it could not be: the same in the four cards below. What
       * they show is one state each, which ui/kinds/check-memory keeps over a card made anew while the model is read.
       * @param {any} state @param {string} id @param {string} icon @param {string} label @param {string} title
       */
      const runButton = (state, id, icon, label, title) => ui.button({ label, icon, size: 'sm', loading: state.busy, title, [`data-${id}-run`]: '', onClick: state.run });
      const runError = (/** @type {any} */ state, /** @type {string} */ id) => (state.error ? [h('p', { class: 'dm-error dm-small', [`data-${id}-error`]: '', text: state.error }), consentWay.button(state.denied, state.run)] : null);

      /**
       * The card Topologi (decision F46 a): per storey with walls the rooms they enclose, closed or open, the open wall ends and the
       * external walls per compass direction, read by the wheel (data/ifc-ops.topologyOf). The button is the person's action, so
       * it may start Python, as the preview of Ändra med AI does.
       */
      function topologyCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'topology' });
        const names = t('kontrollera.topology.facings').split(',');
        const num = (v) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: 2 });
        function storey(s) {
          const counts = new Map();
          for (const w of s.external || []) counts.set(w.facing, (counts.get(w.facing) || 0) + 1);
          const ends = s.dangles || [];
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('kontrollera.topology.walls'), value: num(s.walls) + (s.unread ? ' ' + t('kontrollera.topology.unread', { n: num(s.unread) }) : '') },
            { label: t('kontrollera.topology.rooms'), value: num((s.rooms || []).length) },
            { label: t('kontrollera.topology.dangles'), value: [num(ends.length)].concat(ends.slice(0, 5).map((p) => `(${num(p[0])}; ${num(p[1])})`)).join(' ') + (ends.length > 5 ? ' …' : '') },
            { label: t('kontrollera.topology.external'), value: FACINGS.filter((f) => counts.has(f)).map((f) => `${names[FACINGS.indexOf(f)] || f} ${num(counts.get(f))}`).join(' · ') || '–' },
          ];
          return h('div', { class: 'dm-stack-xs', 'data-topology-storey': String(s.storey || ''), 'data-topology-closed': String(!!s.closed), 'data-topology-rooms': String((s.rooms || []).length), 'data-topology-dangles': String(ends.length) },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: String(s.storey || '') }), h('dm-badge', { text: t(s.closed ? 'kontrollera.topology.closed' : 'kontrollera.topology.open'), kind: s.closed ? 'ok' : 'warn' })),
            kv);
        }
        function draw(state) {
          const shown = (state.value || []).filter((s) => s && (s.walls || s.unread));
          replace(el,
            h('h3', { text: t('kontrollera.topology') }),
            h('p', { class: 'dm-help', text: t('kontrollera.topology.help') }),
            h('div', { class: 'dm-row-wrap' }, runButton(state, 'topology', 'scan-line', t('kontrollera.topology.run'), t('kontrollera.topology.run.hint'))),
            runError(state, 'topology'),
            state.value && !shown.length ? h('p', { class: 'dm-help dm-small', 'data-topology-none': '', text: t('kontrollera.topology.none') }) : null,
            shown.map(storey),
            shown.length ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.topology.north.' + (['map', 'true_north'].includes(shown[0].north) ? shown[0].north : 'model')) }) : null);
        }
        memory.reading(el, ds, 'topology', { read: () => D.require('data/ifc-ops').topologyOf(ds.id), draw, found: (r) => memory.counted(r.filter((x) => x && (x.walls || x.unread) && !x.closed).length, { tried: r.filter((x) => x && x.walls).length, left: r.reduce((n, x) => n + (Number((x || {}).unread) || 0), 0) }) });
        return el;
      }

      /** The card Krockar (G497): what the clash check said last, or that it has not been run, and the way to the tool. */
      function clashCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'clash' });
        const last = h('p', { class: 'dm-small', 'data-clash-last': '' });
        el.append(h('h3', { text: t('model.tool.clash') }), h('p', { class: 'dm-help', text: t('clash.card.help') }), last,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('clash.card.open'), icon: 'scan-line', size: 'sm', title: t('validation.local.clash.run.hint'), 'data-clash-open': '',
            onClick: () => { store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); shell.activate('kontrollera'); } })));
        D.require('data/ifc-validation').results(ds.id).then((all) => {
          const r = all.clash;
          last.textContent = r ? t('validation.local.clash.result' + (r.server ? '.server' : ''), { n: i18n.formatNumber(r.count || 0), mode: t('clash.mode.' + (r.mode || 'intersection')), date: i18n.formatDateTime(r.at) }) + (r.missing ? ' · ' + t('clash.missing', { n: i18n.formatNumber(r.missing) }) : '') + (r.parted ? ' · ' + t('clash.parted', { n: i18n.formatNumber(r.parted) }) : '') : t('modelquality.state.none');
          last.setAttribute('data-clash-last', r ? String(r.count || 0) : 'none');
        }).catch((err) => { D.log('validation', err); });
        return el;
      }

      /**
       * The card IFC-klasser (decision B-57.2): the model against the right IFC class, read by the wheel (data/ifc-ops.classReportOf)
       * on the button, which may start Python as the topology's does. Each check is counted with its rule and first examples.
       */
      function classCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'classes' });
        const SHOWN = 5;
        /** One example as a line: id, class, name and what the check found. */
        function line(x) {
          const found = x.type ? `${x.predefined_type} / ${x.type.ifc_class} ${x.type.predefined_type}` : (x.type_classes || []).length ? '→ ' + x.type_classes.join(', ') : x.object_type || '';
          return ['#' + x.id, x.ifc_class, x.name || '', found].filter(Boolean).join(' · ');
        }
        function check(key, report) {
          const c = report[key] || { count: 0, examples: [] };
          const n = Number(c.count) || 0;
          const byClass = c.by_class ? Object.entries(c.by_class).map(([k, v]) => `${k} ${i18n.formatNumber(v)}`).join(' · ') : '';
          return h('div', { class: 'dm-stack-xs', 'data-classes-check': key, 'data-classes-count': String(n) },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.classes.' + key) }), h('dm-badge', report.elements === 0 && !n ? { text: t('modelquality.state.empty') } : { text: n ? i18n.formatNumber(n) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.' + key + '.help') + (c.rule ? ` (${c.rule})` : '') }),
            n && byClass ? h('p', { class: 'dm-small', text: byClass }) : null,
            n ? h('ul', { class: 'dm-stack-xs' }, (c.examples || []).slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-classes-example': String(x.id), text: line(x) }))) : null,
            n > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(n - SHOWN) }) }) : null);
        }
        function draw(state) {
          const r = state.value;
          replace(el,
            h('h3', { text: t('kontrollera.classes') }),
            h('p', { class: 'dm-help', text: t('kontrollera.classes.help') }),
            h('div', { class: 'dm-row-wrap' }, runButton(state, 'classes', 'tags', t('kontrollera.classes.run'), t('kontrollera.classes.run.hint'))),
            runError(state, 'classes'),
            r ? h('p', { class: 'dm-help dm-small', 'data-classes-summary': '', text: t('kontrollera.classes.summary', { n: i18n.formatNumber(Number(r.elements) || 0), schema: String(r.schema || '') }) }) : null,
            r ? CLASS_CHECKS.map((key) => check(key, r)) : null);
        }
        memory.reading(el, ds, 'classes', { read: () => D.require('data/ifc-ops').classReportOf(ds.id), draw, found: (r) => memory.counted(CLASS_CHECKS.filter((k) => Number((r[k] || {}).count)).length, r.elements === undefined ? {} : { tried: Number(r.elements) || 0 }) });
        return el;
      }

      /**
       * The card Native IFC (PLAN 28 step 4, phase 5 of modelling; the study's idea 8): what the model writes in a way of its own where
       * IFC has a place, read by the wheel (data/ifc-ops.nativeReportOf) on the button. Each check shows its count, the rule and the
       * first examples; the steps that write it IFC's way go to the model's change set in Bearbeta, where the person previews and
       * approves them as any other step. The properties of the model's own stay. Since K8 of the Bonsai course (PLAN 15 i) it also finds
       * a program's own sets (EPset_, BBIM_) with IFC's place, groups and styles that carry a program's data, label templates,
       * leftovers, structure that IFC keeps otherwise, door types of the wrong hand, personal data and repeated programs in the owner
       * history, and specification text in material names; steps exist for the leftover types (purge_unused) and the hand
       * (edit_fill_type). Since ifc-model-ops 1.36.0 the steps also remove a program's set whose content they write IFC's way
       * (remove_psets), merge alike applications and people (tidy_owner_history), take parts out of a container of their own
       * (tidy_relations) and move a material name's description into IfcMaterial.Description (set_material); anonymising the people
       * is the person's choice, a button of its own that hands that one step over the same way. Since P-852 steps also make a roof that
       * is a slab an IfcSlab (change_class) and write a label's value over its template (set_entity_attributes), and a third button hands
       * over the steps that take a program's own sets and groups away (the report's discard), which nothing else in the model says.
       */
      function nativeCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'native' });
        const SHOWN = 5;
        function check(key, report) {
          const c = report[key] || { count: 0, examples: [] };
          const n = Number(c.count) || 0;
          const line = (x) => ['#' + x.id, x.ifc_class, x.name || '', x.found || '', x.native ? '→ ' + x.native : ''].filter(Boolean).join(' · ');
          return h('div', { class: 'dm-stack-xs', 'data-native-check': key, 'data-native-count': String(n) },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.native.' + key) }), h('dm-badge', { text: n ? i18n.formatNumber(n) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.native.' + key + '.help') + (c.rule ? ` (${c.rule})` : '') }),
            n ? h('ul', { class: 'dm-stack-xs' }, (c.examples || []).slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-native-example': String(x.id), text: line(x) }))) : null,
            n > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(n - SHOWN) }) }) : null,
            Number(c.unplaced) ? h('p', { class: 'dm-help dm-xs', 'data-native-unplaced': String(c.unplaced), text: t('kontrollera.native.' + key + '.unplaced', { n: i18n.formatNumber(Number(c.unplaced)) }) }) : null,
            Number(c.spaces) ? h('p', { class: 'dm-help dm-xs', 'data-native-spaces': String(c.spaces), text: t('kontrollera.native.structure.spaces', { n: i18n.formatNumber(Number(c.spaces)) }) }) : null,
            Number(c.header) ? h('p', { class: 'dm-help dm-xs', 'data-native-header': String(c.header), text: t('kontrollera.native.people.header', { n: i18n.formatNumber(Number(c.header)) }) }) : null,
            c.owner_histories != null ? h('p', { class: 'dm-help dm-xs', 'data-native-owners': String(c.owner_histories), text: t('kontrollera.native.people.facts', { owners: i18n.formatNumber(Number(c.owner_histories)), apps: i18n.formatNumber(Number(c.applications) || 0), distinct: i18n.formatNumber(Number(c.distinct_applications) || 0), addresses: i18n.formatNumber(Number(c.addresses) || 0) }) }) : null);
        }
        /** The steps to the model's change set in Bearbeta, as Python's dm_changeset hands its steps over. */
        function write(steps) {
          D.require('data/open-in').open({ store, shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } });
        }
        function draw(state) {
          const r = state.value;
          const steps = r && Array.isArray(r.steps) ? r.steps : [];
          const discard = r && Array.isArray(r.discard) ? r.discard : [];
          const personal = r && r.people ? (Number(r.people.personal) || 0) + (Number(r.people.addresses) || 0) + (Number(r.people.header) || 0) : 0;
          replace(el,
            h('h3', { text: t('kontrollera.native') }),
            h('p', { class: 'dm-help', text: t('kontrollera.native.help') }),
            h('div', { class: 'dm-row-wrap' }, runButton(state, 'native', 'sparkles', t('kontrollera.native.run'), t('kontrollera.native.run.hint')),
              steps.length ? ui.button({ label: t('kontrollera.native.write', { n: i18n.formatNumber(steps.length) }), icon: 'save', size: 'sm', title: t('kontrollera.native.write.hint'), 'data-native-write': String(steps.length), onClick: () => write(steps) }) : null,
              discard.length ? ui.button({ label: t('kontrollera.native.discard'), icon: 'trash-2', size: 'sm', title: t('kontrollera.native.discard.hint'), 'data-native-discard': String(discard.length), onClick: () => write(discard) }) : null,
              personal ? ui.button({ label: t('kontrollera.native.anonymise'), icon: 'eye-off', size: 'sm', title: t('kontrollera.native.anonymise.hint'), 'data-native-anonymise': String(personal), onClick: () => write([{ tool: 'tidy_owner_history', args: { anonymise: true, confirm: true } }]) }) : null),
            runError(state, 'native'),
            r ? NATIVE_CHECKS.map((key) => check(key, r)) : null);
        }
        memory.reading(el, ds, 'native', { read: () => D.require('data/ifc-ops').nativeReportOf(ds.id), draw, found: (r) => memory.counted(NATIVE_CHECKS.filter((k) => Number((r[k] || {}).count)).length) });
        return el;
      }

      /**
       * The card Grunduppgifter (recommendation 5 of the Praxi study): the model's basic requirements after the rules of BIM Alliance's
       * guidance Praxi, in the app's own words, read by the wheel (data/ifc-ops.basicsOf) on the button, which may start Python as the
       * other cards do. Each check shows its status, its facts and its faults with the first examples.
       */
      function basicsCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'basics' });
        const SHOWN = 5;
        function check(key, report) {
          const c = (report.checks || []).find((x) => x && x.key === key) || { status: 'ok', facts: {}, faults: [] };
          // No room is nothing to try, not a requirement met.
          const status = key === 'rooms' && (c.facts || {}).spaces === 0 ? 'none' : BASICS_BADGE[c.status] ? c.status : 'ok';
          const facts = Object.entries(c.facts || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined);
          const kv = facts.length ? /** @type {any} */ (h('dm-kv')) : null;
          if (kv) kv.items = facts.map(([k, v]) => ({ label: t('kontrollera.basics.fact.' + k), value: typeof v === 'number' ? i18n.formatNumber(v) : String(v) }));
          return h('div', { class: 'dm-stack-xs', 'data-basics-check': key, 'data-basics-status': status },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.basics.' + key) }), h('dm-badge', { text: t('kontrollera.basics.status.' + status), kind: BASICS_BADGE[status] || null })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.basics.' + key + '.help') }),
            kv,
            (c.faults || []).map((f) => h('div', { class: 'dm-stack-xs', 'data-basics-fault': String(f.code), 'data-basics-count': String(Number(f.count) || 0) },
              h('p', { class: f.level === 'fail' ? 'dm-small dm-error' : 'dm-small', text: t('kontrollera.basics.fault.' + f.code, { n: i18n.formatNumber(Number(f.count) || 0) }) }),
              h('ul', { class: 'dm-stack-xs' }, (f.examples || []).slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', text: String(x) }))),
              Number(f.count) > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(Number(f.count) - SHOWN) }) }) : null)));
        }
        function draw(state) {
          const r = state.value;
          replace(el,
            h('h3', { text: t('kontrollera.basics') }),
            h('p', { class: 'dm-help', text: t('kontrollera.basics.help') }),
            h('div', { class: 'dm-row-wrap' }, runButton(state, 'basics', 'square-check', t('kontrollera.basics.run'), t('kontrollera.basics.run.hint'))),
            runError(state, 'basics'),
            r ? h('p', { class: 'dm-help dm-small', 'data-basics-summary': '', text: t('kontrollera.basics.summary', { schema: String(r.schema || '') }) }) : null,
            r ? BASICS_CHECKS.map((key) => check(key, r)) : null);
        }
        memory.reading(el, ds, 'basics', { read: () => D.require('data/ifc-ops').basicsOf(ds.id), draw, found: (r) => memory.counted(((r.checks || []).filter((c) => c && c.status !== 'ok')).length, { left: (r.checks || []).filter((c) => c && c.key === 'rooms' && c.status === 'ok' && (c.facts || {}).spaces === 0).length }) });
        return el;
      }

      // Command palette: every check of a model, by the list above; the control plan is among the server's commands.
      if (ctx.palette) {
        ctx.palette.register(() => {
          const ds = current(); const ready = !!ds && ds.kind === 'model' && kinds.shown(ds) && !kinds.isDxf(ds); const lead = t('kontrollera.palette', { check: '' });
          const go = (/** @type {any} */ wish) => { store.set(Object.assign({ selectedId: /** @type {any} */ (ds).id }, wish)); return shell.activate('kontrollera'); };
          const make = (/** @type {string} */ id, /** @type {string} */ title, /** @type {() => any} */ run) => ({ id: 'check:' + id, label: t('kontrollera.palette', { check: t(title) }), lead, group: t('palette.group.checks'), icon: ICON, keywords: [t('mode.kontrollera')], place: 98, off: ready ? '' : t('palette.off.model'), hint: ready ? ds.name : '', run });
          return CHECK_TOOLS.map((tool) => make(tool, 'model.tool.' + tool, () => go({ openModelTool: { datasetId: /** @type {any} */ (ds).id, tool } })))
            .concat(entriesOf(ds || {}).filter((e) => !CHECK_TOOLS.includes(e.id) && e.id !== 'control-plan').map((e) => make(e.id, e.title, () => go({ openCheck: { datasetId: /** @type {any} */ (ds).id, check: e.id } }))));
        });
      }

      return { id: 'kontrollera', activate, deactivate, get photo() { return photo; } };
    }
    return { createMode, checkTable, AUTO_ROWS, FACINGS, CLASS_CHECKS, NATIVE_CHECKS, BASICS_CHECKS };
  });
})();
