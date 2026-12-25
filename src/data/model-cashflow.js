// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Cost over time (P-694): a cost schedule's items (data/model-costs) laid out over the days of the tasks that work on the elements
 * they cover (data/model-schedule), per ISO week and added up. An item's cost is shared evenly by its elements, an element's by the
 * tasks that build it (by all that work on it when none builds it), and a task's evenly over its days, every day of the week alike:
 * IFC does not say more. An item without elements of its own takes those of its parts, else of the item it is a part of, and an item
 * given to a task itself (IfcRelAssignsToControl) goes there. A whole's tasks are its parts', and parts' tasks their whole's, when it
 * has none. What cannot be placed in time is said, not left out. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-cashflow', ['data/model-schedule', 'data/model-costs', 'data/work-calendars'], (schedule, costs, calendars) => {
    /** The most weeks laid out: fifty years. */
    const MOST = 2610;
    /** The Monday of a day's week. @param {number} day */
    const mondayOf = (day) => day - ((((day + 3) % 7) + 7) % 7);
    /** ISO 8601's name of the week that begins on a Monday: 2027-W09. @param {number} monday */
    function weekOf(monday) {
      const year = new Date((monday + 3) * 864e5).getUTCFullYear();
      return `${year}-W${String(Math.floor((monday + 3 - Date.UTC(year, 0, 1) / 864e5) / 7) + 1).padStart(2, '0')}`;
    }
    /**
     * @param {any} plan data/model-schedule's read @param {number} planId @param {any} money data/model-costs' read @param {number} costId
     * @param {any[]} [cals] data/work-calendars' calendars: a task's cost lies on the days it is worked, by its own calendar, its whole's or the schedule's; without one on every day
     * @returns {{weeks: Array<{monday: number, week: string, cost: number, sum: number}>, total: number, timed: number, long: boolean,
     *   untimed: {cost: number, elements: number[]}, loose: {cost: number, items: any[]}, unknown: any[], uncosted: {tasks: any[], elements: number[]}}}
     *   untimed: elements with a cost and no task with days; loose: items without an element or a task; unknown: items whose cost
     *   cannot be counted; uncosted: the tasks with elements that no cost item covers, and those elements
     */
    function curve(plan, planId, money, costId, cals = []) {
      const tasks = schedule.rowsOf(plan, planId).map((x) => x.task).filter((k) => k.start !== null || k.finish !== null);
      const spanOf = (k) => /** @type {[number, number]} */ ([k.start !== null ? k.start : k.finish, k.finish !== null ? k.finish : k.start]);
      const byTask = new Map(tasks.map((k) => [k.id, k])); const on = new Map(); const whole = new Map();
      for (const k of tasks) for (const e of k.elements) { if (!on.has(e)) on.set(e, []); on.get(e).push(k); }
      for (const [e, parts] of plan.parts) for (const p of parts) if (!whole.has(p)) whole.set(p, e);
      const above = (e) => { const seen = new Set(); for (let at = e; at !== undefined && !seen.has(at); at = whole.get(at)) { seen.add(at); if (on.has(at)) return on.get(at); } return null; };
      const spent = new Map(); const untimed = new Map(); const loose = { cost: 0, items: /** @type {any[]} */ ([]) }; const unknown = /** @type {any[]} */ ([]); const costed = new Set();
      const give = (task, cost) => spent.set(task.id, (spent.get(task.id) || 0) + cost);
      /** An element's cost on its tasks, on its parts' when it has none itself or above. */
      const put = (e, cost, seen) => {
        costed.add(e);
        if (byTask.has(e)) { give(byTask.get(e), cost); return; }
        const all = above(e);
        if (all) { const build = all.filter((k) => schedule.workOf(k.type) === 'make'); const list = build.length ? build : all; for (const k of list) give(k, cost / list.length); return; }
        const parts = (plan.parts.get(e) || []).filter((p) => !seen.has(p) && reaches(p, new Set(seen))); seen.add(e);
        if (parts.length) { for (const p of parts) put(p, cost / parts.length, seen); return; }
        untimed.set(e, (untimed.get(e) || 0) + cost);
      };
      const reaches = (e, seen) => { if (on.has(e)) return true; if (seen.has(e)) return false; seen.add(e); return (plan.parts.get(e) || []).some((p) => reaches(p, seen)); };
      const under = (k, seen = new Set()) => { if (!k || seen.has(k.id)) return []; seen.add(k.id); return k.elements.length ? k.elements : [...new Set(k.children.flatMap((x) => under(money.items.get(x), seen)))]; };
      const over = (k) => { let at = k; for (let n = 0; at && n < 100; n++) { if (at.elements.length) return at.elements; at = at.parent === null ? null : money.items.get(at.parent); } return []; };
      const place = (k, cost) => { if (!cost) return; const to = under(k).length ? under(k) : over(k); if (!to.length) { loose.cost += cost; loose.items.push(k); return; } for (const e of to) put(e, cost / to.length, new Set()); };
      const walk = (id, seen) => {
        const k = money.items.get(id); if (!k || seen.has(id)) return; seen.add(id);
        if (k.total === null) { if (k.values.length || !k.children.length) unknown.push(k); else for (const x of k.children) walk(x, seen); return; }
        const own = k.rate === null ? 0 : k.rate * (k.quantity === null ? 1 : k.quantity); const sums = k.values.filter((v) => v.amount === null);
        place(k, own);
        if (!k.values.length || sums.some((v) => /^(\*|SUM|)$/i.test(v.category))) for (const x of k.children) walk(x, seen);
        // The sum of one category of the parts: it is theirs together.
        else if (sums.length) place(k, k.total - own);
      };
      const s = money.schedules.find((x) => x.id === costId);
      for (const id of s ? s.roots : []) walk(id, new Set());
      const weeks = new Map(); let long = false; let timed = 0;
      const days = [...spent.keys()].map((id) => spanOf(byTask.get(id)));
      const first = days.length ? mondayOf(days.reduce((n, x) => Math.min(n, x[0]), Infinity)) : 0; const last = days.length ? mondayOf(days.reduce((n, x) => Math.max(n, x[1]), -Infinity)) : -1;
      if ((last - first) / 7 + 1 > MOST) long = true;
      else for (let m = first; m <= last; m += 7) weeks.set(m, 0);
      const calendarOf = (k) => { for (let x = k, n = 0; x && n < 100; x = x.parent === null || x.parent === undefined ? null : plan.tasks.get(x.parent), n++) { const c = cals.find((y) => y.assigned.includes(x.id)); if (c) return c; } return cals.find((y) => y.assigned.includes(planId)) || null; };
      for (const [id, cost] of spent) {
        const [a, b] = spanOf(byTask.get(id)); const end = Math.max(a, b); const each = cost / (end - a + 1);
        timed += cost;
        // A calendar without a working day within the task leaves the cost on all its days, so that nothing is lost.
        const cal = long || end - a > MOST * 7 ? null : calendarOf(byTask.get(id)); const worked = []; if (cal) for (let d = a; d <= end; d++) if (calendars.dayIn(cal, d)) worked.push(d);
        if (worked.length) { for (const d of worked) weeks.set(mondayOf(d), (weeks.get(mondayOf(d)) || 0) + cost / worked.length); continue; }
        if (!long) for (let m = mondayOf(a); m <= end; m += 7) weeks.set(m, (weeks.get(m) || 0) + each * (Math.min(end, m + 6) - Math.max(a, m) + 1));
      }
      let sum = 0;
      const worked = tasks.filter((k) => !k.children.length && k.elements.length); const covered = (e) => { const seen = new Set(); for (let at = e; at !== undefined && !seen.has(at); at = whole.get(at)) { seen.add(at); if (costed.has(at)) return true; } return below(e, new Set()); };
      const below = (e, seen) => { if (costed.has(e)) return true; if (seen.has(e)) return false; seen.add(e); return (plan.parts.get(e) || []).some((p) => below(p, seen)); };
      const bare = worked.map((k) => ({ task: k, elements: k.elements.filter((e) => !covered(e)) })).filter((x) => x.elements.length && !spent.has(x.task.id));
      const uncosted = new Set(worked.flatMap((k) => k.elements.filter((e) => !covered(e))));
      return { weeks: [...weeks].sort((x, y) => x[0] - y[0]).map(([monday, cost]) => { sum += cost; return { monday, week: weekOf(monday), cost, sum }; }), total: s ? s.total : 0, timed, long,
        untimed: { cost: [...untimed.values()].reduce((n, x) => n + x, 0), elements: [...untimed.keys()] }, loose, unknown, uncosted: { tasks: bare.map((x) => x.task), elements: [...uncosted] } };
    }
    /** The weeks as a table. @param {any} got `curve`'s @param {string} currency @param {(key: string) => string} t */
    function tableOf(got, currency, t) {
      const cents = (v) => Math.round(v * 100) / 100 + 0;
      const columns = [['vecka', 'text'], ['fran', 'date'], ['till', 'date'], ['kostnad', 'real'], ['ackumulerat', 'real'], ['valuta', 'text']].map(([name, type]) => ({ name, type, label: t('cashflow.col.' + name) }));
      return { columns, rows: got.weeks.map((w) => [w.week, schedule.textOf(w.monday), schedule.textOf(w.monday + 6), cents(w.cost), cents(w.sum), currency || null]) };
    }
    return { MOST, mondayOf, weekOf, curve, tableOf };
  });
})();
