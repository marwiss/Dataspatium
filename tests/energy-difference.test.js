// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the difference between measured and simulated energy (P-3339, analysis/energy-difference): a year by its own values or by the
 * months both have, the months left out and said, and the same in the building's logbook and by the command. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const B = { id: 1, guid: 'huset', name: 'Huset' };
  const series = (/** @type {string} */ origin, /** @type {any} */ o) => ({ id: 1, guid: 'h' + origin + (o.n || ''), name: 'Energi', on: o.on || [B], sources: [], series: [{ kind: o.kind || 'Heat', unit: o.unit || 'kWh', origin, finer: !!o.finer, values: o.years || [], months: o.months || [] }] });
  const months = (/** @type {number} */ year, /** @type {number[]} */ of, /** @type {number} */ value) => of.map((m) => ({ month: `${year}-${String(m).padStart(2, '0')}`, value })); const ALL = Array.from({ length: 12 }, (_x, i) => i + 1);

  test('energy difference: in kWh and per cent of the simulated, and a month missing on one side is out of the year and said (P-3339)', async (assert) => {
    await D.ensure(['analysera']); const { compare } = D.require('analysis/energy-difference'); const words = D.require('analysis/logbook-consumption');
    const [whole] = compare([series('MEASURED', { months: months(2025, ALL, 110) }), series('SIMULATED', { months: months(2025, ALL, 100) })]); assert.equal(whole.months.length, 12); assert.deepEqual(whole.months[0], { month: '2025-01', measured: 110, simulated: 100, difference: 10, percent: 10 });
    assert.deepEqual(whole.years, [{ year: 2025, by: 'month', counted: 12, left: [], measured: 1320, simulated: 1200, difference: 120, percent: 10 }]); assert.equal(words.leftText(whole.years[0]), '', 'nothing to say of a whole year');
    const [part] = compare([series('MEASURED', { months: months(2025, [1, 2, 3, 4], 90) }), series('SIMULATED', { months: months(2025, [2, 3, 4, 5], 100) })]); const y = part.years[0];
    assert.deepEqual([y.counted, y.measured, y.simulated, y.difference, y.percent, y.left], [3, 270, 300, -30, -10, [{ month: '2025-01', lacks: 'simulated' }, { month: '2025-05', lacks: 'measured' }]]); const said = words.leftText(y); assert.ok(said.includes(t('logbook.difference.counted', { year: '2025', n: 3 })) && said.includes('2025-01') && said.includes('2025-05'), said);
    const [years] = compare([series('MEASURED', { unit: 'GJ', years: [{ year: 2024, value: 3.6 }, { year: 2025, value: 7.2 }] }), series('SIMULATED', { years: [{ year: 2025, value: 1600 }, { year: 2026, value: 1600 }] })]);
    assert.deepEqual([years.years, years.alone], [[{ year: 2025, by: 'year', counted: 12, left: [], measured: 2000, simulated: 1600, difference: 400, percent: 25 }], [{ year: 2024, side: 'measured' }, { year: 2026, side: 'simulated' }]], 'giga joules in kWh'); assert.ok(words.aloneText(years.alone).includes('2024'));
    const [mixed] = compare([series('MEASURED', { years: [{ year: 2025, value: 900 }] }), series('SIMULATED', { months: months(2025, ALL, 100) })]); assert.deepEqual([mixed.years, mixed.months, mixed.alone], [[], [], [{ year: 2025, side: 'both' }]], 'a year is not set against months');
    const [twice] = compare([series('MEASURED', { months: months(2025, [1, 2], 90) }), series('MEASURED', { n: 2, months: months(2025, [1], 95) }), series('SIMULATED', { months: months(2025, [1, 2], 100) })]); assert.deepEqual([twice.months.map((m) => m.month), twice.years[0].left], [['2025-02'], [{ month: '2025-01', lacks: 'sure' }]], 'neither of two values is chosen');
    assert.equal(compare([series('MEASURED', { months: months(2025, [1], 5) }), series('SIMULATED', { months: months(2025, [1], 0) })])[0].months[0].percent, null, 'no per cent of nothing');
    const none = (/** @type {any[]} */ list) => assert.equal(compare(list).length, 0); const m = { months: months(2025, [1], 5) }; none([series('MEASURED', m)]); none([series('MEASURED', m), series('PREDICTED', m)]); none([series('MEASURED', m), series('SIMULATED', Object.assign({ kind: 'Electricity' }, m))]); none([series('MEASURED', m), series('SIMULATED', Object.assign({ on: [{ id: 2, guid: 'mataren', name: 'Mätaren' }] }, m))]); none(['MEASURED', 'SIMULATED'].map((o) => series(o, { kind: 'Water', unit: 'm3', months: m.months })));
    return 'ok';
  }, 60000);

  test('energy difference: the logbook shows it from the model\'s own series, and the command gives the same (P-3339)', async (assert) => {
    await D.ensure(['ai', 'analysera', 'import', 'draw'].filter((x) => !D.groups || D.groups.has(x))); const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const building = /^#(\d+)\s*=\s*IFCBUILDING\(/m.exec(plain)[1]; const g = (/** @type {number} */ n) => '0Dif' + String(n).padStart(18, '0');
    const lines = (/** @type {number} */ at, /** @type {string} */ origin, /** @type {Array<[string, number]>} */ rows) => [`#${at}=IFCPERFORMANCEHISTORY('${g(at)}',$,'${origin}',$,$,$,'OPERATION',$);`, `#${at + 1}=IFCRELASSIGNSTOCONTROL('${g(at + 1)}',$,$,$,(#${building}),$,#${at});`, `#${at + 2}=IFCRELDEFINESBYPROPERTIES('${g(at + 2)}',$,$,$,(#${at}),#${at + 3});`, `#${at + 3}=IFCPROPERTYSET('${g(at + 3)}',$,'Pset_UtilityConsumptionPHistory',$,(#${at + 4}));`,
      `#${at + 4}=IFCPROPERTYREFERENCEVALUE('Heat',$,$,#${at + 5});`, `#${at + 5}=IFCIRREGULARTIMESERIES('Heat',$,'2025-01-01T00:00:00','2025-04-30T23:59:59',.DISCRETE.,.${origin}.,$,#${at + 6},(${rows.map((_x, i) => '#' + (at + 10 + i)).join()}));`, `#${at + 6}=IFCSIUNIT(*,.ENERGYUNIT.,.GIGA.,.JOULE.);`, ...rows.map(([day, v], i) => `#${at + 10 + i}=IFCIRREGULARTIMESERIESVALUE('${day}T23:59:59',(IFCENERGYMEASURE(${v.toFixed(2)})));`)];
    const text = plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => [...lines(93000, 'MEASURED', [['2025-01-31', 7.2], ['2025-02-28', 3.6], ['2025-03-31', 3.6]]), ...lines(94000, 'SIMULATED', [['2025-01-31', 3.6], ['2025-02-28', 3.6], ['2025-04-30', 3.6]])].join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    const load = (/** @type {string} */ body, /** @type {string} */ name) => D.require('io/import').run(new File([body], name + '.ifc'), { format: 'model' }, null, name); const ds = await load(text, 'Energihuset'); const bare = await load(plain, 'Utan'); const view = D.require('ui/bearbeta/log-consumption').create({ datasetId: () => ds.id }); view.el.style.width = '600px'; document.body.append(view.el); const $ = (/** @type {string} */ sel) => /** @type {any} */ (view.el.querySelector(sel));
    try {
      await view.show(await D.require('data/log-events').load(new TextEncoder().encode(text))); const year = $('[data-log-difference="Heat"] [data-log-difference-year="1"] tbody'); assert.ok(year, view.el.textContent); const f = D.require('ui/i18n').formatNumber;
      assert.deepEqual(Array.from(year.querySelectorAll('th, td')).map((x) => x.textContent), ['2025', f(3000), f(2000), '+' + f(1000), '+' + f(50)]); const left = $('[data-log-difference-left]').textContent; assert.ok(left.includes('2025-03') && left.includes('2025-04'), left); assert.ok($('[data-log-difference-month="2"]'), 'the two months both have');
      const commands = D.require('data/commands'); const got = await commands.run('analysis.energy_difference', { dataset: ds.id }); assert.ok(got.ok, got.error); assert.deepEqual(got.result.rows.map((/** @type {any[]} */ r) => r.slice(2)), [['2025', 3000, 2000, 1000, 50, 2], ['2025-01', 2000, 1000, 1000, 100, 1], ['2025-02', 1000, 1000, 0, 0, 1]], JSON.stringify(got.result)); assert.equal(got.result.untried.length, 1);
      const none = await commands.run('analysis.energy_difference', { dataset: bare.id }); assert.ok(none.ok && none.result.status === 'untried', JSON.stringify(none));
    } finally { view.destroy(); view.el.remove(); for (const x of [ds, bare]) await D.require('data/datasets').remove(x.id).catch(() => null); }
    return 'ok';
  }, 120000);
})();
