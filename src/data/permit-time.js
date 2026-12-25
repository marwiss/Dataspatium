// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The committee's time to decide on an application for a permit or a preliminary decision, by 9 kap. 99 and 99 a §§ PBL (Lag 2026:406,
 * the same weeks in Lag 2026:2154 from 2027-03-01):
 * - ten weeks from the day the application came in, the applicant on their own initiative sent more or changed it, the defence's answer
 *   came in (80 §), or what was missing was put right after an order made within three weeks of the first or second of those days;
 * - extended once by at most ten weeks, or two for a façade change under 15 § 3 for solar panels;
 * - four weeks and no extension for a façade change under 15 § 3 for a heat pump under 50 MW (99 a §, for cases from 2026-07-01).
 * An anmälan of a measure that needs no permit is decided within four weeks, extended once by at most four (PBF 6 kap. 5 §,
 * Förordning 2025:979), counted as an application is; the defence's consent (80 §) is not among the sections that hold for it.
 * Material that comes in when the time has run out does not start it anew (MÖD 2022:08). A last day on a Saturday, a Sunday or another
 * holiday moves to the next weekday (lagen 1930:173, 2 §). It is a support: the committee answers for its own days.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/permit-time', ['data/rulesets'], (rulesets) => {
    const DAY = 864e5;
    /** The weeks to decide in and the most they may be extended by, per kind of measure. */
    const KINDS = rulesets.valuesOf('se-permit-2025').weeks;
    /** From when the sections hold (Lag 2025:974), and from when solar panels and heat pumps have times of their own (Lag 2026:406). */
    const SINCE = String(/** @type {any} */ (rulesets.of('se-permit-2025')).from); const OWN_TIMES = '2026-07-01';
    /** The days of the year, besides Saturdays and Sundays, on which nothing falls due: public holidays and the three eves (month-day). */
    const FIXED = ['01-01', '01-06', '05-01', '06-06', '12-24', '12-25', '12-26', '12-31'];
    const isDay = (/** @type {any} */ v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(v));
    const iso = (/** @type {number} */ ms) => new Date(ms).toISOString().slice(0, 10);
    /** Easter Sunday (the Gregorian computus). @param {number} y @returns {number} its time in UTC */
    function easter(y) {
      const a = y % 19, b = Math.floor(y / 100), c = y % 100;
      const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
      const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
      const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
      return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
    }
    /** Whether a day moves what falls due on it to the next weekday (lagen 1930:173, 2 §). @param {number} ms a day in UTC */
    function isOff(ms) {
      const d = new Date(ms); const week = d.getUTCDay(); const day = iso(ms).slice(5);
      if (week === 0 || week === 6 || FIXED.includes(day)) return true;
      if (week === 5 && day >= '06-19' && day <= '06-25') return true; // Midsummer's Eve
      return [-2, 1, 39].includes(Math.round((ms - easter(d.getUTCFullYear())) / DAY)); // Good Friday, Easter Monday, Ascension Day
    }
    /** The day a number of weeks later, moved to the next weekday. @param {string} from @param {number} weeks */
    function after(from, weeks) {
      let ms = Date.parse(from) + weeks * 7 * DAY;
      while (isOff(ms)) ms += DAY;
      return iso(ms);
    }
    /**
     * The last day of the three weeks within which an order moves the committee's own time.
     * @param {string} received YYYY-MM-DD the day the application came in
     * @param {string} [changed] the later day the applicant sent more or changed the application on their own initiative
     */
    function lastOfThree(received, changed) {
      const from = isDay(changed) && (!isDay(received) || String(changed) > received) ? String(changed) : received;
      return isDay(from) ? after(from, 3) : '';
    }

    /**
     * The last day to decide. Days that are no days are taken as not given.
     * @param {{received?: string, changed?: string, defence?: string, order?: string, completed?: string, extended?: string, kind?: string}} f
     * @returns {{state: 'none'|'older'}|{state: 'counts', kind: string, asked: string, from: string, basis: string, weeks: number, due: string, more: number, longest: string, last: string, extended: 'no'|'yes'|'late'|'never', order: 'none'|'in'|'late'|'met', orderLast: string}}
     *   `due` the last day without an extension, `longest` with the longest one ('' when there is none), `last` the one that holds
     */
    function limit(f) {
      const day = (/** @type {any} */ v) => (isDay(v) ? String(v) : '');
      const received = day(f.received);
      if (!received) return { state: 'none' };
      if (received < SINCE) return { state: 'older' };
      const asked = Object.keys(KINDS).includes(String(f.kind)) ? String(f.kind) : 'usual';
      const kind = received < OWN_TIMES && asked !== 'notification' ? 'usual' : asked;
      const { weeks, more } = KINDS[/** @type {'usual'|'solar'|'heat'|'notification'} */ (kind)];
      const extended = day(f.extended); const order = day(f.order) >= received ? day(f.order) : '';
      const holds = (/** @type {string} */ from) => !!extended && more > 0 && extended <= after(from, weeks);
      const lastOf = (/** @type {string} */ from) => after(from, weeks + (holds(from) ? more : 0));
      // The order counts from the applicant's last own change before it.
      const changed = day(f.changed);
      const orderLast = lastOfThree(received, changed && (!order || changed <= order) ? changed : '');
      const inTime = !!order && order <= orderLast;
      const completed = inTime && day(f.completed) >= order ? day(f.completed) : '';
      let from = received; let basis = 'received'; let met = false;
      const events = [{ day: changed, basis: 'changed' }, { day: kind === 'notification' ? '' : day(f.defence), basis: 'defence' }, { day: completed, basis: 'completed' }].filter((e) => e.day && e.day > received).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
      for (const e of events) {
        if (e.basis !== 'defence' && e.day > lastOf(from)) continue;
        from = e.day; basis = e.basis;
        if (e.basis === 'completed') met = true;
      }
      const due = after(from, weeks);
      return { state: 'counts', kind, asked, from, basis, weeks, due, more, longest: more ? after(from, weeks + more) : '', last: lastOf(from),
        extended: !extended ? 'no' : !more ? 'never' : holds(from) ? 'yes' : 'late', order: !order ? 'none' : !inTime ? 'late' : met || completed ? 'met' : 'in', orderLast };
    }
    return { KINDS, isDay, isOff, after, lastOfThree, limit };
  });
})();
