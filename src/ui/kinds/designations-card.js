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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/designations-card', ['ui/base', 'data/designations'], (base, designations) => {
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
      const st = { busy: false, error: '', result: /** @type {any} */ (null), scope: 'systems', storey: true, system: true, write: /** @type {any} */ (null) };
      async function run() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.result = null; draw();
        try { st.result = await designations.read(ds.id); } catch (err) { st.error = String((err && err.message) || err); }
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
      async function write() {
        if (!st.result || (st.write && st.write.busy)) return;
        const p = proposals();
        if (!p.items.length) return;
        st.write = { busy: true }; draw();
        try {
          const tools = D.require('ai/write-tools');
          const cs = tools.create(ds.id);
          for (const step of designations.stepsOf(p.items)) {
            const got = tools.call(cs, step.tool, step.args);
            if (got && got.error) throw new Error(String(got.error));
          }
          await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(tools.toWheel(cs)),
            provenance: JSON.stringify({ card: 'designations', scope: st.scope, storey: st.storey, system: st.system, at: new Date().toISOString() }), changeset_id: cs.id });
          st.write = { done: p.items.length };
          await run();
          return;
        } catch (err) { st.write = { error: String((err && err.message) || err) }; }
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
          w && w.error ? h('p', { class: 'dm-error dm-small', 'data-designations-write-error': '', text: w.error }) : null,
          w && w.done ? h('p', { class: 'dm-small', 'data-designations-written': String(w.done), text: t('designations.suggest.written', { n: w.done }) }) : null);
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
      return el;
    }
    return { card };
  });
})();
