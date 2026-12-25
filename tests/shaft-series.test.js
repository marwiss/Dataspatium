// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of a shaft through several slabs and of numbering in series (P-122: data/shaft, ui/bearbeta/number-series). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => new Promise((resolve, reject) => { D.ensure(['ai'], resolve).catch(reject); });
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  test('shaft: an opening in each slab above, below or both, in each storey\'s own plane; a roof\'s slabs, partial slabs and another building are left alone', async (assert) => {
    await load();
    const shaft = D.require('data/shaft');
    const slab = (id, ring, more = {}) => Object.assign({ id, type: 'IfcSlab', rings: [ring] }, more);
    const plan = (outlines, origin = [0, 0, 0], angle = 0) => ({ frame: { origin, angle }, outlines });
    const storeys = [
      { key: 'Plan 1', elevation: 0, plan: plan([slab(11, rect(0, 0, 10, 8)), { id: 12, type: 'IfcSpace', rings: [rect(0, 0, 10, 8)] }]) },
      { key: 'Plan 2', elevation: 3, plan: plan([slab(21, rect(0, 0, 10, 8))]) },
      // Turned a quarter and moved: the same slab in the world, x from 0 to 10 and y from 0 to 8.
      { key: 'Plan 3', elevation: 6, plan: plan([slab(31, rect(0, -10, 8, 10))], [0, 0, 6], Math.PI / 2) },
      { key: 'Plan 4', elevation: 9, plan: plan([slab(41, rect(0, 0, 2.5, 8))]) },
      { key: 'Tak', elevation: 12, plan: plan([slab(51, rect(0, 0, 10, 8), { whole: 50 })]) },
      { key: 'Plan 5', elevation: 15, plan: null },
      { key: 'Granne', elevation: 3, building: 'B', plan: plan([slab(61, rect(0, 0, 10, 8))]) },
    ];
    const input = { storeys, ops: [{ tool: 'create_slab', ref: 'new-4', storey: 'Tak', outline: rect(0, 0, 10, 8) }], from: 'Plan 2', slab: 21, outline: rect(2, 2, 1, 2) };
    const all = shaft.through(Object.assign({ reach: 'all' }, input));
    assert.deepEqual(all.steps.map((x) => x.slab_id), [11, 31, 'new-4'], 'the slabs from the lowest up, the change set\'s too');
    assert.deepEqual(all.steps[1].outline.map((p) => p.map((v) => Math.round(v * 1000) / 1000 + 0)), [[2, -2], [2, -3], [4, -3], [4, -2]], 'in the turned storey\'s plane');
    assert.deepEqual([all.part, all.unread], [['Plan 4'], ['Plan 5']], 'what was left alone is said');
    assert.deepEqual(shaft.through(Object.assign({ reach: 'down' }, input)).steps.map((x) => x.slab_id), [11], 'below only');
    const writeTools = D.require('ai/write-tools');
    assert.ok(writeTools.call(writeTools.create('x'), 'create_slab_opening', all.steps[0]).ok, 'which the change set takes');
    return 'ok';
  });

  test('number series: the digits of the first number are kept, the order is the marking\'s, the names\' or the place\'s, and the steps are set_attributes', async (assert) => {
    await load();
    const series = D.require('ui/bearbeta/number-series'); const writeTools = D.require('ai/write-tools');
    assert.deepEqual(series.marks({ prefix: 'D-', start: '09', suffix: 'a' }, 3), ['D-09a', 'D-10a', 'D-11a']);
    assert.equal(series.marks({ prefix: '', start: '1a', suffix: '' }, 2), null, 'no number');
    // Two storeys; on the lower one a row at the top of the plan (y about 8) and one below it.
    const at = { 1: [5, 8.2, 1], 2: [1, 8, 1.1], 3: [3, 0, 1], 4: [0, 9, 4] };
    const elements = [{ id: 4, name: 'Dörr 10' }, { id: 1, name: 'Dörr 2' }, { id: 3, name: 'Dörr 1' }, { id: 2, name: 'Dörr 3' }];
    const centre = (id) => at[id];
    assert.deepEqual(series.ordered(elements, 'marked', centre).map((e) => e.id), [4, 1, 3, 2]);
    assert.deepEqual(series.ordered(elements, 'name', centre).map((e) => e.id), [3, 1, 2, 4], '2 before 10');
    assert.deepEqual(series.ordered(elements, 'place', centre).map((e) => e.id), [2, 1, 3, 4], 'the lower storey first, down the plan, from the left');
    const part = series.create({ elements, centre, max: 3, render: () => {} });
    assert.deepEqual(part.steps(), { steps: [] }, 'nothing chosen, no step');
    Object.assign(part.state, { attribute: 'tag', prefix: 'D-', order: 'place' });
    const row = part.row();
    assert.equal(row.querySelector('[data-number-series-preview]').textContent, 'D-01, D-02 … D-04', 'what it gives');
    const steps = part.steps().steps;
    assert.deepEqual(steps.map((x) => x.args.items), [[{ id: 2, tag: 'D-01' }, { id: 1, tag: 'D-02' }, { id: 3, tag: 'D-03' }], [{ id: 4, tag: 'D-04' }]], 'in steps of at most what one takes');
    assert.ok(steps.every((x) => writeTools.call(writeTools.create('x'), x.tool, x.args).ok), 'which the change set takes');
    part.state.start = 'x';
    assert.equal(part.steps().error, D.t('numberseries.err.start'));
    return 'ok';
  });
})();
