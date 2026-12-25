// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The operations of catalogue 1.49.0 (core 1.58.0) for ai/write-tools: the work's schedule (create_work_schedule, create_task,
 * set_task_time, link_tasks), its costs (create_cost_schedule, create_cost_item, assign_cost), what the project counts and draws in
 * (set_units, create_context, set_true_north) and who answers for what (assign_actor). `build` checks a call as far as the change
 * set shows it and gives the step, with only what is given on it; what needs the model is the core's to check. `describe` says the
 * step in the person's language. Since catalogue 1.50.0 (core 1.59.0) a cost item is changed and removed, and the schedule has work
 * calendars (create_work_calendar, edit_work_calendar, assign_work_calendar). Since catalogue 1.67.0 (core 1.77.0) a schedule is copied
 * whole (copy_work_schedule), days and lags are counted in working time (worktime) and a cost item is
 * moved; since catalogue 1.71.0 (core 1.81.0) a task too (move_task). Since catalogue 1.112.0 (core 1.131.0) what is asked for and what is
 * ordered for it are written (create_action_request, create_project_order), and a task has its points (procedures). A message never quotes what was sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/write-planning', ['ai/model-ops'], (/** @type {any} */ catalogue) => {
    const { LIMITS, ENUMS } = catalogue;
    /** The steps that make an object with a ref, none of them an element. */
    const CREATES = ['create_work_schedule', 'copy_work_schedule', 'create_task', 'create_cost_schedule', 'create_cost_item', 'create_context', 'create_work_calendar', 'create_action_request', 'create_project_order'];
    /** How a task may come back (set_task_time's recurrence), and what IFC gives each pattern: all of it and nothing else. @type {Record<string, string[]>} */
    const RECURRENCES = { YEARLY_BY_DAY_OF_MONTH: ['months', 'days'], MONTHLY_BY_DAY_OF_MONTH: ['days'], MONTHLY_BY_POSITION: ['weekdays', 'position'], WEEKLY: ['weekdays'], DAILY: [] };
    /** The components, with the highest number each lists. @type {Record<string, number>} */
    const COMPONENTS = { months: 12, days: 31, weekdays: 7, position: 5 };
    /** The steps that take something away, which the person confirms. */
    const DELETES = ['remove_cost_item'];
    /** The fields of these operations that name an object (ids apart), for the GlobalIds of a proposal (withGuids). */
    const NAMING = ['schedule', 'parent', 'before', 'task', 'from', 'to', 'item', 'plan', 'calendar'];
    /** What a ref in a field must be made by. */
    const TASK = ['create_task', 'create_phase'];
    const SCHEDULE = ['create_work_schedule', 'copy_work_schedule'];
    const UNIT_KINDS = ['length', 'area', 'volume', 'angle', 'pressure'];
    const DAYS = ['start', 'finish', 'actual_start', 'actual_finish'];

    /** @param {any} h ai/write-tools' helpers: given, finite, number, text, idOrRef, idList, fmt, idsText, REF, madeBy, dayOf, actorRole, roleText */
    function create(h) {
      const { given, finite, number, text, fmt, idsText } = h;
      const clean = (a, key) => { const v = text(a, key); return v === null ? null : v.trim(); };
      /** The texts given, on the step. @param {any} a @param {any} op @param {string[]} keys */
      const texts = (a, op, keys) => { for (const key of keys) { const v = clean(a, key); if (v) op[key] = v; } };
      function named(a, tool, what) {
        const name = clean(a, 'name');
        if (!name) throw new Error(`name is required: the ${what}'s name`);
        return { tool, name };
      }
      /** true, false or null (left off the step). @param {any} a @param {string} key @param {any} op */
      function flag(a, key, op) {
        if (a[key] === undefined || a[key] === null) return;
        if (typeof a[key] !== 'boolean') throw new Error(`${key} must be true, false or null`);
        op[key] = a[key];
      }
      /** remove, on the step only when true. */
      function removing(a, op) { flag(a, 'remove', op); if (op.remove === false) delete op.remove; }
      /** One of a list's values in capitals, or null. @param {any} a @param {string} key @param {string[]} values */
      function oneOf(a, key, values) {
        if (!given(a[key])) return null;
        const v = String(a[key]).trim().toUpperCase();
        if (!values.includes(v)) throw new Error(`${key} must be ${values.join(', ')} or null`);
        return v;
      }
      /** A schedule, a task or a cost item by its ref, GlobalId, id or name. @param {any} cs @param {any} v @param {string} key @param {string[]} made @param {string} what */
      function thing(cs, v, key, made, what) {
        const x = typeof v === 'string' ? v.trim() : v;
        if (Number.isInteger(x) || (typeof x === 'string' && (h.REF.test(x) || /^\d+$/.test(x)))) {
          const id = h.idOrRef(cs, x, key);
          const tool = h.madeBy(cs, id);
          if (tool && !made.includes(tool)) throw new Error(`${key} ${id} is made by ${tool}, and ${key} names a ${what}: its ref, GlobalId, id or name`);
          return id;
        }
        if (typeof x !== 'string' || !x || x.length > LIMITS.text_length) throw new Error(`${key} is a ${what}'s ref, GlobalId, id or name of at most ${LIMITS.text_length} characters`);
        return x;
      }
      const required = (cs, a, key, made, what) => { if (!given(a[key])) throw new Error(`${key} is required: the ${what}'s ref, GlobalId, id or name`); return thing(cs, a[key], key, made, what); };
      /** The schedule or the parent, or neither (the model's only schedule). */
      function under(cs, a, op, schedule, item, what) {
        if (given(a.schedule)) op.schedule = thing(cs, a.schedule, 'schedule', schedule === 'create_work_schedule' ? SCHEDULE : [schedule], schedule === 'create_work_schedule' ? 'work schedule' : 'cost schedule');
        if (given(a.parent)) op.parent = thing(cs, a.parent, 'parent', item, what);
      }
      /** A whole number of days within the core's limit; null when not given. */
      function days(a, key, least) {
        if (!given(a[key])) return null;
        if (!Number.isInteger(a[key]) || a[key] < least || a[key] > LIMITS.max_days) throw new Error(`${key} is a whole number of days, ${least} to ${LIMITS.max_days}, or null`);
        return a[key];
      }
      const inclusive = (start, finish) => Math.round((Date.parse(finish) - Date.parse(start)) / 864e5) + 1;
      /** Two days and a duration that agree. @param {any} op */
      function agree(op) {
        if (op.start && op.finish && op.finish < op.start) throw new Error(`finish ${op.finish} is before start ${op.start}`);
        // Working days are counted by the task's calendar, which only the core reads.
        if (op.start && op.finish && op.duration && op.tool !== 'set_task_time' && !op.worktime && inclusive(op.start, op.finish) !== op.duration) throw new Error(`start ${op.start} to finish ${op.finish} is ${inclusive(op.start, op.finish)} days, not ${op.duration}; give two of the three`);
        if (op.actual_start && op.actual_finish && op.actual_finish < op.actual_start) throw new Error(`actual_finish ${op.actual_finish} is before actual_start ${op.actual_start}`);
      }
      const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
      /** How a task comes back: {} takes it off. @param {any} v */
      function recurrence(v) {
        const keys = ['type', 'interval', 'months', 'days', 'weekdays', 'position', 'occurrences'];
        if (!plain(v) || Object.keys(v).some((k) => !keys.includes(k))) throw new Error(`recurrence is {${keys.join(', ')}}, {} to take it off, or null`);
        const has = (k) => given(v[k]) && !(Array.isArray(v[k]) && !v[k].length);
        if (!keys.some(has)) return {};
        const needs = Object.prototype.hasOwnProperty.call(RECURRENCES, v.type) ? RECURRENCES[v.type] : null;
        if (!needs) throw new Error(`recurrence.type must be ${Object.keys(RECURRENCES).join(' or ')}`);
        const op = /** @type {any} */ ({ type: v.type });
        for (const k of ['interval', 'occurrences']) if (has(k)) { if (!Number.isInteger(v[k]) || v[k] < 1 || v[k] > 1000) throw new Error(`recurrence.${k} is a whole number, 1 to 1000, or null`); op[k] = v[k]; }
        for (const k of Object.keys(COMPONENTS)) if (!needs.includes(k) && has(k)) throw new Error(`recurrence.${k} goes with ${Object.keys(RECURRENCES).filter((x) => RECURRENCES[x].includes(k)).join(' and ')}, not with ${v.type}`);
        for (const k of needs) {
          const most = COMPONENTS[k];
          if (k === 'position') {
            if (op.weekdays.length > 1) throw new Error('recurrence.weekdays of MONTHLY_BY_POSITION is one weekday, 1 (Monday) to 7 (Sunday)');
            if (!Number.isInteger(v.position) || !v.position || Math.abs(v.position) > most) throw new Error('recurrence.position is which of the weekday in the month: 1 for the first to 5, or -1 for the last to -5');
            op.position = v.position; continue;
          }
          if (!Array.isArray(v[k]) || !v[k].length || v[k].some((/** @type {any} */ x) => !Number.isInteger(x) || x < 1 || x > most)) throw new Error(`recurrence.${k} lists whole numbers from 1 to ${most}, at least one`);
          op[k] = [...new Set(/** @type {number[]} */ (v[k]))].sort((x, y) => x - y);
        }
        const last = op.days ? op.days[op.days.length - 1] : 0;
        for (const m of op.months || []) if (last > new Date(Date.UTC(2024, m, 0)).getUTCDate()) throw new Error(`recurrence: month ${m} has no day ${last}; give days that every month named has`);
        return op;
      }
      /** A list of objects of the fields known, or null. */
      function rows(a, key, most, keys) {
        if (!given(a[key])) return null;
        if (!Array.isArray(a[key]) || a[key].length > most) throw new Error(`${key} is a list of at most ${most} {${keys.join(', ')}}, or null`);
        for (const [i, v] of a[key].entries()) if (!plain(v) || Object.keys(v).some((k) => !keys.includes(k))) throw new Error(`${key}[${i}] is {${keys.join(', ')}}`);
        return a[key].length ? a[key] : null;
      }

      /** Unit prices, {amount, category, unit_basis}, or null when none is given. @param {any} a @param {string} key values, or a resource's costs */
      function prices(a, key) {
        const values = rows(a, key, LIMITS.max_cost_values, ['amount', 'category', 'unit_basis']);
        const units = ENUMS.cost_units.filter((u) => u !== 'pcs');
        return values && values.map((v, i) => {
          const at = `${key}[${i}]`; const out = {}; const category = clean(v, 'category');
          if (given(v.amount) && !finite(v.amount)) throw new Error(`${at}.amount is an amount of money, a number`);
          if (given(v.amount)) out.amount = v.amount;
          if (category) out.category = category;
          if (out.amount === undefined && !category) throw new Error(`${at} needs an amount, or a category alone for the sum of what the items nested in it cost of it (* for all)`);
          if (given(v.unit_basis)) {
            const b = v.unit_basis;
            if (!plain(b) || !units.includes(b.unit) || (given(b.value) && !(finite(b.value) && b.value > 0))) throw new Error(`${at}.unit_basis is {value above zero, unit one of ${units.join(', ')}}, or null for a price per piece or for the whole`);
            if (out.amount === undefined) throw new Error(`${at} has a unit_basis without an amount`);
            out.unit_basis = { value: given(b.value) ? b.value : 1, unit: b.unit };
          }
          return out;
        });
      }
      /** A cost item's unit prices and quantities, on the step when given. @param {any} a @param {any} op */
      function priced(a, op) {
        const values = prices(a, 'values'); if (values) op.values = values;
        const quantities = rows(a, 'quantities', LIMITS.max_quantities, ['name', 'value', 'unit']);
        if (quantities) op.quantities = quantities.map((q, i) => {
          const at = `quantities[${i}]`; const name = clean(q, 'name');
          if (!name) throw new Error(`${at}.name is the quantity's name, such as NetSideArea`);
          if (!ENUMS.cost_units.includes(q.unit)) throw new Error(`${at}.unit is one of ${ENUMS.cost_units.join(', ')}`);
          if (!finite(q.value) || q.value < 0 || (q.unit === 'pcs' && !Number.isInteger(q.value))) throw new Error(`${at}.value is a quantity of zero or more, a whole number of pieces`);
          return { name, value: q.value, unit: q.unit };
        });
        const kind = (u) => (u === 't' ? 'kg' : u === 'd' ? 'h' : u);
        if (op.quantities && new Set(op.quantities.map((q) => kind(q.unit))).size > 1) throw new Error('quantities are added up, so they are of one kind; make a cost item of each');
      }
      /** A text a step changes: null leaves it, and an empty one takes it off. @param {any} a @param {any} op @param {string[]} keys */
      const changed = (a, op, keys) => { for (const key of keys) if (a[key] !== null && a[key] !== undefined) op[key] = clean(a, key) || ''; };
      /** A name a step changes, never to nothing. @param {any} a @param {any} op */
      function renamed(a, op) {
        if (a.name === null || a.name === undefined) return;
        op.name = clean(a, 'name');
        if (!op.name) throw new Error('name must not be empty; null keeps it');
      }
      /** HH:MM. @param {any} v @param {string} at */
      function timeOf(v, at) {
        const x = typeof v === 'string' ? v.trim() : '';
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(x)) throw new Error(`${at} is a time of day HH:MM, such as 07:00`);
        return x;
      }
      /** The days a working time holds or a day off spans, on the row when given. @param {any} x @param {any} out @param {string} at */
      function spanOf(x, out, at) {
        for (const key of ['start', 'finish']) { const d = h.dayOf(x[key], `${at}.${key}`); if (d) out[key] = d; }
        if (out.start && out.finish && out.finish < out.start) throw new Error(`${at}: finish ${out.finish} is before start ${out.start}`);
      }
      /** A work calendar's working times. @param {any} v */
      function workTimes(v) {
        if (!Array.isArray(v) || !v.length || v.length > LIMITS.max_work_times) throw new Error(`work_times is a list of 1 to ${LIMITS.max_work_times} {name, weekdays, hours, start, finish}`);
        return rows({ work_times: v }, 'work_times', LIMITS.max_work_times, ['name', 'weekdays', 'hours', 'start', 'finish']).map((x, i) => {
          const at = `work_times[${i}]`; const out = {}; const label = clean(x, 'name');
          if (label) out.name = label;
          if (given(x.weekdays)) {
            if (!Array.isArray(x.weekdays) || !x.weekdays.length || x.weekdays.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) throw new Error(`${at}.weekdays is a list of days of the week, 1 for Monday to 7 for Sunday, or null for every day`);
            out.weekdays = [...new Set(x.weekdays)].sort((p, q) => p - q);
          }
          const hours = rows(x, 'hours', LIMITS.max_day_periods, ['start', 'finish']);
          if (hours) {
            out.hours = hours.map((p, k) => ({ start: timeOf(p.start, `${at}.hours[${k}].start`), finish: timeOf(p.finish, `${at}.hours[${k}].finish`) })).sort((p, q) => (p.start < q.start ? -1 : p.start > q.start ? 1 : 0));
            if (out.hours.some((p) => p.finish <= p.start)) throw new Error(`${at}.hours: each period finishes after it starts, the same day; give a night's work as two periods, one until 23:59 and one from 00:00`);
            if (out.hours.some((p, k) => k && p.start < out.hours[k - 1].finish)) throw new Error(`${at}.hours: the periods overlap`);
          }
          spanOf(x, out, at);
          return out;
        });
      }
      /** A work calendar's days off, an empty list for none. @param {any} v */
      function daysOff(v) {
        return (rows({ days_off: v }, 'days_off', LIMITS.max_work_times, ['name', 'start', 'finish', 'yearly']) || []).map((x, i) => {
          const at = `days_off[${i}]`; const out = {}; const label = clean(x, 'name');
          if (label) out.name = label;
          spanOf(x, out, at);
          if (!out.start) throw new Error(`${at} needs start, the day off or the first of them`);
          flag(x, 'yearly', out); if (out.yearly === false) delete out.yearly;
          if (out.yearly && out.finish && out.finish !== out.start) throw new Error(`${at}: a day off that comes back every year is one day; give each day of its own`);
          return out;
        });
      }
      /** What a request and an order have in common: their texts, their kind and what they are about. */
      function asked(cs, a, tool, what, kinds) {
        const op = named(a, tool, what);
        texts(a, op, ['identification', 'description', 'status']);
        const long = String(given(a.long_description) ? a.long_description : '').trim();
        if (long.length > LIMITS.entity_text_length) throw new Error(`long_description is at most ${LIMITS.entity_text_length} characters`);
        if (long) op.long_description = long;
        const kind = oneOf(a, 'predefined_type', kinds); if (kind) op.predefined_type = kind;
        if (Array.isArray(a.ids) && a.ids.length) {
          op.ids = [...new Set(h.idList(cs, a.ids))];
          const wrong = op.ids.find((/** @type {any} */ id) => CREATES.includes(h.madeBy(cs, id)));
          if (wrong !== undefined) throw new Error(`${wrong} is made by ${h.madeBy(cs, wrong)}; ids are the elements, rooms and storeys that the ${what} is about`);
        }
        return op;
      }
      const BUILD = {
        create_work_schedule(_cs, a) {
          const op = named(a, 'create_work_schedule', 'work schedule');
          texts(a, op, ['identification', 'description']);
          const kind = oneOf(a, 'predefined_type', ENUMS.schedule_types); if (kind) op.predefined_type = kind;
          for (const key of ['start', 'finish']) { const d = h.dayOf(a[key], key); if (d) op[key] = d; }
          agree(op);
          texts(a, op, ['plan']);
          return op;
        },
        copy_work_schedule(cs, a) {
          const op = Object.assign(named(a, 'copy_work_schedule', 'work schedule'), { schedule: required(cs, a, 'schedule', SCHEDULE, 'work schedule') });
          texts(a, op, ['identification', 'description']);
          const kind = oneOf(a, 'predefined_type', ENUMS.schedule_types); if (kind) op.predefined_type = kind;
          flag(a, 'progress', op);
          return op;
        },
        create_task(cs, a) {
          const op = named(a, 'create_task', 'task');
          under(cs, a, op, 'create_work_schedule', TASK, 'task');
          texts(a, op, ['identification', 'description']);
          const kind = oneOf(a, 'predefined_type', ENUMS.task_types); if (kind) op.predefined_type = kind;
          flag(a, 'milestone', op);
          for (const key of ['start', 'finish']) { const d = h.dayOf(a[key], key); if (d) op[key] = d; }
          const length = days(a, 'duration', op.milestone ? 0 : 1);
          if (op.milestone && length) throw new Error('a milestone is a point in time and has no duration');
          if (length) op.duration = length;
          flag(a, 'worktime', op);
          if (op.milestone && op.worktime) throw new Error('a milestone is a point in time and has no duration; leave worktime null');
          if (op.milestone && op.start && op.finish && op.start !== op.finish) throw new Error('a milestone is a point in time: give one day');
          agree(op);
          if (given(a.after)) {
            if (!Array.isArray(a.after) || a.after.length > LIMITS.max_ids) throw new Error(`after is a list of at most ${LIMITS.max_ids} tasks, or null`);
            const after = [...new Set(a.after.map((x) => thing(cs, x, 'after', TASK, 'task')))];
            if (op.parent !== undefined && after.some((x) => String(x) === String(op.parent))) throw new Error('a task cannot follow the task it is a part of');
            if (after.length) op.after = after;
          }
          if (given(a.procedures)) {
            if (!Array.isArray(a.procedures) || a.procedures.length > LIMITS.max_ids) throw new Error(`procedures is a list of at most ${LIMITS.max_ids} names, the points of the task in order`);
            const points = a.procedures.map((x, i) => { const v = String(x === null || x === undefined ? '' : x).trim(); if (!v || v.length > 255) throw new Error(`procedures[${i}] is a point's name, 1 to 255 characters`); return v; });
            if (points.length) op.procedures = points;
          }
          return op;
        },
        create_action_request(cs, a) { return asked(cs, a, 'create_action_request', 'request', ENUMS.request_types); },
        create_project_order(cs, a) {
          const op = asked(cs, a, 'create_project_order', 'order', ENUMS.order_types);
          for (const [key, made, what] of /** @type {[string, string[], string][]} */ ([['requests', ['create_action_request'], 'request'], ['tasks', TASK, 'task']])) {
            if (!given(a[key])) continue;
            if (!Array.isArray(a[key]) || a[key].length > LIMITS.max_ids) throw new Error(`${key} is a list of at most ${LIMITS.max_ids} ${what}s, or null`);
            const list = [...new Set(a[key].map((/** @type {any} */ x) => thing(cs, x, key, made, what)))]; if (list.length) op[key] = list;
          }
          return op;
        },
        set_task_time(cs, a) {
          const op = { tool: 'set_task_time', task: required(cs, a, 'task', TASK, 'task') };
          // An empty text takes a day off, so it is not one left out here.
          for (const key of DAYS) if (a[key] !== undefined && a[key] !== null) op[key] = typeof a[key] === 'string' && !a[key].trim() ? '' : h.dayOf(a[key], key);
          const length = days(a, 'duration', 1); if (length) op.duration = length;
          flag(a, 'worktime', op);
          const done = number(a, 'completion', { unit: 'a share' });
          if (done !== null && (done < 0 || done > 1)) throw new Error('completion is how much is done, 0 to 1 (0.5 is half)');
          if (done !== null) op.completion = done;
          if (given(a.recurrence)) op.recurrence = recurrence(a.recurrence);
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give start, finish, duration, worktime, completion, actual_start, actual_finish or recurrence');
          agree(op);
          return op;
        },
        // Its place (catalogue 1.71.0): last in a parent, last among a schedule's tasks, or just before another.
        move_task(cs, a) {
          const op = { tool: 'move_task', task: required(cs, a, 'task', TASK, 'task') };
          if (given(a.parent)) op.parent = thing(cs, a.parent, 'parent', TASK, 'task');
          if (given(a.schedule)) op.schedule = thing(cs, a.schedule, 'schedule', SCHEDULE, 'work schedule');
          if (given(a.before)) op.before = thing(cs, a.before, 'before', TASK, 'task');
          if (Object.keys(op).length !== 3) throw new Error("give one of parent, schedule and before: a task's schedule follows its place");
          for (const key of ['parent', 'before']) if (op[key] !== undefined && String(op[key]) === String(op.task)) throw new Error(`${key} is the task itself`);
          return op;
        },
        link_tasks(cs, a) {
          const op = { tool: 'link_tasks', from: required(cs, a, 'from', TASK, 'task'), to: required(cs, a, 'to', TASK, 'task') };
          if (String(op.from) === String(op.to)) throw new Error('from and to are the same task');
          const type = oneOf(a, 'type', ENUMS.sequence_types); if (type) op.type = type;
          const lag = days(a, 'lag', -LIMITS.max_days); if (lag !== null) op.lag = lag;
          flag(a, 'worktime', op);
          removing(a, op);
          return op;
        },
        create_cost_schedule(_cs, a) {
          const op = named(a, 'create_cost_schedule', 'cost schedule');
          texts(a, op, ['identification', 'description']);
          const kind = oneOf(a, 'predefined_type', ENUMS.cost_schedule_types); if (kind) op.predefined_type = kind;
          texts(a, op, ['status']);
          currency(a, op);
          return op;
        },
        create_cost_item(cs, a) {
          const op = named(a, 'create_cost_item', 'cost item');
          under(cs, a, op, 'create_cost_schedule', ['create_cost_item'], 'cost item');
          texts(a, op, ['identification', 'description']);
          priced(a, op);
          return op;
        },
        // null leaves a field, an empty text or list takes off what the item had (catalogue 1.50.0).
        edit_cost_item(cs, a) {
          const op = { tool: 'edit_cost_item', item: required(cs, a, 'item', ['create_cost_item'], 'cost item') };
          renamed(a, op); changed(a, op, ['identification', 'description']); priced(a, op);
          for (const key of ['values', 'quantities']) if (Array.isArray(a[key]) && !a[key].length) op[key] = [];
          // Its place (catalogue 1.67.0): last in a parent, last among a schedule's items, or just before another.
          const cost = ['create_cost_item'];
          if (given(a.parent)) op.parent = thing(cs, a.parent, 'parent', cost, 'cost item');
          if (given(a.schedule)) op.schedule = thing(cs, a.schedule, 'schedule', ['create_cost_schedule'], 'cost schedule');
          if (given(a.before)) op.before = thing(cs, a.before, 'before', cost, 'cost item');
          if (['parent', 'schedule', 'before'].filter((k) => op[k] !== undefined).length > 1) throw new Error("give one of parent, schedule and before: an item's schedule follows its place");
          for (const key of ['parent', 'before']) if (op[key] !== undefined && String(op[key]) === String(op.item)) throw new Error(`${key} is the item itself`);
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give name, identification, description, values, quantities, parent, schedule or before');
          return op;
        },
        remove_cost_item(cs, a) {
          if (a.confirm !== true) throw new Error('confirm must be true: ask the person before a cost item is removed');
          const op = { tool: 'remove_cost_item', item: required(cs, a, 'item', ['create_cost_item'], 'cost item') };
          if (given(a.nested)) {
            op.nested = String(a.nested).trim().toLowerCase();
            if (op.nested !== 'delete' && op.nested !== 'move') throw new Error('nested is delete (the items in it go too), move (they come where it was) or null');
          }
          op.confirm = true;
          return op;
        },
        create_work_calendar(_cs, a) {
          const op = named(a, 'create_work_calendar', 'work calendar');
          texts(a, op, ['identification', 'description']);
          const kind = oneOf(a, 'predefined_type', ENUMS.calendar_types); if (kind) op.predefined_type = kind;
          op.work_times = workTimes(a.work_times);
          const off = daysOff(a.days_off); if (off.length) op.days_off = off;
          return op;
        },
        edit_work_calendar(cs, a) {
          const op = { tool: 'edit_work_calendar', calendar: required(cs, a, 'calendar', ['create_work_calendar'], 'work calendar') };
          renamed(a, op); changed(a, op, ['identification', 'description']);
          const kind = oneOf(a, 'predefined_type', ENUMS.calendar_types); if (kind) op.predefined_type = kind;
          if (a.work_times !== null && a.work_times !== undefined) op.work_times = workTimes(a.work_times);
          if (a.days_off !== null && a.days_off !== undefined) op.days_off = daysOff(a.days_off);
          if (Object.keys(op).length < 3) throw new Error('nothing to change: give name, identification, description, predefined_type, work_times or days_off');
          return op;
        },
        assign_work_calendar(cs, a) {
          const op = { tool: 'assign_work_calendar', calendar: required(cs, a, 'calendar', ['create_work_calendar'], 'work calendar'), ids: [...new Set(h.idList(cs, a.ids))] };
          const wrong = op.ids.find((id) => { const by = h.madeBy(cs, id); return by && ![...SCHEDULE, 'create_task', 'create_phase', 'create_resource'].includes(by); });
          if (wrong !== undefined) throw new Error(`${wrong} is made by ${h.madeBy(cs, wrong)}; a work calendar is given to work schedules, tasks and resources`);
          removing(a, op);
          return op;
        },
        assign_cost(cs, a) {
          const op = { tool: 'assign_cost', item: required(cs, a, 'item', ['create_cost_item'], 'cost item'), ids: [...new Set(h.idList(cs, a.ids))] };
          const wrong = op.ids.find((id) => ['create_cost_schedule', 'create_cost_item', ...SCHEDULE, 'create_context', 'create_group', 'define_type'].includes(h.madeBy(cs, id)));
          if (wrong !== undefined) throw new Error(`${wrong} is made by ${h.madeBy(cs, wrong)}; a cost item covers elements, spaces, tasks and resources`);
          texts(a, op, ['quantity_name']); removing(a, op);
          if (op.remove && op.quantity_name) throw new Error('quantity_name goes with giving elements; what leaves takes its quantities with it');
          return op;
        },
        set_units(_cs, a) {
          const op = { tool: 'set_units' };
          for (const key of UNIT_KINDS) {
            if (!given(a[key])) continue;
            const v = String(a[key]).trim(); const list = ENUMS[key + '_units'];
            if (!list.includes(v)) throw new Error(`${key} must be one of ${list.join(', ')}, or null`);
            op[key] = v;
          }
          currency(a, op);
          if (Object.keys(op).length < 2) throw new Error('give length, area, volume, angle, pressure or currency');
          flag(a, 'convert', op);
          return op;
        },
        create_context(cs, a) {
          const type = ENUMS.context_types.find((x) => x.toLowerCase() === String(a.type || '').trim().toLowerCase());
          if (!type) throw new Error('type must be Model (three dimensions) or Plan (two)');
          const op = { tool: 'create_context', type };
          texts(a, op, ['identifier']);
          const view = oneOf(a, 'target_view', ENUMS.target_views); if (view) op.target_view = view;
          if (given(a.parent)) {
            op.parent = h.idOrRef(cs, a.parent, 'parent');
            const made = h.madeBy(cs, op.parent);
            if (made && made !== 'create_context') throw new Error(`parent ${op.parent} is made by ${made}; parent names a context of the project's own`);
          }
          const precision = number(a, 'precision', { positive: true });
          if (precision !== null && precision > 1) throw new Error('precision is a distance in metres, at most 1, such as 0.00001');
          const sub = op.identifier !== undefined || op.target_view !== undefined || op.parent !== undefined;
          if (sub && (op.identifier === undefined || op.target_view === undefined)) throw new Error('a sub-context needs both an identifier, such as Body, and a target_view, such as MODEL_VIEW');
          if (sub && precision !== null) throw new Error("a sub-context has its parent's precision; leave precision null");
          if (precision !== null) op.precision = precision;
          return op;
        },
        set_true_north(_cs, a) {
          const angle = number(a, 'angle', { unit: 'degrees' });
          if (angle !== null && Math.abs(angle) > 360) throw new Error('angle is degrees clockwise from the y axis of the model to true north, -360 to 360, or null to take it off');
          return { tool: 'set_true_north', angle };
        },
        assign_actor(cs, a) {
          const person = given(a.person) ? h.personOf(a.person, 'person') : {}; const named = Object.keys(person).length > 0;  // only from the person's own form (B-310)
          const op = Object.assign({ tool: 'assign_actor', ids: [...new Set(h.idList(cs, a.ids))] }, h.actorRole(a, false, named), named ? { person } : {});
          const wrong = op.ids.find((id) => ['create_context', 'define_type'].includes(h.madeBy(cs, id)));
          if (wrong !== undefined) throw new Error(`${wrong} is made by ${h.madeBy(cs, wrong)}; an organisation answers for elements, spaces, storeys, groups and tasks`);
          removing(a, op);
          return op;
        },
      };
      /** The currency by its code. @param {any} a @param {any} op */
      function currency(a, op) {
        if (!given(a.currency)) return;
        op.currency = String(a.currency).trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(op.currency)) throw new Error('currency is an ISO 4217 code such as SEK, or null');
      }

      const t = (k, p) => D.t(k, p);
      const name = (v) => (typeof v === 'number' ? '#' + v : fmt(v));
      const facts = (parts) => { const s = parts.filter(Boolean).join(', '); return s ? ': ' + s : ''; };
      const span = (op) => (op.start || op.finish ? t('ai.change.phase.days', { start: op.start || '–', finish: op.finish || '–' }) : null);
      const basisText = (b) => (b ? ` / ${b.value === 1 ? '' : fmt(b.value) + ' '}${unitText(b.unit)}` : '');
      const unitText = (u) => (u === 'pcs' ? t('ai.change.cost.pcs') : u === 'deg' || u === 'rad' ? t('ai.change.units.' + u) : ({ m2: 'm²', m3: 'm³' }[u] || u));
      const durationText = (op) => t(op.worktime ? 'ai.change.task.duration.work' : 'ai.change.task.duration', { n: op.duration });
      const monthName = (/** @type {number} */ m) => new Intl.DateTimeFormat(D.require('ui/i18n').locale(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, m - 1, 1)));
      /** How a task comes back, in words. @param {any} r */
      const weekdayName = (/** @type {number} */ d) => new Intl.DateTimeFormat(D.require('ui/i18n').locale(), { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + d)); // 5 January 2026 is a Monday
      const AGAIN = { YEARLY_BY_DAY_OF_MONTH: 'year', MONTHLY_BY_DAY_OF_MONTH: 'month', MONTHLY_BY_POSITION: 'placed', WEEKLY: 'week', DAILY: 'day' };
      const placeText = (/** @type {number} */ p) => (p >= -1 ? t('logbook.upkeep.place.' + (p < 0 ? 'last' : p)) : t('ai.change.task.again.fromend', { n: -p }));
      const againText = (r) => (!r.type ? t('ai.change.task.again.none') : t('ai.change.task.again.' + AGAIN[r.type], { n: r.interval || 1, days: (r.days || []).join(', '), months: (r.months || []).map(monthName).join(', '), weekdays: (r.weekdays || []).map(weekdayName).join(', '), place: r.position ? placeText(r.position) : '' })
        + (r.occurrences ? t('ai.change.task.again.times', { n: r.occurrences }) : ''));
      const dayFacts = (op) => DAYS.filter((k) => op[k] !== undefined).map((k) => t('ai.change.task.' + k, { day: op[k] || '–' }))
        .concat(op.duration ? durationText(op) : [], op.worktime !== undefined && !op.duration ? t(op.worktime ? 'ai.change.task.worktime' : 'ai.change.task.elapsed') : [], op.completion !== undefined ? t('ai.change.task.completion', { n: fmt(op.completion * 100) }) : [], op.recurrence ? againText(op.recurrence) : []);
      const priceText = (v, /** @type {string|undefined} */ currency) => (v.amount === undefined ? t('ai.change.cost.sum', { category: v.category === '*' ? t('ai.change.cost.sum.all') : v.category }) : `${v.category ? v.category + ' ' : ''}${fmt(v.amount)}${currency ? ' ' + currency : ''}${basisText(v.unit_basis)}`);
      const priceFacts = (op) => (op.values || []).map((/** @type {any} */ v) => priceText(v, op.currency))
        .concat((op.quantities || []).map((q) => `${q.name} ${fmt(q.value)} ${unitText(q.unit)}`));
      /** The texts a step changes, one taken off as such. @param {any} op */
      const changes = (op) => [op.name ? t('ai.change.edit.name', { name: op.name }) : null]
        .concat(['identification', 'description'].filter((k) => op[k] !== undefined).map((k) => (op[k] ? t('ai.change.text.' + k, { value: op[k] }) : t('ai.change.text.' + k + '.none'))));
      const weekday = (d) => new Intl.DateTimeFormat(D.require('ui/i18n').locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d)));  // 1 January 2024 is a Monday
      /** Days of the week in words, a run of three or more from its first to its last. @param {number[]|undefined} days */
      function daysText(days) {
        if (!days || days.length === 7) return t('ai.change.calendar.everyday');
        const runs = []; for (const d of days) { const last = runs[runs.length - 1]; if (last && d === last[1] + 1) last[1] = d; else runs.push([d, d]); }
        return runs.map(([a, b]) => (a === b ? weekday(a) : `${weekday(a)}${b - a > 1 ? '–' : ', '}${weekday(b)}`)).join(', ');
      }
      const timeText = (x) => [x.name, daysText(x.weekdays), (x.hours || []).map((p) => `${p.start}–${p.finish}`).join(' '), x.start || x.finish ? t('ai.change.phase.days', { start: x.start || '–', finish: x.finish || '–' }) : null].filter(Boolean).join(' ');
      const offText = (x) => [x.name, x.finish && x.finish !== x.start ? `${x.start} – ${x.finish}` : x.start, x.yearly ? t('ai.change.calendar.yearly') : null].filter(Boolean).join(' ');
      const calendarFacts = (op) => [op.predefined_type ? t('ai.change.calendar.type.' + op.predefined_type) : null].concat((op.work_times || []).slice(0, 3).map(timeText), (op.work_times || []).length > 3 ? '…' : null,
        op.days_off ? (op.days_off.length ? t('ai.change.calendar.off', { n: op.days_off.length, days: op.days_off.slice(0, 3).map(offText).join(', ') + (op.days_off.length > 3 ? ' …' : '') }) : t('ai.change.calendar.off.none')) : null);
      const DESCRIBE = {
        edit_cost_item: (op) => t('ai.change.edit_cost_item', { item: name(op.item) }) + facts(changes(op).concat(op.parent !== undefined ? t('ai.change.task.parent', { parent: name(op.parent) }) : op.before !== undefined ? t('ai.change.cost.before', { item: name(op.before) }) : op.schedule !== undefined ? t('ai.change.cost.schedule', { schedule: name(op.schedule) }) : null,
          priceFacts(op), op.values && !op.values.length ? t('ai.change.cost.novalues') : null, op.quantities && !op.quantities.length ? t('ai.change.cost.noquantities') : null)),
        remove_cost_item: (op) => t('ai.change.remove_cost_item', { item: name(op.item) }) + (op.nested ? t('ai.change.remove_cost_item.' + op.nested) : ''),
        create_work_calendar: (op) => t('ai.change.create_work_calendar', { ref: op.ref || '', name: op.name }) + facts([op.identification].concat(calendarFacts(op))),
        edit_work_calendar: (op) => t('ai.change.edit_work_calendar', { calendar: name(op.calendar) }) + facts(changes(op).concat(calendarFacts(op))),
        assign_work_calendar: (op) => t(op.remove ? 'ai.change.assign_work_calendar.remove' : 'ai.change.assign_work_calendar', { n: op.ids.length, ids: idsText(op.ids), calendar: name(op.calendar) }),
        create_work_schedule: (op) => t('ai.change.create_work_schedule', { ref: op.ref || '', name: op.name }) + facts([op.identification, op.predefined_type ? t('ai.change.schedule.type.' + op.predefined_type) : null, span(op), op.plan ? t('ai.change.schedule.plan', { plan: op.plan }) : null]),
        copy_work_schedule: (op) => t('ai.change.copy_work_schedule', { ref: op.ref || '', name: op.name, schedule: name(op.schedule) }) + facts([op.identification, op.predefined_type ? t('ai.change.schedule.type.' + op.predefined_type) : null, op.progress ? t('ai.change.schedule.progress') : null]),
        create_task: (op) => t(op.milestone ? 'ai.change.create_task.milestone' : 'ai.change.create_task', { ref: op.ref || '', name: op.name }) + facts([/^[0-3][0-9A-Za-z_$]{21}$/.test(op.identification || '') ? null : op.identification, op.predefined_type ? t('model.phase.type.' + op.predefined_type) : null,
          op.milestone ? op.start || op.finish : span(op), op.duration ? durationText(op) : op.worktime ? t('ai.change.task.worktime') : null, op.parent !== undefined ? t('ai.change.task.parent', { parent: name(op.parent) }) : op.schedule !== undefined ? t('ai.change.phase.schedule', { schedule: name(op.schedule) }) : null,
          op.after ? t('ai.change.phase.after', { phase: op.after.map(name).join(', ') }) : null, op.procedures ? t('ai.change.task.points', { n: op.procedures.length }) : null]),
        create_action_request: (op) => t('ai.change.create_action_request', { ref: op.ref || '', name: op.name }) + facts([op.identification, op.ids ? t('ai.change.request.about', { ids: idsText(op.ids) }) : null]),
        create_project_order: (op) => t('ai.change.create_project_order', { ref: op.ref || '', name: op.name }) + facts([op.identification, op.ids ? t('ai.change.request.about', { ids: idsText(op.ids) }) : null, op.requests ? t('ai.change.order.requests', { list: op.requests.map(name).join(', ') }) : null, op.tasks ? t('ai.change.order.tasks', { list: op.tasks.map(name).join(', ') }) : null]),
        set_task_time: (op) => t('ai.change.set_task_time', { task: name(op.task), facts: dayFacts(op).join(', ') }),
        move_task: (op) => t('ai.change.move_task', { task: name(op.task), place: op.parent !== undefined ? t('ai.change.task.parent', { parent: name(op.parent) }) : op.before !== undefined ? t('ai.change.cost.before', { item: name(op.before) }) : t('ai.change.phase.schedule', { schedule: name(op.schedule) }) }),
        link_tasks: (op) => t(op.remove ? 'ai.change.link_tasks.remove' : 'ai.change.link_tasks', { from: name(op.from), to: name(op.to) }) + (op.type && !op.remove ? ` (${t('ai.change.link_tasks.' + op.type)})` : '') + (op.lag && !op.remove ? t(op.lag > 0 ? 'ai.change.link_tasks.lag' : 'ai.change.link_tasks.lead', { n: Math.abs(op.lag) }) : '')
          + (op.worktime !== undefined && !op.remove ? t(op.worktime ? 'ai.change.link_tasks.worktime' : 'ai.change.link_tasks.elapsed') : ''),
        create_cost_schedule: (op) => t('ai.change.create_cost_schedule', { ref: op.ref || '', name: op.name }) + facts([op.identification, op.predefined_type ? t('ai.change.cost.type.' + op.predefined_type) : null, op.status, op.currency]),
        create_cost_item: (op) => t('ai.change.create_cost_item', { ref: op.ref || '', name: op.name }) + facts([op.identification]
          .concat(priceFacts(op), op.parent !== undefined ? t('ai.change.task.parent', { parent: name(op.parent) }) : op.schedule !== undefined ? t('ai.change.cost.schedule', { schedule: name(op.schedule) }) : null)),
        assign_cost: (op) => t(op.remove ? 'ai.change.assign_cost.remove' : 'ai.change.assign_cost', { n: op.ids.length, ids: idsText(op.ids), item: name(op.item) }) + (op.quantity_name ? t('ai.change.assign_cost.quantity', { name: op.quantity_name }) : ''),
        set_units: (op) => t('ai.change.set_units', { units: UNIT_KINDS.filter((k) => op[k]).map((k) => `${t('ai.change.units.' + k)} ${unitText(op[k]).replace(/2$/, '²').replace(/3$/, '³')}`).concat(op.currency ? `${t('ai.change.units.currency')} ${op.currency}` : []).join(', ') })
          + (op.convert === undefined ? '' : t(op.convert ? 'ai.change.set_units.convert' : 'ai.change.set_units.keep')),
        create_context: (op) => t(op.identifier ? 'ai.change.create_context.sub' : 'ai.change.create_context', { ref: op.ref || '', type: op.type, name: [op.identifier, op.target_view].filter(Boolean).join(' ') }) + (op.precision !== undefined ? t('ai.change.context.precision', { n: String(op.precision) }) : ''),
        set_true_north: (op) => (op.angle === null ? t('ai.change.set_true_north.none') : t('ai.change.set_true_north', { angle: fmt(op.angle) })),
        assign_actor: (op) => t(op.remove ? 'ai.change.assign_actor.remove' : 'ai.change.assign_actor', { ids: idsText(op.ids), organization: [op.organization, op.person ? t('ai.change.set_approval.person') : ''].filter(Boolean).join(', '), role: op.role ? ` (${h.roleText(op)})` : '' }),
      };
      return {
        has: (/** @type {string} */ tool) => Object.prototype.hasOwnProperty.call(BUILD, tool),
        build: (/** @type {string} */ tool, /** @type {any} */ cs, /** @type {any} */ a) => BUILD[tool](cs, a),
        describe: (/** @type {any} */ op) => DESCRIBE[op.tool](op),
        prices, priceText,
      };
    }
    return { CREATES, DELETES, NAMING, create };
  });
})();
