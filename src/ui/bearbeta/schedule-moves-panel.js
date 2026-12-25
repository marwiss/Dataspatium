// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is about to move in Tidplan (P-1459), under its head: while a task's days are changed the tasks after it that move with it, each
 * from which days to which, those that move earlier first; else the tasks that the steps in Ändringar move, until they are approved.
 * Mellanrum says whether a wait between two tasks is kept or used up first. A task moves earlier only with Flytta också tidigare on, and
 * while it is off the panel says how many could. The chart outlines the new days (ui/bearbeta/schedule-view).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/schedule-moves-panel', ['ui/base', 'ui/basic', 'data/model-schedule', 'data/schedule-moves'], (base, basic, schedule, moves) => {
    const { h, t, i18n, replace } = base;
    /** The most tasks named; the chart shows them all. */
    const MOST = 8;
    const span = (/** @type {{start: number, finish: number}} */ x) => (x.start === x.finish ? schedule.textOf(x.start) : `${schedule.textOf(x.start)} – ${schedule.textOf(x.finish)}`);
    /** How far a task moves, in words. @param {{was: any, start: number, finish: number}} x */
    function farWords(x) {
      const n = x.start - x.was.start;
      return n ? t(n > 0 ? 'schedulemoves.later' : 'schedulemoves.earlier', { n: Math.abs(n) }) : t(x.finish > x.was.finish ? 'schedulemoves.longer' : 'schedulemoves.shorter', { n: Math.abs(x.finish - x.was.finish) });
    }

    /**
     * What moves now. @param {any} n data/schedule-moves' net, the steps in Ändringar counted as done @param {any} model the file's
     * @param {{id: number, start: number, finish: number}|null} changed the task whose days are being changed @param {{along: boolean, gaps: string, earlier: boolean, fixed: (task: any) => boolean}} o
     * @returns {{changed: boolean, moved: any[], held: any[], could: number, days: Map<number, {start: number, finish: number, earlier: boolean}>}}
     */
    function look(n, model, changed, o) {
      const waiting = [];
      for (const [id, at] of n.days) { const k = model.tasks.get(id); if (k && k.start !== null && k.finish !== null && at.start !== null && at.finish !== null && (k.start !== at.start || k.finish !== at.finish)) waiting.push({ task: k, was: { start: k.start, finish: k.finish }, start: at.start, finish: at.finish }); }
      const own = changed ? n.days.get(changed.id) : null; const now = !!changed && !!own && (own.start !== changed.start || own.finish !== changed.finish);
      const got = now && o.along ? moves.moves(n, new Map([[changed.id, changed]]), o) : { moved: [], held: [], over: [] };
      const could = now && o.along && !o.earlier ? moves.moves(n, new Map([[changed.id, changed]]), Object.assign({}, o, { earlier: true })).moved.filter((/** @type {any} */ x) => x.start < x.was.start).length : 0;
      const days = new Map(waiting.map((x) => [x.task.id, x]).concat(got.moved.map((/** @type {any} */ x) => [x.task.id, x]), now ? [[changed.id, { was: own, start: changed.start, finish: changed.finish }]] : []).map(([id, x]) => [id, { start: x.start, finish: x.finish, earlier: x.start < x.was.start }]));
      const moved = (now ? got.moved : waiting).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.start < b.was.start) - Number(a.start < a.was.start) || a.start - b.start);
      return { changed: now, moved, held: got.held, could, days };
    }

    /** @param {{state: {gaps: string, earlier: boolean, along: boolean}, change: () => void, pick: (id: number) => void}} o state: the choices; change: called when one is made */
    function create(o) {
      const el = h('div', { class: 'dm-model-strip-moves', role: 'status', hidden: true, 'data-schedule-moves': '' });
      /** @param {ReturnType<typeof look>|null} got */
      function show(got) {
        const s = o.state; const any = got && (got.moved.length || got.held.length || got.could || (got.changed && s.along && s.earlier)); el.hidden = !any;
        if (!got || !any) { replace(el, null); return; }
        const early = got.moved.filter((x) => x.start < x.was.start).length; const n = got.moved.length;
        el.setAttribute('data-schedule-moves', String(n)); el.setAttribute('data-earlier', String(early));
        const said = [n ? t(got.changed ? 'schedulemoves.along' : 'schedulemoves.waiting', { n }) : got.changed ? t('schedulemoves.none') : '', early ? t('schedulemoves.early', { n: early }) : '', got.could ? t('schedulemoves.could', { n: got.could }) : '', got.held.length ? t('schedule4d.along.held', { n: got.held.length }) : ''].filter(Boolean).join(' ');
        const back = got.changed && (got.could || s.earlier) ? /** @type {any} */ (h('dm-switch', { label: t('schedulemoves.back'), title: t('schedulemoves.back.tip'), 'data-schedule-moves-earlier': '' })) : null;
        if (back) { back.checked = s.earlier; back.addEventListener('change', () => { s.earlier = !!back.checked; o.change(); }); }
        replace(el, h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-small', text: said }),
          got.changed ? basic.select(t('schedulemoves.gaps'), ['keep', 'use'].map((v) => ({ value: v, label: t('schedulemoves.gaps.' + v) })), s.gaps, (/** @type {string} */ v) => { s.gaps = v; o.change(); }, { inline: '', title: t('schedulemoves.gaps.tip'), 'data-schedule-moves-gaps': '' }) : null, back),
        n ? h('ul', { class: 'dm-small' }, got.moved.slice(0, MOST).map((x) => h('li', { 'data-schedule-moves-task': String(x.task.id), 'data-earlier': x.start < x.was.start ? '' : null },
          h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('schedulepath.pick.tip'), onClick: () => o.pick(x.task.id), text: [x.task.identification, x.task.name || '#' + x.task.id].filter(Boolean).join(' ') }),
          ` ${span(x.was)} → ${span(x)}, `, h(x.start < x.was.start ? 'strong' : 'span', { text: farWords(x) })))) : null,
        n > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(n - MOST) }) }) : null);
      }
      return { el, show };
    }
    return { look, farWords, create };
  });
})();
