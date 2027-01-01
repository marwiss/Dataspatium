// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the load on the resources of a schedule (P-823): data/resource-load over small schedules made here (tasks at the same time, a
 * common pool, a crew's members, work calendars, hours) and read from an IFC file, and Resursernas belastning in Tidplan's strip.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  /** data/model-schedule's read of tasks given as {id: {…}}, whose GlobalIds are 't' and the id. */
  function planOf(tasks) {
    const day = D.require('data/model-schedule').dayOf; const map = new Map();
    for (const [id, x] of Object.entries(tasks)) map.set(Number(id), Object.assign({ id: Number(id), guid: 't' + id, name: 'T' + id, identification: '', type: '', milestone: false, parent: null, children: [], elements: [], after: [] }, x, { start: day(x.start), finish: day(x.finish) }));
    return { schema: 'IFC4', schedules: [{ id: 1, name: 'Plan', roots: [...map.values()].filter((k) => k.parent === null).map((k) => k.id) }], tasks: map, parts: new Map(), names: {} };
  }
  const resOf = (list, own = {}) => ({ schema: 'IFC4', resources: list.map((r) => Object.assign({ name: r.id, identification: null, kind: 'labor', parent: null, tasks: [], work: null, usage: null }, r)), own });
  const weekdays = (over) => Object.assign({ id: 90, name: 'Vardagar', times: [{ name: null, weekdays: [1, 2, 3, 4, 5], hours: [{ start: '07:00', finish: '12:00' }, { start: '13:00', finish: '16:00' }], start: null, finish: null }], off: [], assigned: [1] }, over);

  test('resource load: tasks on the same day need more of a resource than there is, and without a stated number nothing is too much (P-823)', async (assert) => {
    await D.ensure(['ai']);
    const load = D.require('data/resource-load'); const text = D.require('data/model-schedule').textOf;
    // Monday to Friday, and Thursday to the Tuesday after: two days together.
    const plan = planOf({ 10: { start: '2027-01-04', finish: '2027-01-08' }, 11: { start: '2027-01-07', finish: '2027-01-12' }, 12: { start: '2027-01-05', finish: '2027-01-05', milestone: true }, 13: {} });
    const got = load.loadsOf(plan, 1, resOf([{ id: 'kran', kind: 'equipment', tasks: ['t10', 't11'] }, { id: 'snickare', usage: 3, tasks: ['t10', 't11', 't12', 't13'] }, { id: 'virke', kind: 'material', usage: 9, tasks: ['t10'] }, { id: 'ledig' }]), []);
    assert.deepEqual(got.loads.map((x) => [x.id, x.available, x.most, text(x.first), x.over.days, x.weeks.map((w) => w.most)]), [['snickare', 3, 6, '2027-01-07', 2, [6, 3]], ['kran', null, 2, '2027-01-07', 0, [2, 1]]], 'what is not enough first; a material is not occupied');
    assert.deepEqual([text(got.loads[0].over.first), got.loads[0].over.tasks.map((k) => k.id), got.untimed.map((k) => k.id), got.idle.map((r) => r.id)], ['2027-01-07', [10, 11], [13], ['ledig']]);
    const table = load.tableOf(got, t);
    assert.deepEqual(table.rows[0], ['snickare', t('ai.change.resource.kind.labor'), '2027-W01', '2027-01-04', '2027-01-10', 6, 3, null]);
    assert.ok(table.columns.every((c) => c.label && !c.label.startsWith('resload.')));
    const far = load.loadsOf(planOf({ 10: { start: '1027-01-04', finish: '1027-01-05' }, 11: { start: '2027-01-04', finish: '2027-01-05' } }), 1, resOf([{ id: 'a', tasks: ['t10', 't11'] }]), []);
    assert.deepEqual([far.long, far.loads.length], [true, 0]);
    return 'ok';
  }, 60000);

  test('resource load: a pool holds what those nested in it take, a crew\'s members work on its tasks, and a circle of parts ends (P-823)', async (assert) => {
    await D.ensure(['ai']);
    const load = D.require('data/resource-load');
    const plan = planOf({ 10: { start: '2027-01-04', finish: '2027-01-05' }, 11: { start: '2027-01-05', finish: '2027-01-06' } });
    const pool = load.loadsOf(plan, 1, resOf([{ id: 'alla', usage: 4 }, { id: 'a', parent: 'alla', usage: 3, tasks: ['t10'] }, { id: 'b', parent: 'alla', usage: 2, tasks: ['t11'] }, { id: 'kran', kind: 'equipment', parent: 'alla', tasks: ['t10'] }]), []);
    assert.deepEqual(pool.loads.map((x) => [x.id, x.pool, x.available, x.most, x.over.days, x.over.tasks.map((k) => k.id)]), [['alla', true, 4, 5, 1, [10, 11]], ['a', false, 3, 3, 0, []], ['b', false, 2, 2, 0, []], ['kran', false, null, 1, 0, []]], 'a crane is none of the workers');
    const crew = load.loadsOf(plan, 1, resOf([{ id: 'lag', kind: 'crew', tasks: ['t10'] }, { id: 'murare', parent: 'lag', usage: 2 }]), []);
    assert.deepEqual(crew.loads.map((x) => [x.id, x.most]), [['lag', 1], ['murare', 2]]);
    const ring = load.loadsOf(plan, 1, resOf([{ id: 'x', parent: 'y' }, { id: 'y', parent: 'x' }]), []);
    assert.deepEqual([ring.loads.length, ring.idle.length], [0, 2]);
    return 'ok';
  }, 60000);

  test('resource load: days off are not worked, the hours are laid over the days and held against the calendar, and the resource\'s own days go first (P-823)', async (assert) => {
    await D.ensure(['ai']);
    const load = D.require('data/resource-load'); const day = D.require('data/model-schedule').dayOf;
    const plan = planOf({ 10: { start: '2027-01-04', finish: '2027-01-17' } });
    const run = (r, cals, own) => load.loadsOf(plan, 1, resOf([Object.assign({ id: 'a', tasks: ['t10'], usage: 2 }, r)], own), cals);
    const off = weekdays({ off: [{ name: 'Trettondagen', start: '2020-01-06', finish: null, yearly: true }, { name: null, start: '2027-01-14', finish: '2027-01-15', yearly: false }] });
    const one = run({ work: 120 }, [off]).loads[0];
    // Four days the first week and three the next: seven days of eight hours for two.
    assert.deepEqual([one.room, load.short(one), one.weeks.map((w) => Math.round(w.hours * 100) / 100)], [112, true, [68.57, 51.43]]);
    assert.equal(load.short(run({ work: 100 }, [off]).loads[0]), false);
    assert.equal(run({ work: 100 }, []).loads[0].room, null, 'without a calendar nothing is said of the hours');
    assert.deepEqual([load.dayIn(off, day('2027-01-06')), load.dayIn(off, day('2027-01-09')), load.dayIn(off, day('2027-01-07'))], [null, null, { hours: 8 }]);
    assert.deepEqual(load.dayIn(weekdays({ times: [{ weekdays: null, hours: [{ start: '22:00', finish: '06:00' }], start: null, finish: null }] }), day('2027-01-09')), { hours: 8 }, 'a night shift');
    const own = weekdays({ id: 91, name: 'Helg', times: [{ weekdays: [6, 7], hours: [], start: null, finish: null }], assigned: [55] });
    assert.deepEqual(run({}, [off, own], { a: { step: 55, start: null, finish: null } }).loads[0].weeks.map((w) => w.most), [2, 2]);
    assert.equal(run({}, [off, own], { a: { step: 55, start: '2027-01-09T00:00:00', finish: '2027-01-09T00:00:00' } }).loads[0].weeks.length, 1, 'one Saturday');
    const odd = run({}, [weekdays({ times: [{ weekdays: null, hours: [], start: null, finish: null, recurrence: 'MONTHLY_BY_POSITION' }] })]);
    assert.deepEqual([odd.unclear, odd.loads[0].weeks.map((w) => w.most)], [['Vardagar'], [2, 2]]);
    return 'ok';
  }, 60000);

  const g = (n) => "'0Load4e" + String(n).padStart(15, '0') + "'";
  const fileOf = () => {
    const extra = [`#9001=IFCWORKSCHEDULE(${g(1)},$,'Plan',$,$,$,'2027-01-01T00:00:00',$,$,$,$,'2027-01-01T00:00:00',$,.PLANNED.);`,
      `#9010=IFCTASK(${g(10)},$,'Resa',$,$,'1',$,$,$,.F.,$,#9021,.CONSTRUCTION.);`, "#9021=IFCTASKTIME($,$,$,.ELAPSEDTIME.,'P5D','2027-01-04T07:00:00','2027-01-08T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
      `#9011=IFCTASK(${g(11)},$,'Panel <b>',$,$,'2',$,$,$,.F.,$,#9022,.CONSTRUCTION.);`, "#9022=IFCTASKTIME($,$,$,.ELAPSEDTIME.,'P5D','2027-01-08T07:00:00','2027-01-14T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
      `#9031=IFCRELASSIGNSTOCONTROL(${g(31)},$,$,$,(#9010,#9011),$,#9001);`, `#9040=IFCLABORRESOURCE(${g(40)},$,'Snickare',$,$,$,$,#9041,$,$,.CARPENTRY.);`, "#9041=IFCRESOURCETIME($,$,$,'PT80H',2.,$,$,$,$,$,$,$,$,$,$,$,$,$);",
      `#9032=IFCRELASSIGNSTOPROCESS(${g(32)},$,$,$,(#9040),$,#9010,$);`, `#9033=IFCRELASSIGNSTOPROCESS(${g(33)},$,$,$,(#9040),$,#9011,$);`,
      `#9050=IFCWORKCALENDAR(${g(50)},$,'Vardagar',$,$,$,(#9051),$,.FIRSTSHIFT.);`, "#9051=IFCWORKTIME('Vecka',$,$,#9052,$,$);", '#9052=IFCRECURRENCEPATTERN(.WEEKLY.,$,(1,2,3,4,5),$,$,$,$,(#9053));', "#9053=IFCTIMEPERIOD('07:00:00','15:00:00');", `#9054=IFCRELASSIGNSTOCONTROL(${g(54)},$,$,$,(#9001),$,#9050);`];
    return new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 1, name: 'last.ifc' }).replace(/ENDSEC;\s*END-ISO-10303-21;/, () => extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;'));
  };
  test('resource load: read from the file\'s IfcLaborResource, IfcResourceTime, IfcRelAssignsToProcess and IfcWorkCalendar (P-823)', async (assert) => {
    await D.ensure(['ai']);
    const load = D.require('data/resource-load'); const read = await load.load(fileOf());
    const got = load.loadsOf(read.plan, 9001, read.res, read.cals);
    const x = got.loads[0];
    assert.deepEqual([x.name, x.available, x.most, x.over.days, x.weeks.map((w) => [w.week, w.most, Math.round(w.hours * 10) / 10]), x.room], ['Snickare', 2, 4, 1, [['2027-W01', 4, 48], ['2027-W02', 2, 32]], 144]);
    return 'ok';
  }, 60000);

  test('resource load: the list, the chart, the weeks and the file in Tidplan\'s strip, and a way to the task that asks for too much (P-823)', async (assert) => {
    const form = await D.ensure(['ai'], () => D.require('ui/bearbeta/resource-load'));
    const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:760px; z-index:9000; background:white;'; document.body.appendChild(host);
    const picked = []; const view = form.create({ bytes: async () => fileOf(), name: () => 'Hus', origin: () => ['ds_huset0001'], pick: (id) => picked.push(id) });
    try {
      host.append(view.el); await view.ready;
      assert.equal(host.querySelector('[data-resload-status]').getAttribute('data-resload-status'), '1');
      assert.equal(host.querySelector('[data-resload-over]').getAttribute('data-resload-over'), '1');
      const ways = Array.from(host.querySelectorAll('[data-resload-task]'));
      assert.deepEqual(ways.map((b) => b.textContent), ['1 Resa', '2 Panel <b>'], 'the names as they are');
      /** @type {any} */ (ways[1]).click(); assert.deepEqual(picked, [9011]);
      const t0 = performance.now();
      while (!host.querySelector('[data-resload-chart][data-drawn] canvas')) { if (performance.now() - t0 > 60000) throw new Error('the chart was not drawn: ' + host.textContent.slice(0, 300)); await new Promise((r) => setTimeout(r, 30)); }
      assert.ok(!/resload\.|undefined|NaN|\{\w+\}/.test(host.textContent), host.textContent);
      assert.ok(Array.from(host.querySelectorAll('[data-resload-list] th')).every((x) => x.getClientRects().length), 'every column shown, in the narrow window too');
      assert.ok(view.el.scrollWidth <= host.clientWidth + 1, 'nothing wider than the strip');
      const bare = Array.from(host.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.equal(bare.length, 0, 'every button has its tip');
      // Another theme draws the chart again in its colours, and the weeks folded out stay (P-3310).
      const theme = D.require('ui/theme'); const was = theme.get(); const fold = () => host.querySelector('details'); fold().open = true; await new Promise((r) => setTimeout(r, 100));
      try { const old = fold(); theme.set(theme.effective() === 'dark' ? 'light' : 'dark'); assert.ok(fold() !== old && fold().open, 'the weeks are still there to read'); } finally { theme.set(was); }
      const files = D.require('platform/files'); const keep = files.download; const saved = [];
      files.download = (blob, name) => { saved.push(name); };
      try { const blob = await view.csv(); assert.equal((await blob.text()).trim().split(/\r?\n/).length, 3); } finally { files.download = keep; }
      assert.ok(saved.length === 1 && /\.csv$/.test(saved[0]), saved.join());
      const table = await view.table(); try { assert.deepEqual(table.source.read, ['ds_huset0001'], 'the model it is made of'); } finally { await D.require('data/datasets').remove(table.id); }
    } finally { view.destroy(); host.remove(); }
    const none = form.create({ bytes: async () => new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 1 })), name: () => 'Hus' });
    try { await none.ready; assert.equal(none.el.querySelector('[data-resload-none]').getAttribute('data-resload-none'), 'schedule'); } finally { none.destroy(); }
    return 'ok';
  }, 120000);
})();
