// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The upkeep and the warranties in the building's logbook (P-2004): the days of a pattern at the edges of the calendar, what is overdue and what was done early,
 * the steps as the write tools take them, a warranty by either schema, the part of the logbook, the notice's days, the section in Bearbeta, and with Python the
 * chain made by the core and read back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const g = (n) => '0Upk' + String(n).padStart(18, '0');
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw']);
  const NONE = () => ({ schema: 'IFC4', old: false, diary: null, plans: {}, names: [], goal: null, papers: [], events: /** @type {any[]} */ ([]) });
  const event = (n, more) => Object.assign({ id: n, guid: g(n), ident: '', name: 'Takbrunnar', about: '', kind: 'MAINTENANCE', day: '', from: '', due: '', done: false, plan: 'MAINTENANCE', parent: '', status: '', elements: [], documents: [], codes: [], actors: [], amounts: [], approval: null }, more);
  const yearly = (month, day, interval = 1, more = {}) => Object.assign({ type: 'YEARLY_BY_DAY_OF_MONTH', interval, months: [month], days: [day], occurrences: null }, more);
  const monthly = (day, interval = 1, more = {}) => Object.assign({ type: 'MONTHLY_BY_DAY_OF_MONTH', interval, months: [], days: [day], occurrences: null }, more);
  const errorOf = (fn) => { try { fn(); } catch (err) { return /** @type {Error} */ (err).message; } return ''; };
  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
  async function house(lines = (/** @type {number[]} */ _w) => /** @type {string[]} */ ([])) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const walls = wallsOf(plain); const text = plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines(walls).join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    return { id: (await D.require('io/import').run(new File([text], 'skotsel.ifc'), { format: 'model' }, null, 'Skötselhus')).id, walls, bytes: new TextEncoder().encode(text) };
  }

  test('upkeep: a day the month does not have is its last, the pattern is counted from the first day, and one of another kind is never guessed', async (assert) => {
    await load(); const u = D.require('data/upkeep'); const some = (p, first, n = 4) => { const out = []; for (const d of u.daysOf(p, first)) { out.push(d); if (out.length === n) break; } return out; };
    assert.deepEqual(some(yearly(2, 29), '2024-02-29', 5), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'], 'the leap day');
    assert.deepEqual(some(monthly(31), '2026-01-31'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'], 'the 31st'); assert.deepEqual(some(monthly(15, 5), '2026-10-15', 3), ['2026-10-15', '2027-03-15', '2027-08-15'], 'over the new year');
    assert.deepEqual(some(yearly(3, 1, 3), '2026-06-01', 2), ['2029-03-01', '2032-03-01'], 'not before the first day'); assert.deepEqual(some(monthly(1, 1, { occurrences: 2 }), '2026-01-01'), ['2026-01-01', '2026-02-01'], 'so many times');
    assert.deepEqual([some({ type: 'BY_DAY_COUNT', interval: 1, months: [], days: [], occurrences: null }, '2026-01-01'), some(yearly(1, 1), '')], [[], []]); assert.equal(u.everyText({ type: 'BY_DAY_COUNT' }), t('logbook.upkeep.every.other'));
    assert.deepEqual([u.everyText(yearly(1, 1)), u.everyText(yearly(1, 1, 3)), u.everyText(monthly(1)), u.everyText(null)], [t('logbook.upkeep.every.year', { n: 1 }), t('logbook.upkeep.every.year', { n: 3 }), t('logbook.upkeep.every.month', { n: 1 }), '']);
    return 'ok';
  });

  test('upkeep: a pattern by the day, the week or a weekday of the month is counted and said in words, and moving it keeps what the form cannot say', async (assert) => {
    await load(); const u = D.require('data/upkeep'); const pick = D.require('data/step-pick'); const some = (p, first, n = 4) => { const out = []; for (const d of u.daysOf(p, first)) { out.push(d); if (out.length === n) break; } return out; }; const p = (type, more = {}) => Object.assign({ type, interval: 1, months: [], days: [], occurrences: null }, more);
    // 1 January 2026 is a Thursday.
    assert.deepEqual(some(p('WEEKLY'), '2026-01-01', 3), ['2026-01-01', '2026-01-08', '2026-01-15'], 'the first day\'s own weekday'); assert.deepEqual(some(p('WEEKLY', { weekdays: [5, 1] }), '2026-01-01'), ['2026-01-02', '2026-01-05', '2026-01-09', '2026-01-12'], 'not before the first day');
    assert.deepEqual(some(p('WEEKLY', { interval: 2, weekdays: [1, 4] }), '2026-01-01'), ['2026-01-01', '2026-01-12', '2026-01-15', '2026-01-26'], 'every second week from that of the first day'); assert.deepEqual(some(p('DAILY', { interval: 10, occurrences: 2 }), '2026-02-25'), ['2026-02-25', '2026-03-07']);
    assert.deepEqual(some(p('MONTHLY_BY_POSITION', { weekdays: [1], position: 1 }), '2026-01-01', 3), ['2026-01-05', '2026-02-02', '2026-03-02']); assert.deepEqual(some(p('MONTHLY_BY_POSITION', { weekdays: [5], position: -1, interval: 3 }), '2026-01-01', 3), ['2026-01-30', '2026-04-24', '2026-07-31']);
    assert.deepEqual(some(p('MONTHLY_BY_POSITION', { weekdays: [5], position: 5 }), '2026-01-01', 3), ['2026-01-30', '2026-05-29', '2026-07-31'], 'a month without a fifth is passed over'); assert.deepEqual(some(p('YEARLY_BY_POSITION', { weekdays: [2], position: 3, months: [10] }), '2026-01-01', 2), ['2026-10-20', '2027-10-19']);
    for (const odd of [p('BY_WEEKDAY_COUNT'), p('WEEKLY', { weekdays: [8] }), p('MONTHLY_BY_POSITION', { weekdays: [1] }), p('MONTHLY_BY_POSITION', { weekdays: [1, 2], position: 1 })]) assert.deepEqual([u.known(odd), some(odd, '2026-01-01')], [false, []], 'never guessed');
    assert.equal(u.nextOf(p('WEEKLY'), '2015-01-01', '2026-12-17'), '2026-12-24', 'what has gone on for years'); assert.equal(u.nextOf(p('DAILY'), '1990-01-01', '2026-12-23'), '2026-12-24');
    const words = [u.everyText(p('WEEKLY')), u.everyText(p('WEEKLY', { interval: 2, weekdays: [1] })), u.everyText(p('MONTHLY_BY_POSITION', { weekdays: [1], position: -1 }))]; assert.equal(words[0], t('logbook.upkeep.every.week', { n: 1 })); assert.ok(words[1].startsWith(t('logbook.upkeep.every.week', { n: 2 })) && words[1].length > t('logbook.upkeep.every.week', { n: 2 }).length && words[2].includes(t('logbook.upkeep.place.last')), words.join(' / '));
    // Planned as they are read: the weekday and its place in the month follow the first day, a fifth being the last.
    const plan = (first, unit, every = 1) => u.planSteps(NONE(), [], { name: 'Prov', kind: 'INSPECTION', first, unit, every }, [5]).find((s) => s.tool === 'set_task_time').args.recurrence; assert.deepEqual([plan('2026-01-05', 'week', 2), plan('2026-01-04', 'week'), plan('2026-01-01', 'day', 10), plan('2026-01-05', 'weekday'), plan('2026-01-28', 'weekday', 3), plan('2026-01-30', 'weekday')],
      [{ type: 'WEEKLY', interval: 2, weekdays: [1] }, { type: 'WEEKLY', interval: 1, weekdays: [7] }, { type: 'DAILY', interval: 10 }, { type: 'MONTHLY_BY_POSITION', interval: 1, weekdays: [1], position: 1 }, { type: 'MONTHLY_BY_POSITION', interval: 3, weekdays: [3], position: 4 }, { type: 'MONTHLY_BY_POSITION', interval: 1, weekdays: [5], position: -1 }]);
    for (const first of ['2026-01-05', '2026-01-28', '2026-01-30', '2026-05-31']) for (const unit of ['week', 'weekday', 'day']) assert.equal(some(Object.assign(p(''), plan(first, unit)), first, 1)[0], first, `${unit} starts on ${first}`);
    const E = (e) => ({ e }); assert.deepEqual(pick.repeatOf([E('WEEKLY'), null, [{ t: 'IFCDAYINWEEKNUMBER', v: 1 }, 3], null, null, 2, null, null]), p('WEEKLY', { interval: 2, weekdays: [1, 3] }));
    const row = /** @type {any} */ ({ guid: g(1), repeat: p('WEEKLY'), skills: [] }); assert.deepEqual(u.moveSteps(row, { first: '2026-02-01', unit: 'keep' }).map((s) => s.args), [{ task: g(1), start: '2026-02-01', finish: '2026-02-01' }]); assert.deepEqual([u.plainOf(yearly(5, 1)), u.plainOf(p('WEEKLY')), u.plainOf(Object.assign(yearly(5, 1), { months: [4, 10] }))], [true, false, false]);
    return 'ok';
  });

  test('upkeep: the next day is counted from the last time, done a little early counts, what is past is overdue, and what is done once is finished', async (assert) => {
    await load(); const u = D.require('data/upkeep'); const today = '2026-12-24';
    const one = (p, start, days, more = {}) => u.rowsOf(Object.assign(NONE(), { events: [event(1, Object.assign({ repeat: p, start, due: start }, more)), ...days.map((day, i) => event(10 + i, { parent: g(1), done: true, day }))] }), today)[0];
    const brief = (r) => [r.due, r.last, r.state, r.times];
    assert.deepEqual(brief(one(yearly(5, 1), '2025-05-01', [])), ['2025-05-01', '', 'overdue', 0]); assert.deepEqual(brief(one(yearly(5, 1), '2025-05-01', ['2025-05-03'])), ['2026-05-01', '2025-05-03', 'overdue', 1]);
    assert.deepEqual(brief(one(yearly(5, 1), '2025-05-01', ['2025-05-03', '2026-04-20'])), ['2027-05-01', '2026-04-20', 'later', 2], 'eleven days early is that year\'s'); assert.deepEqual(brief(one(yearly(5, 1), '2025-05-01', ['2025-11-01']))[0], '2026-05-01', 'half a year early is not');
    assert.deepEqual(brief(one(yearly(1, 10), '2027-01-10', [])), ['2027-01-10', '', 'soon', 0]); assert.equal(one(monthly(24), '2026-12-24', []).state, 'today'); assert.deepEqual(brief(one(monthly(1, 1, { occurrences: 2 }), '2026-01-01', ['2026-02-01'])), ['', '2026-02-01', '', 1], 'nothing more');
    assert.deepEqual(brief(one(undefined, '2026-01-01', [])), ['2026-01-01', '', 'overdue', 0]); assert.deepEqual(brief(one(undefined, '2026-01-01', ['2026-01-05'])), ['', '2026-01-05', '', 1]); const odd = one({ type: 'BY_DAY_COUNT', interval: 1, months: [], days: [], occurrences: null }, '2026-01-01', []); assert.deepEqual([odd.unread, odd.due], [true, '']);
    const rows = u.rowsOf(Object.assign(NONE(), { events: [event(1, { due: '2027-03-01' }), event(2, { due: '2026-03-01' }), event(3, { done: true, day: '2026-01-01' }), event(4, { plan: 'WASTE', due: '2026-01-01' })] }), today); assert.deepEqual(rows.map((r) => r.guid), [g(2), g(1), g(3)], 'the earliest first, the finished last, the waste elsewhere');
    // The check in Kontrollera: what comes back is late when its next day is past, though it has been done before.
    const L04 = (events) => D.require('analysis/logbook-check').compute(Object.assign(NONE(), { events }), [], today).checks.L04.count; const task = event(1, { repeat: yearly(5, 1), start: '2025-05-01', due: '2025-05-01' });
    assert.deepEqual([L04([task, event(2, { parent: g(1), done: true, day: '2025-05-03' })]), L04([task, event(2, { parent: g(1), done: true, day: '2026-05-03' })])], [1, 0]);
    return 'ok';
  });

  test('upkeep: an OVK that comes back by the year is counted as BFS 2011:16 3 § says, from the day it was made or was due, whichever is earlier; other upkeep as before', async (assert) => {
    await load(); const u = D.require('data/upkeep');
    const due = (name, p, start, days) => u.rowsOf(Object.assign(NONE(), { events: [event(1, { name, repeat: p, start, due: start }), ...days.map((day, i) => event(10 + i, { parent: g(1), done: true, day }))] }), '2027-01-02')[0].due;
    const three = yearly(5, 10, 3);
    assert.equal(due('OVK', three, '2027-05-10', []), '2027-05-10', 'not made yet: the day planned');
    assert.equal(due('OVK', three, '2027-05-10', ['2026-09-01']), '2029-09-01', 'made eight months early: from the day it was made');
    assert.equal(due('OVK, trapphus A', three, '2027-05-10', ['2026-02-01']), '2029-02-01', 'made more than a quarter of the time early');
    assert.equal(due('Ventilationskontroll', three, '2027-05-10', ['2027-11-20']), '2030-05-10', 'made late: from the day it was due');
    assert.equal(due('OVK-besiktning', three, '2027-05-10', ['2028-06-01', '2026-09-01']), '2031-06-01', 'twice early, in whatever order they are read');
    assert.equal(due('OVK', three, '2021-05-10', ['2020-09-01', '2024-01-15']), '2026-09-01', 'early and then late');
    assert.equal(due('ovk', monthly(10, 36), '2027-05-10', ['2026-09-01']), '2029-09-01', 'every thirty-sixth month is every third year');
    assert.equal(due('OVK', yearly(2, 29, 6), '2024-02-29', ['2024-02-29']), '2030-02-28', 'never longer than the interval');
    assert.equal(due('OVK', yearly(5, 10, 3, { occurrences: 1 }), '2027-05-10', ['2026-09-01']), '', 'a pattern with an end has one');
    assert.equal(due('Filterbyte', three, '2027-05-10', ['2026-09-01']), '2030-05-10', 'other upkeep made a little early counts as its day\'s, as before');
    assert.equal(due('Filterbyte', three, '2027-05-10', ['2026-02-01']), '2027-05-10', 'and made long before does not');
    assert.equal(due('Provkvarnens skötsel', three, '2027-05-10', ['2026-09-01']), '2030-05-10', 'the letters inside another word are no OVK');
    assert.equal(due('OVK', monthly(10, 6), '2027-05-10', ['2027-05-01']), '2027-11-10', 'twice a year is no interval of the regulation');
    return 'ok';
  });

  test('upkeep: the steps make the plan once with its days and pattern, move a task and take its pattern off, and say what is wrong', async (assert) => {
    await load(); const u = D.require('data/upkeep'); const w = D.require('ai/write-tools'); const v = { name: 'Rensa takbrunnar', kind: 'MAINTENANCE', about: 'Två gånger', first: '2026-10-31', every: '6', unit: 'month', organisation: 'Takfirman AB' };
    const steps = u.planSteps(NONE(), [], v, [5, 6]); const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
    assert.deepEqual(steps.map((s) => s.tool), ['create_work_schedule', 'create_task', 'set_task_time', 'assign_phase', 'assign_actor']); assert.deepEqual([steps[0].args.identification, steps[0].args.predefined_type, steps[1].args.schedule, steps[1].args.predefined_type], ['MAINTENANCE', 'PLANNED', 'new-1', 'MAINTENANCE']);
    assert.deepEqual(steps[2].args, { task: 'new-2', start: '2026-10-31', finish: '2026-10-31', recurrence: { type: 'MONTHLY_BY_DAY_OF_MONTH', interval: 6, days: [31] } });
    const more = u.planSteps(NONE(), cs.ops, Object.assign({}, v, { unit: 'year', kind: 'INSPECTION', organisation: '' }), [5]); assert.equal(more[0].args.schedule, steps[0].args.name, 'the plan that waits'); assert.deepEqual(more.find((s) => s.tool === 'set_task_time').args.recurrence, { type: 'YEARLY_BY_DAY_OF_MONTH', interval: 6, months: [10], days: [31] });
    assert.deepEqual(more.find((s) => s.tool === 'set_entity_attributes').args.attributes, { PredefinedType: { enum: 'USERDEFINED' }, ObjectType: 'INSPECTION' }, 'IFC4 has no such type');
    assert.ok(!u.planSteps(Object.assign(NONE(), { schema: 'IFC4X3_ADD2' }), [], Object.assign({}, v, { kind: 'INSPECTION' }), [5]).some((s) => s.tool === 'set_entity_attributes'), 'IFC 4.3 has it');
    const row = /** @type {any} */ ({ guid: g(1), repeat: yearly(5, 1) }); assert.deepEqual(u.moveSteps(row, { first: '2027-01-05', unit: '' })[0].args, { task: g(1), start: '2027-01-05', finish: '2027-01-05', recurrence: {} });
    const skilled = u.planSteps(NONE(), [], Object.assign({}, v, { skill: 'Takläggare' }), [5]); assert.deepEqual(skilled[skilled.length - 1], { tool: 'create_resource', args: { name: 'Takläggare', kind: 'labor', tasks: ['new-2'] } });
    const again = (skills, skill) => u.moveSteps(Object.assign({ skills }, row), { first: '2027-01-05', unit: 'year', every: 1, skill }).map((s) => s.tool); assert.deepEqual([again([], 'El'), again(['El'], 'El'), again(['El'], '')], [['set_task_time', 'create_resource'], ['set_task_time'], ['set_task_time']]);
    assert.deepEqual([errorOf(() => u.planSteps(NONE(), [], Object.assign({}, v, { name: ' ' }), [5])), errorOf(() => u.planSteps(NONE(), [], Object.assign({}, v, { first: '2026-02-30' }), [5])), errorOf(() => u.planSteps(NONE(), [], Object.assign({}, v, { every: '1.5' }), [5])), errorOf(() => u.planSteps(Object.assign(NONE(), { old: true }), [], v, [5]))],
      ['event.err.name', 'event.err.day', 'upkeep.err.every', 'event.err.old'].map((k) => t('logbook.' + k)));
    return 'ok';
  });

  test('warranty: its last day is the one written or counted from how long it lasts, and it is written as each schema has it', async (assert) => {
    await load(); const u = D.require('data/upkeep'); const end = (start, period, last) => u.warrantyEnd({ start, period, end: last });
    assert.deepEqual([end('2024-02-29', 'P1Y'), end('2026-01-31', 'P1M'), end('2026-01-01', 'P1Y6M'), end('2026-01-01', 'P2W'), end('2026-01-01', 'P5Y', '2027-01-01'), end('2026-01-01', ''), end('', 'P1Y'), end('2026-01-01', 'P'), end('2026-01-01', '2 år')], ['2025-02-28', '2026-02-28', '2027-07-01', '2026-01-15', '2027-01-01', '', '', '', '']);
    const props = (schema, months) => u.warrantySteps(schema, [5], '2026-05-01', months)[0].args; assert.equal(props('IFC4', 24).pset, 'Pset_Warranty');
    assert.deepEqual([props('IFC4', '24').properties, props('IFC4X3_ADD2', 24).properties, props('IFC4X3_ADD2', 18).properties].map((x) => x.map((p) => p.name + '=' + p.value)), [['WarrantyStartDate=2026-05-01', 'WarrantyEndDate=2028-05-01'], ['WarrantyStartDate=2026-05-01', 'WarrantyPeriod=P2Y'], ['WarrantyStartDate=2026-05-01', 'WarrantyPeriod=P18M']]);
    assert.deepEqual(u.warrantySteps('IFC4', Array.from({ length: 501 }, (_x, i) => i + 1), '2026-05-01', 12).map((s) => s.args.ids.length), [500, 1]); assert.equal(errorOf(() => u.warrantySteps('IFC4', [5], '2026-05-01', 'två')), t('logbook.upkeep.err.months'));
    return 'ok';
  });

  test('upkeep in the logbook: its tables, words and what is missing, and who to call about a warranty is never read', async (assert) => {
    await load(); const part = D.require('analysis/logbook-upkeep'); const datasets = D.require('data/datasets'); const prop = (n, name, value) => `#${n}=IFCPROPERTYSINGLEVALUE('${name}',$,${value},$);`;
    const h = await house((walls) => [prop(90001, 'WarrantyStartDate', "IFCDATE('2026-05-01')"), prop(90002, 'WarrantyEndDate', "IFCDATE('2028-05-01')"), prop(90003, 'PointOfContact', "IFCLABEL('Anna Andersson')"), `#90004=IFCPROPERTYSET('${g(4)}',$,'Pset_Warranty',$,(#90001,#90002,#90003));`, `#90005=IFCRELDEFINESBYPROPERTIES('${g(5)}',$,$,$,(#${walls[0]}),#90004);`,
      `#90006=IFCPROPERTYSET('${g(6)}',$,'Pset_Warranty',$,(#90001));`, `#90007=IFCRELDEFINESBYPROPERTIES('${g(7)}',$,$,$,(#${walls[1]}),#90006);`]);
    try {
      const read = Object.assign(NONE(), { events: [event(1, { repeat: yearly(5, 1), start: '2020-05-01', due: '2020-05-01' })] }); const x = await part.gather(h.id, read); assert.ok(!JSON.stringify(x).includes('Anna'), 'no person'); assert.deepEqual(x.warranties.map((w) => [w.end, w.guids.length]), [['2028-05-01', 1], ['', 1]]);
      const tables = part.tables(x); assert.deepEqual(tables.map((y) => [y.id, y.rows.length]), [['upkeep', 1], ['warranties', 2]]); for (const y of tables) assert.ok(D.require('ui/i18n').has('logbook.table.' + y.id) && y.rows.every((r) => r.length === y.columns.length), y.id);
      assert.deepEqual(part.missing(x).map((m) => [m.code, m.n]), [['upkeeplate', 1], ['warrantyend', 1]]); for (const m of part.missing(x)) assert.ok(D.require('ui/i18n').has('logbook.missing.' + m.code), m.code); assert.equal(part.text(x).length, 2);
      const none = { rows: [], warranties: [] }; assert.deepEqual([part.tables(none), part.text(none), part.missing(none)], [[], [], []]);
    } finally { await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 60000);

  test('upkeep notice: the notice keeps days alone, counts what is past and near, and leaves out a model that is gone', async (assert) => {
    await load(); const due = D.require('data/log-due'); const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets'); const h = await house(); const gone = 'gone-' + Date.now(); let told = 0; const off = due.subscribe(() => { told++; });
    try {
      const before = await due.pending('2001-06-15'); await Promise.all([due.keep(h.id, 'upkeep', ['2001-06-01', '2001-07-01', '', '2002-01-01']), due.keep(h.id, 'papers', ['2001-06-15']), due.keep(gone, 'upkeep', ['2001-01-01'])]);
      const kept = await idb.getSetting(due.PREFIX + h.id, null); assert.deepEqual(kept, { id: h.id, parts: { upkeep: ['2001-06-01', '2001-07-01', '2002-01-01'], papers: ['2001-06-15'] } }, 'both parts, days alone');
      const now = await due.pending('2001-06-15'); assert.deepEqual([now.overdue - before.overdue, now.near - before.near, now.first, now.part], [1, 2, h.id, 'upkeep']); const n = told; await due.keep(h.id, 'papers', ['2001-06-15']); assert.equal(told, n, 'nothing new, nothing said');
      await due.keep(h.id, 'upkeep', []); await due.keep(h.id, 'papers', []); assert.equal(await idb.getSetting(due.PREFIX + h.id, null), null, 'nothing left behind');
    } finally { off(); await due.keep(gone, 'upkeep', []); await idb.deleteSetting(due.PREFIX + h.id); await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 60000);

  test('upkeep notice: a click on it in the top bar opens the logbook of the model with the earliest day, in Rita', async (assert) => {
    await load(); const due = D.require('data/log-due'); const datasets = D.require('data/datasets'); const h = await house(); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.append(root);
    const wait = async (fn, label) => { for (let i = 0; i < 1000; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('timeout waiting for ' + label); };
    try {
      // Earlier than any other logbook's day in this browser.
      await due.keep(h.id, 'upkeep', ['1990-01-01']); const shell = await D.require('app').start(root); const row = await wait(() => { const x = root.querySelector('.dm-tb-logdue'); return x && !(/** @type {any} */ (x).hidden) ? x : null; }, 'the notice');
      assert.ok(!(/** @type {any} */ (root.querySelector('.dm-tb-notices')).hidden) && /\d/.test(row.textContent) && !/(^|\D)0 /.test(row.textContent), 'a count of none is not said: ' + row.textContent); /** @type {any} */ (row).click();
      await wait(() => root.querySelector('section[data-logbook] [data-logbook-section="upkeep"]'), 'the strip'); assert.deepEqual([shell.store.get().selectedId, shell.store.get().mode], [h.id, 'rita']); await wait(() => root.querySelector('[data-logbook-none], [data-logbook-count], [data-log-upkeep-none]'), 'the logbook read');
      const body = /** @type {HTMLElement} */ (root.querySelector('section[data-logbook] .dm-model-strip-body')); const part = /** @type {HTMLElement} */ (body.querySelector('[data-logbook-section="upkeep"]')); const top = (/** @type {Element} */ x) => x.getBoundingClientRect().top; await wait(() => Math.abs(top(part) - Math.max(top(body), top(/** @type {Element} */ (body.parentElement)))) < 40, 'its section in view'); for (let x = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (body.closest('section[data-logbook]')).parentElement); x && x !== root.parentElement; x = x.parentElement) assert.equal(x.scrollTop, 0, 'the view it stands in stays: ' + x.className); await wait(() => body.contains(document.activeElement), 'the focus to go with it'); await new Promise((r) => setTimeout(r, 300)); assert.ok(body.contains(document.activeElement), 'the focus stays there');
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); root.remove(); await due.keep(h.id, 'upkeep', []); await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 90000);

  test('upkeep in Rita: something is planned, moved and entered as done, a warranty is set on what is chosen, and a refused step is told', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const due = D.require('data/log-due'); const h = await house(); const given = /** @type {any[][]} */ ([]); let refuse = ''; let picked = [h.walls[0]];
    const view = D.require('ui/bearbeta/log-upkeep').create({ datasetId: () => h.id, ops: () => [], picked: () => picked, addAll: async (steps) => { given.push(steps); return refuse ? { refused: { error: refuse } } : { refused: null }; } }); document.body.append(view.el);
    const q = (sel) => /** @type {any} */ (view.el.querySelector(sel)); const last = () => given[given.length - 1];
    try {
      await view.show(NONE()); assert.ok(q('[data-log-upkeep-none]')); q('[data-log-upkeep-plan] button').click(); let v = view.form().state.values; Object.assign(v, { name: 'Rensa takbrunnar', first: '2026-10-01', unit: 'year', every: '2' }); refuse = 'Nej'; assert.equal(await view.form().go(), false); refuse = ''; assert.equal(await view.form().go(), true, view.form() && view.form().state.error);
      assert.deepEqual([last()[2].args.recurrence.interval, last().find((s) => s.tool === 'assign_phase').args.ids, view.form()], [2, [h.walls[0]], null]);
      await view.show(Object.assign(NONE(), { plans: { MAINTENANCE: { id: 1, guid: g(9), name: 'P' } }, events: [event(1, { repeat: yearly(5, 1), start: '2020-05-01', due: '2020-05-01', elements: [{ id: h.walls[0], guid: g(5), cls: 'IFCWALL', name: 'V' }] })] }));
      assert.ok(q('[data-log-upkeep-rows="1"]') && q('[data-log-upkeep-state="overdue"]')); assert.deepEqual((await D.require('platform/storage/idb').getSetting(due.PREFIX + h.id, null)).parts, { upkeep: ['2020-05-01'] });
      q(`[data-log-upkeep-done="${g(1)}"] button`).click(); view.form().state.values.day = '2026-05-02'; assert.equal(await view.form().go(), true); assert.deepEqual([last()[0].args.parent, last()[1].args.actual_finish, last().find((s) => s.tool === 'assign_phase').args.ids], [g(1), '2026-05-02', [h.walls[0]]]);
      q(`[data-log-upkeep-move="${g(1)}"] button`).click(); view.form().state.values.unit = ''; assert.equal(await view.form().go(), true); assert.deepEqual(last()[0].args.recurrence, {});
      await view.show(Object.assign(NONE(), { events: [event(1, { repeat: { type: 'WEEKLY', interval: 2, months: [], days: [], occurrences: null, weekdays: [1] }, start: '2026-01-05', due: '2026-01-05', skills: ['Elektriker'] })] })); assert.equal(q('[data-log-upkeep-skill]').textContent, t('logbook.upkeep.skill.of', { list: 'Elektriker' }), 'the competence is written, not only in a tip'); assert.ok(Array.from(view.el.querySelectorAll('.dm-nowrap')).some((x) => /^\d{4}-\d\d-\d\d$/.test(x.textContent || '')), 'the day is never broken'); assert.ok(!view.el.textContent.includes(t('logbook.upkeep.unread')) && q('[data-log-upkeep-state="overdue"]')); q(`[data-log-upkeep-move="${g(1)}"] button`).click(); assert.equal(view.form().state.values.unit, 'keep');
      assert.equal(q(`[data-log-upkeep-move="${g(1)}"]`).getAttribute('icon'), 'x', 'Avbryt has a cross');
      view.form().state.values.first = '2027-01-04'; assert.equal(await view.form().go(), true); assert.deepEqual([last()[0].args.start, 'recurrence' in last()[0].args], ['2027-01-04', false], 'the pattern stays');
      q(`[data-log-upkeep-move="${g(1)}"] button`).click(); Object.assign(view.form().state.values, { first: '2027-01-06', unit: 'week', every: '1' }); assert.equal(await view.form().go(), true); assert.deepEqual(last()[0].args.recurrence, { type: 'WEEKLY', interval: 1, weekdays: [3] }, 'by the week from the new day');
      q('[data-log-upkeep-warranty] button').click(); v = view.form().state.values; v.from = '2026-05-01'; picked = []; assert.equal(await view.form().go(), false); assert.equal(view.form().state.error, t('logbook.upkeep.err.pick')); picked = [h.walls[1]]; assert.equal(await view.form().go(), true); assert.equal(last()[0].args.pset, 'Pset_Warranty');
      assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]'))).length, 0, 'every button has a tip');
      await view.show(Object.assign(NONE(), { old: true })); assert.ok(!q('dm-button:not([data-log-upkeep-calendar])'), 'IFC2X3 is shown, not changed');
    } finally { view.destroy(); view.el.remove(); await due.keep(h.id, 'upkeep', []); await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('upkeep: the core makes the plan, its pattern, what was done and the warranty without errors, and they are read back', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const u = D.require('data/upkeep'); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops'); const h = await house();
    const make = async (steps) => { const cs = w.create(h.id); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } const res = await ops.previewChangeset(h.id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []); return res.bytes; };
    try {
      await D.require('data/python-bridge').bridge.start(); const read = await events.load(h.bytes);
      const steps = u.planSteps(read, [], { name: 'Rensa takbrunnar', kind: 'MAINTENANCE', first: '2026-05-31', every: '6', unit: 'month', organisation: 'Takfirman AB', skill: 'Takläggare' }, [h.walls[0]]); const at = D.require('data/log-steps').refsIn(steps);
      const done = D.require('data/log-steps').event({ schema: read.schema, parent: 'new-2', name: 'Rensa takbrunnar', kind: 'MAINTENANCE', day: '2026-06-02', elements: [h.walls[0]] }, at);
      const back = await events.load(await make([...steps, ...done, ...u.warrantySteps(read.schema, [h.walls[0]], '2026-05-01', 24)])); const rows = u.rowsOf(back, '2026-12-24');
      assert.deepEqual(rows.map((r) => [r.name, r.kind, r.first, r.due, r.last, r.state, r.actors, r.elements, r.times]), [['Rensa takbrunnar', 'MAINTENANCE', '2026-05-31', '2026-11-30', '2026-06-02', 'overdue', ['Takfirman AB'], [h.walls[0]], 1]]);
      assert.deepEqual(rows[0].skills, ['Takläggare']);
      // By the week, the day and the weekday of the month, written by the core and read back (P-2183).
      const paces = /** @type {any[][]} */ ([['week', '2026-12-28', 2, { type: 'WEEKLY', interval: 2, weekdays: [1] }], ['day', '2026-12-28', 10, { type: 'DAILY', interval: 10 }], ['weekday', '2027-01-04', 1, { type: 'MONTHLY_BY_POSITION', interval: 1, weekdays: [1], position: 1 }]]);
      for (const [unit, first, every, want] of paces) { const [r] = u.rowsOf(await events.load(await make(u.planSteps(read, [], { name: 'Prov', kind: 'MAINTENANCE', first, unit, every }, [h.walls[0]]))), '2026-12-24'); assert.equal(r.due, first); assert.deepEqual(Object.assign({}, r.repeat, want), r.repeat, String(unit)); }
      // A weekly one, as another program writes it, given another first day keeps its pattern in the file.
      const extra = [`#95001=IFCWORKSCHEDULE('${g(41)}',$,'Plan',$,$,'MAINTENANCE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`, `#95002=IFCTASK('${g(42)}',$,'Prova larmet',$,$,$,$,$,$,.F.,$,#95004,.MAINTENANCE.);`, '#95003=IFCRECURRENCEPATTERN(.WEEKLY.,$,(1),$,$,2,$,$);', "#95004=IFCTASKTIMERECURRING($,$,$,$,$,'2026-01-05T00:00:00','2026-01-05T23:59:59',$,$,$,$,$,$,$,$,$,$,$,$,$,#95003);", `#95005=IFCRELASSIGNSTOCONTROL('${g(45)}',$,$,$,(#95002),$,#95001);`];
      const w2 = await D.require('io/import').run(new File([new TextDecoder().decode(h.bytes).replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => extra.join('\n') + '\nENDSEC;' + gap + 'END-ISO')], 'vecka.ifc'), { format: 'model' }, null, 'Vecka');
      try { const file = (await D.require('data/model').original(w2.id)).bytes; const [week] = u.rowsOf(await events.load(file), '2026-12-24'); const cs = w.create(w2.id); for (const s of u.moveSteps(week, { first: '2027-01-04', unit: 'keep' })) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, JSON.stringify(out)); }
        const res = await ops.previewChangeset(w2.id, w.toWheel(cs)); const [moved] = u.rowsOf(await events.load(res.bytes), '2026-12-24'); assert.deepEqual([week.due, moved.first, moved.due, moved.repeat.weekdays, moved.repeat.interval], ['2026-01-05', '2027-01-04', '2027-01-04', [1], 2]); } finally { await D.require('data/datasets').remove(w2.id).catch(() => null); }
      assert.deepEqual(rows[0].repeat, { type: 'MONTHLY_BY_DAY_OF_MONTH', interval: 6, months: [], days: [31], occurrences: null });
    } finally { await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 240000);
})();
