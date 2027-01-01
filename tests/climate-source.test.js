// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which climate database counts by the country's rules (P-1767, analysis/climate-source): Finland's CO2data out of the person's own
 * file (analysis/climate-co2data), and Boverket's values with the 25 per cent of the guidance to TEK17 § 17-1 under Norwegian rules. The
 * file here has the form of the database's and made-up numbers only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');
  const load = () => D.ensure(['analysera'], () => D.require('analysis/climate-source'));
  const near = (/** @type {any} */ a, /** @type {number} */ b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
  const KEYS = ['klimat:co2data', 'klimat:br18', 'klimat:databas', 'klimat:resurser', 'klimat:byggplats', 'klimat:livscykel', 'klimat:livscykel:material', 'analysis.energyNumber'];
  const item = (/** @type {any[]} */ list) => ({ PropertyId: 2, PropertyName: 'Global Warming Potential', PropertyUnitCode: 'kg CO2e', DataValueItems: list });
  const values = (/** @type {Record<string, number>} */ v) => item(Object.entries(v).map(([DataModuleCode, Value]) => ({ DataModuleCode, Value })));
  const material = (/** @type {number} */ id, /** @type {string} */ en, /** @type {string} */ sv, /** @type {any} */ v, /** @type {any[]} */ conversions = [], unit = 'kg') => ({ ResourceId: id, ResourceType: 'Material', Name: en, Names: { FI: 'Koe ' + id, SV: sv }, InventoryUnit: unit, WasteFactor: 1.05, DataItems: values(v), Conversions: conversions.map(([Field, Unit, Value]) => ({ Field, Unit, Value })), Categories: [{ CategorySystem: 'Base', Title: 'Prov' }, { CategorySystem: 'Talo2000', Title: 'Utelämnad klass' }] });
  const area = (/** @type {number} */ id, /** @type {string} */ en, /** @type {string} */ sv, /** @type {any} */ v) => ({ ResourceId: id, ResourceType: 'Process', Name: en, Names: { SV: sv }, InventoryUnit: 'm2', DataItems: values(v) });
  const way = (/** @type {number} */ id, /** @type {string} */ name, /** @type {Array<[number, number]>} */ years) => years.map(([y, Value]) => ({ DataModuleCode: 'B6', ScenarioId: id, ScenarioName: name, ScenarioValue: y, ScenarioUnit: 'year', Value }));
  const FILE = { Location: 'FI', Culture: 'en-gb', Version: '9.09.001', Publisher: 'Prov', PublishDate: '2026-05-04T10:00:00.000Z', Resources: [
    material(9001, 'Ready-mix concrete, C30/37, GWP.70®', 'Fabriksbetong, C30/37, GWP.70®', { 'A1-A3 Total': 0.05, 'C3 Total': 0.01 }, [['Volume', 'm3', 2000]]),
    material(9002, 'Ready-mix concrete, C30/37, GWP.REF®', 'Fabriksbetong, C30/37, GWP.REF®', { 'A1-A3 Total': 0.1, 'A1-A3 Conservative': 0.1, 'A1-A3 Typical': 0.08, 'C3 Total': 0.01, 'Carbon handprint_carbonation': -0.5 }, [['Volume', 'm3', 2000]]),
    material(9003, 'Crushed concrete', 'Krossad betong', { 'A1-A3 Total': 0.001, 'C3 Total': 0 }, [['Volume', 'm3', 1800]]),
    material(9004, 'Sawn timber', 'Sågad trä', { 'A1-A3 Total': -1.5, 'A1-A3 Conservative': 0.1, 'C3 Total': 1.6, C3: 0.1 }, [['Volume', 'm3', 400]]),
    material(9005, 'Door, indoor flush door', 'Innerdörr', { 'A1-A3 Total': 2, 'C3 Total': 0.1 }, [['Unit', 'unit', 30]]),
    material(9006, 'Concrete roofing tile', 'Betongtaktegel', { 'A1-A3 Total': 0.2, 'C3 Total': 0 }, [['Unit', 'unit', 4]]),
    material(9007, 'Unknown', 'Okänd enhet', { 'A1-A3 Total': 1 }, [], 'set'),
    area(9101, 'Construction, residential building', 'Konstruktion, bostadshus', { A5: 40 }), area(9102, 'Construction, other buildings', 'Konstruktion, andra byggnader', { A5: 50 }), area(9103, 'Transportation of building materials, building', 'Transport av byggmaterial', { A4: 20, C2: 10 }),
    area(9104, 'Demolition, building', 'Rivning, byggnad', { C1: 5 }), area(9105, 'Apartment building', 'Flervåningsbostadshus', { 'A1-A3 Total': 60, B4: 12 }), area(9106, 'Hospital', 'Sjukhus', { 'A1-A3 Total': 100, B4: 70 }),
    { ResourceId: 9201, ResourceType: 'Scenario', Name: 'Energy, electricity', Names: { SV: 'El, prov' }, InventoryUnit: 'kWh', DataItems: item(way(701, 'benefit allocation method', [[2020, 0.2], [2030, 0.1], [2120, 0.1]]).concat(way(702, 'energy allocation method', [[2020, 0.4], [2120, 0.4]]))) },
    { ResourceId: 9202, ResourceType: 'LocalDH', Name: 'District heating, network', Names: { SV: 'Fjärrvärme, nät' }, InventoryUnit: 'kWh', DataItems: item([{ DataModuleCode: 'B6', City: 'Provstad', NetworkId: 1.02, NetworkName: 'Provnätet', Value: 0.3, DataYear: 2025 }]) },
    { ResourceId: 9301, ResourceType: 'Process', Name: 'Diesel', Names: { SV: 'Diesel, prov' }, InventoryUnit: 'l', DataItems: values({ A5: 3 }) }] };
  const file = (/** @type {any} */ data = FILE, name = 'co2data_prov.json') => new File([typeof data === 'string' ? data : JSON.stringify(data)], name, { type: 'application/json' });
  /** The settings and the country as they were, put back after. @param {() => Promise<any>} run */
  async function apart(run) {
    const idb = D.require('platform/storage/idb'); const country = D.require('data/country'); const before = country.choice(); const saved = /** @type {Record<string, any>} */ ({});
    for (const k of KEYS) { saved[k] = await idb.getSetting(k, null); await idb.deleteSetting(k); }
    try { return await run(); } finally { await country.set(before); for (const k of KEYS) { if (saved[k] === null) await idb.deleteSetting(k); else await idb.setSetting(k, saved[k]); } }
  }

  test('climate source: CO2data is read out of the person\'s own file, in GWP-total, without the licensed classes', async (assert) => {
    await load(); const co2 = D.require('analysis/climate-co2data'); const climate = D.require('analysis/climate');
    await apart(async () => {
      assert.equal(await co2.db('m'), null, 'the app holds no values');
      const got = await co2.take([file(), file('{', 'trasig.json'), file({ Location: 'SE', Resources: [] }, 'annan.json'), file({ a: 1 }, 'x.txt')]); assert.deepEqual([got.taken, got.unknown], [[{ file: 'co2data_prov.json', n: 6 }], ['trasig.json', 'annan.json', 'x.txt']]);
      assert.ok(!JSON.stringify(await co2.kept()).includes('Utelämnad'), 'the Talo 2000 class is not kept'); await co2.setYear('m', 2025); const db = await co2.db('m');
      assert.deepEqual([db.basis, db.indicator, db.version, db.published, db.left, db.resources[0].id], ['co2data', 'GWP-total', '9.09.001', '2026-05-04', 1, '9002'], 'the ordinary concrete before the one with less climate impact');
      const of = (/** @type {string} */ id) => db.resources.find((/** @type {any} */ r) => r.id === id);
      assert.deepEqual([of('9004').a1a3.conservative, of('9004').later.c3, of('9004').later.d1], [-1.5, 1.6, null], 'the uptake and the release of the biogenic carbon'); assert.ok(near(of('9002').a5, 0.05 * 0.11), 'the waste: its making and its end'); assert.ok(near(of('9004').a5, 0.05 * 0.1));
      assert.deepEqual([of('9005').unit, of('9005').a1a3.typical, of('9006').unit, of('9002').grade], ['st', 60, 'kg', 'C30/37'], 'a door is a piece, a tile is not the roof');
      assert.equal(climate.suggest('Betong', db.resources, ['volume'])[0].id, '9002', 'not the crushed one'); assert.equal(climate.suggest('Träreglar', db.resources, ['volume']).length + climate.suggest('Träregel', db.resources, ['volume']).length, 2); assert.equal(climate.suggest('Takpannor', db.resources, ['volume', 'mass'], 5, null, { n: 1, of: { roof: 1 } })[0].id, '9006');
      const el = db.energy.filter((/** @type {any} */ e) => e.id.startsWith('9201')); assert.equal(el.length, 2, 'one per way to allocate'); assert.ok(near(el[0].now, 0.15) && near(el[0].value, (0.15 + 0.14 + 0.13 + 0.12 + 0.11 + 45 * 0.1) / 50) && near(el[1].value, 0.4), 'straight lines between the years: ' + el[0].value);
      assert.deepEqual(db.energy.map((/** @type {any} */ e) => e.unit), ['kWh', 'kWh', 'kWh', 'liter']); assert.equal(db.energy[2].name, 'Provnätet'); const said = co2.sourceText(db) + co2.shortText(db) + el[0].name; assert.ok(/9\.09\.001/.test(said) && !/climate\.|undefined/.test(said), said);
    });
  });

  test('climate source: the values of a typical building stand for services, transports and demolition, once each', async (assert) => {
    await load(); const co2 = D.require('analysis/climate-co2data'); const climate = D.require('analysis/climate'); const life = D.require('analysis/climate-life'); const limits = D.require('analysis/climate-limits');
    await apart(async () => {
      await co2.take([file()]); const db = await co2.db('m'); const post = (/** @type {number} */ id, /** @type {string} */ name, /** @type {number} */ volume, rule = 'frame') => ({ id, key: 'm:' + id, label: name, name, category: 'barande', rule, volume, area: null, mass: null });
      const rows = climate.compute([post(1, 'Betong', 1), post(2, 'Rör', 1, 'services')], { db, choices: { 'm:1': '9002', 'm:2': '9002' } });
      const count = (/** @type {string[]} */ ids, heated = /** @type {number|null} */ (10)) => life.build({ rows, lives: new Map([[1, 100], [2, 100]]), entries: {}, choice: life.cleanChoice({ standard: { ids, area: heated } }), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 12, db }); const at = (/** @type {any} */ d, /** @type {string} */ id) => d.modules.find((/** @type {any} */ m) => m.id === id);
      let d = count([]); assert.deepEqual([at(d, 'a1a3').value, at(d, 'a4').status, at(d, 'a5').status], [400, 'missing', 'part'], 'both parts, the waste without the site');
      d = count(['9103', '9104', '9101']); assert.deepEqual(['a1a3', 'a4', 'c1', 'c2'].map((id) => at(d, id).value), [400, 200, 50, 100], 'the model\'s services still count'); assert.deepEqual(['a4', 'a5', 'c1', 'c2'].map((id) => at(d, id).status), ['whole', 'whole', 'whole', 'whole']); assert.ok(near(at(d, 'a5').value, 400 + 2 * 11), String(at(d, 'a5').value));
      d = count(['9105']); assert.ok(near(at(d, 'a1a3').value, 200 + 600) && near(at(d, 'b4').value, 120), 'the services by the file and not by the model'); assert.equal(count(['9105'], null).standard[0].reason, 'heated');
      const table = JSON.stringify(life.table(count(['9103', '9105']), db, {}, [])); assert.ok(/CO2data/.test(table) && !/climate\.|undefined|NaN/.test(table), table);
      const FI = D.require('data/rulesets').valuesOf('fi-climate-vna2026-2-2026'); const both = limits.judge({ rows, elements: [], lives: new Map(), entries: {}, choice: life.cleanChoice({ standard: { ids: ['9103'], area: 10 } }), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 12, db }, FI, { uses: [{ kind: 'flats', area: 5 }, { kind: 'trade', area: 5 }] });
      const one = limits.judge({ rows, elements: [], lives: new Map(), entries: {}, choice: life.cleanChoice({ standard: { ids: ['9103'], area: 10 } }), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 12, db }, FI, { uses: [{ kind: 'flats', area: 10 }] }); assert.equal(both.lines[0].value, one.lines[0].value, 'two uses share the values of the whole building by their areas');
    });
  });

  test('climate source: what stands already is replaced and torn down but not made again, when the person says that it belongs (P-2511)', async (assert) => {
    await load(); const climate = D.require('analysis/climate'); const life = D.require('analysis/climate-life'); const co2 = D.require('analysis/climate-co2data'); const country = D.require('data/country'); const datasets = D.require('data/datasets');
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'ombyggnad.ifc', storeys: ['Plan 1'] }); const wall = (/** @type {string} */ name) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.STANDARD.)`); const walls = [wall('Ny'), wall('Kvar'), wall('Rivs')]; m.contain(m.storeys[0], walls);
    m.quantities(walls, 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1] }); m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,${m.list(walls)},#${m.add("IFCMATERIAL('Betong',$,$)")})`);
    for (const [w, status] of [[walls[1], 'EXISTING'], [walls[2], 'DEMOLISH']]) { const p = m.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${status}')),$)`); const set = m.add(`IFCPROPERTYSET('${m.G()}',$,'Pset_WallCommon',$,(#${p}))`); m.add(`IFCRELDEFINESBYPROPERTIES('${m.G()}',$,$,$,(#${w}),#${set})`); }
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Ombyggnaden');
    try {
      await apart(async () => {
        await country.set('FI'); await co2.take([file()]); const db = await co2.db(ds.id); const key = 'm:betong'; const choices = { [key]: '9002' }; const settled = await climate.settled(ds.id); const decided = climate.decide(await climate.gather(ds.id), { settled });
        const rows = climate.compute(decided.posts, { db, choices }); assert.equal(rows.length, 1, 'only the new wall'); const o = { db, choices, settled, value: 'conservative' };
        assert.deepEqual((await life.standing(ds.id, life.cleanChoice({}), o)).rows, [], 'not before the person says so'); const more = await life.standing(ds.id, life.cleanChoice({ stays: true }), o); assert.equal(more.rows.length, 1, 'the wall that stays, not the one torn down');
        const all = rows.concat(more.rows); const d = life.build({ rows: all, lives: new Map(all.map((r) => [r.id, 30])), entries: {}, choice: life.cleanChoice({ stays: true }), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 10, db }); const at = (/** @type {string} */ id) => d.modules.find((/** @type {any} */ x) => x.id === id);
        assert.deepEqual([at('a1a3').value, at('a1a3').of, at('a1a3').status, at('c3').value, at('c3').rows, d.stands], [200, 1, 'whole', 40, 2, 1]); assert.ok(near(at('b4').value, 2 * (200 + 11 + 20)), 'both walls are replaced once: ' + at('b4').value); assert.ok(life.open(d).some((/** @type {any} */ x) => x.id === 'stands'));
        await country.set('SE'); assert.deepEqual((await life.standing(ds.id, life.cleanChoice({ stays: true }), o)).rows, [], 'Sweden\'s rules do not have it');
      });
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  });

  test('climate source: Norway counts Boverket\'s values with the 25 per cent they lack, and every view says so', async (assert) => {
    const source = await load(); const country = D.require('data/country'); const boverket = D.require('api/klimatdatabas'); const choice = D.require('data/ruleset-choice');
    // The stamp of a figure opens its model, so the model is a real one.
    const datasets = D.require('data/datasets'); const { id } = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'norge.ifc'), { format: 'model' }, null, 'Kvarnen N-modell');
    try { await apart(async () => {
      const r = (/** @type {string} */ id, /** @type {number} */ typical, /** @type {number} */ conservative) => ({ id, name: id, nameEn: '', synonyms: '', unit: 'kg', density: 1, areal: null, waste: null, category: '', group: '', a1a3: { typical, conservative }, a4: 0.1, a5: 0.1, transport: [] });
      await boverket.store({ version: '9.9', published: '', fetchedAt: '2026-05-04T00:00:00Z', resources: [r('has', 1, 1.25), r('rounded', 0.105, 0.131), r('lacks', 1, 1), r('higher', 1, 1.6)], energy: [] });
      await country.set('SE'); assert.deepEqual([(await source.current(id)).db.margin, source.own()], [undefined, null]);
      await country.set('NO'); if (!choice.ruledBy('climate', 'NO')) return 'other rules are chosen here'; const { basis, db } = await source.current(id);
      assert.deepEqual([basis, db.margin, db.raised, db.resources.map((/** @type {any} */ x) => x.a1a3.conservative), db.resources.map((/** @type {any} */ x) => x.a1a3.typical)], ['', 1.25, 1, [1.25, 0.131, 1.25, 1.6], [1.25, 0.131, 1.25, 1.6]]); assert.equal(source.raised(db), db, 'never twice'); assert.equal((await boverket.cached()).resources[2].a1a3.conservative, 1, 'the kept database is as it was');
      assert.ok(/25/.test(source.shortText(db)) && /17-1/.test(source.sourceText(db, '')) && !/climate\./.test(source.sourceText(db, '')));
      const no = await source.stamp(id); await country.set('SE'); assert.ok(no !== await source.stamp(id), 'a figure is counted again when the country changes');
      await country.set('FI'); assert.deepEqual([(await source.current(id)).basis, source.own().BASIS], ['', 'co2data'], 'Boverket\'s until a file is taken in'); await D.require('analysis/climate-co2data').take([file()]); assert.equal((await source.current(id)).basis, 'co2data'); await country.set('DK'); assert.equal((await source.current(id)).basis, '', 'Finland\'s values are Finland\'s');
      return 'ok';
    }); } finally { await datasets.remove(id).catch(() => {}); }
  });

  test('climate source: a generic value out of the German database counts in Norway only, with what its margin lacks of 25 per cent (P-1767)', async (assert) => {
    await load(); await D.ensure(['epd']); const files = D.require('data/epd-file'); const F = D.require('tests/fixtures/epd-files'); const country = D.require('data/country'); const dec = D.require('analysis/climate-declaration');
    const epd = await files.read(F.xml({ kind: 'generic', margin: 20 })); assert.deepEqual([epd.kind, epd.margin], ['generic', 20]);
    const plain = await files.read(F.xml()); assert.deepEqual([plain.kind, plain.margin], ['', null], 'a file that says neither'); assert.equal((await files.read(F.xml({ kind: 'specific' }))).kind, 'specific');
    await apart(async () => {
      const post = { id: 1, key: 'm:x', volume: 2, area: 10, mass: null, label: 'x' }; const entry = { number: 'N', perUnit: 12, unitId: 'm2', indicator: 'GWP-fossil', reviewed: false, waste: false, generic: true, margin: 20 };
      const count = (/** @type {any} */ more = {}) => dec.specificOf([post], new Map(), { 'm:x': Object.assign({}, entry, more) })(post, null, null);
      await country.set('SE'); assert.equal(count().reason, 'generic', 'Sweden has a database of its own'); assert.equal(count({ generic: false }).reason, 'review');
      await country.set('NO'); if (!dec.othersCount()) return 'other rules are chosen here';
      const near = (/** @type {number} */ x, /** @type {number} */ y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} is not ${y}`);
      near(count().a1a3, 125); near(count({ margin: 0 }).a1a3, 150); near(count({ margin: 30 }).a1a3, 120); near(count({ generic: false, reviewed: true }).a1a3, 120); assert.equal(count({ perUnit: -1 }).reason, 'uptake');
      return 'ok';
    });
  });
  test('climate source: CO2data taken in with the tool under Finnish rules, to the limit', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const files = D.require('platform/files'); const pickFiles = files.pick; const made = /** @type {string[]} */ ([]);
    for (const x of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (x).close();
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    await apart(async () => {
      try {
        history.replaceState(null, '', location.pathname + location.search); await country.set('FI');
        // The house with a volume on its walls: without one no value per volume can be chosen, and none is offered.
        const bare = D.require('tests/fixtures/drawing-house').ifcText({}); const walls = Array.from(bare.matchAll(/(#\d+)\s*=\s*IFCWALL\(/g), (m) => m[1]); assert.ok(walls.length);
        const text = bare.replace(/ENDSEC;(\s*END-ISO)/, ["#901=IFCQUANTITYVOLUME('NetVolume',$,$,2.,$);", "#902=IFCELEMENTQUANTITY('0Ritningar000000000902',$,'Qto_WallBaseQuantities',$,$,(#901));", `#903=IFCRELDEFINESBYPROPERTIES('0Ritningar000000000903',$,$,$,(${walls.join(',')}),#902);`, 'ENDSEC;$1'].join('\n'));
        const ds = await D.require('io/import').run(new File([text], 'finsk.ifc'), { format: 'model' }, null, 'Kvarnen F-modell'); made.push(ds.id);
        const shell = await D.require('app').start(root); await f.waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'in the store'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
        const at = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const there = (/** @type {string} */ sel, ms = 20000) => f.waitFor(() => at(sel), ms, sel); const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click();
        const pick = async (/** @type {string} */ sel, /** @type {string} */ v) => { const el = await there(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        await there('[data-climate-source]', 60000); await pick('[data-climate-source]', 'co2data'); await there('[data-climate-take]'); assert.equal(at('[data-climate-db]').textContent, D.t('climate.co2data.none')); assert.equal(at('[data-climate-page]').dataset.climatePage, 'https://co2data.fi/rakentaminen/');
        files.pick = async () => [file()]; press(at('[data-climate-take]')); await f.waitFor(() => at('[data-climate-db]') && at('[data-climate-db]').textContent.includes('9.09.001'), 20000, 'the version of the file');
        await pick('[data-climate-view]', 'materials'); await f.waitFor(() => Array.from(root.querySelectorAll('[data-climate-material]')).some((x) => /** @type {any} */ (x).options.some((/** @type {any} */ o) => o.value === '9004')), 20000, 'a material by volume');
        await pick('[data-climate-view]', 'life'); await pick('[data-life-heated]', '80'); await f.waitFor(() => at('[data-life-heated]') && at('[data-life-heated]').value === '80' && at('[data-life-standard="9101"]'), 20000, 'the area kept');
        const tick = async (/** @type {string} */ id) => { (await there(`[data-life-standard="${id}"]`)).click(); await f.waitFor(() => at(`[data-life-standard="${id}"]`) && at(`[data-life-standard="${id}"]`).checked, 20000, id + ' ticked'); };
        await tick('9101'); await tick('9103'); await tick('9102'); await f.waitFor(() => JSON.stringify(['9101', '9102', '9103'].map((id) => { const el = at(`[data-life-standard="${id}"]`); return !!el && el.checked; })) === '[false,true,true]', 20000, 'one kind of building site'); await f.waitFor(() => at('[data-life-module="a4"]').dataset.status === 'whole' && Number(at('[data-life-module="a4"]').dataset.value) === 1600, 20000, 'the transports');
        assert.ok(await there('[data-life-limit="fi-climate-vna2026-2-2026"]')); const shown = at('[data-climate-result="life"]').textContent; assert.ok(shown.includes('CO2data') && !/climate\.|undefined|NaN/.test(shown), shown);
        const board = await D.require('analysis/model-board').climateOf(shell.store.get().datasets.find((/** @type {any} */ d) => d.id === ds.id)); assert.ok(board.missing === 'resources' || board.source.includes('CO2data'), JSON.stringify(board.missing));
      } finally {
        files.pick = pickFiles; root.remove(); D.require('viz/model-draw').clearCache(); for (const id of made) await datasets.remove(id).catch(() => {});
      }
    });
    return 'ok';
  }, 240000);
})();
