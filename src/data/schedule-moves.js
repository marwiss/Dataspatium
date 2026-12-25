// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a changed task does to the tasks after it, and the critical path (P-949), counted from what a schedule says: the scheduled days,
 * what each task follows (IfcRelSequence with its kind and IfcLagTime) and the work calendar of the task, of the one it is a part of
 * or of the schedule (IfcWorkCalendar). Steps that wait in Ändringar count as done.
 *
 * A task after a changed one keeps its gap to what it follows, in the calendar's working days when it has a calendar, or (`gaps: use`)
 * moves later only when its sequence would break. It moves earlier only when that is asked for (P-1459). It keeps its length.
 * A task that has begun stays. As the core counts it, what follows a finished day starts the next one; a milestone may share it, and so
 * may a task whose clock time is no earlier than the one the other finishes at.
 *
 * The critical path is counted from the scheduled days: how many days each task can be moved (or grow) without moving the schedule's
 * last day (total float) or another task (free float). A task without total float is critical, unless it is done.
 * Days are whole numbers since 1970-01-01. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/schedule-moves', ['data/model-schedule', 'data/resource-load', 'io/schedule-files'], (schedule, load, files) => {
    /** How many days ahead a working day is looked for before the calendar is taken to give none. */
    const LOOK = 800;
    const KINDS = ['FINISH_START', 'START_START', 'FINISH_FINISH', 'START_FINISH'];

    /** Counting in a calendar's working days; without one every day is worked. @param {any} cal data/work-calendars' */
    function clock(cal) {
      if (!cal) return { every: true, next: (d) => d, back: (d) => d, count: (a, b) => b - a + 1, last: (d, n) => d + n - 1, first: (d, n) => d - n + 1, shift: (d, n) => d + n };
      const seen = new Map(); const on = (d) => { let x = seen.get(d); if (x === undefined) { x = load.dayIn(cal, d) !== null; seen.set(d, x); } return x; };
      const to = (d, way) => { for (let i = 0; i < LOOK; i++) if (on(d + i * way)) return d + i * way; return d; };
      const go = (d, n, way) => { let x = to(d, way); for (let i = 0; i < n; i++) x = to(x + way, way); return x; };
      return { every: false, next: (d) => to(d, 1), back: (d) => to(d, -1), count: (a, b) => { let n = 0; for (let d = a; d <= b; d++) if (on(d)) n++; return n; },
        last: (d, n) => go(d, n - 1, 1), first: (d, n) => go(d, n - 1, -1), shift: (d, n) => (n < 0 ? go(d, -n, -1) : go(d, n, 1)) };
    }

    /**
     * The schedule as a net: its tasks without parts in the order they depend on each other, their days and their links.
     * @param {any} model data/model-schedule's read @param {number} id the schedule @param {any[]} [cals] data/work-calendars' calendars
     * @param {any[]} [ops] the change set's steps not yet in the file read
     */
    function net(model, id, cals = [], ops = []) {
      const tasks = new Map(schedule.rowsOf(model, id).map((x) => [x.task.id, x.task]));
      const days = new Map(); const after = new Map(); const begun = new Set();
      for (const k of tasks.values()) {
        after.set(k.id, k.after.filter((a) => tasks.has(a.id)).map((a) => ({ from: a.id, type: a.type, lag: files.lagDays(a.lag), work: !!a.work })));
        if (!k.children.length) days.set(k.id, { start: k.start !== null ? k.start : k.finish, finish: k.finish !== null ? k.finish : k.start });
        if (k.actualStart !== null || k.actualFinish !== null || k.completion > 0) begun.add(k.id);
      }
      const byGuid = new Map([...tasks.values()].map((k) => [k.guid, k.id]));
      const find = (v) => { const n = Number(v); if (tasks.has(n)) return n; if (byGuid.has(v)) return byGuid.get(v); const same = [...tasks.values()].filter((k) => k.name === v); return same.length === 1 ? same[0].id : null; };
      for (const op of ops) {
        if (op && op.tool === 'set_task_time') {
          const k = tasks.get(find(op.task)); const at = k && days.get(k.id); if (!at) continue;
          let a = schedule.dayOf(op.start); let b = schedule.dayOf(op.finish);
          if (k.milestone) { a = a !== null ? a : b; b = a; } else if (op.duration) { if (a !== null) b = a + op.duration - 1; else if (b !== null) a = b - op.duration + 1; else if (at.start !== null) b = at.start + op.duration - 1; }
          days.set(k.id, { start: a !== null ? a : at.start, finish: b !== null ? b : at.finish });
          if (op.actual_start || op.actual_finish || op.completion > 0) begun.add(k.id);
        }
        if (op && op.tool === 'link_tasks') {
          const from = find(op.from); const to = find(op.to); if (from === null || to === null) continue;
          const list = after.get(to); const is = list.find((x) => x.from === from);
          if (op.remove) after.set(to, list.filter((x) => x.from !== from));
          else if (is) { if (op.type) is.type = op.type; if (op.lag !== undefined) is.lag = op.lag; if (op.worktime !== undefined && op.worktime !== null) is.work = op.worktime; } else list.push({ from, type: op.type || 'FINISH_START', lag: op.lag || 0, work: !!op.worktime });
        }
      }
      const above = (k) => { const out = []; let at = tasks.get(k); for (let n = 0; at && at.parent !== null && n < 100; n++) { at = tasks.get(at.parent); if (at) out.push(at.id); } return out; };
      const clocks = new Map(); const chosen = new Map();
      const clockOf = (k) => {
        if (chosen.has(k)) return chosen.get(k);
        const cal = [k, ...above(k), id].map((x) => (x ? cals.find((c) => c.assigned.includes(x)) : null)).find(Boolean) || null;
        if (!clocks.has(cal)) clocks.set(cal, clock(cal));
        chosen.set(k, clocks.get(cal)); return clocks.get(cal);
      };
      let unclear = 0; let circles = 0; const drop = new Set();
      for (const list of after.values()) for (const l of list) { if (!l.type || l.type === 'NOTDEFINED') l.type = 'FINISH_START'; if (!KINDS.includes(l.type) || l.lag === null) { drop.add(l); unclear++; } }
      /** What holds a task: its own links, and those of the tasks it is a part of, which hold its start. */
      const linksOf = (k) => { const own = after.get(k).filter((l) => !drop.has(l)).map((l) => ({ l, up: false })); for (const p of above(k)) for (const l of after.get(p)) if (!drop.has(l) && l.type.endsWith('_START')) own.push({ l, up: true }); return own; };
      const order = /** @type {number[]} */ ([]); const state = new Map(); const kids = (k) => tasks.get(k).children.filter((x) => tasks.has(x));
      const needs = (k) => (kids(k).length ? kids(k).map((to) => ({ to, l: null })) : linksOf(k).map(({ l }) => ({ to: l.from, l })));
      for (const first of tasks.keys()) {
        if (state.has(first)) continue;
        const stack = [{ k: first, list: needs(first), i: 0 }]; state.set(first, 1);
        while (stack.length) {
          const top = stack[stack.length - 1];
          if (top.i < top.list.length) {
            const { to, l } = top.list[top.i++];
            if (!state.has(to)) { state.set(to, 1); stack.push({ k: to, list: needs(to), i: 0 }); } else if (state.get(to) === 1 && l && !drop.has(l)) { drop.add(l); circles++; }
          } else { state.set(top.k, 2); if (days.has(top.k)) order.push(top.k); stack.pop(); }
        }
      }
      return { id, tasks, days, order, linksOf, above, clockOf, kids, begun, unclear, circles };
    }

    /** The days of a task or of all that is a part of it, among `days`, kept in `memory`. */
    function extent(n, k, days, memory) {
      if (days.has(k)) return days.get(k);
      if (memory.has(k)) return memory.get(k);
      const out = { start: null, finish: null }; memory.set(k, out);
      for (const x of n.kids(k)) { const e = extent(n, x, days, memory); if (e.start !== null && (out.start === null || e.start < out.start)) out.start = e.start; if (e.finish !== null && (out.finish === null || e.finish > out.finish)) out.finish = e.finish; }
      return out;
    }
    const isPoint = (k) => k.milestone && !k.children.length;
    /** The time of day in an IFC date and time, '' without one. @param {any} text */
    const hourOf = (text) => (/T(\d{2}:\d{2}(?::\d{2})?)/.exec(String(text || '')) || ['', ''])[1];
    /** Whether a task ends at a time of the day at which the one after it has not begun yet; a finish at midnight tells no time. */
    const sharesDay = (a, b) => { const [end, start] = [hourOf(a.times.finish), hourOf(b.times.start)]; return !/^(00:00(:00)?)?$/.test(end) && !!start && end <= start; };
    /** Whether a finish and the start after it may not share the day. */
    const gapOf = (n, l, to) => { const [a, b] = [n.tasks.get(l.from), n.tasks.get(to)]; return l.type === 'FINISH_START' && !isPoint(a) && !isPoint(b) && !sharesDay(a, b) ? 1 : 0; };
    const lengthOf = (n, k, at) => { const c = n.clockOf(k); const w = c.count(at.start, at.finish); return w > 0 ? { c, w } : { c: clock(null), w: at.finish - at.start + 1 }; };

    /** The first day a task may start by what it follows, its length kept; null when nothing holds it. */
    function earliest(n, k, days, memory, size) {
      let out = /** @type {number|null} */ (null);
      for (const { l } of n.linksOf(k)) {
        const e = extent(n, l.from, days, memory); const [first, then] = l.type.toLowerCase().split('_'); const from = e[first];
        if (from === null || from === undefined) continue;
        const day = l.work ? n.clockOf(k).shift(from + gapOf(n, l, k), l.lag) : from + gapOf(n, l, k) + Math.ceil(l.lag);
        const start = then === 'start' ? size.c.next(day) : size.c.first(size.c.next(day), size.w);
        if (out === null || start > out) out = start;
      }
      return out;
    }

    /**
     * The tasks that move when others change. @param {ReturnType<typeof net>} n @param {Map<number, {start: number, finish: number}>} changed the new days
     * @param {{asked?: number[], fixed?: (k: any) => boolean, gaps?: string, earlier?: boolean}} [o] asked: tasks given another sequence, moved only when it is broken; fixed: a task that cannot be changed now;
     *   gaps: keep (when left out) the wait there is between the tasks, or use it before a task moves; earlier: tasks may move earlier too
     * @returns {{moved: Array<{task: any, was: {start: number, finish: number}, start: number, finish: number}>, held: any[], over: Array<{task: any, start: number, finish: number}>}}
     *   held: tasks that should move but have begun or cannot be changed; over: tasks with parts whose own days no longer span them
     */
    function moves(n, changed, o = {}) {
      const now = new Map(n.days); const old = new Map(); const fresh = new Map(); const asked = new Set(o.asked || []); const touched = new Set();
      const touch = (k) => { touched.add(k); for (const p of n.above(k)) touched.add(p); };
      for (const [k, at] of changed) if (now.has(k)) { now.set(k, at); touch(k); }
      const moved = []; const held = [];
      for (const k of n.order) {
        const was = n.days.get(k); if (changed.has(k) || was.start === null || was.finish === null) continue;
        if (!asked.has(k) && !n.linksOf(k).some(({ l }) => touched.has(l.from))) continue;
        const size = lengthOf(n, k, was); const need = earliest(n, k, now, fresh, size); if (need === null) continue;
        const before = asked.has(k) ? null : earliest(n, k, n.days, old, size);
        let start = Math.max(was.start, need);
        if (before !== null && o.gaps !== 'use' && was.start >= before) start = need === before ? was.start : size.c.shift(size.c.next(was.start), need > before ? size.c.count(before + 1, need) : -size.c.count(need, before - 1));
        else if (before === was.start) start = need;
        if (start === was.start || (start < was.start && !o.earlier)) continue;
        const task = n.tasks.get(k);
        if (n.begun.has(k) || (o.fixed && o.fixed(task))) { held.push(task); continue; }
        const at = { start, finish: isPoint(task) ? start : size.c.last(start, size.w) };
        now.set(k, at); touch(k); moved.push({ task, was, start: at.start, finish: at.finish });
      }
      // A task with parts that has days of its own, the same as its parts had, follows them.
      const over = []; const first = new Map(); const last = new Map();
      for (const k of touched) {
        const task = n.tasks.get(k); if (n.days.has(k) || !(task.times.start && task.times.finish)) continue;
        const a = extent(n, k, n.days, first); const b = extent(n, k, now, last);
        if (a.start === task.start && a.finish === task.finish && b.start !== null && b.finish !== null && (a.start !== b.start || a.finish !== b.finish)) over.push({ task, start: b.start, finish: b.finish });
      }
      return { moved, held, over };
    }

    /**
     * Those moves as steps, one a task: a length in working time is kept by the core, counted in the task's calendar (1.77.0, P-1356).
     * @param {ReturnType<typeof moves>} got @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(got) {
      return got.moved.concat(/** @type {any} */ (got.over)).map(({ task, start, finish }) => {
        const a = schedule.textOf(start);
        return { tool: 'set_task_time', args: isPoint(task) ? { task: task.id, start: a } : { task: task.id, start: a, finish: schedule.textOf(finish) } };
      });
    }
    /** Whether a task's IfcTaskTime is its own. @param {any} model @returns {(task: any) => boolean} */
    function shared(model) {
      const uses = new Map(); for (const k of model.tasks.values()) if (k.timeId !== null) uses.set(k.timeId, (uses.get(k.timeId) || 0) + 1);
      return (task) => task.timeId !== null && uses.get(task.timeId) === 1;
    }

    /**
     * @typedef {{total: number, free: number, critical: boolean, start: number, finish: number}} Float start, finish: the latest days
     * @param {ReturnType<typeof net>} n @returns {{tasks: Map<number, Float>, end: number|null, critical: number, count: number}}
     *   tasks: those without parts that have days; end: the schedule's last day; critical, count: how many of them
     */
    function path(n) {
      const out = new Map(); const memory = new Map(); let end = /** @type {number|null} */ (null);
      for (const at of n.days.values()) if (at.finish !== null && (end === null || at.finish > end)) end = at.finish;
      const followers = new Map();
      for (const k of n.order) for (const { l } of n.linksOf(k)) { if (!followers.has(l.from)) followers.set(l.from, []); followers.get(l.from).push({ to: k, l }); }
      let critical = 0;
      for (const k of n.order.slice().reverse()) {
        const at = n.days.get(k); if (at.start === null || at.finish === null || end === null) continue;
        const size = lengthOf(n, k, at); const point = isPoint(n.tasks.get(k));
        /** The last day the task may start, when those after it are where `where` has them. */
        const latest = (where) => {
          let start = point ? /** @type {number} */ (end) : size.c.first(size.c.back(/** @type {number} */ (end)), size.w);
          for (const p of [k, ...n.above(k)]) {
            for (const { to, l } of followers.get(p) || []) {
              const them = where(to); const [first, then] = l.type.toLowerCase().split('_'); if (!them || them[then] === null) continue;
              if (first === 'start' && p !== k && extent(n, p, n.days, memory).start !== at.start) continue;
              const day = (l.work ? n.clockOf(to).shift(them[then], -l.lag) : them[then] - Math.ceil(l.lag)) - gapOf(n, l, to);
              start = Math.min(start, first === 'start' || point ? size.c.back(day) : size.c.first(size.c.back(day), size.w));
            }
          }
          return start;
        };
        const late = latest((to) => out.get(to)); const free = latest((to) => n.days.get(to));
        const float = (day) => (day >= at.start ? size.c.count(at.start, day - 1) : -size.c.count(day, at.start - 1));
        const k1 = n.tasks.get(k); const done = k1.actualFinish !== null || k1.completion >= 1; const total = float(late);
        const one = { total, free: Math.min(total, float(free)), critical: total <= 0 && !done, start: late, finish: point ? late : size.c.last(late, size.w) };
        if (one.critical) critical++;
        out.set(k, one);
      }
      return { tasks: out, end, critical, count: out.size };
    }
    const daysText = (d) => (d < 0 ? '-' : '') + `P${Math.abs(d)}D`;
    /** The steps that write the floats and what is critical where the file says otherwise (IfcTaskTime's IsCritical, TotalFloat, FreeFloat). @param {any} model @param {ReturnType<typeof path>} got */
    function pathSteps(model, got) {
      const own = shared(model); const steps = []; let without = 0;
      for (const [id, x] of got.tasks) {
        const k = model.tasks.get(id); if (!own(k)) { without++; continue; }
        const attributes = /** @type {any} */ ({}); const is = (text) => (text ? files.lagDays(text) : null);
        if (k.critical !== x.critical) attributes.IsCritical = x.critical;
        if (is(k.float.total) !== x.total) attributes.TotalFloat = daysText(x.total);
        if (is(k.float.free) !== x.free) attributes.FreeFloat = daysText(x.free);
        if (Object.keys(attributes).length) steps.push({ tool: 'set_entity_attributes', args: { id: k.timeId, attributes } });
      }
      return { steps, without };
    }
    return { clock, net, moves, stepsOf, path, pathSteps };
  });
})();
