// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands between drawings, models and the ground: a DXF drawing made a map layer with the system it names, without a layer,
 * and refused where its coordinates do not fit (P-2874). Made-up places. No network.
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
  // --- next
})();
