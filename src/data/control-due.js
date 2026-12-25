// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The due dates of the control plans (P-389). Which rows are past their day, due today or within SOON days, counted from the person's
 * own calendar day; a row that is approved, put right or cancelled has nothing due. Each plan's open dates are kept as the setting
 * `control-due:<dataset>` when the plan is read (data/control-plan `list`), so that the top bar can tell at start without opening a
 * model, asking anything or using the network. A row may follow a task of the model's schedule (IfcTask): its day is then so many days
 * from the task's start or finish, the actual one when the task has it; the day is set when the person says so, never on its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/control-due', ['platform/storage/idb', 'data/datasets'], (idb, datasets) => {
    const PREFIX = 'control-due:';
    /** How many days ahead a day counts as near. */
    const SOON = 7;
    const WAITS = new Set(['open', 'deviation']);
    const DAY = 864e5;
    const listeners = new Set();
    /** @param {() => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const numberOf = (text) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || '')); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY : null; };
    /** The person's own day as YYYY-MM-DD. @param {Date} [now] */
    const today = (now = new Date()) => `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    /**
     * Where a row stands towards its day. @param {{due?: string, status?: string}} row @param {string} [day]
     * @returns {{state: ''|'overdue'|'today'|'soon'|'later', days: number}} `days` left, negative when past
     */
    function stateOf(row, day = today()) {
      const due = numberOf(row.due); const at = /** @type {number} */ (numberOf(day));
      if (due === null || !WAITS.has(row.status || 'open')) return { state: '', days: 0 };
      const days = due - at;
      return { state: days < 0 ? 'overdue' : days === 0 ? 'today' : days <= SOON ? 'soon' : 'later', days };
    }
    /** Keeps a plan's open days for the notice, when they changed. @param {string} id @param {any[]} points */
    async function keep(id, points) {
      const days = points.filter((p) => p.due && WAITS.has(p.status)).map((p) => p.due).sort();
      const old = await idb.getSetting(PREFIX + id, null);
      if (JSON.stringify(old ? old.days : []) === JSON.stringify(days)) return;
      if (days.length) await idb.setSetting(PREFIX + id, { id, days }); else await idb.deleteSetting(PREFIX + id);
      for (const fn of Array.from(listeners)) { try { fn(); } catch (err) { D.log('control-due', err); } }
    }
    /**
     * What the notice says: how many rows are past their day and how many are near, in the workspace's plans, and the plan with the
     * earliest day. @param {string} [day] @returns {Promise<{overdue: number, near: number, first: string|null}>}
     */
    async function pending(day = today()) {
      const live = new Set((await datasets.list()).map((d) => d.id));
      const out = { overdue: 0, near: 0, first: /** @type {string|null} */ (null) }; let least = '';
      for (const { value } of await idb.listSettings(PREFIX)) {
        if (!value || !live.has(value.id)) continue;
        for (const due of value.days) {
          const { state } = stateOf({ due }, day);
          if (state === 'overdue') out.overdue++; else if (state === 'today' || state === 'soon') out.near++; else continue;
          if (!least || due < least) { least = due; out.first = value.id; }
        }
      }
      return out;
    }

    /** The coupling to a task, cleaned; null for none. @param {any} v @returns {{guid: string, name: string, at: 'start'|'finish', days: number}|null} */
    function linkOf(v) {
      if (!v || typeof v !== 'object' || !v.guid) return null;
      const days = Math.round(Number(v.days)) || 0;
      return { guid: String(v.guid).slice(0, 64), name: String(v.name || '').slice(0, 255), at: v.at === 'finish' ? 'finish' : 'start', days: Math.max(-3650, Math.min(3650, days)) };
    }
    /**
     * The day a coupling gives: the task's start or finish and so many days after it (before it when negative), '' for a task without
     * the day. @param {any} link @param {any} task data/model-schedule's task
     */
    function dayFor(link, task) {
      if (!link || !task) return '';
      const base = link.at === 'finish' ? (task.actualFinish !== null ? task.actualFinish : task.finish) : (task.actualStart !== null ? task.actualStart : task.start);
      return base === null || base === undefined ? '' : new Date((base + link.days) * DAY).toISOString().slice(0, 10);
    }
    /**
     * The tasks a row may follow, in the schedules' order, those that work on the row's own elements first and marked; the control
     * plan's own tasks, which a model with the plan written into it holds, left out.
     * @param {any} read data/model-schedule's reading @param {(id: number) => Array<{task: any, depth: number}>} rowsOf @param {number[]} elements @param {Set<string>} own the plan's GlobalIds
     * @returns {Array<{task: any, depth: number, about: boolean}>}
     */
    function tasksFor(read, rowsOf, elements, own) {
      const mine = new Set(elements);
      const rows = read.schedules.flatMap((s) => rowsOf(s.id)).filter((r) => r.task.guid && !own.has(r.task.guid))
        .map((r) => ({ task: r.task, depth: r.depth, about: r.task.elements.some((id) => mine.has(id)) }));
      return rows.filter((r) => r.about).concat(rows.filter((r) => !r.about));
    }
    return { SOON, subscribe, today, stateOf, keep, pending, linkOf, dayFor, tasksFor };
  });
})();
