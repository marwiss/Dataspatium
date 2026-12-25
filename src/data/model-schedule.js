// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The work schedules of a model (P-80): each IfcWorkSchedule with its IfcTasks in their order and nesting (IfcRelAssignsToControl,
 * IfcRelNests), their days (IfcTaskTime, IFC2X3's IfcScheduleTimeControl), what they follow (IfcRelSequence with its lag) and the
 * elements they work on (IfcRelAssignsToProcess, and IfcRelAssignsToProduct for what a task makes), read from the file's records
 * (data/step-pick); and the model a given day: what does not stand yet, what is being built, what is being taken down and what is
 * gone. An element without a task stands all the time. A task gives its kind of work by its PredefinedType: DEMOLITION, DISMANTLE,
 * REMOVAL and DISPOSAL take the element away when the task ends; CONSTRUCTION, INSTALLATION and a task of no stated type put it
 * there; the others (RENOVATION, MAINTENANCE, MOVE …) work on an element that stands. A whole's parts and a storey's elements follow
 * the whole or the storey a task works on, unless they have a task of their own. Days are whole numbers since 1970-01-01.
 * Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-schedule', ['data/step-pick'], (stepPick) => {
    const { refsOf, enumOf, plain, repeatOf } = stepPick;
    const WHAT = {
      classes: ['IFCWORKSCHEDULE', 'IFCTASK', 'IFCTASKTIME', 'IFCTASKTIMERECURRING', 'IFCRELSEQUENCE', 'IFCLAGTIME', 'IFCRELASSIGNSTOCONTROL', 'IFCRELASSIGNSTASKS', 'IFCSCHEDULETIMECONTROL',
        'IFCRELNESTS', 'IFCRELAGGREGATES', 'IFCRELCONTAINEDINSPATIALSTRUCTURE'],
      follow: ['IFCDATEANDTIME', 'IFCCALENDARDATE', 'IFCRECURRENCEPATTERN'], names: ['IFCRELASSIGNSTOPROCESS', 'IFCRELASSIGNSTOPRODUCT'] };
    /** The kinds of work that take an element away, and those that put it there; any other works on one that stands. */
    const TAKES = new Set(['DEMOLITION', 'DISMANTLE', 'REMOVAL', 'DISPOSAL']);
    const MAKES = new Set(['', 'CONSTRUCTION', 'INSTALLATION', 'NOTDEFINED', 'USERDEFINED']);
    /** @param {string|null|undefined} type @returns {'take'|'make'|'work'} */
    const workOf = (type) => (TAKES.has(String(type || '')) ? 'take' : MAKES.has(String(type || '')) ? 'make' : 'work');
    const DAY = 864e5;
    /** A date (and time) as IFC writes it as a day, null for anything else. @param {any} text @returns {number|null} */
    function dayOf(text) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
      const n = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY : NaN;
      return Number.isFinite(n) ? n : null;
    }
    /** A day as YYYY-MM-DD. @param {number} day */
    const textOf = (day) => new Date(day * DAY).toISOString().slice(0, 10);
    /** A chart's axis of weeks: a date at each Monday, where the week's bar begins (every second and so on when they are many), the outermost within the chart. @param {{monday: number}[]} weeks */
    const weekAxis = (weeks) => ({ title: null, labelOverlap: true, labelFlush: 30, format: '%Y-%m-%d', values: weeks.filter((_w, i) => i % Math.ceil(weeks.length / 24) === 0).map((w) => textOf(w.monday)) });

    /** The identification of a task as a person reads it: a GlobalId, which the logbook marks its events with, says nothing and is left out (P-2608). @param {any} task @returns {string} */
    const codeOf = (task) => { const s = String(task.identification || '').trim(); return /^[0-3][0-9A-Za-z_$]{21}$/.test(s) ? '' : s; };
    /** What a task is called in every list: its identification and its name, else its number. @param {any} task */
    const labelOf = (task) => [codeOf(task), task.name].filter(Boolean).join(' ') || '#' + task.id;

    /**
     * @typedef {{id: number, guid: string, name: string, identification: string, type: string, status: string, milestone: boolean, critical: boolean, completion: number|null, statusDay: number|null,
     *   timeId: number|null, times: {start: string, finish: string, duration: string, work: boolean}, float: {free: string, total: string}, start: number|null, finish: number|null, actualStart: number|null, actualFinish: number|null,
     *   parent: number|null, children: number[], schedule: number, after: Array<{id: number, type: string, lag: string, work?: true}>, elements: number[], repeat?: any}} Task repeat: how the task comes back (IfcTaskTimeRecurring, data/step-pick `repeatOf`); its days are those of the first time
     * @typedef {{id: number, guid: string, name: string, identification: string, type: string, roots: number[]}} Schedule
     * @typedef {{schema: string, schedules: Schedule[], tasks: Map<number, Task>, parts: Map<number, number[]>, names: Record<number, any>}} Read
     */
    /** The schedules from picked records. A task no schedule holds belongs to the schedule 0. @param {any} got @returns {Read} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r]));
      const of = (cls) => got.records.filter((r) => r[1] === cls);
      const text = (v) => { const x = plain(v); return x === null ? '' : String(x); };
      const old = String(got.schema).startsWith('IFC2X');
      /** @type {Map<number, Task>} */ const tasks = new Map();
      for (const [id, , a] of of('IFCTASK')) {
        const time = !old && a[11] && a[11].r ? byId.get(a[11].r) : null;
        const x = time ? time[2] : [];
        tasks.set(id, { id, guid: text(a[0]), name: text(a[2]), identification: text(a[5]), type: old ? '' : enumOf(a[12]) || '', status: text(a[old ? 6 : 7]), milestone: enumOf(a[old ? 8 : 9]) === 'T',
          critical: enumOf(x[13]) === 'T', completion: typeof plain(x[19]) === 'number' ? plain(x[19]) : null, statusDay: dayOf(x[14]), timeId: time ? time[0] : null, times: { start: text(x[5]), finish: text(x[6]), duration: text(x[4]), work: enumOf(x[3]) === 'WORKTIME' }, float: { free: text(x[11]), total: text(x[12]) },
          start: dayOf(x[5]), finish: dayOf(x[6]), actualStart: dayOf(x[16]), actualFinish: dayOf(x[17]), parent: null, children: [], schedule: 0, after: [], elements: [] });
        const pattern = time && time[1] === 'IFCTASKTIMERECURRING' && x[20] && x[20].r ? byId.get(x[20].r) : null; if (pattern) tasks.get(id).repeat = repeatOf(pattern[2]);
      }
      // IFC2X3's times: an IfcScheduleTimeControl per IfcRelAssignsTasks, its dates records of their own.
      const oldDay = (v) => {
        let r = v && v.r ? byId.get(v.r) : null;
        if (r && r[1] === 'IFCDATEANDTIME') r = byId.get((refsOf(r[2][0])[0]));
        if (!r || r[1] !== 'IFCCALENDARDATE') return null;
        const [d, m, y] = r[2];
        return dayOf(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
      };
      for (const [, , a] of of('IFCRELASSIGNSTASKS')) {
        const c = a[7] && a[7].r ? byId.get(a[7].r) : null;
        if (!c || c[1] !== 'IFCSCHEDULETIMECONTROL') continue;
        for (const id of refsOf(a[4])) { const k = tasks.get(id); if (k) Object.assign(k, { actualStart: oldDay(c[2][5]), start: oldDay(c[2][8]), actualFinish: oldDay(c[2][9]), finish: oldDay(c[2][12]), critical: enumOf(c[2][18]) === 'T', completion: typeof plain(c[2][22]) === 'number' ? plain(c[2][22]) : null, statusDay: oldDay(c[2][19]) }); }
      }
      for (const [, , a] of of('IFCRELNESTS')) {
        const top = tasks.get(refsOf(a[4])[0]);
        for (const id of top ? refsOf(a[5]) : []) { const k = tasks.get(id); if (k && k.parent === null && k !== top) { k.parent = top.id; top.children.push(id); } }
      }
      /** @type {Schedule[]} */
      const schedules = of('IFCWORKSCHEDULE').map(([id, , a]) => ({ id, guid: text(a[0]), name: text(a[2]), identification: text(a[5]), type: enumOf(a[13]) || '', roots: [] }));
      const put = (id, schedule, seen) => { const k = tasks.get(id); if (!k || k.schedule || seen.has(id)) return false; seen.add(id); k.schedule = schedule; for (const x of k.children) put(x, schedule, seen); return true; };
      for (const [, cls, a] of got.records) {
        if (cls !== 'IFCRELASSIGNSTOCONTROL' && cls !== 'IFCRELASSIGNSTASKS') continue;
        const s = schedules.find((x) => x.id === refsOf(a[6])[0]);
        for (const id of s ? refsOf(a[4]) : []) if (tasks.has(id) && put(id, s.id, new Set()) && /** @type {Task} */ (tasks.get(id)).parent === null) s.roots.push(id);
      }
      const loose = [...tasks.values()].filter((k) => !k.schedule && k.parent === null).map((k) => k.id);
      if (loose.length) schedules.push({ id: 0, guid: '', name: '', identification: '', type: '', roots: loose });
      for (const [, , a] of of('IFCRELSEQUENCE')) {
        const to = tasks.get(refsOf(a[5])[0]); const from = refsOf(a[4])[0];
        if (!to || !tasks.has(from)) continue;
        const lag = a[6] && a[6].r ? byId.get(a[6].r) : null;
        to.after.push(Object.assign({ id: from, type: enumOf(a[7]) || '', lag: lag ? text(lag[2][3]) : text(a[6]) }, lag && enumOf(lag[2][4]) === 'WORKTIME' ? { work: /** @type {true} */ (true) } : {}));
      }
      // A resource, someone or a cost given to a task is what it is done with, not an element it works on (P-1538).
      const aside = (id) => { const n = (got.names || {})[id]; return !!n && /RESOURCE$|^IFC(ACTOR|OCCUPANT|COSTITEM)$/i.test(String(n[0])); };
      const give = (task, ids) => { const k = tasks.get(task); if (k) for (const id of ids) if (!tasks.has(id) && !aside(id) && !k.elements.includes(id)) k.elements.push(id); };
      for (const [, , a] of of('IFCRELASSIGNSTOPROCESS')) give(refsOf(a[6])[0], refsOf(a[4]));
      for (const [, , a] of of('IFCRELASSIGNSTOPRODUCT')) for (const id of refsOf(a[4])) give(id, refsOf(a[6]));
      const parts = new Map();
      const add = (whole, ids) => { if (whole) parts.set(whole, (parts.get(whole) || []).concat(ids)); };
      for (const [, , a] of of('IFCRELAGGREGATES')) add(refsOf(a[4])[0], refsOf(a[5]));
      for (const [, , a] of of('IFCRELCONTAINEDINSPATIALSTRUCTURE')) add(refsOf(a[5])[0], refsOf(a[4]));
      // A summary task without days spans its parts.
      const span = (id, seen) => {
        const k = /** @type {Task} */ (tasks.get(id));
        if (seen.has(id)) return k; seen.add(id);
        const under = k.children.map((x) => span(x, seen));
        if (k.start === null) { const l = under.map((x) => x.start).filter((x) => x !== null); if (l.length) k.start = Math.min(.../** @type {number[]} */ (l)); }
        if (k.finish === null) { const l = under.map((x) => x.finish).filter((x) => x !== null); if (l.length) k.finish = Math.max(.../** @type {number[]} */ (l)); }
        return k;
      };
      for (const s of schedules) for (const id of s.roots) span(id, new Set());
      return { schema: got.schema, schedules, tasks, parts, names: got.names };
    }
    /** @param {Uint8Array} bytes @returns {Promise<Read>} */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));

    /** A schedule's tasks from the top down, each with its depth; the parts of those in `folded` left out. @param {Read} model @param {number} schedule @param {Set<number>} [folded] */
    function rowsOf(model, schedule, folded) {
      const s = model.schedules.find((x) => x.id === schedule);
      const out = /** @type {Array<{task: Task, depth: number}>} */ ([]); const seen = new Set();
      const walk = (id, depth) => {
        const task = model.tasks.get(id);
        if (!task || seen.has(id)) return;
        seen.add(id); out.push({ task, depth });
        if (!folded || !folded.has(id)) for (const x of task.children) walk(x, depth + 1);
      };
      for (const id of s ? s.roots : []) walk(id, 0);
      return out;
    }
    /** The days from the first start to the last finish of tasks, null without any. @param {Task[]} tasks @returns {[number, number]|null} */
    function spanOf(tasks) {
      let a = Infinity; let b = -Infinity;
      for (const k of tasks) for (const d of [k.start, k.finish]) if (d !== null) { a = Math.min(a, d); b = Math.max(b, d); }
      return a <= b ? [a, b] : null;
    }

    /**
     * What a schedule does with each element: the days it is put there, taken away and worked on.
     * @param {Read} model @param {number} schedule
     * @returns {Map<number, {make: [number, number]|null, take: [number, number]|null, work: Array<[number, number]>}>}
     */
    function lives(model, schedule) {
      const own = new Map();
      for (const { task } of rowsOf(model, schedule)) {
        const from = task.start !== null ? task.start : task.finish; const to = task.finish !== null ? task.finish : task.start;
        if (from === null || to === null) continue;
        const kind = workOf(task.type);
        for (const id of task.elements) {
          const x = own.get(id) || { make: null, take: null, work: [] };
          if (kind === 'work') x.work.push([from, to]);
          else x[kind] = x[kind] ? [Math.min(x[kind][0], from), Math.max(x[kind][1], to)] : [from, to];
          own.set(id, x);
        }
      }
      const out = new Map(own);
      const down = (id, life, seen) => { for (const x of model.parts.get(id) || []) { if (own.has(x) || seen.has(x)) continue; seen.add(x); if (!out.has(x)) out.set(x, life); down(x, life, seen); } };
      for (const [id, life] of own) down(id, life, new Set());
      return out;
    }
    /**
     * The elements on a day. @param {ReturnType<typeof lives>} life @param {number} day
     * @returns {{hidden: number[], make: number[], take: number[], work: number[], stands: number[]}} hidden: not there yet, or gone
     */
    function on(life, day) {
      const out = { hidden: /** @type {number[]} */ ([]), make: /** @type {number[]} */ ([]), take: /** @type {number[]} */ ([]), work: /** @type {number[]} */ ([]), stands: /** @type {number[]} */ ([]) };
      const within = (s) => !!s && day >= s[0] && day <= s[1];
      for (const [id, x] of life) {
        // Taken away before it is made: a temporary place put back; the later of the two counts.
        const back = x.make && x.take && x.take[1] < x.make[0];
        if (within(x.make)) out.make.push(id);
        else if (within(x.take)) out.take.push(id);
        else if (x.make && day < x.make[0] && !(back && day < x.take[0])) out.hidden.push(id);
        else if (x.take && day > x.take[1] && !back) out.hidden.push(id);
        else if (x.work.some(within)) out.work.push(id);
        else out.stands.push(id);
      }
      return out;
    }
    /** The days on which something changes: a task's first day and the day after its last. @param {Task[]} tasks @returns {number[]} */
    function changesOf(tasks) {
      const out = new Set();
      for (const k of tasks) { if (k.start !== null) out.add(k.start); if (k.finish !== null) out.add(k.finish + 1); }
      return [...out].sort((a, b) => a - b);
    }

    /** The dates on the axis between two days: at most `most`, on days, Mondays, months, quarters or years. @param {number} from @param {number} to @param {number} most @returns {Array<{day: number, label: string}>} */
    function ticks(from, to, most) {
      const out = [];
      const length = to - from + 1;
      if (length <= most) { for (let d = from; d <= to; d++) out.push({ day: d, label: textOf(d).slice(5) }); return out; }
      if (length / 7 <= most) { for (let d = from + ((11 - (from % 7)) % 7); d <= to; d += 7) out.push({ day: d, label: textOf(d).slice(5) }); return out; }
      const step = [1, 3, 6, 12, 24, 60, 120, 240].find((x) => length / 30.4 / x <= most) || 1200;
      const at = new Date(from * DAY);
      for (let m = Math.ceil((at.getUTCFullYear() * 12 + at.getUTCMonth() + (at.getUTCDate() > 1 ? 1 : 0)) / step) * step; ; m += step) {
        const d = Date.UTC(Math.floor(m / 12), m % 12, 1) / DAY;
        if (d > to || !Number.isFinite(d)) return out;
        out.push({ day: d, label: step >= 12 ? String(Math.floor(m / 12)) : textOf(d).slice(0, 7) });
      }
    }

    /**
     * The step that gives a task other days and how much of it is done (set_task_time, core 1.58.0, which makes the IfcTaskTime a task
     * lacks): only what differs. @param {Task} task @param {string} start @param {string} finish YYYY-MM-DD, '' for a day not touched
     * @param {number|null} [done] 0 to 1 @param {{start: string, finish: string}|null} [actual] its actual days, '' for one it has not (null: not touched)
     * @param {boolean|null} [work] whether its length is counted in its work calendar's days (null: not touched)
     * @returns {{step?: {tool: string, args: any}, why?: string}} why: the end of a text key
     */
    function timeStep(task, start, finish, done = null, actual = null, work = null) {
      const a = dayOf(start); const b = dayOf(finish);
      if ((a === null) !== (b === null)) return { why: 'day' };
      if (a !== null && b !== null && b < a) return { why: 'order' };
      if (done !== null && !(done >= 0 && done <= 1)) return { why: 'done' };
      const began = actual ? dayOf(actual.start) : null; const over = actual ? dayOf(actual.finish) : null;
      if (began !== null && over !== null && over < began) return { why: 'actual' };
      const args = /** @type {any} */ ({ task: task.id });
      if (a !== null && (a !== task.start || b !== task.finish)) Object.assign(args, task.milestone && a === b ? { start } : { start, finish });
      if (done !== null && Math.abs(done - (task.completion || 0)) > 1e-9) args.completion = done;
      if (work !== null && work !== task.times.work) args.worktime = work;
      if (actual && began !== task.actualStart) args.actual_start = actual.start;
      if (actual && over !== task.actualFinish) args.actual_finish = actual.finish;
      return Object.keys(args).length < 2 ? { why: a === null && done === null ? 'day' : 'same' } : { step: { tool: 'set_task_time', args } };
    }

    /** The schedule as a table's columns and rows. @param {Read} model @param {number} schedule @param {(key: string) => string} t */
    function tableOf(model, schedule, t) {
      const columns = [['niva', 'integer'], ['beteckning', 'text'], ['namn', 'text'], ['typ', 'text'], ['start', 'date'], ['slut', 'date'], ['dagar', 'integer'], ['fardigt', 'real'], ['efter', 'text'], ['element', 'integer'], ['guid', 'text'], ['verklig_start', 'date'], ['verkligt_slut', 'date']]
        .map(([name, type]) => ({ name, type, label: t('schedule4d.col.' + name) }));
      const label = (id) => { const k = /** @type {Task} */ (model.tasks.get(id)); return codeOf(k) || k.name || '#' + id; };
      const rows = rowsOf(model, schedule).map(({ task: k, depth }) => [depth + 1, k.identification || null, k.name || null, k.type || null, k.start === null ? null : textOf(k.start), k.finish === null ? null : textOf(k.finish),
        k.start === null || k.finish === null ? null : k.finish - k.start + 1, k.completion, k.after.map((x) => label(x.id)).join(', ') || null, k.elements.length, k.guid || null, k.actualStart === null ? null : textOf(k.actualStart), k.actualFinish === null ? null : textOf(k.actualFinish)]);
      return { columns, rows };
    }
    return { WHAT, codeOf, labelOf, workOf, dayOf, textOf, weekAxis, read, load, rowsOf, spanOf, lives, on, changesOf, ticks, timeStep, tableOf };
  });
})();
