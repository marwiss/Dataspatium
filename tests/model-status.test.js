// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the elements' status as colours (PLAN 28.9, T5): the common property sets' Status read from a model, one group per value
 * with the theme's colours by what the value means, and a legend with the counts; elements without a status are left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('model status: the common Status as colour groups with the theme\'s colours and a legend', async (assert) => {
    const status = await D.ensure(['bearbeta'], () => D.require('data/model-status'));
    const tk = D.require('viz/theme').tokens();
    const out = status.groupsOf([[1, 'NEW'], [2, '.DEMOLISH.'], [3, 'existing'], [4, 'Monterad'], [5, ''], [1, 'NEW']]);
    assert.deepEqual(out.legend.map((l) => [l.status, l.n]), [['NEW', 1], ['EXISTING', 1], ['DEMOLISH', 1], ['MONTERAD', 1]], 'IFC\'s values first, then the project\'s own');
    const color = (st) => out.groups.find((g) => g.status === st).color;
    assert.ok(color('NEW') === tk.ok && color('DEMOLISH') === tk.error && color('EXISTING') === tk.palette[0], 'by what the value means');
    assert.ok(tk.palette.includes(color('MONTERAD')), 'another value takes the palette');
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    let meta = null;
    try {
      meta = await D.require('io/import').run(fixtures.ifcFile({ walls: 2, groups: true }), { format: 'model' }, null, 'Statushuset');
      const got = await status.of(meta.id);
      assert.deepEqual(got.legend.map((l) => [l.status, l.n]), [['NEW', 2], ['EXISTING', 2]], 'the first wall of each storey is new: ' + JSON.stringify(got.legend));
      const plain = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Utan status');
      try { assert.equal((await status.of(plain.id)).groups.length, 0, 'no status, no colours'); } finally { await datasets.remove(plain.id).catch(() => {}); }
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
  });
})();
