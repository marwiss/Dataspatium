// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what a changed task takes along and the critical path (P-949): data/schedule-moves, and both in Tidplan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/strip-fixture');
  const TASK = { identification: '', type: '', milestone: false, critical: false, parent: null, completion: null, actualStart: null, actualFinish: null, float: { free: '', total: '' }, elements: [] };
  /** A plan from {id: {start, finish, after: [id | [id, type, lag, work]]}}. */
  function planOf(schedule, tasks) {
    const all = new Map();
    for (const [key, x] of Object.entries(tasks)) { const id = Number(key); all.set(id, Object.assign({ id, guid: 't' + id, name: 'T' + id, children: [], timeId: id + 100, times: { start: '', finish: '', duration: '', work: false } }, TASK, x, { start: schedule.dayOf(x.start), finish: schedule.dayOf(x.finish), after: (x.after || []).map((a) => [].concat(a)).map(([from, type, lag, work]) => Object.assign({ id: from, type: type || 'FINISH_START', lag: lag || '' }, work ? { work } : {})) })); }
    return { schema: 'IFC4', schedules: [{ id: 1, name: 'Plan', type: 'PLANNED', roots: [...all.keys()] }], tasks: all, parts: new Map(), names: {} };
  }
  const WEEK = { id: 90, times: [{ weekdays: [1, 2, 3, 4, 5], hours: [] }], off: [], assigned: [1] };

  test('schedule moves: the tasks after go along by relation, lag and calendar, and those begun stay', async (assert) => {
    await D.ensure(['ai']);
    const schedule = D.require('data/model-schedule'); const moves = D.require('data/schedule-moves'); const day = schedule.dayOf; const text = schedule.textOf;
    const plan = planOf(schedule, { 10: { start: '2027-01-04', finish: '2027-01-08' }, 11: { start: '2027-01-11', finish: '2027-01-12', after: [10] }, 12: { start: '2027-01-20', finish: '2027-01-21', after: [11] },
      13: { start: '2027-01-21', finish: '2027-01-21', milestone: true, after: [12] }, 14: { start: '2027-01-11', finish: '2027-01-11', after: [[10, 'START_START', 'P5D', true]] } });
    const go = (cals, finish, o) => { const got = moves.moves(moves.net(plan, 1, cals), new Map([[10, { start: day('2027-01-04'), finish: day(finish) }]]), Object.assign({ gaps: 'use', earlier: true }, o)); return [got.moved.map((x) => [x.task.id, text(x.start), text(x.finish)]), got.held.map((k) => k.id)]; };
    assert.deepEqual(go([WEEK], '2027-01-15')[0], [[11, '2027-01-18', '2027-01-19']], 'over the weekend, and the slack before the next is used');
    assert.deepEqual(go([WEEK], '2027-01-06')[0], [[11, '2027-01-07', '2027-01-08']], 'a task that followed at once follows back');
    assert.deepEqual(go([WEEK], '2027-01-20')[0], [[11, '2027-01-21', '2027-01-22'], [12, '2027-01-25', '2027-01-26'], [13, '2027-01-26', '2027-01-26']]);
    assert.deepEqual(go([], '2027-01-20')[0], [[11, '2027-01-21', '2027-01-22'], [12, '2027-01-23', '2027-01-24'], [13, '2027-01-24', '2027-01-24']], 'without a calendar every day is worked');
    assert.deepEqual(go([WEEK], '2027-01-15', { fixed: (k) => k.id === 11 }), [[], [11]], 'a task that cannot be changed is told');
    // The gaps kept, as they are when nothing else is said, and nothing earlier without being asked (P-1459).
    const keep = { gaps: 'keep', earlier: false };
    assert.deepEqual(go([WEEK], '2027-01-15', keep)[0], [[11, '2027-01-18', '2027-01-19'], [12, '2027-01-27', '2027-01-28'], [13, '2027-01-28', '2027-01-28']], 'five working days later, all of them');
    assert.deepEqual(go([WEEK], '2027-01-06', keep), [[], []], 'nothing moves earlier unasked');
    assert.deepEqual(go([WEEK], '2027-01-06', { gaps: 'keep', earlier: true })[0], [[11, '2027-01-07', '2027-01-08'], [12, '2027-01-18', '2027-01-19'], [13, '2027-01-19', '2027-01-19']], 'and with the gaps when asked');
    // The steps: one a task, for the core keeps a length in working time (P-1356).
    plan.tasks.get(11).times = { start: 'x', finish: 'x', duration: 'P2D', work: true };
    const got = moves.moves(moves.net(plan, 1, [WEEK]), new Map([[10, { start: day('2027-01-04'), finish: day('2027-01-15') }]]), { gaps: 'use' });
    assert.deepEqual(moves.stepsOf(got), [{ tool: 'set_task_time', args: { task: 11, start: '2027-01-18', finish: '2027-01-19' } }]);
    // A step that waits in Ändringar counts, and a circle does not hang.
    const on = moves.net(plan, 1, [], [{ tool: 'set_task_time', task: 10, finish: '2027-01-10' }]); assert.equal(text(on.days.get(10).finish), '2027-01-10');
    const round = planOf(schedule, { 1: { start: '2027-01-04', finish: '2027-01-04', after: [2] }, 2: { start: '2027-01-05', finish: '2027-01-05', after: [1] } }); assert.equal(moves.net(round, 1).circles, 1);
    return 'ok';
  }, 60000);

  test('schedule moves: clock times let two tasks share a day, and what is about to move is told with the days before and after (P-1459)', async (assert) => {
    await D.ensure(['ai', 'bearbeta']);
    const schedule = D.require('data/model-schedule'); const moves = D.require('data/schedule-moves'); const panel = D.require('ui/bearbeta/schedule-moves-panel'); const day = schedule.dayOf;
    const at = (a, b) => ({ start: a, finish: b, duration: '', work: false });
    const half = (from) => planOf(schedule, { 1: { start: '2027-01-04', finish: '2027-01-05', times: at('2027-01-04T07:00:00', '2027-01-05T12:00:00') }, 2: { start: '2027-01-05', finish: '2027-01-06', after: [1], times: at('2027-01-05T' + from, '2027-01-06T16:00:00') } });
    const later = (plan, finish, o) => moves.moves(moves.net(plan, 1), new Map([[1, { start: day('2027-01-04'), finish: day(finish) }]]), o).moved.map((x) => schedule.textOf(x.start));
    assert.deepEqual([later(half('13:00:00'), '2027-01-07'), later(half('13:00:00'), '2027-01-05'), later(half('07:00:00'), '2027-01-07')], [['2027-01-07'], [], ['2027-01-08']], 'the afternoon after the morning; not one that overlaps');
    // The panel: what would move, how many could be earlier, and what the steps in Ändringar move.
    const plan = half('13:00:00'); const o = { along: true, gaps: 'keep', earlier: false, fixed: () => false };
    const look = (ops, finish, more) => panel.look(moves.net(plan, 1, [], ops), plan, finish ? { id: 1, start: day('2027-01-04'), finish: day(finish) } : null, Object.assign({}, o, more));
    const now = look([], '2027-01-08'); assert.deepEqual([now.changed, now.moved.map((x) => [x.task.id, panel.farWords(x)]), now.could, [...now.days.keys()].sort()], [true, [[2, D.t('schedulemoves.later', { n: 3 })]], 0, [1, 2]]);
    const less = look([], '2027-01-04'); assert.deepEqual([less.moved.length, less.could], [0, 1]);
    const back = look([], '2027-01-04', { earlier: true }); assert.deepEqual([back.moved.length, back.could, back.days.get(2).earlier], [1, 0, true]);
    const waiting = look([{ tool: 'set_task_time', task: 1, start: '2027-01-04', finish: '2027-01-08' }], '2027-01-08'); assert.deepEqual([waiting.changed, waiting.moved.map((x) => [x.task.id, panel.farWords(x)])], [false, [[1, D.t('schedulemoves.longer', { n: 3 })]]], 'a step made is said as waiting');
    let changes = 0; const view = panel.create({ state: { along: true, gaps: 'keep', earlier: false }, change: () => { changes++; }, pick: () => {} });
    view.show(less); const sw = view.el.querySelector('[data-schedule-moves-earlier]'); assert.ok(sw && !view.el.hidden); sw.checked = true; sw.dispatchEvent(new Event('change')); assert.equal(changes, 1);
    view.show(back); assert.equal(view.el.querySelector('[data-schedule-moves-task="2"]').getAttribute('data-earlier'), ''); assert.equal(view.el.getAttribute('data-earlier'), '1');
    view.show(null); assert.ok(view.el.hidden);
    return 'ok';
  }, 60000);

  test('tools under the view: an error below what the panel shows is scrolled to, once for each text (P-1538)', async (assert) => {
    const basic = D.require('ui/basic'); const { h } = D.require('ui/base'); const field = h('div', { style: 'height:400px' });
    const panel = basic.showErrors(h('div', { style: 'height:100px; overflow:auto' }, field)); document.body.appendChild(panel);
    const say = async (text) => { panel.replaceChildren(field, h('p', { class: 'dm-error', role: 'alert', hidden: text ? null : true, text })); await new Promise((r) => setTimeout(r, 30)); };
    try {
      await say(''); assert.equal(panel.scrollTop, 0); await say('Ange ett namn.'); assert.ok(panel.scrollTop > 200, String(panel.scrollTop));
      panel.scrollTop = 0; await say('Ange ett namn.'); assert.equal(panel.scrollTop, 0, 'the same text drawn again');
    } finally { panel.remove(); }
    return 'ok';
  });

  test('critical path: the days each task can wait, counted in its calendar, and the steps that write them', async (assert) => {
    await D.ensure(['ai']);
    const schedule = D.require('data/model-schedule'); const moves = D.require('data/schedule-moves'); const w = D.require('ai/write-tools');
    const model = await schedule.load(fixture.file(fixture.PLAN)); const got = moves.path(moves.net(model, 9001));
    assert.deepEqual([9010, 9011, 9012, 9013].map((id) => { const x = got.tasks.get(id); return [x.total, x.free, x.critical]; }), [[0, 0, true], [0, 0, true], [3, 3, false], [0, 0, true]]);
    assert.deepEqual([got.critical, got.count, schedule.textOf(got.end)], [3, 4, '2026-01-16']);
    const { steps } = moves.pathSteps(model, got);
    assert.deepEqual(steps.find((x) => x.args.id === 9022), { tool: 'set_entity_attributes', args: { id: 9022, attributes: { TotalFloat: 'P3D', FreeFloat: 'P3D' } } });
    const cs = w.create('x'); for (const x of steps) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
    return 'ok';
  }, 60000);

  test('schedule in Bearbeta: a task changed takes those after along, and Kritiska vägen shows and writes the floats', async (assert) => {
    await fixture.open('schedule4d', async ({ root, q, steps, bare }) => {
      q('[data-gantt-pick="9010"]').click();
      await fixture.waitFor(() => q('[data-schedule4d-along]'), 10000, 'Flytta dem efter');
      const finish = q('[data-schedule4d-task-day="finish"]'); finish.value = '2026-01-11'; finish.dispatchEvent(new Event('change'));
      await fixture.waitFor(() => q('[data-schedule-moves="3"]'), 10000, 'what will move, before it is a step');
      assert.equal(root.querySelectorAll('[data-gantt-coming]').length, 4, 'each outlined where it goes'); assert.ok(q('[data-schedule-moves-gaps]'));
      q('[data-schedule4d-change]').click();
      await steps(4);
      await fixture.waitFor(() => q('[data-schedule-moves="4"]') && !q('[data-schedule-moves-gaps]'), 10000, 'what waits in Ändringar');
      const said = q('[data-ai-changes]').textContent; assert.ok(/\b18\b/.test(said) && /\b15\b/.test(said), said);
      D.require('tests/open-check').schedule(document, 'schedulepath');
      await fixture.waitFor(() => q('[data-schedule-path-critical="3"]'), 20000, 'the critical path');
      assert.equal(q('[data-schedule-path-task="9012"]').getAttribute('data-total'), '3');
      assert.equal(q('[data-gantt-float]').getAttribute('data-gantt-float'), '3');
      assert.equal(bare('[data-schedule4d]'), 0, 'every button has its tip');
      const n = Number(q('[data-schedule-path-write]').getAttribute('data-schedule-path-write')); assert.ok(n >= 3, String(n));
      q('[data-schedule-path-write]').click();
      await steps(4 + n);
      D.require('tests/open-check').schedule(document, 'schedulepath');
      assert.ok(!q('[data-gantt-float]'), 'the chart as it was');
    });
    return 'ok';
  }, 240000);

  test('schedule in Bearbeta: the strip is dragged in height and keeps it, and the task\'s fields stand in the inspector (G327)', async (assert) => {
    const idb = D.require('platform/storage/idb'); await idb.deleteSetting('ui.model.strip');
    try {
      await fixture.open('schedule4d', async ({ q }) => {
        const strip = () => q('[data-schedule4d]'); const height = () => Math.round(strip().getBoundingClientRect().height); const split = () => q('[data-schedule4d] > dm-splitter[for="strip"]');
        const key = (name) => split().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
        // Under 1100 px the inspector is a sheet and the fields stand over the chart; on a phone there is no handle.
        const narrow = matchMedia('(max-width: 1099px)').matches; const phone = matchMedia('(max-width: 759px)').matches;
        if (!phone) {
          assert.equal(split().getAttribute('aria-orientation'), 'horizontal'); assert.ok(split().getAttribute('aria-label'), 'it has a name');
          key('Home'); const least = height(); assert.equal(least, 120, 'not lower than the limit');
          key('ArrowUp'); assert.equal(height(), least + 16, 'up makes it taller'); key('ArrowDown'); assert.equal(height(), least, 'down makes it lower');
          const bottom = strip().getBoundingClientRect().bottom;
          const send = (type, y) => split().dispatchEvent(new PointerEvent(type, { button: 0, pointerId: 1, clientY: y, bubbles: true }));
          send('pointerdown', bottom - least); send('pointermove', bottom - 200); send('pointerup', bottom - 200);
          assert.equal(height(), 200, 'dragged to 200');
          await fixture.waitFor(async () => (await idb.getSetting('ui.model.strip', null)) === 200, 2000, 'kept');
          q('[data-schedule4d-close]').click(); q('[data-model-schedule4d-toggle]').click();
          await fixture.waitFor(() => q('[data-gantt="4"]') && height() === 200, 20000, 'the same height when opened again');
        }
        q('[data-gantt-pick="9010"]').click();
        await fixture.waitFor(() => q((narrow ? '[data-schedule4d]' : '.dm-right') + ' [data-schedule4d-task="9010"]'), 20000, 'the fields where they belong');
        assert.equal(document.querySelectorAll('[data-schedule4d-task]').length, 1, 'in one place');
        if (!phone) {
          assert.equal(height(), 200, 'a chosen task leaves the height as it was given');
          split().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          await fixture.waitFor(async () => (await idb.getSetting('ui.model.strip', null)) === null, 2000, 'a double click gives the height back');
        }
        q('[data-schedule4d-close]').click();
        await fixture.waitFor(() => !q('[data-schedule4d-task]') && !q('[data-model-inspector-panel="schedule-task"]'), 20000, 'the fields go with the strip');
      });
    } finally { await idb.deleteSetting('ui.model.strip'); }
    return 'ok';
  }, 240000);

  test('schedule in Bearbeta: Ny uppgift has Arbetsdagar on where the schedule has a work calendar, until the person turns it off (P-1356)', async (assert) => {
    await D.ensure(['ai', 'draw', 'bearbeta']);
    const calendar = ["#9050=IFCWORKCALENDAR('0StripCalendar00009050',$,'Vardagar',$,$,$,(#9051),$,.FIRSTSHIFT.);", "#9051=IFCWORKTIME('Vecka',$,$,#9052,$,$);", '#9052=IFCRECURRENCEPATTERN(.WEEKLY.,$,(1,2,3,4,5),$,$,$,$,$);', "#9054=IFCRELASSIGNSTOCONTROL('0StripCalendar00009054',$,$,$,(#9001),$,#9050);"];
    const made = /** @type {any[]} */ ([]);
    const open = async (lines) => {
      const view = D.require('ui/bearbeta/schedule-view').create({ name: () => 'Huset', origin: () => ['ds_huset0001'], onDay: () => {}, choose: () => {}, add: async (tool, args) => { made.push([tool, args.worktime]); return { ref: 'new-' + made.length }; }, make: () => {}, onClose: () => {} });
      document.body.appendChild(view.el); await view.show('a', async () => fixture.file(lines)); view.openForm('task'); return { view, form: view.form().view };
    };
    const add = async (form, name) => { Object.assign(form.state.values, { name, start: '2026-02-02', finish: '2026-02-06' }); await form.go(); assert.equal(form.state.error, ''); };
    const one = await open(fixture.PLAN.concat(calendar));
    try {
      const table = await one.view.table(); try { assert.deepEqual(table.source.read, ['ds_huset0001'], 'the model it is made of'); } finally { await D.require('data/datasets').remove(table.id); }
      // The close button shares its row with the rest of the head however wide the strip is.
      const box = (sel) => one.view.el.querySelector(sel).getBoundingClientRect();
      for (const width of [320, 420, 520, 620, 760, 1000]) {
        one.view.el.style.width = width + 'px'; const x = box('[data-schedule4d-close]'); const beside = ['.dm-model-strip-end', '.dm-model-strip-head strong'].map(box);
        assert.ok(beside.some((b) => b.top < x.bottom && b.bottom > x.top), `the close button is not alone on its row at ${width} px`);
      }
      one.view.el.style.width = '';
      const at = () => one.form.el.querySelector('[data-op-field="worktime"]');
      await fixture.waitFor(() => at() && at().checked, 10000, 'Arbetsdagar on'); await add(one.form, 'Tak');
      assert.equal(one.form.state.values.start, '2026-02-09', 'the next task starts the working day after the one before is ready');
      assert.equal(one.form.el.querySelector('input[type="date"]').max, '9999-12-31', 'a year of four figures');
      at().checked = false; at().dispatchEvent(new Event('change')); await one.form.refresh(); await add(one.form, 'Ytskikt');
      one.form.state.values.milestone = true; await add(one.form, 'Klart');
    } finally { if (one.view.destroy) one.view.destroy(); one.view.el.remove(); }
    const two = await open(fixture.PLAN);
    try { await two.form.refresh(); assert.equal(two.form.state.values.worktime, null, 'no calendar, no working days'); await add(two.form, 'Tak'); assert.equal(two.form.state.values.start, '2026-02-07', 'the day after, not the same day, which the critical path would count as a day too few'); } finally { if (two.view.destroy) two.view.destroy(); two.view.el.remove(); }
    assert.deepEqual(made, [['create_task', true], ['create_task', null], ['create_task', null], ['create_task', null]]);
    return 'ok';
  }, 60000);
})();
