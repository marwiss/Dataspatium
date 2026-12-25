// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a schedule kept as a baseline and held against it (P-958): data/schedule-baseline, and Grundplan in Tidplan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/strip-fixture');

  test('baseline: a schedule copied as steps, whole or in parts, and held against the plan of now', async (assert) => {
    await D.ensure(['ai']);
    const schedule = D.require('data/model-schedule'); const baseline = D.require('data/schedule-baseline'); const w = D.require('ai/write-tools');
    const model = await schedule.load(fixture.file(fixture.PLAN.concat(fixture.KEPT)));
    const got = baseline.steps(model, 9001, { name: 'Kopia', into: null, room: 200 });
    assert.deepEqual([got.steps, got.tasks, got.left], [[{ tool: 'copy_work_schedule', args: { schedule: 9001, name: 'Kopia', identification: null, predefined_type: 'BASELINE' } }], 4, 0], 'one step, whatever its size');
    const cs = w.create('x'); for (const x of got.steps) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
    const full = baseline.steps(model, 9001, { name: 'Kopia', into: null, room: 0 }); assert.deepEqual([full.steps.length, full.tasks, full.left], [0, 0, 4], 'no room in Ändringar');
    // The rest of one begun: what it lacks, after what it has.
    const rest = baseline.steps(model, 9001, { name: '', into: 9002, room: 200 });
    assert.deepEqual([rest.tasks, rest.steps[0].args.schedule, rest.steps[0].args.name, rest.steps[0].args.after], [1, 9002, 'Tak', [9110]]);
    assert.deepEqual(rest.steps.slice(1), [{ tool: 'link_tasks', args: { from: 'new-1', to: 9113, type: 'FINISH_START', lag: 0 } }], 'and what it has already that follows it');
    const held = baseline.compare(model, 9001, 9002);
    assert.deepEqual([held.rows.map((r) => [r.task.name, r.start, r.finish]), held.added.map((k) => k.name), held.gone.length, held.end], [[['Grund', 0, 0], ['Stomme', 0, 2], ['Klart', 2, 2]], ['Tak'], 0, 2]);
    assert.deepEqual([baseline.baselines(model).map((x) => x.id), baseline.nameFor(model, 'grundplan')], [[9002], 'grundplan (2)']);
    return 'ok';
  }, 60000);

  test('schedule in Bearbeta: Grundplan draws the plan kept under the one of now, and adds what it lacks', async (assert) => {
    await fixture.open('schedule4d', async ({ root, q, steps, bare }) => {
      D.require('tests/open-check').schedule(document, 'baseline');
      await fixture.waitFor(() => q('[data-baseline-diff="2"]'), 10000, 'the difference');
      assert.equal(q('[data-baseline-task="9011"]').getAttribute('data-days'), '0,2');
      assert.equal(root.querySelectorAll('[data-gantt-base]').length, 3, 'a bar for each task it has');
      assert.equal(bare('[data-schedule-baseline]'), 0, 'every button has its tip');
      q('[data-baseline-fill]').click();
      await steps(2); // Tak, and Klart that follows it
      q('[data-baseline-keep]').click();
      await fixture.waitFor(() => !q('[data-baseline-error]').hidden, 5000, 'told that steps wait');
      D.require('tests/open-check').schedule(document, 'baseline');
      assert.ok(!q('[data-gantt-base]'), 'the chart as it was');
    });
    return 'ok';
  }, 240000);
})();
