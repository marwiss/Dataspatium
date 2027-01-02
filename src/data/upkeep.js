// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The upkeep in the building's logbook (P-2004), in pure IFC: the plan is an IfcWorkSchedule of the type PLANNED with the identification MAINTENANCE, with an
 * IfcTask per thing to do and its first day; one that comes back has an IfcTaskTimeRecurring with an IfcRecurrencePattern: by the year or the month on a day of the month,
 * or as other programs write it, by the day, by the week on its weekdays, or on such as the first Monday of a month (P-2144).
 * What has been done is a task nested under it (data/log-steps `event`), and the next day is counted from the pattern and the last time it was done.
 *
 * A day that a month does not have, such as the 31st or 29 February, is that month's last. Something done shortly before its day, within a quarter of the time
 * between two, counts as that day's. An OVK that comes back by the year is counted by its regulation instead (data/ventilation-control, P-3334). A pattern of another kind is said not to be read, never guessed. Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/upkeep', ['data/log-steps', 'data/log-events', 'data/control-due', 'data/ventilation-control'], (logSteps, logEvents, controlDue, ventilation) => {
    const PLAN = 'MAINTENANCE'; const YEARLY = 'YEARLY_BY_DAY_OF_MONTH'; const MONTHLY = 'MONTHLY_BY_DAY_OF_MONTH'; const PLACED = { MONTHLY_BY_POSITION: 1, YEARLY_BY_POSITION: 12 };
    /** What may be planned. */ const KINDS = ['MAINTENANCE', 'INSPECTION', 'OPERATION'];
    /** How many days ahead upkeep counts as near. */ const SOON = 30;
    /** So many times are looked through at most. */ const MOST = 20000;
    const DAY = 864e5; const clean = (v) => String(v === null || v === undefined ? '' : v).trim(); const say = (key, p) => D.require('ui/i18n').t(key, p);
    const at = (day) => Date.parse(day + 'T00:00:00Z'); const dayText = (ms) => new Date(ms).toISOString().slice(0, 10);
    /** The day of a month counted from year 0, its last when it has no such day. */
    const inMonth = (month, day) => { const y = Math.floor(month / 12); const m = month - y * 12; return Date.UTC(y, m, Math.min(day, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())); };
    /** @typedef {{type: string, interval: number, months: number[], days: number[], occurrences: number|null, weekdays?: number[], position?: number}} Repeat */
    /** Whether the days of a pattern can be counted. @param {any} p */
    const known = (p) => !!p && ([YEARLY, MONTHLY, 'DAILY'].includes(p.type) || (p.type === 'WEEKLY' && (p.weekdays || []).every(isWeekday)) || (p.type in PLACED && (p.weekdays || []).length === 1 && isWeekday(p.weekdays[0]) && [1, 2, 3, 4, 5, -1].includes(p.position)));
    const isWeekday = (/** @type {any} */ d) => Number.isInteger(d) && d >= 1 && d <= 7; /** 1 for Monday, as IFC has it. */ const weekdayOf = (/** @type {number} */ ms) => new Date(ms).getUTCDay() || 7;
    /** The first, second … or last weekday of a month counted from year 0, null when the month has no fifth. */
    const placed = (/** @type {number} */ month, /** @type {number} */ weekday, /** @type {number} */ position) => { const last = inMonth(month, 31); if (position < 0) return last - ((weekdayOf(last) - weekday + 7) % 7) * DAY; const one = inMonth(month, 1); const x = one + (((weekday - weekdayOf(one) + 7) % 7) + (position - 1) * 7) * DAY; return x <= last ? x : null; };

    /** The days of a pattern from the first on, in order. @param {Repeat} p @param {string} first */
    function* daysOf(p, first) {
      if (!known(p) || !first) return;
      const from = at(first); const y = Number(first.slice(0, 4)); const m = Number(first.slice(5, 7)) - 1; const step = Math.max(1, p.interval || 1); let n = 0;
      const days = p.days.length ? p.days : [Number(first.slice(8, 10))]; const months = p.type === MONTHLY || PLACED[p.type] === 1 ? [m] : p.months.length ? p.months.map((x) => x - 1) : [m];
      const weekdays = p.weekdays && p.weekdays.length ? p.weekdays : [weekdayOf(from)]; const monday = from - (weekdayOf(from) - 1) * DAY; const own12 = p.type === MONTHLY || PLACED[p.type] === 1 ? 1 : 12;
      /** The days of the k:th day, week, month or year. @param {number} k @returns {Array<number|null>} */
      const turn = (k) => (p.type === 'DAILY' ? [from + k * step * DAY] : p.type === 'WEEKLY' ? weekdays.map((d) => monday + (k * step * 7 + d - 1) * DAY)
        : months.flatMap((x) => { const month = y * 12 + x + k * step * own12; return p.type in PLACED ? [placed(month, weekdays[0], /** @type {number} */ (p.position))] : days.map((d) => inMonth(month, d)); }));
      for (let k = 0; k < MOST; k++) {
        const own = /** @type {number[]} */ (turn(k).filter((x) => x !== null && x >= from));
        for (const x of Array.from(new Set(own)).sort((a, b) => a - b)) { if (p.occurrences && n >= p.occurrences) return; n++; yield dayText(x); }
      }
    }
    /** The next day, after the last time it was done; '' when it does not come again. @param {Repeat} p @param {string} first @param {string} last */
    function nextOf(p, first, last) {
      let before = ''; const days = daysOf(p, first);
      for (const day of days) {
        if (!last || day > last) {
          if (!last) return day;
          const after = days.next().value || ''; const gap = before ? at(day) - at(before) : after ? at(after) - at(day) : 0;
          return gap && at(day) - at(last) <= gap / 4 ? after : day;
        }
        before = day;
      }
      return '';
    }
    /** How many whole years are between two times of a pattern with one day a turn, 0 for any other. @param {any} p */
    const yearsOf = (p) => { const n = p.interval || 1; if (p.months.length > 1 || p.days.length > 1) return 0; return p.type === YEARLY ? n : p.type === MONTHLY && n % 12 === 0 ? n / 12 : 0; };
    /** The next day of an OVK, each one made counted from the one before (BFS 2011:16 3 §). @param {Repeat} p @param {string} first @param {string[]} made @param {number} years */
    function nextOvk(p, first, made, years) {
      if (p.occurrences && made.length >= p.occurrences) return '';
      return made.reduce((due, day) => ventilation.nextOf(day, due, years).next, daysOf(p, first).next().value || '');
    }
    /** A weekday's name; 5 January 2026 is a Monday. @param {number} d */
    const dayName = (d) => new Intl.DateTimeFormat(D.require('ui/i18n').locale(), { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + d));
    /** How often, in words. @param {any} p @returns {string} */
    function everyText(p) {
      if (!p) return ''; if (!known(p)) return say('logbook.upkeep.every.other'); const n = p.interval || 1; const days = (p.weekdays || []).slice().sort((a, b) => a - b).map(dayName);
      const often = say('logbook.upkeep.every.' + ({ DAILY: 'day', WEEKLY: 'week' }[p.type] || (p.type === MONTHLY || PLACED[p.type] === 1 ? 'month' : 'year')), { n });
      if (p.type in PLACED) return say('logbook.upkeep.every.placed', { often, place: say('logbook.upkeep.place.' + (p.position < 0 ? 'last' : p.position)), day: days[0] });
      return p.type === 'WEEKLY' && days.length ? say('logbook.upkeep.every.on', { often, days: D.require('ui/i18n').listOf(days, 7) }) : often;
    }
    /** Whether the form can say a pattern whole: once a year or a month, on one day, without an end. @param {any} p */
    const plainOf = (p) => !!p && [YEARLY, MONTHLY].includes(p.type) && p.days.length <= 1 && p.months.length <= 1 && !p.occurrences;

    /**
     * @typedef {{guid: string, name: string, about: string, kind: string, repeat: any, first: string, due: string, last: string, state: ''|'overdue'|'today'|'soon'|'later', days: number, unread: boolean, actors: string[], skills: string[], elements: number[], guids: string[], times: number}} UpkeepRow
     *   skills: the competence it asks for (IfcLaborResource); due: the next day, '' when nothing more is to be done or the day is not known; last: when it was last done; days: left, negative when past
     */
    /** The plan's tasks with their next day, the earliest first and those with nothing left last. @param {any} read data/log-events' @param {string} [today] @returns {UpkeepRow[]} */
    function rowsOf(read, today = controlDue.today()) {
      const ordered = new Set((read.orders || []).flatMap((/** @type {any} */ o) => o.tasks.map((/** @type {any} */ x) => x.guid))); // the work of an order is followed there, with its points (data/faults)
      const own = read.events.filter((e) => e.plan === PLAN && !ordered.has(e.guid)); const by = new Map(own.map((e) => [e.guid, e])); const rows = [];
      for (const e of own) {
        const top = by.get(e.parent); if (top && e.done) continue; // what was done of a task is told on it
        const ovk = ventilation.isOvk(e.name); const done = own.filter((x) => x.parent === e.guid && x.done && !(ovk && ventilation.isAgain(x.name))); const start = e.start || e.due; const often = ovk && start && e.repeat ? yearsOf(e.repeat) : 0;
        // An OVK entered in the diary, of the same system, is this one too, unless it was made an interval or more before the first day planned.
        const beside = often ? read.events.filter((x) => !x.plan && x.done && x.day && x.kind === 'INSPECTION' && ventilation.isOvk(x.name) && !ventilation.isAgain(x.name) && ventilation.addYears(x.day, often) > start && x.elements.some((y) => e.elements.some((z) => z.id === y.id))) : [];
        const made = Array.from(new Set(done.concat(beside).map((x) => x.day).filter(Boolean))).sort(); const last = made[made.length - 1] || (e.done && !e.repeat ? e.day : ''); const first = start; const years = often; const due = years ? nextOvk(e.repeat, first, made, years) : e.repeat ? nextOf(e.repeat, first, last) : e.done || done.length ? '' : e.due || e.start; const left = due ? controlDue.stateOf({ due }, today) : { state: '', days: 0 };
        rows.push({ guid: e.guid, name: e.name, about: e.about, kind: e.kind, repeat: e.repeat || null, first, due, last, days: left.days, state: /** @type {any} */ (left.state === 'later' && left.days <= SOON ? 'soon' : left.state), unread: !!e.repeat && !known(e.repeat),
          actors: e.actors.map((a) => a.name).filter(Boolean), skills: e.skills || [], elements: e.elements.map((x) => x.id), guids: e.elements.map((x) => x.guid), times: done.length });
      }
      return rows.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.name.localeCompare(b.name));
    }

    /** How a task comes back, as `set_task_time` takes it. @param {string} first @param {any} every @param {string} unit year, month, weekday for the same weekday of the month, week, day, '' for once, or keep for the pattern it has */
    function repeatOf(first, every, unit) {
      if (!unit || unit === 'keep') return null; const n = clean(every) === '' ? 1 : Number(clean(every)); if (!Number.isInteger(n) || n < 1 || n > 1000) throw new Error(say('logbook.upkeep.err.every'));
      const day = Number(first.slice(8, 10)); const weekdays = [weekdayOf(at(first))]; if (unit === 'day') return { type: 'DAILY', interval: n }; if (unit === 'week') return { type: 'WEEKLY', interval: n, weekdays };
      if (unit === 'weekday') return { type: 'MONTHLY_BY_POSITION', interval: n, weekdays, position: day > 28 ? -1 : Math.ceil(day / 7) }; // not every month has a fifth, but each has a last
      return unit === 'month' ? { type: MONTHLY, interval: n, days: [day] } : { type: YEARLY, interval: n, months: [Number(first.slice(5, 7))], days: [day] };
    }
    const timeStep = (task, v) => {
      const first = logEvents.dayOf(v.first); if (!first) throw new Error(say('logbook.event.err.day')); const recurrence = repeatOf(first, v.every, v.unit);
      return { tool: 'set_task_time', args: Object.assign({ task, start: first, finish: first }, recurrence ? { recurrence } : {}) };
    };
    /** The competence a task asks for, as the labour it takes. @param {string} task @param {any} skill */
    const skillSteps = (task, skill) => (clean(skill) ? [{ tool: 'create_resource', args: { name: clean(skill), kind: 'labor', tasks: [task] } }] : []);
    /**
     * The steps that plan one thing to do, with the plan first when the model has none. @param {any} read @param {any[]} ops the change set's steps
     * @param {{name: string, kind: string, about?: string, first: string, every?: any, unit?: string, organisation?: string, skill?: string}} v @param {Array<string|number>} ids what it is done to
     */
    function planSteps(read, ops, v, ids) {
      if (read.old) throw new Error(say('logbook.event.err.old')); if (!clean(v.name)) throw new Error(say('logbook.event.err.name'));
      const { step, schedule } = logSteps.plan(read, ops, PLAN, say('logbook.upkeep.schedule')); const steps = step ? [step] : []; const ref = 'new-' + (steps.length + 1); const type = logSteps.typeOf(read.schema, v.kind);
      steps.push({ tool: 'create_task', args: { schedule, name: clean(v.name), description: clean(v.about) || null, predefined_type: type.predefined } }, timeStep(ref, v));
      if (type.attributes) steps.push({ tool: 'set_entity_attributes', args: { id: ref, attributes: type.attributes } });
      for (let i = 0; i < ids.length; i += logSteps.MOST_IDS) steps.push({ tool: 'assign_phase', args: { ids: ids.slice(i, i + logSteps.MOST_IDS), phase: ref } });
      if (clean(v.organisation)) steps.push({ tool: 'assign_actor', args: { ids: [ref], organization: clean(v.organisation), role: null, user_role: null } });
      return steps.concat(skillSteps(ref, v.skill));
    }
    /** The step that gives a planned task another first day or another interval; one that shall not come back again loses its pattern, and a competence not told before is added. @param {UpkeepRow} row @param {any} v */
    const moveSteps = (row, v) => { const step = timeStep(row.guid, v); if (!v.unit && row.repeat) /** @type {any} */ (step.args).recurrence = {}; return [step, ...((row.skills || []).includes(clean(v.skill)) ? [] : skillSteps(row.guid, v.skill))]; };

    /** A warranty's last day: the one written, else its first and how long it lasts (ISO 8601, as IfcDuration is). @param {{start?: string, end?: string, period?: string}} w */
    function warrantyEnd(w) {
      const end = logEvents.dayOf(w.end); if (end) return end;
      const start = logEvents.dayOf(w.start); const m = /^P(?=\d)(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/i.exec(clean(w.period)); if (!start || !m) return '';
      const n = (i) => Number(m[i]) || 0; const month = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1 + n(1) * 12 + n(2); return dayText(inMonth(month, Number(start.slice(8, 10))) + (n(3) * 7 + n(4)) * DAY);
    }
    /** The step that gives elements a warranty: IFC4 has its last day, IFC 4.3 how long it lasts. @param {string} schema @param {number[]} ids @param {string} from @param {any} months */
    function warrantySteps(schema, ids, from, months) {
      const start = logEvents.dayOf(from); const n = Number(clean(months)); if (!start) throw new Error(say('logbook.event.err.day')); if (!Number.isInteger(n) || n < 1 || n > 1200) throw new Error(say('logbook.upkeep.err.months'));
      const period = n % 12 ? `P${n}M` : `P${n / 12}Y`; const late = /^IFC4X3/.test(schema) ? { name: 'WarrantyPeriod', value: period } : { name: 'WarrantyEndDate', value: warrantyEnd({ start, period }) }; const steps = [];
      for (let i = 0; i < ids.length; i += logSteps.MOST_IDS) steps.push({ tool: 'set_properties', args: { ids: ids.slice(i, i + logSteps.MOST_IDS), pset: 'Pset_Warranty', properties: [{ name: 'WarrantyStartDate', value: start }, late] } });
      return steps;
    }
    return { PLAN, KINDS, SOON, plainOf, known, daysOf, nextOf, isOvk: ventilation.isOvk, everyText, rowsOf, planSteps, moveSteps, warrantyEnd, warrantySteps };
  });
})();
