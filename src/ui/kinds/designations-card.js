// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Beteckningar och system* in Kontrollera for an IFC model (PLAN IB-19, F550 a): on a press it reads the reference
 * designations after IEC 81346 in the elements' Tag and the systems the file assigns elements to (data/designations), and shows the
 * designations, the Tags that begin as a designation but have another form, the designations more than one element has, and per
 * system its members and how many have a designation, with the members that lack one when the model uses designations. The
 * designations are written in Bearbeta with Ändra med AI or dm_changeset (set_reference_designation).
 *
 * *Föreslå beteckningar* (PLAN 9 c, F550 c) proposes designations for the elements without one from their storey, system and class
 * (data/designations suggest), for the systems' elements or all, and *Skriv i modellen* writes them as one approved change set
 * (ifc_changeset with set_reference_designation), which is undone as any step. Nothing else changes in the model here.
 *
 * *Installationer* (P-1607) shows the systems and the types with their names and classes in pure IFC (data/system-names), what lacks a
 * name and the Tags several parts share, and proposes Tags of the form system-type-number, written the same way with set_attributes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/designations-card', ['ui/base', 'data/designations', 'ui/kinds/check-memory', 'data/system-names', 'data/model-structure', 'ui/consent-way'], (base, designations, memory, systemNames, structure, consentWay) => {
    const { h, t, replace } = base;
    /** Elements named per list. */
    const SHOWN = 8;
    /** Designations listed. */
    const LISTED = 50;
    const who = (e) => `${e.typ}${e.namn ? ' ' + e.namn : ''} (${e.guid || '#' + e.id})`;

    /** @param {any} ctx @param {any} ds the model dataset */
    function card(ctx, ds) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'designations' });
      const st = { busy: false, error: '', result: /** @type {any} */ (null), scope: 'systems', storey: true, system: true, replace: false, write: /** @type {any} */ (null), tagged: /** @type {any} */ (null) };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.result = null; draw();
        try { st.result = await designations.read(ds.id); if (!st.result.systems.length) st.scope = 'all'; memo.keep(); } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false; draw();
      }
      /** A heading with a badge and the items below it, or nothing when the list is empty. */
      function section(key, items, kind) {
        if (!items.length) return null;
        return h('div', { class: 'dm-stack-xs', 'data-designations-section': key },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('designations.' + key) }), h('dm-badge', { text: String(items.length), kind })),
          h('ul', { class: 'dm-stack-xs' }, items));
      }
      /** The proposals with the choices made. */
      const proposals = () => designations.suggest(st.result.rows, st.result.groups, { scope: /** @type {any} */ (st.scope), storey: st.storey, system: st.system });
      /** *Skriv i modellen*: the proposals as one change set, applied as a step of the dataset's history; then the card reads again. */
      const write = () => apply('write', proposals().items, designations.stepsOf, { scope: st.scope, storey: st.storey, system: st.system });
      /** *Skriv märkningen*: the installations' Tags in the same way. */
      const tag = () => apply('tagged', systemNames.suggest(st.result.names, { replace: st.replace }).items, systemNames.stepsOf, { form: 'system-type-number', replace: st.replace });
      /** @param {'write'|'tagged'} key where what became of it is shown @param {any[]} items @param {(items: any[]) => any[]} stepsOf @param {any} made what the provenance says */
      async function apply(key, items, stepsOf, made) {
        if (!st.result || (st.write && st.write.busy) || (st.tagged && st.tagged.busy) || !items.length) return;
        st.write = null; st.tagged = null; st[key] = { busy: true }; draw();
        try {
          const tools = D.require('ai/write-tools');
          const cs = tools.create(ds.id);
          for (const step of stepsOf(items)) {
            const got = tools.call(cs, step.tool, step.args);
            if (got && got.error) throw new Error(String(got.error));
          }
          await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)),
            provenance: JSON.stringify({ card: 'designations', ...made, at: new Date().toISOString() }), changeset_id: cs.id });
          st[key] = { done: items.length }; if (ui.toast) ui.toast.show(t(key === 'write' ? 'designations.suggest.written' : 'designations.names.written', { n: items.length }), { kind: 'ok' });
          await run();
          return;
        } catch (err) { st[key] = { error: String((err && err.message) || err) }; }
        draw();
      }
      /** The proposals' part: what they are made of, the first of them and Skriv i modellen. */
      function suggestPart() {
        const p = proposals();
        const scope = /** @type {any} */ (h('dm-select', { label: t('designations.suggest.scope'), 'data-designations-scope': '' }));
        scope.options = ['systems', 'all'].map((v) => ({ value: v, label: t('designations.suggest.scope.' + v) }));
        scope.value = st.scope;
        scope.addEventListener('change', () => { st.scope = scope.value; st.write = null; draw(); });
        const toggle = (key) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('designations.suggest.' + key), 'data-designations-aspect': key }));
          sw.checked = st[key];
          sw.addEventListener('change', () => { st[key] = !!sw.checked; st.write = null; draw(); });
          return sw;
        };
        const w = st.write;
        return h('div', { class: 'dm-stack-xs', 'data-designations-suggest': String(p.items.length) },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('designations.suggest.title') }), h('dm-badge', { text: String(p.items.length) })),
          h('p', { class: 'dm-help dm-xs', text: t('designations.suggest.help') }),
          h('div', { class: 'dm-row-wrap' }, scope, toggle('storey'), toggle('system')),
          p.items.length ? h('ul', { class: 'dm-stack-xs' }, p.items.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-designation-proposal': x.designation, text: `${x.designation}: ${who(x.element)}` })))
            : h('p', { class: 'dm-help dm-small', 'data-designations-suggest-none': '', text: t('designations.suggest.none') }),
          p.items.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('designations.suggest.more', { n: p.items.length - SHOWN }) }) : null,
          p.kept ? h('p', { class: 'dm-help dm-xs', 'data-designations-kept': String(p.kept), text: t('designations.suggest.kept', { n: p.kept }) }) : null,
          p.several ? h('p', { class: 'dm-help dm-xs', text: t('designations.suggest.several', { n: p.several }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('designations.suggest.write'), icon: 'pencil', size: 'sm', loading: !!(w && w.busy), disabled: !p.items.length,
            title: t('designations.suggest.write.hint'), 'data-designations-write': '', onClick: write })),
          w && w.error ? h('p', { class: 'dm-error dm-small', 'data-designations-write-error': '', text: w.error }) : null, consentWay.button(w && w.error, write),
          w && w.done ? h('p', { class: 'dm-small', 'data-designations-written': String(w.done), text: t('designations.suggest.written', { n: w.done }) }) : null);
      }
      /** *Installationer*: the systems and types as pure IFC names them, what to see to and the Tags proposed; null without any. */
      function installations() {
        const r = st.result.names; if (!r) return null;
        const p = systemNames.suggest(r, { replace: st.replace }); const w = st.tagged; const none = t('designations.names.none');
        const row = (/** @type {any} */ x, /** @type {string} */ kind) => h('li', { class: 'dm-small', [`data-designations-${kind}`]: x.name || '', 'data-named': String(!!x.name) },
          `${[x.name || none, x.long].filter(Boolean).join(' · ')} (${[x.kind ? structure.kindWords(x.cls, x.kind) : x.cls, t('designations.names.parts', { n: x.n })].join(', ')})`,
          h('div', { class: 'dm-help dm-xs', text: x.classes.length ? x.classes.join(' · ') : t('designations.names.unclassed') }));
        const list = (/** @type {string} */ key, /** @type {any[]} */ all) => (all.length ? h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('designations.names.' + key + 's') }), h('dm-badge', { text: String(all.length) })),
          h('ul', { class: 'dm-stack-xs' }, all.slice(0, LISTED).map((x) => row(x, key))), all.length > LISTED ? h('p', { class: 'dm-help dm-xs', text: t('designations.suggest.more', { n: all.length - LISTED }) }) : null) : null);
        const said = (/** @type {string} */ key, /** @type {number} */ n) => (n ? h('p', { class: 'dm-help dm-xs', 'data-designations-names': key, text: t('designations.names.' + key, { n }) }) : null);
        const sw = /** @type {any} */ (h('dm-switch', { label: t('designations.names.replace'), title: t('designations.names.replace.tip'), 'data-designations-replace': '' }));
        sw.checked = st.replace; sw.addEventListener('change', () => { st.replace = !!sw.checked; st.tagged = null; draw(); });
        return h('div', { class: 'dm-stack-sm', 'data-designations-installations': String(r.findings) },
          h('h4', { text: t('designations.names.title') }), h('p', { class: 'dm-help dm-xs', text: t('designations.names.help') }),
          list('system', r.systems), list('type', r.types),
          r.duplicates.length ? h('ul', { class: 'dm-stack-xs' }, r.duplicates.slice(0, SHOWN).map((/** @type {any} */ x) => h('li', { class: 'dm-small', 'data-designations-double': x.tag, text: t('designations.names.double', { tag: x.tag, list: x.elements.slice(0, SHOWN).map(who).join(', ') }) }))) : null,
          said('several', r.several), said('outside', r.outside), said('untyped', r.untyped),
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow dm-small', text: t('designations.names.tags') }), h('dm-badge', { text: String(p.items.length), 'data-designations-tags': String(p.items.length) })),
          p.items.length ? h('ul', { class: 'dm-stack-xs' }, p.items.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-designations-tag': x.tag, text: `${x.tag}: ${who(x.element)}` }))) : null,
          p.items.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('designations.suggest.more', { n: p.items.length - SHOWN }) }) : null,
          said('kept', p.kept), said('unnamed', p.unnamed), p.kept || st.replace ? sw : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('designations.names.write'), icon: 'tags', size: 'sm', loading: !!(w && w.busy), disabled: !p.items.length, title: t('designations.names.write.tip'), 'data-designations-tag-write': '', onClick: tag })),
          w && w.error ? h('p', { class: 'dm-error dm-small', 'data-designations-tag-error': '', text: w.error }) : null, consentWay.button(w && w.error, tag),
          w && w.done ? h('p', { class: 'dm-small', 'data-designations-tagged': String(w.done), text: t('designations.names.written', { n: w.done }) }) : null);
      }
      function draw() {
        const r = st.result;
        let body = null;
        if (r) {
          const invalid = r.invalid.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-designation-invalid': String(x.element.id), text: `${x.tag}: ${who(x.element)}` }));
          const duplicates = r.duplicates.slice(0, SHOWN).map((x) => h('li', { class: 'dm-small', 'data-designation-duplicate': x.designation, text: `${x.designation}: ${x.elements.slice(0, SHOWN).map(who).join(', ')}` }));
          const systems = r.systems.map((s) => h('li', { class: 'dm-small', 'data-designation-system': s.name, 'data-missing': String(s.missing.length) },
            t('designations.system.row', { name: s.name, members: s.members, designated: s.designated }),
            s.missing.length ? h('div', { class: 'dm-help dm-xs', text: t('designations.system.missing', { list: s.missing.slice(0, SHOWN).map(who).join(', ') + (s.missing.length > SHOWN ? ' …' : '') }) }) : null));
          const listed = r.designations.slice(0, LISTED).map((x) => h('li', { class: 'dm-small', 'data-designation': x.designation, text: `${x.designation}: ${x.elements.slice(0, 3).map(who).join(', ')}${x.elements.length > 3 ? ' …' : ''}` }));
          body = [
            h('p', { class: 'dm-small', 'data-designations-findings': String(r.findings), text: r.findings ? t('designations.summary.findings', { n: r.findings }) : r.used ? t('designations.summary.ok', { n: r.designations.length }) : t('designations.summary.none') }),
            section('invalid', invalid, 'error'),
            section('duplicates', duplicates, 'warn'),
            section('systems', systems, null),
            section('list', listed, 'ok'),
            r.other ? h('p', { class: 'dm-help dm-xs', 'data-designations-other': String(r.other), text: t('designations.other', { n: r.other }) }) : null,
            suggestPart(),
            installations(),
          ];
        }
        replace(el,
          h('h3', { text: t('designations.title') }),
          h('p', { class: 'dm-help', text: t('designations.help') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('designations.run'), icon: 'tags', size: 'sm', loading: st.busy, title: t('designations.run.hint'), 'data-designations-run': '', onClick: run })),
          st.error ? h('p', { class: 'dm-error dm-small', 'data-designations-error': '', text: st.error }) : null,
          body);
      }
      draw();
      const memo = memory.of(el, ds, 'designations', { run, get: () => st.result, error: () => st.error, found: (r) => memory.counted(r.findings + (r.names ? r.names.findings : 0), { tried: r.rows.length }), set: (r) => { if (st.busy) return; st.result = r; if (!r.systems.length) st.scope = 'all'; draw(); } });
      return el;
    }
    return { card };
  });
})();
