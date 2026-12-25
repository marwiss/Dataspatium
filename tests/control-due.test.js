// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the control plan's days (P-389, data/control-due): where a row stands towards its day, the day a task of the schedule
 * gives, the kept days behind the notice in the top bar, and in Kontrollera the row that follows a task of the model's schedule.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const due = D.require('data/control-due');
  const guid = (n) => ('0Plan4d' + String(n).padStart(15, '0'));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('control plan days: overdue, today, near and later, only for a row that waits', async (assert) => {
    const at = (d, status) => { const x = due.stateOf({ due: d, status }, '2026-12-23'); return [x.state, x.days]; };
    assert.deepEqual([at('2026-12-20', 'open'), at('2026-12-23', 'deviation'), at('2026-12-30', 'open'), at('2026-12-31', 'open')], [['overdue', -3], ['today', 0], ['soon', 7], ['later', 8]]);
    assert.deepEqual([at('2026-12-20', 'done'), at('2026-12-20', 'fixed'), at('2026-12-20', 'void'), at('', 'open')].map((x) => x[0]), ['', '', '', '']);
    assert.equal(due.today(new Date(2026, 11, 3, 0, 5)), '2026-12-03', 'the person\'s own day, not the day in UTC');
    return 'ok';
  });

  test('control plan days: the day a task gives, its actual day first, and the tasks a row may follow', async (assert) => {
    const day = (text) => Date.parse(text + 'T00:00:00Z') / 864e5;
    const task = { guid: 'a', start: day('2026-03-02'), finish: day('2026-03-06'), actualStart: null, actualFinish: day('2026-03-09'), elements: [7] };
    const link = (at, days) => due.linkOf({ guid: 'a', name: 'Gjutning', at, days });
    assert.deepEqual([due.dayFor(link('start', -2), task), due.dayFor(link('finish', 1), task)], ['2026-02-28', '2026-03-10']);
    assert.equal(due.dayFor(link('start', 0), Object.assign({}, task, { start: null })), '', 'no day, none made up');
    assert.deepEqual([due.linkOf(null), due.linkOf({ name: 'x' }), due.linkOf({ guid: 'a', at: 'x', days: 'y' })], [null, null, { guid: 'a', name: '', at: 'start', days: 0 }]);
    const other = Object.assign({}, task, { guid: 'b', elements: [] }); const own = Object.assign({}, task, { guid: 'c' });
    const rows = due.tasksFor({ schedules: [{ id: 1 }] }, () => [{ task: other, depth: 0 }, { task: own, depth: 0 }, { task, depth: 1 }], [7], new Set(['c']));
    assert.deepEqual(rows.map((r) => [r.task.guid, r.about]), [['a', true], ['b', false]], 'the one about the same elements first, the plan\'s own left out');
    return 'ok';
  });

  test('control plan days: a row follows a task of the schedule, the notice counts it and opens the plan', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera']);
    const plan = D.require('data/control-plan'); const datasets = D.require('data/datasets');
    const house = D.require('tests/house-fixture').house();
    const wall = house.ids['Vagg S1']; const wallGuid = new RegExp(`#${wall}=IFCWALL\\('([^']+)'`).exec(house.text)[1];
    const lines = [
      `#9020=IFCWORKSCHEDULE('${guid(20)}',$,'Tidplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`,
      `#9021=IFCTASK('${guid(21)}',$,'Formning',$,$,'A1',$,$,$,.F.,$,#9031,.CONSTRUCTION.);`, `#9022=IFCTASK('${guid(22)}',$,'Gjutning',$,$,'A2',$,$,$,.F.,$,#9032,.CONSTRUCTION.);`,
      "#9031=IFCTASKTIME($,$,$,$,$,'2026-01-05T07:00:00','2026-01-09T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", "#9032=IFCTASKTIME($,$,$,$,$,'2026-01-12T07:00:00','2026-01-16T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
      `#9040=IFCRELASSIGNSTOCONTROL('${guid(40)}',$,$,$,(#9021,#9022),$,#9020);`, `#9041=IFCRELASSIGNSTOPROCESS('${guid(41)}',$,$,$,(#${wall}),$,#9022,$);`];
    const end = house.text.lastIndexOf('ENDSEC;');
    const bytes = new TextEncoder().encode(house.text.slice(0, end) + lines.join('\n') + '\n' + house.text.slice(end));
    const meta = await D.require('io/import').run(new File([bytes], 'dagar.ifc'), { format: 'model' }, null, 'Dagar');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      const before = await due.pending('2026-01-15');
      const p = await plan.add(meta.id, { title: 'Armering före gjutning', elements: [wallGuid], elementIds: [wall] });
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: meta.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'control-plan');
      const button = await waitFor(() => root.querySelector(`[data-control-setdue="${p.guid}"] button`), 15000, 'the row');
      /** @type {any} */ (button).click();
      const dialog = await waitFor(() => { const d = document.querySelector('dialog[open]'); return d && d.querySelector('[data-control-field="task"]') ? d : null; }, 15000, 'the dialog');
      const field = (name) => /** @type {any} */ (dialog.querySelector(`[data-control-field="${name}"]`));
      assert.deepEqual(field('task').options.map((o) => o.value), ['', guid(22), guid(21)], 'the task about the wall first');
      field('task').value = guid(22); field('days').value = '-1';
      field('task').dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(field('due').value, '2026-01-11', 'the day before the task starts');
      /** @type {any} */ (Array.from(dialog.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === D.t('common.save'))).querySelector('button').click();
      await waitFor(async () => (await plan.get(meta.id, p.guid)).due === '2026-01-11', 5000, 'the day kept');
      const line = await waitFor(() => root.querySelector('[data-control-task]'), 5000, 'what the row follows');
      assert.ok(/Gjutning/.test(line.textContent), line.textContent);
      assert.ok(root.querySelector('[data-control-due="overdue"]'), 'the row says it is overdue');
      const after = await due.pending('2026-01-15');
      assert.equal(after.overdue - before.overdue, 1, 'the notice counts it');
      await waitFor(() => !root.querySelector('.dm-tb-due').hidden && !root.querySelector('.dm-tb-notices').hidden, 5000, 'the notice');
      // The task moved in the schedule: the row's day follows when asked; a task that is gone leaves the day as it was.
      const day = (text) => Date.parse(text + 'T00:00:00Z') / 864e5;
      const moved = await plan.followSchedule(meta.id, new Map([[guid(22), { guid: guid(22), name: 'Gjutning', start: day('2026-01-20'), finish: null, actualStart: null, actualFinish: null }]]));
      assert.deepEqual([moved, (await plan.get(meta.id, p.guid)).due], [{ changed: 1, same: 0, missing: 0 }, '2026-01-19']);
      assert.deepEqual([(await plan.followSchedule(meta.id, new Map())).missing, (await plan.get(meta.id, p.guid)).due], [1, '2026-01-19']);
      await plan.setStatus(meta.id, p.guid, 'done');
      await plan.list(meta.id);
      assert.equal((await due.pending('2026-01-25')).overdue, before.overdue, 'an approved row has nothing due');
      await waitFor(() => root.querySelector('.dm-tb-due').hidden || before.overdue, 5000, 'the notice gone');
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
      await datasets.remove(meta.id);
    }
    return 'ok';
  }, 60000);
})();
