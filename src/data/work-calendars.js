// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The work calendars of a model (P-696): each IfcWorkCalendar with the times work goes on (WorkingTimes: IfcWorkTime with its
 * IfcRecurrencePattern and the periods of the day), the days off (ExceptionTimes) and what works by it (IfcRelAssignsToControl), in the
 * form create_work_calendar takes; and the step that makes one or changes what differs. A form has one week: the days, the hours of the
 * day with a break, and the days off; a calendar with more than that keeps what it has. Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/work-calendars', ['data/step-pick'], (stepPick) => {
    const { refsOf, enumOf, plain } = stepPick;
    const WHAT = { classes: ['IFCWORKCALENDAR', 'IFCRELASSIGNSTOCONTROL'], follow: ['IFCWORKTIME', 'IFCRECURRENCEPATTERN', 'IFCTIMEPERIOD'] };
    const WEEK = [1, 2, 3, 4, 5, 6, 7];
    /**
     * @typedef {{name: string|null, weekdays: number[]|null, hours: Array<{start: string, finish: string}>, start: string|null, finish: string|null, recurrence?: string}} Time
     * @typedef {{name: string|null, start: string|null, finish: string|null, yearly: boolean, recurrence?: string}} Off
     * @typedef {{id: number, guid: string, name: string, times: Time[], off: Off[], assigned: number[]}} Calendar recurrence: a time that comes back in a way the operations do not write
     */
    /** The calendars from picked records. @param {any} got @returns {{schema: string, calendars: Calendar[]}} */
    function read(got) {
      const byId = new Map(got.records.map((r) => [r[0], r]));
      const text = (v) => { const x = plain(v); return x === null || x === '' ? null : String(x); };
      const numbers = (v) => (Array.isArray(v) ? v.map(plain).filter((x) => typeof x === 'number') : []);
      const recordsOf = (v) => refsOf(v).map((id) => byId.get(id)).filter(Boolean);
      const parts = (v) => recordsOf(v).map((r) => {
        const a = r[2]; const p = recordsOf(a[3])[0]; const b = p ? p[2] : [];
        // A position, a number of occurrences or an interval says more than the operations write.
        const usual = !b.length || (plain(b[4]) === null && plain(b[6]) === null && [null, 1].includes(plain(b[5])));
        return { name: text(a[0]), start: text(a[4]), finish: text(a[5]), kind: p ? enumOf(b[0]) || '' : '', days: numbers(b[1]), weekdays: numbers(b[2]).sort((x, y) => x - y), months: numbers(b[3]), usual,
          hours: recordsOf(b[7]).map((h) => ({ start: String(text(h[2][0]) || '').slice(0, 5), finish: String(text(h[2][1]) || '').slice(0, 5) })) };
      });
      const timeOf = (x) => Object.assign({ name: x.name, weekdays: x.weekdays.length ? x.weekdays : null, hours: x.hours, start: x.start, finish: x.finish }, !x.kind || (['DAILY', 'WEEKLY'].includes(x.kind) && x.usual) ? {} : { recurrence: x.kind });
      const offOf = (x) => {
        const yearly = x.kind === 'YEARLY_BY_DAY_OF_MONTH' && x.days.length === 1 && x.months.length === 1 && x.usual && !!x.start;
        return Object.assign({ name: x.name, start: x.start, finish: yearly ? null : x.finish, yearly }, !x.kind || yearly ? {} : { recurrence: x.kind });
      };
      const calendars = got.records.filter((r) => r[1] === 'IFCWORKCALENDAR').map(([id, , a]) => ({ id, guid: text(a[0]) || '', name: text(a[2]) || '', times: parts(a[6]).map(timeOf), off: parts(a[7]).map(offOf), assigned: /** @type {number[]} */ ([]) }));
      for (const r of got.records) if (r[1] === 'IFCRELASSIGNSTOCONTROL') { const c = calendars.find((x) => x.id === refsOf(r[2][6])[0]); if (c) c.assigned.push(...refsOf(r[2][4])); }
      return { schema: String(got.schema || ''), calendars };
    }
    /** @param {Uint8Array} bytes */
    const load = async (bytes) => read(await stepPick.pick(bytes, WHAT));

    /** Whether a calendar's working time is one week as the form has it, and whether its days off can be given again as they are. @param {Calendar} c */
    const fits = (c) => ({ times: c.times.length === 1 && !c.times[0].recurrence && !c.times[0].start && !c.times[0].finish && c.times[0].hours.length <= 2, off: c.off.every((x) => !x.recurrence && !!x.start) });

    /**
     * @typedef {{name: string, weekdays: number[], start: string, finish: string, breakStart: string, breakFinish: string, off: Array<{name: string, start: string, finish: string, yearly: boolean}>}} Values
     * @param {Calendar|null} c null: a new calendar, with nothing chosen for the person @returns {Values}
     */
    function valuesOf(c) {
      const t = c && fits(c).times ? c.times[0] : null; const h = t ? t.hours : [];
      return { name: c ? c.name : '', weekdays: t ? (t.weekdays || WEEK).slice() : [], start: h[0] ? h[0].start : '', finish: h.length ? h[h.length - 1].finish : '', breakStart: h[1] ? h[0].finish : '', breakFinish: h[1] ? h[1].start : '',
        off: c && fits(c).off ? c.off.map((x) => ({ name: x.name || '', start: x.start || '', finish: x.yearly || x.finish === x.start ? '' : x.finish || '', yearly: x.yearly })) : [] };
    }
    /** The hours of the day of a form: none for the whole day, two periods with a break. @param {Values} v @returns {{hours: Array<{start: string, finish: string}>, why?: string}} why: the end of a text key */
    function hoursOf(v) {
      const all = [v.start, v.finish, v.breakStart, v.breakFinish].map((x) => String(x || '').slice(0, 5)); const [a, d, b, c] = all;
      if (all.every((x) => !x)) return { hours: [] };
      if (!a || !d || !b !== !c) return { hours: [], why: 'hours' };
      const line = b ? [a, b, c, d] : [a, d];
      if (line.some((x, i) => i > 0 && x <= line[i - 1])) return { hours: [], why: 'order' };
      return { hours: b ? [{ start: a, finish: b }, { start: c, finish: d }] : [{ start: a, finish: d }] };
    }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /** @param {Values} v */
    const offOfValues = (v) => v.off.map((x) => ({ name: String(x.name || '').trim() || null, start: x.start, finish: x.yearly || !x.finish || x.finish === x.start ? null : x.finish, yearly: x.yearly ? true : null }));
    /** @param {Values} v @param {string|null} name */
    const timeOfValues = (v, name) => { const { hours } = hoursOf(v); return { name, weekdays: v.weekdays.length === 7 ? null : v.weekdays.slice().sort((a, b) => a - b), hours: hours.length ? hours : null, start: null, finish: null }; };
    /**
     * What a form asks for: the calendar made, or changed in what differs. @param {Values} v @param {Calendar|null} c
     * @returns {{step?: {tool: string, args: any}|null, why?: string}} step: null when nothing differs; why: the end of a text key
     */
    function stepOf(v, c) {
      const name = String(v.name || '').trim(); const can = c ? fits(c) : { times: true, off: true };
      if (!name) return { why: 'name' };
      if (can.times && !v.weekdays.length) return { why: 'days' };
      if (can.times && hoursOf(v).why) return { why: hoursOf(v).why };
      if (can.off && v.off.some((x) => !x.start)) return { why: 'off' };
      if (can.off && v.off.some((x) => !x.yearly && x.finish && x.finish < x.start)) return { why: 'offorder' };
      const args = /** @type {any} */ ({ name, identification: null, description: null, predefined_type: null, work_times: can.times ? [timeOfValues(v, c ? c.times[0].name : null)] : null, days_off: can.off ? offOfValues(v) : null });
      if (!c) return { step: { tool: 'create_work_calendar', args: Object.assign(args, { days_off: args.days_off.length ? args.days_off : null }) } };
      const was = valuesOf(c);
      if (name === c.name) args.name = null;
      if (can.times && same(args.work_times[0], timeOfValues(was, c.times[0].name))) args.work_times = null;
      if (can.off && same(args.days_off, offOfValues(was))) args.days_off = null;
      return { step: args.name || args.work_times || args.days_off ? { tool: 'edit_work_calendar', args: Object.assign({ calendar: c.id }, args) } : null };
    }
    const minutes = (x) => { const [h, m] = String(x || '').split(':').map(Number); return h * 60 + (m || 0); };
    /**
     * Whether a day is worked by a calendar, and its hours: null when it is off, else {hours}, hours null when the calendar has none.
     * @param {any} c a calendar of data/work-calendars @param {number} day @returns {{hours: number|null}|null}
     */
    function dayIn(c, day) {
      const date = new Date(day * 864e5).toISOString().slice(0, 10); const weekday = ((((day + 3) % 7) + 7) % 7) + 1;
      const within = (x) => (!x.start || date >= x.start.slice(0, 10)) && (!x.finish || date <= x.finish.slice(0, 10));
      for (const x of c.off) {
        if (x.recurrence || !x.start) continue;
        if (x.yearly ? date.slice(5) === x.start.slice(5, 10) && date >= x.start.slice(0, 10) : date >= x.start.slice(0, 10) && date <= (x.finish || x.start).slice(0, 10)) return null;
      }
      const read = c.times.filter((x) => !x.recurrence);
      // No times, or only such as cannot be read, say nothing of the days: `unclear` tells of the latter.
      if (read.length < c.times.length || !read.length) return { hours: null };
      const now = read.filter((x) => (!x.weekdays || x.weekdays.includes(weekday)) && within(x));
      if (!now.length) return null;
      const spans = now.flatMap((x) => x.hours); if (!spans.length || now.some((x) => !x.hours.length)) return { hours: null };
      const sum = spans.reduce((n, x) => { const a = minutes(x.start); const b = minutes(x.finish); return n + (b > a ? b - a : b + 1440 - a); }, 0);
      return { hours: Number.isFinite(sum) ? sum / 60 : null };
    }
    return { WHAT, read, load, fits, valuesOf, hoursOf, stepOf, dayIn };
  });
})();
