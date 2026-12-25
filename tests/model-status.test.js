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
    // Many numbers in intervals (P-977): round limits, the upper one in the interval, light to dark; words and few numbers as they are.
    const pairs = (list) => list.map((v, i) => /** @type {[number, any]} */ ([i + 1, v])); const nums = status.byNumber(pairs(Array.from({ length: 30 }, (_x, i) => String(i + 1))));
    assert.deepEqual(nums.legend.map((l) => [l.value, l.n]), [0, 5, 10, 15, 20, 25].map((v) => [`${v}\u2013${v + 5}`, 5])); assert.equal(new Set(nums.legend.map((l) => l.color)).size, 6);
    assert.equal(status.byNumber(pairs([1, 2, 3, 3, 2])), null); assert.equal(status.byNumber(pairs('abcdefghij'.split(''))), null);
    const skew = status.byNumber(pairs(Array.from({ length: 40 }, (_x, i) => i + 1).concat([100000]))); assert.ok(skew.legend.length >= 5 && Math.max(...skew.legend.map((l) => l.n)) < 15, 'one very large value does not hide the others: ' + JSON.stringify(skew.legend));
    assert.equal(skew.legend.reduce((n, l) => n + l.n, 0), 41, 'every element in one'); assert.deepEqual(status.groupsOfValues([[1, 'A']], [1, 2]).legend.map((l) => [l.value, l.n, !!l.missing]), [['A', 1, false], ['', 1, true]]);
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
      const said = await status.propertiesOf(meta.id); const st = said.find((p) => p.name === 'Status'); assert.ok(st && st.n === 4 && st.set, 'the properties with their sets and counts: ' + JSON.stringify(said));
      const by = await status.byProperty(meta.id, st); const total = (await D.require('data/model').rowsOf(meta.id, 'select id from data')).length;
      assert.deepEqual(by.legend.map((l) => [l.value, l.n, !!l.missing]), [['EXISTING', 2, false], ['NEW', 2, false], ['', total - 4, true]], 'and those without a value by themselves');
      assert.deepEqual((await status.byProperty(meta.id, st, by.groups[0].ids.concat([999999]))).legend.map((l) => l.n), [2, 2, 1], 'of the elements the view has');
      assert.deepEqual(status.propertyOf(status.propertyKey('Pset A', 'B|c')), { set: 'Pset A', name: 'B|c' }); assert.equal(status.propertyOf('class'), null);
      const plain = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Utan status');
      try { assert.equal((await status.of(plain.id)).groups.length, 0, 'no status, no colours'); } finally { await datasets.remove(plain.id).catch(() => {}); }
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
  });
})();
