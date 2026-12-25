// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kritiska vägen in Tidplan (P-949): how many of the tasks have no days to spare, counted from the days, the order and the calendars
 * (data/schedule-moves), and the tasks with how many days each can wait. While it is open the chart shows the count in place of what
 * the file says, and Skriv i modellen makes the steps that give the file the same (IfcTaskTime's IsCritical, TotalFloat and FreeFloat).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/schedule-path-form', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-schedule', 'data/schedule-moves'], (base, basic, overlays, schedule, moves) => {
    const { h, t, i18n, replace } = base;
    /** The most tasks listed. */
    const MOST = 200;
    /**
     * @param {{net: () => Promise<any>, model: () => any, room: () => number, draw: (path: Map<number, any>|null) => void, pick: (id: number) => void,
     *   addAll: (steps: Array<{tool: string, args: any}>) => Promise<{added: number, refused: any}>}} o net: the schedule shown as data/schedule-moves' net; draw: the chart shows this path
     */
    function create(o) {
      const s = { gone: false, error: '', net: /** @type {any} */ (null), got: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-schedule-path': '' }); let turn = 0;
      const n = (v) => i18n.formatNumber(v);
      async function compare() {
        const my = ++turn;
        try { const net = await o.net(); if (my !== turn || s.gone) return; s.net = net; s.got = moves.path(net); s.error = ''; } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); s.got = null; }
        o.draw(s.got ? s.got.tasks : null); render();
      }
      async function write() {
        const { steps } = moves.pathSteps(o.model(), s.got); const room = o.room();
        if (!steps.length || !room) { s.error = t(steps.length ? 'schedulepath.full' : 'schedulepath.same'); render(); return false; }
        const out = await o.addAll(steps.slice(0, room));
        s.error = out.refused ? D.require('ui/bearbeta/op-form').said(out.refused.error) : ''; render();
        if (!s.error) overlays.toast.show(t(steps.length > room ? 'schedulefile.added.part' : 'schedulefile.added', { n: n(Math.min(room, steps.length)), total: n(steps.length) }), { kind: 'ok' });
        return !s.error;
      }
      function render() {
        if (s.gone) return;
        const got = s.got; const error = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-schedule-path-error': '', hidden: s.error ? null : true, text: s.error });
        if (!got) { replace(el, s.error ? null : h('dm-progress', { indeterminate: true, label: t('schedule4d.loading') }), error); return; }
        const rows = s.net.order.slice().map((id) => ({ task: s.net.tasks.get(id), x: got.tasks.get(id) })).filter((r) => r.x).sort((a, b) => a.x.total - b.x.total || a.task.start - b.task.start);
        const { steps, without } = moves.pathSteps(o.model(), got); const num = { class: 'dm-num' };
        const notes = [s.net.unclear ? t('schedulepath.unclear', { n: s.net.unclear }) : '', s.net.circles ? t('schedulepath.circles', { n: s.net.circles }) : ''].filter(Boolean);
        replace(el, h('div', { class: 'dm-row-wrap' },
          h('p', { class: 'dm-small', 'data-schedule-path-critical': String(got.critical), 'aria-live': 'polite', text: got.count ? t('schedulepath.sum', { n: n(got.critical), count: n(got.count), end: schedule.textOf(got.end) }) : t('schedulepath.none') }),
          got.count ? basic.button({ label: t('schedulepath.write'), icon: 'list-checks', size: 'sm', disabled: steps.length ? null : '', title: steps.length ? t('schedulepath.write.tip') : t(without === got.count ? 'schedulepath.nowhere' : 'schedulepath.same'), 'data-schedule-path-write': String(steps.length), onClick: () => { void write(); } }) : null),
        notes.length ? h('p', { class: 'dm-help dm-small', text: notes.join(' ') }) : null,
        rows.length ? h('table', { class: 'dm-columns-table' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('schedule4d.col.namn') }), ['total', 'free'].map((k) => h('th', Object.assign({ scope: 'col', title: t('schedulepath.' + k + '.tip'), text: t('schedulepath.' + k) }, num))), h('th', { scope: 'col', text: t('schedulepath.latest') }))),
          h('tbody', null, rows.slice(0, MOST).map(({ task, x }) => h('tr', { 'data-schedule-path-task': String(task.id), 'data-total': String(x.total), 'data-free': String(x.free) },
            h('td', null, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('schedulepath.pick.tip'), onClick: () => o.pick(task.id), text: [task.identification, task.name || '#' + task.id].filter(Boolean).join(' ') })),
            h('td', Object.assign({ text: x.critical ? t('schedule4d.critical') : n(x.total) }, num)), h('td', Object.assign({ text: n(x.free) }, num)), h('td', { text: schedule.textOf(x.finish) }))))) : null,
        rows.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: n(rows.length - MOST) }) }) : null, error);
      }
      render(); void compare();
      return { el, state: s, compare, write, render, destroy: () => { s.gone = true; turn++; el.remove(); } };
    }
    return { create };
  });
})();
