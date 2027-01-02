// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * System (P-2009), a section of Loggbok in Bearbeta: one of the building's systems with its parts, its upkeep, its documents and what has happened to it, and whether
 * that was done to the whole system or to some of its parts (analysis/system-log). *Markera delarna* marks them in the view, and *Lägg till händelse* enters what
 * was done to the system itself. A system that moves air also has *För in besiktning* (ui/bearbeta/ovk-form), where the country has the ventilation control.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-systems', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'ui/bearbeta/log-timeline', 'data/log-events', 'data/log-steps', 'data/upkeep', 'data/ventilation-control', 'data/ventilation-record', 'ui/bearbeta/ovk-form'], (base, basic, overlays, opForm, logTimeline, logEvents, logSteps, upkeep, ventilation, record, ovkForm) => {
    const { h, t, i18n, replace } = base; const MOST = 100; const KINDS = ['MAINTENANCE', 'INSPECTION', 'RENOVATION', 'INSTALLATION', 'OPERATION'];
    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], mark?: (ids: number[]) => void, ctx?: any, name?: () => string, choose?: (event: any, ids: number[]) => void}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), systems: /** @type {any[]} */ ([]), system: '', open: false, ovk: false, ready: false, error: '' }; const el = h('div', { class: 'dm-stack-sm', 'data-log-systems': '' }); let form = /** @type {any} */ (null); let turn = 0;
      const part = () => D.require('analysis/system-log'); const id = () => (options.datasetId ? options.datasetId() : ''); const chosen = () => s.systems.find((x) => x.guid === s.system) || null; const can = () => !!options.addAll && !!s.read && !s.read.old;
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.error = ''; try { const list = await D.ensure(['analysera'], () => part().systemsOf(read)); if (my !== turn || s.gone) return; s.systems = list; s.ready = true; if (!chosen()) { s.system = list[0] ? list[0].guid : ''; s.open = false; } } catch (err) { if (my !== turn) return; s.error = String((err && err.message) || err); }
        render();
      }
      /** The chosen system as the ventilation control has it, null for one that moves no air or is inside another. */
      const air = () => (can() && D.require('data/country').shows('card:ventilation') ? ventilation.systemsOf(s.read).find((x) => x.guid === s.system) || null : null);
      const controlForm = (/** @type {any} */ x) => ovkForm.create({ read: s.read, ops: () => (options.ops ? options.ops() : []), datasetId: id(), ctx: options.ctx, file: options.name, on: { guid: x.guid, name: x.name, row: record.planned(s.read, x, ventilation.systemsOf(s.read).length) }, done: () => { s.ovk = false; render(); },
        put: async (/** @type {any[]} */ steps, /** @type {string} */ said) => { const out = options.addAll ? await options.addAll(steps) : null; if (!out || out.refused) return out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps'); overlays.toast.show(said, { kind: 'ok' }); return ''; } });
      const field = (key, more = {}) => Object.assign({ key, label: t('logbook.form.' + key), tip: t(`logbook.form.${key}.tip`) }, more);
      function eventForm(/** @type {any} */ system) {
        return opForm.create({ name: 'log-systems', grid: true, label: t('logbook.form.add'), tip: t('logbook.form.add.tip'), icon: 'plus', values: { kind: KINDS[0], day: i18n.formatDate(), name: '', about: '', organisation: '' },
          fields: [field('kind', { type: 'select', options: () => KINDS.map((k) => ({ value: k, label: logEvents.kindText(k) })) }), field('day', { type: 'date' }), field('name'), field('about'), field('organisation')],
          go: async (v) => {
            const name = String(v.name || '').trim() || logEvents.kindText(v.kind); const org = String(v.organisation || '').trim();
            const steps = logSteps.all(s.read, options.ops ? options.ops() : [], [{ name, kind: v.kind, day: v.day, about: v.about, elements: [system.guid], actors: org ? [{ name: org }] : [] }]);
            const out = options.addAll ? await options.addAll(steps) : null; if (!out || out.refused) return out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps'); s.open = false; render(); overlays.toast.show(t('logbook.form.done', { name }), { kind: 'ok' }); return '';
          } });
      }
      /** What the logbook has of the chosen system. @param {any} system */
      function logEl(system) {
        const log = part().logOf(s.read, system); const table = (key, heads, rows) => h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', ['data-log-systems-' + key]: String(rows.length) }, h('thead', null, h('tr', null, heads.map((x) => h('th', { scope: 'col', text: x })))), h('tbody', null, rows.slice(0, MOST))));
        return [h('p', { class: 'dm-small', 'data-log-systems-parts': String(system.parts.length), text: [system.kind, t('logbook.systems.parts', { n: system.parts.length }), system.inside ? t('logbook.systems.inside', { name: system.inside }) : ''].filter(Boolean).join(' · ') }),
          log.events.length ? table('events', [t('logbook.event.col.day'), t('logbook.event.col.name'), t('logbook.event.col.what')], log.events.map((x) => h('tr', { 'data-log-systems-event': x.whole ? 'whole' : 'parts' }, h('td', { text: logTimeline.days(x.event) }),
            h('td', { 'data-tip': x.event.about || null }, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('logbook.event.pick.tip'), onClick: () => { const ids = x.whole ? system.parts : x.event.elements.map((e) => e.id); if (options.choose) options.choose(x.event, ids); }, text: x.event.name || logEvents.kindText(x.event.kind) })), h('td', { text: part().onText(x, system) }))))
            : h('p', { class: 'dm-help dm-small', 'data-log-systems-none': '', text: t('logbook.systems.noevents') }),
          log.events.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(log.events.length - MOST) }) }) : null,
          log.upkeep.length ? table('upkeep', ['name', 'every', 'due'].map((k) => t('logbook.upkeep.col.' + k)), log.upkeep.map((r) => h('tr', null, h('td', { text: r.name }), h('td', { text: upkeep.everyText(r.repeat) || t('logbook.upkeep.every.once') }), h('td', { text: r.due ? `${r.due} (${t('logbook.upkeep.state.' + r.state)})` : t(r.unread ? 'logbook.upkeep.unread' : 'logbook.upkeep.state.done') })))) : null,
          log.papers.length ? h('div', { 'data-log-systems-papers': String(log.papers.length) }, logTimeline.documentsEl({ documents: log.papers.slice(0, MOST) }, id())) : null];
      }
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error })); return; } if (!s.ready) { replace(el); return; }
        const system = chosen(); if (!system) { replace(el, h('p', { class: 'dm-help dm-small', 'data-log-systems-empty': '', text: t('logbook.systems.none') })); return; } const own = air(); if (s.open && can()) form = eventForm(system); else if (s.ovk && own) form = controlForm(own);
        replace(el, basic.select(t('logbook.systems.pick'), s.systems.map((x) => ({ value: x.guid, label: x.name })), s.system, (v) => { s.system = v; s.open = false; s.ovk = false; render(); }, { inline: '', title: t('logbook.systems.pick.tip'), 'data-log-systems-pick': '' }), logEl(system), form && s.open ? h('p', { class: 'dm-help dm-small', text: t('logbook.systems.on.help') }) : null, form ? form.el : null,
          h('div', { class: 'dm-row-wrap' }, system.parts.length && options.mark ? basic.button({ label: t('logbook.systems.mark'), icon: 'eye', size: 'sm', title: t('logbook.systems.mark.tip'), 'data-log-systems-mark': '', onClick: () => { if (options.mark) options.mark(system.parts); } }) : null,
            can() ? basic.button({ label: t(s.open ? 'common.cancel' : 'logbook.form.open'), icon: s.open ? 'x' : 'plus', size: 'sm', title: t(s.open ? 'logbook.form.cancel.tip' : 'logbook.systems.add.tip'), 'data-log-systems-add': '', onClick: () => { s.open = !s.open; s.ovk = false; render(); } }) : null,
            own ? basic.button({ label: t(s.ovk ? 'common.cancel' : 'ovk.record'), icon: s.ovk ? 'x' : 'plus', size: 'sm', title: t(s.ovk ? 'ovk.record.cancel' : 'ovk.record.tip'), 'data-log-systems-ovk': '', onClick: () => { s.ovk = !s.ovk; s.open = false; render(); } }) : null));
      }
      return { el, state: s, show, render, form: () => form, destroy: () => { s.gone = true; turn++; if (form) form.destroy(); } };
    }
    return { id: 'systems', title: 'logbook.systems.title', create };
  });
})();
