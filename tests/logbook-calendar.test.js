// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The days of the logbook as a calendar file (P-3350): the form of iCalendar (RFC 5545) with its folded lines and escaped texts, the reminder six months before a ventilation control over the
 * turn of the month and the year, what has passed, the same UID in the next file, the file from a model in Loggbok and by the command, and the review of personal data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const load = () => D.ensure(['share', 'analysera', 'import', 'export', 'draw']);
  const g = (n) => '0Cal' + String(n).padStart(18, '0');
  const FACTS = (more = {}) => Object.assign({ id: 'model', name: 'Kvarnen', ovk: [], rows: [], warranties: [], papers: [] }, more);
  const row = (n, name, due, more = {}) => Object.assign({ guid: g(n), name, about: '', kind: 'MAINTENANCE', repeat: null, due }, more);
  /** A file read as a calendar does: unfolded, its events as name → value. @param {string} text */
  function parse(text) {
    const lines = text.replace(/\r\n[ \t]/g, '').split('\r\n'); const events = /** @type {any[]} */ ([]); let now = /** @type {any} */ (null); const open = /** @type {string[]} */ ([]);
    for (const line of lines.filter(Boolean)) {
      const at = line.indexOf(':'); const name = line.slice(0, at); const value = line.slice(at + 1).replace(/\\([\\;,nN])/g, (_m, c) => (/n/i.test(c) ? '\n' : c));
      if (name === 'BEGIN') { open.push(value); if (value === 'VEVENT') now = {}; continue; } if (name === 'END') { if (open.pop() !== value) throw new Error('not nested: ' + value); if (value === 'VEVENT') events.push(now); continue; }
      if (open[open.length - 1] === 'VEVENT') { if (now[name] !== undefined) throw new Error('twice: ' + name); now[name] = value; } else if (open[open.length - 1] === 'VALARM' && name === 'TRIGGER') now.alarm = value;
    }
    if (open.length) throw new Error('left open: ' + open.join()); return events;
  }

  test('calendar file: an OVK is reminded of six months before, over the turn of the month and the year, and what has passed is left out and counted', async (assert) => {
    await load(); const c = D.require('analysis/logbook-calendar');
    assert.deepEqual([['2027-08-31', 6], ['2028-08-31', 6], ['2027-03-15', 6], ['2027-06-30', 6], ['2027-07-01', 6], ['2027-01-31', 1]].map(([d, n]) => c.monthsBefore(String(d), Number(n))), ['2027-02-28', '2028-02-29', '2026-09-15', '2026-12-30', '2027-01-01', '2026-12-31']);
    const of = (facts, today) => { const r = c.entriesOf(FACTS(facts), today); return [r.entries.map((x) => [x.day, x.title, !!x.alarm]), r.past]; }; const ovk = [{ guid: g(1), name: 'LB01', day: '2027-06-30' }];
    const due = ['2027-06-30', t('logbook.calendar.ovk', { name: 'LB01' }), false]; const order = ['2026-12-30', t('logbook.calendar.order', { name: 'LB01' }), true];
    assert.deepEqual(of({ ovk }, '2026-12-30'), [[order, due], 0], 'the day itself is still a day to come'); assert.deepEqual(of({ ovk }, '2026-12-31'), [[due], 0], 'the time to order has passed, and is no day of the logbook'); assert.deepEqual(of({ ovk }, '2027-07-01'), [[], 1]);
    const rows = [row(2, 'Takbrunnar', '2027-01-01'), row(3, 'Filter', '2026-12-30'), row(4, 'OVK, hus B', '2027-12-31'), row(5, 'Klart', '')]; assert.deepEqual(of({ rows }, '2026-12-31'), [[['2027-01-01', 'Takbrunnar', false], ['2027-06-30', t('logbook.calendar.order', { name: 'OVK, hus B' }), true], ['2027-12-31', 'OVK, hus B', false]], 1], 'an OVK planned as upkeep too');
    const more = c.entriesOf(FACTS({ warranties: [{ end: '2028-02-29', start: '', ident: '', ids: [1, 2], guids: [g(6), g(7)], names: ['Fönster', 'Fönster'] }], papers: [{ name: 'Energideklaration', number: '', location: '', sum: '', until: '2027-02-28', kinds: ['energy'] }, { name: 'Ritning', number: '', location: '', sum: '', until: '', kinds: [] }] }), '2027-01-02').entries;
    assert.deepEqual(more.map((x) => [x.day, x.title, x.about]), [['2027-02-28', t('logbook.calendar.paper', { name: 'Energideklaration' }), ''], ['2028-02-29', t('logbook.calendar.warranty', { name: 'Fönster' }), t('logbook.calendar.warranty.about', { n: 2 })]]);
    const said = c.entriesOf(FACTS({ ovk }), '2026-12-01').entries.map((x) => x.about); assert.deepEqual(said, [t('logbook.calendar.order.about', { day: '2027-06-30', n: 6 }), t('logbook.calendar.ovk.about')], 'that the six months are no law, and that the day may be another');
    return 'ok';
  });

  test('calendar file: whole days, lines of at most 75 octets, escaped texts, and the same event again in the next file', async (assert) => {
    await load(); const c = D.require('analysis/logbook-calendar'); const long = 'Kontrollera takbrunnar, hängrännor och stuprör; även på gårdshuset \\ förrådet ' + 'å'.repeat(60) + ' 𝄞'.repeat(10);
    const entries = c.entriesOf(FACTS({ ovk: [{ guid: g(1), name: 'LB01', day: '2027-12-31' }], rows: [row(2, long, '2028-02-28', { about: 'Rad ett\nrad två' })] }), '2027-01-01').entries; const now = new Date('2027-01-01T00:30:00+01:00'); const text = c.ics(entries, { name: 'Loggbok, Kvarnen', now });
    assert.ok(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:') && text.endsWith('\r\nEND:VCALENDAR\r\n') && !/[^\r]\n/.test(text)); const sizes = text.split('\r\n').map((l) => new TextEncoder().encode(l).length); assert.ok(Math.max(...sizes) <= 75, String(Math.max(...sizes))); assert.ok(!/�/.test(new TextDecoder().decode(new TextEncoder().encode(text))), 'no character is parted');
    const events = parse(text); assert.deepEqual(events.map((e) => [e['DTSTART;VALUE=DATE'], e['DTEND;VALUE=DATE'], e.alarm || '']), [['20270630', '20270701', 'PT8H'], ['20271231', '20280101', ''], ['20280228', '20280229', '']], 'a day ends where the next begins, also over the new year and the leap day'); assert.equal(events[2].SUMMARY, long); assert.ok(events[2].DESCRIPTION.includes('Rad ett rad två')); assert.equal(events[0].DTSTAMP, '20261231T233000Z', 'the stamp is in universal time');
    assert.equal(new Set(events.map((e) => e.UID)).size, 3); const later = parse(c.ics(c.entriesOf(FACTS({ ovk: [{ guid: g(1), name: 'LB01', day: '2029-12-31' }] }), '2027-01-01').entries, { name: 'x', now: new Date(now.getTime() + 600000) })); assert.deepEqual(later.map((e) => e.UID), events.slice(0, 2).map((e) => e.UID), 'another day, the same event'); assert.ok(Number(later[0].SEQUENCE) > Number(events[0].SEQUENCE));
    return 'ok';
  });

  test('calendar file: from a model in Loggbok and by the command, with the texts reviewed when they hold personal data', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const overlays = D.require('ui/overlays'); const files = D.require('platform/files'); const country = D.require('data/country'); const shows = country.shows; const open = overlays.dialog.open; const download = files.download; const year = new Date().getFullYear() + 3;
    const series = (n, name, day) => [`#${n}=IFCTASK('${g(n)}',$,'${name}',$,$,$,$,$,$,.F.,$,#${n + 1},.MAINTENANCE.);`, `#${n + 1}=IFCTASKTIME($,$,$,$,$,'${day}T00:00:00','${day}T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);`];
    const lines = [`#90001=IFCWORKSCHEDULE('${g(1)}',$,'Skotsel',$,$,'MAINTENANCE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`, ...series(90002, 'Takbrunnar', `${year}-05-01`), ...series(90004, 'Ring 070-123 45 67', `${year}-06-01`), ...series(90006, 'Gammalt', '2001-01-01'), `#90010=IFCRELASSIGNSTOCONTROL('${g(10)}',$,$,$,(#90002,#90004,#90006),$,#90001);`];
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }).replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO'); const model = await D.require('io/import').run(new File([text], 'kalender.ifc'), { format: 'model' }, null, 'Kvarnen');
    const read = await D.require('data/log-events').load(new TextEncoder().encode(text)); const view = D.require('ui/bearbeta/log-upkeep').create({ datasetId: () => model.id, ops: () => [] }); document.body.append(view.el); const got = /** @type {any[]} */ ([]); let asked = 0; let answer = true;
    const wait = async (fn, what) => { const end = Date.now() + 15000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 20)); } };
    try {
      country.shows = (/** @type {string} */ x) => x === 'card:ventilation' || shows(x); await D.require('data/ventilation-control').keep(model.id, { building: 'other', system: 'F', last: `${year - 5}-12-31`, due: '' });
      files.download = (blob, name) => { got.push({ blob, name }); }; overlays.dialog.open = async (/** @type {any} */ o) => { asked++; assert.ok(o.body.textContent.includes(t('logbook.calendar.review')), o.body.textContent); return answer; };
      await view.show(read); const press = () => /** @type {any} */ (view.el.querySelector('[data-log-upkeep-calendar] button')).click(); answer = false; press(); await wait(() => asked === 1, 'the review'); await new Promise((r) => setTimeout(r, 100)); assert.equal(got.length, 0, 'nothing is made when the person stops it');
      answer = true; press(); await wait(() => got.length, 'the file'); const events = parse(await got[0].blob.text()); assert.ok(/\.ics$/.test(got[0].name) && got[0].blob.type.startsWith('text/calendar'), got[0].name);
      assert.deepEqual(events.map((e) => e['DTSTART;VALUE=DATE']), [`${year}0501`, `${year}0601`, `${year + 1}0630`, `${year + 1}1231`]); assert.equal(events[0].SUMMARY, 'Takbrunnar'); assert.ok(!/070-123/.test(JSON.stringify(events)), 'the number is masked'); assert.equal(events[3].SUMMARY, t('logbook.calendar.ovk', { name: model.name }));
      await wait(() => view.el.querySelector('[data-log-upkeep-said]'), 'what was saved'); assert.ok(view.el.querySelector('[data-log-upkeep-said]').textContent.includes(t('logbook.calendar.saved.past', { n: 1 })));
      const made = await D.require('data/commands').run('export_logbook_calendar', { dataset: model.id }, { approve: async () => true }); assert.ok(made.ok, made.error); assert.deepEqual([made.result.days, made.result.past, made.result.files.length], [4, 1, 1]);
    } finally { country.shows = shows; overlays.dialog.open = open; files.download = download; view.destroy(); view.el.remove(); await D.require('platform/storage/idb').deleteSetting(D.require('data/log-due').PREFIX + model.id); await datasets.remove(model.id).catch(() => null); }
    return 'ok';
  }, 90000);
})();
