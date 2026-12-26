// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Regler med paragraf* in Kontrollera for an IFC model (PLAN 28 step 7, P5): on the person's press the wheel measures the
 * model (data/rule-library.measure, which may start Python as the other cards do) and data/rule-library tries the measures against
 * its rules. Each rule shows its section, its status and the elements, worst first, and on a second press the section's text in force
 * from Boverket's statute book (api/bfs, with consent), with a warning when the rule's words no longer stand in it. The card always
 * says that it is a support and that a person says which doors and ramps a section applies to. *Som IDS-fil* makes the rules an IDS
 * dataset (data/rule-library toIds), one specification per rule named by its section, and *Gör kontrollpunkter* makes a control
 * point per rule that found elements (data/control-plan fromRules). Nothing in the model's file changes, except on *Skriv i modellen*.
 * The rules on windows, hanging parts and the plot are measured in the geometry; when it cannot be read the card says so.
 * A building with a difference in level and no lift is asked about (P-366): new, altered or moved, its dwellings and its storeys decide
 * whether the rule on lifts is met, by the law of the case's day; without the answers it is to judge.
 * With stairs in the model the card adds what BFS 2024:9 2 kap. 11 § asks of guards where young children can be, as information:
 * the model does not say where children are.
 * *Byggnadsklass* (PLAN 30 c) gives each building its class Br0–Br3 of the fire rules (data/fire-class) from its storeys above and
 * below ground and its building area as the wheel reads them, which the person can change, and from what the person says: whether
 * it is a one- or two-dwelling house or a complementary building to one, whether people stay on the top storey, and how many
 * entresols are not counted. *Skriv i modellen* writes the class in Pset_BuildingCommon.FireProtectionClass as one approved change
 * set (ifc_changeset), which is undone as any step.
 * In a country the app holds no rules for the card measures the same things and lists them, held against nothing (B-289); what is
 * Boverket's own (the class, the IDS file, the control points, the sections) shows only with the Swedish rules.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/rules-card', ['ui/base', 'data/rule-library', 'data/fire-class', 'ui/collapsible', 'ui/kinds/check-memory', 'data/ruleset-choice', 'ui/analysis/rule-date', 'ui/consent-way', 'data/rule-dates', 'data/rulesets'], (base, library, fireClass, _collapsible, memory, choice, ruleDate, consentWay, dates, rulesets) => {
    const { h, t, i18n, replace } = base;
    const BADGE = { ok: 'ok', warn: 'warn', fail: 'error', unknown: null, none: null, measured: null };
    /** Elements shown per rule. */
    const SHOWN = 5;
    /** Those to look at first. */
    const ORDER = ['fail', 'warn', 'unknown', 'ok', 'measured'];
    const nameOf = library.titleOf;

    /** A rule's measure in words. @param {any} rule @param {number|null} v @param {any} [also] */
    const valueOf = (rule, v, also) => (rule.form === 'range' && v !== null && also && also[0] !== null
      ? t('rulelib.value.range', { a: i18n.formatNumber(v, { maximumFractionDigits: 2 }), b: i18n.formatNumber(also[0], { maximumFractionDigits: 2 }) }) : rule.also && v !== null && also && also.every((x) => x !== null)
      ? t('rulelib.value.size', { a: i18n.formatNumber(v, { maximumFractionDigits: 2 }), b: also.map((x) => i18n.formatNumber(x, { maximumFractionDigits: 2 })).join(' × ') })
      : v === null ? t('rulelib.value.none') : rule.unit === 'ratio' && !(v > 0) ? t('rulelib.value.level') : rule.unit === 'ratio' ? t('rulelib.value.slope', { n: i18n.formatNumber(1 / v, { maximumFractionDigits: 1 }) }) : rule.unit === 'count' ? t('rulelib.value.count', { n: v }) : rule.unit === 'm2' ? t('rulelib.value.area', { v: i18n.formatNumber(v, { maximumFractionDigits: 1 }) }) : t('rulelib.value.metres', { v: i18n.formatNumber(v, { maximumFractionDigits: 2 }) }));

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'rules' });
      const st = { law: '', busy: false, error: '', geometry: '', results: /** @type {any[]|null} */ (null), buildings: /** @type {any[]} */ ([]), answers: /** @type {Record<string, any>} */ ({}), sections: /** @type {Record<string, any>} */ ({}), ids: /** @type {any} */ (null), points: /** @type {any} */ (null) };
      /** The case's day and which edition holds then, with a warning when the rules in effect are of another (data/rule-dates). */
      const dated = h('div');
      async function drawDate() {
        const ruled = ['access', 'safety', 'fire'].filter((s) => choice.ruledBy(s, 'SE')); const editions = ruled.map((s) => choice.current(s).set.key);
        /** The subjects that go by an edition, where the others go by another (K50). @param {string} k */
        const by = (k) => { const own = ruled.filter((s) => choice.current(s).set.key === k); return own.length < ruled.length ? own : []; };
        // Editions mixed between the subjects: the one the case may not use is told of first.
        const made = await Promise.all(Array.from(new Set(editions)).map((k) => ruleDate.create(ds, 'building', k, () => { drawDate().catch((err) => D.log('rules-card', err)); }, by(k))));
        const one = made.find((m) => m.el.querySelector('[data-rule-other]')) || made[0];
        // How the rules follow an altered building, and where a dwelling needs a lift, by the law of the case's day (P-366).
        const law = one ? dates.editions('works', one.day).open[0] : ''; const changed = law !== st.law; st.law = law; if (changed && st.results) draw();
        if (!one && choice.ruledBy('access', 'DE')) { const el2 = await ruleDate.abroad(ds, 'access', () => { drawDate().catch((err) => D.log('rules-card', err)); }); if ((choice.current('access').set || {}).state === 'HE') el2.append(h('p', { class: 'dm-help dm-small', 'data-rules-same': '', text: t('ruledate.same.he') })); replace(dated, el2); return; }
        replace(dated, one ? one.el : null, one ? h('p', { class: 'dm-help dm-small', 'data-rules-works': law, text: [t('rulelib.works.' + law), choice.ruledBy('access', 'SE') ? t('rulelib.works.lift.' + law) : ''].filter(Boolean).join(' ') }) : null);
      }
      /** The buildings the rule on lifts is not met in, as they were measured; by the Swedish rules of 2024 alone. */
      const liftless = () => { const r = st.law && (st.results || []).find((x) => x.rule.id === 'level-lift' && !x.rule.bare); return r ? r.items.filter((/** @type {any} */ x) => x.status === 'fail' && st.answers[x.guid]).map((/** @type {any} */ x) => x.guid) : []; };
      /** What a building's lift comes to by the answers and the law of the case's day. @param {string} guid */
      const liftOf = (guid) => { const a = st.answers[guid]; const { lift } = /** @type {any} */ (rulesets.WORKS.find((w) => w.key === st.law)); return Object.assign(library.liftOf({ storeys: a.storeys === undefined ? a.above : a.storeys, work: a.work || '', homes: a.homes || '' }, lift), { limit: a.work === 'new' ? lift.new : lift.altered }); };
      /** The results with what the person has said of the buildings. */
      const judged = () => { const ask = liftless(); return ask.length ? library.restated(/** @type {any[]} */ (st.results), 'level-lift', (x) => (ask.includes(x.guid) ? liftOf(x.guid).status : null)) : st.results || []; };
      const guide = () => { const all = judged(); if (all.some((r) => !r.rule.bare)) D.require('data/process-guide').mark(ds.id, 'rules', { ok: !all.some((r) => r.status === 'fail') }).catch((err) => D.log('process-guide', err)); };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.results = null; draw();
        try {
          const measures = await library.measure(ds.id);
          st.results = library.evaluate(measures); st.geometry = String(measures.geometry_error || '');
          st.buildings = Array.isArray(measures && measures.buildings) ? measures.buildings : [];
          for (const b of st.buildings) {
            // What the person has said of the building stands when the rules are tried again.
            const own = (st.answers[b.guid] || {}).own || {};
            st.answers[b.guid] = Object.assign({ above: b.above ?? null, below: b.below ?? null, area: b.footprint ?? null, kind: fireClass.kindOf(b.occupancy),
              topNoStay: false, entresols: 0, occupancy: '', place: '', people: null, attic: false, walled: false, written: null, busy: false, error: '' }, own, { own });
          }
          guide();
          memo.keep();
        } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      async function show(rule) {
        const s = st.sections[rule.id] = { busy: true, error: '', got: null };
        draw();
        try { s.got = await library.verify(rule); } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; draw();
      }
      /** The rules as an IDS file among the datasets, named by the file's title. */
      async function asIds() {
        if (st.ids && st.ids.busy) return;
        st.ids = { busy: true }; draw();
        try {
          const title = `${choice.current('access').country}-Dataspatium_Regler`;
          const xml = library.toIds({ title, rules: library.inEffect(), instructions: (rule) => `${nameOf(rule)}. ${t('rulelib.ids.instr.' + rule.measure)}` });
          const file = new File([xml], title + '.ids', { type: 'application/xml' });
          const meta = await D.require('data/remade').make((d) => d.kind === 'ids' && !!d.source && d.source.fileName === file.name, title, (name) => D.require('io/import').run(file, { format: 'ids' }, null, name));
          st.ids = { name: meta.name || title, id: meta.id };
        } catch (err) { st.ids = { error: String((err && err.message) || err) }; }
        draw();
      }
      /** A control point per rule that found elements, in the model's control plan. */
      async function toPoints() {
        if (!st.results || (st.points && st.points.busy)) return;
        st.points = { busy: true }; draw();
        try { st.points = { made: await D.require('data/control-plan').fromRules(ds.id, judged()) }; } catch (err) { st.points = { error: String((err && err.message) || err) }; }
        draw();
      }
      /** A count or area the person typed: a number not below nought, or null when the field is empty. */
      const typed = (raw) => { const x = String(raw || '').replace(/[\s  ]/g, '').replace(',', '.'); if (!x) return null; const n = Number(x); return Number.isFinite(n) && n >= 0 ? n : null; };
      /** The edition of the fire rules the workspace uses. */
      const edition = () => { const { set } = choice.current('fire'); return set ? set.key : ''; };
      /** The class written in the model as one approved change set: Pset_BuildingCommon.FireProtectionClass on the building. */
      async function writeClass(b, cls) {
        const a = st.answers[b.guid];
        if (a.busy) return;
        a.busy = true; a.error = ''; draw();
        try {
          const tools = D.require('ai/write-tools');
          const cs = tools.create(ds.id);
          const step = fireClass.stepFor(b.guid, cls);
          const got = tools.call(cs, step.tool, step.args);
          if (got && got.error) throw new Error(String(got.error));
          await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)),
            provenance: JSON.stringify({ card: 'fireclass', section: fireClass.reference(fireClass.classOf(a, edition())), at: new Date().toISOString() }), changeset_id: cs.id });
          a.written = fireClass.LABELS[cls]; b.fire_class = a.written;
          // Only the building's class is another, so what was tried holds for the model as it is now, also in the card made anew for it.
          memo.keep(); if (ui.toast) ui.toast.show(t('fireclass.written', { cls: a.written }), { kind: 'ok' });
        } catch (err) { a.error = String((err && err.message) || err); }
        a.busy = false; draw();
      }
      /** What the person says of a building. */
      const say = (a, key, v) => { a[key] = v; a.own = Object.assign({}, a.own, { [key]: v }); a.written = null; draw(); };
      /** The questions the rule on lifts depends on, for a building without one, and what the answers come to. @param {string} guid */
      function liftPart(guid) {
        const a = st.answers[guid]; const b = st.buildings.find((x) => x.guid === guid) || {}; const got = liftOf(guid);
        const told = (/** @type {string} */ key, /** @type {any} */ v) => { say(a, key, v); guide(); memo.keep(); };
        const pick = (/** @type {string} */ key, /** @type {string[]} */ list) => {
          const x = /** @type {any} */ (h('dm-select', { label: t('rulelib.lift.' + key), 'data-rules-lift': key })); x.options = [{ value: '', label: t('rulelib.lift.unsaid') }].concat(list.map((v) => ({ value: v, label: t(`rulelib.lift.${key}.${v}`) }))); x.value = a[key] || '';
          x.addEventListener('change', () => told(key, x.value)); return x;
        };
        const storeys = /** @type {any} */ (h('dm-input', { label: t('rulelib.lift.storeys'), title: t('rulelib.lift.storeys.tip'), inputmode: 'numeric', 'data-rules-lift': 'storeys' })); const n = a.storeys === undefined ? a.above : a.storeys;
        storeys.value = n === null || n === undefined ? '' : String(n); storeys.addEventListener('change', () => told('storeys', typed(storeys.value)));
        return h('div', { class: 'dm-stack-xs', 'data-rules-lift-building': guid, 'data-rules-lift-why': got.why }, st.buildings.length > 1 ? h('strong', { class: 'dm-small', text: b.label || guid }) : null,
          h('div', { class: 'dm-row-wrap' }, pick('work', ['new', 'altered', 'moved']), pick('homes', ['only', 'mixed', 'none']), storeys),
          h('p', { class: 'dm-small', role: 'status', text: t('rulelib.lift.why.' + got.why, { limit: got.limit }) + (got.why === 'few' && a.work === 'new' ? ' ' + t('rulelib.lift.why.few.new') : '') }));
      }
      /** A building's class: the counts and what the person says, the class with its section, and Skriv i modellen. */
      function buildingPart(b) {
        const a = st.answers[b.guid];
        const older = edition() === 'bbr'; const c = fireClass.classOf(a, edition());
        const number = (key, attrs) => {
          const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('fireclass.' + key), inputmode: 'decimal', 'data-fireclass-field': key }, attrs || {})));
          el.value = a[key] === null || a[key] === undefined ? '' : String(a[key]);
          el.addEventListener('change', () => say(a, key, typed(el.value)));
          return el;
        };
        const kind = /** @type {any} */ (h('dm-select', { label: t('fireclass.kind'), 'data-fireclass-field': 'kind' }));
        kind.options = fireClass.KINDS.map((k) => ({ value: k, label: t('fireclass.kind.' + k) }));
        kind.value = a.kind;
        kind.addEventListener('change', () => say(a, 'kind', kind.value));
        const flag = (/** @type {string} */ key) => {
          const x = /** @type {any} */ (h('dm-switch', { label: t('fireclass.' + key), 'data-fireclass-field': key })); x.checked = a[key];
          x.addEventListener('change', () => say(a, key, !!x.checked)); return x;
        };
        const pick = (/** @type {string} */ key, /** @type {Array<{value: string, label: string}>} */ options) => {
          const x = /** @type {any} */ (h('dm-select', { label: t('fireclass.' + key), 'data-fireclass-field': key })); x.options = [{ value: '', label: '–' }].concat(options); x.value = a[key];
          x.addEventListener('change', () => say(a, key, x.value)); return x;
        };
        // BBR 5:22 goes by the occupancy class, and asks more only where that decides (P-1588).
        const asked = !older ? [flag('topNoStay')] : [pick('occupancy', fireClass.OCCUPANCY.map((o) => ({ value: o, label: t('banalys.occupancy.' + o) }))),
          ['2B', '2C'].includes(a.occupancy) ? pick('place', ['ground', 'upper'].map((x) => ({ value: x, label: t('fireclass.place.' + x) }))) : null, ['2B', '2C'].includes(a.occupancy) ? number('people') : null,
          a.occupancy === '3' ? flag('attic') : null, c.above === 2 ? flag('walled') : null];
        const result = c.cls === null
          ? h('p', { class: 'dm-small', 'data-fireclass-needs': c.needs.join(' '), text: t('fireclass.needs.' + c.needs[0]) })
          : h('p', { class: 'dm-small', 'data-fireclass-class': c.label, text: t(older ? 'fireclass.result.bbr' : 'fireclass.result', { cls: c.label, ref: fireClass.reference(c), above: i18n.formatNumber(c.above ?? 0), below: i18n.formatNumber(c.below ?? 0) }) + (c.note ? ' ' + t('fireclass.note.' + c.note) : '') });
        return h('div', { class: 'dm-stack-xs', 'data-fireclass-building': b.guid },
          h('strong', { class: 'dm-small', text: b.label }),
          Number(b.by_level) > 0 ? h('p', { class: 'dm-help dm-xs', 'data-fireclass-by-level': String(b.by_level), text: t('fireclass.byLevel', { n: b.by_level }) }) : null,
          h('div', { class: 'dm-row-wrap' }, number('above'), older ? null : number('below'), number('area'), number('entresols')),
          h('div', { class: 'dm-row-wrap' }, kind, ...asked),
          result,
          b.fire_class ? h('p', { class: 'dm-help dm-xs', 'data-fireclass-model': b.fire_class, text: t('fireclass.inModel', { cls: b.fire_class }) }) : null,
          c.cls !== null && b.fire_class !== c.label ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('fireclass.write'), icon: 'pencil', size: 'sm', variant: 'ghost', loading: a.busy,
            title: t('fireclass.write.hint', { cls: c.label }), 'data-fireclass-write': b.guid, onClick: () => writeClass(b, /** @type {number} */ (c.cls)) })) : null,
          a.written ? h('p', { class: 'dm-help dm-xs', 'data-fireclass-written': a.written, text: t('fireclass.written', { cls: a.written }) }) : null,
          a.error ? h('p', { class: 'dm-error dm-small', 'data-fireclass-error': '', text: a.error }) : null, c.cls === null ? null : consentWay.button(a.error, () => writeClass(b, /** @type {number} */ (c.cls))));
      }
      function classPart() {
        if (!st.results || !st.buildings.length || !choice.ruledBy('fire', 'SE') || !(choice.figures('fire').values || {}).classArea) return null;
        return h('div', { class: 'dm-stack-sm', 'data-fireclass': '' },
          h('h4', { text: t('fireclass.title') }),
          h('p', { class: 'dm-help dm-xs', text: t(edition() === 'bbr' ? 'fireclass.help.bbr' : 'fireclass.help') }),
          st.buildings.map(buildingPart));
      }
      /** The section's text in force, its version and source, and whether the rule's words still stand in it. */
      function sectionPart(rule) {
        const s = st.sections[rule.id];
        if (!s) return null;
        if (s.busy) return h('p', { class: 'dm-help dm-xs', text: t('rulelib.section.loading') });
        if (s.error) return h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-error dm-small', 'data-rules-section-error': rule.id, text: s.error }), consentWay.button(s.error, () => show(rule)));
        const sec = s.got.section;
        if (s.got.kept) {
          return h('div', { class: 'dm-stack-xs', 'data-rules-section': rule.id }, h('strong', { class: 'dm-small', text: s.got.label }), h('p', { class: 'dm-small dm-pre-wrap', text: sec.text || library.unquoted(rule) }),
            h('p', { class: 'dm-help dm-xs' }, t('rulelib.quote', { written: rule.written }) + ' ', h('a', { href: sec.link, target: '_blank', rel: 'noopener', text: rule.regulation.forfattning })));
        }
        return h('div', { class: 'dm-stack-xs', 'data-rules-section': rule.id, 'data-rules-changed': String(s.got.changed) },
          s.got.changed ? h('p', { class: 'dm-error dm-small', text: t('rulelib.changed', { written: rule.written, quote: rule.quote }) }) : h('p', { class: 'dm-help dm-xs', text: t('rulelib.unchanged', { written: rule.written }) }),
          h('strong', { class: 'dm-small', text: s.got.label }), h('p', { class: 'dm-small dm-pre-wrap', 'data-bfs-text': '', text: sec.text }),
          h('p', { class: 'dm-help dm-xs', text: t(sec.updated ? 'bfs.source.line' : 'bfs.source.line.undated', { link: sec.link || library.reference(rule), inforce: sec.inForce || '–', updated: sec.updated || '–' }) }));
      }
      function rulePart(r) {
        const rule = r.rule;
        const counts = ['fail', 'warn', 'unknown', 'ok'].filter((k) => r.counts[k]).map((k) => t('rulelib.count.' + k, { n: i18n.formatNumber(r.counts[k]) })).join(' · ');
        const measured = r.items.filter((x) => x.status === 'measured'); const ends = rule.bare && measured.length ? [measured[0], measured[measured.length - 1]].map((x) => valueOf(rule, x.value, x.also)) : [];
        const said = ends.length ? [t('rulelib.count.measured', { n: i18n.formatNumber(measured.length), values: ends[0] === ends[1] ? ends[0] : t('rulelib.value.between', { a: ends[0], b: ends[1] }) }), counts].filter(Boolean).join(' · ') : counts;
        const shown = r.items.filter((x) => x.status !== 'ok').slice(0, SHOWN);
        const rest = r.items.filter((x) => x.status !== 'ok').length - shown.length;
        return h('div', { class: 'dm-stack-xs', 'data-rules-rule': rule.id, 'data-rules-status': r.status },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: nameOf(rule) }), h('dm-badge', { text: t('rulelib.status.' + r.status), kind: BADGE[r.status] })),
          rule.bare ? null : h('p', { class: 'dm-help dm-xs', text: library.reference(rule) + ' · ' + library.helpOf(rule) }),
          said ? h('p', { class: 'dm-small', 'data-rules-counts': '', text: said }) : null,
          shown.length ? h('ul', { class: 'dm-stack-xs' }, shown.map((x) => h('li', { class: x.status === 'fail' ? 'dm-small dm-error' : 'dm-small', 'data-rules-item': x.guid, 'data-rules-item-status': x.status, text: `${x.label} (${x.guid}): ${valueOf(rule, x.value, x.also)}` }))) : null,
          rest > 0 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(rest) }) }) : null,
          h('div', { class: 'dm-row-wrap' }, shown.some((x) => x.guid) ? ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', size: 'sm', title: t('modelhealth.mark.hint'), 'data-rules-mark': rule.id, onClick: () => mark(r) }) : null,
            rule.bare ? null : ui.button({ label: t('rulelib.section'), icon: 'book-open', size: 'sm', loading: !!(st.sections[rule.id] && st.sections[rule.id].busy), title: t(rule.foreign ? 'rulelib.section.hint.kept' : 'rulelib.section.hint'), 'data-rules-show': rule.id, onClick: () => show(rule) })),
          rule.id === 'level-lift' && !rule.bare ? liftless().map(liftPart) : null, sectionPart(rule));
      }
      /** The elements that do not meet a rule, marked in Bearbeta. */
      async function mark(r) {
        const guids = r.items.filter((x) => x.status !== 'ok' && x.guid).map((x) => x.guid);
        const made = await D.require('data/selection').setFromWhere(ds.id, `guid in (${guids.map(() => '?').join(', ')})`, guids, nameOf(r.rule));
        ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
        if (made) { store.set({ selectedId: ds.id }); shell.activate('bearbeta'); }
      }
      /** How many of the rules there was something to try for are met: the answer's first words (P-2400). */
      const metOf = () => { const tried = judged().filter((r) => !['none', 'measured'].includes(r.status)); return { met: tried.filter((r) => r.status === 'ok').length, of: tried.length }; };
      /** How the rules came out, those to look at first; what the model has nothing for is folded. */
      function resultPart() {
        const all = judged(); const of = (s) => all.filter((r) => r.status === s);
        const none = of('none');
        const { met, of: tried } = metOf();
        return h('div', { class: 'dm-stack-sm' },
          tried ? h('strong', { 'data-rules-met': `${met}/${tried}`, text: t('rulelib.met', { n: met, of: i18n.formatNumber(tried) }) }) : null,
          h('div', { class: 'dm-row-wrap', 'data-rules-summary': '' }, ORDER.filter((s) => of(s).length).map((s) => h('dm-badge', { kind: BADGE[s], text: `${t('rulelib.status.' + s)} ${i18n.formatNumber(of(s).length)}` }))),
          ORDER.flatMap(of).map(rulePart),
          none.length ? h('dm-collapsible', { heading: t('rulelib.status.none'), count: i18n.formatNumber(none.length), closed: '', memory: 'kontrollera.rules', fold: 'none', 'data-rules-none': '' }, h('div', { class: 'dm-stack-sm' }, none.map(rulePart))) : null);
      }
      function draw() {
        const ruled = library.inEffect().filter((r) => !r.bare).length > 0; const { set } = choice.current('access'); const coming = set && set.coming;
        const standards = ['access', 'safety', 'fire'].flatMap((s) => (choice.current(s).set || {}).standards || []);
        replace(el,
          h('h3', { text: t('rulelib.title') }),
          h('p', { class: 'dm-help', text: t(!ruled ? 'rulelib.help.plain' : choice.ruledBy('access', 'SE') || choice.ruledBy('safety', 'SE') || choice.ruledBy('fire', 'SE') ? 'rulelib.help' : 'rulelib.help.country') }),
          coming ? h('p', { class: 'dm-warn dm-small', 'data-rules-coming': coming, text: t('rulesets.coming.' + coming) }) : null,
          D.require('ui/settings/country').lackingPart(),
          standards.length ? h('p', { class: 'dm-help dm-small', 'data-rules-standards': '', text: t('rulesets.standards.text', { names: standards.join(', ') }) }) : null,
          dated,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('rulelib.run'), icon: 'ruler', size: 'sm', loading: st.busy, title: t('rulelib.run.hint'), 'data-rules-run': '', onClick: run }),
            !ruled ? null : ui.button({ label: t('rulelib.ids'), icon: 'list-checks', size: 'sm', variant: 'ghost', loading: !!(st.ids && st.ids.busy), title: t('rulelib.ids.hint'), 'data-rules-ids': '', onClick: asIds })),
          st.ids && st.ids.error ? h('p', { class: 'dm-error dm-small', 'data-rules-ids-error': '', text: st.ids.error }) : null,
          st.ids && st.ids.id ? h('p', { class: 'dm-help dm-xs', 'data-rules-ids-done': st.ids.id, text: t('rulelib.ids.done', { name: st.ids.name }) }) : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-rules-error': '', text: st.error }) : null, consentWay.button(st.error, run),
          st.results && st.geometry ? h('p', { class: 'dm-help dm-small', 'data-rules-geometry-error': '', text: t('rulelib.geometry.none', { reason: st.geometry }) }) : null,
          st.results ? resultPart() : null,
          // The guards where young children can be (2 kap. 11 §): information when the model has stairs, never a finding.
          st.results && st.results.some((r) => r.rule.id === 'stair-headroom' && !r.rule.bare && r.items.length) ? h('p', { class: 'dm-help dm-xs', 'data-rules-guards': '', text: t('rulelib.stairs.guards') }) : null,
          classPart(),
          st.results && st.results.some((r) => !r.rule.bare && r.items.length) ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('rulelib.points'), icon: 'square-check', size: 'sm', variant: 'ghost',
            loading: !!(st.points && st.points.busy), title: t(st.results.some((r) => r.rule.foreign) ? 'rulelib.points.hint.country' : 'rulelib.points.hint'), 'data-rules-points': '', onClick: toPoints })) : null,
          st.points && st.points.error ? h('p', { class: 'dm-error dm-small', 'data-rules-points-error': '', text: st.points.error }) : null,
          st.points && typeof st.points.made === 'number' ? h('p', { class: 'dm-help dm-xs', 'data-rules-points-made': String(st.points.made), text: t('rulelib.points.made', { n: st.points.made }) }) : null,
          st.results && ruled ? h('p', { class: 'dm-help dm-xs', text: t('rulelib.support') }) : null);
      }
      draw(); drawDate().catch((err) => D.log('rules-card', err));
      /** Whether a kept answer was made with the rules in effect: another country's is told of in the list, not shown. */
      const here = (results) => { const now = library.inEffect(); return results.every((r) => now.some((x) => x.id === r.rule.id && !!x.bare === !!r.rule.bare)); };
      const memo = memory.of(el, ds, 'rules', { run, error: () => st.error, get: () => (st.results ? { results: st.results, geometry: st.geometry, buildings: st.buildings, answers: st.answers } : null),
        found: (v) => (v.results.every((r) => r.rule.bare) ? { state: 'measured', count: v.results.reduce((n, r) => n + r.counts.measured, 0) } : Object.assign(memory.counted(judged().filter((r) => r.status === 'fail' || r.status === 'warn').length, { tried: judged().filter((r) => r.status !== 'none').length }), { unknown: judged().filter((r) => r.status === 'unknown').length }, metOf())), set: (v) => { if (!st.busy && here(v.results)) { Object.assign(st, v); draw(); } } });
      return el;
    }
    return { card, valueOf };
  });
})();
