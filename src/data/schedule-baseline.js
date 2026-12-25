// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A schedule's baseline (P-958): the plan as it stood, kept in the model as an IfcWorkSchedule of the type BASELINE with a copy of each
 * task (its name, identification, kind of work, nesting, scheduled days and order), made in one step (copy_work_schedule, core 1.77.0);
 * what a baseline lacks of the plan is added task by task. The copies
 * have no elements, since those are the plan's, and nothing of what has been done. IFC has no relation of the operations' between a
 * task and its copy, so they are found again by their identification, and by their place and name where they have none.
 * Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/schedule-baseline', ['data/model-schedule', 'ai/model-ops', 'io/schedule-files'], (schedule, catalogue, files) => {
    const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
    /** A schedule's tasks by what they are known by, in order. @param {any} model @param {number} id @returns {Map<string, any>} */
    function known(model, id) {
      const rows = schedule.rowsOf(model, id); const codes = new Map(); const out = new Map(); const at = new Map(); const met = new Map();
      for (const { task } of rows) { const c = clean(task.identification); if (c) codes.set(c, (codes.get(c) || 0) + 1); }
      for (const { task } of rows) {
        const c = clean(task.identification); let key = 'id:' + c;
        if (!c || codes.get(c) !== 1) { key = `${at.get(task.parent) || ''}/${clean(task.name).toLowerCase()}`; const n = (met.get(key) || 0) + 1; met.set(key, n); key += '#' + n; }
        at.set(task.id, key); out.set(key, task);
      }
      return out;
    }

    /**
     * The step that keeps a schedule as a baseline, or the steps that add to one the tasks it lacks. Those can be taken in part: a change
     * set holds so many steps, and the rest follows when those are approved. @param {any} model @param {number} id the schedule kept
     * @param {{name: string, into: number|null, room: number}} o into: a baseline begun; room: the steps the change set has left
     * @returns {{steps: Array<{tool: string, args: any}>, tasks: number, left: number}} tasks: how many the steps copy; left: how many wait
     */
    function steps(model, id, o) {
      const old = /^IFC2X/.test(String(model.schema || '')); const out = []; let refs = 0;
      if (o.into === null) {
        const n = schedule.rowsOf(model, id).length; const fits = n > 0 && o.room > 0;
        return { steps: fits ? [{ tool: 'copy_work_schedule', args: { schedule: id, name: o.name, identification: old ? o.name : null, predefined_type: 'BASELINE' } }] : [], tasks: fits ? n : 0, left: fits ? 0 : n };
      }
      const from = known(model, id); const have = known(model, o.into);
      const ids = new Map(); for (const [key, k] of have) if (from.has(key)) ids.set(from.get(key).id, k.id);
      const put = (tool, args) => { out.push({ tool, args }); return tool.startsWith('create_') ? `new-${++refs}` : ''; };
      const rows = schedule.rowsOf(model, id).map((x) => x.task); let tasks = 0; let left = 0;
      const into = o.into;
      const later = new Map();
      for (const k of rows) for (const a of k.after) if (!later.has(a.id)) later.set(a.id, [k]); else later.get(a.id).push(k);
      const plain = (a) => (!a.type || a.type === 'FINISH_START') && !a.lag;
      const lag = (a) => { const n = files.lagDays(a.lag); return n === null ? 0 : Math.round(n); };
      for (const k of rows) {
        if (ids.has(k.id)) continue;
        const parent = k.parent === null ? null : ids.get(k.parent);
        // The order against what is copied already goes with the task when it can, else in steps of its own right after it.
        const before = k.after.filter((a) => ids.has(a.id)); const with_ = before.filter(plain).slice(0, catalogue.LIMITS.max_ids);
        const links = before.filter((a) => !with_.includes(a)).map((a) => [a.id, k.id, a]).concat((later.get(k.id) || []).filter((x) => ids.has(x.id)).map((x) => [k.id, x.id, x.after.find((a) => a.id === k.id)]))
          .filter(([, , a]) => !a.type || catalogue.ENUMS.sequence_types.includes(a.type));
        if (left || parent === undefined || out.length + 1 + links.length > o.room) { left++; continue; }
        const own = !k.children.length || (k.times.start && k.times.finish);
        const a = own ? (k.start !== null ? k.start : k.finish) : null; const b = own ? (k.finish !== null ? k.finish : k.start) : null;
        const point = k.milestone && !k.children.length;
        ids.set(k.id, put('create_task', { schedule: parent === null ? into : null, parent, name: clean(k.name) || clean(k.identification) || '#' + k.id, identification: clean(k.identification) || (old ? clean(k.name) || '#' + k.id : null),
          predefined_type: !old && catalogue.ENUMS.task_types.includes(k.type) ? k.type : null, milestone: point || null, start: a === null ? null : schedule.textOf(a), finish: b === null || point ? null : schedule.textOf(b), after: with_.length ? with_.map((x) => ids.get(x.id)) : null }));
        for (const [p, q, x] of links) put('link_tasks', { from: ids.get(p), to: ids.get(q), type: x.type || 'FINISH_START', lag: lag(x) });
        tasks++;
      }
      return { steps: tasks ? out : [], tasks, left };
    }

    /**
     * A plan held against another, a baseline or any other schedule. @param {any} model @param {number} id @param {number} base
     * @returns {{rows: Array<{task: any, was: any, start: number|null, finish: number|null}>, added: any[], gone: any[], end: number|null}}
     *   rows: each task both have, with how many days later it starts and finishes (negative: earlier; null without days); end: the same
     *   of the whole schedule's last day
     */
    function compare(model, id, base) {
      const now = known(model, id); const then = known(model, base); const rows = []; const added = []; const gone = [];
      const apart = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a - b);
      for (const [key, task] of now) { const was = then.get(key); if (!was) added.push(task); else rows.push({ task, was, start: apart(task.start, was.start), finish: apart(task.finish, was.finish) }); }
      for (const [key, task] of then) if (!now.has(key)) gone.push(task);
      const a = schedule.spanOf([...now.values()]); const b = schedule.spanOf([...then.values()]);
      return { rows, added, gone, end: a && b ? a[1] - b[1] : null };
    }
    /** The baselines of a model. @param {any} model */
    const baselines = (model) => (model ? model.schedules.filter((x) => x.type === 'BASELINE') : []);
    /** A name no schedule has. @param {any} model @param {string} name */
    function nameFor(model, name) {
      const has = new Set((model ? model.schedules : []).map((x) => clean(x.name).toLowerCase())); const own = clean(name).slice(0, catalogue.LIMITS.text_length - 5); let out = own;
      for (let i = 2; has.has(out.toLowerCase()); i++) out = `${own} (${i})`;
      return out;
    }
    return { known, steps, compare, baselines, nameFor };
  });
})();
