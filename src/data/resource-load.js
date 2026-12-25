// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The load on the resources of a work schedule (P-823): how many of each trade, machine and crew the tasks need at the same time, day by
 * day and per week, against how many there are, all from IFC's own entities. A resource (data/model-resources) works on its tasks
 * (IfcRelAssignsToProcess) and, without any, on those of the crew it is nested in, all their working days, as many at a time as its
 * IfcResourceTime.ScheduleUsage says, one when it says nothing. Two of its tasks on one day need twice as many. How many there are is
 * the same ScheduleUsage; a resource without tasks, with resources of its own kind nested in it, is the pool those take from, and its
 * ScheduleUsage what the pool holds. Without a stated number nothing is said to be too much. A day off in the work calendar of the
 * resource, its whole, the task or the schedule (IfcWorkCalendar, data/work-calendars) is not worked; without a calendar all days are.
 * ScheduleWork, the hours in all, are laid evenly over what is needed, and held against the calendar's hours when it has any. Materials
 * and products are used up, not occupied, and are left out. Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/resource-load', ['data/model-schedule', 'data/model-resources', 'data/work-calendars', 'data/model-cashflow'], (schedule, resources, calendars, cashflow) => {
    /** The kinds that are occupied while they work. */
    const KINDS = ['labor', 'equipment', 'crew', 'subcontract'];
    const { MOST, mondayOf, weekOf } = cashflow;
    const { dayIn } = calendars;
    /** Whether a calendar has times or days off that come back in a way that is not read. @param {any} c */
    const unclear = (c) => c.times.concat(c.off).some((x) => x.recurrence);

    /**
     * @typedef {{id: string, name: string, kind: string, available: number|null, pool: boolean, most: number, first: number|null, over: {days: number, first: number|null, tasks: any[]}, work: number|null, room: number|null,
     *   weeks: Array<{monday: number, week: string, most: number, hours: number|null}>}} Load available: how many there are, null when it is not said; most: the highest need of a day, `first` its first day; over: the days that need more, and
     *   the tasks on them; work: the hours in all; room: the hours the calendar gives on those days, null without one that says
     */
    /**
     * @param {any} plan data/model-schedule's read @param {number} planId @param {any} res data/model-resources' read @param {any[]} cals data/work-calendars' calendars
     * @returns {{loads: Load[], long: boolean, untimed: any[], idle: any[], unclear: string[]}} those over their number first; untimed: tasks with a resource and no days;
     *   idle: resources of these kinds with no work in the schedule; unclear: calendars whose times are not all read
     */
    function loadsOf(plan, planId, res, cals) {
      const tasks = new Map(schedule.rowsOf(plan, planId).map((x) => [x.task.guid, x.task])); const byId = new Map(res.resources.map((r) => [r.id, r]));
      const list = res.resources.filter((r) => KINDS.includes(r.kind)); const kids = new Map();
      for (const r of res.resources) if (r.parent) kids.set(r.parent, (kids.get(r.parent) || []).concat(r));
      /** A resource and what it is nested in, from the inside. @param {any} r @returns {any[]} */
      const up = (r) => { const out = []; for (let x = r; x && !out.includes(x); x = x.parent ? byId.get(x.parent) : null) out.push(x); return out; };
      const calendarOf = (step) => (step ? cals.find((c) => c.assigned.includes(step)) || null : null);
      const stepOf = (r) => (res.own && res.own[r.id] ? res.own[r.id].step : 0);
      const untimed = new Set(); const odd = new Set(); const jobs = new Map(); let first = Infinity; let last = -Infinity;
      for (const r of list) {
        const holder = up(r).find((x) => x.tasks.length); if (!holder) continue;
        const own = (res.own && res.own[r.id]) || {}; const mine = [];
        for (const guid of new Set(holder.tasks)) {
          const k = tasks.get(guid); if (!k || (k.milestone && !k.children.length)) continue;
          let a = k.start !== null ? k.start : k.finish; let b = k.finish !== null ? k.finish : k.start;
          if (a === null || b === null) { untimed.add(k); continue; }
          b = Math.max(a, b);
          // The resource's own days within the task's.
          const from = schedule.dayOf(own.start); const to = schedule.dayOf(own.finish);
          if ((from === null || from <= b) && (to === null || to >= a)) { if (from !== null) a = Math.max(a, from); if (to !== null) b = Math.min(b, to); }
          let cal = up(r).map((x) => calendarOf(stepOf(x))).find(Boolean) || null;
          for (let x = k, n = 0; !cal && x && n < 100; x = x.parent === null ? null : plan.tasks.get(x.parent), n++) cal = calendarOf(x.id);
          cal = cal || calendarOf(planId);
          if (cal && unclear(cal)) odd.add(cal.name || '#' + cal.id);
          mine.push({ task: k, a, b, cal }); first = Math.min(first, a); last = Math.max(last, b);
        }
        if (mine.length) jobs.set(r.id, mine);
      }
      const start = first === Infinity ? 0 : mondayOf(first); const length = first === Infinity ? 0 : last - start + 1;
      const told = { untimed: [...untimed], unclear: [...odd] };
      if (length / 7 > MOST) return Object.assign({ loads: [], long: true, idle: [] }, told);
      /** The need of a resource per day, with its hours. */
      const days = new Map(); const seen = new Map();
      const workday = (cal, day) => { if (!cal) return { hours: null }; const key = cal.id + '|' + day; if (!seen.has(key)) seen.set(key, dayIn(cal, day)); return seen.get(key); };
      for (const [id, mine] of jobs) {
        const r = byId.get(id); const each = r.usage || 1; const need = new Float64Array(length); const room = new Map(); let known = true;
        for (const j of mine) for (let d = j.a; d <= j.b; d++) { const w = workday(j.cal, d); if (!w) continue; need[d - start] += each; if (w.hours === null) known = false; else room.set(d, Math.max(room.get(d) || 0, w.hours)); }
        const sum = need.reduce((n, x) => n + x, 0);
        days.set(id, { need, sum, work: r.work, hours: r.work && sum ? need.map((x) => (x / sum) * r.work) : null, room: known && room.size ? [...room.values()].reduce((n, x) => n + x, 0) * each : null });
      }
      /** Those in a pool that work, each counted once: a pool within the pool by those in it. @param {any} p @param {Set<string>} been @returns {any[]} */
      const inside = (p, been) => (kids.get(p.id) || []).flatMap((x) => { if (been.has(x.id) || x.kind !== p.kind) return []; been.add(x.id); return days.has(x.id) ? [x] : inside(x, been); });
      const loads = []; const idle = [];
      for (const r of list) {
        const pool = !days.has(r.id); const from = pool ? inside(r, new Set([r.id])) : [r];
        if (!from.some((x) => days.get(x.id).sum > 0)) { idle.push(r); continue; }
        const need = new Float64Array(length); const hours = new Float64Array(length); let any = false;
        for (const x of from) { const d = days.get(x.id); for (let i = 0; i < length; i++) { need[i] += d.need[i]; if (d.hours) hours[i] += d.hours[i]; } any = any || !!d.hours; }
        const available = r.usage || null; let most = 0; let at = null; const over = { days: 0, first: /** @type {number|null} */ (null), tasks: /** @type {any[]} */ ([]) }; const weeks = [];
        for (let i = 0; i < length; i++) {
          if (need[i] > most + 1e-9) { most = need[i]; at = start + i; }
          if (available !== null && need[i] > available + 1e-9) { over.days++; if (over.first === null) over.first = start + i; }
          if (i % 7 === 0) weeks.push({ monday: start + i, week: weekOf(start + i), most: 0, hours: /** @type {number|null} */ (any ? 0 : null) });
          const w = weeks[weeks.length - 1]; w.most = Math.max(w.most, need[i]); if (any) w.hours += hours[i];
        }
        if (over.days) for (const x of from) for (const j of /** @type {any[]} */ (jobs.get(x.id))) { for (let d = j.a; d <= j.b; d++) if (need[d - start] > /** @type {number} */ (available) + 1e-9 && workday(j.cal, d)) { if (!over.tasks.includes(j.task)) over.tasks.push(j.task); break; } }
        loads.push({ id: r.id, name: r.name || r.identification || '', kind: r.kind, available, pool, most, first: at, over, work: pool ? null : r.work, room: pool ? null : /** @type {any} */ (days.get(r.id)).room, weeks });
      }
      const late = (x) => (x.over.days ? 0 : short(x) ? 1 : 2);
      return Object.assign({ loads: loads.sort((a, b) => late(a) - late(b)), long: false, idle }, told);
    }
    /** Whether a resource's hours do not fit in the days it works. @param {Load} x */
    const short = (x) => x.work !== null && x.work !== undefined && x.room !== null && x.work > x.room + 1e-6;
    /** @param {Uint8Array} bytes @returns {Promise<{plan: any, res: any, cals: any[]}>} */
    async function load(bytes) {
      const plan = await schedule.load(bytes); const res = await resources.load(bytes);
      return { plan, res, cals: (await calendars.load(bytes)).calendars };
    }
    /** The weeks of every resource as a table. @param {ReturnType<typeof loadsOf>} got @param {(key: string) => string} t */
    function tableOf(got, t) {
      const two = (v) => (v === null ? null : Math.round(v * 100) / 100 + 0);
      const columns = [['resurs', 'text'], ['slag', 'text'], ['vecka', 'text'], ['fran', 'date'], ['till', 'date'], ['behov', 'real'], ['finns', 'real'], ['timmar', 'real']].map(([name, type]) => ({ name, type, label: t('resload.col.' + name) }));
      return { columns, rows: got.loads.flatMap((x) => x.weeks.map((w) => [x.name || null, t('ai.change.resource.kind.' + x.kind), w.week, schedule.textOf(w.monday), schedule.textOf(w.monday + 6), two(w.most), x.available, two(w.hours)])) };
    }
    return { KINDS, dayIn, loadsOf, short, load, tableOf };
  });
})();
