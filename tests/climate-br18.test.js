// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Danish values of BR18, annex 2, taken in from the authority's files (P-1421, analysis/climate-br18): the tables recognised by
 * their headings, every unit turned into a value per kilogram or square metre, insulation by its λ, the energy as the mean of 50 years,
 * and GWP-total kept apart from Boverket's GWP-GHG. The files here have the form of the authority's and made-up numbers only; nothing
 * is fetched, and Python is not started.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');
  const load = () => D.ensure(['analysera'], () => D.require('analysis/climate-br18'));
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
  const KEYS = ['klimat:br18', 'klimat:databas', 'klimat:resurser', 'klimat:resurser:br18', 'klimat:kategorier', 'klimat:epd', 'klimat:byggplats', 'klimat:livscykel', 'klimat:livscykel:material', 'analysis.energyNumber'];
  const HEAD = ['Sorterings ID', 'Data type', 'Navn DE/ENG', 'Navn DK', 'Global Opvarmning, modul A1-A3', 'Global Opvarmning, modul C3', 'Global Opvarmning, modul C4', 'Global Opvarmning, modul D', 'Deklareret faktor (FU)', 'Deklareret enhed (FU)', 'Masse faktor', 'Masse enhed', 'Url (link)', 'Kommentar'];
  const t7 = (id, name, a, c3, c4, d, fu, unit, mass, massUnit) => [id, 'Prov', 'Test', name, a, c3, c4, d, fu, unit, mass, massUnit, 'https://example.org/', null];
  const T7 = [HEAD, t7('#D9001', 'Beton, prøve', 200, 20, 10, -40, 1, 'm³', 2000, 'kg/m³'), t7('#D9002', 'Mineraluld, prøve, kl. 40', 2, 0.4, 0.2, -0.1, 1, 'm² with R=1 m²K/W', 50, 'kg/m³'),
    t7('#D9003', 'Mineraluld, prøve, plade', 2, 0, 0, 0, 1, 'm² with R=1 m²K/W', 50, 'kg/m³'), t7('#G9004', 'Gipsplade, prøve', 30, 0, 3, 0, 10, 'm²', 9, 'kg/m²'), t7('#G9005', 'Stål, prøve', 1500, 0, 0, -500, 1, 'ton', 7.8, 'g/cm³'),
    t7('#G9006', 'Dør, prøve', 90, 0, 0, 0, 1, 'stk', 30, 'kg/stk.'), t7('#G9006', 'Dør, anden prøve', 60, 0, 0, 0, 1, 'stk', 30, 'kg/stk.'), t7('#G9008', 'Afløbsrør, prøve', 7, 0, 0, 0, 1, 'm (110 mm)', 2, 'kg/m'), t7('#G9007', 'Ukendt enhed', 1, 0, 0, 0, 1, 'læs', 1, 'kg'), t7('#S9001', 'Prøvehuse, afløb', 0.01, 0.02, 0, -0.03, null, null, 0.1, 'kg/m²')];
  const YEARS = Array.from({ length: 26 }, (_x, i) => [i < 25 ? 2025 + i : '2050 -', i === 25 ? 0.1 : 0.2, 0.3, 0.4]);
  const T81 = [['Tabel 8.1 Emissionsfaktorer, prøve'], ['Energiforsyning', 'El', 'Fjernvarme', 'Ledningsgas'], ['Kategori', 'GWP', 'GWP', 'GWP'], ['Enhed', 'kg CO2e/kWh', 'kg CO2e/kWh', 'kg CO2e/kWh']].concat(YEARS);
  const T82 = [['Tabel 8.2 Emissionsfaktorer for brændstof'], ['Kilde', 'GWP', 'Enhed', 'GWP2', 'Enhed2'], ['Diesel', 5, 'kgCO2e/kg', 4, 'kgCO2e/liter'], ['Gas, prøve', 3, 'kgCO2e/kg', '-', '-']];
  /** A workbook of the authority's form, last changed on a day. */
  async function book(name, rows, day) {
    await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js'); const XLSX = /** @type {any} */ (globalThis).XLSX;
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Ark1'); wb.Props = { ModifiedDate: new Date(day + 'T12:00:00Z') };
    return new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], name);
  }
  const books = () => Promise.all([book('tabel-7-prov.xlsx', T7, '2026-05-04'), book('tabel-81-prov.xlsx', T81, '2026-05-05'), book('tabel-82-prov.xlsx', T82, '2026-05-06')]);
  /** The settings as they were, put back after. */
  async function apart(run) {
    const idb = D.require('platform/storage/idb'); const saved = {};
    for (const k of KEYS) { saved[k] = await idb.getSetting(k, null); await idb.deleteSetting(k); }
    try { return await run(idb); } finally { for (const k of KEYS) { if (saved[k] === null) await idb.deleteSetting(k); else await idb.setSetting(k, saved[k]); } }
  }

  test('climate br18: the files are recognised, and every unit becomes a value per kilogram or square metre', async (assert) => {
    const br18 = await load();
    await apart(async () => {
      assert.equal(await br18.source(), 'boverket'); assert.equal(await br18.db('m'), null, 'the app holds no values');
      const got = await br18.take((await books()).concat([await book('annat.xlsx', [['a', 'b'], [1, 2]], '2026-01-01'), new File(['x'], 'tabel-7.pdf')]));
      assert.deepEqual([got.taken.map((x) => [x.table, x.n]), got.unknown], [[['t7', 10], ['t81', 3], ['t82', 3]], ['annat.xlsx', 'tabel-7.pdf']]);
      assert.equal(await br18.source(), 'br18', 'taken in, it is used'); await br18.setSource('boverket'); assert.equal(await br18.source(), 'boverket', 'unless the person says otherwise');
      await br18.setYear('m', 2045); const db = await br18.db('m');
      assert.deepEqual([db.basis, db.version, db.left, db.standards.length, db.files.map((x) => x.modified)], ['br18', '2026-05-04', 1, 1, ['2026-05-04', '2026-05-05', '2026-05-06']]);
      const of = (id) => db.resources.find((r) => r.id === id); const says = (id) => { const r = of(id); return [r.unit, r.density, r.areal, r.a1a3.conservative, r.later.c4, r.later.d1].map((x) => (typeof x === 'number' ? Number(x.toPrecision(9)) : x)); };
      assert.deepEqual(says('#D9001'), ['kg', 2000, null, 0.1, 0.005, -0.02], 'a cubic metre by its density');
      assert.deepEqual(says('#D9002'), ['kg', 50, null, 1, 0.1, -0.05], 'R = 1 at λ 0.040 is 40 mm, 2 kg/m²'); assert.equal(of('#D9002').lambda, 0.04);
      assert.deepEqual([of('#D9003').unit, of('#D9003').ask], ['R1', true], 'no class, no λ'); assert.deepEqual(says('#G9004'), ['m²', null, 9, 3, 0.3, 0], 'ten square metres in one'); assert.deepEqual(says('#G9005'), ['kg', 7800, null, 1.5, 0, -0.5]);
      assert.deepEqual([of('#G9006').unit, of('#G9006').a1a3.typical, of('#G9006').each, of('#G9006/2').a1a3.typical, of('#G9006/2').code], ['st', 90, 30, 60, '#G9006'], 'a piece as one, and an id on two rows'); assert.deepEqual([of('#G9008').unit, of('#G9008').a1a3.typical, of('#G9008').each], ['m', 7, 2]);
      assert.deepEqual(['Mineraluld kl. 34', 'kl. 33-35', 'kl. 36 – 39', 'EPS, 80 kPa'].map(br18.lambdaIn), [0.034, null, null, null]);
      const el = db.energy.find((x) => x.name === 'El'); assert.ok(near(el.value, (5 * 0.2 + 45 * 0.1) / 50) && el.now === 0.2, 'the mean of 2045–2094, and the first year'); assert.deepEqual(db.energy.slice(3).map((x) => [x.name, x.unit, x.value]), [['Diesel (kg)', 'kg', 5], ['Diesel (liter)', 'liter', 4], ['Gas, prøve (kg)', 'kg', 3]]);
      await br18.setLambda('#D9003', 0.02); assert.ok(near((await br18.db('m')).resources.find((r) => r.id === '#D9003').a1a3.typical, 2), 'the person\'s λ'); await br18.setLambda('#D9003', 7); assert.equal((await br18.db('m')).resources.find((r) => r.id === '#D9003').unit, 'R1', 'and no λ that is none');
      const said = br18.sourceText(db); assert.ok(said.includes('tabel-7-prov.xlsx') && said.includes('GWP-total') && !/climate\.|undefined/.test(said), said);
    });
  });

  test('climate br18: a value per piece or metre counts without a weight, and a layer\'s rest has its own λ and transport (P-2214, P-2231)', async (assert) => {
    const br18 = await load(); const climate = D.require('analysis/climate'); const composite = D.require('analysis/climate-composite'); const transport = D.require('analysis/climate-transport'); const t = D.t;
    await apart(async () => {
      await br18.take(await books()); const db = await br18.db('m'); const single = (cls, qto, name) => climate.postsOf({ cls, typnamn: name }, climate.quantitiesOf(cls, qto, null), { kind: 'material', items: [[name, null, null, null, null, 1]] }).map((p) => Object.assign(p, { id: 1, category: 'skarm', layer: 3, uses: [] }))[0];
      const door = single('IfcDoor', [], 'Ståldörr'); const pipe = single('IfcPipeSegment', [['Length', 12, 'langd']], 'Avloppsrör'); const wall = single('IfcWall', [['Length', 12, 'langd'], ['NetVolume', 2, 'volym']], 'Betong');
      assert.deepEqual([climate.kindsOf(door), climate.kindsOf(pipe), climate.kindsOf(wall)], [['pieces'], ['length', 'pieces'], ['volume']], 'a wall is no piece and has no length to count by');
      const rows = climate.compute([door, pipe], { db, choices: { [door.key]: '#G9006', [pipe.key]: '#G9008' } }); assert.deepEqual(rows.map((r) => [r.gwp.a1a3, r.basis, r.mass]), [[90, 'pieces', 30], [84, 'length', 24]]);
      const cells = climate.elementTable(rows); const at = (/** @type {string} */ name) => cells.columns.findIndex((c) => c.name === name); assert.deepEqual(cells.rows.map((r) => [r[at('mangd')], r[at('enhet')]]), [[1, t('impact.unit.st')], [12, 'm']]); assert.ok(!/climate\.|undefined|NaN/.test(JSON.stringify(cells.rows)), JSON.stringify(cells.rows));
      assert.deepEqual(climate.compute([Object.assign({}, pipe, { length: null, mass: 24 })], { db, choices: { [pipe.key]: '#G9008' } })[0].gwp.a1a3, 84, 'by its weight where the model has only that');
      // A layer of studs and insulation, whose rest lacks its λ until the person gives it.
      const key = 'm:reglar med isolering'; const post = { id: 1, key, label: 'Reglar med isolering', name: 'Reglar med isolering', category: 'skarm', layer: 3, volume: 10, area: null, mass: null, sources: { volume: 'qto' }, notes: [], thickness: 0.2 }; const choices = { [key]: '#G9005', [composite.keyOf(key)]: '0.1', [composite.restKeyOf(key)]: '#D9003' };
      assert.equal(climate.compute([post], { db, choices })[1].gwp, null); await br18.setLambda('#D9003', 0.04); const known = await br18.db('m'); const own = { [composite.restKeyOf(key)]: transport.clean({ way: 'fuel', fuel: 'br18:Diesel:liter', amount: 10, unit: 'liter' }) };
      const two = climate.compute([post], { db: known, choices, transport: (/** @type {any[]} */ x) => transport.apply(x, own, known) }); assert.ok(near(two[1].mass, 450) && near(two[1].gwp.a1a3, 450) && near(two[1].gwp.a4, 40) && two[0].gwp.a4 === null, JSON.stringify(two.map((r) => r.gwp)));
      assert.deepEqual(climate.elementTable(two).rows.map((r) => r[at('mangd')]), [1, 9], 'the studs\' part of the layer, and the rest');
    });
  });

  test('climate br18: a row made for something else is not proposed for a material by its name alone (P-2214)', async (assert) => {
    await load(); const climate = D.require('analysis/climate'); const traits = D.require('analysis/climate-traits');
    const names = ['Beton vægelementer, prøve', 'Tagsten, beton, prøve', 'Fabriksbeton, prøve', 'Letbeton, prøve', 'Tagsten, tegl, prøve', 'Teglsten, prøve', 'Krydslamineret træ, prøve', 'Konstruktionstræ, prøve', 'Gipsplade, prøve', 'Gipsplade, vindspærre, prøve', 'Mineraluld, teknisk isolering, prøve', 'Mineraluld, prøve', 'Dør, prøve'];
    const words = { letbeton: 'lättbetong', beton: 'betong', tegl: 'tegel', 'træ': 'trä', gips: 'gips gipsskiva', mineraluld: 'mineralull isolering', 'dør': 'dörr' }; const resources = names.map((name, i) => ({ id: String(i), name, unit: 'kg', density: 1000, synonyms: Object.entries(words).filter(([k]) => name.toLowerCase().includes(k)).map((x) => x[1]).join(' '), traits: traits.of(name) }));
    const first = (/** @type {string} */ name, /** @type {any[]} */ ...posts) => { const m = climate.materialsOf((posts.length ? posts : [[]]).map((uses, i) => ({ id: i, key: 'm', label: name, name, volume: 1, uses })))[0]; return (climate.suggest(m.name, resources, m.kinds, 1, null, m.uses)[0] || { name: '' }).name.replace(', prøve', ''); };
    assert.deepEqual([first('Betong'), first('Betong', ['roof']), first('Prefabelement av betong'), first('Lättbetong'), first('Tegel'), first('Tegel', ['roof']), first('Tegel', ['outside'], ['outside'], ['roof'])], ['Fabriksbeton', 'Tagsten, beton', 'Beton vægelementer', 'Letbeton', 'Teglsten', 'Tagsten, tegl', 'Teglsten']);
    assert.deepEqual([first('Trä'), first('KL-trä'), first('Gips'), first('Gips', ['outside']), first('Mineralull', ['floor']), first('Mineralull', ['pipe']), first('D01', ['door']), first('D01')], ['Konstruktionstræ', 'Krydslamineret træ', 'Gipsplade', 'Gipsplade, vindspærre', 'Mineraluld', 'Mineraluld, teknisk isolering', 'Dør', '']);
    assert.deepEqual([traits.usesOf('IFCSLAB', 'ROOF'), traits.usesOf('IFCSLAB', 'BASESLAB'), traits.usesOf('IFCSLAB', 'FLOOR'), traits.usesOf('IFCCOVERING', 'FLOORING'), traits.usesOf('IFCWALL', null, 'outside'), traits.usesOf('IFCPIPESEGMENT', null), traits.usesOf('IFCWALL', null, 'room')], [['roof'], ['baseslab'], [], ['floor'], ['outside'], ['pipe'], []]);
    return 'ok';
  });

  test('climate br18: a value per storey or kW waits for its number, and concrete without a strength class for the class (P-2240)', async (assert) => {
    const br18 = await load(); const climate = D.require('analysis/climate'); const composite = D.require('analysis/climate-composite'); const traits = D.require('analysis/climate-traits'); const t = D.t;
    assert.deepEqual(['Lift, prøve (dele pr. etage)', 'Køler, prøve (per 1 kW)', 'Batteri, prøve (1 kWh lagring)', 'Lift, prøve (dele pr. stk.)', 'Kedel, prøve, 20-120 kW', 'Trappe, etagehøj'].map(traits.perOf), ['floor', 'kw', 'kwh', '', '', '']);
    assert.deepEqual(['Beton C30/37', 'betong c 25', 'Betong', 'CC600'].map(traits.gradeOf), ['C30/37', 'C25', '', '']);
    assert.deepEqual(['30/37', ' 25 / 30 ', 'C30/37', 'C 30', 'LC30/33', '37/30', '30', '1/2', null].map(traits.statedGrade), ['C30/37', 'C25/30', 'C30/37', 'C30', '', '', '', '', ''], 'what a property states (P-2258)'); assert.equal(traits.gradeOf('Betong 30/37'), '', 'but a name may mean anything by two numbers');
    await apart(async () => {
      const rowsOf = [HEAD, t7('#G9010', 'Elevator, prøve (dele pr. etage)', 50, 0, 0, 0, 1, 'stk', 20, 'kg/stk.'), t7('#D9011', 'Fabriksbeton C20/25, prøve', 200, 0, 0, 0, 1, 'm³', 2000, 'kg/m³'), t7('#D9012', 'Fabriksbeton C30/37, prøve', 300, 0, 0, 0, 1, 'm³', 2000, 'kg/m³')];
      await br18.take([await book('tabel-7-prov.xlsx', rowsOf, '2026-05-04')]); const db = await br18.db('m');
      const lift = { id: 1, key: 'm:hiss', label: 'Hiss', name: 'Hiss', category: 'skarm', layer: 3, volume: null, area: null, mass: null, length: null, pieces: 1, uses: [], sources: {}, notes: [] };
      const choices = { 'm:hiss': '#G9010' }; const open = climate.compute([lift], { db, choices })[0]; assert.deepEqual([open.gwp, open.asks, open.basis], [null, 'floor', 'pieces'], 'not one per element');
      const told = climate.compute([lift, Object.assign({}, lift, { id: 2 })], { db, choices: Object.assign({ [composite.timesKeyOf('m:hiss')]: '6' }, choices) }); assert.deepEqual(told.map((r) => [r.gwp.a1a3, r.mass, r.asks]), [[300, 120, ''], [300, 120, '']], 'six storeys in each');
      const wall = (/** @type {string} */ name) => ({ id: 3, key: 'm:' + name, label: name, name, category: 'barande', layer: 2, volume: 1, area: null, mass: null, uses: [], sources: {}, notes: [] });
      const of = (/** @type {string} */ name, more = {}) => { const r = climate.compute([wall(name)], { db, choices: more })[0]; return [r.resource && r.resource.id, r.asks]; };
      assert.deepEqual([of('Betong'), of('Betong C30/37'), of('Betong C30'), of('Betong C28/35'), of('Betong', { 'm:Betong': '#D9011' })], [[null, 'grade'], ['#D9012', ''], ['#D9012', ''], [null, 'grade'], ['#D9011', '']], 'only the class that the name says');
      assert.deepEqual(climate.suggest('Betong', db.resources, ['volume']).map((r) => r.id), ['#D9011', '#D9012'], 'the rows are there to choose');
      for (const k of ['floor', 'kw', 'kwh', 'missing.floor', 'missing.kw', 'missing.kwh', 'missing.grade', 'grade.tip', 'err']) assert.ok(!t('climate.br18.asks.' + k).startsWith('climate.'), k);
    });
    return 'ok';
  });

  test('climate br18: the strength class of the elements\' own property counts where the material\'s name says none, and the row says so (P-2246, P-2247)', async (assert) => {
    const br18 = await load(); const climate = D.require('analysis/climate'); const composite = D.require('analysis/climate-composite'); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const before = country.choice(); const t = D.t;
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'betong.ifc', storeys: ['Plan 1'] });
    const wall = (/** @type {string} */ name) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.STANDARD.)`);
    const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map(wall); const lift = m.add(`IFCTRANSPORTELEMENT('${m.G()}',$,'Hiss',$,$,#${m.place()},$,$,.ELEVATOR.)`);
    m.contain(m.storeys[0], [a, b, c, d, e, lift]); m.quantities([a, b, c, d, e], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1] });
    const made = (/** @type {number[]} */ ids, /** @type {string} */ name) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,${m.list(ids)},#${m.add(`IFCMATERIAL('${name}',$,$)`)})`);
    made([a, b, c], 'Betong'); made([d], 'Betong grund'); made([e], 'Betong C20/25'); made([lift], 'Hiss');
    const says = (/** @type {number[]} */ ids, /** @type {string} */ grade) => m.properties(ids, 'Pset_ConcreteElementGeneral', { StrengthClass: `IFCLABEL('${grade}')` }); says([a, d, e], 'C30/37'); says([b], '20/25');
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const ids = /** @type {string[]} */ ([]);
    await apart(async () => {
      try {
        const rowsOf = [HEAD, t7('#G9010', 'Elevator, prøve (dele pr. etage)', 50, 0, 0, 0, 1, 'stk', 20, 'kg/stk.'), t7('#D9011', 'Fabriksbeton C20/25, prøve', 200, 0, 0, 0, 1, 'm³', 2000, 'kg/m³'), t7('#D9012', 'Fabriksbeton C30/37, prøve', 300, 0, 0, 0, 1, 'm³', 2000, 'kg/m³')];
        await br18.take([await book('tabel-7-prov.xlsx', rowsOf, '2026-05-04')]); const db = await br18.db('m');
        const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Betonghuset'); ids.push(ds.id);
        const { posts } = await climate.gather(ds.id); const counted = (choices = {}) => climate.compute(posts, { db, choices }).filter((r) => /^[A-E]$/.test(r.namn)).sort((x, y) => (x.namn < y.namn ? -1 : 1)).map((r) => [r.gwp && r.gwp.a1a3, r.asks, r.gradeFrom]);
        assert.deepEqual(counted(), [[300, '', 'element'], [200, '', 'element'], [null, 'grade', ''], [300, '', 'element'], [200, '', '']], 'each element with its own class, the one without waits, and the name goes first');
        assert.deepEqual(counted({ 'm:betong': '#D9011' })[0], [200, '', ''], 'the person\'s choice goes before it');
        const table = climate.elementTable(climate.compute(posts, { db, choices: {} })); const val = table.columns.findIndex((x) => x.name === 'val'); assert.ok(table.rows.some((r) => String(r[val]).includes(t('climate.br18.grade.from', { list: 'C30/37' }))), 'the saved table says it too');
        // The tool: where the class came from, what is missing, and the count a value per storey needs.
        history.replaceState(null, '', location.pathname + location.search); await country.set('DK');
        const shell = await D.require('app').start(root); await f.waitFor(() => shell.store.get().datasets.some((x) => x.id === ds.id), 5000, 'in the store'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
        const at = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const there = (/** @type {string} */ sel, ms = 20000) => f.waitFor(() => at(sel), ms, sel); const row = (/** @type {string} */ key) => `[data-climate-material-row="${CSS.escape(key)}"]`;
        const pick = async (/** @type {string} */ sel, /** @type {string} */ v) => { const el = await there(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        await there('[data-climate-result]', 60000); await pick('[data-climate-view]', 'materials');
        const badge = await there(`${row('m:betong grund')} [data-climate-grade="C30/37"]`); assert.ok(badge.textContent.includes('C30/37') && badge.textContent.includes('StrengthClass'), badge.textContent); assert.equal(at(`${row('m:betong grund')} [data-climate-material]`).value, '#D9012');
        assert.ok(at(`${row('m:betong')} [data-climate-grade]`) && at(`${row('m:betong')} [data-climate-asks="grade"]`).textContent === t('climate.br18.asks.missing.grade.some'), 'the third wall waits'); assert.ok(!at(`${row('m:betong c20/25')} [data-climate-grade]`), 'the name said it');
        const select = `${row('m:betong')} [data-climate-material]`; const own = at(select).value; assert.equal(at(select).options.find((/** @type {any} */ o) => o.value === own).label, t('climate.br18.grade.each'));
        await pick(select, '#D9011'); await f.waitFor(() => at(select) && at(select).value === '#D9011' && !at(`${row('m:betong')} [data-climate-asks]`), 20000, 'one row for them all'); assert.equal((await climate.choices(ds.id, 'br18'))['m:betong'], '#D9011');
        await pick(select, ''); await f.waitFor(() => at(select) && at(select).value === '', 20000, 'none');
        await climate.choose(ds.id, { 'm:betong': null }, 'br18');
        // A lift counted per storey.
        const liftRow = row('m:hiss'); await pick(`${liftRow} [data-climate-material]`, '#G9010'); await there(`${liftRow} [data-climate-asks="floor"]`); assert.equal(at(`${liftRow} [data-climate-times]`).getAttribute('label'), t('climate.br18.asks.floor'));
        await pick(`${liftRow} [data-climate-times]`, '0'); await f.waitFor(() => at(`${liftRow} [data-climate-times]`).error, 5000, 'no count'); await pick(`${liftRow} [data-climate-times]`, '6'); await f.waitFor(() => at(liftRow) && !at(`${liftRow} [data-climate-asks]`), 20000, 'counted');
        assert.equal((await climate.choices(ds.id, 'br18'))[composite.timesKeyOf('m:hiss')], '6'); assert.ok(!/climate\.|undefined|NaN/.test(at('[data-climate-result="materials"]').parentElement.textContent));
      } finally { root.remove(); await country.set(before); D.require('viz/model-draw').clearCache(); for (const id of ids) await datasets.remove(id).catch(() => {}); }
    });
    return 'ok';
  }, 180000);

  test('climate br18: the rest of a layer has its own λ to give and its own transport in the materials\' row (P-2231, P-2241)', async (assert) => {
    const br18 = await load(); const climate = D.require('analysis/climate'); const composite = D.require('analysis/climate-composite'); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const before = country.choice(); const t = D.t;
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'regelvagg.ifc', storeys: ['Plan 1'] }); const wall = m.add(`IFCWALL('${m.G()}',$,'Regelvägg',$,$,#${m.place()},$,$,.STANDARD.)`); m.contain(m.storeys[0], [wall]); m.quantities([wall], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 10] });
    m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,${m.list([wall])},#${m.add("IFCMATERIAL('Reglar med isolering',$,$)")})`); const key = 'm:reglar med isolering'; const rest = composite.restKeyOf(key);
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const ids = /** @type {string[]} */ ([]);
    await apart(async () => {
      try {
        await br18.take(await books()); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Regelhuset'); ids.push(ds.id); history.replaceState(null, '', location.pathname + location.search); await country.set('DK');
        const shell = await D.require('app').start(root); await f.waitFor(() => shell.store.get().datasets.some((x) => x.id === ds.id), 5000, 'in the store'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
        const at = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(`[data-climate-material-row="${key}"] ${sel}`)); const pick = async (/** @type {string} */ sel, /** @type {string} */ v) => { const el = await f.waitFor(() => at(sel), 20000, sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        await f.waitFor(() => root.querySelector('[data-climate-result]'), 60000, 'the tool'); const view = /** @type {any} */ (root.querySelector('[data-climate-view]')); view.value = 'materials'; view.dispatchEvent(new Event('change', { bubbles: true }));
        await pick(`[data-climate-material="${key}"]`, '#G9005'); await pick('[data-climate-share]', '10'); await pick(`[data-climate-material="${rest}"]`, '#D9003');
        const field = '[data-climate-lambda="#D9003"]'; await f.waitFor(() => at(field) && at('[data-climate-lambda-state="missing"]'), 20000, 'the rest lacks its λ'); await pick(field, '7'); assert.equal(at(field).error, t('climate.br18.lambda.err'));
        await pick(field, '0,04'); await f.waitFor(() => at('[data-climate-lambda-state="ok"]') && at(field) && !at(field).error, 20000, 'the λ kept'); assert.equal((await br18.db('m')).resources.find((r) => r.id === '#D9003').lambda, 0.04);
        await f.waitFor(() => at('[data-climate-composite-state="share"]'), 20000, 'the share counted'); assert.ok(!(root.textContent || '').includes(t('climate.note.composite', { n: 1 })), 'a layer with its share and its rest is not said to be counted whole');
        const said = /** @type {any} */ (at('.dm-grow')).getBoundingClientRect(); for (const badge of at('.dm-grow').querySelectorAll('dm-badge')) assert.ok(badge.getBoundingClientRect().right <= said.right + 1, `the state "${badge.textContent}" stays in its column`);
        const own = at(`[data-climate-transport="${rest}"]`); assert.equal(own.textContent.trim(), t('climate.transport.rest')); assert.ok(at(`[data-climate-transport="${key}"]`), 'and the layer\'s own beside it');
        own.click(); const dialog = await f.waitFor(() => document.querySelector('dialog[open]'), 5000, 'the transport of the rest'); assert.ok((dialog.textContent || '').includes(t('climate.composite.rest.of', { name: 'Reglar med isolering' })), dialog.textContent || ''); assert.ok((dialog.textContent || '').includes(t('climate.br18.transport.help')) && !/BFS/.test(dialog.textContent || '') && !dialog.querySelector('[data-transport="unit"]'), 'no Swedish rule by the Danish values, no unit before the fuel (P-2296)'); /** @type {any} */ (dialog).close();
        assert.ok(!/climate\.|undefined|NaN/.test(root.textContent || ''));
      } finally { root.remove(); await country.set(before); D.require('viz/model-draw').clearCache(); for (const id of ids) await datasets.remove(id).catch(() => {}); }
    });
    return 'ok';
  }, 180000);

  test('climate br18: GWP-total for the whole life, never added to GWP-GHG', async (assert) => {
    const br18 = await load(); const climate = D.require('analysis/climate'); const life = D.require('analysis/climate-life'); const declaration = D.require('analysis/climate-declaration'); const transport = D.require('analysis/climate-transport');
    await apart(async () => {
      await br18.take(await books()); await br18.setYear('m', 2050); const db = await br18.db('m');
      const post = (id, key, name, volume, rule = 'frame') => ({ id, key, label: name, name, category: 'barande', rule, volume, area: null, mass: null });
      const posts = [post(1, 'm:betong', 'Betong', 1), post(2, 'm:isolering', 'Mineralull', 2), post(3, 'm:ror', 'Rör av stål', 0.01, 'services')]; const choices = { 'm:betong': '#D9001', 'm:isolering': '#D9003', 'm:ror': '#G9005' };
      assert.equal(climate.suggest('Betongvägg', db.resources, ['volume'])[0], undefined, 'no word fits'); assert.equal(climate.suggest('Betong C30', db.resources, ['volume'])[0].id, '#D9001', 'proposed in Swedish for the Danish name');
      let rows = climate.compute(posts, { db, choices }); assert.deepEqual([rows[0].gwp.a1a3, rows[0].gwp.a4, rows[1].gwp], [200, null, null], 'and insulation without a λ is not counted');
      const count = (more = {}) => life.build(Object.assign({ rows, lives: new Map([[1, 25]]), entries: {}, choice: life.cleanChoice(more.pick || {}), siteEnergy: { rows: [], total: 0, counted: 0 }, area: 10, db }, more)); const at = (d, id) => d.modules.find((m) => m.id === id).value;
      let d = count(); assert.deepEqual(['a1a3', 'c1', 'c3', 'c4'].map((id) => at(d, id)), [200 + 117, null, 20, 10]); assert.ok(near(at(d, 'b4'), 230) && near(at(d, 'd1'), -80 - 39), 'replaced once with the table\'s end of life: ' + at(d, 'b4') + ', ' + at(d, 'd1'));
      assert.ok(life.open(d).find((x) => x.id === 'indicator').text.includes('BR18'));
      // A value in another indicator is not added; one in GWP-total goes before the table's.
      const entry = (indicator) => ({ 'm:betong': life.cleanEntry({ source: 'EPD-P', unitId: 'kg', indicator, values: { c1: 0.01, c4: 0.02 } }) });
      d = count({ entries: entry('GWP-GHG') }); assert.deepEqual([d.reasons.get('m:betong'), at(d, 'c1'), at(d, 'c4')], ['basis', null, 10]); d = count({ entries: entry('GWP-total') }); assert.deepEqual([d.reasons.size, at(d, 'c1'), at(d, 'c4')], [0, 20, 40]);
      const epd = (indicator, basis, perUnit = 0.05) => declaration.specificOf(posts, new Map(), { 'm:betong': { number: 'P', perUnit, unitId: 'kg', indicator, reviewed: true } }, basis)(posts[0], { mass: 2000, amount: 2000 }, null);
      assert.deepEqual([epd('GWP-GHG', 'br18').reason, epd('GWP-total', 'br18').a1a3, epd('GWP-total', 'br18', -0.05).a1a3, epd('GWP-total', '').reason, epd('GWP-GHG', '').a1a3], ['basis', 100, -100, 'uptake', 100]);
      // The standard values stand for the installations of the model.
      d = count({ pick: { standard: { ids: ['#S9001'], area: null } } }); assert.deepEqual([d.standard[0].reason, at(d, 'a1a3')], ['heated', 200]); d = count({ pick: { standard: { ids: ['#S9001'], area: 100 } } });
      assert.ok(near(at(d, 'a1a3'), 200 + 50) && near(at(d, 'c3'), 20 + 100) && near(at(d, 'd1'), -80 - 150) && near(d.standard[0].gwp, 150), 'per m² and year, for 50 years');
      const table = life.table(d, db, {}, []); assert.ok(table.rows.every((r) => r.length === 5) && !/climate\.|undefined|NaN/.test(JSON.stringify(table)), JSON.stringify(table));
      // Energy: kWh from table 8.1; a fuel only in its own unit.
      d = count({ pick: { energy: [{ resource: 'br18:El', kwh: 1000 }, { resource: '8', kwh: 1000 }] } }); assert.ok(near(at(d, 'b6'), 1000 * 0.1 * 50) && d.energy[1].reason === 'factor', 'Boverket\'s electricity is not here');
      const diesel = transport.energyResource(db, 'br18:Diesel:liter'); assert.deepEqual([transport.energyFactor(diesel, 'liter'), transport.energyFactor(diesel, 'kWh'), declaration.energyUnits(diesel)], [1, null, ['liter']]);
      // What is entered with each database is kept apart; the choices of resource too (climate-kept).
      await declaration.setSite('m', { area: 10, energy: [{ resource: '8', amount: 1, unit: 'kWh' }] }); assert.deepEqual((await declaration.site('m', 'br18')).energy, []); await declaration.setSite('m', { energy: [{ resource: 'br18:El', amount: 2, unit: 'kWh' }] }, 'br18');
      assert.deepEqual([(await declaration.site('m')).energy[0].resource, (await declaration.site('m', 'br18')).energy[0].resource, (await declaration.site('m', 'br18')).area], ['8', 'br18:El', 10]);
      await life.keep('m', { count: 'decimal', energy: [{ resource: '8', kwh: 5 }] }); assert.deepEqual([(await life.choice('m', 'br18')).count, (await life.choice('m', 'br18')).energy.length], ['decimal', 0]); await life.keep('m', { count: 'whole' }, 'br18'); assert.equal((await life.choice('m')).count, 'decimal');
    });
  });

  test('climate br18: chosen in the climate tool under Danish rules, from the files to the limit', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const before = country.choice(); const files = D.require('platform/files'); const pickFiles = files.pick; const made = [];
    for (const x of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (x).close();
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    await apart(async () => {
      try {
        history.replaceState(null, '', location.pathname + location.search); await country.set('SE');
        const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'dansk.ifc'), { format: 'model' }, null, 'Kvarnen B-modell'); made.push(ds.id); await D.require('analysis/climate-declaration').setSite(ds.id, { area: 80, areaFrom: 'person' });
        const shell = await D.require('app').start(root); await f.waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
        const at = (sel) => /** @type {any} */ (root.querySelector(sel)); const there = (sel, ms = 20000) => f.waitFor(() => at(sel), ms, sel); const press = (el) => (el.querySelector('button') || el).click();
        const pick = async (sel, v) => { const el = await there(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        await there('[data-climate-result="summary"]', 60000); assert.ok(!at('[data-climate-source]'), 'no Danish values under Swedish rules');
        await country.set('DK'); await pick('[data-climate-view]', 'materials'); await pick('[data-climate-source]', 'br18'); await there('[data-climate-br18-take]');
        assert.ok(at('[data-climate-db]').textContent === D.t('climate.br18.none') && !at('[data-climate-value]') && !at('[data-climate-fetch]'), 'nothing to fetch, no choice of value');
        assert.ok(Array.from(root.querySelectorAll('[data-climate-br18-page]')).every((x) => /^https:\/\/www\.bygningsreglementet\.dk\//.test(/** @type {any} */ (x).dataset.climateBr18Page)));
        files.pick = async () => books(); press(at('[data-climate-br18-take]')); await f.waitFor(() => at('[data-climate-db]') && at('[data-climate-db]').textContent.includes('tabel-7-prov.xlsx'), 20000, 'the file and its edition');
        await f.waitFor(() => Array.from(root.querySelectorAll('.dm-right p')).some((x) => /GWP-total/.test(x.textContent || '')), 20000, 'the inspector says which values are used');
        // The model's insulation, first a row without a λ.
        const row = await f.waitFor(() => Array.from(root.querySelectorAll('[data-climate-material]')).find((x) => /** @type {any} */ (x).options.some((o) => o.value === '#D9003')), 20000, 'a material by volume'); const key = /** @type {any} */ (row).dataset.climateMaterial; const line = `[data-climate-material-row="${CSS.escape(key)}"]`;
        await pick(`[data-climate-material="${CSS.escape(key)}"]`, '#D9003'); await there(`${line} [data-climate-lambda-state="missing"]`); await pick(`${line} [data-climate-lambda]`, '0,03'); await there(`${line} [data-climate-lambda-state="ok"]`);
        await pick('[data-climate-view]', 'life'); await there('[data-life-module="a1a3"]'); await f.waitFor(() => at('[data-life-module="a1a3"]').dataset.value !== '', 20000, 'counted'); assert.ok(at('[data-life-module="c3"]').dataset.value !== '' && at('[data-life-open="indicator"]').textContent.includes('BR18'));
        const was = Number(at('[data-life-module="a1a3"]').dataset.value); await pick('[data-life-heated]', '80'); await there('[data-life-standard]'); const box = await f.waitFor(() => (at('[data-life-heated]').value === '80' ? at('[data-life-standard="#S9001"]') : null), 20000, 'the area kept'); box.click();
        await f.waitFor(() => { const m = at('[data-life-module="a1a3"]'); return m && Math.abs(Number(m.dataset.value) - was - 0.01 * 80 * 50) < 0.01; }, 20000, 'the standard value');
        press(await there('[data-life-energy-add]')); await pick('[data-life-energy="0"] [data-life="kwh"]', '1000'); await f.waitFor(() => at('[data-life-module="b6"]') && at('[data-life-module="b6"]').dataset.status === 'whole', 20000, 'the energy');
        assert.ok(!at('[data-life-energy="0"] [data-life="resource"]').options.some((o) => /Diesel/.test(o.label)), 'fuel by weight is no energy in use'); assert.ok(await there('[data-life-limit="dk-climate-br18-2025"]'));
        const shown = at('[data-climate-result="life"]').textContent; assert.ok(!/climate\.|undefined|NaN/.test(shown), shown);
        // The other views count with the same values as the tool, and say so (P-2213).
        const live = await D.ensure(['kontrollera'], () => D.require('analysis/live-figures')); const board = D.require('analysis/model-board'); const values = D.require('analysis/logbook-values'); const figure = async () => (await live.of(ds.id, ['climate'])).figures[0];
        const drawn = await figure(); const card = await board.climateOf(shell.store.get().datasets.find((d) => d.id === ds.id)); assert.ok(Math.abs(drawn.value * 1000 - card.total.total) < 0.001 && drawn.value > 0, `${drawn.value} t, ${card.total.total} kg`); assert.ok([drawn.source, card.source].every((x) => x.includes('GWP-total') && x.includes('BR18')), drawn.source);
        const logged = (await values.compute(ds.id)).values.find((v) => v.id === 'climate.total'); assert.ok(Math.abs(logged.value * 80 - Number(at('[data-life-sum]').dataset.lifeSum)) < 1, `${logged.value} per m², ${at('[data-life-sum]').dataset.lifeSum} in all`); assert.ok(logged.basis.includes('GWP-total') && logged.method.startsWith('gwp-total/'), 'and is never compared with Boverket\'s');
        // Back to Boverket's: its own choices, and nothing of the Danish.
        await pick('[data-climate-source]', 'boverket'); await there('[data-climate-fetch]'); await f.waitFor(() => at('[data-climate-result="life"]') && !at('[data-life-energy="0"]') && !at('[data-life-standard]'), 20000, 'kept apart');
        assert.equal((await figure()).missing, 'climate', 'read anew: Boverket\'s database is not here'); await D.require('analysis/climate-br18').forget(); await D.require('analysis/climate-br18').setSource('br18'); assert.equal((await figure()).missing, 'climatebr18');
      } finally {
        files.pick = pickFiles; root.remove(); await country.set(before); D.require('viz/model-draw').clearCache(); for (const id of made) await datasets.remove(id).catch(() => {});
      }
    });
    return 'ok';
  }, 240000);
})();
