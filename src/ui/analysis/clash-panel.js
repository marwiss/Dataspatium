// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tool Kollisioner among the model's checks in Kontrollera (ui/analysis/model-panel, CHECK_TOOLS): its fields, the run and the
 * result. A model with linked models (data/model-links) is checked with them, every file against the others where the 3D view puts
 * them (P-272); the person chooses which files, and whether clashes inside one file count too. Otherwise set A is checked against
 * set B in the model or one other. The check runs on its button, here in the IFC worker or on the server for a model from there.
 *
 * The result (analysis/clash-review): the coordination matrix by file or discipline, whose cells narrow the list, the 3D view and
 * what is saved or sent; the clashes against the previous run (new, remaining, resolved); and the clashes one by one or in groups,
 * where the group of the row chosen can be approved with a reason (data/approvals, as every check's findings), shown alone, saved as one BCF issue or sent as one (P-409). The pairs that only
 * touch, face against face, are a third list (P-845): they are no clashes, so they are neither counted, compared nor sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/clash-panel', ['ui/base', 'ui/basic', 'data/model', 'data/model-links', 'data/federation', 'analysis/clash', 'analysis/clash-review', 'analysis/clash-triage', 'analysis/clash-matrix', 'platform/tier', 'data/model-parties', 'ui/analysis/clash-remedy', 'ui/analysis/void-proposal', 'analysis/findings', 'ui/kinds/approve-dialog', 'analysis/clash-sides', 'data/clash-store', 'ui/sign-in', 'ui/analysis/clash-distances', 'ui/thing-words'], (base, basic, model, modelLinks, fed, clash, review, triage, matrixCheck, tier, parties, remedyUi, voidProposal, findings, approving, sides, clashStore, signIn, distancesUi, words) => {
    const { h, t, i18n, replace } = base;
    const select = basic.select;
    /** An IFC class as the lists here say it; the datasets and the BCF files keep IFC's names. */
    const classSaid = (/** @type {string} */ cls) => { const word = cls ? words.classWord(cls) : ''; return word.charAt(0).toUpperCase() + word.slice(1); };
    const fmt = (n) => i18n.formatNumber(n);
    /** What the model is checked against when that is its linked models. */
    const LINKED = ':links';
    /** The list's columns in the order they are read; the values are analysis/clash COLUMNS' and the state's. */
    const VIEW = ['allvar', 'lage', 'a_typ', 'a_namn', 'b_typ', 'b_namn', 'grupp', 'fil_a', 'fil_b', 'slag', 'djup_mm', 'avstand_mm', 'disciplin_a', 'disciplin_b', 'flyttas', 'granskas', 'godkand', 'godkand_av', 'godkand_tid', 'prov',
      'x', 'y', 'z', 'a_id', 'a_guid', 'b_id', 'b_guid', 'nyckel'];
    const OWN = { lage: 'text', godkand: 'boolean', godkand_av: 'text', godkand_tid: 'text' };
    const WORDS = { slag: 'clash.kind.', allvar: 'clash.severity.', disciplin_a: 'clash.discipline.', disciplin_b: 'clash.discipline.', flyttas: 'clash.moves.', prov: 'clash.check.' };

    /** What is kept of a check's fields beside its result. */
    const SETTINGS = ['against', 'typeA', 'typeB', 'only', 'test', 'distance', 'off', 'within', 'mode', 'tolerance', 'clearance', 'where'];
    /**
     * The latest result per model of this visit, with its fields and the versions of the files it was made of: the panel is made anew
     * when the person comes back from the model, and the list is there still (G496). It is not stored between visits.
     * @type {Map<string, {settings: any, result: any, work: any, marks: Promise<Map<string, string>>}>}
     */
    const latest = new Map(); const LATEST = 3;
    /** The checks under way, by model, which a panel made meanwhile waits for. @type {Map<string, Promise<any>>} */
    const running = new Map();
    /** The version of each file a result was made of: its sum, or its day where there is none. @param {any} result @returns {Promise<Map<string, string>>} */
    async function marksOf(result) {
      const spec = result.spec || {}; const out = new Map();
      const ids = new Set((result.files || []).map((f) => f.datasetId).concat(Array.isArray(spec.files) ? spec.files : [], [spec.a, spec.b].map((x) => x && x.datasetId)).filter(Boolean));
      for (const id of ids) { const meta = await D.require('data/datasets').get(id); out.set(id, meta && !meta.trashed ? (await D.require('data/ifc-validation').fileSum(id)) || String(meta.updatedAt || '') : ''); }
      return out;
    }

    /**
     * @param {any} ctx shell context
     * @param {{refresh: () => void, createDataset: (out: any) => void, openCde: () => Promise<any>, selected: () => any}} options refresh
     *   draws the fields again; createDataset saves a table; openCde loads the OpenCDE family; selected gives the dataset chosen
     */
    function create(ctx, options) {
      const { ui, store, shell } = ctx;
      const c = { forId: '', against: '', typeA: '', typeB: '', only: { a: {}, b: {} }, onlyOpen: false, test: '', distance: '', distancesOpen: false, off: new Set(), within: false, mode: 'intersection', tolerance: 2, clearance: 50, where: 'here', busy: false, progress: '', error: '', /** @type {any} */ result: null, resultFor: '', /** @type {any} */ made: null, /** @type {any} */ work: null };
      const view = { by: 'file', status: 'open', list: 'clashes', cell: '', group: '', three: false };
      /** The group in the bar (analyse's) and the clash chosen, if one. @type {{group: any, row: any}|null} */ let chosen = null;
      /** The pair chosen among those that touch. @type {any} */ let touch = null;
      /** Åtgärdsförslag of the clash chosen. @type {{row: any, el: HTMLElement}|null} */ let proposals = null;
      /** The parts of the result shown. @type {any} */ let parts = null;
      /** @type {any} */ let resultEl = null;
      /** @type {any} */ let handle = null; let threeSeq = 0;
      /** What the list shows now: rows, or groups with the rows of each that are picked. @type {any[]} */
      let shownRows = [];
      /** @type {any[]} */ let shownGroups = [];

      /** Which files have changed since a kept result was made; null for one just made. @type {Promise<string[]>|null} */ let changed = null;
      /** The fields as they are, for the result made with them. */
      const settingsNow = () => Object.assign(Object.fromEntries(SETTINGS.map((k) => [k, /** @type {any} */ (c)[k]])), { off: new Set(c.off), only: { a: Object.assign({}, c.only.a), b: Object.assign({}, c.only.b) } });
      /** What the fields ask for, without what this kind of check does not read. @param {any} x settingsNow's */
      const askedOf = (x) => JSON.stringify([x.against, x.where, x.mode, x.mode === 'matrix' ? '' : [x.typeA, x.typeB, x.mode === 'clearance' ? x.clearance : x.tolerance], sides.textOf(x.only.a), sides.textOf(x.only.b), x.against === LINKED ? [!!x.within, Array.from(x.off).sort()] : '']);
      /** Says over the result that the fields are others than those it was made with (G701). */
      function sayOther() {
        const el = resultEl && resultEl.querySelector('[data-clash-other]');
        if (el) el.hidden = !c.made || askedOf(settingsNow()) === askedOf(c.made);
      }
      const viewOf = (result) => ({ by: result.files && result.files.length > 1 ? 'file' : 'discipline', status: 'open', cell: '', group: '' });
      /** Takes back the latest result of a model the panel has not shown, or waits for the check of it that is under way. @param {any} ds */
      function restore(ds) {
        if (c.busy || c.forId === ds.id) return;
        const going = running.get(ds.id);
        if (going) {
          c.busy = true; c.error = ''; c.progress = t('clash.progress.start');
          going.then(() => { c.busy = false; c.forId = ''; const now = options.selected(); if (resultEl && now && now.id === ds.id) { options.refresh(); show(ds, resultEl); } });
          return;
        }
        const had = latest.get(ds.id);
        if (!had) return;
        const { result, work, marks } = had;
        Object.assign(c, had.settings, { off: new Set(had.settings.off), forId: ds.id, result, work, made: had.settings, resultFor: ds.id, error: '' });
        Object.assign(view, viewOf(result)); chosen = null; touch = null;
        changed = Promise.all([marks, marksOf(result)]).then(([then, now]) => Array.from(now.keys()).filter((id) => then.get(id) !== now.get(id)));
        // An approval given meanwhile, among Brister, holds here too.
        clashStore.approvals(ds.id).then((given) => { Object.assign(work, review.standing(given, work.now.rows, !!result.server)); if (c.work === work) sync(); }).catch((err) => D.log('clash', err));
      }

      const typeOptions = (d) => [{ value: '', label: t('clash.set.all') }].concat(((d && d.model && d.model.elementTypes) || []).map((x, _i, all) => { const word = classSaid(String(x.name)); const twin = all.some((y) => y !== x && classSaid(String(y.name)) === word); return { value: String(x.name), label: `${word}${twin && word !== x.name ? ` ${x.name}` : ''} (${fmt(x.count || 0)})` }; }));
      /** The IFC classes of several models together, for the two sets between linked models. @param {any[]} list */
      function typesTogether(list) {
        const counts = new Map();
        for (const d of list) for (const x of (d && d.model && d.model.elementTypes) || []) counts.set(String(x.name), (counts.get(String(x.name)) || 0) + (x.count || 0));
        return { model: { elementTypes: Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)) } };
      }
      const dataset = (id) => store.get().datasets.find((d) => d.id === id) || null;
      const names = () => Object.fromEntries(store.get().datasets.map((d) => [d.id, d.name]));
      /** The linked models still in the workspace. */
      const linkedOf = async (ds) => (await modelLinks.read(ds.id).catch(() => [])).filter((id) => { const d = dataset(id); return d && !d.trashed && !modelLinks.isMesh(d); });
      /** A model from a CDE: the server can check it, with another version of the same project. */
      const onServer = (d) => { const cde = d && d.source && d.source.cde; return !!(cde && cde.connectorId && cde.projectId && cde.documentId && cde.versionIndex); };

      // ---- the fields ------------------------------------------------------------------------------------------
      /** The tool's fields for a model. @param {any} ds @returns {Promise<any[]>} */
      async function fields(ds) {
        restore(ds);
        const linked = await linkedOf(ds);
        // A model with linked models is checked with them from the start; another model starts afresh.
        if (c.forId !== ds.id) { c.forId = ds.id; c.against = linked.length ? LINKED : ''; c.off = new Set(); c.typeA = ''; c.typeB = ''; c.only = { a: {}, b: {} }; c.test = ''; }
        if (!onServer(ds)) c.where = 'here';
        const server = c.where === 'server';
        // The coordination matrix's checks run here only (UL-124): the server checks one pair of sets at a time.
        if (server && c.mode === 'matrix') c.mode = 'intersection';
        const sameProject = (d) => onServer(d) && d.source.cde.connectorId === ds.source.cde.connectorId && d.source.cde.projectId === ds.source.cde.projectId;
        const models = store.get().datasets.filter((d) => d.kind === 'model' && !model.isDxf(d) && d.id !== ds.id && (!server || sameProject(d)));
        const federated = linked.length > 0 && !server;
        if (c.against === LINKED ? !federated : c.against && !models.some((d) => d.id === c.against)) { c.against = ''; c.typeB = ''; }
        const all = c.against === LINKED;
        const matrix = c.mode === 'matrix';
        const other = c.against && !all ? models.find((d) => d.id === c.against) : ds;
        // Between linked models each set is taken from every file (P-577).
        const offered = all && !matrix ? typesTogether([ds.id].concat(linked).map(dataset)) : null;
        const clearance = c.mode === 'clearance';
        const amount = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '1', label: t(clearance ? 'clash.clearance' : 'clash.tolerance'), title: t(clearance ? 'clash.clearance.help' : 'clash.tolerance.help'), 'data-clash-amount': '' }));
        amount.value = String(clearance ? c.clearance : c.tolerance);
        amount.addEventListener('change', () => { const v = Math.max(0, Number(amount.value) || 0); if (clearance) c.clearance = v; else c.tolerance = v; sayOther(); });
        const against = [{ value: '', label: t('clash.same') }].concat(federated ? [{ value: LINKED, label: t('clash.links', { n: fmt(linked.length) }) }] : [], models.map((d) => ({ value: d.id, label: d.name })));
        const within = /** @type {any} */ (h('dm-switch', { label: t('clash.within'), title: t('clash.within.hint'), 'data-clash-within': '' }));
        within.checked = c.within;
        within.addEventListener('change', () => { c.within = within.checked; sayOther(); });
        const check = (id) => h('label', { class: 'dm-check' },
          h('input', { type: 'checkbox', checked: c.off.has(id) ? null : true, 'data-clash-file': id, onchange: (ev) => { if (ev.target.checked) c.off.delete(id); else c.off.add(id); sayOther(); } }),
          h('span', { text: (dataset(id) || ds).name }));
        const saved = await clashStore.tests(ds.id);
        const conditions = await conditionFields(all ? [ds.id].concat(linked) : [ds.id], all ? [ds.id].concat(linked) : [other.id]);
        sayOther();
        return [
          testFields(ds, saved),
          h('div', { class: 'dm-row-end dm-clash-part' },
            matrix ? null : select(t('clash.set.a'), typeOptions(offered || ds), c.typeA, (v) => { c.typeA = v; sayOther(); }, { 'data-clash-a': '' }),
            select(t('clash.against'), against, c.against, (v) => { c.against = v; c.typeA = ''; c.typeB = ''; c.only = { a: {}, b: {} }; options.refresh(); }, { 'data-clash-model': '' }),
            matrix ? null : select(t('clash.set.b'), typeOptions(offered || other), c.typeB, (v) => { c.typeB = v; sayOther(); }, { 'data-clash-b': '' }),
            all ? within : null),
          conditions, server && (sides.clean(c.only.a) || sides.clean(c.only.b)) ? h('p', { class: 'dm-help dm-small', text: t('clash.only.server') }) : null,
          all ? h('div', { class: 'dm-check-list dm-clash-part', role: 'group', 'aria-label': t('clash.files'), 'data-clash-files': '' }, [ds.id].concat(linked).map(check)) : null,
          matrix ? h('p', { class: 'dm-help dm-small', 'data-clash-matrix-help': '', text: t('clash.matrix.help') }) : null,
          matrix ? await distancesUi.create(ctx, ds, c, options.refresh) : null,
          h('div', { class: 'dm-row-end dm-clash-part' },
            onServer(ds) ? select(t('clash.where'), [{ value: 'here', label: t('clash.where.here') }, { value: 'server', label: t('clash.where.server', { host: ds.source.cde.host || '' }) }], c.where, (v) => { c.where = v; options.refresh(); }, { 'data-clash-where': '', title: t('clash.where.hint') }) : null,
            select(t('clash.mode'), ['intersection', 'clearance'].concat(server ? [] : ['matrix']).map((m) => ({ value: m, label: t('clash.mode.' + m) })), c.mode, (v) => { c.mode = v; options.refresh(); }, { 'data-clash-mode': '' }),
            matrix ? null : amount,
            ui.button({ label: t('clash.run'), icon: 'scan-line', loading: c.busy, title: t('clash.run.hint'), 'data-clash-run': '', onClick: signIn.onPress(() => (c.where === 'server' && onServer(ds) ? ds.source.cde.connectorId : ''), () => run(ds)) })),
        ].filter(Boolean);
      }

      /** The conditions of each side beside its class (P-953). @param {string[]} inA the models A is taken from @param {string[]} inB */
      async function conditionFields(inA, inB) {
        const row = async (/** @type {'a'|'b'} */ side, ids) => {
          const now = c.only[side]; const got = await sides.choices(ids, now.property || '');
          const set = (what, v) => { c.only[side] = sides.clean(Object.assign({}, now, { [what]: v }, what === 'property' ? { value: '' } : {})) || {}; options.refresh(); };
          const pick = (what, label, list, first) => select(label, [{ value: '', label: first }].concat(list), now[what] || '', (v) => set(what, v), { ['data-clash-only-' + what]: side });
          const plain = (list) => list.map((v) => ({ value: v, label: v }));
          return h('div', { class: 'dm-row-end', role: 'group', 'aria-label': t('clash.set.' + side) }, h('span', { class: 'dm-small', text: t('clash.set.' + side) }),
            got.storeys.length ? pick('storey', t('clash.only.storey'), plain(got.storeys), t('clash.only.storey.all')) : null,
            got.systems.length ? pick('system', t('clash.only.system'), plain(got.systems), t('clash.only.system.all')) : null,
            got.properties.length ? pick('property', t('clash.only.property'), got.properties.map((p) => ({ value: p.key, label: p.set && got.properties.some((x) => x !== p && x.name === p.name) ? `${p.name} (${p.set})` : p.name, group: p.set || '–' })), t('clash.only.property.all')) : null,
            now.property ? pick('value', t('clash.only.value'), got.values.map((v) => ({ value: v, label: v === 'true' ? t('common.yes') : v === 'false' ? t('common.no') : v })).concat([{ value: sides.NONE, label: t('clash.only.value.none') }]), t('clash.only.value.any')) : null);
        };
        const n = ['a', 'b'].filter((k) => sides.clean(c.only[k])).length;
        const fold = h('dm-collapsible', { heading: t('clash.only'), count: n ? String(n) : null, closed: c.onlyOpen || n ? null : '', 'data-clash-only': '' }, h('div', { class: 'dm-stack-sm' }, await row('a', inA), await row('b', inB)));
        fold.addEventListener('dm-toggle', () => { c.onlyOpen = !!(/** @type {any} */ (fold).open); });
        return fold;
      }
      /** The checks saved by name in the model: choose one, save this one or take the chosen one away. @param {any} ds @param {Array<{name: string, spec: any}>} saved */
      function testFields(ds, saved) {
        if (!saved.some((x) => x.name === c.test)) c.test = '';
        const take = (name) => {
          c.test = name; const x = saved.find((k) => k.name === name); if (!x) { options.refresh(); return; }
          const s = x.spec || {}; const word = (v) => (typeof v === 'string' ? v : '');
          Object.assign(c, { against: word(s.against), typeA: word(s.typeA), typeB: word(s.typeB), within: !!s.within, off: new Set(Array.isArray(s.off) ? s.off.map(String) : []), mode: ['intersection', 'clearance', 'matrix'].includes(s.mode) ? s.mode : 'intersection',
            tolerance: Math.max(0, Number(s.tolerance) || 0), clearance: Math.max(0, Number(s.clearance) || 0), where: 'here', only: { a: sides.clean(s.only && s.only.a) || {}, b: sides.clean(s.only && s.only.b) || {} } });
          // The distances saved with the check are the model's again.
          if (s.mode === 'matrix' && s.distances) clashStore.setDistances(ds.id, s.distances).then(options.refresh, (err) => D.require('ui/overlays').failed(shell, err)); else options.refresh();
        };
        const save = async () => {
          const name = String((await ui.dialog.prompt(t('clash.test.name'), { title: t('clash.test.save'), value: c.test, required: true })) || '').trim().slice(0, 80);
          if (!name) return;
          await clashStore.saveTest(ds.id, name, { against: c.against, typeA: c.typeA, typeB: c.typeB, within: c.within, off: Array.from(c.off), mode: c.mode, tolerance: c.tolerance, clearance: c.clearance, only: c.only, distances: c.mode === 'matrix' ? await clashStore.distances(ds.id) : undefined });
          c.test = name; options.refresh();
        };
        const remove = async () => { await clashStore.saveTest(ds.id, c.test, null); c.test = ''; options.refresh(); };
        return h('div', { class: 'dm-row-end dm-clash-part' },
          saved.length ? select(t('clash.test'), [{ value: '', label: t('clash.test.none') }].concat(saved.map((x) => ({ value: x.name, label: x.name }))), c.test, take, { 'data-clash-test': '' }) : null,
          ui.button({ label: t('clash.test.save'), icon: 'save', variant: 'ghost', title: t('clash.test.save.tip'), 'data-clash-test-save': '', onClick: () => save().catch((err) => D.require('ui/overlays').failed(shell, err)) }),
          c.test ? ui.button({ label: t('clash.test.remove'), icon: 'trash-2', variant: 'ghost', title: t('clash.test.remove.tip'), 'data-clash-test-remove': '', onClick: () => remove().catch((err) => D.require('ui/overlays').failed(null, err)) }) : null);
      }

      // ---- the run ---------------------------------------------------------------------------------------------
      function progress(text) {
        c.progress = text;
        const bar = resultEl && resultEl.querySelector('[data-clash-progress]');
        if (bar) bar.setAttribute('label', text);
      }
      async function run(ds) {
        if (c.busy) return;
        c.busy = true; c.error = ''; c.progress = t('clash.progress.start');
        const settings = settingsNow(); let ended = () => {};
        const under = new Promise((r) => { ended = () => r(undefined); }); running.set(ds.id, under);
        options.refresh(); show(ds, resultEl);
        try {
          const result = c.where === 'server' && onServer(ds) ? await onTheServer(ds) : await here(ds);
          c.work = await worked(ds, result);
          c.result = result; c.resultFor = ds.id; c.made = settings; changed = null;
          Object.assign(view, viewOf(result));
          chosen = null; touch = null;
          const marks = marksOf(result); marks.catch((err) => D.log('clash', err));
          latest.delete(ds.id); latest.set(ds.id, { settings, result, work: c.work, marks });
          if (latest.size > LATEST) latest.delete(latest.keys().next().value);
          D.require('data/ifc-validation').record(ds.id, 'clash', clash.summaryOf(result)).catch((err) => D.log('validation', err));
          shell.log(result.server ? t('clash.server.done', { n: fmt(result.clashes.length), host: ds.source.cde.host, s: fmt(result.seconds) })
            : t('clash.done', { n: fmt(result.clashes.length), pairs: fmt(result.pairs), s: fmt(result.seconds) }), 'ok');
        } catch (err) {
          c.error = String((err && err.message) || err);
          shell.log(c.error, 'error');
        }
        c.busy = false; running.delete(ds.id); ended();
        const now = options.selected();
        if (resultEl && now && now.id === ds.id) { options.refresh(); show(ds, resultEl); }
      }
      /**
       * The question Krockar något? answered with the choices the tool opens with (G766): run here, never on a server, unless a check
       * is under way already. @param {any} ds
       */
      async function ask(ds) { await fields(ds); if (c.busy) return; c.where = 'here'; await run(ds); }
      /** What both sides are narrowed to, or null when neither is. */
      const conditionsNow = () => { const a = sides.clean(c.only.a); const b = sides.clean(c.only.b); return a || b ? { a, b } : null; };
      /** The check here, in the IFC worker. */
      async function here(ds) {
        const onProgress = (p) => progress(p.phase === 'geometry' ? t('clash.progress.geometry', { n: fmt(p.done) })
          : p.total ? t('clash.progress.pairs', { done: fmt(p.done), total: fmt(p.total) }) : t('clash.progress.start'));
        const typesOf = (id) => { const d = dataset(id); return ((d && d.model && d.model.elementTypes) || []).map((x) => String(x.name)); };
        /** @type {any} */ let sets = null;
        if (c.against === LINKED) {
          const files = [ds.id].concat(await linkedOf(ds)).filter((id) => !c.off.has(id));
          if (!files.length || (files.length < 2 && !c.within)) throw new Error(t('clash.files.few'));
          sets = { host: ds.id, files, within: c.within };
          if (c.mode !== 'matrix' && (c.typeA || c.typeB)) sets.sets = { a: c.typeA ? [c.typeA] : null, b: c.typeB ? [c.typeB] : null };
        }
        const other = c.against || ds.id;
        const only = conditionsNow();
        if (c.mode === 'matrix') return matrixCheck.run(Object.assign({ only }, sets || { a: ds.id, b: other }), { onProgress, typesOf, distances: await clashStore.distances(ds.id) });
        return clash.run(Object.assign({ mode: c.mode, only, tolerance: c.tolerance / 1000, clearance: c.clearance / 1000, touches: true },
          sets || { a: { datasetId: ds.id, types: c.typeA ? [c.typeA] : null }, b: { datasetId: other, types: c.typeB ? [c.typeB] : null } }), { onProgress });
      }
      /**
       * The same check on the server (Dataregium's ifc_clash): the two versions, the sets and the mode go there, the job is waited
       * for, and its report is shown as a check run here. Nothing is asked of the server before the user presses the button.
       */
      async function onTheServer(ds) {
        const cde = ds.source.cde;
        const other = c.against ? dataset(c.against) : ds;
        const sideOf = (d, types) => Object.assign({ document_id: d.source.cde.documentId, version_index: Number(d.source.cde.versionIndex) }, types ? { types } : {});
        // The server knows classes only: it is asked for those of the elements within the conditions, and what lies outside them is left out here (P-1006).
        const only = conditionsNow(); const types = { a: c.typeA ? [c.typeA] : null, b: c.typeB ? [c.typeB] : null };
        // A side that asks for a status wants what is to be demolished too; the server then checks it on both sides, and the other side's is left out here (P-2515).
        const kept = only ? { a: await clash.narrowed(ds.id, types.a, only.a, true), b: await clash.narrowed(other.id, types.b, only.b, true) } : { a: null, b: null };
        const status = !!only && (clash.asksStatus(only.a) || clash.asksStatus(only.b));
        const request = { a: sideOf(ds, kept.a ? kept.a.types : types.a), b: sideOf(other, kept.b ? kept.b.types : types.b), mode: c.mode, tolerance: c.tolerance / 1000, clearance: Math.max(0.001, c.clearance / 1000), ...(status ? { with_demolished: true } : {}) };
        const models = [ds, other].map((d) => ({ datasetId: d.id, documentId: d.source.cde.documentId, versionIndex: Number(d.source.cde.versionIndex) }));
        // A side without elements has nothing to ask the server for.
        if ([kept.a, kept.b].some((k) => k && !k.count)) return clash.within(clash.fromServer({ request, clashes: [] }, models), kept, only, types);
        const { opencde, connector } = await signedIn(cde);
        const report = await opencde.serverClash(connector, cde.projectId, request, { onState: (job) => progress(t('clash.server.state.' + (job && job.state === 'running' ? 'running' : 'queued'), { host: cde.host })) });
        if (report.state !== 'done') throw new Error(t('clash.server.failed', { reason: report.error || report.state || '' }));
        const result = clash.fromServer(report, models); if (only) clash.within(result, kept, only, types);
        await clash.markTwins(result).catch((err) => D.log('clash', 'twins', err));
        await clash.leaveOut(result).catch((err) => D.log('clash', 'left out', err));
        return result;
      }
      async function signedIn(cde) {
        const opencde = await options.openCde();
        return { opencde, connector: await signIn.ensure(cde.connectorId, { host: cde.host, opencde }) };
      }
      /** The result sorted and set against the previous run, which it then replaces. */
      async function worked(ds, result) {
        const got = await review.record(ds.id, result);
        const models = store.get().datasets.filter((d) => d.kind === 'model'); const party = parties.namer(models);
        const now = await review.analyse(result.clashes, { names: names(), party, keys: got.keys, states: got.states });
        const resolved = await review.analyse(await clash.locate(got.resolved, result), { names: names(), party, state: 'resolved' });
        return { now, resolved, parties: now.rows.concat(resolved.rows).some((r) => r.parties.some(Boolean)), since: got.since, approved: got.approved, changed: got.changed };
      }

      // ---- the result ------------------------------------------------------------------------------------------
      /** The lists the result has; a check on the server and the matrix's do not look for faces that touch. */
      const lists = () => ['clashes', 'groups'].concat(c.result && c.result.touches ? ['touches'] : []);
      /** The pairs that touch, when that is the list shown. */
      const touching = () => (view.list === 'touches' && c.result ? c.result.touches || [] : null);
      /** Shows the tool's result in an element. @param {any} ds @param {any} el */
      function show(ds, el) {
        dropThree();
        resultEl = el; parts = null;
        if (!el) return;
        restore(ds);
        if (c.busy) { replace(el, h('dm-progress', { indeterminate: true, label: c.progress, 'data-clash-progress': '' })); return; }
        if (c.error) { replace(el, h('p', { class: 'dm-error dm-small', text: c.error })); return; }
        const r = c.result && c.resultFor === ds.id ? c.result : null;
        if (!r) { replace(el, h('p', { class: 'dm-help', text: t('clash.hint') })); return; }
        const w = c.work;
        if (!lists().includes(view.list)) view.list = 'clashes';
        const table = /** @type {any} */ (h('dm-table', { 'aria-label': t('model.tool.clash'), 'data-clash-table': '' }));
        table.addEventListener('dm-row', (e) => pickRow(ds, /** @type {any} */ (e).detail.index));
        parts = { ds, table, note: h('span', { class: 'dm-help dm-grow' }), buttons: h('div', { class: 'dm-row-wrap dm-clash-part' }), matrix: h('div', { class: 'dm-clash-matrix dm-clash-part', 'data-clash-matrix': '' }),
          group: h('div', { 'data-clash-group': '' }), three: h('div', { class: 'dm-model-host', 'data-clash-3d': '', hidden: '' }) };
        const count = (state) => w.now.rows.filter((x) => x.state === state).length;
        const doubts = (r.files || []).filter((f) => f.doubt);
        const old = h('p', { class: 'dm-warn dm-small', role: 'status', 'data-clash-old': '', hidden: '' });
        if (changed) changed.then((ids) => { if (!ids.length) return; old.textContent = t('clash.old', { names: i18n.listOf(ids.map((id) => (dataset(id) || (r.files || []).find((f) => f.datasetId === id) || { name: t('clash.old.gone') }).name)) }); old.hidden = false; }).catch((err) => D.log('clash', err));
        const missed = w.since ? count('') : 0;
        replace(el, old, h('p', { class: 'dm-warn dm-small', role: 'status', 'data-clash-other': '', hidden: '', text: t('clash.other') }),
          doubts.length ? h('p', { class: 'dm-warn dm-small', role: 'status', 'data-clash-doubt': doubts.map((f) => f.doubt).join(' '), text: t('clash.doubt', { files: doubts.map((f) => `${f.name} (${doubtText(f)})`).join('; ') }) }) : null,
          h('div', { class: 'dm-row-wrap', 'data-clash-result': '' }, parts.note, parts.buttons),
          h('p', { class: 'dm-help', 'data-clash-compared': w.since ? 'yes' : 'no',
            text: w.since ? t('clash.compared', { date: i18n.formatDateTime(w.since), new: fmt(count('new')), remaining: fmt(count('remaining')), resolved: fmt(w.resolved.rows.length) }) + (missed ? ' ' + t('clash.compared.missed', { n: fmt(missed) }) : '') : t('clash.compared.none') }),
          h('div', { class: 'dm-row-end dm-clash-part' },
            select(t('clash.by'), review.BY.filter((v) => v !== 'party' || c.work.parties).map((v) => ({ value: v, label: t('clash.by.' + v) })), view.by, (v) => { view.by = v; view.cell = ''; sync(); }, { 'data-clash-by': '' }),
            select(t('clash.status'), review.STATUSES.map((v) => ({ value: v, label: t('clash.status.' + v) })), view.status, (v) => { view.status = v; view.cell = ''; view.group = ''; chosen = null; sync(); }, { 'data-clash-status': '' }),
            select(t('clash.list'), lists().map((v) => ({ value: v, label: t('clash.list.' + v) })), view.list, (v) => { view.list = v; chosen = null; touch = null; sync(); }, { 'data-clash-list': '' })),
          parts.matrix, parts.group, parts.three, h('div', { class: 'dm-table-wrap' }, table));
        sayOther(); sync();
      }
      /** Why a file's placement is uncertain, in the 3D view's words. */
      const doubtText = (f) => (f.doubt === 'far' ? t('clash.doubt.far', { km: fmt(Math.round(f.distance / 100) / 10) }) : t('model.federation.placed.' + fed.placedKey(f), { crs: f.placed.crs || '' }));
      /** The rows and groups the status chosen gives. */
      const source = () => (view.status === 'resolved' ? c.work.resolved : c.work.now);
      /** The matrix, the list, the 3D view and the buttons, drawn after what is chosen. */
      function sync() {
        if (!parts) return;
        const r = c.result; const ds = parts.ds;
        const rows = source().rows.filter((x) => review.hasStatus(x, view.status, c.work.approved));
        // A cell emptied by an approval has no button left to release it, so it lets go by itself.
        if (view.cell && !review.pick(rows, { by: view.by, cell: view.cell }).length) view.cell = '';
        shownRows = review.pick(rows, view);
        const by = new Map();
        for (const row of shownRows) { const g = by.get(row.sort.group); if (g) g.push(row); else by.set(row.sort.group, [row]); }
        shownGroups = source().groups.filter((g) => by.has(g.id)).map((g) => ({ group: g, rows: by.get(g.id) }));
        const n = r.clashes.length;
        const severity = triage.counts(shownRows.map((x) => x.sort));
        const numbers = { n: fmt(n), a: fmt(r.setA), b: fmt(r.setB), pairs: fmt(r.pairs || 0), s: fmt(r.seconds) };
        // Nothing on a side: the check says so, and not that it found no clash.
        const bare = r.server ? [] : [['a', r.setA], ['b', r.setB]].filter(([, k]) => k === 0).map(([k]) => t('clash.set.' + k));
        parts.note.textContent = (bare.length ? t('clash.note.empty', { sides: i18n.listOf(bare, 2) }) : r.server ? t('clash.server.note', Object.assign({ host: (ds.source && ds.source.cde && ds.source.cde.host) || '' }, numbers)) + (r.truncated ? ' ' + t('clash.server.truncated') : '')
          : Array.isArray(r.spec.files) ? t('clash.note.files', Object.assign({ files: fmt(r.spec.files.length) }, numbers)) : t('clash.note', numbers))
          + (r.setA === 0 || r.setB === 0 ? ' ' + t(r.setA !== 0 ? 'clash.empty.b' : r.setB !== 0 ? 'clash.empty.a' : 'clash.empty.both') : '')
          + (r.missing ? ' ' + t('clash.missing', { n: fmt(r.missing) }) : '')
          + (r.demolished ? ' ' + t('clash.demolished', { n: fmt(r.demolished) }) : '')
          + (r.parted ? ' ' + t('clash.parted', { n: fmt(r.parted) }) : '')
          + (r.own ? ' ' + t('clash.own', { n: fmt(r.own) }) : '')
          + (r.joined ? ' ' + t('clash.joined', { n: fmt(r.joined) }) : '')
          + (r.inWhole ? ' ' + t('clash.inwhole', { n: fmt(r.inWhole) }) : '')
          + (r.inner ? ' ' + t('clash.inner', { n: fmt(r.inner) }) : '')
          + (r.folded ? ' ' + t('clash.folded', { n: fmt(r.folded) }) : '')
          + (r.widened ? ' ' + t('clash.widened', { n: fmt(r.widened) }) + (r.layered ? ' ' + t('clash.layered', { n: fmt(r.layered) }) : '') : '')
          + (touching() ? '' : shownRows.length !== n || view.status === 'resolved' ? ' ' + t('clash.shown', { n: fmt(shownRows.length) }) : '')
          + (shownRows.length ? ' ' + t('clash.severity.counts', { critical: fmt(severity.critical), major: fmt(severity.major), minor: fmt(severity.minor) }) : '')
          + (r.touches && r.touches.length ? ' ' + t('clash.touches.note', { n: r.touches.length }) : '');
        drawButtons(ds); drawMatrix(touching() ? null : rows); drawGroup(ds); drawTable();
        parts.three.hidden = !view.three;
        if (!view.three) return;
        if (handle) showThree(); else openThree(ds);
      }
      const canSend = (ds) => { const cde = ds.source && ds.source.cde; return !!(cde && cde.connectorId && cde.projectId && tier.shows('cde.bcf', { server: cde.connectorId })); };
      function drawButtons(ds) {
        // What is resolved has nothing left to mark or to report.
        const met = touching();
        const none = met ? !met.length : !shownRows.length || view.status === 'resolved';
        const clashes = () => met || shownRows.map((x) => x.clash);
        const more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': true, size: 'sm', title: t('common.more'), 'data-clash-more': '' }));
        more.items = () => [
          { id: 'clash-mark', label: t('clash.mark'), icon: 'scan-line', tip: t('clash.mark.hint'), disabled: none, onSelect: () => mark(ds, clashes()) },
          { id: 'clash-save', label: t('text.create.dataset'), icon: 'table', disabled: met ? !met.length : !shownRows.length, onSelect: () => saveDataset(ds) },
        ];
        replace(parts.buttons,
          ui.button({ label: t('clash.three'), icon: 'box', size: 'sm', title: t('clash.three.hint'), pressed: String(view.three), 'data-clash-three': '', onClick: () => { view.three = !view.three; if (!view.three) dropThree(); sync(); } }),
          ui.button({ label: t('clash.bcf'), icon: 'download', size: 'sm', title: t('clash.bcf.hint'), disabled: none || !!met, 'data-clash-bcf': '', onClick: () => saveBcf(ds, clashes(), clash.issueOf) }),
          canSend(ds) ? ui.button({ label: t('clash.send'), icon: 'upload', size: 'sm', title: t('clash.send.hint'), disabled: none || !!met, 'data-clash-send': '', onClick: signIn.onPress(ds.source.cde.connectorId, () => send(ds, clashes(), clash.issueOf, !!c.result.server)) }) : null,
          more);
      }

      /** The clashes listed as a dataset of their own. */
      async function saveDataset(ds) {
        const met = touching();
        if (met) {
          const known = names();
          options.createDataset({ name: `${ds.name}: ${t('clash.list.touches')}`, note: t('clash.touches.hint'), columns: touchColumns().map((x) => ({ name: x.key, label: x.label, type: x.type })), rows: met.map((x) => clash.touchRow(x, known)) });
          return;
        }
        const note = parts ? parts.note.textContent : '';
        const rows = await triage.inSlices(shownRows, cellsOf(true));
        options.createDataset({ name: `${ds.name}: ${t('model.tool.clash')}`, note, columns: clashColumns().map((x) => ({ name: x.key, label: x.label, type: x.type })), rows });
      }

      // ---- the coordination matrix -----------------------------------------------------------------------------
      /** The matrix: a button per pair with its clashes, half of it since a pair has no order; '–' where the check did not look. */
      function drawMatrix(rows) {
        if (!rows) { replace(parts.matrix); return; }
        const files = c.result.files || []; const spec = c.result.spec;
        const marks = files.length ? files.map((f) => f.key) : Array.from(new Set([spec.a, spec.b].filter(Boolean).map((x) => x.datasetId)));
        const got = review.matrix(rows, view.by, view.by === 'file' ? marks : triage.DISCIPLINES);
        const nameOf = (id) => (view.by === 'party' ? id || t('clash.party.none') : view.by === 'discipline' ? t('clash.discipline.' + id) : (files.find((f) => f.key === id) || dataset(id) || { name: id }).name);
        const looked = new Set(review.pairsOf(c.result));
        if (!got.axis.length) { replace(parts.matrix); return; }
        const cell = (a, b) => {
          const id = review.cellOf(a, b);
          if (view.by === 'file' && !looked.has(id)) return h('td', { class: 'dm-num dm-muted', text: '–', 'data-tip': t('clash.cell.not'), tabindex: '0' });
          const n = got.counts.get(id) || 0;
          if (!n) return h('td', { class: 'dm-num dm-muted', text: '0' });
          const on = view.cell === id;
          return h('td', { class: 'dm-num' }, ui.button({ label: fmt(n), size: 'sm', pressed: String(on), title: t('clash.cell', { a: nameOf(a), b: nameOf(b), n: fmt(n) }), 'data-clash-cell': id,
            onClick: () => { view.cell = on ? '' : id; view.group = ''; chosen = null; sync(); } }));
        };
        replace(parts.matrix, h('table', { class: 'dm-columns-table', 'aria-label': t('clash.matrix') },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('clash.matrix') }), got.axis.map((x) => h('th', { scope: 'col', class: 'dm-num', text: nameOf(x) })))),
          h('tbody', null, got.axis.map((a, i) => h('tr', null, h('th', { scope: 'row', text: nameOf(a) }), got.axis.map((b, j) => (j < i ? h('td') : cell(a, b))))))));
      }

      // ---- the list --------------------------------------------------------------------------------------------
      /** The dots before a value (dm-table's tones). */
      const TONES = { allvar: () => ({ [t('clash.severity.critical')]: 'error', [t('clash.severity.major')]: 'warn' }), lage: () => ({ [t('clash.state.new')]: 'warn', [t('clash.state.resolved')]: 'ok' }) };
      /** VIEW's columns, without the state's when there is no earlier check to compare with. */
      const columnsNow = () => VIEW.filter((key) => key !== 'lage' || view.status === 'resolved' || !!c.work.since);
      const column = (key, type) => ({ key, label: t('clash.col.' + key), type, tones: TONES[key] ? TONES[key]() : undefined });
      const clashColumns = () => columnsNow().map((key) => column(key, OWN[key] || (clash.COLUMNS.find((x) => x.name === key) || { type: 'text' }).type));
      const touchColumns = () => clash.TOUCH_COLUMNS.map((x) => column(x.name, x.type));
      const groupColumns = () => [['allvar', 'text'], ['grupp', 'text'], ['fil', 'text'], ['antal', 'integer'], ['nya', 'integer'], ['godkanda', 'integer'], ['mot', 'text']].map(([key, type]) => column(key, type));
      /** One clash's cells in words, in VIEW's order; for a dataset with IFC's own names of the classes. @param {boolean} [ifc] */
      function cellsOf(ifc = false) {
        const known = names(); const keys = columnsNow(); const at = Object.fromEntries(clash.COLUMNS.map((x, i) => [x.name, i])); const approved = c.work.approved;
        return (row) => {
          const cells = clash.rowOf(row.clash, row.sort, known);
          return keys.map((key) => (key === 'lage' ? t('clash.state.' + (row.state || 'none')) : key === 'godkand' ? approved.has(row.key) : key === 'godkand_av' ? (approved.get(row.key) || {}).who || null : key === 'godkand_tid' ? when(approved.get(row.key))
            : !ifc && key === 'grupp' ? words.rowWords(row.clash[row.sort.head]) : !ifc && /_typ$/.test(key) ? classSaid(cells[at[key]])
            : WORDS[key] ? (cells[at[key]] ? t(WORDS[key] + cells[at[key]]) : '') : cells[at[key]]));
        };
      }
      /** When a clash was approved, in the person's way of writing it. */
      const when = (x) => (x ? i18n.formatDateTime(x.at) : null);
      const fileName = (x) => { const d = dataset(x.datasetId); return d ? d.name : ''; };
      /** One group's cells: what of it the matrix and the status leave. */
      function groupCells({ group, rows }) {
        const approved = c.work.approved; const other = new Map();
        for (const row of rows) { const d = row.sort[row.sort.head === 'a' ? 'b' : 'a']; other.set(d, (other.get(d) || 0) + 1); }
        return [t('clash.severity.' + rows[0].sort.severity), words.rowWords(group.head), fileName(group.head), rows.length, rows.filter((x) => x.state === 'new').length, rows.filter((x) => approved.has(x.key)).length,
          Array.from(other).sort((a, b) => b[1] - a[1]).map(([d, n]) => `${t('clash.discipline.' + d)} ${fmt(n)}`).join(', ')];
      }
      /** The table asks for the rows it shows, so a long list costs no more than a short one. */
      function drawTable() {
        const met = touching();
        if (met) {
          const known = names();
          parts.table.setData({ columns: touchColumns(), rowCount: met.length, rowProvider: async (start, count) => met.slice(start, start + count).map((x) => clash.touchRow(x, known).map((v, i) => (/_typ$/.test(clash.TOUCH_COLUMNS[i].name) ? classSaid(v) : v))) });
          return;
        }
        const groups = view.list === 'groups'; const list = groups ? shownGroups : shownRows; const cells = groups ? groupCells : cellsOf();
        parts.table.setData({ columns: groups ? groupColumns() : clashColumns(), rowCount: list.length, rowProvider: async (start, count) => list.slice(start, start + count).map((x) => cells(x)) });
      }
      function pickRow(ds, index) {
        const met = touching();
        if (met) { touch = met[index] || null; showThree(); return; }
        const row = view.list === 'groups' ? null : shownRows[index];
        const group = row ? source().groups.find((g) => g.id === row.sort.group) : (shownGroups[index] || {}).group;
        if (!group) return;
        chosen = { group, row };
        drawGroup(ds); showThree();
      }

      // ---- the group chosen ------------------------------------------------------------------------------------
      /** The group of the row chosen: what it is and what can be done with it. */
      function drawGroup(ds) {
        if (touching()) { replace(parts.group, h('p', { class: 'dm-help', 'data-clash-touches-hint': '', text: t('clash.touches.hint') })); return; }
        // The proposals of the clash chosen stay while the bar is drawn anew.
        const own = chosen && chosen.row && chosen.row.clash.kind !== 'space' && view.status !== 'resolved' && !c.result.server && (c.result.files || []).length ? chosen.row : null;
        if (own && (!proposals || proposals.row !== own)) proposals = { row: own, el: h('div', { class: 'dm-stack-xs' }, remedyUi.create(ctx, c.result, own), voidProposal.create(ctx, c.result, own.clash)) };
        if (!chosen) { replace(parts.group, shownRows.length ? h('p', { class: 'dm-help', 'data-clash-group-hint': '', text: t('clash.group.hint') }) : null); return; }
        const { group } = chosen; const total = group.rows.length;
        const resolved = view.status === 'resolved';
        const approved = group.rows.filter((x) => c.work.approved.has(x.key)).length; const all = approved === total;
        const alone = view.group === group.id;
        const by = byWhom(group.rows); const changed = resolved ? [] : group.rows.map((x) => c.work.changed.get(x.key)).filter(Boolean).sort((x, y) => (x.parts || 0) - (y.parts || 0)); const given = resolved ? 0 : group.rows.filter((x) => (c.work.approved.get(x.key) || {}).parts).length;
        replace(parts.group, h('div', { class: 'dm-clash-group', role: 'group', 'data-item': group.id, 'aria-label': t('clash.group.title', { name: words.rowWords(group.head) }) },
          h('div', { class: 'dm-row-wrap' },
            h('strong', { text: words.rowWords(group.head) }), h('span', { class: 'dm-help', text: [fileName(group.head), t('clash.group.n', { n: fmt(total) })].filter(Boolean).join(' · ') }),
            resolved ? null : h('dm-badge', { kind: all ? 'ok' : 'warn', 'data-clash-group-status': all ? 'approved' : approved ? 'partly' : 'open', text: all ? t('clash.group.approved') : approved ? t('clash.group.partly', { n: fmt(approved), of: fmt(total) }) : t('clash.group.open') })),
          by ? h('p', { class: 'dm-help dm-small', 'data-clash-group-by': '', text: by }) : null,
          changed.length ? h('p', { class: 'dm-help dm-small', 'data-clash-group-changed': String(changed.length), text: `${t(changed[0].parts ? 'clash.earlier.other' : 'approve.changed.n', { n: changed.length })} ${findings.saidOf(changed[0])}` }) : null,
          given ? h('p', { class: 'dm-help dm-small', 'data-clash-group-earlier': String(given), text: t('clash.earlier.stands', { n: given }) }) : null,
          h('div', { class: 'dm-row-end dm-clash-part' },
            ui.button({ label: t('clash.group.only'), icon: 'eye', size: 'sm', variant: 'ghost', title: t('clash.group.only.hint'), pressed: String(alone), 'data-clash-group-only': '', onClick: () => { view.group = alone ? '' : group.id; sync(); } }),
            resolved ? null : ui.button({ label: t(all ? 'clash.group.unapprove' : 'clash.group.approve'), icon: all ? 'x' : 'circle-check', size: 'sm', title: t(all ? 'clash.group.unapprove.hint' : 'clash.group.approve.hint'), 'data-clash-group-approve': '', onClick: () => approve(ds, group, !all) }),
            resolved ? null : ui.button({ label: t('clash.bcf'), icon: 'download', size: 'sm', title: t('clash.group.bcf.hint'), 'data-clash-group-bcf': '', onClick: () => saveBcf(ds, [group], clash.groupIssue) }),
            resolved || !canSend(ds) ? null : ui.button({ label: t('clash.group.send'), icon: 'upload', size: 'sm', title: t('clash.group.send.hint'), 'data-clash-group-send': '', onClick: signIn.onPress(ds.source.cde.connectorId, () => send(ds, [group], clash.groupIssue, false)) })),
          own ? h('p', { class: 'dm-small', text: [own.clash.a, own.clash.b].map((x) => words.rowWords(x)).join(' – ') }) : null, own ? /** @type {any} */ (proposals).el : null));
      }
      /** Who approved the group's clashes and when it last was, in a line; '' when none is. */
      function byWhom(rows) {
        const given = rows.map((x) => c.work.approved.get(x.key)).filter(Boolean);
        if (!given.length) return '';
        const names = Array.from(new Set(given.map((x) => x.who || t('comments.anonymous')))); const why = Array.from(new Set(given.map((x) => x.why).filter(Boolean)));
        return [t('clash.group.by', { names: names.join(', '), date: i18n.formatDateTime(given.map((x) => x.at).sort().pop()) }), why.length ? `${t('approve.why')}: ${why.join('; ')}` : ''].filter(Boolean).join('. ');
      }
      async function approve(ds, group, on) {
        const said = on ? await approving.ask(t('approve.many', { n: group.rows.length, name: words.rowWords(group.head) })) : {};
        if (!said) return;
        try {
          const server = !!c.result.server;
          Object.assign(c.work, review.standing(await review.approve(ds.id, group.rows, on, Object.assign({ server }, said)), c.work.now.rows, server));
          ui.toast.show(t(on ? 'clash.group.approve.done' : 'clash.group.unapprove.done', { name: words.rowWords(group.head), n: fmt(group.rows.length) }), { kind: 'ok' });
          if (view.group === group.id) view.group = '';
          sync();
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      // ---- 3D --------------------------------------------------------------------------------------------------
      function dropThree() { threeSeq++; if (handle) { handle.destroy(); handle = null; } if (parts) replace(parts.three); }
      /** The files checked drawn as one, as in Bearbeta (viz/model-draw federate), with the model as the host. */
      async function openThree(ds) {
        const my = ++threeSeq; const el = parts.three;
        replace(el, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
        try {
          const draw = D.require('viz/model-draw');
          const own = await draw.meshesOf(ds.id);
          const linked = [];
          for (const f of c.result.files || []) if (f.slot) { const m = await modelLinks.meshesOf(f.datasetId); if (m) linked.push({ slot: f.slot, id: f.datasetId, meshes: m, geo: f.placed.matrix }); }
          const meshes = linked.length ? await draw.federate(own, linked) : own;
          if (my !== threeSeq) return;
          const made = await draw.render(el, { datasetId: ds.id, meshes }, { navigation: true, label: t('model.canvas') });
          if (my !== threeSeq) { made.destroy(); return; }
          el.querySelector('dm-progress')?.remove();
          handle = made;
          showThree();
        } catch (err) { if (my === threeSeq) replace(el, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); }
      }
      /** An element's id in the 3D view: its federated id, or its own in a report from the server; null for one that is gone. */
      const idIn3d = (x, ds) => (x.fid !== undefined ? x.fid : x.datasetId === ds.id ? x.id : null);
      const idsIn3d = (list, ds) => Array.from(new Set(list.flatMap((x) => [idIn3d(x, ds)].concat(idIn3d(x, ds) === null ? [] : x.fids || [])).filter((id) => id !== null)));
      /** The clashes listed alone in the 3D view, the rest faint; the group or the clash chosen in the colours of its BCF view. */
      function showThree() {
        if (!handle || !parts) return;
        const ds = parts.ds;
        const met = touching();
        const listed = idsIn3d((met || shownRows.map((x) => x.clash)).flatMap((x) => [x.a, x.b]), ds);
        handle.setVisible(listed, { ghost: true });
        const pairs = met ? (touch ? [[touch.a, touch.b]] : []) : !chosen ? [] : chosen.row ? [[chosen.row.clash.a, chosen.row.clash.b]] : chosen.group.rows.map((x) => (x.sort.head === 'a' ? [x.clash.a, x.clash.b] : [x.clash.b, x.clash.a]));
        const a = idsIn3d(pairs.map((x) => x[0]), ds); const first = new Set(a); const b = idsIn3d(pairs.map((x) => x[1]), ds).filter((id) => !first.has(id));
        const tk = D.require('viz/theme').tokens();
        handle.setColors(pairs.length ? [{ color: tk.error, ids: a }, { color: tk.warn, ids: b }] : []);
        const fit = pairs.length ? a.concat(b) : listed;
        handle.fit(fit.length ? fit : null);
      }
      /** The elements marked in the model view in Bearbeta: the model's as the selection, and with linked models all by federated id. */
      async function mark(ds, clashes) {
        const own = clash.whereOf({ clashes }, ds.id);
        const made = own ? await D.require('data/selection').setFromWhere(ds.id, own, [], t('model.tool.clash')) : null;
        const ids = idsIn3d(clashes.flatMap((x) => [x.a, x.b]), ds).filter((id) => fed.split(id).slot <= modelLinks.MOST);
        const across = ids.some((id) => fed.isLinked(id));
        if (!made && !across) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: fmt(across ? ids.length : made.rowids.length) }), { kind: 'ok' });
        D.require('data/open-in').open({ store, shell }, ds.id, across ? { openElement: { datasetId: ds.id, id: ids[0], ids } } : {});
      }

      // ---- issues ----------------------------------------------------------------------------------------------
      function colors() {
        const tk = D.require('viz/theme').tokens();
        const hex = (v) => String(v || '').replace(/^#/, '').toUpperCase();
        return { a: hex(tk.error), b: hex(tk.warn) };
      }
      /** The approved among clashes, told with their reasons at the end of an issue. */
      const givenOf = (clashes) => clashes.map((x) => ({ name: [x.a, x.b].map((e) => [e.typ, e.namn].filter(Boolean).join(' ')).join(' – '), by: c.work.approved.get(clash.keyOf(x)) })).filter((x) => x.by);
      const noteOf = (clashes) => findings.noteOf(givenOf(clashes));
      const approversOf = (list) => givenOf(list.flatMap((x) => x.clashes || [x])).map((x) => x.by.who);
      /** Issues through the review before sharing, which is told the names of those who approved what is in them. null when the person cancels. @param {any[]} list @param {any[]} issues @param {any} info ui/share/review `issues` */
      async function reviewed(list, issues, info) {
        return (await D.ensure(['share'], () => D.require('ui/share/review'))).issues(ctx, issues, Object.assign({ names: approversOf(list) }, info));
      }
      /** Clashes or groups saved as a BCF file, an issue each. @param {any} ds @param {any[]} list @param {(x: any, o: any) => Promise<any>} toIssue */
      async function saveBcf(ds, list, toIssue) {
        try {
          // The files of an issue's elements in its topic's header.
          const bcfXml = D.require('data/bcf-xml');
          const header = (issue) => Array.from(new Set(issue.sides.map((x) => x.datasetId))).flatMap((id) => bcfXml.headerOf(dataset(id)));
          const o = { t, scope: clash.scopeOf(ds), colors: colors(), note: noteOf };
          const made = [];
          for (const x of list) made.push(await toIssue(x, o));
          const saved = await (await D.ensure(['share'], () => D.require('ui/share/review'))).saveBcf(ctx, { project: ds.name, file: `${ds.name} ${D.inline(t('model.tool.clash'))}`, cde: ds.source && ds.source.cde, issues: made, names: approversOf(list),
            build: (author, issues) => clash.issuesFile(issues, { t, projectName: ds.name, author, header }) });
          if (!saved) return;
          const done = t('clash.bcf.saved', { n: fmt(list.length), name: saved.name }); shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** Clashes or groups sent as issues to the model's project; a report from the server makes its clashes' issues itself. */
      async function send(ds, list, toIssue, byServer) {
        const cde = ds.source.cde; const project = cde.projectName || cde.projectId;
        try {
          const { opencde, connector } = await signedIn(cde);
          const ok = await ui.dialog.confirm(...D.require('ui/careful').of('clash.send', { n: fmt(list.length), project, host: cde.host }));
          if (!ok) return;
          const said = (n) => { const done = t('clash.send.done', { n: fmt(n), project }); shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' }); };
          if (byServer) { said((await opencde.serverClashTopics(connector, cde.projectId, c.result.server.id, list.map((x) => x.index))).length); return; }
          const ext = (await opencde.extensions(connector, cde.projectId).catch(() => null)) || {};
          const pick = (values, wanted) => { const l = Array.isArray(values) ? values : []; return l.find((x) => wanted.test(String(x))) || l[0] || null; };
          // Each topic tied to the model's file when the server allows it (BCF 3.3.3).
          const file = await opencde.modelFile(connector, cde.projectId, cde, D.require('data/bcf-xml').headerOf(ds)[0]).catch(() => null);
          const o = { t, scope: clash.scopeOf(ds), colors: colors(), note: noteOf };
          let issues = null;
          // Only what tells of an approval is made first and reviewed; a long list is made as it is sent.
          if (noteOf(list.flatMap((x) => x.clashes || [x]))) { const made = []; for (const x of list) made.push(await toIssue(x, o)); issues = await reviewed(list, made, { server: cde.host || '', project }); if (!issues) return; }
          const { sent, known } = await clash.sendIssues(opencde, connector, cde.projectId, issues || list, issues ? async (x) => x : (x) => toIssue(x, o), {
            type: pick(ext.topic_type, /clash|kollision|krock/i), status: pick(ext.topic_status, /open|öppen/i), file, ext,
            onLinkFailed: (err) => shell.log(t('issues.files.failed', { message: String((err && err.message) || err) }), 'warn'),
            onProgress: (done) => { if (done % 5 === 0) shell.log(t('clash.send.progress', { done: fmt(done), total: fmt(list.length) }), 'info'); },
          });
          said(sent);
          if (known) shell.log(t('clash.send.known', { n: known, project }), 'info');
        } catch (err) {
          const msg = String((err && err.message) || err);
          shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' });
        }
      }

      /** Leaves the place it was shown in; the result stays for the next time. */
      function hide() { dropThree(); parts = null; resultEl = null; }
      return { fields, show, hide, ask, state: c, view };
    }
    return { create, LINKED };
  });
})();
