// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Kontrollera": data tried against requirements. A table is tried against simple rules, every column's type and
 * number of empty values and the number of duplicate rows, counted in the dataset's SQL engine: at once for a small table,
 * on the button for a large one. An IFC model shows the checks that exist elsewhere, reused as they are: the card Validera
 * modellen (the server's check of the file, the schema, IDS and clash detection with their latest results; the checks
 * themselves run in Analysera under Mängder) and the panel Jämför versioner, and the card Dubbletter mellan modeller (the model
 * against other IFC models of the building in the workspace, on the button; ui/kinds/federated-card), and the card Topologi (the rooms the walls
 * enclose per storey, open wall ends and the external walls per compass direction, on the button), and the card IFC-klasser (the
 * model against the right IFC class, on the button; decision B-57.2), and the card Grunduppgifter (the basic requirements of the
 * guidance Praxi in the app's own words, on the button), and the card Beteckningar och system (the reference designations in the
 * elements' Tag and the systems' members, on the button; ui/kinds/designations-card, IB-19), and the card Foto i modellen (a photo of the building placed in the model as a
 * BCF topic with the model drawn from the photo's camera; ui/kinds/photo-place), and the card Pröva mot detaljplanen (the building against a
 * detailed plan of the workspace: placement, height and building area; ui/kinds/plan-check-card) and Redo för bygglov (the IDS for
 * building permits, the schema, the georeference and the place in one report; ui/kinds/permit-card, PLAN 25 step 9 L1), and the card Regler med paragraf (the measurable rules of the building
 * regulations with their sections; ui/kinds/rules-card, PLAN 28 step 7 P5) and Byggt enligt lovet (the as-built model against the
 * granted one; ui/kinds/as-built-card, PLAN 28.8 L5); a model received as an application's package first has Granska lovmodellen
 * (ui/kinds/permit-review-card, L4). While web-ifc and IFClite are both in the app the card Jämför motorerna makes the geometry with
 * each and shows where they differ (ui/kinds/engine-compare-card, F561 a). Other kinds have no checks yet. The inspector shows the chosen finding.
 * A table of findings from Kontrollera med AI also gets, from the tier BIM och GIS, the card Rapport och underhållsplan, whose
 * buttons open the document generator with the table and the template for findings (docgen/findings).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/kontrollera', ['ui/base', 'data/kinds', 'ui/kinds/insight-cards', 'ui/bearbeta/model-compare', 'ui/kinds/federated-card', 'ui/settings/tier', 'ui/kinds/photo-place', 'ui/kinds/plan-check-card', 'ui/kinds/control-plan', 'ui/kinds/permit-card', 'ui/kinds/rules-card', 'ui/kinds/as-built-card', 'ui/kinds/permit-review-card', 'ui/kinds/designations-card', 'data/country', 'ui/settings/country', 'ui/kinds/norway-check-card', 'ui/kinds/engine-compare-card'], (base, kinds, cards, compareModule, federatedModule, tierUi, photoModule, planCheckCard, controlPlan, permitCard, rulesCard, asBuiltCard, permitReviewCard, designationsCard, country, countryUi, norwayCard, engineCompare) => {
    const { h, t, i18n, replace } = base;
    /**
     * The checks of a model against Swedish law and plans (B-131): Nämndens granskning, Pröva mot detaljplanen, Redo för bygglov and
     * Regler med paragraf while the country for modelling is Sweden; for another country one notice says whose rules they follow, and
     * Norway has its own card, Pröva mot plan- og bygningsloven (ui/kinds/norway-check-card).
     * @param {any} ctx @param {any} ds
     */
    const swedishCards = (ctx, ds) => (country.profile().planCheck ? [permitReviewCard.card(ctx, ds), planCheckCard.card(ctx, ds), permitCard.card(ctx, ds), rulesCard.card(ctx, ds)]
      : [country.is('NO') ? norwayCard.card(ctx, ds) : null, countryUi.notice(['permitreview.title', 'plancheck.title', 'permit.title', 'rulelib.title'], 'SE')].filter(Boolean));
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

    /**
     * The rules a table is tried against, counted in its SQL engine: the empty values of every column (null, or text that
     * is blank) and the rows that are copies of another row (every column equal).
     * @param {any} datasets the datasets service
     * @param {string} id the dataset
     * @returns {Promise<{rows: number, duplicates: number, columns: Array<{name: string, label: string, type: string, empty: number}>}>}
     */
    async function checkTable(datasets, id) {
      const cols = await datasets.columns(id);
      const engine = (await datasets.ensureOpen(id)).engine;
      const q = (name) => '"' + String(name).replace(/"/g, '""') + '"';
      const empty = (c) => `sum(case when ${q(c.name)} is null or trim(cast(${q(c.name)} as text)) = '' then 1 else 0 end)`;
      const res = await engine.exec(`select count(*)${cols.map((c) => ', ' + empty(c)).join('')} from data`);
      const row = (res[0] && res[0].values[0]) || [];
      const rows = Number(row[0]) || 0;
      let distinct = rows;
      if (cols.length) {
        const d = await engine.exec(`select count(*) from (select distinct ${cols.map((c) => q(c.name)).join(', ')} from data)`);
        distinct = Number(d[0] && d[0].values[0] && d[0].values[0][0]) || 0;
      }
      return { rows, duplicates: rows - distinct, columns: cols.map((c, i) => ({ name: c.name, label: c.label || c.name, type: c.type, empty: Number(row[i + 1]) || 0 })) };
    }

    function createMode(ctx) {
      const { ui, services, store, shell } = ctx;
      let slots = null; let unsubscribe = null; let currentId = null; let lastUpdated = null;
      /** The result of the table check for the current dataset while it is unchanged, and the error of the last run. */
      let result = null; let error = '';
      /** The datasets whose check is running now. */
      const running = new Set();
      /** The chosen finding: a column name, or null for the whole table. */
      let chosen = null;
      /** The panel Jämför versioner, reused from Bearbeta's model view. */
      let compare = null;
      /** The card Dubbletter mellan modeller, while a model is shown. */
      let federated = null;
      /** The placement of a photo in the model (Foto i modellen), while it is open. */
      let photo = null;

      function activate(s) {
        slots = s;
        unsubscribe = store.subscribe((state, changed) => { if (changed.includes('datasets') || changed.includes('selectedId')) render(); });
        render();
      }
      function deactivate() { slots = null; currentId = null; result = null; error = ''; chosen = null; if (unsubscribe) { unsubscribe(); unsubscribe = null; } dropCompare(); }
      function dropCompare() { if (compare) { compare.destroy(); compare = null; } federated = null; if (photo) { photo.destroy(); photo = null; } }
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
            state.datasets.length ? null : ui.button({ label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => shell.activate('inhamta') })));
          replace(slots.right, h('p', { class: 'dm-help', text: t('kontrollera.empty.hint') }));
          return;
        }
        // The work area is drawn anew for another dataset, or when the dataset's content has changed; otherwise it stays, and the
        // card Dubbletter mellan modeller follows the models in the workspace.
        if (currentId === ds.id && ds.updatedAt === lastUpdated) { if (federated) federated.refresh(); return; }
        currentId = ds.id; lastUpdated = ds.updatedAt; result = null; error = ''; chosen = null; kindResult = null; kindChosen = null; dropCompare();
        renderMain(ds);
      }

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
        if (profile === kinds.PROFILES.model && !kinds.isDxf(ds) && !kinds.shown(ds)) { replace(slots.center, head(ds), tierUi.notice(ctx, 'kind:model', { empty: true })); replace(slots.right, h('p', { class: 'dm-help', text: t('tier.hint') })); return; }
        if (profile === kinds.PROFILES.model && !kinds.isDxf(ds)) { renderModel(ds); return; }
        if (profile.checks === 'ids') { renderIds(ds); return; }
        if (profile.checks === 'kind') { renderKind(ds, profile); return; }
        replace(slots.center, head(ds), h('dm-empty-state', { icon: ICON, heading: t('kontrollera.none'), text: t('kontrollera.none.hint'), 'data-kontrollera-none': '' }));
        replace(slots.right, h('p', { class: 'dm-help', text: t('kontrollera.none.hint') }));
      }

      // ---- tables ---------------------------------------------------------------------------------------------
      function renderTable(ds) {
        if (!slots) return;
        const large = (ds.rowCount || 0) >= AUTO_ROWS;
        const busy = running.has(ds.id);
        const runBtn = ui.button({ label: t('kontrollera.run'), icon: 'play', variant: 'primary', title: t('kontrollera.run.hint'), loading: busy, 'data-kontrollera-run': '', onClick: () => runCheck(ds) });
        const parts = [head(ds, runBtn), h('p', { class: 'dm-help', text: t('kontrollera.table.help') })];
        // A control plan received as kontrollplan.json: the building committee's checklist first (KPL-12).
        if (ds.source && ds.source.format === 'kontrollplan') parts.push(controlPlan.committeeCard(ctx, ds));
        const findings = D.require('docgen/findings');
        // The reports of findings belong to BIM och GIS (DS-55), as their templates do in the document generator (docgen/documents).
        if (kinds.shown('model') && (findings.isFindings(ds) || (result && findings.hasFindingColumns(result.columns.map((c) => c.name))))) parts.push(reportCard(ds));
        if (busy) parts.push(h('dm-progress', { indeterminate: true, label: t('kontrollera.running') }));
        else if (error) parts.push(h('p', { class: 'dm-error dm-small', text: error }));
        else if (!result) parts.push(h('p', { class: 'dm-help', 'data-kontrollera-waiting': '', text: large ? t('kontrollera.large', { n: i18n.formatNumber(ds.rowCount || 0) }) : t('kontrollera.running') }));
        else parts.push(summaryCard(), rulesTable(ds));
        replace(slots.center, ...parts);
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
        try { r = await checkTable(services.datasets, ds.id); } catch (err) { failed = String((err && err.message) || err); } finally { running.delete(ds.id); }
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
        const open = (templateId) => D.ensure(['exportera'], () => D.require('ui/docs/document-panel').open(ctx, ds.id, templateId));
        return h('div', { class: 'dm-card dm-stack-sm', 'data-kontrollera-report': '' },
          h('h3', { text: t('kontrollera.report') }),
          h('p', { class: 'dm-help', text: t('kontrollera.report.help') }),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('ai.check.report'), icon: 'file-text', size: 'sm', title: t('kontrollera.report.hint'), 'data-kontrollera-report-open': 'report', onClick: () => open(findings.REPORT) }),
            ui.button({ label: t('ai.check.plan'), icon: 'list-ordered', size: 'sm', title: t('kontrollera.plan.hint'), 'data-kontrollera-report-open': 'plan', onClick: () => open(findings.PLAN) })));
      }

      const findingsBadge = (n) => h('dm-badge', { text: n ? t('kontrollera.findings', { n: i18n.formatNumber(n) }) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' });

      /** The whole table: rows, empty values in all and duplicates. */
      function summaryCard() {
        const r = result;
        const empty = r.columns.reduce((s, c) => s + c.empty, 0);
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [
          { label: t('kontrollera.rows'), value: i18n.formatNumber(r.rows) },
          { label: t('kontrollera.col.empty'), value: i18n.formatNumber(empty) },
          { label: t('kontrollera.duplicates'), value: i18n.formatNumber(r.duplicates) },
        ];
        return h('div', { class: 'dm-card dm-stack-sm', 'data-kontrollera-summary': '', 'data-kontrollera-rows': String(r.rows), 'data-kontrollera-empty': String(empty), 'data-kontrollera-duplicates': String(r.duplicates) },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.summary') }), findingsBadge(empty + r.duplicates)),
          kv);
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
          ],
          rowCount: r.columns.length,
          rowProvider: async (start, count) => r.columns.slice(start, start + count).map((c) => [c.label, typeLabel(c.type), c.empty]),
        });
        table.addEventListener('dm-row', (e) => { const c = r.columns[/** @type {any} */ (e).detail.index]; chosen = c ? c.name : null; renderInspector(ds); });
        return h('div', { class: 'dm-table-wrap dm-center-fill' }, table);
      }

      /** The chosen finding: a column's empty values, or the table's duplicates when no row is chosen. */
      function renderInspector(ds) {
        if (!slots) return;
        if (!result) { replace(slots.right, h('p', { class: 'dm-help', text: t('kontrollera.inspector.hint') })); return; }
        const r = result;
        const col = chosen ? r.columns.find((c) => c.name === chosen) : null;
        const share = (n) => (r.rows ? i18n.formatNumber((100 * n) / r.rows, { maximumFractionDigits: 1 }) + ' %' : '–');
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = col ? [
          { label: t('kontrollera.rule'), value: t('kontrollera.rule.empty') },
          { label: t('kontrollera.col.column'), value: col.name },
          { label: t('kontrollera.col.type'), value: typeLabel(col.type) },
          { label: t('kontrollera.col.empty'), value: i18n.formatNumber(col.empty) },
          { label: t('kontrollera.share'), value: share(col.empty) },
        ] : [
          { label: t('kontrollera.rule'), value: t('kontrollera.rule.duplicates') },
          { label: t('kontrollera.rows'), value: i18n.formatNumber(r.rows) },
          { label: t('kontrollera.duplicates'), value: i18n.formatNumber(r.duplicates) },
          { label: t('kontrollera.share'), value: share(r.duplicates) },
        ];
        replace(slots.right, h('div', { class: 'dm-stack-sm', 'data-kontrollera-finding': col ? col.name : '' },
          h('h4', { text: col ? col.label : ds.name }),
          h('div', null, findingsBadge(col ? col.empty : r.duplicates)),
          kv,
          h('p', { class: 'dm-help dm-small', text: t(col ? 'kontrollera.rule.empty.help' : 'kontrollera.rule.duplicates.help') }),
          col ? null : h('p', { class: 'dm-help dm-small', text: t('kontrollera.select') }),
          h('div', null, ui.button({ label: t('import.open.bearbeta'), icon: 'wand-sparkles', size: 'sm', title: t('kontrollera.open.bearbeta.hint'), onClick: () => { store.set({ selectedId: ds.id }); shell.activate('bearbeta'); } }))));
      }

      // ---- the other kinds (F169 b) ------------------------------------------------------------------------------
      /** The checks of a kind run for the dataset now shown, and the finding chosen in it. */
      let kindResult = null; let kindChosen = null;
      const STATUS = { fail: 'error', warn: 'warn', info: 'accent', ok: 'ok' };
      /**
       * A kind's checks (data/kind-checks) as cards: one per section with its findings, each chosen to show it in the inspector with
       * its objects, which open in the kind's own view (its `hit`). Run at once, as the table's check of a small table is.
       */
      function renderKind(ds, profile) {
        if (!slots) return;
        const busy = running.has(ds.id);
        const runBtn = ui.button({ label: t('kontrollera.run'), icon: 'play', variant: 'primary', title: t('kontrollera.run.hint'), loading: busy, 'data-kontrollera-run': '', onClick: () => runKind(ds, profile) });
        const parts = [head(ds, runBtn), h('p', { class: 'dm-help', text: t('kindcheck.help.' + profile.checker) })];
        if (busy) parts.push(h('dm-progress', { indeterminate: true, label: t('kontrollera.running') }));
        else if (error) parts.push(h('p', { class: 'dm-error dm-small', text: error }));
        else if (kindResult) parts.push(h('div', { class: 'dm-stack', 'data-kontrollera-kind': profile.checker }, kindResult.map((sec) => kindCard(ds, sec))));
        replace(slots.center, ...parts);
        renderKindInspector(ds, profile);
        if (!kindResult && !busy && !error) runKind(ds, profile);
      }
      async function runKind(ds, profile) {
        if (running.has(ds.id)) return;
        running.add(ds.id); error = ''; kindResult = null; kindChosen = null;
        if (currentId === ds.id) renderKind(ds, profile);
        try { kindResult = await D.require('data/kind-checks').run(ds, profile.checker); } catch (err) { error = String((err && err.message) || err); D.log('kontrollera', err); }
        running.delete(ds.id);
        if (slots && currentId === ds.id) renderKind(ds, profile);
      }
      const findingText = (f) => t(f.key, f.params);
      /** A section's card: its title, how many findings need a look, and the findings to choose. */
      function kindCard(ds, sec) {
        const open = sec.findings.filter((f) => f.status === 'fail' || f.status === 'warn').length;
        return h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'kind-' + sec.id },
          h('div', { class: 'dm-row' }, h('h3', { class: 'dm-grow', text: t(sec.title) }), h('dm-badge', { kind: open ? 'warn' : 'ok', text: open ? t('kindcheck.open', { n: open }) : t('kindcheck.none') })),
          h('ul', { class: 'dm-stack-xs dm-kindcheck-findings' }, sec.findings.map((f, i) => h('li', null,
            h('button', { type: 'button', class: 'dm-plan-provision', 'aria-pressed': String(kindChosen === sec.id + ':' + i), 'data-kindcheck-finding': f.key, 'data-kindcheck-status': f.status, onclick: () => { kindChosen = sec.id + ':' + i; renderKind(ds, kinds.of(ds)); } },
              h('span', { class: 'dm-plan-provision-swatch' }, h('dm-badge', { kind: STATUS[f.status] || null, text: t('kindcheck.status.' + f.status) })),
              h('span', { class: 'dm-plan-provision-text', text: findingText(f) }))))));
      }
      /** The finding chosen: its words and its objects, each opening in the kind's own view (data/kinds' `hit`). */
      function renderKindInspector(ds, profile) {
        if (!slots) return;
        const [secId, idx] = String(kindChosen || '').split(':');
        const sec = kindResult ? kindResult.find((s) => s.id === secId) : null;
        const f = sec ? sec.findings[Number(idx)] : null;
        if (!f) { replace(slots.right, h('p', { class: 'dm-help', text: t('kindcheck.inspector.hint') })); return; }
        const open = (o) => {
          const hit = profile.hit ? profile.hit((col) => o[col], ds.id) : null;
          if (!hit) return;
          store.set(Object.assign({ selectedId: ds.id }, hit.store));
          shell.activate('bearbeta');
        };
        replace(slots.right, h('div', { class: 'dm-stack-sm', 'data-kindcheck-chosen': f.key },
          h('h4', { text: t(sec.title) }),
          h('div', null, h('dm-badge', { kind: STATUS[f.status] || null, text: t('kindcheck.status.' + f.status) })),
          h('p', { class: 'dm-small', text: findingText(f) }),
          f.objects.length ? h('ul', { class: 'dm-stack-xs' }, f.objects.map((o) => h('li', null, profile.hit
            ? h('button', { type: 'button', class: 'dm-plan-provision', title: t('kindcheck.open.hint'), 'data-kindcheck-object': o.label, onclick: () => open(o) }, h('span', { class: 'dm-plan-provision-text', text: o.label }))
            : h('span', { class: 'dm-small', text: o.label })))) : null,
          f.count > f.objects.length ? h('p', { class: 'dm-help dm-small', text: t('plan.select.more', { n: f.count - f.objects.length }) }) : null));
      }

      // ---- IDS files -------------------------------------------------------------------------------------------
      /**
       * The card Informationsbehov (LOIN, ISO 7817-1; PLAN 28 step 4, phase 5 of modelling): the IDS file's need per specification in
       * the standard's three parts, against what a model of the workspace has achieved in its latest IDS check against this file
       * (data/loin). The alphanumeric part is counted from the check; the geometry and the documentation are a person's to judge.
       * Spara som tabell makes a dataset of it.
       */
      function loinCard(ds, models) {
        const loin = D.require('data/loin');
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'loin' });
        const state = { model: models[0].id, needs: /** @type {any} */ (null), got: /** @type {any} */ (null), error: '' };
        const STATE_KIND = { met: 'ok', unmet: 'warn', none: '', unchecked: '' };
        async function load() {
          try {
            state.needs = await loin.needsOf(ds.id);
            state.got = loin.achieved(state.needs, await loin.idsResultOf(state.model));
            state.error = '';
          } catch (err) { state.error = String((err && err.message) || err); }
          draw();
        }
        async function save() {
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
          ui.toast.show(done, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { store.set({ selectedId: meta.id }); shell.activate('bearbeta'); } } });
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
          const sel = /** @type {any} */ (h('dm-select', { label: t('kontrollera.ids.model'), 'data-loin-model': '' }));
          sel.options = models.map((m) => ({ value: m.id, label: m.name }));
          sel.value = state.model;
          sel.addEventListener('change', () => { state.model = sel.value; load(); });
          const n = state.needs; const g = state.got;
          const facts = n ? [n.purpose ? t('loin.purpose', { v: n.purpose }) : '', n.milestone ? t('loin.milestone', { v: n.milestone }) : '', n.actor ? t('loin.actor', { v: n.actor }) : ''].filter(Boolean).join(' · ') : '';
          replace(el,
            h('h3', { text: t('loin.title') }),
            h('p', { class: 'dm-help dm-small', text: t('loin.help') }),
            facts ? h('p', { class: 'dm-small', 'data-loin-facts': '', text: facts }) : null,
            h('div', { class: 'dm-row-wrap' }, sel, n ? ui.button({ label: t('loin.save'), icon: 'table', size: 'sm', title: t('loin.save.hint'), 'data-loin-save': '', onClick: () => save().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }) : null),
            state.error ? h('p', { class: 'dm-error dm-small', text: state.error }) : null,
            g ? h('p', { class: 'dm-help dm-small', 'data-loin-checked': g.checked ? '1' : '0', text: g.checked ? t('loin.checked', { date: i18n.formatDateTime(g.at) }) : t('loin.unchecked') }) : null,
            n && g ? h('ul', { class: 'dm-stack-sm' }, n.specs.map((s, i) => spec(s, g.specs[i]))) : null);
        }
        draw();
        load();
        return el;
      }

      /**
       * An IDS file (kind ids): its specifications counted by cardinality, and a model of the workspace checked against it. The check
       * is IDS-kontroll in Analysera (ifctester in Python), opened on the chosen model with this file as a picked one, so that its
       * result shows there and on the card Validera modellen as every IDS check does. The model tools belong to BIM och GIS.
       */
      function renderIds(ds) {
        const models = store.get().datasets.filter((d) => kinds.of(d) === kinds.PROFILES.model && !kinds.isDxf(d));
        const info = ds.ids || {};
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = kinds.idsFacts(info);
        const parts = [head(ds, ui.button({ label: t('import.open.bearbeta'), icon: 'list-checks', title: t('kontrollera.ids.open.hint'), onClick: () => { store.set({ selectedId: ds.id }); shell.activate('bearbeta'); } })),
          h('p', { class: 'dm-help', text: t('kontrollera.ids.help') }), h('div', { class: 'dm-card' }, kv)];
        if (!kinds.shown('model')) parts.push(tierUi.notice(ctx, 'kind:model'));
        else if (!models.length) parts.push(h('p', { class: 'dm-help', 'data-kontrollera-ids-none': '', text: t('kontrollera.ids.nomodel') }));
        else {
          const sel = /** @type {any} */ (h('dm-select', { label: t('kontrollera.ids.model'), 'data-kontrollera-ids-model': '' }));
          sel.options = models.map((m) => ({ value: m.id, label: m.name }));
          sel.value = models[0].id;
          const run = () => { const id = sel.value || models[0].id; store.set({ selectedId: id, openModelTool: { datasetId: id, tool: 'ids', ids: ds.id } }); shell.activate('analysera'); };
          parts.push(h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'ids' },
            h('h3', { text: t('kontrollera.ids.title') }),
            h('p', { class: 'dm-help dm-small', text: t('kontrollera.ids.card.help') }),
            h('div', { class: 'dm-row-wrap' }, sel, ui.button({ label: t('kontrollera.ids.run'), icon: 'play', variant: 'primary', title: t('kontrollera.ids.run.hint'), 'data-kontrollera-ids-run': '', onClick: run }))));
          parts.push(loinCard(ds, models));
        }
        replace(slots.center, ...parts);
        replace(slots.right, h('p', { class: 'dm-help', text: t('kontrollera.ids.inspector') }));
      }

      // ---- IFC models ------------------------------------------------------------------------------------------
      /** The checks that exist for a model, reused: the card Validera modellen (Hantera) and the panel Jämför versioner (Bearbeta). */
      function renderModel(ds) {
        dropCompare();
        compare = compareModule.create(ctx, ds, {});
        const hint = () => h('p', { class: 'dm-help', text: t('kontrollera.model.inspector') });
        federated = federatedModule.create(ctx, ds, { inspect: (x) => { if (slots) replace(slots.right, x || hint()); } });
        const openBtn = ui.button({ label: t('import.open.bearbeta'), icon: 'box', title: t('kontrollera.model.open.hint'), onClick: () => { store.set({ selectedId: ds.id }); shell.activate('bearbeta'); } });
        // The model's issues (BCF) are reviewed in Bearbeta's view, beside the model; from here one press opens them (B-143).
        const issuesBtn = D.require('platform/tier').shows('cde.bcf', { server: ds.source && ds.source.cde ? ds.source.cde.connectorId : '' })
          ? ui.button({ label: t('issues.title'), icon: 'message-square', title: t('kontrollera.model.issues.hint'), 'data-kontrollera-issues': '', onClick: () => { store.set({ selectedId: ds.id, openModelIssues: { datasetId: ds.id } }); shell.activate('bearbeta'); } }) : null;
        replace(slots.center, head(ds, issuesBtn, openBtn), h('p', { class: 'dm-help', text: t('kontrollera.model.help') }),
          h('div', { class: 'dm-stack', 'data-kontrollera-model': '' }, cards.validationCard(ctx, ds), controlPlan.card(ctx, ds), compare.el, federated.el, topologyCard(ds), classCard(ds), nativeCard(ds), basicsCard(ds), designationsCard.card(ctx, ds), ...swedishCards(ctx, ds), asBuiltCard.card(ctx, ds), engineCompare.card(ctx, ds),
            photoModule.card(ctx, () => openPhoto(ds), () => { photoModule.sendToPhone(ctx, ds).catch((err) => { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }); })));
        replace(slots.right, hint());
        // A photo placed on the phone that has just arrived (ui/field/receive) opens placed.
        const pending = store.get().photoPending;
        if (pending && pending.modelId === ds.id) {
          store.set({ photoPending: null });
          const view = openPhoto(ds);
          if (view) view.openPlaced(pending).catch((err) => { shell.log(String((err && err.message) || err), 'error'); });
        }
      }

      /** Foto i modellen: the placement takes the work area and the inspector until the person goes back to the checks. */
      function openPhoto(ds) {
        if (!slots) return;
        dropCompare();
        photo = photoModule.create(ctx, ds, { onClose: () => { if (slots && currentId === ds.id) renderModel(current() || ds); }, inspect: (x) => { if (slots) replace(slots.right, x); } });
        replace(slots.center, photo.el);
        return photo;
      }

      /**
       * The card Topologi (decision F46 a): per storey with walls the rooms they enclose, closed or open, the open wall ends and the
       * external walls per compass direction, read by the wheel (data/ifc-ops.topologyOf). The button is the person's action, so
       * it may start Python, as the preview of Ändra med AI does.
       */
      function topologyCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'topology' });
        const state = { busy: false, error: '', storeys: /** @type {any[]|null} */ (null) };
        const names = t('kontrollera.topology.facings').split(',');
        const num = (v) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: 2 });
        async function run() {
          if (state.busy) return;
          state.busy = true; state.error = ''; state.storeys = null; draw();
          try { state.storeys = await D.require('data/ifc-ops').topologyOf(ds.id); } catch (err) { state.error = String((err && err.message) || err); }
          state.busy = false; draw();
        }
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
        function draw() {
          const shown = (state.storeys || []).filter((s) => s && (s.walls || s.unread));
          replace(el,
            h('h3', { text: t('kontrollera.topology') }),
            h('p', { class: 'dm-help', text: t('kontrollera.topology.help') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('kontrollera.topology.run'), icon: 'scan-line', size: 'sm', loading: state.busy, title: t('kontrollera.topology.run.hint'), 'data-topology-run': '', onClick: run })),
            state.error ? h('p', { class: 'dm-error dm-small', 'data-topology-error': '', text: state.error }) : null,
            state.storeys && !shown.length ? h('p', { class: 'dm-help dm-small', 'data-topology-none': '', text: t('kontrollera.topology.none') }) : null,
            shown.map(storey),
            shown.length ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.topology.north.' + (['map', 'true_north'].includes(shown[0].north) ? shown[0].north : 'model')) }) : null);
        }
        draw();
        return el;
      }

      /**
       * The card IFC-klasser (decision B-57.2): the model against the right IFC class, read by the wheel (data/ifc-ops.classReportOf)
       * on the button, which may start Python as the topology's does. Each check is counted with its rule and first examples.
       */
      function classCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'classes' });
        const state = { busy: false, error: '', report: /** @type {any} */ (null) };
        const SHOWN = 5;
        async function run() {
          if (state.busy) return;
          state.busy = true; state.error = ''; state.report = null; draw();
          try { state.report = await D.require('data/ifc-ops').classReportOf(ds.id); } catch (err) { state.error = String((err && err.message) || err); }
          state.busy = false; draw();
        }
        /** One example as a line: id, class, name and what the check found. */
        function line(x) {
          const found = x.type ? `${x.predefined_type} / ${x.type.ifc_class} ${x.type.predefined_type}` : (x.type_classes || []).length ? '→ ' + x.type_classes.join(', ') : x.object_type || '';
          return ['#' + x.id, x.ifc_class, x.name || '', found].filter(Boolean).join(' · ');
        }
        function check(key) {
          const c = (state.report && state.report[key]) || { count: 0, examples: [] };
          const n = Number(c.count) || 0;
          const byClass = c.by_class ? Object.entries(c.by_class).map(([k, v]) => `${k} ${i18n.formatNumber(v)}`).join(' · ') : '';
          return h('div', { class: 'dm-stack-xs', 'data-classes-check': key, 'data-classes-count': String(n) },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.classes.' + key) }), h('dm-badge', { text: n ? i18n.formatNumber(n) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.' + key + '.help') + (c.rule ? ` (${c.rule})` : '') }),
            n && byClass ? h('p', { class: 'dm-small', text: byClass }) : null,
            n ? h('ul', { class: 'dm-stack-xs' }, (c.examples || []).slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-classes-example': String(x.id), text: line(x) }))) : null,
            n > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(n - SHOWN) }) }) : null);
        }
        function draw() {
          const r = state.report;
          replace(el,
            h('h3', { text: t('kontrollera.classes') }),
            h('p', { class: 'dm-help', text: t('kontrollera.classes.help') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('kontrollera.classes.run'), icon: 'tags', size: 'sm', loading: state.busy, title: t('kontrollera.classes.run.hint'), 'data-classes-run': '', onClick: run })),
            state.error ? h('p', { class: 'dm-error dm-small', 'data-classes-error': '', text: state.error }) : null,
            r ? h('p', { class: 'dm-help dm-small', 'data-classes-summary': '', text: t('kontrollera.classes.summary', { n: i18n.formatNumber(Number(r.elements) || 0), schema: String(r.schema || '') }) }) : null,
            r ? CLASS_CHECKS.map(check) : null);
        }
        draw();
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
       * is the person's choice, a button of its own that hands that one step over the same way.
       */
      function nativeCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'native' });
        const state = { busy: false, error: '', report: /** @type {any} */ (null) };
        const SHOWN = 5;
        async function run() {
          if (state.busy) return;
          state.busy = true; state.error = ''; state.report = null; draw();
          try { state.report = await D.require('data/ifc-ops').nativeReportOf(ds.id); } catch (err) { state.error = String((err && err.message) || err); }
          state.busy = false; draw();
        }
        function check(key) {
          const c = (state.report && state.report[key]) || { count: 0, examples: [] };
          const n = Number(c.count) || 0;
          const line = (x) => ['#' + x.id, x.ifc_class, x.name || '', x.found || '', x.native ? '→ ' + x.native : ''].filter(Boolean).join(' · ');
          return h('div', { class: 'dm-stack-xs', 'data-native-check': key, 'data-native-count': String(n) },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.native.' + key) }), h('dm-badge', { text: n ? i18n.formatNumber(n) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.native.' + key + '.help') + (c.rule ? ` (${c.rule})` : '') }),
            n ? h('ul', { class: 'dm-stack-xs' }, (c.examples || []).slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-native-example': String(x.id), text: line(x) }))) : null,
            n > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(n - SHOWN) }) }) : null,
            Number(c.unplaced) ? h('p', { class: 'dm-help dm-xs', 'data-native-unplaced': String(c.unplaced), text: t('kontrollera.native.' + key + '.unplaced', { n: i18n.formatNumber(Number(c.unplaced)) }) }) : null,
            Number(c.spaces) ? h('p', { class: 'dm-help dm-xs', 'data-native-spaces': String(c.spaces), text: t('kontrollera.native.structure.spaces', { n: i18n.formatNumber(Number(c.spaces)) }) }) : null,
            c.owner_histories != null ? h('p', { class: 'dm-help dm-xs', 'data-native-owners': String(c.owner_histories), text: t('kontrollera.native.people.facts', { owners: i18n.formatNumber(Number(c.owner_histories)), apps: i18n.formatNumber(Number(c.applications) || 0), distinct: i18n.formatNumber(Number(c.distinct_applications) || 0), addresses: i18n.formatNumber(Number(c.addresses) || 0) }) }) : null);
        }
        /** The steps to the model's change set in Bearbeta, as Python's dm_changeset hands its steps over. */
        function write(steps) {
          store.set({ selectedId: ds.id, openModelAi: { datasetId: ds.id, mode: 'change', steps } });
          shell.activate('bearbeta');
        }
        function draw() {
          const r = state.report;
          const steps = r && Array.isArray(r.steps) ? r.steps : [];
          const personal = r && r.people ? (Number(r.people.personal) || 0) + (Number(r.people.addresses) || 0) : 0;
          replace(el,
            h('h3', { text: t('kontrollera.native') }),
            h('p', { class: 'dm-help', text: t('kontrollera.native.help') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('kontrollera.native.run'), icon: 'sparkles', size: 'sm', loading: state.busy, title: t('kontrollera.native.run.hint'), 'data-native-run': '', onClick: run }),
              steps.length ? ui.button({ label: t('kontrollera.native.write', { n: i18n.formatNumber(steps.length) }), icon: 'save', size: 'sm', title: t('kontrollera.native.write.hint'), 'data-native-write': String(steps.length), onClick: () => write(steps) }) : null,
              personal ? ui.button({ label: t('kontrollera.native.anonymise'), icon: 'eye-off', size: 'sm', title: t('kontrollera.native.anonymise.hint'), 'data-native-anonymise': String(personal), onClick: () => write([{ tool: 'tidy_owner_history', args: { anonymise: true, confirm: true } }]) }) : null),
            state.error ? h('p', { class: 'dm-error dm-small', 'data-native-error': '', text: state.error }) : null,
            r ? NATIVE_CHECKS.map(check) : null);
        }
        draw();
        return el;
      }

      /**
       * The card Grunduppgifter (recommendation 5 of the Praxi study): the model's basic requirements after the rules of BIM Alliance's
       * guidance Praxi, in the app's own words, read by the wheel (data/ifc-ops.basicsOf) on the button, which may start Python as the
       * other cards do. Each check shows its status, its facts and its faults with the first examples.
       */
      function basicsCard(ds) {
        const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'basics' });
        const state = { busy: false, error: '', report: /** @type {any} */ (null) };
        const SHOWN = 5;
        async function run() {
          if (state.busy) return;
          state.busy = true; state.error = ''; state.report = null; draw();
          try { state.report = await D.require('data/ifc-ops').basicsOf(ds.id); } catch (err) { state.error = String((err && err.message) || err); }
          state.busy = false; draw();
        }
        function check(key) {
          const c = ((state.report && state.report.checks) || []).find((x) => x && x.key === key) || { status: 'ok', facts: {}, faults: [] };
          const status = BASICS_BADGE[c.status] ? c.status : 'ok';
          const facts = Object.entries(c.facts || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined);
          const kv = facts.length ? /** @type {any} */ (h('dm-kv')) : null;
          if (kv) kv.items = facts.map(([k, v]) => ({ label: t('kontrollera.basics.fact.' + k), value: typeof v === 'number' ? i18n.formatNumber(v) : String(v) }));
          return h('div', { class: 'dm-stack-xs', 'data-basics-check': key, 'data-basics-status': status },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.basics.' + key) }), h('dm-badge', { text: t('kontrollera.basics.status.' + status), kind: BASICS_BADGE[status] })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.basics.' + key + '.help') }),
            kv,
            (c.faults || []).map((f) => h('div', { class: 'dm-stack-xs', 'data-basics-fault': String(f.code), 'data-basics-count': String(Number(f.count) || 0) },
              h('p', { class: f.level === 'fail' ? 'dm-small dm-error' : 'dm-small', text: t('kontrollera.basics.fault.' + f.code, { n: i18n.formatNumber(Number(f.count) || 0) }) }),
              h('ul', { class: 'dm-stack-xs' }, (f.examples || []).slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', text: String(x) }))),
              Number(f.count) > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(Number(f.count) - SHOWN) }) }) : null)));
        }
        function draw() {
          const r = state.report;
          replace(el,
            h('h3', { text: t('kontrollera.basics') }),
            h('p', { class: 'dm-help', text: t('kontrollera.basics.help') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('kontrollera.basics.run'), icon: 'square-check', size: 'sm', loading: state.busy, title: t('kontrollera.basics.run.hint'), 'data-basics-run': '', onClick: run })),
            state.error ? h('p', { class: 'dm-error dm-small', 'data-basics-error': '', text: state.error }) : null,
            r ? h('p', { class: 'dm-help dm-small', 'data-basics-summary': '', text: t('kontrollera.basics.summary', { schema: String(r.schema || '') }) }) : null,
            r ? BASICS_CHECKS.map(check) : null);
        }
        draw();
        return el;
      }

      return { id: 'kontrollera', activate, deactivate, get photo() { return photo; } };
    }
    return { createMode, checkTable, AUTO_ROWS };
  });
})();
