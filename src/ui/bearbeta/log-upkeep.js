// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Skötsel (P-2004), a section of Loggbok in Bearbeta: what is to be done with the building, how often and when next (data/upkeep), and the warranties by their
 * last day (analysis/logbook-upkeep). *Planera skötsel* adds something to do for the chosen elements or the building, *Utfört* enters that it was done, *Ändra* gives
 * it another day or interval, and *Ange garanti* writes the chosen elements' warranty. All of it becomes steps in Ändringar. The days are kept for the notice in the
 * top bar (data/log-due); nothing is sent, and there is no reminder while the app is shut. *Kalenderfil* saves them for the person's own calendar (analysis/logbook-calendar).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-upkeep', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'data/upkeep', 'data/log-events', 'data/log-steps', 'data/log-files', 'data/log-due', 'data/control-due', 'analysis/logbook-place', 'platform/files', 'data/ventilation-control', 'data/ventilation-record', 'ui/bearbeta/ovk-form'], (base, basic, overlays, opForm, upkeep, logEvents, logSteps, logFiles, logDue, controlDue, place, files, ventilation, record, ovkForm) => {
    const { h, t, i18n, replace } = base; const clean = (v) => String(v === undefined || v === null ? '' : v).trim();
    const RESULTS = ['ok', 'remarks', 'no']; const BADGE = { overdue: 'error', today: 'warn', soon: 'warn', later: null };

    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], ctx?: any, name?: () => string, picked?: () => number[]}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), rows: /** @type {any[]} */ ([]), warranties: /** @type {any[]} */ ([]), open: '', row: '', error: '', said: '', building: '', files: /** @type {any[]} */ ([]) };
      const el = h('div', { class: 'dm-stack-sm', 'data-log-upkeep': '' }); const filesEl = h('div', { class: 'dm-row-wrap' }); let form = /** @type {any} */ (null); let turn = 0;
      const id = () => (options.datasetId ? options.datasetId() : ''); const ops = () => (options.ops ? options.ops() : []); const picked = () => Array.from(new Set((options.picked ? options.picked() : []).map(Number))); const can = () => !!options.addAll && !!s.read && !s.read.old;
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.rows = upkeep.rowsOf(read); s.warranties = []; if (s.row && !s.rows.some((r) => r.guid === s.row)) shut(); render(); const model = id(); if (!model) return;
        const [warranties, buildings] = await Promise.all([D.ensure(['analysera'], () => D.require('analysis/logbook-upkeep').warranties(model)).catch((err) => { D.log('log-upkeep', err); return []; }), place.read(model).then((x) => x.buildings).catch(() => [])]);
        if (my !== turn || s.gone) return; s.warranties = warranties; s.building = buildings[0] ? buildings[0].guid : ''; const now = controlDue.today();
        const days = (/** @type {boolean} */ ovk) => s.rows.filter((r) => upkeep.isOvk(r.name) === ovk).map((r) => r.due);
        await Promise.all([ventilation.follow(model, read).catch((err) => D.log('log-upkeep', err)), logDue.keep(model, 'upkeep-ovk', days(true)), logDue.keep(model, 'upkeep', days(false).concat(warranties.map((w) => w.end).filter((x) => x >= now)))]).catch((err) => D.log('log-upkeep', err)); if (!s.gone && my === turn) render();
      }
      const put = async (/** @type {any[]} */ steps, /** @type {string} */ said) => {
        const out = options.addAll ? await options.addAll(steps) : null; if (!out || out.refused) return out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps');
        overlays.toast.show(said, { kind: 'ok' }); return '';
      };
      /** *Kalenderfil*: the days of the logbook as a file for the person's own calendar. */
      async function calendar() {
        s.said = ''; s.error = ''; const mine = id(); const read = s.read;
        try { const own = await D.ensure(['analysera'], () => D.require('analysis/logbook-calendar')); const out = await own.make({ ui: overlays }, mine, read); if (out) { files.download(out.blob, out.name); s.said = [t('logbook.calendar.saved', { file: out.name, n: out.days }), out.past ? t('logbook.calendar.saved.past', { n: out.past }) : ''].filter(Boolean).join(' '); } }
        catch (err) { s.error = String((err && err.message) || err); } render();
      }
      const shut = () => { s.open = ''; s.row = ''; s.files = []; };
      const toggle = (what, row = '') => () => { const same = s.open === what && s.row === row; shut(); if (!same) { s.open = what; s.row = row; } s.error = ''; s.said = ''; render(); };
      const field = (key, more = {}) => Object.assign({ key, label: t('logbook.upkeep.' + key), tip: t(`logbook.upkeep.${key}.tip`) }, more);
      const oftenOf = (/** @type {any} */ keep = null) => [field('first', { type: 'date' }), field('unit', { type: 'select', redraw: true, options: () => (keep ? [{ value: 'keep', label: t('logbook.upkeep.unit.keep', { often: upkeep.everyText(keep) }) }] : []).concat(['', 'year', 'month', 'weekday', 'week', 'day'].map((x) => ({ value: x, label: t('logbook.upkeep.unit.' + (x || 'once')) }))) }), field('every', { type: 'number', shown: (v) => !!v.unit && v.unit !== 'keep' })];
      const done = (said) => (error) => { if (error) return error; shut(); render(); if (said) overlays.toast.show(said, { kind: 'ok' }); return ''; };
      function drawFiles() {
        replace(filesEl, basic.button({ label: t('logbook.form.attach'), icon: 'upload', size: 'sm', title: t('logbook.form.attach.tip'), 'data-log-upkeep-attach': '', onClick: async () => { for (const f of await files.pick({ accept: 'image/*,.pdf,.docx,.xlsx,.txt', multiple: true })) s.files.push({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }); drawFiles(); } }),
          s.files.map((f, i) => basic.button({ label: f.name, icon: 'x', size: 'sm', variant: 'ghost', title: t('logbook.form.detach', { name: f.name }), onClick: () => { s.files.splice(i, 1); drawFiles(); } })));
      }
      function planForm() {
        return opForm.create({ name: 'log-upkeep-plan', grid: true, label: t('logbook.upkeep.plan.add'), tip: t('logbook.upkeep.plan.add.tip'), icon: 'plus', values: { name: '', kind: upkeep.KINDS[0], about: '', first: '', unit: 'year', every: '1', organisation: '', skill: '' },
          fields: [field('name'), field('kind', { type: 'select', options: () => upkeep.KINDS.map((k) => ({ value: k, label: logEvents.kindText(k) })) }), ...oftenOf(), field('about'), field('organisation'), field('skill')],
          go: async (v) => { const own = picked(); const ids = own.length ? own : s.building ? [s.building] : []; if (!ids.length) return t('logbook.form.err.building'); return done('')(await put(upkeep.planSteps(s.read, ops(), v, ids), t('logbook.upkeep.planned', { name: clean(v.name) }))); } });
      }
      function moveForm(/** @type {any} */ r) {
        const p = r.repeat; const keep = p && !upkeep.plainOf(p) ? p : null; const often = oftenOf(keep); return opForm.create({ name: 'log-upkeep-move', grid: true, label: t('logbook.upkeep.move.set'), tip: t('logbook.upkeep.move.set.tip'), icon: 'check', values: { first: r.first, unit: !p ? '' : keep ? 'keep' : /^MONTHLY/.test(p.type) ? 'month' : 'year', every: String((p && p.interval) || 1), skill: r.skills[0] || '' }, fields: r.skills.length ? often : [...often, field('skill')],
          go: async (v) => done('')(await put(upkeep.moveSteps(r, v), t('logbook.upkeep.moved', { name: r.name }))) });
      }
      function doneForm(/** @type {any} */ r) {
        // An OVK is entered as one, whatever kind it was planned as, and never as a plain piece of upkeep: what the protocol says, its certificate and its remarks go along.
        if (upkeep.isOvk(r.name) && D.require('data/country').shows('card:ventilation')) {
          const all = ventilation.systemsOf(s.read); const own = all.find((x) => r.elements.some((/** @type {number} */ n) => x.groups.concat(x.parts).includes(n))) || null; const guid = own ? own.guid : r.guids[0] || s.building; if (!guid) return null;
          return ovkForm.create({ read: s.read, ops, datasetId: id(), ctx: options.ctx, file: options.name, on: { guid, name: own ? own.name : '', row: r }, put, done: () => { shut(); render(); } });
        }
        drawFiles();
        return opForm.create({ name: 'log-upkeep-done', grid: true, label: t('logbook.upkeep.enter'), tip: t('logbook.upkeep.enter.tip'), icon: 'plus', values: { day: i18n.formatDate(), about: '', organisation: r.actors[0] || '', result: '' },
          fields: [field('day', { type: 'date' }), field('about'), field('organisation', { label: t('logbook.form.organisation') }), Object.assign(field('kind'), { key: 'result', label: t('logbook.form.result'), tip: t('logbook.form.result.tip'), type: /** @type {any} */ ('select'), options: () => opForm.choices(RESULTS, (x) => t('logbook.form.result.' + x), t('logbook.form.result.none')), shown: () => r.kind === 'INSPECTION' })],
          go: async (v) => {
            const steps = (kept) => logSteps.event({ schema: s.read.schema, parent: r.guid, name: r.name, kind: r.kind, day: v.day, about: v.about, elements: r.elements, documents: kept.map((f) => ({ name: f.name, sum: f.sum, day: v.day })), actors: clean(v.organisation) ? [{ name: clean(v.organisation) }] : [], approval: r.kind === 'INSPECTION' && v.result ? { status: t('logbook.form.result.' + v.result) } : null });
            steps([]); return done('')(await logFiles.within(id(), s.files, (kept) => put(steps(kept), t('logbook.upkeep.entered', { name: r.name }))));
          } });
      }
      function warrantyForm() {
        return opForm.create({ name: 'log-upkeep-warranty', label: t('logbook.upkeep.warranty.set'), tip: t('logbook.upkeep.warranty.set.tip'), icon: 'check', values: { from: '', months: '24' }, fields: [field('from', { type: 'date' }), field('months', { type: 'number' })],
          go: async (v) => { const ids = picked(); if (!ids.length) return t('logbook.upkeep.err.pick'); return done('')(await put(upkeep.warrantySteps(s.read.schema, ids, v.from, v.months), t('logbook.upkeep.warranty.done', { n: ids.length }))); } });
      }
      const badge = (/** @type {any} */ r) => (r.unread ? h('dm-badge', { text: t('logbook.upkeep.unread') }) : r.state ? h('dm-badge', { kind: BADGE[r.state], 'data-log-upkeep-state': r.state, text: t('logbook.upkeep.state.' + r.state) }) : h('span', { class: 'dm-muted', text: t('logbook.upkeep.state.done') }));
      const small = (what, r, icon) => basic.button({ label: t(s.open === what && s.row === r.guid ? 'common.cancel' : 'logbook.upkeep.' + what), icon: s.open === what && s.row === r.guid ? 'x' : icon, size: 'sm', variant: 'ghost', title: t(s.open === what && s.row === r.guid ? 'logbook.upkeep.cancel.tip' : `logbook.upkeep.${what}.tip`), ['data-log-upkeep-' + what]: r.guid, onClick: toggle(what, r.guid) });
      const table = () => h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-log-upkeep-rows': String(s.rows.length) }, h('thead', null, h('tr', null, ['name', 'every', 'due', 'last'].map((k) => h('th', { scope: 'col', text: t('logbook.upkeep.col.' + k) })), can() ? h('th', { scope: 'col' }, h('span', { class: 'dm-visually-hidden', text: t('logbook.upkeep.done') })) : null)),
        h('tbody', null, s.rows.map((r) => h('tr', { 'data-log-upkeep-row': r.guid }, h('td', { 'data-tip': r.about || null }, r.name, r.skills.length ? h('div', { class: 'dm-muted dm-small', 'data-log-upkeep-skill': '', text: t('logbook.upkeep.skill.of', { list: r.skills.join(', ') }) }) : null), h('td', { text: upkeep.everyText(r.repeat) || t('logbook.upkeep.every.once') }), h('td', null, r.due ? h('span', { class: 'dm-nowrap', text: r.due }) : null, r.due ? ' ' : null, badge(r)), h('td', { class: 'dm-nowrap', text: r.last || '–' }), can() ? h('td', null, h('div', { class: 'dm-row-wrap' }, small('done', r, 'check'), small('move', r, 'pencil'))) : null)))));
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (!s.read) { replace(el); return; }
        const row = s.rows.find((r) => r.guid === s.row); if (can()) form = s.open === 'plan' ? planForm() : s.open === 'warranty' ? warrantyForm() : s.open === 'done' && row ? doneForm(row) : s.open === 'move' && row ? moveForm(row) : null;
        const waits = ops().filter((op) => op.tool === 'set_task_time' && op.start).length; const open = (what, icon) => basic.button({ label: t(s.open === what ? 'common.cancel' : 'logbook.upkeep.' + what), icon: s.open === what ? 'x' : icon, size: 'sm', title: t(s.open === what ? 'logbook.upkeep.cancel.tip' : `logbook.upkeep.${what}.tip`), ['data-log-upkeep-' + what]: '', onClick: toggle(what) });
        replace(el, s.rows.length ? table() : h('p', { class: 'dm-help dm-small', 'data-log-upkeep-none': '', text: t(s.read.old ? 'logbook.event.err.old' : 'logbook.upkeep.none') }),
          s.warranties.length ? h('ul', { class: 'dm-list dm-small', 'data-log-upkeep-warranties': String(s.warranties.length) }, s.warranties.slice(0, 20).map((w) => h('li', { text: t(w.end ? 'logbook.upkeep.warranty.until' : 'logbook.upkeep.warranty.open', { day: w.end, n: w.ids.length }) + (w.end && w.end < controlDue.today() ? ` (${t('logbook.papers.state.ended')})` : '') }))) : null,
          s.warranties.length > 20 ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(s.warranties.length - 20) }) }) : null, waits ? h('p', { class: 'dm-help dm-small', 'data-log-upkeep-waiting': String(waits), text: t('logbook.upkeep.waiting', { n: waits }) }) : null,
          row && form ? h('strong', { class: 'dm-small', text: `${t('logbook.upkeep.' + s.open)}: ${row.name}` }) : null, form && s.open === 'plan' ? h('p', { class: 'dm-help dm-small', text: t('logbook.upkeep.plan.on') }) : null, form && s.open === 'done' && !form.el.hasAttribute('data-ovk-record') ? filesEl : null, form ? form.el : null,
          s.said || s.error ? h('p', { class: s.error ? 'dm-error dm-small' : 'dm-help dm-small', role: 'status', 'data-log-upkeep-said': '', text: s.error || s.said }) : null,
          h('div', { class: 'dm-row-wrap' }, can() ? open('plan', 'plus') : null, can() ? open('warranty', 'calendar-days') : null, basic.button({ label: t('logbook.calendar'), icon: 'download', size: 'sm', title: t('logbook.calendar.tip'), 'data-log-upkeep-calendar': '', onClick: calendar })));
      }
      return { el, state: s, show, render, form: () => form, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'upkeep', title: 'logbook.upkeep.title', create };
  });
})();
