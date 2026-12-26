// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands between drawings, models and the ground: a DXF drawing made a map layer with the system it names, without a layer,
 * and refused where its coordinates do not fit (P-2874); cut and fill against a slope counted by hand
 * (P-2875); setting-out points and those measured in (P-2880). Made-up places. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  commands.setStrict(true); const yes = { approve: async () => true };
  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  const refused = async (assert, name, args, text) => { const n = (await datasets.list('all')).length; const bad = await commands.run(name, args, yes); assert.ok(!bad.ok && bad.error === text, JSON.stringify([bad, text])); assert.equal((await datasets.list('all')).length, n, 'nothing made'); };
  /** Takes away what a test made. */
  const clean = async (before) => { await datasets.flushSaves(); for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); };
  const there = async () => new Set((await datasets.list('all')).map((d) => d.id));

  test('commands-ground: a drawing becomes a map layer in the system it names, without a layer, and never where it does not fit', async (assert) => {
    const before = await there();
    try {
      const line = { type: 'LineString', coordinates: [[674000, 6580100], [674050, 6580150]] };
      const from = await datasets.create({ name: 'Linjer', importOptions: { crs: 'EPSG:3006' }, columns: [{ name: 'slag', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Vag', JSON.stringify(line)], ['Punkt', 'POINT (674010 6580200)']] });
      const { blob } = await D.require('io/export').exportDataset(from.id, 'dxf', { units: 'mm', layer: 'slag' });
      const drawing = await D.require('io/import').run(new File([blob], 'karta.dxf'), { format: 'model' }, null, 'Kartritning');
      const all = await run(assert, 'create_layer_from_drawing', { dataset: 'Kartritning', crs: null, unit: null, without_layers: null, name: null });
      assert.deepEqual([all.rows, all.crs, all.crs_from, all.unit, all.unit_from], [2, 'EPSG:3006', 'file', 'mm', 'file']);
      const some = await run(assert, 'create_layer_from_drawing', { dataset: drawing.id, crs: 'EPSG:3006', unit: 'mm', without_layers: ['Punkt'], name: 'Bara vägar' });
      assert.deepEqual([some.name, some.rows, some.crs_from, some.unit_from], ['Bara vägar', 1, 'given', 'given']);
      const cols = (await datasets.columns(some.id)).map((c) => c.name); const row = (await datasets.allRows(some.id))[0]; assert.deepEqual(JSON.parse(row[cols.indexOf('geometry')]), line);
      const layers = ((await datasets.get(drawing.id)).model.layers || []).map((l) => l.name);
      await refused(assert, 'create_layer_from_drawing', { dataset: drawing.id, without_layers: ['Hus'] }, t('commands.err.among', { what: 'Hus', name: 'Kartritning', list: layers.join(', ') }));
      const bad = await commands.run('create_layer_from_drawing', { dataset: drawing.id, unit: 'km' }, yes); assert.ok(!bad.ok && bad.error.includes('SWEREF 99 TM'), bad.error);
      await refused(assert, 'create_layer_from_drawing', { dataset: from.id }, t('commands.err.drawing', { name: 'Linjer' }));
    } finally { await clean(before); }
    return 'ok';
  }, 60000);
  test('commands-ground: cut and fill against a slope, by plot, with a level of its own, and kept as a layer with a picture', async (assert) => {
    const before = await there(); const geo = D.require('data/geo'); const [E, N] = [512000, 6571000];
    const ll = (x, y) => geo.swerefToWgs84(E + x, N + y); const box = (x, y, w, h) => JSON.stringify({ type: 'Polygon', coordinates: [[ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)]] });
    const near = (got, want, by, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= by, `${what}: ${got}, expected ${want}`);
    try {
      await D.ensure(['raster'], () => null);
      const file = D.require('tests/fixtures/geotiff').file({ width: 60, height: 50, bands: 1, bits: 32, format: 'float', geo: { res: 2, east: E - 10, north: N + 60, epsg: 3006 }, pixel: (x) => [50 + (x * 2 + 1 - 10) * 0.1] }, 'mark.tif');
      const ground = await D.require('data/raster').importFiles([file], {}, 'Sluttningen');
      const layer = (name, rows) => datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'plan', type: 'number' }, { name: 'geometri', type: 'text' }], rows });
      const houses = await layer('Terrasser', [['Hus A', 51, box(0, 0, 40, 20)], ['Hus B', null, box(0, 25, 40, 20)]]); await layer('Tomter', [['Tomt 1', null, box(-5, -5, 60, 28)]]);
      // The slope rises from 50 to 54 m over 40 m: at 51 m cut 900 and fill 100, at 50 m cut 1 600.
      const args = { dataset: 'Terrasser', ground: 'Sluttningen', level: 50, level_column: 'plan', planned: null, plots: 'Tomter', factor: 1.2 };
      const got = await run(assert, 'compute_earthworks', Object.assign({ limit: null }, args));
      assert.deepEqual(got.areas.map((x) => [x.name, x.level, x.level_from]), [['Hus A', 51, 'own'], ['Hus B', 50, 'given']]); near(got.areas[0].cut, 900, 10, 'cut'); near(got.areas[0].fill, 100, 5, 'fill'); near(got.areas[1].cut, 1600, 15, 'the other');
      near(got.total.loose, got.total.cut * 1.2, 0.2, 'loose'); assert.deepEqual(got.plots.map((p) => p.name), ['Tomt 1', null]); near(got.plots[0].cut, 900, 10, 'the plot'); assert.ok(got.basis[0] === t('earthworks.basis') && got.basis.length === 2 && !got.truncated, JSON.stringify(got.basis));
      const even = await run(assert, 'compute_earthworks', { dataset: houses.id, ground: ground.id, limit: 1 }); assert.deepEqual([even.areas[0].level_from, even.areas.length, even.truncated, even.total.loose], ['balance', 1, true, null]);
      const kept = await run(assert, 'create_earthworks_layer', Object.assign({ picture: true, name: null }, args));
      assert.deepEqual([kept.name, kept.rows, kept.picture.name], [t('earthworks.name.data', { name: 'Terrasser' }), 4, t('earthworks.name.picture', { name: 'Terrasser' })]); assert.equal((await datasets.get(kept.picture.id)).kind, 'raster');
      await refused(assert, 'create_earthworks_layer', { dataset: houses.id, ground: houses.id }, t('ground.err.source')); await refused(assert, 'create_earthworks_layer', { dataset: houses.id, ground: ground.id, level_column: 'höjd' }, t('commands.err.among', { what: 'höjd', name: 'Terrasser', list: 'plan' }));
    } finally { await clean(before); }
    return 'ok';
  }, 120000);
  test('commands-ground: setting-out points of a model, and those measured in held against them', async (assert) => {
    const before = await there();
    try {
      const m = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText()], 'utsattning.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Utsättningshuset');
      const args = { dataset: 'Utsättningshuset', ifc_class: 'IfcWall', elements: null, grid: null, storey: null, prefix: 'P' };
      const made = await run(assert, 'create_setting_out_points', Object.assign({ name: null }, args));
      assert.ok(made.points >= 4 && made.name === t('setout.name', { name: 'Utsättningshuset' }) && made.without === 0, JSON.stringify(made));
      const cols = (await datasets.columns(made.id)).map((c) => c.name); const rows = await datasets.allRows(made.id); const at = (n) => cols.indexOf(n); assert.ok(rows.length === made.points && rows[0][at('punkt')] === 'P1');
      const guid = String(rows[0][at('guid')]); const some = await run(assert, 'create_setting_out_points', { dataset: m.id, elements: [guid, 'finnsinte'], grid: false, name: 'En vägg' }); assert.ok(some.points >= 4 && some.points <= made.points && some.without === 1 && some.name === 'En vägg', JSON.stringify(some));
      // Measured in: the first 30 mm off, the last not at all.
      const [x, y, z] = made.crs ? ['ost', 'nord', 'hojd'] : ['x', 'y', 'z'];
      const list = await datasets.create({ name: 'Inmätt', columns: [{ name: 'Punkt', type: 'text' }, { name: 'E', type: 'number' }, { name: 'N', type: 'number' }, { name: 'H', type: 'number' }], rows: rows.slice(0, -1).map((r, i) => [r[at('punkt')], r[at(x)] + (i ? 0 : 0.03), r[at(y)], r[at(z)]]) });
      const got = await run(assert, 'compare_setting_out', Object.assign({ measured: 'Inmätt', tolerance_mm: 10 }, args));
      assert.deepEqual([got.compared, got.not_measured, got.unknown, got.outside, got.points.map((p) => [p.number, p.off_plan_mm])], [made.points - 1, 1, 0, 1, [['P1', 30]]]);
      const n = (await datasets.list('all')).length; assert.equal((await run(assert, 'compare_setting_out', Object.assign({}, args, { measured: list.id, tolerance_mm: 50 }))).outside, 0); assert.equal((await datasets.list('all')).length, n, 'nothing kept');
      const above = await run(assert, 'create_setting_out_points', Object.assign({}, args, { ifc_class: 'IfcBuildingElement', name: 'Alla byggdelar' })); assert.ok(above.points >= made.points, 'a class stands for its subclasses: ' + above.points);
      const typo = await commands.run('create_setting_out_points', { dataset: m.id, ifc_class: 'IfcWal', grid: false }, yes); assert.ok(!typo.ok && typo.error.startsWith('IfcWal'), typo.error);
      await refused(assert, 'create_setting_out_points', { dataset: m.id, ifc_class: 'IfcPile', grid: false }, t('setout.none')); const bad = await commands.run('create_setting_out_points', { dataset: m.id, ifc_class: 'IfcWall', storey: 'Plan 99' }, yes); assert.ok(!bad.ok && bad.error.startsWith('Plan 99'), bad.error);
    } finally { await clean(before); }
    return 'ok';
  }, 120000);
})();
