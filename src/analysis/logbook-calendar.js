// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The days of a model's logbook as a calendar file (iCalendar, RFC 5545; P-3350): the ventilation control (OVK), the upkeep, the warranties and the documents that end, each as an event
 * of a whole day, so that the person's own calendar reminds of them without a server. A day that has passed is not written; how many they are is said. The ventilation control has an event
 * more, six months before, to order it in time: what municipalities are used to, no time the law has. The file is a copy: it does not follow the model, and the same event has the same
 * UID in the next file, so that a calendar that knows UIDs changes it in place. No organisation, person or address is written, and the texts go through the review before sharing.
 * `entriesOf` and `ics` are pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-calendar', ['data/datasets', 'data/control-due', 'data/country', 'data/ventilation-control', 'data/upkeep', 'data/log-events', 'analysis/logbook-upkeep', 'analysis/logbook-documents', 'ui/i18n'], (datasets, controlDue, country, ventilation, upkeep, logEvents, logbookUpkeep, documents, i18n) => {
    const t = i18n.t; /** How many months before its day an OVK is to be ordered. */ const ORDER = 6; const DAY = 864e5;
    const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
    /** A day so many months before another, the month's last when it has no such day. @param {string} day @param {number} months */
    function monthsBefore(day, months) {
      const [y, m, d] = day.split('-').map(Number); const at = y * 12 + m - 1 - months; const year = Math.floor(at / 12); const month = at - year * 12;
      return new Date(Date.UTC(year, month, Math.min(d, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
    }
    /** A short name for what has no GlobalId of its own, the same each time. @param {string} text */
    const mark = (text) => { let a = 5381; let b = 52711; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'); };

    /**
     * @typedef {{uid: string, day: string, title: string, about: string, alarm?: boolean}} CalendarEntry alarm: told of in the morning
     * @typedef {{id: string, name: string, ovk: Array<{guid: string, name: string, day: string}>, rows: any[], warranties: any[], papers: any[]}} CalendarFacts ovk: the next control of each system; rows: data/upkeep's; papers: analysis/logbook-documents'
     */
    /** The days to come, the first first, and how many have passed. @param {CalendarFacts} facts @param {string} [today] @returns {{entries: CalendarEntry[], past: number}} */
    function entriesOf(facts, today = controlDue.today()) {
      const all = /** @type {CalendarEntry[]} */ ([]); const more = /** @type {CalendarEntry[]} */ ([]);
      const put = (uid, day, title, about = '') => { if (day) all.push({ uid, day, title: clean(title), about: clean(about) }); };
      const control = (guid, day, name, title) => {
        if (!day) return; put(guid + '.ovk', day, title, t('logbook.calendar.ovk.about')); const order = monthsBefore(day, ORDER);
        if (order >= today) more.push({ uid: guid + '.ovk-order', day: order, title: clean(t('logbook.calendar.order', { name })), about: clean(t('logbook.calendar.order.about', { day, n: ORDER })), alarm: true });
      };
      for (const x of facts.ovk) control(x.guid, x.day, x.name || facts.name, t('logbook.calendar.ovk', { name: x.name || facts.name }));
      for (const r of facts.rows) { if (upkeep.isOvk(r.name)) control(r.guid, r.due, r.name, r.name); else put(r.guid + '.upkeep', r.due, r.name || logEvents.kindText(r.kind), [logEvents.kindText(r.kind), upkeep.everyText(r.repeat), r.about].filter(Boolean).join('. ')); }
      for (const w of facts.warranties) put(mark(JSON.stringify([w.guids[0], w.ident])) + '.warranty', w.end, t('logbook.calendar.warranty', { name: w.names.filter(Boolean)[0] || w.ident || facts.name }), t('logbook.calendar.warranty.about', { n: w.guids.length }));
      for (const p of facts.papers) put(mark(JSON.stringify([p.name, p.number, p.location, p.sum])) + '.paper', p.until, t('logbook.calendar.paper', { name: p.name || p.number || documents.kindsText(p) }));
      const entries = all.filter((x) => x.day >= today); return { entries: entries.concat(more).sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title)), past: all.length - entries.length };
    }

    /** A text as the format has it (RFC 5545, 3.3.11). @param {string} v */
    const text = (v) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const BYTES = new TextEncoder();
    /** A line of at most 75 octets, the rest on lines that begin with a space (3.1); a character is never parted. @param {string} line */
    function fold(line) {
      const out = []; let now = ''; let size = 0;
      for (const c of line) { const n = BYTES.encode(c).length; if (size + n > 75) { out.push(now); now = ' '; size = 1; } now += c; size += n; }
      return out.concat(now).join('\r\n');
    }
    /** The file. @param {CalendarEntry[]} entries @param {{name: string, now?: Date}} o name: the calendar's @returns {string} */
    function ics(entries, o) {
      const now = o.now || new Date(); const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'; const date = (day) => day.replace(/-/g, ''); const after = (day) => new Date(Date.parse(day + 'T00:00:00Z') + DAY).toISOString().slice(0, 10);
      // The number grows with each file, so that a calendar takes the later one.
      const sequence = Math.floor(now.getTime() / 60000);
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dataspatium//Logbook//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + text(clean(o.name))];
      for (const x of entries) {
        lines.push('BEGIN:VEVENT', `UID:${x.uid}@dataspatium`, 'DTSTAMP:' + stamp, 'SEQUENCE:' + sequence, 'DTSTART;VALUE=DATE:' + date(x.day), 'DTEND;VALUE=DATE:' + date(after(x.day)), 'SUMMARY:' + text(x.title)); if (x.about) lines.push('DESCRIPTION:' + text(x.about)); lines.push('TRANSP:TRANSPARENT');
        if (x.alarm) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + text(x.title), 'TRIGGER:PT8H', 'END:VALARM'); lines.push('END:VEVENT');
      }
      return lines.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
    }

    /** What the calendar is made of, from a saved model. @param {string} id @param {any} [read] data/log-events' @returns {Promise<CalendarFacts>} */
    async function gather(id, read) {
      const ds = await datasets.get(id); const got = read || (await D.require('data/model').original(id).then((f) => (f ? logEvents.load(f.bytes) : null)));
      const rows = got ? upkeep.rowsOf(got) : []; const [ovk, warranties, papers] = await Promise.all([ventilation.nextDays(id, got || undefined), logbookUpkeep.warranties(id), documents.gather(id, got).then((x) => x.papers.filter((p) => !country.shows('card:ventilation') || !ventilation.isPaper(got)(p)))]);
      // An OVK told both on its card and as upkeep is one day, as in the top bar (data/log-due): the card's stands only when it is the earlier.
      const planned = rows.filter((r) => r.due && upkeep.isOvk(r.name)).sort((a, b) => a.due.localeCompare(b.due)); const own = country.shows('card:ventilation') ? ovk.slice().sort((a, b) => a.day.localeCompare(b.day)) : [];
      const gone = new Set(own.map((x, i) => (planned[i] && x.day <= planned[i].due ? planned[i].guid : '')).filter(Boolean));
      return { id, name: ds ? ds.name : '', ovk: own.filter((x, i) => !planned[i] || x.day <= planned[i].due), rows: rows.filter((r) => !gone.has(r.guid)), warranties, papers };
    }
    /**
     * The calendar file, its texts reviewed (ui/share/review), null when the person stops it there. Throws when there is no day to come.
     * @param {any} ctx the review's @param {string} id @param {any} [read] data/log-events' @returns {Promise<{name: string, blob: Blob, days: number, past: number}|null>}
     */
    async function make(ctx, id, read) {
      const facts = await gather(id, read); const { entries, past } = entriesOf(facts); if (!entries.length) throw new Error(t(past ? 'logbook.calendar.past' : 'logbook.calendar.none', { n: past }));
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const out = await review.entries(ctx, entries.map((x, i) => ({ kind: 'calendar', name: x.title, description: x.about, content: i })), { name: facts.name, help: t('logbook.calendar.review') }); if (!out) return null;
      const kept = out.items.map((x) => Object.assign({}, entries[x.content], { title: clean(x.name), about: clean(x.description) })); if (!kept.length) throw new Error(t('logbook.calendar.none'));
      return { name: D.require('platform/files').safeName(t('logbook.calendar.file', { name: facts.name }), 'ics'), blob: new Blob([ics(kept, { name: t('logbook.calendar.file', { name: facts.name }) })], { type: 'text/calendar;charset=utf-8' }), days: kept.length, past };
    }
    return { monthsBefore, entriesOf, ics, gather, make };
  });
})();
