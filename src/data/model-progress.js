// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a schedule planned against what has happened (P-692), on a day: IfcTaskTime's ScheduleStart and ScheduleFinish against its
 * ActualStart, ActualFinish and Completion. A completion says how far a task had come on the day it was given (StatusTime; today when
 * the file does not say), so before that day only the actual days count. A task is late when its planned day to start or to be done
 * has passed, or when it is a whole day or more behind an even pace. A task with parts is what its parts are together. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-progress', ['data/model-schedule'], (schedule) => {
    /** From the least to the most that needs a look. */
    const KINDS = ['later', 'done', 'going', 'late'];
    /**
     * @typedef {{kind: 'later'|'done'|'going'|'late', why: ''|'start'|'finish'|'pace', days: number}} State
     *   why: what is late: the start, the finish or the pace; days: how many, and for a task done how many after its planned finish
     *   (negative before it)
     */
    /** One task without parts. @param {any} k @param {number} day @param {number} today @returns {State|null} null without planned and actual days */
    function own(k, day, today) {
      const start = k.start !== null ? k.start : k.finish; const finish = k.finish !== null ? k.finish : k.start;
      const share = k.completion !== null && day >= (k.statusDay === null || k.statusDay === undefined ? today : k.statusDay) ? k.completion : null;
      const over = k.actualFinish !== null ? k.actualFinish <= day : share !== null && share >= 1;
      if (over) return { kind: 'done', why: '', days: k.actualFinish !== null && finish !== null ? k.actualFinish - finish : 0 };
      const began = (k.actualStart !== null && k.actualStart <= day) || (share !== null && share > 0);
      if (start === null || finish === null) return began ? { kind: 'going', why: '', days: 0 } : null;
      if (day > finish) return { kind: 'late', why: 'finish', days: day - finish };
      if (!began) return day > start ? { kind: 'late', why: 'start', days: day - start } : { kind: 'later', why: '', days: 0 };
      const length = finish - start + 1; const behind = share === null ? 0 : Math.floor(Math.max(0, day - start) - share * length + 1e-9);
      return behind >= 1 ? { kind: 'late', why: 'pace', days: behind } : { kind: 'going', why: '', days: 0 };
    }
    /**
     * Every task of a schedule on a day. @param {any} model data/model-schedule's read @param {number} id @param {number} day @param {number} today
     * @returns {Map<number, State>}
     */
    function states(model, id, day, today) {
      const out = new Map(); const seen = new Set();
      const walk = (task) => {
        if (seen.has(task)) return out.get(task) || null; seen.add(task);
        const k = model.tasks.get(task); let got = /** @type {State|null} */ (null);
        if (!k.children.length) got = own(k, day, today);
        else {
          const under = /** @type {State[]} */ (k.children.map(walk).filter(Boolean)); const late = under.filter((x) => x.kind === 'late');
          if (late.length) got = late.reduce((a, b) => (b.days > a.days ? b : a));
          else if (under.length && under.every((x) => x.kind === 'done')) got = { kind: 'done', why: '', days: k.finish !== null && ends(model, task) !== null ? /** @type {number} */ (ends(model, task)) - k.finish : 0 };
          else if (under.length) got = { kind: under.every((x) => x.kind === 'later') ? 'later' : 'going', why: '', days: 0 };
        }
        if (got) out.set(task, got);
        return got;
      };
      for (const x of schedule.rowsOf(model, id)) walk(x.task.id);
      return out;
    }
    /** The last actual finish of a task's parts, null when one lacks it. */
    function ends(model, id, seen = new Set()) {
      const k = model.tasks.get(id); if (seen.has(id)) return null; seen.add(id);
      if (!k.children.length) return k.actualFinish;
      const under = k.children.map((x) => ends(model, x, seen));
      return under.some((x) => x === null) ? null : Math.max(...under);
    }
    /** Whether the schedule says anything of what has happened. @param {any[]} tasks */
    const told = (tasks) => tasks.some((k) => k.actualStart !== null || k.actualFinish !== null || k.completion !== null);
    /**
     * The elements by the state of their tasks, the one that most needs a look first; a whole's parts go with it. @param {any} model
     * @param {Map<number, State>} state @returns {{later: number[], done: number[], going: number[], late: number[], gone: number[]}} gone: taken away by a task that is done
     */
    function elements(model, state) {
      const has = new Map(); const gone = new Set();
      for (const [id, x] of state) {
        const k = model.tasks.get(id);
        for (const e of k.elements) {
          if (!has.has(e) || KINDS.indexOf(x.kind) > KINDS.indexOf(has.get(e))) has.set(e, x.kind);
          if (schedule.workOf(k.type) === 'take' && x.kind === 'done') gone.add(e);
        }
      }
      const direct = [...has]; const down = (e, kind, seen) => { for (const p of model.parts.get(e) || []) { if (seen.has(p)) continue; seen.add(p); if (!has.has(p)) { has.set(p, kind); if (gone.has(e)) gone.add(p); } down(p, kind, seen); } };
      for (const [e, kind] of direct) down(e, kind, new Set());
      const out = /** @type {any} */ ({ later: [], done: [], going: [], late: [], gone: [...gone] });
      for (const [e, kind] of has) if (!gone.has(e)) out[kind].push(e);
      return out;
    }
    /** The days the chart must hold: the planned and the actual, and today while something is under way, when that is not far off. @param {any[]} tasks @param {number} today @returns {[number, number]|null} */
    function spanOf(tasks, today) {
      const plan = schedule.spanOf(tasks); let [a, b] = plan || [Infinity, -Infinity];
      for (const k of tasks) for (const d of [k.actualStart, k.actualFinish]) if (d !== null) { a = Math.min(a, d); b = Math.max(b, d); }
      if (a > b) return null;
      if (today > b && today - b <= 2 * (b - a) + 30 && tasks.some((k) => !k.children.length && k.actualFinish === null && !(k.completion >= 1))) b = today;
      return [a, b];
    }
    /** Today as a day. */
    const today = () => { const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
    return { KINDS, own, states, told, elements, spanOf, today };
  });
})();
