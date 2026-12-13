// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Beteckningar och system* in Kontrollera for an IFC model (PLAN IB-19, F550 a): on a press it reads the reference
 * designations after IEC 81346 in the elements' Tag and the systems the file assigns elements to (data/designations), and shows the
 * designations, the Tags that begin as a designation but have another form, the designations more than one element has, and per
 * system its members and how many have a designation, with the members that lack one when the model uses designations. The
 * designations are written in Bearbeta with Ändra med AI or dm_changeset (set_reference_designation); nothing changes here.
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
      const st = { busy: false, error: '', result: /** @type {any} */ (null) };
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
