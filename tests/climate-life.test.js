// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The climate impact of the building's whole life as a basis (P-1091, analysis/climate-life): each module on its own, what is missing never
 * taken for nothing, replacements in whole and decimal numbers, D beside the sum, and the view in the climate tool. The roofing
 * felt is a published example with its source; every other value here is made up; nothing is fetched, and Python is not started.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');
  const load = () => D.ensure(['analysera'], () => D.require('analysis/climate-life'));
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
  const KEYS = ['klimat:databas', 'klimat:resurser', 'klimat:kategorier', 'klimat:epd', 'klimat:byggplats', 'klimat:livscykel', 'klimat:livscykel:material', 'klimat:tidigare', 'analysis.energyNumber'];
  const row = (id, key, category, rule, mass, gwp) => ({ id, key, label: key, category, rule, volume: null, area: null, mass, resource: null, gwp, specific: null, epd: null, epdReason: '' });
  const ROWS = [row(1, 'm:betong', 'barande', 'frame', 1000, { a1a3: 100, a4: 10, a5: 5, total: 115 }), row(2, 'm:gips', 'inner', 'partition', 100, { a1a3: 20, a4: 2, a5: 1, total: 23 }),
    row(3, 'm:ror', 'ingar_inte', 'services', null, null), row(4, 'm:trä', 'ingar_inte', 'furnishing', 50, { a1a3: 5, a4: 0, a5: 0, total: 5 }), row(5, 'm:x', 'oklar', 'proxy', 50, { a1a3: 5, a4: 0, a5: 0, total: 5 })];
  const GIPS = { source: 'EPD-GIPS', kind: 'epd', unitId: 'kg', indicator: 'GWP-GHG', values: { c1: 0.01, c2: 0.02, c3: 0, c4: 0.03, d1: -0.1 } };

  test('climate life: each module on its own, the missing ones said, and D beside the sum', async (assert) => {
    const life = await load();
    const db = { version: '1', energy: [{ id: '8', name: 'El, prov', unit: 'kWh', value: 0.04, per: null }], resources: [] };
    const count = (more = {}) => { const o = Object.assign({ entries: { 'm:gips': GIPS }, choice: {}, siteEnergy: { rows: [], total: 0, counted: 0 }, lives: new Map([[2, 20]]), area: 100 }, more);
      return life.build({ rows: o.rows || ROWS, given: o.given, lives: o.lives, entries: Object.fromEntries(Object.entries(o.entries).map(([k, v]) => [k, life.cleanEntry(v)])), choice: life.cleanChoice(o.choice), siteEnergy: o.siteEnergy, area: o.area, db }); };
    const at = (d, id) => d.modules.find((m) => m.id === id);
    let d = count();
    assert.deepEqual([d.rows, at(d, 'a1a3').value, at(d, 'a1a3').rows, at(d, 'a1a3').status, d.undecided], [3, 120, 2, 'part', 1], 'the services belong to the building and lack a value; the furniture and what the rules cannot tell are out');
    assert.deepEqual(['b1', 'b2', 'b3', 'b6', 'd2'].map((id) => [at(d, id).value, at(d, id).status]), Array(5).fill([null, 'missing']), 'missing is no zero');
    assert.deepEqual([at(d, 'c1').value, at(d, 'c3').value, at(d, 'c4').value], [1, 0, 3]);
    assert.ok(near(at(d, 'b4').value, 2 * (23 + 6)) && at(d, 'b4').status === 'part' && d.noLife === 2 && d.noEnd === 0, 'replaced after 20 and 40 years, with the end of life of the old: ' + at(d, 'b4').value);
    assert.ok(near(at(d, 'd1').value, -30), 'what is replaced is recovered too'); assert.ok(near(d.total.value, 120 + 12 + 6 + 58 + 6) && !d.total.whole, 'D is not in the sum: ' + d.total.value);
    assert.ok(near(d.groups.find((g) => g.group === 'A4–A5').perArea, 0.18));
    d = count({ choice: { count: 'decimal' } }); assert.ok(near(at(d, 'b4').value, 1.5 * 29) && near(at(d, 'd1').value, -25), 'decimals');
    assert.deepEqual([life.times(50, 'whole'), life.times(50, 'decimal'), life.times(60, 'decimal'), life.times(25, 'whole')], [0, 0, 0, 1], 'nothing is replaced at the very end');
    d = count({ entries: { 'm:gips': Object.assign({}, GIPS, { life: 30 }) } }); assert.ok(near(at(d, 'b4').value, 29), 'the product\'s own life goes before the element\'s');
    d = count({ entries: { 'm:gips': Object.assign({}, GIPS, { values: { c1: 0.01 } }) } }); assert.ok(near(at(d, 'b4').value, 2 * 24) && d.noEnd === 1, 'and it is said that the end of life lacks');
    // A value of the person's own for the making counts where the database has none, and only there (P-1420).
    const PIPE = { source: 'Provschablon', kind: 'default', unitId: 'kg', indicator: 'GWP-GHG', life: 25, values: { a1a3: 2, a4: 0.1, c1: 0, c2: 0, c3: 0, c4: 0 } }; const piped = (o) => count({ rows: ROWS.map((r) => (r.id === 3 ? row(3, 'm:ror', 'ingar_inte', 'services', 10, null) : r)), entries: { 'm:gips': GIPS, 'm:ror': Object.assign({}, PIPE, o) } });
    d = piped({}); assert.deepEqual([at(d, 'a1a3').value, at(d, 'a1a3').status, at(d, 'a1a3').kinds, at(d, 'a4').value, at(d, 'a5').rows], [140, 'whole', { generic: 2, default: 1 }, 13, 2]); assert.ok(near(at(d, 'b4').value, 58 + 21), 'and in its replacement: ' + at(d, 'b4').value);
    d = piped({ source: '' }); assert.deepEqual([at(d, 'a1a3').value, d.reasons.get('m:ror')], [120, 'source']);
    d = count({ entries: { 'm:gips': Object.assign({}, GIPS, { values: Object.assign({ a1a3: 9 }, GIPS.values) }) } }); assert.equal(at(d, 'a1a3').value, 120, 'the database goes first');
    d = count({ given: [{ name: 'Dörr', life: 30, source: 'Tillverkaren', n: 2 }, { name: 'Vägg', life: 40, source: '', n: 1 }] }); const lived = JSON.stringify(life.table(d, db, {}, []).rows); assert.ok(lived.includes('Tillverkaren') && lived.includes(D.t('climate.life.nosource')) && life.open(d).some((x) => x.id === 'lifesource'), lived);
    // What does not count, and why.
    const why = (patch) => { const x = count({ entries: { 'm:gips': Object.assign({}, GIPS, patch) } }); return [x.reasons.get('m:gips') || '', at(x, 'c4').value]; };
    assert.deepEqual([why({ source: '' }), why({ indicator: '' }), why({ indicator: 'GWP-total' }), why({ indicator: 'GWP-total', noBio: true }), why({ unitId: 'm3' })], [['source', null], ['indicator', null], ['uptake', null], ['', 3], ['unit', null]]);
    // The energy, and a figure for the whole building instead of the materials'.
    d = count({ choice: { energy: [{ resource: '8', kwh: 10000 }, { out: true, name: 'Sol', kwh: 2000, factor: 0.04, source: 'Provkälla' }, { name: 'Värme', kwh: 5, factor: 1 }], own: [{ module: 'c1', amount: 2, per: 'm2', kind: 'default', source: 'Provtabell' }, { module: 'b1', amount: 5, per: 'all' }] }, siteEnergy: { rows: [{}], total: 40, counted: 1 } });
    assert.deepEqual([at(d, 'b6').value, at(d, 'b6').status, at(d, 'd2').value, d.energy[2].reason], [20000, 'part', -4000, 'source'], '50 years; a value without a source is not counted');
    assert.deepEqual([at(d, 'c1').value, at(d, 'c1').status, at(d, 'b1').value, d.own[1].reason, at(d, 'a5').value], [200, 'whole', null, 'source', 46]);
    // The energy the tool Energi has: always as it stands there, and nothing counted without a value per kWh.
    const told = life.build({ rows: [], lives: new Map(), entries: {}, choice: life.cleanChoice({ energy: [{ carrier: 'heat', resource: '8', kwh: 1 }, { carrier: 'el', out: true }, { carrier: 'bio', resource: '8' }] }), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 100, db, told: { heat: 5000, el: 900 } });
    assert.deepEqual([at(told, 'b6').value, at(told, 'b6').status, told.energy.map((e) => [e.kwh, e.reason, e.out])], [5000 * 0.04 * 50, 'part', [[5000, '', false], [900, 'factor', false], [null, 'amount', false]]]);
    assert.equal(count({ area: null, choice: { own: [{ module: 'c1', amount: 2, per: 'm2', source: 'Provtabell' }] } }).own[0].reason, 'area');
    const table = life.table(d, db, { 'm:gips': life.cleanEntry(GIPS) }, [{ key: 'm:gips', label: 'Gips' }]);
    assert.ok(table.rows.every((r) => r.length === table.columns.length) && !/climate\.|impact\.|undefined|NaN/.test(JSON.stringify(table)), JSON.stringify(table));
    assert.ok(table.rows.some((r) => String(r[4]).includes('Provtabell')) && table.rows.some((r) => String(r[4]).includes('EPD-GIPS')), 'the sources follow');
    return 'ok';
  });

  test('climate life: the model\'s own declarations of the later phases, before the material\'s (P-1173)', async (assert) => {
    const life = await load(); const impact = D.require('analysis/element-impact');
    const p = (namn, varde, kalla = 'objekt') => ({ uppsattning: impact.INDICATORS, namn, varde, tal: typeof varde === 'number' ? varde : null, enhet: null, kalla });
    const got = impact.phasesOf([p('LifeCyclePhase', 'DISPOSAL'), p('ClimateChangePerUnit', 0.02), p('LifeCyclePhase', 'RECOVERY'), p('ClimateChangePerUnit', -0.5), p('Unit', 'kg', 'typ'), p('FunctionalUnitReference', 'EPD-T', 'typ')]).map((x) => impact.epdOf(x));
    assert.deepEqual(got.map((e) => [e.phase, e.perUnit, e.unitId, e.source]), [['DISPOSAL', 0.02, 'kg', 'EPD-T'], ['RECOVERY', -0.5, 'kg', 'EPD-T']], 'a value per phase, the type filling in');
    assert.equal(impact.phasesOf([]).length, 0);
    const epd = (module, phase, perUnit, unitId = 'kg') => ({ module, phase, perUnit, unitId, unit: unitId, source: 'EPD-M', key: 'e:' + phase });
    const count = (entries, rows = ROWS) => life.build({ rows, lives: new Map([[2, 20]]), entries: Object.fromEntries(Object.entries(Object.assign({ 'm:gips': GIPS }, entries)).map(([k, v]) => [k, life.cleanEntry(v)])), choice: life.cleanChoice({}), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 100, db: { version: '1', energy: [], resources: [] },
      model: new Map([[2, [epd('c4', 'DISPOSAL', 0.5), epd('d1', 'RECOVERY', -1, 'm3')]], [4, [epd('c4', 'DISPOSAL', 9)]]]) });
    const at = (d, id) => d.modules.find((m) => m.id === id).value;
    let d = count({}); assert.deepEqual([d.inModel.map((g) => [g.module, g.elements, g.reason]), at(d, 'c4')], [[['c4', 1, 'indicator'], ['d1', 1, 'indicator']], 3], 'until the person says what it measures the material\'s stands');
    const said = { 'e:DISPOSAL': { indicator: 'GWP-fossil' }, 'e:RECOVERY': { indicator: 'GWP-fossil' } }; d = count(said);
    assert.deepEqual([at(d, 'c4'), at(d, 'd1'), d.inModel.map((g) => g.reason)], [50, -30, ['', 'unit']], 'the element\'s own first; a unit it has no quantity in does not count');
    assert.ok(near(at(d, 'b4'), 2 * (23 + 1 + 2 + 0 + 50)), 'and in the replacements: ' + at(d, 'b4'));
    assert.deepEqual(count({ 'e:DISPOSAL': { indicator: 'GWP-total' } }).inModel[0].reason, 'uptake');
    // An element with several materials: the value is for the whole of it, once, whatever the unit.
    const layered = (unitId, more = {}) => { const rows = [Object.assign(row(9, 'm:a', 'inner', 'partition', 30, null), { area: 4 }), Object.assign(row(9, 'm:b', 'inner', 'partition', 10, null), { area: 4 }, more)];
      const x = life.build({ rows, lives: new Map(), entries: { 'e:DISPOSAL': life.cleanEntry({ indicator: 'GWP-fossil' }) }, choice: life.cleanChoice({}), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 100, db: { version: '1', energy: [], resources: [] }, model: new Map([[9, [epd('c4', 'DISPOSAL', 2, unitId)]]]) });
      return [at(x, 'c4'), x.inModel[0].elements, x.inModel[0].reason]; };
    assert.deepEqual([layered('kg'), layered('m2'), layered('st'), layered('kg', { mass: null }), layered('m2', { mass: null })], [[80, 1, ''], [8, 1, ''], [2, 1, ''], [null, 1, 'unit'], [8, 1, '']]);
    const both = (() => { const rows = [row(9, 'm:gips', 'inner', 'partition', 30, null), row(9, 'm:b', 'inner', 'partition', 10, null)]; return life.build({ rows, lives: new Map(), entries: { 'm:gips': life.cleanEntry(GIPS), 'e:DISPOSAL': life.cleanEntry({ indicator: 'GWP-fossil' }) }, choice: life.cleanChoice({}), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 100, db: { version: '1', energy: [], resources: [] }, model: new Map([[9, [epd('c4', 'DISPOSAL', 2)]]]) }); })();
    assert.ok(near(at(both, 'c4'), 30 * 0.03 + 10 * 2) && both.inModel[0].several === 1, 'what the person gives for one of several materials goes first: ' + at(both, 'c4'));
    const table = life.table(d, { version: '1', energy: [] }, {}, []); assert.ok(table.rows.some((r) => String(r[1]).includes('EPD-M')) && !/climate\.|impact\.|undefined|NaN/.test(JSON.stringify(table)), JSON.stringify(table));
    return 'ok';
  });

  test('climate life: the declarations of several phases out of a file, A1–A3 still the production\'s (P-1173)', async (assert) => {
    const life = await load(); const m = D.require('tests/fixtures/small-ifc').start({ name: 'skeden.ifc' }); let id = '';
    const wall = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place()},$,$,.STANDARD.)`); const typed = m.add(`IFCWALL('${m.G()}',$,'Av typ',$,$,#${m.place(5)},$,$,.STANDARD.)`); m.contain(m.storeys[0], [wall, typed]);
    // The same on a type (P-1233): every one of its sets with the name.
    const set = (phase, value) => m.add(`IFCPROPERTYSET('${m.G()}',$,'Pset_EnvironmentalImpactIndicators',$,${m.list([['FunctionalUnitReference', "IFCLABEL('EPD-TYP')"], ['Unit', "IFCTEXT('m2')"], ['LifeCyclePhase', `IFCLABEL('${phase}')`], ['ClimateChangePerUnit', `IFCMASSMEASURE(${value})`]].map(([n, v]) => m.add(`IFCPROPERTYSINGLEVALUE('${n}',$,${v},$)`)))})`);
    const type = m.add(`IFCWALLTYPE('${m.G()}',$,'VT',$,$,${m.list([set('PRODUCTION', '5.'), set('DISPOSAL', '0.7'), set('WASTE', '0.4')])},$,$,$,.STANDARD.)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${typed}),#${type})`);
    for (const [phase, value] of [['DISPOSAL', '0.02'], ['PRODUCTION', '0.3'], ['RECOVERY', '-0.1'], ['GROWTH', '1.']]) m.properties([wall], 'Pset_EnvironmentalImpactIndicators', { FunctionalUnitReference: "IFCLABEL('EPD-V')", Unit: "IFCTEXT('kg')", LifeCyclePhase: `IFCLABEL('${phase}')`, ClimateChangePerUnit: `IFCMASSMEASURE(${value})` });
    try {
      id = (await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Skeden')).id;
      const got = await life.modelOf(id); assert.deepEqual(Array.from(got.values()).map((list) => list.map((e) => [e.module, e.perUnit, e.unitId, e.source])), [[['c4', 0.02, 'kg', 'EPD-V'], ['d1', -0.1, 'kg', 'EPD-V']], [['c4', 0.7, 'm2', 'EPD-TYP'], ['c3', 0.4, 'm2', 'EPD-TYP']]]);
      const one = Array.from((await D.require('analysis/climate-declaration').modelEpds(id)).values()); assert.deepEqual(one.map((e) => [e.phase, e.perUnit]), [['PRODUCTION', 0.3], ['PRODUCTION', 5]], 'whatever order the file has');
    } finally { if (id) await D.require('data/datasets').remove(id); }
    return 'ok';
  });

  test('climate life: the basis as a document, with every value\'s source and what is missing (P-1172)', async (assert) => {
    const life = await load(); const report = D.require('docgen/climate-life-report'); const db = { version: '1', energy: [{ id: '8', name: 'El, prov', unit: 'kWh', value: 0.04, per: null }], resources: [] };
    const entries = { 'm:gips': life.cleanEntry(GIPS) }; const materials = [{ key: 'm:gips', label: 'Gips | <b>13</b>' }];
    const choice = life.cleanChoice({ energy: [{ carrier: 'heat', resource: '8' }], own: [{ module: 'c1', amount: 2, per: 'm2', kind: 'default', source: 'Provtabell' }] });
    const o = { name: 'Kvarnen', db, entries, materials, d: life.build({ rows: ROWS, lives: new Map([[2, 20]]), entries, choice, siteEnergy: { rows: [], total: 0, counted: 0 }, area: 100, db, told: { heat: 5000 } }) };
    const text = report.text(o); const plain = text.replace(/\\/g, '');
    assert.ok(!/climate\.|impact\.|energy\.n|undefined|NaN|\[object/.test(plain), plain); assert.ok(report.title(o).includes('Kvarnen') && text.includes('Gips \\| ') && !(await (await report.toBlob(o, 'html')).text()).includes('<b>13'), 'and what the file says is escaped');
    for (const s of [D.t('climate.life.about'), 'EPD-GIPS', 'Provtabell', '2026/52', D.t('climate.life.energy.from'), D.t('climate.life.report.d1')].concat(life.open(o.d).map((x) => x.text))) assert.ok(plain.includes(s), 'in the report: ' + s);
    for (const m of life.MODULES) assert.ok(plain.includes(`| ${life.nameOf(m.id)} |`), m.id);
    assert.ok(new RegExp(`\\| ${life.nameOf('b1')} \\| – \\| – \\| ${D.t('climate.life.status.missing')} \\|`).test(plain), 'missing is no zero');
    for (const [format, head] of [['html', '<!doctype'], ['docx', 'PK'], ['pdf', '%PDF']]) assert.ok((await (await report.toBlob(o, format)).slice(0, 9).text()).startsWith(head), format);
    return 'ok';
  });

  // BUILD report 2023:23 "Climate impact from new modules" (Aalborg University), figure 11: two layers of roofing felt, both replaced twice in
  // 50 years, against laying a new top layer on the old ones. The report gives the changes; the values per m² are those of the Danish
  // building regulations BR18, annex 2, table 7 (bekendtgørelse 271/2025), products #D1502 and #D1503, in GWP-total.
  test('climate life: the replacements answer to a published example, BUILD 2023:23', async (assert) => {
    const life = await load();
    const felt = (id, key, a1a3) => Object.assign(row(id, key, 'skarm', 'roof', null, { a1a3, a4: 0, a5: 0, total: a1a3 }), { area: 1 });
    const values = (c3, c4, d1) => ({ source: 'BR18 bilag 2, tabell 7', kind: 'default', unitId: 'm2', indicator: 'GWP-total', noBio: true, values: { c1: 0, c2: 0, c3, c4, d1 } });
    const count = (rows, lives, entries) => { const d = life.build({ rows, lives: new Map(lives), entries: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, life.cleanEntry(v)])), choice: life.cleanChoice({}), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 1, db: { energy: [], resources: [] } }); return (id) => d.modules.find((m) => m.id === id).value; };
    const whole = count([felt(1, 'm:top', 3.157), felt(2, 'm:under', 2.42)], [[1, 20], [2, 20]], { 'm:top': values(14.52, 0.04807, -0.7605), 'm:under': values(8.019, 0.03509, -0.4725) });
    assert.ok(near(whole('b4'), 2 * (3.157 + 14.52 + 0.04807 + 2.42 + 8.019 + 0.03509)), 'the new and the end of the old, twice: ' + whole('b4'));
    const less = (1 - (2 * 3.157) / whole('b4')) * 100; assert.ok(less > 87.5 && less < 89.5, 'the report: B4 falls by 88 %; here ' + less);
    const more = ((3 * 14.52 + 8.019) / whole('c3') - 1) * 100; assert.ok(more > 125 && more < 130, 'the report: C3 rises by more than 125 %; here ' + more);
    assert.ok(near(whole('d1'), 3 * -(0.7605 + 0.4725)), 'recovered three times');
    return `${less.toFixed(1)} %, ${more.toFixed(1)} %`;
  });

  test('climate life: a country\'s limits count only what its act counts, and are not said to be met while anything is missing (P-1628)', async (assert) => {
    const life = await load(); const limits = D.require('analysis/climate-limits'); const v = (id) => D.require('data/rulesets').valuesOf(id); const db = { version: '1', energy: [], resources: [] };
    const o = (more = {}) => Object.assign({ rows: ROWS, elements: [], lives: new Map([[2, 20]]), entries: { 'm:gips': life.cleanEntry(GIPS) }, choice: life.cleanChoice({}), siteEnergy: { rows: [1], total: 1000, counted: 1 }, area: 100, db }, more);
    const line = (r, id = 'life') => r.lines.find((x) => x.id === id);
    const DK = v('dk-climate-br18-2025'); let r = limits.judge(o(), DK, { uses: [{ kind: 'house', area: 0.5 }] });
    assert.deepEqual([line(r).value, line(r).limit, line(r).state], [6.8, 6.7, 'over'], 'a replacement is the product and its waste, without transport and site: (120 + 2 × 23 + 3) / 0.5 / 50, by one decimal');
    r = limits.judge(o(), DK, { uses: [{ kind: 'flats', area: 0.5 }] }); assert.deepEqual([line(r).state, line(r).lacks, line(r).undecided], ['open', ['a1a3', 'b4', 'b6', 'c3', 'c4'], 1], 'not over, and not said to be within');
    assert.deepEqual([line(r, 'site').modules, line(r, 'site').limit, line(r, 'site').state], [['a4', 'a5'], 1.5, 'over'], 'the site by itself, with its energy');
    const NO = v('no-climate-tek17-2027'); const whole = { rows: ROWS.slice(0, 4), elements: ROWS.map((x) => ({ id: x.id, rule: x.rule, parent: null })), lives: new Map([[1, 60], [2, 20]]), choice: life.cleanChoice({ own: [{ module: 'b2', amount: 1, per: 'm2', kind: 'default', source: 'Provtabell' }] }) };
    r = limits.judge(o(whole), NO, { uses: [{ kind: 'school', area: 1 }] }); assert.deepEqual([line(r).value, line(r).state, line(r).lacks], [296, 'within', []], 'the services and the site\'s energy are not counted: 120 + 12 + 6 + 58 + 100');
    assert.equal(line(limits.judge(o(whole), NO, { uses: [{ kind: 'small', area: 1 }] })).state, 'over'); assert.equal(line(limits.judge(o(whole), NO, { uses: [{ kind: 'small', area: null }] })).value, 2.96, 'the model\'s area where the act counts by it');
    assert.deepEqual(Array.from(limits.leftOut([{ id: 1, rule: 'footing', parent: null }, { id: 2, rule: 'part', parent: 1 }, { id: 3, rule: 'floor', parent: null }], NO.skip)), [1, 2], 'and its parts');
    const FI = v('fi-climate-vna2026-2-2026'); assert.equal(line(limits.judge(o(), FI, { uses: [{ kind: 'flats', area: null }] })).state, 'area', 'the heated net area is not the gross area'); assert.equal(limits.judge(o(), FI, { uses: [{ kind: 'house', area: 1 }] }), null, 'another country\'s category is none here');
    // Several uses (P-1667): one limit weighted by area in Norway, each its own in Finland, by the storeys it has.
    r = limits.judge(o(whole), NO, { uses: [{ kind: 'school', area: 1 }, { kind: 'small', area: 2 }] }); assert.deepEqual([r.lines.length, line(r).limit, line(r).value.toFixed(2), line(r).state], [1, 270, '98.67', 'within'], '(370 + 2 × 220) / 3');
    assert.equal(line(limits.judge(o(whole), NO, { uses: [{ kind: 'school', area: 1 }, { kind: 'small', area: null }] })).state, 'area', 'every use needs its area');
    const floors = o({ rows: ROWS.slice(0, 2).map((x, i) => Object.assign({}, x, { vaning: 'Plan ' + (i + 1) })), lives: new Map([[1, 60], [2, 20]]), choice: life.cleanChoice({ energy: [{ name: 'El', kwh: 1000, factor: 0.04, source: 'Prov' }] }) }); const two = [{ kind: 'trade', area: 1 }, { kind: 'flats', area: 3 }];
    r = limits.judge(floors, FI, { uses: two, storeys: { 'Plan 1': 'trade', 'Plan 2': 'flats' } }); assert.deepEqual(r.lines.map((x) => [x.kind, x.value, x.limit, x.state, x.spread]), [['trade', 17.3, 22, 'open', false], ['flats', 15.6, 16, 'within', false]], 'the shop: (115 + (2000 + 1000) / 4) / 50; the flats: (87 + 2250) / 3 / 50');
    assert.deepEqual(r.lines[0].lacks, ['c1', 'c2', 'c3', 'c4'], 'what the shop\'s storey lacks is not the flats\' lack'); assert.deepEqual(r.lines[1].lacks, []);
    r = limits.judge(floors, FI, { uses: two, storeys: { 'Plan 1': 'trade', 'Plan 2': 'sport' } }); assert.ok(r.lines.every((x) => x.spread && x.state === 'open') && limits.verdict(r.lines[0]).includes(D.t('climate.limit.spread')), 'a storey without a use settles nothing');
    assert.deepEqual(life.cleanChoice({ limit: { uses: [{ kind: 'trade', area: -1 }], storeys: { 'Plan 1': '' } } }).limit, { uses: [{ kind: 'trade', area: null }], storeys: {} });
    assert.deepEqual([FI.limits.flats, FI.limits.store, v('fi-climate-vna2026-2-2029').limits.flats, v('fi-climate-vna2026-2-2029').limits.hospital], [16, 24, 12, 28]);
    const country = D.require('data/country'); const before = country.choice(); const at = (day) => { const c = limits.current(day); return c && [c.set.id, c.from]; };
    try {
      await country.set('SE'); assert.equal(at('2026-12-23'), null, 'Sweden has none');
      await country.set('NO'); assert.deepEqual([at('2026-12-23'), at('2027-01-01')], [['no-climate-tek17-2027', '2027-01-01'], ['no-climate-tek17-2027', '']]);
      await country.set('FI'); assert.deepEqual([at('2026-12-23'), at('2029-01-01')], [['fi-climate-vna2026-2-2026', ''], ['fi-climate-vna2026-2-2029', '']]);
      for (const code of ['NO', 'DK', 'FI']) { await country.set(code); const c = limits.current(); for (const kind of Object.keys(c.values.limits)) { const d = Object.assign(life.build(o()), { limit: limits.lines(c, limits.judge(o(), c.values, { uses: [{ kind, area: 10 }] })) }); const rows = life.table(d, db, {}, []).rows; assert.ok(rows.every((x) => x.length === 5) && !/climate\.|undefined|NaN/.test(JSON.stringify(rows)) && rows.some((x) => x[1] === limits.heading(c)), code + ' ' + kind); } }
    } finally { await country.set(before); }
  });

  test('climate life: the view in the climate tool, from a material\'s values to the energy in use', async (assert) => {
    const life = await load(); const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets'); const klimatdb = D.require('api/klimatdatabas'); const country = D.require('data/country'); const before = country.choice(); const made = []; const saved = {};
    for (const k of KEYS) { saved[k] = await idb.getSetting(k, null); await idb.deleteSetting(k); }
    // A modal dialog that a test before this left open would keep the focus from the page.
    for (const x of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (x).close();
    let late = () => {};
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const res = (id, name, density, a) => ({ id, name, nameEn: name, synonyms: '', unit: 'kg', density, areal: null, waste: 1.05, category: 'Prov', group: '1', a1a3: { typical: a, conservative: a }, a4: 0.01, a5: 0.01, transport: [] });
      await klimatdb.store({ version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [res('1', 'Betong, prov', 2400, 0.1), res('2', 'Mineralull, prov', 20, 1.2), res('3', 'Tegel, prov', 1700, 0.25), res('4', 'Gips, prov', 700, 0.25), res('5', 'Träreglar, prov', 450, 0.07), res('6', 'Cellplast, prov', 20, 3)],
        energy: [{ id: '8', name: 'Fjärrvärme, prov', nameEn: '', unit: 'kWh', value: 0.06, per: null }] });
      // The house with a declaration of the disposal on its roof.
      const P = (id, name, value) => `#${id}=IFCPROPERTYSINGLEVALUE('${name}',$,${value},$);`;
      const text = D.require('tests/fixtures/drawing-house').ifcText({}).replace(/ENDSEC;(\s*END-ISO)/, [P(901, 'FunctionalUnitReference', "IFCLABEL('EPD-TAK')"), P(902, 'Unit', "IFCTEXT('m3')"), P(903, 'LifeCyclePhase', "IFCLABEL('DISPOSAL')"), P(904, 'ClimateChangePerUnit', 'IFCMASSMEASURE(12.)'),
        "#905=IFCPROPERTYSET('0Ritningar000000000905',$,'Pset_EnvironmentalImpactIndicators',$,(#901,#902,#903,#904));", "#906=IFCRELDEFINESBYPROPERTIES('0Ritningar000000000906',$,$,$,(#258),#905);", 'ENDSEC;$1'].join('\n'));
      const ds = await D.require('io/import').run(new File([text], 'liv.ifc'), { format: 'model' }, null, 'Kvarnen A-modell'); made.push(ds.id);
      await D.require('analysis/climate-declaration').setSite(ds.id, { area: 80, areaFrom: 'person' }); const energy = D.require('analysis/energy-number'); await energy.keep(ds.id, { energy: { heat: '3 000', el: '' } });
      const shell = await D.require('app').start(root); await f.waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
      const at = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (el) => (el.querySelector('button') || el).click();
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const pick = async (sel, v) => set(await f.waitFor(() => at(sel), 20000, sel), v);
      const module = (id, status) => f.waitFor(() => { const m = at(`[data-life-module="${id}"]`); return m && m.dataset.status === status ? m : null; }, 20000, id + ' ' + status);
      // Every choice draws the result anew, so what is read is waited for; a value is NaN while the table is away.
      const there = (sel) => f.waitFor(() => at(sel), 20000, sel); const val = (id) => { const m = at(`[data-life-module="${id}"]`); return m && m.dataset.value !== '' ? Number(m.dataset.value) : NaN; };
      await f.waitFor(() => at('[data-climate-result="summary"]'), 60000, 'the summary');
      await pick('[data-climate-view]', 'life');
      await f.waitFor(() => at('[data-life-module="a1a3"]'), 60000, 'the modules'); assert.ok(Number(at('[data-life-module="a1a3"]').dataset.value) > 0, 'the declaration\'s A1–A3');
      assert.ok(at('[data-life-module="c3"]').dataset.status === 'missing' && at('[data-life-module="c3"]').dataset.value === '' && at('[data-life-open="missing"]').textContent.includes('C3'), 'no value of the app\'s own');
      const table = at('[data-life-table]').getBoundingClientRect(); assert.ok(table.right <= at('[data-life-table]').closest('.dm-card').getBoundingClientRect().right, 'the table stays in its card');
      const narrow = at('[data-life-table]').closest('.dm-card'); narrow.style.width = '330px'; assert.ok(narrow.scrollWidth <= narrow.clientWidth + 1, `nor does it widen a narrow card: ${narrow.scrollWidth} of ${narrow.clientWidth}`); narrow.style.width = '';
      // The model's own declaration of the roof.
      const roof = await f.waitFor(() => at('[data-life-model][data-module="c4"]'), 20000, 'the roof\'s declaration'); assert.equal(roof.querySelector('[data-life-why]').dataset.lifeWhy, 'indicator'); await pick('[data-life-model] [data-life="indicator"]', 'GWP-fossil');
      await f.waitFor(() => { const w = at('[data-life-model] [data-life-why]'); return w && w.dataset.lifeWhy === ''; }, 20000, 'counted'); const roofs = Number((await module('c4', 'part')).dataset.value); assert.ok(roofs > 0, 'the roof\'s volume times the value');
      // The gypsum boards' values out of an EPD.
      // The dialog opened last: one that a test before this left open is not pressed.
      const save = () => press(Array.from(document.querySelectorAll('dialog[open]')).pop().querySelector('.dm-dialog-actions dm-button[variant="primary"]'));
      press(await there('[data-life-material="m:gips"]'));
      const dialog = await f.waitFor(() => /** @type {any} */ (document.querySelector('[data-life-dialog]')), 5000, 'the dialog'); const entry = (id) => dialog.querySelector(`[data-life-entry="${id}"]`);
      save(); await f.waitFor(() => !dialog.querySelector('[data-life-error]').hidden, 3000, 'nothing given is refused');
      entry('source').value = 'EPD-GIPS'; entry('life').value = '25'; entry('c2').value = '0,002'; entry('c3').value = '0'; entry('c4').value = '0,02'; entry('d1').value = '-0,03';
      save(); await f.waitFor(() => dialog.querySelector('[data-life-error]').textContent === D.t('climate.life.err.indicator'), 3000, 'and values that do not say what they measure');
      set(entry('indicator'), 'GWP-GHG'); save();
      await f.waitFor(() => val('c4') > roofs, 20000, 'the gypsum\'s end of life too'); assert.ok(val('b4') > 0 && val('d1') < 0, 'replaced once, and recovered');
      assert.deepEqual((await life.entries(ds.id))['m:gips'].values, { c2: 0.002, c3: 0, c4: 0.02, d1: -0.03 }, 'an empty module is not a zero');
      assert.equal((await there('[data-life-material-row="m:gips"] [data-life-state]')).dataset.lifeState, 'ok');
      const before = val('b4'); await pick('[data-life-count]', 'decimal'); await f.waitFor(async () => (await life.choice(ds.id)).count === 'decimal', 5000, 'kept');
      await f.waitFor(() => { const m = at('[data-life-table="decimal"] [data-life-module="b4"]'); return m && Math.abs(Number(m.dataset.value) - before) < 0.01; }, 20000, '25 years are one replacement either way');
      press(await there('[data-life-energy-add]')); await pick('[data-life-energy="0"] [data-life="kwh"]', '6000');
      assert.equal((await module('b6', 'whole')).dataset.value, String(6000 * 0.06 * 50));
      const fetched = await there('[data-life-energy-fetch]'); assert.equal(fetched.dataset.lifeEnergyFetch, 'heat', 'only what is told in Energi'); press(fetched);
      await f.waitFor(() => at('[data-life-energy="1"] [data-life-why="factor"]'), 20000, 'no value per kWh is guessed'); await pick('[data-life-energy="1"] [data-life="resource"]', '8');
      await f.waitFor(() => val('b6') === (6000 + 3000) * 0.06 * 50, 20000, 'Energi\'s kWh'); assert.ok(!at('[data-life-energy-fetch]') && !at('[data-life-energy="1"] [data-life="kwh"]'), 'fetched once, and written only in Energi');
      press(await there('[data-life-own-add]')); await pick('[data-life-own="0"] [data-life="module"]', 'c1'); await f.waitFor(async () => (await life.choice(ds.id)).own[0].module === 'c1', 5000, 'the module');
      await f.waitFor(() => at('[data-life-own="0"] [data-life-why="amount"]'), 20000, 'no value yet'); await pick('[data-life-own="0"] [data-life="amount"]', '3');
      await f.waitFor(() => at('[data-life-own="0"] [data-life-why="source"]'), 20000, 'a figure without its source does not count'); await pick('[data-life-own="0"] [data-life="source"]', 'Provtabell 1');
      assert.equal((await module('c1', 'whole')).dataset.value, '240');
      // Denmark's limits, where Sweden has none (P-1628).
      assert.ok(!at('[data-life-limit]'), 'no limits in Sweden'); await country.set('DK');
      // The focus comes back to the choice a while after it, as when a large model is counted (P-2791).
      const frame = window.requestAnimationFrame; late = () => { window.requestAnimationFrame = frame; }; window.requestAnimationFrame = (cb) => frame.call(window, () => { setTimeout(() => cb(performance.now()), 150); });
      await pick('[data-life-count]', 'whole'); await there('[data-life-table="whole"]'); await there('[data-life-limit-kind]');
      // The page stays where the person is when the building type is chosen (G507).
      const paneOf = (el) => { let e = el.parentElement; while (e && !(e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e; };
      const pane = paneOf(at('[data-life-limit]')); assert.ok(pane, 'the page scrolls'); at('[data-life-limit]').scrollIntoView({ block: 'start' }); const was = pane.scrollTop; assert.ok(was > 100, 'scrolled to the limit: ' + was);
      await f.waitFor(() => at('[data-life-count]').contains(document.activeElement), 5000, 'the count has the focus again'); await new Promise((r) => setTimeout(r, 400)); late(); assert.ok(Math.abs(pane.scrollTop - was) < 5, `a page scrolled meanwhile stays: ${pane.scrollTop}, ${was} before`);
      // What stands over the result comes with it, not after it (P-2569): nothing is pushed down once the result is seen.
      const over = () => { const area = at('[data-climate-result="life"]').parentElement; return Array.from(area.children).findIndex((x) => x.matches('[data-climate-result]')); }; const had = over(); assert.ok(had > 0, 'a card stands over the result');
      await pick('[data-life-limit-kind]', 'house');
      await f.waitFor(() => at('[data-life-limit-line="life"]'), 20000, 'the basis against the limit'); assert.equal(over(), had, 'the cards over it came in the same turn'); assert.ok(Math.abs(pane.scrollTop - was) < 150, `still there: ${pane.scrollTop}, ${was} before`); await f.waitFor(() => at('[data-life-limit-kind]').contains(document.activeElement), 3000, 'and the field chosen has the focus').catch((err) => { const on = document.activeElement; throw new Error(`${err.message}: it is on ${on && on.outerHTML.slice(0, 160)}, open dialogs: ${Array.from(document.querySelectorAll('dialog[open]'), (x) => (x.textContent || '').trim().slice(0, 60)).join(' | ') || 'none'}`); }); assert.ok(/6,7|6\.7/.test(at('[data-life-limit-line="life"]').textContent) && at('[data-life-limit-line="site"]'), at('[data-life-limit]').textContent);
      await pick('[data-life-limit-area]', '60'); await f.waitFor(async () => (await life.choice(ds.id)).limit.uses[0].area === 60, 5000, 'kept'); await there('[data-life-limit-line="life"]');
      // A shop under flats in Finland: each use by its storeys (P-1667).
      await country.set('FI'); await pick('[data-life-count]', 'decimal'); await pick('[data-life-limit="fi-climate-vna2026-2-2026"] [data-life-limit-kind="0"]', 'trade'); await f.waitFor(() => at('[data-life-limit-use="trade"]'), 20000, 'the shop'); await pick('[data-life-limit-area="0"]', '30'); await f.waitFor(async () => (await life.choice(ds.id)).limit.uses[0].area === 30, 5000, 'its area');
      press(await there('[data-life-limit-add]')); await pick('[data-life-limit-kind="1"]', 'flats'); await f.waitFor(() => at('[data-life-limit-use="flats"]'), 20000, 'the flats'); await pick('[data-life-limit-area="1"]', '50'); await f.waitFor(async () => ((await life.choice(ds.id)).limit.uses[1] || {}).area === 50, 5000, 'and theirs');
      await f.waitFor(() => root.querySelectorAll('[data-life-limit-line]').length === 2, 20000, 'a line for each'); const floor = (await there('[data-life-limit-storey]')).dataset.lifeLimitStorey; assert.ok(at('[data-life-limit-line]').textContent.includes(D.t('climate.limit.spread')), 'no storey has a use yet');
      await pick('[data-life-limit-storey]', 'flats'); await f.waitFor(async () => (await life.choice(ds.id)).limit.storeys[floor] === 'flats', 5000, 'the storey\'s use'); await there('[data-life-limit-line][data-kind="flats"]');
      assert.ok(!/climate\.|undefined|NaN/.test(at('[data-climate-result="life"]').textContent), at('[data-climate-result="life"]').textContent);
      assert.deepEqual(at('[data-life-format]').options.map((x) => x.value), ['docx', 'pdf', 'html']); const files = shell.ctx.services.files; const download = files.download; let written = /** @type {any} */ (null);
      files.download = (blob, name) => { written = { size: blob.size, name }; };
      try { press(at('[data-life-report]')); await f.waitFor(() => written, 30000, 'the report'); } finally { files.download = download; }
      assert.ok(/\.docx$/.test(written.name) && written.size > 2000, written.name);
      press(at('[data-life-save]'));
      await f.waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'), 5000, 'the name'); save();
      const out = await f.waitFor(() => shell.store.get().datasets.find((d) => d.id !== ds.id && String(d.name).startsWith('Kvarnen A-modell: ')), 20000, 'the dataset'); made.push(out.id);
      // What an analysis makes stands beside the model analysed, which stays the one chosen.
      assert.equal(shell.store.get().selectedId, ds.id, 'the model is still chosen');
      await f.waitFor(() => at('[data-life-service]'), 60000, 'the button to Livslängd och byten');
      press(at('[data-life-service]'));
      await f.waitFor(() => at('[data-service-row]'), 60000, 'Livslängd och byten');
    } finally {
      late();
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove(); await country.set(before); D.require('viz/model-draw').clearCache();
      for (const k of KEYS) { if (saved[k] === null) await idb.deleteSetting(k); else await idb.setSetting(k, saved[k]); }
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();
