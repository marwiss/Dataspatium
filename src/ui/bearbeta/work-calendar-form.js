// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Arbetstider in Tidplan (P-696): the model's work calendars (data/work-calendars), one at a time: its name, the days of the week, the
 * hours with a break, the days off, and what works by it, the schedule shown or the task chosen. A calendar is made, changed in what
 * differs, given or removed, each a step in Ändringar. No hours or holidays are proposed: the person gives them. A calendar with
 * several working times, or times that come back in another way, keeps them and is changed in the rest.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/work-calendar-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/work-calendars', 'ui/bearbeta/op-form', 'ai/model-ops'], (base, basic, overlays, calendars, opForm, catalogue) => {
    const { h, t, i18n, replace } = base;
    /** The day of the week as the language writes it, 1 for Monday. @param {number} day @param {'short'|'long'} [width] */
    const dayName = (day, width = 'short') => new Intl.DateTimeFormat(i18n.language(), { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, day)));

    /**
     * @param {{bytes: () => Promise<Uint8Array|null>, targets: () => Array<{id: number|string, name: string}>, ops: () => any[], add: (tool: string, args: any) => Promise<any>, confirm?: (text: string, options: any) => Promise<boolean>}} o
     *   bytes: the file shown; targets: what the calendar may be given to, the schedule first; ops: the steps in Ändringar
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', read: /** @type {any} */ (null), id: 0, values: calendars.valuesOf(null), target: '' };
      const el = h('div', { class: 'dm-stack-xs', 'data-work-calendar': '' });
      const confirm = o.confirm || ((text, options) => overlays.dialog.confirm(text, options));
      const key = (k) => 'workcal.' + k;
      const refOf = (v) => (/^\d+$/.test(String(v)) ? Number(v) : v);
      const waiting = () => o.ops().filter((op) => op && op.tool === 'create_work_calendar').map((op) => String(op.name).toLowerCase());
      /** The calendars to choose: one that a step in Ändringar makes is only in the file's preview, so it is changed there. */
      const list = () => (s.read ? s.read.calendars.filter((c) => !waiting().includes(c.name.toLowerCase())) : []);
      const now = () => list().find((c) => c.id === s.id) || null;
      const worksBy = (c, target) => !!c && c.assigned.some((id) => String(id) === String(target));
      function choose(id) {
        s.id = Number(id) || 0; s.error = ''; const c = now(); s.values = calendars.valuesOf(c);
        const all = o.targets(); const has = c ? all.find((x) => worksBy(c, x.id)) : all[0]; s.target = has ? String(has.id) : ''; // what works by it, when it is among those offered
        render();
      }
      async function read() {
        try {
          const file = await o.bytes();
          if (!file) throw new Error(t('model.structure.nofile'));
          const got = await calendars.load(file);
          if (s.gone) return false;
          s.read = got; return true;
        } catch (err) { if (!s.gone) { s.error = String((err && err.message) || err); render(); } return false; }
      }
      /** Another version of the file: the same calendar stays, with what is typed. */
      async function refresh() {
        const was = now();
        if (!(await read())) return;
        const c = was ? list().find((x) => x.guid === was.guid) : null;
        if (was && !c) choose(0); else { s.id = c ? c.id : 0; render(); }
      }
      async function load() {
        if (!(await read())) return;
        const used = list().find((c) => o.targets().some((x) => worksBy(c, x.id)));
        choose((used || list()[0] || { id: 0 }).id);
      }
      async function run(work) {
        if (s.busy) return false;
        s.busy = true; let error = /** @type {any} */ ('');
        try { error = await work(); } catch (err) { error = String((err && err.message) || err); }
        s.busy = false; s.error = error ? opForm.said(error) : '';
        if (!s.gone) render();
        return !s.error;
      }
      const go = () => run(async () => {
        const c = now(); const got = calendars.stepOf(s.values, c); const name = String(s.values.name || '').trim();
        if (got.why) return t(key('err.' + got.why));
        if (s.read.calendars.some((x) => x !== c && x.name.toLowerCase() === name.toLowerCase()) || waiting().includes(name.toLowerCase())) return t(key('err.taken'));
        const gives = !!s.target && !worksBy(c, s.target);
        if (!got.step && !gives) return t(key('err.same'));
        let to = /** @type {any} */ (c ? c.id : null);
        if (got.step) { const out = (await o.add(got.step.tool, got.step.args)) || {}; if (out.error) return out.error; if (!c) to = out.ref; }
        if (gives) { const out = (await o.add('assign_work_calendar', { calendar: to, ids: [refOf(s.target)], remove: null })) || {}; if (out.error) return out.error; }
        overlays.toast.show(t(key('done'), { name }), { kind: 'ok' });
        if (!c) { s.values = calendars.valuesOf(null); s.target = ''; }
        return '';
      });
      async function remove() {
        const c = now();
        if (!c || s.busy || !(await confirm(t(key('remove.confirm'), { name: c.name }), { okLabel: t(key('remove')), danger: true }))) return false;
        return run(async () => {
          const out = (await o.add('delete_elements', { ids: [c.id], confirm: true, contents: null, container: null })) || {};
          if (!out.error) overlays.toast.show(t(key('removed'), { name: c.name }), { kind: 'ok' });
          return out.error || '';
        });
      }
      /** A refusal is of the values as they were: it goes when one of them is changed. */
      const change = (obj, name, v) => { if (obj[name] === v) return; obj[name] = v; s.error = ''; const x = el.querySelector('[data-workcal-error]'); if (x) { x.textContent = ''; x.toggleAttribute('hidden', true); } };
      function field(k, type, obj, name) {
        const input = /** @type {any} */ (h('dm-input', { label: t(key(k)), title: t(key(k) + '.tip'), inline: '', type, 'data-workcal-field': k }));
        input.value = String(obj[name] || '');
        const keep = () => { change(obj, name, String(input.value || '')); };
        input.addEventListener('input', keep); input.addEventListener('change', keep);
        return input;
      }
      function offRow(x, i) {
        const yearly = /** @type {any} */ (h('dm-switch', { label: t(key('off.yearly')), title: t(key('off.yearly.tip')), 'data-workcal-field': 'off.yearly' }));
        yearly.checked = !!x.yearly;
        yearly.addEventListener('change', () => { x.yearly = !!yearly.checked; render(); });
        return h('div', { class: 'dm-row-wrap', role: 'listitem', 'data-workcal-off': String(i) }, field('off.start', 'date', x, 'start'), x.yearly ? null : field('off.finish', 'date', x, 'finish'), yearly, field('off.name', 'text', x, 'name'),
          basic.button({ label: t(key('off.remove')), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key('off.remove.tip')), 'data-workcal-off-remove': '', onClick: () => { s.values.off.splice(i, 1); render(); } }));
      }
      const day = (d) => {
        const v = s.values; const on = v.weekdays.includes(d);
        return basic.button({ label: dayName(d), size: 'sm', variant: 'ghost', title: dayName(d, 'long'), pressed: String(on), 'data-workcal-day': String(d), onClick: () => { v.weekdays = on ? v.weekdays.filter((x) => x !== d) : v.weekdays.concat(d); render(); } });
      };
      function render() {
        if (s.gone) return;
        const error = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-workcal-error': '', hidden: s.error ? null : true, text: s.error });
        const help = (k) => h('p', { class: 'dm-help dm-small', 'data-workcal-help': k, text: t(key(k)) });
        if (!s.read) { replace(el, s.error ? error : h('dm-progress', { indeterminate: true, label: t(key('loading')) })); return; }
        if (/^IFC2X/.test(s.read.schema)) { replace(el, help('old')); return; }
        const c = now(); const can = c ? calendars.fits(c) : { times: true, off: true }; const v = s.values; const all = o.targets(); const known = list();
        replace(el,
          h('div', { class: 'dm-row-wrap' },
            known.length ? basic.select(t(key('calendar')), [{ value: '0', label: t(key('new')) }].concat(known.map((x) => ({ value: String(x.id), label: x.name || '#' + x.id }))), String(s.id), choose, { inline: '', title: t(key('calendar.tip')), 'data-workcal-choose': '' }) : null,
            field('name', 'text', v, 'name'),
            all.length ? basic.select(t(key('target')), [{ value: '', label: '–' }].concat(all.map((x) => ({ value: String(x.id), label: worksBy(c, x.id) ? t(key('target.has'), { name: x.name }) : x.name }))), s.target, (x) => { s.target = x; }, { inline: '', title: t(key('target.tip')), 'data-workcal-target': '' }) : null),
          can.times ? h('div', { class: 'dm-row-wrap' }, h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t(key('days')) }, [1, 2, 3, 4, 5, 6, 7].map(day)),
            field('start', 'time', v, 'start'), field('finish', 'time', v, 'finish'), field('break', 'time', v, 'breakStart'), field('break.finish', 'time', v, 'breakFinish')) : help('kept'),
          !can.off ? help('off.kept') : v.off.length ? h('div', { class: 'dm-stack-xs', role: 'list', 'aria-label': t(key('off')) }, v.off.map(offRow)) : null,
          h('div', { class: 'dm-row-wrap' },
            can.off && v.off.length < catalogue.LIMITS.max_work_times ? basic.button({ label: t(key('off.add')), icon: 'plus', size: 'sm', variant: 'ghost', title: t(key('off.add.tip')), 'data-workcal-off-add': '', onClick: () => { v.off.push({ name: '', start: '', finish: '', yearly: false }); render(); } }) : null,
            basic.button({ label: t(key(c ? 'change' : 'make')), icon: 'plus', size: 'sm', title: t(key(c ? 'change.tip' : 'make.tip')), 'data-workcal-go': '', onClick: () => { void go(); } }),
            c ? basic.button({ label: t(key('remove')), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t(key('remove.tip')), 'data-workcal-remove': '', onClick: () => { void remove(); } }) : null),
          error);
      }
      render();
      const ready = load();
      return { el, state: s, ready, refresh, choose, go, remove, render, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create, dayName };
  });
})();
