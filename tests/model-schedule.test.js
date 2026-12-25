// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Tidplan (P-80): data/step-pick's values, data/model-schedule over small hand-written models of IFC4 and IFC2X3 (nesting,
 * days, sequences, what stands and is worked on a day, the step that changes days, the table), and the strip in Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const guid = (n) => ('0Plan4d' + String(n).padStart(15, '0'));
  const lines = (list) => list.map((l) => l.replace(/\bG(\d+)\b/g, (_m, n) => "'" + guid(n) + "'"));
  const ifc = (list, schema) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-22T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema || 'IFC4'}'));`, 'ENDSEC;', 'DATA;']
    .concat(lines(list), ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));
  const TASKS = (wallA, wallB) => ["#9001=IFCWORKSCHEDULE(G1,$,'Huvudtidplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);",
    "#9010=IFCTASK(G10,$,'Stomme; del 1',$,$,'A',$,$,$,.F.,$,$,.CONSTRUCTION.);",
    "#9011=IFCTASK(G11,$,'Riv v\\X\\E4gg',$,$,'A1',$,$,$,.F.,$,#9021,.DEMOLITION.);", "#9012=IFCTASK(G12,$,'Bygg',$,$,'A2',$,$,$,.F.,$,#9022,.CONSTRUCTION.);",
    "#9013=IFCTASK(G13,$,'Klart',$,$,'M',$,$,$,.T.,$,#9023,$);",
    "#9021=IFCTASKTIME($,$,$,.WORKTIME.,'P5D','2026-01-05T07:00:00','2026-01-09T16:00:00',$,$,$,$,$,$,.T.,$,$,$,$,$,1.);",
    "#9022=IFCTASKTIME($,$,$,.WORKTIME.,'P5D','2026-01-12T07:00:00','2026-01-16T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,0.25);",
    "#9023=IFCTASKTIME($,$,$,$,$,'2026-01-19T00:00:00','2026-01-19T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
    '#9030=IFCRELNESTS(G30,$,$,$,#9010,(#9011,#9012));', '#9031=IFCRELASSIGNSTOCONTROL(G31,$,$,$,(#9010,#9013),$,#9001);',
    '#9032=IFCRELSEQUENCE(G32,$,$,$,#9011,#9012,#9033,.FINISH_START.,$);', "#9033=IFCLAGTIME($,$,$,IFCDURATION('P2D'),.WORKTIME.);", '#9034=IFCRELSEQUENCE(G34,$,$,$,#9012,#9013,$,.FINISH_FINISH.,$);',
    `#9035=IFCRELASSIGNSTOPROCESS(G35,$,$,$,(#${wallA}),$,#9011,$);`, `#9036=IFCRELASSIGNSTOPRODUCT(G36,$,$,$,(#9012),$,#${wallB});`];
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('step pick: the values of the classes asked for, those they refer to, names and counts', async (assert) => {
    await D.ensure(['ai']);
    const pick = D.require('data/step-pick');
    const got = await pick.pick(ifc(["#1=IFCWALL(G1,$,'It''s; a \\X2\\00E5\\X0\\',$,$,$,$,$,$);", '/* #2=IFCTASK(); */', "#3= IFCPROPERTYSINGLEVALUE('x',$,IFCREAL(-1.5E2),.T.);", '#4=IFCRELASSIGNSTOPROCESS(G4,$,$,$,(#1,#5),$,#5,$);',
      "#5=IFCTASK(G5,$,$,$,$,$,$,$,$,.F.,3,#6,$);", '#6=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);', '#7=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);']), { classes: ['IFCTASK', 'IFCPROPERTYSINGLEVALUE'], follow: ['IFCTASKTIME'], names: ['IFCRELASSIGNSTOPROCESS'] });
    assert.equal(got.schema, 'IFC4');
    assert.deepEqual(got.records.map((r) => r[0]), [3, 4, 5, 6], 'the time nothing picked refers to is left');
    assert.deepEqual(got.records[0][2], ['x', null, { t: 'IFCREAL', v: -150 }, { e: 'T' }]);
    assert.deepEqual(got.names, { 1: ['IFCWALL', guid(1), "It's; a å"] });
    assert.deepEqual([got.counts.IFCWALL, got.counts.IFCTASK, got.counts.IFCTASKTIME], [1, 1, 2], 'a comment counts nothing');
    assert.deepEqual([pick.refsOf(got.records[1][2][4]), pick.enumOf({ e: 'A' }), pick.plain({ t: 'IFCLABEL', v: 'y' }), pick.plain({ r: 1 })], [[1, 5], 'A', 'y', null]);
    return 'ok';
  }, 60000);

  test('schedule: tasks nested and in order, their days and sequences, and the model on a day', async (assert) => {
    await D.ensure(['ai']);
    const plan = D.require('data/model-schedule'); const day = /** @type {(x: string) => number} */ (plan.dayOf);
    const model = await plan.load(ifc(["#1=IFCWALL(G101,$,'Gammal',$,$,$,$,$,$);", "#2=IFCWALL(G102,$,'Ny',$,$,$,$,$,$);", "#3=IFCBUILDINGELEMENTPART(G103,$,$,$,$,$,$,$,$);", '#4=IFCRELAGGREGATES(G104,$,$,$,#2,(#3));'].concat(TASKS(1, 2))));
    assert.deepEqual(model.schedules.map((s) => [s.id, s.name, s.roots]), [[9001, 'Huvudtidplan', [9010, 9013]]]);
    const rows = plan.rowsOf(model, 9001);
    assert.deepEqual(rows.map((r) => [r.task.name, r.depth]), [['Stomme; del 1', 0], ['Riv vägg', 1], ['Bygg', 1], ['Klart', 0]]);
    assert.deepEqual(plan.rowsOf(model, 9001, new Set([9010])).length, 2, 'folded');
    const [top, take, make, done] = rows.map((r) => r.task);
    assert.deepEqual([plan.textOf(top.start), plan.textOf(top.finish)], ['2026-01-05', '2026-01-16'], 'a summary spans its parts');
    assert.deepEqual([take.critical, take.completion, make.completion, done.milestone], [true, 1, 0.25, true]);
    assert.deepEqual(make.after, [{ id: 9011, type: 'FINISH_START', lag: 'P2D', work: true }]);
    assert.deepEqual([take.elements, make.elements], [[1], [2]], 'by IfcRelAssignsToProcess and IfcRelAssignsToProduct');
    const life = plan.lives(model, 9001);
    const on = (text) => { const x = plan.on(life, day(text)); return [x.hidden, x.make, x.take, x.stands]; };
    assert.deepEqual(on('2026-01-01'), [[2, 3], [], [], [1]], 'the new wall and its part are not there yet');
    assert.deepEqual(on('2026-01-05'), [[2, 3], [], [1], []]);
    assert.deepEqual(on('2026-01-10'), [[1, 2, 3], [], [], []]);
    assert.deepEqual(on('2026-01-16'), [[1], [2, 3], [], []]);
    assert.deepEqual(on('2026-01-17'), [[1], [], [], [2, 3]]);
    assert.deepEqual(plan.changesOf([take, make]).map(plan.textOf), ['2026-01-05', '2026-01-10', '2026-01-12', '2026-01-17']);
    assert.deepEqual(plan.workOf('RENOVATION'), 'work');
    assert.deepEqual(plan.timeStep(make, '2026-01-13', '2026-01-14').step, { tool: 'set_task_time', args: { task: 9012, start: '2026-01-13', finish: '2026-01-14' } });
    assert.deepEqual(plan.timeStep(make, '2026-01-12', '2026-01-16', 0.5).step, { tool: 'set_task_time', args: { task: 9012, completion: 0.5 } }, 'only what differs');
    assert.deepEqual(plan.timeStep(done, '2026-01-20', '2026-01-20').step, { tool: 'set_task_time', args: { task: 9013, start: '2026-01-20' } }, 'a milestone has one day');
    assert.deepEqual([plan.timeStep(make, '', '2026-01-14').why, plan.timeStep(make, '2026-01-15', '2026-01-14').why, plan.timeStep(make, '2026-01-12', '2026-01-16', 0.25).why, plan.timeStep(make, '2026-01-12', '2026-01-16', 2).why], ['day', 'order', 'same', 'done']);
    assert.deepEqual([plan.timeStep(make, '2026-01-12', '2026-01-16', 0.25, null, false).step.args, plan.timeStep(make, '2026-01-12', '2026-01-16', 0.25, null, true).why, plan.timeStep(done, '2026-01-19', '2026-01-19', null, null, true).step.args], [{ task: 9012, worktime: false }, 'same', { task: 9013, worktime: true }], 'its length in working days or not');
    // A carpenter given to a task is no element it works on (P-1538).
    const crewed = await plan.load(ifc(['#1=IFCWALL(G101,$,$,$,$,$,$,$,$);', '#2=IFCWALL(G102,$,$,$,$,$,$,$,$);'].concat(TASKS(1, 2), ["#9050=IFCLABORRESOURCE(G50,$,'Snickare',$,$,$,$,$,$,$,.CARPENTRY.);", '#9051=IFCRELASSIGNSTOPROCESS(G51,$,$,$,(#9050),$,#9011,$);', '#9052=IFCRELASSIGNSTOPROCESS(G52,$,$,$,(#9050),$,#9013,$);'])));
    assert.deepEqual([crewed.tasks.get(9011).elements, crewed.tasks.get(9013).elements], [[1], []]);
    const table = plan.tableOf(model, 9001, t);
    assert.deepEqual(table.rows[2].slice(0, 10), [2, 'A2', 'Bygg', 'CONSTRUCTION', '2026-01-12', '2026-01-16', 5, 0.25, 'A1', 1]);
    assert.ok(table.columns.every((c) => c.label && !c.label.startsWith('schedule4d.')), 'every column has its text');
    return 'ok';
  }, 60000);

  test('schedule: a task that comes back has its first days and says how often, and one that does not says nothing', async (assert) => {
    await D.ensure(['ai']); const plan = D.require('data/model-schedule');
    const model = await plan.load(ifc(["#9001=IFCWORKSCHEDULE(G1,$,'Underhållsplan',$,$,'MAINTENANCE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);", "#9010=IFCTASK(G10,$,'Filterbyte',$,$,$,$,$,$,.F.,$,#9020,.MAINTENANCE.);", "#9011=IFCTASK(G11,$,'En gång',$,$,$,$,$,$,.F.,$,#9022,.MAINTENANCE.);",
      "#9020=IFCTASKTIMERECURRING($,$,$,$,$,'2026-05-31T00:00:00','2026-05-31T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$,#9021);", '#9021=IFCRECURRENCEPATTERN(.MONTHLY_BY_DAY_OF_MONTH.,(31),$,$,$,6,$,$);', "#9022=IFCTASKTIME($,$,$,$,$,'2026-06-01T00:00:00','2026-06-01T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", '#9030=IFCRELASSIGNSTOCONTROL(G30,$,$,$,(#9010,#9011),$,#9001);']));
    const [again, once] = plan.rowsOf(model, 9001).map((x) => x.task); assert.deepEqual([plan.textOf(again.start), again.repeat, once.repeat], ['2026-05-31', { type: 'MONTHLY_BY_DAY_OF_MONTH', interval: 6, months: [], days: [31], occurrences: null }, undefined]);
    assert.equal(D.require('data/upkeep').everyText(again.repeat), t('logbook.upkeep.every.month', { n: 6 }), 'the words the bar\'s tip has');
    return 'ok';
  }, 60000);

  test('schedule: planned against actual on a day: what is late and with what, what is done, and the elements by it', async (assert) => {
    await D.ensure(['ai']);
    const plan = D.require('data/model-schedule'); const progress = D.require('data/model-progress'); const d = (s) => plan.dayOf(s);
    const model = await plan.load(ifc(TASKS(1, 2).map((l) => l.replace(/^(#9022=.*),0\.25\);$/, "$1,0.25);").replace("$,$,$,$,$,0.25);", "$,$,'2026-01-13T07:00:00',$,$,0.25);")).concat(['#50=IFCRELAGGREGATES(G50,$,$,$,#2,(#3));'])));
    const tasks = plan.rowsOf(model, 9001).map((x) => x.task); const make = model.tasks.get(9012); const take = model.tasks.get(9011);
    assert.deepEqual([plan.textOf(make.actualStart), make.statusDay], ['2026-01-13', null]);
    assert.ok(progress.told(tasks));
    const at = (day, today = day) => { const got = progress.states(model, 9001, d(day), d(today)); return [9010, 9011, 9012, 9013].map((id) => { const x = got.get(id); return x.kind + (x.why ? ' ' + x.why : '') + (x.days ? ' ' + x.days : ''); }); };
    assert.deepEqual(at('2026-01-05'), ['going', 'done', 'going', 'later'], 'a share done is of the day the file names, here none: today');
    assert.deepEqual(at('2026-01-12', '2026-02-01'), ['late finish 3', 'late finish 3', 'later', 'later'], 'before today a share done says nothing of that day');
    assert.deepEqual([at('2026-01-13'), at('2026-01-14')[2], at('2026-01-15')[2], at('2026-01-20')], [['going', 'done', 'going', 'later'], 'going', 'late pace 1', ['late finish 4', 'done', 'late finish 4', 'late finish 1']]);
    const own = (x, day) => progress.own(Object.assign({ start: 10, finish: 14, actualStart: null, actualFinish: null, completion: null, statusDay: null }, x), day, 99);
    assert.deepEqual([own({}, 10).kind, own({}, 12), own({ completion: 0.9, statusDay: 11 }, 12).kind, own({ actualStart: 9, actualFinish: 16 }, 20), own({ actualFinish: 12 }, 11).kind, own({ start: null, finish: null }, 11)],
      ['later', { kind: 'late', why: 'start', days: 2 }, 'going', { kind: 'done', why: '', days: 2 }, 'late', null]);
    const by = progress.elements(model, progress.states(model, 9001, d('2026-01-20'), d('2026-01-20')));
    assert.deepEqual([by.late, by.gone, by.done], [[2, 3], [1], []], 'the part goes with its whole, and what is taken down is gone');
    assert.deepEqual(progress.spanOf(tasks, d('2026-01-25')).map(plan.textOf), ['2026-01-05', '2026-01-25'], 'today is on the axis while something is left');
    assert.deepEqual(progress.spanOf(tasks, d('2027-01-25')).map(plan.textOf), ['2026-01-05', '2026-01-19'], 'but not when it is far off');
    assert.deepEqual(plan.timeStep(make, '2026-01-12', '2026-01-16', 0.25, { start: '2026-01-13', finish: '2026-01-18' }).step, { tool: 'set_task_time', args: { task: 9012, actual_finish: '2026-01-18' } });
    assert.deepEqual(plan.timeStep(make, '2026-01-12', '2026-01-16', 0.25, { start: '', finish: '' }).step.args, { task: 9012, actual_start: '' }, 'a day taken off');
    assert.equal(plan.timeStep(take, '2026-01-05', '2026-01-09', 1, { start: '2026-01-07', finish: '2026-01-06' }).why, 'actual');
    assert.deepEqual(plan.tableOf(model, 9001, t).rows[2].slice(11), ['2026-01-13', null]);
    return 'ok';
  }, 60000);

  test('schedule: IFC2X3 has its days in an IfcScheduleTimeControl, a task without a schedule stands by itself, and the axis stays readable', async (assert) => {
    await D.ensure(['ai']);
    const plan = D.require('data/model-schedule');
    const model = await plan.load(ifc(["#1=IFCWORKSCHEDULE(G1,$,'Plan',$,$,'1',#5,$,$,$,$,#5,$,.PLANNED.,$);", "#2=IFCTASK(G2,$,'Grund',$,$,'T1',$,$,.F.,$);", "#3=IFCTASK(G3,$,'L\\X\\F6s',$,$,'T2',$,$,.F.,$);", '#4=IFCRELASSIGNSTASKS(G4,$,$,$,(#2),$,#1,#8);', '#5=IFCDATEANDTIME(#6,#7);', '#6=IFCCALENDARDATE(3,2,2026);', '#7=IFCLOCALTIME(7,$,$,$,$);',
      '#8=IFCSCHEDULETIMECONTROL(G8,$,$,$,$,$,$,$,#5,$,$,$,#9,$,$,$,$,$,.T.,$,$,$,0.5);', '#9=IFCCALENDARDATE(20,2,2026);'], 'IFC2X3'));
    assert.deepEqual(model.schedules.map((s) => [s.id, s.roots]), [[1, [2]], [0, [3]]]);
    const k = model.tasks.get(2);
    assert.deepEqual([plan.textOf(k.start), plan.textOf(k.finish), k.timeId, k.critical, k.completion], ['2026-02-03', '2026-02-20', null, true, 0.5]);
    const a = plan.dayOf('2026-01-01');
    for (const length of [10, 90, 700, 4000, 40000]) { const got = plan.ticks(a, a + length, 12); assert.ok(got.length > 0 && got.length <= 14, length + ' days: ' + got.length); assert.ok(got.every((x) => x.day >= a && x.day <= a + length)); }
    assert.equal(new Date(plan.ticks(a, a + 60, 12)[0].day * 864e5).getUTCDay(), 1, 'weeks start on Mondays');
    return 'ok';
  }, 60000);

  test('schedule in Bearbeta: the Gantt chart under the view, a day in 3D, and a task given other days in Ändringar', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'plan.ifc' });
      const walls = [...plain.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
      assert.ok(walls.length >= 2);
      const text = plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => lines(TASKS(walls[0], walls[1])).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;');
      const ds = await D.require('io/import').run(new File([text], 'plan.ifc'), { format: 'model' }, null, 'Planhus');
      made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      q('[data-model-schedule4d-toggle]').click();
      await waitFor(() => q('[data-gantt="4"]'), 60000, 'the chart');
      assert.equal(q('[data-model-schedule4d-toggle]').getAttribute('pressed'), 'true');
      assert.equal(q('[data-gantt-links]').getAttribute('data-gantt-links'), '2');
      const bare = Array.from(root.querySelectorAll('[data-schedule4d] dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.deepEqual(bare.map((b) => b.outerHTML.slice(0, 120)), [], 'every button has its tip');
      const count = (state) => (q(`[data-schedule4d] [data-state="${state}"]`) || { getAttribute: () => null }).getAttribute('data-count');
      q('[data-schedule4d-next]').click();
      assert.equal(q('[role="status"][data-schedule4d-day]').getAttribute('data-schedule4d-day'), '2026-01-05');
      assert.deepEqual([count('make'), count('take'), count('hidden')], ['0', '1', '1']);
      q('[data-schedule4d-all]').click();
      assert.equal(count('hidden'), null, 'the whole model again');
      q('[data-gantt-pick="9012"]').click();
      await waitFor(() => q('.dm-right [data-record-card="9012"]'), 60000, 'the task in the inspector');
      const finish = q('[data-schedule4d-task-day="finish"]');
      finish.value = '2026-01-20'; finish.dispatchEvent(new Event('change'));
      q('[data-schedule4d-change]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 2, 20000, 'the step in Ändringar, and the one after it along');
      // Planned against actual, on a day with the build not begun.
      q('[data-schedule4d-follow]').click();
      assert.equal(q('[data-schedule4d-follow]').getAttribute('pressed'), 'true');
      const date = q('[data-schedule4d-date]'); date.value = '2026-01-14'; date.dispatchEvent(new Event('change'));
      assert.equal(q('[data-gantt-task="9012"]').getAttribute('data-gantt-state'), 'late');
      assert.equal(q('[data-gantt-task="9012"] [data-gantt-late]').getAttribute('data-gantt-late'), '2');
      assert.ok(Number(count('late')) >= 1);
      const began = q('[data-schedule4d-task-day="actualStart"]'); began.value = '2026-01-12'; began.dispatchEvent(new Event('change'));
      const until = q('[data-schedule4d-task-day="finish"]'); until.value = '2026-01-20'; until.dispatchEvent(new Event('change'));
      q('[data-schedule4d-change]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 3, 20000, 'the actual start in Ändringar');
      q('[data-schedule4d-follow]').click(); q('[data-schedule4d-all]').click();
      assert.ok(!q('[data-gantt-actual]') && !q('[data-gantt-late]'), 'the plan alone again');
      // The sequence as pictures: said with its name and size, saved only when asked, and the view given back as it was.
      D.require('tests/open-check').schedule(root, 'film');
      await waitFor(() => q('[data-film-record]'), 60000, 'Spela in');
      const slider = () => /** @type {any} */ (q('[data-schedule4d-slider]')); slider().value = '20460'; const stood = slider().value;
      const film = D.require('viz/film'); const files = D.require('platform/files'); const keep = files.download; const saved = [];
      files.download = (blob, name) => { saved.push([name, blob.size]); };
      try {
        const choice = (key, value) => { const x = q(`[data-film-field="${key}"]`); x.value = value; x.dispatchEvent(new Event('change')); };
        if (film.typeOf()) choice('as', 'pictures');
        choice('by', '7'); q('[data-film-record]').click();
        const ready = await waitFor(() => { const err = q('[data-film-error]'); if (err && !err.hidden) throw new Error(err.textContent); return q('[data-film-made]'); }, 60000, 'the pictures');
        assert.equal(saved.length, 0, 'nothing is saved by itself');
        assert.ok(ready.textContent.includes('Planhus') && ready.textContent.includes('.zip'), ready.textContent);
        q('[data-film-save]').click();
        assert.ok(saved.length === 1 && /\.zip$/.test(saved[0][0]) && saved[0][1] === Number(ready.getAttribute('data-size')) && saved[0][1] > 1000, JSON.stringify(saved));
      } finally { files.download = keep; }
      assert.equal(count('hidden'), null, 'the whole model again');
      assert.deepEqual([slider().value, q('[data-schedule4d-date]').value], [stood, ''], 'the slider stands where it did before the film (G529)');
      D.require('tests/open-check').schedule(root, 'film');
      // A new task and what it follows, in the forms under the head.
      q('[data-schedule4d-add]').click();
      const field = (key, value) => { const x = q(`[data-schedule4d] [data-op-field="${key}"]`); x.value = value; x.dispatchEvent(new Event('change')); };
      field('name', 'Målning'); field('start', '2026-01-21'); field('finish', '2026-01-23');
      q('[data-op-form="task"] [data-op-go]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 4, 20000, 'the task in Ändringar');
      q('[data-schedule4d-link]').click();
      assert.ok(q('[data-op-form="link"]') && !q('[data-op-form="task"]'), 'one form at a time');
      const bare2 = Array.from(root.querySelectorAll('[data-op-form] dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.equal(bare2.length, 0, 'the forms\' buttons have tips');
      const rowH = q('.dm-gantt-label').closest('[role="row"], tr, .dm-gantt-row, li, div').getBoundingClientRect().height; assert.ok(q('[data-schedule4d] .dm-model-strip-body').getBoundingClientRect().height >= 3 * rowH, 'the chart keeps its rows beside an open form (G327)');
      q('[data-schedule4d-close]').click();
      assert.ok(!q('[data-schedule4d]'), 'closed');
      assert.equal(q('[data-model-schedule4d-toggle]').getAttribute('pressed'), 'false');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();
