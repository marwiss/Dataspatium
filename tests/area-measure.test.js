// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the measured areas (P-386, analysis/area-core and analysis/area-measure): the inner wall between two rooms, thin and
 * thick; the sloping ceiling's 1.90 m line and the 0.60 m past it; Atemp without a rule of height and without an unheated garage;
 * the stair opening; what is assumed of rooms that do not say it; and the measured table in Analysera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const mod = (name) => D.ensure(['draw'], () => D.require(name));
  const near = (assert, got, want, by, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= by, `${what}: ${got}, expected ${want} ± ${by}`);
  /** A box as triangles. */
  const box = (x, y, z, X, Y, Z) => ({ pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  const room = (id, body, more = {}) => Object.assign({ id, warm: true, use: 'BOA', unit: '' }, body, more);
  const wall = (body, external) => Object.assign(body, { external });
  /** Outer walls 0.30 m thick around an inside of 10 by 5 m. */
  const outer = () => [wall(box(-0.3, -0.3, 0, 10.3, 0, 2.5), true), wall(box(-0.3, 5, 0, 10.3, 5.3, 2.5), true), wall(box(-0.3, 0, 0, 0, 5, 2.5), true), wall(box(10, 0, 0, 10.3, 5, 2.5), true)];

  test('measured areas: inner walls, a heated and an unheated room, and the outer walls\' outside (P-386)', async (assert) => {
    const { dataspatiumAreaCore } = await mod('analysis/area-core');
    const run = (rooms, walls, stairs = []) => dataspatiumAreaCore({ cells: 200000, storeys: [{ name: 'Plan 1', rooms, walls, stairs }] }).storeys[0];
    const thin = run([room(1, box(0, 0, 0, 4, 5, 2.5)), room(2, box(4.2, 0, 0, 10, 5, 2.5), { use: 'BIA' })], outer().concat([wall(box(4, 0, 0, 4.2, 5, 2.5), false)]));
    near(assert, thin.bta, 59.36, 0.6, 'BTA to the outer walls\' outside');
    near(assert, thin.bra, 50, 0.4, 'BRA with the inner wall');
    near(assert, thin.net, 49, 0.4, 'the rooms alone');
    near(assert, thin.uses.BOA, 20, 0.3, 'BOA to the wall\'s side'); near(assert, thin.uses.BIA, 30, 0.4, 'the wall between BOA and BIA is BIA\'s');
    near(assert, thin.warm, 50, 0.4, 'Atemp with the inner wall');
    const thick = run([room(1, box(0, 0, 0, 4, 5, 2.5)), room(2, box(4.5, 0, 0, 10, 5, 2.5))], outer().concat([wall(box(4, 0, 0, 4.5, 5, 2.5), false)]));
    near(assert, thick.bra, 49, 0.4, 'a wall over 0.30 m counts 0.15 m in from each side');
    near(assert, thick.warm, 50, 0.4, 'and whole in Atemp');
    const garage = run([room(1, box(0, 0, 0, 4, 5, 2.5)), room(2, box(4.2, 0, 0, 10, 5, 2.5), { warm: false, use: 'BIA' })], outer().concat([wall(box(4, 0, 0, 4.2, 5, 2.5), false)]));
    near(assert, garage.warm, 20, 0.3, 'the wall to an unheated room is the envelope\'s');
    assert.equal(run([room(1, box(0, 0, 0, 4, 5, 2.5))], []).bta, null, 'no BTA without walls');
    return 'ok';
  });

  test('measured areas: the sloping ceiling, a room that is too low, and the stair opening (P-386)', async (assert) => {
    const { dataspatiumAreaCore } = await mod('analysis/area-core');
    const run = (rooms, walls, stairs = []) => dataspatiumAreaCore({ cells: 200000, storeys: [{ name: 'Vind', rooms, walls, stairs }] }).storeys[0];
    // From 0 m at y = 0 to 3 m at y = 5: 1.90 m at 3.17 m, and 0.60 m past it at 2.57 m.
    const slope = { pos: [0, 0, 0, 10, 0, 0, 10, 5, 0, 0, 5, 0, 10, 5, 3, 0, 5, 3], ix: [0, 2, 1, 0, 3, 2, 0, 1, 4, 0, 4, 5, 1, 2, 4, 0, 5, 3, 3, 5, 4, 3, 4, 2] };
    const attic = run([room(1, slope)], outer());
    near(assert, attic.net, 24.33, 0.5, 'what is high enough and 0.60 m past it');
    near(assert, attic.warm, 50, 0.4, 'Atemp has no rule of height'); near(assert, attic.warmLow, 25.67, 0.6, 'and says how much is low');
    const crawl = run([room(1, box(0, 0, 0, 10, 5, 1.8))], outer());
    assert.deepEqual([crawl.net, crawl.bra], [0, 0], 'a room under 1.90 m does not count'); near(assert, crawl.low, 50, 0.4, 'and is told');
    // Four rooms' worth of floor around an opening of 2 by 1 m, with a stair in it and without.
    const ring = [box(0, 0, 0, 4, 5, 2.5), box(6, 0, 0, 10, 5, 2.5), box(4, 0, 0, 6, 2, 2.5), box(4, 3, 0, 6, 5, 2.5)].map((b, i) => room(i + 1, b));
    const open = run(ring, outer()); near(assert, open.bra, 48, 0.4, 'an opening is no floor'); near(assert, open.voids, 2, 0.3, 'and is told');
    const stair = run(ring, outer(), [box(4, 2, -1.5, 6, 3, 1)]);
    near(assert, stair.bra, 50, 0.4, 'the stair in its opening counts'); near(assert, stair.warm, 50, 0.4, 'in Atemp too');
    return 'ok';
  });

  test('measured areas: what is assumed of a room that does not say it (P-386)', async (assert) => {
    const m = await mod('analysis/area-measure');
    assert.deepEqual([m.celsius(21, ''), m.celsius(294.15, ''), m.celsius(null, '18,5 °C'), m.celsius(null, '')], [21, 21, 18.5, null], 'degrees, kelvin, text and nothing');
    const r = (id, name, more = {}) => Object.assign({ id, name, longName: '', kind: '', category: '', categoryFrom: '', temperature: null, zones: [] }, more);
    const rooms = [r(1, 'Sovrum'), r(2, 'Garage'), r(3, 'Garage', { temperature: 15 }), r(4, 'Förråd', { temperature: 5 }), r(5, 'Kök', { category: 'LOA', categoryFrom: 'zone', zones: [{ id: 9, names: ['A1', 'Lägenhet 1101'] }] })];
    assert.deepEqual(m.judge(rooms, 'warm').map((j) => [j.use, j.useFrom, j.warm, j.warmFrom, j.unit]),
      [['BOA', 'name', true, 'assumed', ''], ['BIA', 'name', false, 'none', ''], ['BIA', 'name', true, 'temperature', ''], ['', '', false, 'temperature', ''], ['LOA', 'zone', true, 'assumed', '9']], 'the model\'s word before the name\'s; a garage only by its temperature');
    assert.deepEqual(m.judge(rooms, 'none').map((j) => j.warm), [false, false, true, false, false], 'nothing assumed');
    assert.equal(m.judge([r(1, 'Kök')], 'warm')[0].use, '', 'no dwelling, no BOA assumed');
    return 'ok';
  });

  test('measured areas: a glass façade with its shape in its plates counts as a wall, a loose plate does not (P-386)', async (assert) => {
    const m = await mod('analysis/area-measure'); const datasets = D.require('data/datasets');
    const house = D.require('tests/house-fixture').house(); const made = [];
    const sides = ['S', 'N', 'V', 'O'].flatMap((k) => ['1', '2'].map((s) => house.ids[`Vagg ${k}${s}`]));
    const plates = sides.reduce((text, id) => text.replace(`#${id}=IFCWALL(`, `#${id}=IFCPLATE(`), house.text);
    const facade = `#99001=IFCCURTAINWALL('0Fasad0000000000000001',$,'Fasad',$,$,$,$,$,$);\n#99002=IFCRELAGGREGATES('0Fasad0000000000000002',$,$,$,#99001,(${sides.map((id) => '#' + id).join(',')}));\n`;
    const measure = async (text, name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return m.measure(ds.id, { assume: 'warm' }); };
    try {
      const walls = await measure(house.text, 'Vaggar'); near(assert, walls.bta, 2 * 8.4 * 5.4, 1.5, 'BTA of the house with walls');
      const end = plates.lastIndexOf('ENDSEC;');
      const glass = await measure(plates.slice(0, end) + facade + plates.slice(end), 'Glasfasad'); near(assert, glass.bta, walls.bta, 0.2, 'the same with a façade of plates');
      const loose = await measure(plates, 'Losa skivor'); assert.ok(loose.bta === null || loose.bta < walls.bta - 4, 'plates of no wall: ' + loose.bta);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('measured areas: a model\'s storeys and rooms, and the tab in Analysera (P-386)', async (assert) => {
    const m = await mod('analysis/area-measure');
    const datasets = D.require('data/datasets');
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, spaces: true });
    const kitchen = text.match(/#(\d+)=IFCSPACE\('[^']+',#(\d+),'101'/);
    const extra = ["#99001=IFCPROPERTYSINGLEVALUE('SpaceTemperatureMin',$,IFCTHERMODYNAMICTEMPERATUREMEASURE(20.),$);", `#99002=IFCPROPERTYSET('0Mata00000000000000001',#${kitchen[2]},'Pset_SpaceThermalRequirements',$,(#99001));`,
      `#99003=IFCRELDEFINESBYPROPERTIES('0Mata00000000000000002',#${kitchen[2]},$,$,(#${kitchen[1]}),#99002);`];
    let ds = null; const root = document.createElement('div');
    try {
      ds = await D.require('io/import').run(new File([text.replace('ENDSEC;\nEND-ISO-10303-21;', extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;')], 'matt.ifc'), { format: 'model' }, null, 'Mätta huset');
      const got = await m.measure(ds.id, { assume: 'warm' });
      assert.deepEqual(got.storeys.map((s) => s.name), ['Plan 1', 'Plan 2']);
      for (const s of got.storeys) { near(assert, s.net, 12, 0.2, s.name + ' the room of 4 × 3 m'); near(assert, s.warm, 12, 0.2, s.name + ' Atemp'); }
      assert.deepEqual([got.assumedWarm, got.unheated, got.assumedUse], [1, 0, 2], 'the bedroom\'s heating and both rooms\' use assumed');
      const strict = await m.measure(ds.id, { assume: 'none' });
      near(assert, strict.warm, 12, 0.2, 'only the kitchen says that it is heated');
      const table = m.tableOf(got, 'measured', t);
      assert.deepEqual([table.rows.length, table.rows[2][0], table.columns.map((c) => c.name).includes('boa_m2')], [3, t('areas.total'), true], 'the storeys, the whole and BOA');
      assert.ok(m.noteOf(got, t, String).includes(t('areas.m.source')), 'the sources are named');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
      document.body.appendChild(root);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'areas' } });
      shell.activate('analysera');
      const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-areas-by]'), 30000, 'Visa'));
      pick.value = 'measured'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => { const tb = /** @type {any} */ (root.querySelector('[data-model-result="areas"] dm-table')); return tb && tb.columns.some((x) => x.key === 'atemp_m2'); }, 60000, 'the measured storeys');
      assert.ok(root.querySelector('[data-areas-warm]'), 'the choice for rooms without a temperature');
    } finally { root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
