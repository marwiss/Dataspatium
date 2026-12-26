// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The need of information (LOIN, ISO 7817-1) in Kontrollera, for a model and for a table that is a matrix of it (P-2657, B-382): the
 * requirements of a list (data/loin-matrix), each stated against an existing standard or a person's own table with the designation that
 * source has; the form for a new one, in the standard's three parts; the requirements the model states itself, and a requirement put in
 * the model as IFC's own entities through Ändringar (data/loin-model); and the register of standards and scales (data/loin-standards),
 * where an own table is chosen. The information asked for goes out as an IDS 1.0 file, with what could not go along told (data/loin-ids, P-2662). No level is computed and none is proposed: a person judges the form with the object before them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /* loaded only: ui/collapsible */
  D.define('ui/kinds/loin-card', ['ui/base', 'ui/basic', 'ui/overlays', 'data/loin-matrix', 'data/loin-standards', 'data/loin-model', 'data/loin-review', 'data/loin-stale', 'data/loin-ids', 'data/open-in', 'ui/kinds/loin-approve', 'ui/collapsible'], (base, basic, overlays, matrix, standards, inModel, review, stale, out, openIn, approve) => {
    const { h, t, i18n, replace } = base;
    /** Requirements shown at once. */
    const SHOWN = 30;
    const words = (/** @type {any} */ err) => String((err && err.message) || err);
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** The parts of the form in ISO 7817-1's order. @type {Array<[string, string[]]>} */
    const PARTS = [['what', ['element', 'predefinedtype', 'klassifikation']], ['why', ['syfte', 'skede', 'leverantor', 'mottagare', 'ursprung']],
      ['geometry', ['uppbyggnad', 'detaljering', 'dimensionalitet', 'lage', 'utseende', 'parametrik']], ['information', ['egenskap', 'ids_fil']], ['documentation', ['dokument']]];

    /** What is written and open, by dataset: the mode is drawn anew whenever a dataset of the workspace changes, and a requirement half written stays. @type {Map<string, any>} */
    const states = new Map();

    /** @param {any} ctx shell context @param {any} ds an IFC model, or a table that is a matrix */
    function create(ctx, ds) {
      const { store, shell } = ctx; const datasets = D.require('data/datasets'); const model = ds.kind === 'model' ? ds : null;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'loin-need' });
      const s = states.get(ds.id) || { list: model ? '' : ds.id, lists: /** @type {any[]} */ ([]), rows: /** @type {any[]} */ ([]), counts: /** @type {Map<string, number[]>} */ (new Map()), far: /** @type {any[]} */ ([]), old: /** @type {any} */ (null), turn: 0, stated: /** @type {any[]|null} */ (null), own: /** @type {any[]} */ ([]), designations: /** @type {any[]} */ ([]), texts: /** @type {Map<string, string>} */ (new Map()),
        values: /** @type {Record<string, string>} */ ({}), tables: /** @type {any} */ (null), pick: /** @type {any} */ (null), columns: /** @type {any[]} */ ([]), open: /** @type {Record<string, boolean>} */ ({ new: true }), error: '', actor: '', unread: '', need: '', rest: false, busy: false, all: false, at: '', live: null, answered: 0 };
      states.set(ds.id, s); s.live = draw; if (s.at !== str(ds.updatedAt)) { s.at = str(ds.updatedAt); s.stated = null; }
      const workspace = () => store.get().datasets.filter((/** @type {any} */ d) => !d.trashed);
      const schema = () => { const x = str(model && model.model && model.model.schema).toUpperCase(); return x.startsWith('IFC2X') ? 'IFC2X3' : x.startsWith('IFC4') && !x.startsWith('IFC4X3') ? 'IFC4' : 'IFC4X3'; };

      /** The lists of the workspace: the tables with a matrix's columns. */
      async function findLists() {
        const out = [];
        for (const d of workspace()) if (!d.kind || d.kind === 'table') { try { if (matrix.isMatrix((await datasets.columns(d.id)).map((/** @type {any} */ c) => c.name))) out.push(d); } catch (err) { D.log('loin-card', d.id, err); } }
        return out;
      }
      async function load() {
        s.turn++; s.old = null;
        try {
          s.own = standards.own(await datasets.list());
          if (model) { s.lists = await findLists(); if (!s.lists.some((d) => d.id === s.list)) s.list = s.lists.length ? s.lists[0].id : ''; if (!s.stated) s.stated = await inModel.stated(model.id).catch((err) => { D.log('loin-card', err); return []; }); }
          s.rows = s.list ? await matrix.rowsOf(s.list) : [];
          const counts = new Map(); if (model) for (const r of s.rows) { const key = whatOf(r); if (!counts.has(key)) counts.set(key, await inModel.elementsFor(model.id, r.element, r.predefinedtype)); } s.counts = counts; s.far = model ? await review.progress(model.id, s.rows) : []; s.answered = model ? (await review.answers(model.id)).size : 0;
          await readTexts(); await readDesignations(); s.unread = '';
        } catch (err) { s.unread = words(err); }
        draw(); void lookAgain();
      }
      /** How many of the answers no longer fit what is read of their objects, told when it is known. */
      async function lookAgain() {
        const turn = ++s.turn; if (!model || !s.rows.length) return;
        try { const got = await stale.count(model.id, s.rows, { live: () => s.turn === turn }); if (!got || s.turn !== turn) return; s.old = got; if (s.live && (got.read < got.of || got.rows.some((/** @type {any} */ x) => x.stale))) s.live(); } catch (err) { D.log('loin-card', 'look again', err); }
      }
      /** What the own tables say of the designations the rows have. */
      async function readTexts() {
        const texts = new Map();
        for (const r of s.rows) { const x = s.own.find((o) => standards.isOf(o, r.standard)); const key = JSON.stringify([r.standard, r.element, r.beteckning]); if (!x || texts.has(key)) continue; const got = (await standards.designations(x, r.element)).find((d) => d.designation === r.beteckning); texts.set(key, got ? got.text : ''); }
        s.texts = texts;
      }
      async function readDesignations() { const x = s.own.find((o) => standards.isOf(o, s.values.standard)); s.designations = x ? await standards.designations(x, str(s.values.element)) : []; }
      const whatOf = (/** @type {any} */ r) => str(r.element) + (str(r.predefinedtype) ? '.' + str(r.predefinedtype) : '');
      const run = async (/** @type {() => Promise<any>} */ work) => { if (s.busy) return; s.busy = true; s.error = ''; try { await work(); } catch (err) { s.error = words(err); shell.log(s.error, 'error'); } s.busy = false; draw(); };
      /** A new list, empty: a table as any other, which leaves as CSV., and stands beside the model, which stays in view. */
      const emptyList = () => datasets.create({ name: t('loin.need.list.name'), description: t('loin.need.list.about'), columns: matrix.columns(), rows: [], source: { kind: 'derived', beside: true } });
      const newList = () => run(async () => {
        const meta = await emptyList(); s.list = meta.id; s.open.new = true; shell.log(t('loin.table.saved', { name: meta.name }), 'ok'); await load();
      });
      const add = () => run(async () => {
        const v = s.values; if (!/^ifc[a-z0-9]+$/i.test(str(v.element))) throw new Error(t('loin.need.err.element')); if (!str(v.syfte)) throw new Error(t('loin.need.err.purpose')); if (str(v.beteckning) && !str(v.standard)) throw new Error(t('loin.need.err.source'));
        if (!s.list) { const meta = await emptyList(); s.list = meta.id; }
        await matrix.add(s.list, v); overlays.toast.show(t('loin.need.added', { what: whatOf(v) }), { kind: 'ok' });
        // The purpose, the stage and who it is between are mostly the same for the next one.
        s.values = Object.fromEntries(['standard', 'syfte', 'skede', 'leverantor', 'mottagare', 'ursprung'].map((k) => [k, v[k] || ''])); await load();
      });
      const put = (/** @type {any} */ r) => {
        const ids = s.counts.get(whatOf(r)) || []; if (!ids.length) return; const stated = s.stated || []; const old = schema() === 'IFC2X3';
        if (/@/.test(s.actor)) { s.error = t('loin.need.err.actor'); draw('stalls'); return; } s.error = '';
        if (inModel.holds(stated, inModel.stepsOf(r, ids, old))) { overlays.toast.show(t('loin.need.put.already'), { kind: 'info' }); return; }
        openIn.open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps: inModel.stepsOf(r, ids, old, stated.map((/** @type {any} */ o) => o.name), { actor: s.actor, standard: standards.documentOf(r.standard, s.own) }) } });
      };

      const fold = (/** @type {string} */ key, /** @type {any} */ heading, /** @type {any} */ count, /** @type {any[]} */ ...parts) => {
        const box = h('dm-collapsible', Object.assign({ heading, 'data-loin-part': key }, count === null ? {} : { count: i18n.formatNumber(count) }, s.open[key] ? {} : { closed: '' }), ...parts);
        box.addEventListener('toggle', (ev) => { const d = /** @type {any} */ (ev.target); if (d && typeof d.open === 'boolean' && d.closest('[data-loin-part]') === box) { s.open[key] = d.open; if (key === 'ids' && d.open) needTables(); } }, true);
        return box;
      };
      /** One requirement: what it is of and against which source, why and between whom, and its aspects. */
      function requirement(/** @type {any} */ r) {
        const text = s.texts.get(JSON.stringify([r.standard, r.element, r.beteckning])); const ids = model ? s.counts.get(whatOf(r)) || [] : [];
        const source = [r.standard, r.beteckning || r.lod].filter(Boolean).join(', '); const far = model ? s.far[s.rows.indexOf(r)] : null; const old = model && s.old && s.old.rows.length === s.rows.length ? s.old.rows[s.rows.indexOf(r)] : null; const at = far && far.of ? far.next === null ? ids[0] : far.next : null;
        return h('li', { class: 'dm-stack-xs', 'data-loin-need-row': whatOf(r) },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: whatOf(r) || t('loin.need.noelement') }), model ? h('dm-badge', { text: t('loin.need.count', { n: ids.length }), 'data-loin-need-count': String(ids.length) }) : null),
          source ? h('p', { class: 'dm-small', 'data-loin-need-source': '', text: source }) : null, text ? h('p', { class: 'dm-help dm-small', 'data-loin-need-text': '', text }) : null,
          h('p', { class: 'dm-help dm-xs', text: ['syfte', 'skede', 'leverantor', 'mottagare', 'ursprung'].filter((k) => r[k]).map((k) => `${t('loin.matrix.col.' + k)}: ${r[k]}`).join(' · ') }),
          inModel.ASPECTS.filter(([k]) => r[k]).map(([k]) => h('p', { class: 'dm-xs', 'data-loin-need-aspect': k, text: `${t('loin.matrix.col.' + k)}: ${r[k]}` })),
          far && far.of ? h('p', { class: 'dm-small', 'data-loin-need-far': `${far.done}/${far.of}/${far.no}`, text: [t('loin.review.far', { done: i18n.formatNumber(far.done), of: i18n.formatNumber(far.of) }), far.no ? t('loin.review.far.no', { n: i18n.formatNumber(far.no) }) : ''].filter(Boolean).join(' ') }) : null,
          old && old.stale ? h('p', { class: 'dm-warn dm-xs', 'data-loin-need-stale': `${old.stale}/${old.given}`, text: t('loin.review.stale', { n: old.stale, of: i18n.formatNumber(old.given) }) }) : null,
          model && ids.length ? h('div', { class: 'dm-row-wrap' }, at && openIn.hasRita() ? basic.button({ label: t('loin.review.look'), icon: 'shapes', size: 'sm', variant: 'ghost', title: t('loin.review.look.tip'), 'data-loin-need-look': '', onClick: () => { openIn.open(ctx, ds.id, { openModelObject: { datasetId: ds.id, id: at, needs: true } }); } }) : null, basic.button({ label: t('loin.need.put'), icon: 'box', size: 'sm', variant: 'ghost', title: t('loin.need.put.tip'), 'data-loin-need-put': '', onClick: () => put(r) })) : null);
      }

      /** The organisation that sets the requirements put in the model: said once for the card, never guessed from who needs the information. */
      function actor() {
        const x = /** @type {any} */ (h('dm-input', { label: t('loin.need.actor'), title: t('loin.need.actor.tip'), help: t('loin.need.actor.help'), maxlength: '200', 'data-loin-need-field': 'stalls' })); x.value = s.actor;
        x.addEventListener('input', () => { s.actor = str(x.value); }); return x;
      }

      /** The schemas' tables, once: for the form's suggestions and the IDS file. @param {string} [focus] */
      const needTables = (focus) => { if (!s.tables) D.require('data/ids-lint').tables().then((/** @type {any} */ got) => { s.tables = got; draw(focus); }).catch((/** @type {any} */ err) => { s.error = words(err); draw(); }); };
      function form() {
        const set = (/** @type {string} */ key, /** @type {string} */ v) => { s.values[key] = v; };
        const classes = () => { const e = s.tables && s.tables[schema()] && s.tables[schema()].entities; return e || {}; };
        const field = (/** @type {string} */ key) => {
          const x = /** @type {any} */ (h('dm-input', { label: t('loin.matrix.col.' + key), title: t('loin.need.tip.' + key), inline: '', 'data-loin-need-field': key })); x.value = s.values[key] || '';
          x.addEventListener('input', () => set(key, String(x.value || ''))); return x;
        };
        const fields = Object.fromEntries(PARTS.flatMap(([, keys]) => keys).map((k) => [k, field(k)]));
        const types = () => { const e = classes()[str(s.values.element).toUpperCase()]; fields.predefinedtype.suggestions = e && Array.isArray(e.p) ? e.p.filter((/** @type {string} */ p) => p !== 'NOTDEFINED') : []; };
        fields.element.suggestions = Object.keys(classes()).filter((k) => Array.isArray(classes()[k].p)).map((k) => String(classes()[k].n || k)).sort(); types();
        fields.element.addEventListener('change', () => { types(); if (s.own.some((o) => o.value === s.values.standard)) readDesignations().then(() => draw()); });
        // Asked for the first time the form is used: the schema's tables come from a worker.
        fields.element.addEventListener('focusin', () => needTables('element'), { once: true });
        fields.ursprung = basic.select(t('loin.matrix.col.ursprung'), [{ value: '', label: '–' }, ...matrix.ORIGINS.map((/** @type {string} */ o) => ({ value: o, label: t('loin.origin.' + o) }))], s.values.ursprung || '', (/** @type {string} */ v) => set('ursprung', v), { title: t('loin.need.tip.ursprung'), inline: '', 'data-loin-need-field': 'ursprung' });
        const common = standards.LIST.filter((x) => x.state !== 'replaced').map((x) => ({ value: standards.nameOf(x), label: standards.nameOf(x) + (x.state === 'draft' ? ` (${t('loin.std.state.draft')})` : '') }));
        const standard = basic.select(t('loin.matrix.col.standard'), [{ value: '', label: t('loin.need.nostandard') }, ...s.own.map((x) => ({ value: x.value, label: x.value })), ...common], s.values.standard || '', (/** @type {string} */ v) => { set('standard', v); set('beteckning', ''); readDesignations().then(() => draw()); }, { title: t('loin.need.tip.standard'), inline: '', 'data-loin-need-field': 'standard' });
        const own = s.own.some((x) => x.value === s.values.standard); const chosen = s.designations.find((d) => d.designation === s.values.beteckning);
        const designation = own ? basic.select(t('loin.matrix.col.beteckning'), [{ value: '', label: '–' }, ...s.designations.map((d) => ({ value: d.designation, label: d.designation }))], s.values.beteckning || '', (/** @type {string} */ v) => { set('beteckning', v); draw(); }, { title: t('loin.need.tip.beteckning'), inline: '', 'data-loin-need-field': 'beteckning' }) : field('beteckning');
        const part = ([/** @type {string} */ key, /** @type {string[]} */ keys]) => h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t('loin.need.part.' + key) }, h('strong', { class: 'dm-small', text: t('loin.need.part.' + key) }), h('div', { class: 'dm-field-grid' }, keys.map((k) => fields[k])));
        return h('div', { class: 'dm-stack-sm', 'data-loin-need-form': '' },
          h('div', { class: 'dm-field-grid' }, standard, designation), chosen && chosen.text ? h('p', { class: 'dm-help dm-small', 'data-loin-own-text': '', text: chosen.text }) : null,
          PARTS.map(/** @type {any} */ (part)),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('loin.need.add'), icon: 'plus', size: 'sm', loading: s.busy, title: t('loin.need.add.tip'), 'data-loin-need-add': '', onClick: add })));
      }

      /** The information asked for as an IDS file: of which need, how much of it goes along, and what is left with why. */
      function idsPart() {
        const needs = out.needs(s.rows); if (!needs.some((x) => x.key === s.need)) s.need = ''; const name = () => ((s.lists.find((d) => d.id === s.list) || ds).name) + (s.need ? ' ' + needs.find((x) => x.key === s.need).label.replace(/ · /g, ' ') : '');
        const got = s.tables ? out.make(s.rows, s.tables, { title: name(), need: s.need }) : null; if (!got) return h('p', { class: 'dm-help dm-small', role: 'status', text: t('object.reading') });
        const save = () => run(async () => { const meta = await D.require('io/import').run(new File([got.xml], name().replace(/[\\/:*?"<>|]+/g, '-') + '.ids', { type: 'application/xml' }), { format: 'ids', beside: true }, null, name()); overlays.toast.show(t('loin.ids.made', { name: meta.name }), { kind: 'ok', action: { label: t('kontrollera.ids.show'), onClick: () => { store.set({ selectedId: meta.id }); shell.activate('kontrollera'); } } }); });
        const keep = () => run(async () => { const table = out.tableOf(got.left); const meta = await datasets.create({ name: t('loin.ids.rest.name', { name: name() }), description: t('loin.ids.rest.about'), columns: table.columns, rows: table.rows, source: { kind: 'derived', from: [s.list], beside: true } }); overlays.toast.show(t('loin.table.saved', { name: meta.name }), { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { openIn.open(ctx, meta.id); } } }); });
        const shown = s.rest ? got.left : got.left.slice(0, SHOWN);
        return h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('loin.ids.help') }),
          needs.length > 1 ? basic.select(t('loin.ids.need'), [{ value: '', label: t('loin.ids.need.all', { n: i18n.formatNumber(s.rows.length) }) }, ...needs.map((x) => ({ value: x.key, label: `${x.label || t('loin.ids.need.none')} (${i18n.formatNumber(x.rows)})` }))], s.need, (/** @type {string} */ v) => { s.need = v; draw(); }, { title: t('loin.ids.need.tip'), 'data-loin-ids-need': '' }) : null,
          h('p', { class: 'dm-small', role: 'status', 'data-loin-ids-sum': `${got.specifications}/${got.properties}`, text: got.xml ? t('loin.ids.sum', { n: i18n.formatNumber(got.specifications), p: i18n.formatNumber(got.properties) }) : t('loin.ids.nothing') }),
          got.left.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('loin.ids.left', { n: i18n.formatNumber(got.left.length) }) }), h('ul', { class: 'dm-stack-xs', 'data-loin-ids-left': String(got.left.length) }, shown.map((x) => h('li', { class: 'dm-xs' }, h('span', { text: `${t('loin.ids.row', { n: i18n.formatNumber(x.row) })} ${x.what ? x.what + ' · ' : ''}${t('loin.matrix.col.' + x.part)}: ${x.text}. ` }), h('span', { class: 'dm-help', text: t('loin.ids.why.' + x.why) })))),
            got.left.length > shown.length ? basic.button({ label: t('loin.need.more', { n: i18n.formatNumber(got.left.length - shown.length) }), size: 'sm', variant: 'ghost', title: t('tip.more'), onClick: () => { s.rest = true; draw(); } }) : null) : null,
          h('div', { class: 'dm-row-wrap' }, got.xml ? basic.button({ label: t('loin.ids.make'), icon: 'list-checks', size: 'sm', loading: s.busy, title: t('loin.ids.make.tip'), 'data-loin-ids-make': '', onClick: save }) : null,
            got.left.length ? basic.button({ label: t('loin.ids.keep'), icon: 'table', size: 'sm', variant: 'ghost', title: t('loin.ids.keep.tip'), 'data-loin-ids-keep': '', onClick: keep }) : null));
      }

      /** The register: a line each, with the way to the source. */
      function register() {
        let names = /** @type {any} */ (null); try { names = new Intl.DisplayNames([i18n.language()], { type: 'region' }); } catch (_err) { /* the code then */ }
        const country = (/** @type {string} */ c) => (c ? (names && names.of(c)) || c : t('loin.std.international'));
        const line = (/** @type {any} */ x) => h('li', { class: 'dm-stack-xs', 'data-loin-standard': x.id },
          h('div', { class: 'dm-row' }, h('a', { class: 'dm-grow dm-small', href: x.url, target: '_blank', rel: 'noopener noreferrer', title: t('loin.std.open.tip'), text: standards.nameOf(x) }), x.state === 'valid' ? null : h('dm-badge', { kind: x.state === 'draft' ? 'warn' : null, text: t('loin.std.state.' + x.state) })),
          h('p', { class: 'dm-help dm-xs', text: [x.publisher, country(x.country), t('loin.std.covers.' + x.covers), i18n.has('loin.std.terms.' + x.terms) ? t('loin.std.terms.' + x.terms) : x.terms].join(' · ') }));
        return h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('loin.std.help', { date: i18n.formatDate(standards.READ) }) }), h('ul', { class: 'dm-stack-sm' }, standards.LIST.map(line)));
      }

      async function choose(/** @type {string} */ id) {
        if (!id) { s.pick = null; draw(); return; } const d = await datasets.get(id);
        s.columns = await datasets.columns(id); s.pick = Object.assign({ id, name: d.name, edition: '' }, standards.guess(s.columns), d.requirementTable || {}); draw();
      }
      /** A person's own standard: a table of the workspace or a file, and which of its columns are what. */
      function ownPart() {
        const tables = workspace().filter((/** @type {any} */ d) => (!d.kind || d.kind === 'table') && d.id !== s.list); const p = s.pick;
        const input = /** @type {any} */ (h('input', { type: 'file', accept: '.csv,.tsv,.txt,.xlsx', hidden: '', 'aria-label': t('loin.own.file'), 'data-loin-own-file': '' }));
        input.addEventListener('change', () => { const f = input.files && input.files[0]; if (f) void run(async () => { const meta = await D.require('io/import').run(f, { beside: true }, null, f.name.replace(/\.[^.]+$/, '')); await choose(meta.id); }); });
        const text = (/** @type {string} */ key) => { const x = /** @type {any} */ (h('dm-input', { label: t('loin.own.' + key), title: t('loin.own.' + key + '.tip'), inline: '', 'data-loin-own-field': key })); x.value = p[key] || ''; x.addEventListener('input', () => { p[key] = String(x.value || ''); }); return x; };
        const column = (/** @type {string} */ key) => basic.select(t('loin.own.' + key), [{ value: '', label: '–' }, ...s.columns.map((c) => ({ value: c.name, label: c.label || c.sourceName || c.name }))], p[key] || '', (/** @type {string} */ v) => { p[key] = v; }, { title: t('loin.own.' + key + '.tip'), inline: '', 'data-loin-own-field': key });
        const keep = () => run(async () => { await standards.mark(p.id, p); overlays.toast.show(t('loin.own.kept', { name: standards.nameOf(p) }), { kind: 'ok' }); s.pick = null; await afterMark(); });
        const drop = (/** @type {any} */ x) => run(async () => { await standards.mark(x.id, null); await afterMark(); });
        return h('div', { class: 'dm-stack-sm', 'data-loin-own': '' }, h('p', { class: 'dm-help dm-small', text: t('loin.own.help') }),
          s.own.length ? h('ul', { class: 'dm-stack-xs' }, s.own.map((x) => h('li', { class: 'dm-row', 'data-loin-own-row': x.name }, h('span', { class: 'dm-grow dm-small', text: x.value }), basic.button({ label: t('loin.own.drop', { name: x.value }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('loin.own.drop.tip'), 'data-loin-own-drop': '', onClick: () => drop(x) })))) : null,
          h('div', { class: 'dm-row-wrap' }, tables.length ? basic.select(t('loin.own.table'), [{ value: '', label: '–' }, ...tables.map((/** @type {any} */ d) => ({ value: d.id, label: d.name }))], p ? p.id : '', (/** @type {string} */ v) => { void choose(v); }, { title: t('loin.own.table.tip'), 'data-loin-own-table': '' }) : null,
            basic.button({ label: t('loin.own.file'), icon: 'upload', size: 'sm', title: t('loin.own.file.tip'), 'data-loin-own-open': '', onClick: () => input.click() }), input),
          p ? h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-field-grid' }, text('name'), text('edition'), column('element'), column('designation'), column('text')),
            h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('loin.own.keep'), icon: 'check', size: 'sm', loading: s.busy, title: t('loin.own.keep.tip'), 'data-loin-own-keep': '', onClick: keep }))) : null);
      }
      /** The mark is read from the dataset's own metadata, which the store's list follows a moment later. */
      async function afterMark() { const now = await datasets.list(); s.own = standards.own(now); if (s.values.standard && !s.own.some((o) => o.value === s.values.standard) && !standards.LIST.some((x) => standards.nameOf(x) === s.values.standard)) s.values.standard = s.values.beteckning = ''; await readTexts(); await readDesignations(); }

      /** What a requirement in the model says of its purpose, who sets it and its document. @param {any} o */
      const told = (o) => [o.intent ? h('p', { class: 'dm-xs', 'data-loin-stated-intent': '', text: `${t('loin.matrix.col.syfte')}: ${o.intent}` }) : null, o.actor ? h('p', { class: 'dm-xs', 'data-loin-stated-actor': '', text: `${t('loin.need.actor')}: ${o.actor}` }) : null,
        o.document ? h('p', { class: 'dm-xs', 'data-loin-stated-document': '' }, `${t('loin.need.document')}: `, o.document.url ? h('a', { href: o.document.url, target: '_blank', rel: 'noopener noreferrer', title: o.document.url, text: o.document.name }) : o.document.name, o.document.status ? ` (${t('ai.change.objective.status.' + o.document.status)})` : '') : null];
      /** @param {string} [focus] the field that keeps the focus */
      function draw(focus) {
        if (s.live !== draw) { s.live(focus); return; } // The mode has drawn a newer card of the same.
        const typed = document.activeElement && el.contains(document.activeElement) ? document.activeElement.closest('[data-loin-need-field]') : null; const key = focus || (typed ? typed.getAttribute('data-loin-need-field') : '');
        const rows = s.all ? s.rows : s.rows.slice(0, SHOWN);
        replace(el, h('h3', { text: t('loin.title') }), h('p', { class: 'dm-help dm-small', text: t('loin.need.help') }),
          s.error || s.unread ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-loin-need-error': '', text: s.error || s.unread }) : null,
          model ? h('div', { class: 'dm-row-wrap' }, s.lists.length ? basic.select(t('loin.need.list'), s.lists.map((d) => ({ value: d.id, label: d.name })), s.list, (/** @type {string} */ v) => { s.list = v; void load(); }, { title: t('loin.need.list.tip'), 'data-loin-need-list': '' }) : null,
            basic.button({ label: t('loin.need.list.new'), icon: 'plus', size: 'sm', title: t('loin.need.list.new.tip'), 'data-loin-need-new': '', onClick: newList }),
            s.list ? basic.button({ label: t('import.open.bearbeta'), icon: 'table', size: 'sm', variant: 'ghost', title: t('loin.need.open.tip'), 'data-loin-need-open': '', onClick: () => { openIn.open(ctx, s.list); } }) : null) : null,
          model && s.rows.some((r) => (s.counts.get(whatOf(r)) || []).length) ? actor() : null,
          rows.length ? h('ul', { class: 'dm-stack-sm', 'data-loin-need-rows': String(s.rows.length) }, rows.map(requirement)) : h('p', { class: 'dm-help dm-small', 'data-loin-need-none': '', text: t('loin.need.none') }),
          model && s.rows.length && s.answered ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('loin.approve.do'), icon: 'circle-check', size: 'sm', loading: s.busy, title: t('loin.approve.do.tip'), 'data-loin-approve-open': '', onClick: () => run(() => approve.ask(ctx, ds, s.rows)) })) : null,
          s.old && s.old.read < s.old.of ? h('p', { class: 'dm-help dm-xs', 'data-loin-need-read': '', text: t('loin.review.stale.most', { read: i18n.formatNumber(s.old.read), of: i18n.formatNumber(s.old.of) }) }) : null,
          s.rows.length > rows.length ? basic.button({ label: t('loin.need.more', { n: i18n.formatNumber(s.rows.length - rows.length) }), size: 'sm', variant: 'ghost', title: t('tip.more'), onClick: () => { s.all = true; draw(); } }) : null,
          fold('new', t('loin.need.new'), null, form()), s.rows.some((r) => r.egenskap) ? fold('ids', t('loin.ids.title'), null, idsPart()) : null,
          model && s.stated && s.stated.length ? fold('stated', t('loin.need.stated'), s.stated.length, h('p', { class: 'dm-help dm-small', text: t('loin.need.stated.help') }), h('ul', { class: 'dm-stack-sm' }, s.stated.map((o) => h('li', { class: 'dm-stack-xs', 'data-loin-stated': String(o.id) },
            h('strong', { class: 'dm-small', text: o.name || '#' + o.id }), o.source ? h('p', { class: 'dm-small', 'data-loin-stated-source': '', text: o.source }) : null, told(o), o.text ? h('p', { class: 'dm-help dm-xs', text: o.text }) : null,
            o.aspects.map((/** @type {any} */ a) => h('p', { class: 'dm-xs', 'data-loin-stated-aspect': a.key, text: `${a.key ? t('loin.matrix.col.' + a.key) : a.name}: ${a.value}` })), h('p', { class: 'dm-help dm-xs', text: t('loin.need.count', { n: o.objects }) }))))) : null,
          fold('own', t('loin.own.title'), s.own.length, ownPart()), fold('register', t('loin.std.title'), standards.LIST.length, register()));
        if (key) { const f = el.querySelector(`[data-loin-need-field="${key}"] :is(input, select)`); if (f) /** @type {any} */ (f).focus({ preventScroll: true }); }
      }
      draw(); void load();
      return { el, load, shown: load };
    }
    return { create };
  });
})();
