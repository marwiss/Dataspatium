// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tool Klimatdeklaration among the model tools in Analysera (ui/analysis/model-panel): a preliminary climate declaration from
 * the model. It shows the sums per Boverket category or per layer of the building, one row per element and material, the
 * materials with the resource of Boverket's climate database each is counted with, and the elements to settle: those the rules
 * cannot decide and those they decide provisionally, in groups the person settles at once. Categories, layers and quantities
 * need no network. The database is fetched only on its button (consent for the purpose api) and kept in the browser; IsExternal
 * is derived from the building's topology only on its button (the app's Python, started then). Choices of resource per material
 * and settlements per element are kept with the model (P-2510, P-559, analysis/climate-kept). The logic lives in analysis/climate and api/klimatdatabas; every table
 * can be saved as a dataset through the model panel. *Skriv i modellen* hands the decisions that have a place in IFC (IsExternal and
 * LoadBearing, climate.stepsOf, and the resources the person chose for the materials with their density, climate.materialStepsOf)
 * to the model's change set in Bearbeta, where the person previews and approves them (phase 3 d).
 * The declaration as it is handed in (P-860, analysis/climate-declaration): *Bruttoarea och energi* holds the area the figures are
 * divided by and the energy of the building site, *Material och resurser* the environmental product declarations, and
 * *Uppgifter till formuläret* takes what Boverket's form asks for beside the figures (P-861, analysis/climate-form), and
 * *Underlag för deklarationen* shows the whole, as a dataset or a report (docgen/climate-report). Nothing is sent to Boverket.
 * Under Danish and Finnish rules the person can choose the country's own values out of the authority's files (P-1421, P-1767, analysis/climate-source):
 * the choices, the energy and the transports are then kept apart from those made with Boverket's database.
 * *Spara som XML* there writes the same as the file Boverket's e-service reads in (P-2544, ui/analysis/climate-xml-dialog).
 * *Hela livscykeln (underlag)* is a view of its own (P-1091, ui/analysis/climate-life-panel).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/climate-panel', ['ui/base', 'ui/basic', 'analysis/climate', 'api/klimatdatabas', 'analysis/climate-declaration', 'analysis/climate-form', 'analysis/climate-transport', 'docgen/climate-report', 'data/ruleset-choice', 'analysis/climate-composite', 'analysis/climate-source', 'platform/turns', 'data/element-standing', 'ui/analysis/left-out', 'analysis/climate-kept', 'ui/analysis/climate-sources', 'analysis/climate-doubt', 'ui/analysis/climate-doubt-card', 'analysis/climate-external', 'analysis/climate-figures'], (base, basic, climate, klimatdb, declaration, form, transport, report, choice, composite, source, turns, standing, leftOut, climateKept, sources, doubts, doubtCard, external, figures) => {
    const { h, t, i18n, replace } = base;
    const VIEWS = ['summary', 'layers', 'elements', 'materials', 'site', 'settle', 'form', 'declaration', 'life'];
    /** Without the Swedish declaration's rules (B-289): what is measured, with every element counted; its categories, form and basis are not shown. */
    const PLAIN = ['layers', 'elements', 'materials', 'site', 'life'];
    const swedish = () => choice.ruledBy('climate', 'SE');
    const views = () => (swedish() ? VIEWS : PLAIN);
    /** The columns of the elements that say what the declaration makes of them. */
    const DECLARING = ['kategori', 'beslut', 'regel'];
    /** The most lines of a comparison shown; the dataset has them all. */
    const MOST_LINES = 20;
    /** The choice that each element of a material has the row of its own strength class (P-2246); taken back, never kept. */ const OWN_GRADE = 'byggdelens';
    const EPD_UNITS = ['kg', 'm3', 'm2', 'st'];
    const SETTLE_TO = ['grund', 'barande', 'skarm', 'inner', 'ingar_inte'];

    /** @param {any} ctx shell context @param {{refresh?: () => void}} [options] refresh draws the fields and the result again */
    function create(ctx, options = {}) {
      const { ui, shell } = ctx;
      const s = { view: 'summary', value: 'conservative', busy: '', format: 'docx', against: '' };
      /** The model's facts, per dataset and version: {key, promise}. @type {{key: string, promise: Promise<any>}|null} */ let gathered = null;
      /** The kept database: undefined until read, null when there is none. @type {any} */ let db;
      /** Which database counts: '' for Boverket's, else the word of the country's own (analysis/climate-source). */ let basis = '';
      /** @type {Record<string, string>|null} */ let choices = null;
      /** @type {Record<string, string>|null} */ let settled = null;
      /** What is said of the EPDs: of those in models, and of this model's materials. @type {Record<string, any>|null} */ let epds = null;
      /** The area measured on the geometry, per dataset and version, until the person takes it. @type {{key: string, bta: number|null, empty: string[]}|null} */ let measured = null;
      /** The copies, coverings and densities that the findings rest on, per dataset and version. @type {{key: string, promise: Promise<any>}|null} */ let factual = null;
      /** Whether the findings are unfolded. */ const doubtState = { open: false };
      /** What the declaration last shown was built from, for the report. @type {any} */ let built = null;
      /** The builder as entered for each model, only in memory unless the person has ticked to keep it. @type {Map<string, any>} */ const builders = new Map();
      const refresh = () => { if (options.refresh) options.refresh(); };
      const number = (v, digits = 1) => i18n.formatNumber(v, { maximumFractionDigits: digits });
      /** The state of each model's building, read when it is loaded: a choice of resource changes no element, and nothing is read again for it. @type {Map<string, string>} */ const states = new Map();
      const keyOf = (ds) => ds.id + ':' + (states.get(ds.id) || ds.updatedAt || '');

      /** What the inspector says of the values, null until it has been drawn: it is drawn before the values are read. */ let said = /** @type {string|null} */ (null);
      const sourced = () => (db || basis ? sourceText() : t('climate.inspector.source'));
      async function load(ds) {
        states.set(ds.id, await external.keyOf(ds.id)); basis = await source.basis(); db = await source.db(basis, ds.id);
        if (said !== null && said !== sourced()) { said = null; if (options.told) options.told(); }
        choices = await climate.choices(ds.id, basis);
        settled = await climate.settled(ds.id);
        epds = await declaration.epds(ds.id);
      }
      /** The model's facts, read once per version: the fields and the result wait for the same reading. */
      function dataOf(ds) {
        const key = keyOf(ds);
        if (!gathered || gathered.key !== key) {
          const promise = Promise.all([climate.gather(ds.id), declaration.modelEpds(ds.id), declaration.modelArea(ds.id), declaration.facts(ds.id)])
            .then(([data, epdsIn, area, facts]) => Object.assign(data, { epds: epdsIn, area, facts }));
          gathered = { key, promise };
          promise.catch(() => { if (gathered && gathered.promise === promise) gathered = null; });
        }
        return gathered.promise;
      }
      /** What looks wrong in the figures (P-2551), and what the person has said is right; null when it cannot be told. @param {any} ds @param {any} data @param {any[]} rows @param {any} site */
      async function doubtOf(ds, data, rows, site) {
        try {
          const key = keyOf(ds); if (!factual || factual.key !== key) { const promise = doubts.factsOf(ds.id, data); factual = { key, promise }; promise.catch(() => { if (factual && factual.promise === promise) factual = null; }); }
          const facts = await factual.promise; const groups = swedish() ? climate.DECLARED : null; const value = basis ? 'conservative' : s.value;
          const now = db ? doubts.digest(rows, { area: declaration.areaOf(site, data.area).value, basis, value, groups }) : null; const others = now ? await doubts.others(ds.id, now) : [];
          return doubts.split(await turns.through(doubts.findSteps(rows, facts, { db, basis, value, choices: choices || {}, counts: groups ? (/** @type {any} */ r) => groups.includes(r.category) : undefined, now, others })), (await climateKept.of(ds.id)).right);
        } catch (err) { D.log('climate-panel', err); return null; }
      }
      const sourceText = () => source.sourceText(db || null, basis);
      /** A text of the source that counts: the country's own, or Boverket's. @param {string} id @param {string} otherwise @param {any} [p] */
      const wording = (id, otherwise, p) => t(basis ? `climate.${basis}.${id}` : otherwise, p);

      /** The choices above the result: what to show, which A1–A3 value, the database and IsExternal from the topology. */
      async function fields(ds) {
        await load(ds); if (!views().includes(s.view)) s.view = views()[0];
        const data = await dataOf(ds).catch(() => null);
        const missing = data && data.hasFile ? external.missing(data) : 0;
        const decided = data && data.hasFile ? await external.decide(ds.id, data, settled) : null; const derived = decided ? decided.derived : null;
        const out = decided ? climate.stepsOf(decided.elements) : null;
        const mats = decided && db ? climate.materialStepsOf(decided.posts, db, choices || {}, await source.library(db), data.materialProps) : null;
        const steps = (out ? out.steps : []).concat(mats ? mats.steps : []); const national = source.own();
        return [
          h('div', { class: 'dm-row-end' },
            basic.select(t('climate.view'), views().map((v) => ({ value: v, label: t('climate.view.' + v) })), s.view, (v) => { s.view = v; refresh(); }, { 'data-climate-view': '' }),
            national ? basic.select(t('climate.br18.choose'), ['boverket', national.BASIS].map((v) => ({ value: v, label: t('climate.br18.choose.' + v) })), basis || 'boverket', async (v) => { await national.setSource(v); refresh(); refocus('[data-climate-source]'); }, { 'data-climate-source': '', title: t(`climate.${national.BASIS}.choose.tip`) }) : null,
            basis || (db && db.margin) ? null : basic.select(t('climate.value'), ['conservative', 'typical'].map((v) => ({ value: v, label: t('climate.value.' + v) })), s.value, (v) => { s.value = v; refresh(); }, { 'data-climate-value': '', title: t('climate.value.hint') }),
            s.view === 'declaration' ? basic.select(t('climate.report.format'), [{ value: 'docx', label: 'Word (DOCX)' }, { value: 'pdf', label: 'PDF' }, { value: 'html', label: 'HTML' }], s.format, (v) => { s.format = v; }, { 'data-climate-format': '' }) : null,
            s.view === 'declaration' ? ui.button({ label: t('climate.report.save'), icon: 'file-text', size: 'sm', title: t('climate.report.save.tip'), 'data-climate-report': '', onClick: () => saveReport(ds) }) : null,
            s.view === 'declaration' && swedish() && !basis ? ui.button({ label: t('climate.xml.save'), icon: 'download', size: 'sm', title: t('climate.xml.tip'), 'data-climate-xml-save': '', onClick: () => saveXml(ds) }) : null),
          s.view === 'declaration' ? await versionFields(ds) : null,
          h('div', { class: 'dm-row-wrap' },
            h('span', { class: 'dm-help dm-grow', 'data-climate-db': '', text: sourceText() }),
            basis ? null : ui.button({ label: t(db ? 'climate.db.refetch' : 'climate.db.fetch'), icon: 'download', size: 'sm', variant: db ? 'ghost' : 'primary', loading: s.busy === 'db', title: t(db ? 'climate.db.refetch.hint' : 'climate.db.fetch.hint'), 'data-climate-fetch': '', onClick: () => fetchDb() }),
            basis ? nationalFiles(ds) : null,
            missing && (!derived || decided.outside.why) ? ui.button({ label: t('climate.topology'), icon: 'scan-line', size: 'sm', loading: s.busy === 'topology', title: t('climate.topology.hint', { n: i18n.formatNumber(missing) }), 'data-climate-topology': '', onClick: () => deriveExternal(ds) }) : null,
            steps.length ? ui.button({ label: t('climate.write'), icon: 'save', size: 'sm', title: t('climate.write.hint', { n: i18n.formatNumber(out ? out.written : 0), m: i18n.formatNumber(mats ? mats.written : 0), kept: i18n.formatNumber(out ? out.kept : 0) }), 'data-climate-write': String(out ? out.written : 0), 'data-climate-write-materials': String(mats ? mats.written : 0), onClick: () => writeSteps(ds, steps) }) : null),
        ];
      }

      /** The country's own files: taken in from the person's computer, as the authority's server lets no page fetch them, and the year the building is completed. */
      function nationalFiles(ds) {
        const from = source.of(basis); const page = (/** @type {string} */ id) => ui.button({ label: wording('page.' + id, ''), icon: 'external-link', size: 'sm', variant: 'ghost', title: wording('page.tip', ''), 'data-climate-page': from.PAGES[id], onClick: () => window.open(from.PAGES[id], '_blank', 'noopener') });
        const year = /** @type {any} */ (h('dm-input', { type: 'number', min: '2000', max: '2100', step: '1', label: wording('year', ''), help: wording('year.help', ''), 'data-climate-year': '' })); year.value = db ? String(db.year) : '';
        year.addEventListener('change', async () => { const n = Number(String(year.value || '').trim()); await from.setYear(ds.id, n || null); refresh(); refocus('[data-climate-year]'); });
        return h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.br18.take'), icon: 'upload', size: 'sm', variant: db ? 'ghost' : 'primary', loading: s.busy === 'db', title: wording('take.tip', ''), 'data-climate-take': '', onClick: takeFiles }), Object.keys(from.PAGES).map(page), db && db.energy.some((r) => r.now !== undefined) ? year : null);
      }
      async function takeFiles() {
        if (s.busy) return;
        const from = source.of(basis); const files = await ctx.services.files.pick({ accept: from.ACCEPT, multiple: true }); if (!files.length) return;
        s.busy = 'db'; refresh(); const say = (msg, kind) => { shell.log(msg, kind); ui.toast.show(msg, { kind }); };
        try {
          const { taken, unknown } = await from.take(files);
          if (taken.length) say(t('climate.br18.taken', { list: taken.map((/** @type {any} */ x) => t('climate.br18.taken.one', { table: x.table ? t('climate.br18.table.' + x.table) : x.file, n: i18n.formatNumber(x.n) })).join(', ') }), 'ok');
          if (unknown.length) say(t(`climate.${from.BASIS}.unknown`, { list: unknown.join(', ') }), 'error');
        } catch (err) { say(String((err && err.message) || err), 'error'); }
        s.busy = ''; refresh();
      }

      const refKey = (c) => (c.snapshot ? 'v' + c.snapshot : c.datasetId);
      const versionsOf = (ds) => D.require('data/model-diff').choices(ds.id);
      /** What the model shows, as the person says, and the version the figures are set beside. */
      async function versionFields(ds) {
        const [site, list] = await Promise.all([declaration.site(ds.id), versionsOf(ds)]);
        if (!list.some((c) => refKey(c) === s.against)) s.against = '';
        return h('div', { class: 'dm-row-wrap' },
          basic.select(t('climate.state'), [''].concat(declaration.STATES).map((v) => ({ value: v, label: t('climate.state.' + (v || 'unset')) })), site.state || '', async (v) => { await declaration.setSite(ds.id, { state: v }); refresh(); }, { 'data-climate-state': '', title: t('climate.state.tip') }),
          list.length ? basic.select(t('climate.against'), [{ value: '', label: t('map.none') }].concat(list.map((c) => ({ value: refKey(c), label: c.label }))), s.against, (v) => { s.against = v; refresh(); }, { 'data-climate-against': '', title: t('climate.against.tip') }) : null);
      }

      /** The decisions with a place in IFC to the model's change set in Bearbeta, as Python's dm_changeset hands its steps over. */
      function writeSteps(ds, steps) {
        D.require('data/open-in').open({ store: ctx.store, shell: shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } });
      }
      /** Fetch the database: only here, on the button, after consent. */
      async function fetchDb() {
        if (s.busy) return;
        s.busy = 'db'; refresh();
        try {
          db = await klimatdb.fetchLatest();
          const msg = t('climate.db.fetched', { version: db.version, n: i18n.formatNumber(db.resources.length) });
          shell.log(msg, 'ok'); ui.toast.show(msg, { kind: 'ok' });
        } catch (err) {
          const msg = String((err && err.message) || err);
          shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' });
        }
        s.busy = ''; refresh();
      }
      /** IsExternal from the building's topology: the app's Python reads the walls (it starts now if it is not running). */
      async function deriveExternal(ds) {
        if (s.busy) return;
        s.busy = 'topology'; refresh();
        try {
          const map = await external.derive(ds.id);
          shell.log(t('climate.topology.done', { n: i18n.formatNumber(map.size) }), 'ok');
        } catch (err) {
          const msg = String((err && err.message) || err).trim().split('\n').pop() || '';
          shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' });
        }
        s.busy = ''; refresh();
      }

      /** What the result rests on, in the person's words: what is uncertain, derived, left out or only proposed, and the source. */
      /**
       * What is said over the result: `lead` holds what it is and what the person has to do something about, `how` what it is counted from
       * (folded under Så är det räknat), and `note` all of it, which goes with a dataset made of it.
       */
      function notes(data, decided, rows, extra, site, brief = false) {
        const lead = [extra]; const how = /** @type {any[]} */ ([]);
        const area = declaration.areaOf(site, data.area);
        if (area.value === null) lead.push(t('climate.note.noarea')); else how.push(t('climate.note.area', { area: number(area.value), from: area.text }));
        if (!data.hasFile) lead.push(t('climate.note.nofile'));
        if (data.containers) how.push(t('climate.note.containers', { n: i18n.formatNumber(data.containers) }));
        how.push(standing.text(standing.summary(decided.left, decided.elements)));
        const derived = decided.elements.filter((e) => e.externalFrom).length;
        if (derived) how.push(t('climate.note.derived', { n: i18n.formatNumber(derived) }));
        if (external.note(decided.outside)) lead.push(external.note(decided.outside) + '.');
        const solid = climate.solidOf(rows);
        if (solid) how.push(t('coverage.gross.used', { n: i18n.formatNumber(solid) }));
        const unsure = decided.elements.filter((e) => e.uncertain).length;
        const open = decided.elements.filter((e) => e.category === 'oklar').length;
        if (swedish() && unsure && !open) lead.push(t('climate.note.unsure', { n: i18n.formatNumber(unsure) }));
        else if (swedish() && open) lead.push(t('climate.note.settle', { uncertain: i18n.formatNumber(unsure), undecided: i18n.formatNumber(open) }));
        const layers = rows.filter((r) => r.surface);
        if (swedish() && layers.length) how.push(t('climate.note.surfaces', { out: i18n.formatNumber(layers.filter((r) => r.category === 'ingar_inte').length), unsure: i18n.formatNumber(layers.filter((r) => !r.surface.sure && !r.surface.choice).length) }));
        const missing = rows.filter((r) => !r.basis).length;
        if (missing) lead.push(t('climate.note.missing', { n: i18n.formatNumber(missing) }));
        if (db) {
          const proposed = new Set(rows.filter((r) => r.resource && !r.chosen).map((r) => r.key)).size;
          const whole = new Set(rows.filter((r) => r.undivided).map((r) => r.key)).size;
          if (whole) lead.push(t('climate.note.composite', { n: i18n.formatNumber(whole) }));
          const waiting = new Set(rows.filter((r) => r.asks && !r.specific).map((r) => r.key)).size;
          if (waiting) lead.push(t('climate.note.waiting', { n: i18n.formatNumber(waiting) }));
          if (proposed) how.push(t('climate.note.proposals', { n: i18n.formatNumber(proposed) }));
          if (!brief) how.push(sourceText());
          if (basis && db.left) how.push(wording('left', '', { n: db.left }));
        } else how.push(wording('none', 'climate.note.nodb')); // said beside the button that fetches it, over the result
        if (!brief && swedish()) how.push(t('climate.note.quantities'), t('climate.note.uplift'));
        if (!brief) how.push(choice.basis(choice.figures('climate'), 'climate', t));
        const said = lead.filter(Boolean); const counted = how.filter(Boolean);
        return { lead: said.join(' '), how: counted, note: said.concat(counted).join(' ') };
      }

      /**
       * Draw the chosen view into the result area. @param {any} ds @param {HTMLElement} resultEl
       * @param {{isCurrent: () => boolean, showTable: (out: any) => void, createDataset: (out: any) => void}} hooks the model panel's table and dataset
       */
      async function run(ds, resultEl, hooks) {
        // The area keeps its height while the view is made anew, so that the page stays where the person was (G507). What it holds may reach outside it, as it shrinks to the room there is.
        area = resultEl; const tall = resultEl.scrollHeight; if (tall) resultEl.style.minHeight = tall + 'px';
        try {
          // The cards over the result come in the same turn as the result: a later one pushed what the person was at down the page, and the focus had scrolled to where it stood without them (P-2569).
          const got = await drawView(ds, resultEl, hooks); if (got && hooks.isCurrent()) resultEl.prepend(...got.cards);
        } finally { if (hooks.isCurrent()) { resultEl.style.minHeight = ''; if (wanted) { const to = wanted; wanted = ''; refocus(to, from_); } } }
      }
      /** What stands over the result whichever view is counted from the elements, and what may be wrong in it, made before the view is drawn. @returns {Promise<{cards: HTMLElement[], doubt: any}>} */
      async function overResult(ds, decided, data, rows, site, hooks) {
        // What the browser had for every model is told of whichever view it is, since the figures do not have it (P-2490, P-2510).
        const list = Array.from(new Map(decided.posts.map((/** @type {any} */ p) => [p.key, p])).values()); const guids = decided.elements.map((/** @type {any} */ e) => e.guid).filter(Boolean); const earlier = await climateKept.earlier(ds.id, list.map((/** @type {any} */ m) => m.key), basis, guids);
        const doubt = hooks.isCurrent() ? await doubtOf(ds, data, rows, site) : null; if (!hooks.isCurrent()) return { cards: [], doubt };
        // The tables say it in their note; these views have none.
        const untold = ['declaration', 'life', 'settle'].includes(s.view) ? external.note(decided.outside) : '';
        return { doubt, cards: [untold ? h('p', { class: 'dm-help dm-small', 'data-climate-untold': '', text: untold + '.' }) : null, doubt ? doubtCard.card(ctx, ds, doubt, doubtState, () => { refresh(); refocus('[data-climate-doubt] summary'); }) : null,
          // What is left out since it is not new stands over the result, whichever view has it (P-2483).
          leftOut.card(ctx, ds, decided.left, decided.elements, swedish() ? t('standing.rule.SE') : ''),
          earlier.keys.length || earlier.elements ? sources.earlierCard(ctx, ds, earlier, { materials: list, db, basis, guids }, refresh) : null].filter(Boolean) };
      }
      /** @returns {Promise<any>} climate.decide's with the cards that stand over it when the view is counted from the elements */
      async function drawView(ds, resultEl, hooks) {
        replace(resultEl, h('dm-progress', { indeterminate: true, label: t('climate.loading') }));
        let data; let site; if (!views().includes(s.view)) s.view = views()[0];
        try { await load(ds); data = await dataOf(ds); site = await declaration.site(ds.id, basis); } catch (err) {
          if (!hooks.isCurrent()) return;
          const msg = String((err && err.message) || err);
          replace(resultEl, h('p', { class: 'dm-error dm-small', text: msg }));
          shell.log(msg, 'error');
          return;
        }
        if (!hooks.isCurrent()) return;
        external.watch(ds.id, resultEl, { alive: () => hooks.isCurrent() && resultEl.isConnected, done: () => { if (s.view !== 'form' && s.view !== 'site') refresh(); } });
        const decided = await external.decide(ds.id, data, settled);
        const rows = await turns.through(climate.computeSteps(decided.posts, { db, choices: choices || {}, value: /** @type {any} */ (s.value), specific: declaration.specificOf(data.posts, data.epds, epds || {}, basis), transport: declaration.transportOf(site, db) }));
        if (!hooks.isCurrent()) return;
        if (s.view !== 'form' && s.view !== 'site') { Object.assign(decided, await overResult(ds, decided, data, rows, site, hooks)); if (!hooks.isCurrent()) return; }
        if (s.view === 'materials') {
          materials(ds, resultEl, data, decided, rows, site); return decided;
        }
        if (s.view === 'form') {
          const proposed = await form.proposals(ds.id).catch((err) => { D.log('climate-panel', err); return { place: null, storeys: null }; });
          if (hooks.isCurrent()) formView(ds, resultEl, data, site, rows, proposed);
          return;
        }
        if (s.view === 'site') { siteView(ds, resultEl, data, site); return; }
        if (s.view === 'life') { await D.require('ui/analysis/climate-life-panel').show(ctx, ds, resultEl, { decided, rows, site, area: declaration.areaOf(site, data.area).value, db, standing: { db, choices: choices || {}, settled, value: basis ? 'conservative' : s.value } }, { isCurrent: hooks.isCurrent, refresh, refocus, createDataset: hooks.createDataset }); return decided; }
        if (s.view === 'declaration') {
          const ref = s.against ? (await versionsOf(ds)).find((c) => refKey(c) === s.against) : null;
          let against = null; let failed = '';
          if (ref) try { against = await declaration.against(ds.id, ref, rows, { db, choices: choices || {}, settled, value: s.value }); } catch (err) { failed = String((err && err.message) || err); shell.log(failed, 'error'); }
          const version = await declaration.versionOf(ds.id);
          if (!hooks.isCurrent()) return;
          if (!builders.has(ds.id)) { const own = await declaration.keptBuilder(ds.id); builders.set(ds.id, Object.assign({}, own, { keep: !!own })); }
          if (!hooks.isCurrent()) return;
          const doubt = decided.doubt; built = { doubts: doubt ? doubt.open.length : 0, name: ds.name, version, against, facts: data.facts, elements: decided.elements, left: standing.summary(decided.left, decided.elements), rows, site, model: data.area, db, value: s.value };
          hooks.showTable(Object.assign(declaration.table(declaration.build(built)), { name: `${ds.name}: ${t('climate.view.declaration')}`, note: [t('climate.report.send'), t('climate.report.keep'), choice.basis(choice.figures('climate'), 'climate', t)].join(' '), rules: choice.stamp(['climate']) }));
          if (resultEl.firstElementChild) resultEl.firstElementChild.setAttribute('data-climate-result', s.view);
          if (failed) resultEl.append(h('p', { class: 'dm-error dm-small', role: 'alert', text: failed }));
          resultEl.append(builderCard(ds));
          if (against) resultEl.append(againstCard(ds, against, hooks));
          return decided;
        }
        if (s.view === 'settle') { settle(ds, resultEl, decided, hooks); return decided; }
        const more = { area: declaration.areaOf(site, data.area).value, energy: declaration.energyOf(site, db) };
        let out;
        if (s.view === 'summary' || s.view === 'layers') out = Object.assign(climate.summaryTable(rows, s.view === 'layers' ? 'layer' : 'category', more), notes(data, decided, rows, t(swedish() ? 'climate.note.' + s.view : 'climate.note.plain'), site));
        else out = Object.assign(plain(climate.elementTable(rows)), notes(data, decided, rows, t('climate.note.elements', { n: i18n.formatNumber(rows.length) }), site));
        out.name = `${ds.name}: ${t('climate.view.' + s.view)}`; out.rules = choice.stamp(['climate']);
        hooks.showTable(out);
        const head = resultEl.firstElementChild;
        if (head) head.setAttribute('data-climate-result', s.view);
        return decided;
      }

      /** The table of elements without the declaration's columns where its rules do not hold. @param {{columns: any[], rows: any[][]}} out */
      function plain(out) {
        if (swedish()) return out;
        const keep = out.columns.map((c, i) => i).filter((i) => !DECLARING.includes(out.columns[i].name));
        return { columns: keep.map((i) => out.columns[i]), rows: out.rows.map((r) => keep.map((i) => r[i])) };
      }
      /** The figures beside the other version's, and the quantities that changed (analysis/quantity-diff). */
      function againstCard(ds, against, hooks) {
        const diff = D.require('analysis/quantity-diff'); const name = t('climate.against.title', { name: against.label });
        const list = (x, key) => (x.rows.length ? h('ul', { class: 'dm-stack-xs', ['data-climate-against-' + key]: String(x.rows.length) }, x.rows.slice(0, MOST_LINES).map((r) => h('li', { class: 'dm-small', text: diff.line(r) })),
          x.rows.length > MOST_LINES ? h('li', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(x.rows.length - MOST_LINES) }) }) : null) : h('p', { class: 'dm-help dm-small', text: t('climate.against.same') }));
        return h('div', { class: 'dm-card dm-stack-sm', 'data-climate-against-card': '' }, h('h4', { text: name }), h('p', { class: 'dm-help dm-small', text: t('climate.against.note') + ' ' + t('climate.against.order', { name: against.label }) + (external.note(against.outside) ? ` ${against.label}: ${external.note(against.outside)}.` : '') }),
          h('strong', { class: 'dm-small', text: t('climate.against.figures') }), list(against.figures, 'figures'), h('strong', { class: 'dm-small', text: t('climate.against.quantities') }), list(against.quantities, 'quantities'),
          against.quantities.rows.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('text.create.dataset'), title: t('tip.dataset'), icon: 'table', size: 'sm', 'data-climate-against-save': '', onClick: () => hooks.createDataset(Object.assign({ name: `${ds.name}: ${name}` }, against.quantities)) })) : null);
      }

      /** The materials, each with its quantity and a choice of resource: the proposals first, then every resource that fits. */
      function materials(ds, resultEl, data, decided, rows, site) {
        const kept = epds || {}; const inModel = declaration.modelList(rows, data.epds, kept);
        /** Why the material's own EPD does not count, on the first row that says so; '' when it counts. */
        const whyOf = (key) => { const mine = rows.filter((r) => r.key === key && r.epd && r.epd.from === 'person'); return mine.some((r) => r.specific) ? '' : (mine[0] || {}).epdReason || ''; };
        const state = (reason) => h('dm-badge', { kind: reason ? 'warn' : 'ok', text: t(reason ? 'climate.epd.why.' + reason : 'climate.epd.counts'), 'data-climate-epd-state': reason || 'ok' });
        /** @type {Map<string, any[]>} */ const rowsBy = new Map(); for (const r of rows) { const of = rowsBy.get(r.key); if (of) of.push(r); else rowsBy.set(r.key, [r]); }
        const list = climate.materialsOf(decided.posts); const ways = transport.byMaterial(rows);
        const resources = db ? db.resources : [];
        const picked = climate.resolve(list, db, choices || {});
        const amount = (m) => (m.kinds.includes('volume') ? number(m.volume, 2) + '\u00a0m³' : m.kinds.includes('area') ? number(m.area, 1) + '\u00a0m²' : m.kinds.includes('mass') ? number(m.mass, 0) + '\u00a0kg' : m.kinds.includes('length') ? number(m.length, 1) + ' m' : m.kinds.includes('pieces') ? number(m.pieces, 0) + ' ' + t('impact.unit.st') : t('climate.source.none'));
        /** Whether the project's transport of a material counts in A4, and what it gives. */
        const wayState = (m) => {
          const x = ways.get(m.key);
          if (!site.transports[m.key] || !x) return null;
          return h('dm-badge', { kind: x.reason ? 'warn' : 'ok', text: x.reason ? t('climate.transport.why.' + x.reason) : t('climate.transport.badge', { value: number(x.a4) }), 'data-climate-transport-state': x.reason || 'ok' });
        };
        /** A layer of several materials (G640), of which the resource is only a part: the person says how much, and nothing is made up. */
        const layered = (m) => composite.named(m.name || m.label) && m.kinds.includes('volume');
        const mixedBadge = (m) => { const share = composite.shareOf(choices, m.key); return h('dm-badge', { kind: share === null ? 'warn' : 'ok', 'data-climate-composite-state': share === null ? 'whole' : 'share', title: t('climate.composite.tip'),
          text: share === null ? t('climate.composite') : t(composite.restOf(choices, m.key) ? 'climate.composite.both' : 'climate.composite.counted', { part: number(m.volume * share, 2), rest: number(m.volume * (1 - share), 2) }) }); };
        const shareField = (m) => { const share = composite.shareOf(choices, m.key); const el = /** @type {any} */ (h('dm-input', { label: t('climate.composite.share'), inputmode: 'decimal', 'data-climate-share': m.key })); el.value = share === null ? '' : number(share * 100, 1);
          el.addEventListener('change', () => { const v = composite.read(el.value); if (Number.isNaN(v)) { el.error = t('climate.composite.err'); return; } el.error = ''; choose(ds, { [composite.keyOf(m.key)]: v }); }); return el; };
        /** Insulation declared by its resistance: the class in the product's name gives its λ, and without one the person does. */
        const lambdaBadge = (r) => (r && (r.unit === 'R1' || r.lambda) ? h('dm-badge', { kind: r.lambda ? 'ok' : 'warn', 'data-climate-lambda-state': r.lambda ? 'ok' : 'missing', text: r.lambda ? t('climate.br18.lambda.is', { value: number(r.lambda, 3) }) : t('climate.br18.lambda.missing') }) : null);
        const lambdaField = (r) => { if (!r || !r.ask) return null; const el = /** @type {any} */ (h('dm-input', { label: t('climate.br18.lambda'), inputmode: 'decimal', 'data-climate-lambda': r.id })); el.value = r.lambda ? number(r.lambda, 3) : '';
          el.addEventListener('change', async () => { const typed = String(el.value || '').trim().replace(',', '.'); const v = typed ? Number(typed) : null; if (v !== null && !source.of('br18').lambdaOk(v)) { el.error = t('climate.br18.lambda.err'); return; } el.error = ''; await source.of('br18').setLambda(r.code, v); refresh(); refocus(`[data-climate-lambda="${CSS.escape(r.id)}"]`); }); return el; };
        /** What a proposal or a choice still lacks: the concrete's strength class, or how many storeys, kW or kWh each piece has (P-2240). */
        const askBadge = (m, pick) => { const why = pick.asks || (pick.resource && pick.resource.asks && composite.timesOf(choices, m.key) === null ? pick.resource.asks : ''); return why ? h('dm-badge', { kind: 'warn', 'data-climate-asks': why, text: t('climate.br18.asks.missing.' + why + (pick.byGrade ? '.some' : '')), title: why === 'grade' ? t('climate.br18.asks.grade.tip') : null }) : null; };
        /** Where the strength class came from, when the elements say it themselves (P-2246). */
        const gradeBadge = (pick) => (pick.byGrade ? h('dm-badge', { kind: 'ok', 'data-climate-grade': Array.from(pick.byGrade.keys()).join(','), text: t('climate.br18.grade.from', { list: Array.from(pick.byGrade.keys()).join(', ') }), title: t('climate.br18.grade.tip') }) : null);
        const timesField = (m, r) => { if (!r || !r.asks) return null; const now = composite.timesOf(choices, m.key); const el = /** @type {any} */ (h('dm-input', { label: t('climate.br18.asks.' + r.asks), inputmode: 'decimal', 'data-climate-times': m.key })); el.value = now === null ? '' : String(now).replace('.', i18n.formatNumber(1.5).charAt(1));
          el.addEventListener('change', async () => { const typed = String(el.value || '').replace(/[\s\u00a0]/g, '').replace(',', '.'); const v = typed ? Number(typed) : null; if (v !== null && !(v > 0 && Number.isFinite(v))) { el.error = t('climate.br18.asks.err'); return; } el.error = ''; await choose(ds, { [composite.timesKeyOf(m.key)]: v }); refocus(`[data-climate-times="${CSS.escape(m.key)}"]`); }); return el; };
        /** The resource the person says that the rest is, or null (P-2199, P-2231). */
        const restPick = (m) => { const share = composite.shareOf(choices, m.key); return share === null || share >= 1 ? null : resources.find((r) => r.id === composite.restOf(choices, m.key)) || null; };
        /** The dialog of a material's own transport, or of what the rest of its layer is. */
        const wayButton = (m, r) => ui.button({ label: t(m.rest ? 'climate.transport.rest' : 'climate.transport'), icon: 'route', size: 'sm', variant: 'ghost', title: t('climate.transport.tip'), 'data-climate-transport': m.key, onClick: () => openTransport(ds, m, r, site) });
        /** What the rest of the layer is (P-2199), once the share is given: nothing until the person says. */
        const restField = (m) => { const share = composite.shareOf(choices, m.key); if (share === null || share >= 1) return null;
          const key = composite.restKeyOf(m.key); const fits = resources.filter((r) => climate.compatible(r, ['volume'])); const first = climate.suggest('isolering insulation', fits, ['volume'], 5, 'insulation'); const ids = new Set(first.map((r) => r.id));
          const opts = [{ value: '', label: t('climate.composite.rest.none') }].concat(first.map((r) => ({ value: r.id, label: r.name, group: t('climate.resource.proposals') })), fits.filter((r) => !ids.has(r.id)).map((r) => ({ value: r.id, label: r.name, group: r.category || t('climate.resource.other') })));
          const now = composite.restOf(choices, m.key);
          return basic.select(t('climate.composite.rest'), opts, fits.some((r) => r.id === now) ? now : '', (v) => choose(ds, { [key]: v || null }, key), { title: t('climate.composite.rest.tip'), 'data-climate-material': key, inline: true }); };
        const lines = list.map((m) => {
          const pick = picked.get(m.key) || { resource: null, chosen: false };
          const text = h('span', { text: [m.label, m.category, t('climate.material.elements', { n: i18n.formatNumber(m.elements) }), amount(m)].filter(Boolean).join(' · ') });
          const epd = kept[m.key];
          const epdButton = ui.button({ label: epd ? declaration.epdName(epd.number) : t('climate.epd'), icon: 'file-text', size: 'sm', variant: 'ghost', title: t('climate.epd.tip'), 'data-climate-epd': m.key, onClick: () => openEpd(ds, m.key, m.label, null) });
          const epdState = epd ? state(whyOf(m.key)) : null;
          // What counts stands under the material's name, so that a material with both an EPD and a transport keeps one row of controls.
          const way = db ? wayState(m) : null; const mixed = !!db && layered(m) && !!pick.resource && !(epd && !whyOf(m.key));
          const other = mixed ? restPick(m) : null; const rest = other ? { key: composite.restKeyOf(m.key), label: t('climate.composite.rest.of', { name: m.label }), rest: true } : null; const own = other && (!pick.resource || other.id !== pick.resource.id) ? other : null; const restWay = rest ? wayState(rest) : null;
          const asked = epd && !whyOf(m.key) ? null : askBadge(m, pick); const graded = epd && !whyOf(m.key) ? null : gradeBadge(pick);
          const said = h('div', { class: 'dm-grow dm-stack-xs' }, text, sources.line(rowsBy.get(m.key) || [], db, basis), epdState || way || mixed || asked || graded || lambdaBadge(pick.resource) ? h('div', { class: 'dm-row-wrap' }, graded, asked, lambdaBadge(pick.resource), mixed ? mixedBadge(m) : null, lambdaBadge(own), epdState, way, restWay) : null);
          if (!db) return h('div', { class: 'dm-row-wrap dm-state-row', 'data-climate-material-row': m.key }, said, epdButton);
          const proposals = climate.suggest(m.name, resources, m.kinds, 5, m.category, m.uses);
          const ids = new Set(proposals.map((r) => r.id));
          // Several classes in one material: each element has the row of its own, which stands as a choice of its own.
          const several = pick.byGrade && !pick.resource;
          const opts = (several ? [{ value: OWN_GRADE, label: t('climate.br18.grade.each') }] : []).concat([{ value: '', label: t('climate.resource.none') }])
            .concat(proposals.map((r) => ({ value: r.id, label: r.name, group: t('climate.resource.proposals') })))
            .concat(resources.filter((r) => !ids.has(r.id) && climate.compatible(r, m.kinds)).map((r) => ({ value: r.id, label: r.name, group: r.category || t('climate.resource.other') })));
          const sel = basic.select('', opts, several ? OWN_GRADE : pick.resource ? pick.resource.id : '', (v) => choose(ds, { [m.key]: v === OWN_GRADE ? null : v, [composite.timesKeyOf(m.key)]: null }, m.key), { 'aria-label': t('climate.resource', { name: m.label }), 'data-climate-material': m.key, inline: true });
          return h('div', { class: 'dm-row-wrap dm-state-row', 'data-climate-material-row': m.key }, said, mixed ? shareField(m) : null, mixed ? restField(m) : null, lambdaField(own), lambdaField(pick.resource), timesField(m, pick.resource), sel,
            (pick.resource || several) && !pick.chosen ? h('dm-badge', { text: t('climate.choice.proposal'), title: wording('proposal.hint', 'climate.choice.proposal.hint') }) : null, epdButton, pick.resource || several || site.transports[m.key] ? wayButton(m, pick.resource) : null, rest ? wayButton(rest, other) : null);
        });
        // A class the elements say is this model's, and is not kept for the material in every model.
        const open = list.filter((m) => { const p = picked.get(m.key); return p && p.resource && !p.chosen && !p.byGrade && !(layered(m) && composite.shareOf(choices, m.key) === null); });
        const told = notes(data, decided, rows, db ? wording('materials', 'climate.note.materials') : '', site, true);
        const head = h('div', { class: 'dm-row-wrap', 'data-climate-result': 'materials' },
          h('span', { class: 'dm-help dm-grow', text: told.lead }),
          db ? ui.button({ label: t('climate.accept'), icon: 'check', size: 'sm', title: t('climate.accept.hint'), disabled: !open.length, 'data-climate-accept': '', onClick: () => choose(ds, Object.fromEntries(open.map((m) => [m.key, picked.get(m.key).resource.id]))) }) : null);
        const found = inModel.length ? h('div', { class: 'dm-stack-sm', 'data-climate-model-epds': String(inModel.length) }, h('h4', { text: t('impact.epd') }), h('p', { class: 'dm-help dm-small', text: t('climate.epd.model.help') }),
          inModel.map((g) => h('div', { class: 'dm-row-wrap dm-state-row' },
            h('div', { class: 'dm-grow dm-stack-xs' }, h('span', { text: [declaration.epdName(g.epd.source), g.epd.perUnit !== null ? t('impact.epd.per', { value: number(g.epd.perUnit, 4), unit: g.epd.unitId ? t('impact.unit.' + g.epd.unitId) : g.epd.unit || '–' }) : '', t('climate.material.elements', { n: i18n.formatNumber(g.elements) }), g.several ? t('climate.epd.several', { n: i18n.formatNumber(g.several) }) : ''].filter(Boolean).join(' · ') }), h('div', { class: 'dm-row-wrap' }, state(g.reason))),
            ui.button({ label: t('climate.epd.judge'), icon: 'check', size: 'sm', title: t('climate.epd.judge.tip'), 'data-climate-epd-model': g.key, onClick: () => openEpd(ds, g.key, g.epd.source, g) })))) : null;
        const how = told.how.length ? h('details', { class: 'dm-more', 'data-climate-how': '' }, h('summary', { text: t('banalys.sun.how') }), ...told.how.map((/** @type {string} */ line) => h('p', { class: 'dm-help dm-small', text: line }))) : null;
        replace(resultEl, head, how, found, h('div', { class: 'dm-stack-sm' }, found ? h('h4', { text: t('climate.col.material') }) : null, lines.length ? lines : [h('p', { class: 'dm-help', text: t('climate.material.none') })]));
      }
      /** Keep the person's choices of resource and draw again, with the focus back on the select that changed. */
      async function choose(ds, picks, focusKey) {
        // The same step as the command change_climate_data, so that undo takes it back (P-2911).
        await figures.choose(ds.id, { basis, db, choices, posts: (await external.decide(ds.id, await dataOf(ds), settled)).posts }, picks);
        choices = await climate.choices(ds.id, basis);
        refresh();
        if (focusKey) refocus(`[data-climate-material="${CSS.escape(focusKey)}"]`);
        // The way back is said here: the choice is a step of the model, and its Ångra stands in Bearbeta.
        const recipes = D.require('data/recipes'); const mark = recipes.undoMark(ds.id); const said = t('climate.chosen', { n: Math.max(1, Object.values(picks).filter((v) => v !== null).length) });
        ui.toast.show(said, { kind: 'ok', timeout: 10000, action: { label: t('common.undo'), onClick: async () => {
          if (recipes.undoMark(ds.id) !== mark) { ui.toast.show(t('sql.undo.later'), { kind: 'info' }); return; }
          await recipes.undo(ds.id); choices = await climate.choices(ds.id, basis); shell.log(t('regex.undone'), 'ok'); refresh();
        } } });
      }
      /**
       * The dialog of an EPD: for a material its number, value and unit too; for one the model holds only what the person says of it.
       * @param {any} ds @param {string} key @param {string} label @param {any} own modelList's entry, or null for a material's
       */
      async function openEpd(ds, key, label, own) {
        const had = (epds || {})[key] || null; const now = had || {};
        const field = (id, value, more) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('climate.epd.' + id), 'data-epd': id }, more || {}))); el.value = value === null || value === undefined ? '' : String(value); return el; };
        const pick = (id, options, value) => { const el = /** @type {any} */ (h('dm-select', { label: t('climate.epd.' + id), 'data-epd': id })); el.options = options; el.value = value; return el; };
        const box = (id, on) => { const el = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-epd': id })); el.checked = !!on; return { el, row: h('label', { class: 'dm-check' }, el, h('span', { text: t('climate.epd.' + id) })) }; };
        const f = { number: own ? null : field('number', now.number), value: own ? null : field('value', now.perUnit, { inputmode: 'decimal' }), unit: own ? null : pick('unit', EPD_UNITS.map((u) => ({ value: u, label: t('impact.unit.' + u) })), now.unitId || 'kg'),
          indicator: pick('indicator', [{ value: '', label: t('climate.epd.indicator.choose') }].concat(declaration.INDICATORS.map((x) => ({ value: x, label: x }))), now.indicator || ''), reviewed: box('reviewed', now.reviewed), waste: box('waste', now.waste) };
        const wrong = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-epd-error': '' });
        const values = () => Object.assign({ indicator: String(f.indicator.value || ''), reviewed: f.reviewed.el.checked, waste: f.waste.el.checked }, now.generic ? { generic: true, margin: now.margin || 0 } : {},
          own ? {} : { number: String(f.number.value || '').trim(), perUnit: String(f.value.value || '').trim() ? Number(String(f.value.value).trim().replace(',', '.')) : NaN, unitId: String(f.unit.value) });
        const actions = /** @type {any[]} */ ([{ label: t('common.cancel'), value: false }]);
        if (had) actions.push({ label: t('climate.epd.remove'), value: 'remove' });
        actions.push({ label: t('common.save'), variant: 'primary', primary: true, value: true,
          check: () => { const v = /** @type {any} */ (values()); const bad = own ? '' : !v.number ? 'number' : !Number.isFinite(v.perUnit) ? 'value' : ''; wrong.hidden = !bad; wrong.textContent = bad ? t('climate.epd.err.' + bad) : ''; return !bad; } });
        const got = await ui.dialog.open({ title: own ? t('climate.epd.title.model', { name: declaration.epdName(label) }) : t('climate.epd.title', { name: label }), size: 'md', body: h('div', { class: 'dm-stack', 'data-epd-dialog': '' }, h('p', { class: 'dm-help', text: t(basis ? `climate.${basis}.epd.help` : 'climate.epd.help') }),
          own ? null : h('div', { class: 'dm-form-grid' }, f.number, f.value, f.unit), f.indicator, f.reviewed.row, f.waste.row, h('p', { class: 'dm-help dm-small', text: t('climate.epd.waste.help') }), wrong), actions });
        if (got !== true && got !== 'remove') return;
        epds = await declaration.setEpd(ds.id, key, got === true ? values() : null);
        refresh();
        refocus(`[data-climate-epd${own ? '-model' : ''}="${CSS.escape(key)}"]`);
      }

      /**
       * The dialog of the project's transport of a material (analysis/climate-transport): the legs, from the database's own on, or the
       * fuel used. @param {any} ds @param {any} m a material @param {any} resource its product in the database @param {any} site
       */
      async function openTransport(ds, m, resource, site) {
        const had = site.transports[m.key] || null; const now = JSON.parse(JSON.stringify(had || transport.start(resource))); if (!had && basis) now.way = 'fuel';
        if (!now.legs.length) now.legs = transport.start(resource).legs;
        const fuels = ((db && db.energy) || []).map((r) => ({ value: r.id, label: r.name })); const cars = transport.vehicles(db);
        const read = (el) => { const v = String(el.value === null || el.value === undefined ? '' : el.value).trim().replace(',', '.'); const n = v ? Number(v) : NaN; return Number.isFinite(n) && n > 0 ? n : null; };
        const field = (id, value, put) => { const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: 'any', label: t('climate.transport.' + id), 'data-transport': id })); el.value = value === null ? '' : String(value); el.addEventListener('change', () => { put(read(el)); told(); }); return el; };
        const fuelPick = (value, put, id) => basic.select(t('climate.transport.fuel'), [{ value: '', label: t('climate.epd.indicator.choose') }].concat(fuels), value, (v) => { put(v); told(); }, { 'data-transport': id });
        const sum = h('p', { class: 'dm-small', 'data-transport-sum': '', 'aria-live': 'polite' }); const body = h('div', { class: 'dm-stack-sm' });
        const wrong = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-transport-error': '' });
        const told = () => {
          const per = now.way === 'distance' ? transport.perKg(now, db) : null; const all = now.way === 'fuel' ? transport.ofFuel(now, db) : null;
          sum.textContent = per !== null ? t('climate.transport.perkg', { value: i18n.formatNumber(per, { maximumFractionDigits: 4 }), generic: resource && resource.unit === 'kg' && resource.a4 !== null ? i18n.formatNumber(resource.a4, { maximumFractionDigits: 4 }) : '–' }) : all !== null ? t('climate.transport.all', { value: number(all) }) : t('climate.transport.notyet');
          if (transport.whole(now, db)) wrong.hidden = true;
        };
        const draw = () => {
          if (now.way === 'fuel') {
            const units = () => declaration.energyUnits(transport.energyResource(db, now.fuel));
            replace(body, h('p', { class: 'dm-help dm-small', text: t('climate.transport.fuel.help') }), h('div', { class: 'dm-form-grid' },
              fuelPick(now.fuel, (v) => { now.fuel = v; const u = units(); if (!u.includes(now.unit)) now.unit = u[2] || u[0] || ''; draw(); }, 'fuel'), field('amount', now.amount, (v) => { now.amount = v; }),
              // The units are the fuel's own: none to choose before it is.
              units().length ? basic.select(t('climate.col.enhet'), units().map((u) => ({ value: u, label: u })), now.unit, (v) => { now.unit = v; told(); }, { 'data-transport': 'unit' }) : null));
          } else {
            replace(body, h('p', { class: 'dm-help dm-small', text: t('climate.transport.distance.help') }), now.legs.map((l, i) => {
              const at = cars.findIndex((c) => c.vehicle === l.vehicle && c.perTkm === l.perTkm);
              return h('fieldset', { class: 'dm-stack-sm', 'data-transport-leg': String(i) }, h('legend', { class: 'dm-small', text: t('climate.transport.leg', { n: i + 1 }) }),
                // The vehicle has the whole width: its names are long.
                basic.select(t('climate.transport.vehicle'), [{ value: '', label: t('climate.transport.vehicle.own') }].concat(cars.map((c, k) => ({ value: String(k), label: `${c.vehicle} (${number(c.perTkm, 2)})` }))), at < 0 ? '' : String(at), (v) => { const c = v === '' ? null : cars[Number(v)]; if (c) { l.vehicle = c.vehicle; l.perTkm = c.perTkm; if (!l.fuel) l.fuel = c.fuel; } else l.vehicle = ''; draw(); }, { 'data-transport': 'vehicle' }), h('div', { class: 'dm-form-grid' }, field('km', l.km, (v) => { l.km = v; }),
                field('per', l.perTkm, (v) => { if (v !== l.perTkm) { l.perTkm = v; l.vehicle = ''; draw(); } }), fuelPick(l.fuel, (v) => { l.fuel = v; }, 'legfuel')),
                now.legs.length > 1 ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.transport.leg.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('climate.transport.leg.remove'), onClick: () => { now.legs.splice(i, 1); draw(); } })) : null);
            }), h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.transport.leg.add'), icon: 'plus', size: 'sm', title: t('climate.transport.leg.add.tip'), 'data-transport-add': '', onClick: () => { now.legs.push({ km: null, perTkm: null, fuel: '', vehicle: '' }); draw(); } })));
          }
          told();
        };
        const way = basic.select(t('climate.transport.way'), transport.WAYS.map((w) => ({ value: w, label: t('climate.transport.way.' + w) })), now.way, (v) => { now.way = v; draw(); }, { 'data-transport': 'way' });
        const actions = /** @type {any[]} */ ([{ label: t('common.cancel'), value: false }]);
        if (had) actions.push({ label: t('climate.transport.generic'), value: 'remove' });
        actions.push({ label: t('common.save'), variant: 'primary', primary: true, value: true, check: () => { const ok = transport.whole(now, db); wrong.hidden = ok; wrong.textContent = ok ? '' : t('climate.transport.err'); return ok; } });
        draw();
        const got = await ui.dialog.open({ title: t('climate.transport.title', { name: m.label }), size: 'md', body: h('div', { class: 'dm-stack', 'data-transport-dialog': '' }, h('p', { class: 'dm-help', text: wording('transport.help', 'climate.transport.help') }),
          cars.length ? null : h('p', { class: 'dm-warn dm-small', text: wording('transport', 'climate.transport.olddb') }), way, body, sum, wrong), actions });
        if (got !== true && got !== 'remove') return;
        const all = Object.assign({}, site.transports);
        if (got === true) all[m.key] = now; else delete all[m.key];
        await declaration.setSite(ds.id, { transports: all }, basis);
        refresh();
        refocus(`[data-climate-transport="${CSS.escape(m.key)}"]`);
      }

      /** The gross floor area the figures are divided by, and the energy and fuel of the building site. */
      function siteView(ds, resultEl, data, site) {
        const keep = async (patch, focus) => { await declaration.setSite(ds.id, patch, basis); refresh(); if (focus) refocus(focus); };
        const amountOf = (el) => { const v = String(el.value === null || el.value === undefined ? '' : el.value).trim().replace(',', '.'); const n = v ? Number(v) : NaN; return Number.isFinite(n) && n >= 0 ? n : null; };
        const area = declaration.areaOf(site, data.area); const m = data.area;
        const own = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '0.1', label: t('climate.area.own'), help: t('climate.area.own.help'), 'data-climate-area': '' }));
        own.value = site.area === null ? '' : String(site.area);
        own.addEventListener('change', () => keep({ area: amountOf(own) || null, areaFrom: 'person' }, '[data-climate-area]'));
        const mine = measured && measured.key === keyOf(ds) ? measured : null;
        const take = (value, from, id) => ui.button({ label: t('climate.area.take', { value: number(value) }), icon: 'check', size: 'sm', title: t('climate.area.take.tip'), 'data-climate-area-take': id, onClick: () => keep({ area: value, areaFrom: from }, '[data-climate-area]') });
        const areaCard = h('div', { class: 'dm-card dm-stack-sm' }, h('h4', { text: t('climate.area') }),
          h('p', { 'data-climate-area-now': area.value === null ? '' : String(area.value), text: area.value === null ? t('climate.area.nofigure.here') : `${number(area.value)} m². ${area.text}` }),
          m.value !== null && site.area !== null ? h('p', { class: 'dm-help dm-small', text: t('climate.area.model', { value: number(m.value), from: t('climate.area.from.' + m.from) }) }) : null,
          m.partial !== null ? h('div', { class: 'dm-row-wrap', 'data-climate-area-partial': '' }, h('span', { class: 'dm-warn dm-small dm-grow', text: t('climate.area.partial', { value: number(m.partial), list: m.missing.join(', ') }) }), take(m.partial, 'person', 'partial')) : null,
          own,
          mine ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small dm-grow', text: mine.bta === null ? t('climate.area.measure.none') : t('climate.area.measure.done', { value: number(mine.bta) }) + (mine.empty.length ? ' ' + t('climate.area.measure.empty', { list: mine.empty.join(', ') }) : '') }), mine.bta !== null ? take(mine.bta, 'measured', 'measured') : null)
            : data.hasFile ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.area.measure'), icon: 'ruler', size: 'sm', loading: s.busy === 'area', title: t('climate.area.measure.tip'), 'data-climate-area-measure': '', onClick: () => measureArea(ds) })) : null);
        const list = (db && db.energy) || []; const counted = declaration.energyOf(site, db);
        const change = (i, patch, focus) => keep({ energy: site.energy.map((e, k) => (k === i ? Object.assign({}, e, patch) : e)) }, focus);
        const lines = counted.rows.map((row, i) => {
          const at = (what) => `[data-climate-energy="${i}"] [data-energy="${what}"]`;
          const amount = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: 'any', label: t('climate.col.mangd'), 'data-energy': 'amount' }));
          amount.value = row.amount === null ? '' : String(row.amount);
          amount.addEventListener('change', () => change(i, { amount: amountOf(amount) }, at('amount')));
          return h('div', { class: 'dm-row-end', 'data-climate-energy': String(i) },
            basic.select(t('climate.energy.resource'), list.map((r) => ({ value: r.id, label: r.name })), row.id, (v) => { const r = list.find((x) => x.id === v); change(i, { resource: v, unit: declaration.energyUnits(r).includes(row.unit) ? row.unit : r.unit }, at('resource')); }, { 'data-energy': 'resource' }),
            amount, basic.select(t('climate.col.enhet'), declaration.energyUnits(row.resource).map((u) => ({ value: u, label: u })), row.unit, (v) => change(i, { unit: v }, at('unit')), { 'data-energy': 'unit' }),
            h('span', { class: 'dm-grow', 'data-climate-energy-gwp': row.gwp === null ? '' : String(climate.round(row.gwp, 3)), text: row.gwp === null ? t('climate.energy.uncounted') : t('impact.co2', { value: number(row.gwp) }) }),
            ui.button({ label: t('climate.energy.remove'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('climate.energy.remove'), 'data-energy': 'remove', onClick: () => keep({ energy: site.energy.filter((_e, k) => k !== i) }, '[data-climate-energy-add]') }));
        });
        const energyCard = h('div', { class: 'dm-card dm-stack-sm' }, h('h4', { text: t('climate.energy') }), h('p', { class: 'dm-help dm-small', text: t('climate.energy.help') }), lines,
          lines.length ? h('p', { 'data-climate-energy-total': '', text: t('climate.energy.total', { value: number(counted.total) }) }) : null,
          list.length ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('climate.energy.add'), icon: 'plus', size: 'sm', title: t('climate.energy.add.tip'), 'data-climate-energy-add': '', onClick: () => keep({ energy: site.energy.concat([{ resource: list[0].id, amount: null, unit: list[0].unit }]) }, `[data-climate-energy="${site.energy.length}"] [data-energy="resource"]`) }))
            : h('p', { class: 'dm-warn dm-small', 'data-climate-energy-nodb': '', text: wording('noenergy', db ? 'climate.open.olddb' : 'climate.open.nodb') }));
        replace(resultEl, h('div', { class: 'dm-stack', 'data-climate-result': 'site' }, areaCard, energyCard));
      }
      /**
       * What Boverket's form asks for beside the figures (analysis/climate-form). Each field is kept when it is left, and only the
       * figures are drawn again, so that the person can go on from field to field; the model's own statements are taken on a button.
       */
      function formView(ds, resultEl, data, site, rows, proposed) {
        const now = Object.assign({}, site.form); const inputs = {};
        const area = declaration.areaOf(site, data.area).value; const energy = declaration.energyOf(site, db);
        const counted = rows.filter((r) => climate.DECLARED.includes(r.category));
        const out = h('div', { class: 'dm-stack-sm', 'data-climate-form-figures': '', 'aria-live': 'polite' });
        const draw = () => {
          const figures = form.figures({ rows: counted, energy: energy.counted ? energy.total : null, area, entered: now });
          const groups = form.lines({ property: data.facts.property, area, entered: now, figures }).filter((g) => g.id === 'weight' || g.id === 'impact');
          const wrong = now.coverage !== null && figures.coverage === null;
          coverage.error = wrong ? t('climate.open.coveragebad') : '';
          replace(out, groups.map((g) => [h('strong', { class: 'dm-small', text: g.label }), h('ul', { class: 'dm-stack-xs' }, g.lines.map((x) => h('li', { class: 'dm-small', 'data-form-line': x.id, 'data-value': x.value === null ? '' : String(x.value),
            text: `${x.label}: ${x.value === null ? x.text : `${number(x.value)} ${x.unit}`.trim()}` })))]));
        };
        const keep = async (patch) => {
          Object.assign(now, form.clean(Object.assign({}, now, patch))); draw();
          try { await declaration.setSite(ds.id, { form: Object.assign({}, now) }); } catch (err) { const msg = String((err && err.message) || err); shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' }); }
        };
        const input = (id, more) => {
          const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('climate.form.' + id), 'data-climate-form': id }, more || {})));
          el.value = now[id] === null ? '' : String(now[id]); inputs[id] = el;
          return el;
        };
        const text = (id) => { const el = input(id); el.addEventListener('change', () => keep({ [id]: String(el.value || '') })); return el; };
        const count = (id, unit, more) => {
          const el = input(id, Object.assign({ type: 'number', min: '0', step: '1', label: t('climate.form.' + id) + (unit ? ` (${unit})` : '') }, more || {}));
          el.addEventListener('change', () => { const v = String(el.value === null || el.value === undefined ? '' : el.value).trim(); const n = v ? Number(v.replace(',', '.')) : NaN; void keep({ [id]: Number.isFinite(n) ? n : null }); el.value = now[id] === null ? '' : String(now[id]); });
          return el;
        };
        const take = (id, label, patch) => ui.button({ label, icon: 'check', size: 'sm', title: t('climate.form.take.tip'), 'data-climate-form-take': id, onClick: () => { void keep(patch); for (const k of Object.keys(patch)) inputs[k].value = String(patch[k]); } });
        const coverage = count('coverage', '%', { min: String(form.COVERAGE[0]), max: String(form.COVERAGE[1]), help: t('climate.form.coverage.help') });
        const uses = h('fieldset', { class: 'dm-stack-xs' }, h('legend', { class: 'dm-small', text: t('climate.form.uses') }), h('div', { class: 'dm-form-grid' }, form.USES.map((u) => {
          const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-climate-use': u })); box.checked = now.uses.includes(u);
          box.addEventListener('change', () => { void keep({ uses: box.checked ? now.uses.concat([u]) : now.uses.filter((x) => x !== u) }); drawAreas(); });
          return h('label', { class: 'dm-check' }, box, h('span', { text: t('climate.use.' + u) }));
        })));
        // Boverket's file has the gross area of each use, which only the person knows when there are several (P-2544).
        const useAreas = h('div', { class: 'dm-stack-xs', 'data-climate-use-areas': '' }); const sumLine = h('p', { class: 'dm-help dm-small', 'aria-live': 'polite', 'data-climate-use-sum': '' });
        const tellSum = () => { const given = now.uses.map((u) => now.areas[u]).filter((v) => v !== undefined); const sum = given.reduce((a, v) => a + v, 0);
          const off = given.length === now.uses.length && area !== null && sum !== Math.round(area); sumLine.className = (off ? 'dm-warn' : 'dm-help') + ' dm-small'; sumLine.textContent = off ? t('climate.form.usearea.sum', { sum: number(sum), area: number(Math.round(area)) }) : t('climate.form.usearea.help'); };
        const drawAreas = () => { if (now.uses.length < 2) { replace(useAreas); return; }
          replace(useAreas, h('div', { class: 'dm-form-grid' }, now.uses.map((u) => { const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '1', label: t('climate.form.usearea', { use: t('climate.use.' + u) }) + ' (m² BTA)', 'data-climate-use-area': u })); el.value = now.areas[u] === undefined ? '' : String(now.areas[u]);
            el.addEventListener('change', () => { const v = String(el.value === null || el.value === undefined ? '' : el.value).trim().replace(',', '.'); const all = Object.assign({}, now.areas); if (v && Number.isFinite(Number(v))) all[u] = Number(v); else delete all[u]; void keep({ areas: all }); el.value = now.areas[u] === undefined ? '' : String(now.areas[u]); tellSum(); }); return el; })), sumLine); tellSum(); };
        const place = proposed.place; const levels = proposed.storeys;
        const card = (title, ...children) => h('div', { class: 'dm-card dm-stack-sm' }, h('h4', { text: title }), children);
        const building = card(t('climate.form.group.building'), h('p', { class: 'dm-help dm-small', text: t('climate.form.help') }),
          h('div', { class: 'dm-form-grid' }, text('municipality'), form.NUMBERS.slice(0, 2).map(([id, unit]) => count(id, unit))),
          place ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small dm-grow', text: t('climate.form.place', { north: number(place.north), east: number(place.east) }) }), take('place', t('climate.form.take.place'), place)) : null,
          uses, useAreas, h('div', { class: 'dm-form-grid' }, form.NUMBERS.slice(2).map(([id, unit]) => count(id, unit))),
          levels ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-small dm-grow', text: t('climate.form.levels', { above: number(levels.storeys), below: number(levels.basements) }) }), take('levels', t('climate.form.take.levels'), levels)) : null,
          text('other'));
        const impact = card(t('climate.form.coverage'), h('div', { class: 'dm-form-grid' }, coverage, text('how')), h('p', { class: 'dm-help dm-small', text: t('climate.form.coverage.why') }), out);
        draw(); drawAreas();
        replace(resultEl, h('div', { class: 'dm-stack', 'data-climate-result': 'form' }, building, impact));
      }
      /** The gross area measured on the geometry (analysis/area-measure), shown for the person to take. */
      async function measureArea(ds) {
        if (s.busy) return;
        s.busy = 'area'; refresh();
        try { const got = await D.require('analysis/area-measure').measure(ds.id, { gross: true }); measured = { key: keyOf(ds), bta: got.bta, empty: got.empty }; } catch (err) {
          const msg = String((err && err.message) || err);
          shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' });
        }
        s.busy = ''; refresh();
      }
      /** The builder's number, name and address for the report (lag 2021:787, 7 §): in memory, and with the model only when ticked. */
      function builderCard(ds) {
        const b = builders.get(ds.id);
        const store = async () => { try { await declaration.keepBuilder(ds.id, b.keep ? b : null); } catch (err) { const msg = String((err && err.message) || err); shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' }); } };
        const inputs = declaration.BUILDER.map((k) => {
          const el = /** @type {any} */ (h('dm-input', { label: t('climate.builder.' + k), autocomplete: 'off', 'data-climate-builder': k }));
          el.value = b[k] || '';
          el.addEventListener('change', () => { b[k] = String(el.value || '').trim(); if (b.keep) store(); });
          return el;
        });
        const keep = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'data-climate-builder-keep': '' })); keep.checked = !!b.keep;
        keep.addEventListener('change', () => { b.keep = keep.checked; store(); });
        return h('div', { class: 'dm-card dm-stack-sm', 'data-climate-builder-card': '' }, h('h4', { text: t('climate.section.builder') }), h('p', { class: 'dm-help dm-small', text: t('climate.builder.help') }),
          h('div', { class: 'dm-form-grid' }, inputs), h('label', { class: 'dm-check' }, keep, h('span', { text: t('climate.builder.keep') })), h('p', { class: 'dm-help dm-small', text: t('climate.builder.keep.help') }));
      }
      /** The report to the person's own computer. */
      async function saveReport(ds) {
        if (s.busy || !built) return;
        s.busy = 'report';
        try {
          const name = ctx.services.files.safeName(t('climate.report.title', { name: ds.name }), s.format);
          ctx.services.files.download(await report.toBlob(declaration.build(Object.assign({}, built, { builder: builders.get(ds.id) })), s.format), name);
          shell.log(t('climate.report.saved', { name }), 'ok');
        } catch (err) {
          const msg = String((err && err.message) || err);
          shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' });
        }
        s.busy = '';
      }

      /** The file for Boverket's e-service, of the same figures as the basis shown. */
      async function saveXml(ds) {
        if (s.busy || !built) return;
        s.busy = 'xml';
        try {
          const d = declaration.build(built); const rows = built.rows.filter((r) => climate.DECLARED.includes(r.category));
          const made = D.require('analysis/climate-xml').build({ rows, entered: form.clean(built.site.form), area: d.area.value, figures: d.figures, energy: d.energy });
          const got = await D.require('ui/analysis/climate-xml-dialog').open(ctx, { name: ds.name, built: made, open: d.open.filter((x) => x.id !== 'builder').length });
          if (got === 'fill') { s.view = 'form'; s.busy = ''; refresh(); return; }
        } catch (err) { const msg = String((err && err.message) || err); shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' }); }
        s.busy = '';
      }

      /** The field to go back to when the view has been drawn, for one that is not there yet. */ let wanted = ''; /** @type {{el: HTMLElement, top: number}|null} */ let from_ = null;
      /** The result's area, drawn last. @type {HTMLElement|null} */ let area = null;
      /** What scrolls around the result, and how far down it is. */
      const placeNow = () => { let el = area; while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement; return el ? { el, top: el.scrollTop } : null; };
      /**
       * The focus back on the field when it is drawn anew. The page follows it only while it stands where it did as the choice was made: a person
       * who has scrolled on while a large model was counted was pulled back to the field (P-2791).
       * @param {string} selector @param {{el: HTMLElement, top: number}|null} [at] where the page stood when the choice was made
       */
      const refocus = (selector, at = placeNow()) => { wanted = selector; from_ = at; requestAnimationFrame(() => { const el = /** @type {any} */ (document.querySelector(selector)); if (el) { if (wanted === selector) wanted = ''; el.focus({ preventScroll: !!at && at.el.isConnected && Math.abs(at.el.scrollTop - at.top) > 2 }); } }); };

      /** The elements to settle, in groups: what they count as now, why, and a choice of category for the whole group. */
      function settle(ds, resultEl, decided, hooks) {
        const groups = climate.settleGroups(decided.elements, settled || {});
        const now = (g) => t('climate.settle.now', { category: t('climate.cat.' + g.category) }) + (g.uncertain ? ' (' + D.inline(t('climate.decision.uncertain')) + ')' : '');
        const lines = groups.map((g, i) => {
          const sel = basic.select('', [{ value: '', label: t('climate.settle.rules') }].concat(SETTLE_TO.map((c) => ({ value: c, label: t('climate.cat.' + c) }))), g.choice,
            (v) => settleGroup(ds, g, v, i), { 'aria-label': t('climate.settle.choose', { name: g.label }), 'data-climate-settle': String(i), inline: true });
          return h('div', { class: 'dm-row-wrap', 'data-climate-settle-row': String(i) },
            h('span', { class: 'dm-grow' }, h('strong', { text: `${g.label} (${i18n.formatNumber(g.count)})` }), h('br'), h('span', { class: 'dm-help', text: `${g.text} · ${now(g)}` })), sel);
        });
        const surfaces = climate.surfaceGroups(decided.posts);
        const kept = (g) => t(g.choice ? 'climate.settle.surface.' + g.choice : g.sure ? 'climate.settle.surface.out' : 'climate.settle.surface.unsure');
        const layerCard = surfaces.length ? h('div', { class: 'dm-card dm-stack-sm', 'data-climate-surfaces': String(surfaces.length) }, h('h4', { text: t('climate.settle.surface') }), h('p', { class: 'dm-help dm-small', text: t('climate.settle.surface.help') }),
          surfaces.map((g, i) => h('div', { class: 'dm-row-wrap', 'data-climate-surface-row': String(i), 'data-climate-surface-sure': String(g.sure) },
            h('span', { class: 'dm-grow' }, h('strong', { text: `${g.label} (${i18n.formatNumber(g.count)})` }), h('br'), h('span', { class: 'dm-help', text: `${g.text} · ${kept(g)}` })),
            basic.select('', [{ value: '', label: t('climate.settle.rules') }, { value: 'ingar', label: t('climate.settle.surface.ingar') }, { value: 'ingar_inte', label: t('climate.settle.surface.ingar_inte') }], g.choice,
              (v) => settleGroup(ds, { label: g.label, guids: g.keys }, v, i, 'surface'), { 'aria-label': t('climate.settle.surface.choose', { name: g.label }), 'data-climate-surface': String(i), inline: true })))) : null;
        const table = Object.assign(climate.settleTable(decided.elements, decided.posts), { name: `${ds.name}: ${t('climate.view.settle')}`, note: t('climate.note.settle.list') });
        const head = h('div', { class: 'dm-row-wrap', 'data-climate-result': 'settle' },
          h('span', { class: 'dm-help dm-grow', text: groups.length || surfaces.length ? t('climate.note.settle.help') : t('climate.note.settle.none') }),
          ui.button({ label: t('text.create.dataset'), title: t('tip.dataset'), icon: 'table', size: 'sm', disabled: !table.rows.length, onClick: () => hooks.createDataset(table) }));
        replace(resultEl, head, layerCard, h('div', { class: 'dm-stack-sm' }, lines));
      }
      /** Settle a whole group, of elements or of surface layers; the empty choice hands it back to the rules. */
      async function settleGroup(ds, group, value, index, what = 'settle') {
        const to = t(!value ? 'climate.settle.rules' : what === 'surface' ? 'climate.settle.surface.' + value : 'climate.cat.' + value);
        await figures.keep(ds.id, { settled: Object.fromEntries(group.guids.map((/** @type {string} */ g) => [g, value || null])) }, t('commands.climate.settle.step', { name: group.label, n: i18n.formatNumber(group.guids.length), to })); settled = await climate.settled(ds.id);
        refresh();
        refocus(`[data-climate-${what}="${index}"]`);
      }

      /** The source and the limits, for the inspector. */
      function inspector() {
        return [{ id: 'climate-source', title: t('climate.inspector.title'), content: [swedish() ? h('p', { class: 'dm-help dm-small', text: t('climate.inspector.preliminary') }) : null, h('p', { class: 'dm-help dm-small', text: said = sourced() })].filter(Boolean) }];
      }

      /** What the view shown is about, for the inspector's first section: its name and a sentence or two. @returns {{title: string, text: string}} */
      function about() {
        const view = views().includes(s.view) ? s.view : views()[0]; const own = !swedish() && i18n.has(`climate.about.${view}.plain`) ? '.plain' : '';
        return { title: t('climate.view.' + view), text: t(`climate.about.${view}${own}`) };
      }

      return { fields, run, inspector, about, state: s };
    }
    return { create, VIEWS };
  });
})();
