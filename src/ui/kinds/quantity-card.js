// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card *Mängdlista ur modellen* in Hantera (PLAN 28.9, T6) for a quantity list saved from Analysera's tool Mängder
 * (analysis/quantity-list): which model and settings it was counted from and when, whether the model's file has changed since, and
 * *Räkna om*, which counts the list again from the model as it is now and replays the person's steps from Bearbeta. A schedule
 * (analysis/schedule, K6) gets the same card as *Förteckning ur modellen*, with the elements it takes and its number of columns.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/quantity-card', ['ui/base'], (base) => {
    const { h, t, i18n, replace } = base;
    const TOOL = 'model:quantities';
    const SCHEDULE = 'model:schedule';
    /** True when a dataset is a quantity list or a schedule made from a model. @param {any} ds */
    const isList = (ds) => !!(ds && ds.source && ds.source.kind === 'derived' && (ds.source.tool === TOOL || ds.source.tool === SCHEDULE) && ds.source.from);
    /** What a schedule's definition takes: the classes its entity facets name, and how many columns it has. */
    function scheduleHow(set) {
      const names = (Array.isArray(set.applicability) ? set.applicability : []).filter((f) => f && f.entity).map((f) => f.entity.name)
        .map((v) => (typeof v === 'string' ? v : (v && Array.isArray(v.enumeration) ? v.enumeration.join(' | ') : (v && v.pattern) || '')));
      return [names.join(', '), t('schedule.columns', { n: (set.columns || []).length })].filter(Boolean).join(' · ');
    }
    const lists = () => D.ensure(['draw'], () => D.require('analysis/quantity-list'));

    /** @param {any} ctx @param {any} ds the quantity list @returns {HTMLElement|null} */
    function card(ctx, ds) {
      if (!isList(ds)) return null;
      const { ui } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': ds.source.tool === SCHEDULE ? 'schedule' : 'quantity-list' });
      const st = { state: /** @type {any} */ (null), busy: false, done: '', error: '' };
      async function check() {
        try { st.state = await (await lists()).state(ds); } catch (err) { st.error = String((err && err.message) || err); }
        draw();
      }
      async function recount() {
        if (st.busy) return;
        st.busy = true; st.error = ''; st.done = ''; draw();
        try {
          const got = await (await lists()).recount(ds.id);
          st.done = t('qlist.recounted', { rows: i18n.formatNumber(got.rows), steps: i18n.formatNumber(got.steps) });
          const fresh = await D.require('data/datasets').get(ds.id);
          if (fresh) ds.source = fresh.source;
        } catch (err) { st.error = String((err && err.message) || err); }
        st.busy = false;
        await check();
      }
      function draw() {
        const s = ds.source;
        const set = s.settings || {};
        const schedule = s.tool === SCHEDULE;
        const how = schedule ? scheduleHow(set) : [set.groups && set.groups.length ? set.groups.map((g) => t('model.col.' + g)).join(', ') : '', t('model.source.' + (set.source === 'geometry' ? 'geometry' : 'file'))].filter(Boolean).join(' · ');
        const state = st.state;
        const status = !state ? null : state.gone ? 'gone' : state.stale ? 'stale' : 'current';
        replace(el,
          h('h3', { text: t(schedule ? 'schedule.card.title' : 'qlist.title') }),
          h('p', { class: 'dm-help', text: t(schedule ? 'schedule.card.help' : 'qlist.help') }),
          h('p', { class: 'dm-small', 'data-qlist-from': s.from, text: t('qlist.from', { model: state && state.model ? state.model.name : s.from, how, date: String(s.countedAt || '').slice(0, 10) || '–' }) }),
          status ? h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-small', text: t('qlist.state.' + status) }), h('dm-badge', { 'data-qlist-state': status, text: t('qlist.badge.' + status), kind: status === 'current' ? 'ok' : 'warn' })) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('qlist.recount'), icon: 'refresh-cw', size: 'sm', loading: st.busy, disabled: status === 'gone', title: t(schedule ? 'schedule.recount.hint' : 'qlist.recount.hint'), 'data-qlist-recount': '', onClick: recount })),
          st.done ? h('p', { class: 'dm-help dm-xs', 'data-qlist-done': '', text: st.done }) : null,
          st.error ? h('p', { class: 'dm-error dm-small', 'data-qlist-error': '', text: st.error }) : null);
      }
      draw();
      check();
      return el;
    }
    return { card, isList };
  });
})();
