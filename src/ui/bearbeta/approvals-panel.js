// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Godkännanden (P-478, ifc-model-ops' set_approval): the model's approvals as IFC holds them, each an IfcApproval with its status,
 * level and day, with how many elements it releases and *Markera* to see them in the model. *Släpp* makes a step for the marked
 * elements or for a control area of the model (a zone, a storey); *Ändra* puts an approval in the form, to change its status or add
 * to it; *Märk som overifierade* and *Märk som verifierade* (P-429) tell what nobody has checked, by an approval too; *Ta ut markerade* takes elements out, and *Ta bort* takes all of them out once the person confirms. The steps go into
 * Ändringar: nothing is written in the model until the change set is approved. A person is named only when somebody writes the name (B-310).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/approvals-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-approvals', 'ui/approval-person'], (base, basic, overlays, approvals, people) => {
    const { h, t, i18n, replace } = base;
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const keyOf = (x) => x.identifier || x.name;

    /**
     * @param {{datasetId: string, picked: () => Array<number|string>, add: (name: string, args: any) => any, mark: (ids: number[]) => void, pending?: () => any[], confirm?: (text: string, options: any) => Promise<boolean>, onDone?: () => void}} options
     *   picked: the elements marked in the view; add: a step into Ändringar ({error} when refused); mark: elements to mark in the view
     */
    function create(options) {
      const blank = () => ({ name: '', identifier: '', status: t('model.approvals.released'), level: '', date: today(), what: '', requested_by: '', given_by: '', people: { requested_by: people.blank(), given_by: people.blank() }, had: /** @type {any} */ ({}) });
      const s = { loading: true, error: '', note: '', at: 'new', facts: /** @type {any} */ (null), gone: false, form: blank() };
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-model-approvals': '' });
      const list = () => approvals.withSteps(s.facts ? s.facts.approvals : [], options.pending ? options.pending() : [], s.facts ? s.facts.areas : []);
      const areas = () => ((s.facts && s.facts.areas) || []).filter((x) => x.holds > 0);
      const find = (key) => list().find((x) => keyOf(x) === key);
      const fail = (key) => { s.error = t(key); s.note = ''; render(); return false; };

      async function refresh() {
        s.loading = !s.facts; s.error = ''; render();
        try { s.facts = await approvals.read(options.datasetId); } catch (err) { s.error = String((err && err.message) || err); }
        if (s.gone) return;
        s.loading = false; render();
      }
      /** Steps into Ändringar, at most as many objects in each as the core takes; the first refusal stops them, in its own words. */
      function steps(args, ids, note) {
        for (const part of approvals.chunks(ids)) {
          const out = options.add('set_approval', Object.assign({}, args, { ids: part })) || {};
          if (out.error) { s.error = String(out.error); s.note = ''; render(); return false; }
        }
        s.error = ''; s.note = note; waiting = waits(); render();
        if (options.onDone) options.onDone();
        return true;
      }
      const argsOf = (x, more) => Object.assign({ name: x.name || x.identifier, identifier: x.identifier || null, status: null, level: null, description: null, date: null }, more || {});
      /** Who asks and who gives, as the form says it: a role left as it was is not touched. */
      const roles = (f) => Object.assign({}, ...[['requested_by', 'asker'], ['given_by', 'giver']].map(([role, key]) => {
        const had = { firm: f.had[key] || '', person: f.had[key + 'Person'] || null }; const now = f.people[role]; const firm = f[role].trim();
        if (firm === had.firm && approvals.personText({ given: now.given.trim(), family: now.family.trim() }) === approvals.personText(had.person)) return {};
        return approvals.roleArgs(role, firm, now, had);
      }));
      /** Släpp: the marked elements or the area chosen, under the form's approval; one that is there may change without anything marked. */
      function release() {
        s.at = 'new';
        const f = s.form; const area = areas().find((x) => String(x.id) === f.what);
        const name = f.name.trim() || (area ? area.n : '');
        if (!name) return fail('model.approvals.err.name');
        if (f.date && !DAY.test(f.date)) return fail('model.approvals.err.day');
        if (!f.date && /^IFC2X3/.test((s.facts && s.facts.schema) || '')) return fail('model.approvals.err.ifc2x3');
        const known = list().find((x) => (f.identifier.trim() ? x.identifier === f.identifier.trim() : x.name === name));
        const ids = area ? [area.id] : options.picked().slice();
        const on = ids.length ? ids : known ? known.ids.slice(0, 1) : [];
        if (!on.length) return fail('model.approvals.err.none');
        const ok = steps(argsOf({ name, identifier: f.identifier.trim() }, { status: f.status.trim() || null, level: f.level.trim() || null, date: f.date || null, ...roles(f) }), on, t('model.approvals.made', { name }));
        if (ok) { s.form = blank(); render(); }
        return ok;
      }
      /** Ta ut markerade: the marked elements out of an approval that names them. @param {string} key */
      function take(key) {
        s.at = 'list';
        const x = find(key); if (!x) return false;
        const named = new Set(x.ids); const ids = options.picked().filter((id) => named.has(Number(id)));
        if (!ids.length) return fail('model.approvals.err.not.named');
        return steps(argsOf(x, { remove: true }), ids, t('model.approvals.taken', { n: ids.length, name: x.name || key }));
      }
      /** Ta bort: the approval and its relations, once the person confirms; the elements stay. @param {string} key */
      async function drop(key) {
        const x = find(key); if (!x || !x.ids.length) return false;
        const ask = options.confirm || ((text, o) => overlays.dialog.confirm(text, o));
        if (!(await ask(t('model.approvals.remove.confirm', { name: x.name || key }), { danger: true, okLabel: t('model.approvals.remove') }))) return false;
        s.at = 'list';
        return steps(argsOf(x, { remove: true }), x.ids, t('model.approvals.removed', { name: x.name || key }));
      }
      /**
       * Märk som overifierade and Märk som verifierade (P-429) for the marked elements. Either name is a day's, since an approval has one
       * day for all it holds. @param {boolean} verified
       */
      function verify(verified) {
        s.at = 'verify';
        const ids = Array.from(new Set(options.picked().map(Number)));
        if (!ids.length) return fail('model.approvals.err.marked');
        const day = today(); const nameOf = (v) => t(v ? 'model.approvals.verified.name' : 'model.approvals.unverified.name', { date: day });
        const all = list(); const known = new Set(approvals.unverified(all));
        if (verified && !ids.some((id) => known.has(id))) return fail('model.approvals.err.not.unverified');
        const on = verified ? ids.filter((id) => known.has(id)) : ids;
        const made = approvals.verifySteps(all, on, verified, { name: nameOf(verified), other: nameOf(!verified), status: t(verified ? 'model.approvals.verified' : 'model.approvals.unverified'), date: day });
        const note = t(verified ? 'model.approvals.verified.made' : 'model.approvals.unverified.made', { n: on.length });
        for (const one of made) if (!steps(one.args, one.ids, note)) return false;
        return true;
      }
      function edit(key) {
        const x = find(key); if (!x) return;
        s.form = { name: x.name, identifier: x.identifier, status: x.status, level: x.level, date: x.date || today(), what: '', requested_by: x.asker || '', given_by: x.giver || '', people: { requested_by: Object.assign(people.blank(), x.askerPerson), given_by: Object.assign(people.blank(), x.giverPerson) }, had: x };
        s.error = ''; s.note = ''; render();
        const first = /** @type {any} */ (el.querySelector('[data-model-approvals-field="status"]'));
        if (first) { if (first.scrollIntoView) first.scrollIntoView({ block: 'nearest' }); first.focus(); }
      }

      const field = (key, attrs) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('model.approvals.' + key), 'data-model-approvals-field': key }, attrs || {})));
        input.value = s.form[key];
        const keep = () => { s.form[key] = String(input.value || ''); };
        input.addEventListener('input', keep); input.addEventListener('change', keep);
        return input;
      };
      const small = (key, icon, what, onClick) => basic.button({ label: t('model.approvals.' + what), icon, size: 'sm', variant: 'ghost', title: t(`model.approvals.${what}.tip`), ['data-model-approval-' + what]: key, onClick });
      function part(x) {
        const key = keyOf(x);
        // A zone or a storey released is told by its name: it is no element to count.
        const whole = areas().filter((a) => x.ids.includes(a.id)).map((a) => a.n || a.c);
        const facts = [x.status, x.level, x.name && x.identifier ? x.identifier : '', x.date, ...['asker', 'giver'].map((k) => { const who = [approvals.personText(x[k + 'Person']), x[k]].filter(Boolean).join(', '); return who ? t('model.approvals.' + k, { who }) : ''; }), whole.join(', '), x.elements.length || !whole.length ? t('model.approvals.elements', { n: x.elements.length }) : '', x.pending ? t('model.approvals.pending') : ''].filter(Boolean).join(' · ');
        return h('li', { class: 'dm-stack-xs', 'data-model-approval': key, 'data-model-approval-pending': String(x.pending) },
          h('strong', { class: 'dm-small', text: x.name || key }),
          h('span', { class: 'dm-help dm-xs', text: facts }),
          h('div', { class: 'dm-row-wrap' },
            x.elements.length ? small(key, 'circle-dot', 'mark', () => options.mark(x.elements.slice())) : null,
            small(key, 'pencil', 'edit', () => edit(key)),
            x.ids.length ? small(key, 'minus', 'take', () => take(key)) : null,
            x.ids.length ? small(key, 'trash-2', 'remove', () => { drop(key).catch((err) => D.log('model', err)); }) : null));
      }
      function render() {
        if (s.gone) return;
        if (s.loading) { replace(el, h('h4', { text: t('model.approvals.title') }), h('dm-progress', { indeterminate: true, label: t('model.approvals.loading') })); return; }
        const all = list(); const f = s.form; const open = approvals.unverified(all);
        // What was said stands by the buttons that asked.
        const answer = (at) => (s.at !== at ? [] : [s.note ? h('p', { class: 'dm-help dm-xs', 'data-model-approvals-note': '', text: s.note }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-model-approvals-error': '', text: s.error }) : null]);
        const choices = [{ value: '', label: t('model.approvals.what.marked') }].concat(areas().map((x) => ({ value: String(x.id), label: `${x.n || x.c} (${i18n.formatNumber(x.holds)})` })));
        replace(el,
          h('h4', { text: t('model.approvals.title') }),
          all.length ? h('ul', { class: 'dm-stack-sm', 'data-model-approvals-list': String(all.length) }, all.map(part)) : h('p', { class: 'dm-help dm-small', 'data-model-approvals-none': '', text: t('model.approvals.none') }),
          ...answer('list'),
          h('h5', { text: t('model.approvals.verify') }),
          h('p', { class: 'dm-help dm-xs', 'data-model-unverified': String(open.length), text: open.length ? t('model.approvals.unverified.count', { n: open.length }) : t('model.approvals.unverified.none') }),
          h('div', { class: 'dm-row-wrap' },
            open.length ? basic.button({ label: t('model.approvals.unverified.mark'), icon: 'circle-dot', size: 'sm', variant: 'ghost', title: t('model.approvals.unverified.mark.tip'), 'data-model-unverified-mark': '', onClick: () => options.mark(open.slice()) }) : null,
            basic.button({ label: t('model.approvals.unverified.make'), icon: 'circle-help', size: 'sm', title: t('model.approvals.unverified.make.tip'), 'data-model-unverified-make': '', onClick: () => verify(false) }),
            open.length ? basic.button({ label: t('model.approvals.verified.make'), icon: 'check', size: 'sm', title: t('model.approvals.verified.make.tip'), 'data-model-verified-make': '', onClick: () => verify(true) }) : null),
          ...answer('verify'),
          h('h5', { text: t('model.approvals.new') }),
          h('p', { class: 'dm-help dm-xs', text: t('model.approvals.help') }),
          h('div', { class: 'dm-stack-xs' },
            basic.select(t('model.approvals.what'), choices, f.what, (v) => { f.what = v; }, { title: t('model.approvals.what.tip'), 'data-model-approvals-field': 'what' }),
            field('name', { title: t('model.approvals.name.tip') }), field('identifier', { title: t('model.approvals.identifier.tip') }),
            field('status', { title: t('model.approvals.status.tip') }), field('level', { title: t('model.approvals.level.tip') }), field('date', { type: 'date' }),
            field('requested_by', { maxlength: '200' }), people.fields(f.people.requested_by, 'requested_by'), field('given_by', { maxlength: '200' }), people.fields(f.people.given_by, 'given_by')),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.approvals.make'), icon: 'circle-check', size: 'sm', title: t('model.approvals.make.tip'), 'data-model-approvals-make': '', onClick: release })),
          ...answer('new'));
      }
      /** How many steps with approvals wait in Ändringar. */
      const waits = () => (options.pending ? options.pending() : []).filter((op) => op && op.tool === 'set_approval').length;
      let waiting = waits();
      /** The change set has changed: steps rejected or approved are drawn so, and what was said of them goes (G300). */
      function sync() { const n = waits(); if (n === waiting) return; if (n < waiting) s.note = ''; waiting = n; if (!s.loading) render(); }
      render();
      const ready = refresh();
      return { el, state: s, ready, release, take, drop, edit, verify, refresh, sync, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create };
  });
})();
