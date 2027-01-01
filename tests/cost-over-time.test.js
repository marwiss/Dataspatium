// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Kostnad över tid (P-694): data/model-cashflow over small schedules made here (weeks, sharing, what cannot be placed), the
 * table and the CSV file, and the charts in Tidplan's strip.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  /** data/model-schedule's and data/model-costs' reads of tasks and items given as {id: {…}}. */
  function planOf(tasks, parts = []) {
    const day = D.require('data/model-schedule').dayOf; const map = new Map();
    for (const [id, x] of Object.entries(tasks)) map.set(Number(id), Object.assign({ id: Number(id), name: 'T' + id, identification: '', type: 'CONSTRUCTION', children: [], elements: [], after: [], completion: null, actualStart: null, actualFinish: null }, x, { start: day(x.start), finish: day(x.finish) }));
    return { schema: 'IFC4', schedules: [{ id: 1, name: 'Plan', roots: [...map.keys()] }], tasks: map, parts: new Map(parts), names: {} };
  }
  function moneyOf(items) {
    const map = new Map();
    for (const [id, x] of Object.entries(items)) map.set(Number(id), Object.assign({ id: Number(id), name: 'P' + id, identification: '', parent: null, children: [], elements: [], values: [{ amount: x.total, category: '' }], quantities: [], quantity: null, rate: x.total }, x));
    for (const k of map.values()) for (const c of k.children) map.get(c).parent = k.id;
    const roots = [...map.values()].filter((k) => k.parent === null);
    return { schema: 'IFC4', currency: 'SEK', schedules: [{ id: 2, name: 'Kalkyl', roots: roots.map((k) => k.id), total: roots.reduce((n, k) => n + (k.total || 0), 0) }], items: map, names: {} };
  }
  const near = (assert, a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why || ''} ${a} ≠ ${b}`);

  test('cost over time: weeks by ISO 8601, a cost spread over its tasks\' days, and what cannot be placed in time', async (assert) => {
    await D.ensure(['ai']);
    const flow = D.require('data/model-cashflow'); const day = D.require('data/model-schedule').dayOf;
    const week = (d) => flow.weekOf(flow.mondayOf(day(d)));
    assert.deepEqual(['2026-12-28', '2027-01-03', '2027-01-04', '2020-12-31', '2024-12-30', '1969-12-29'].map(week), ['2026-W53', '2026-W53', '2027-W01', '2020-W53', '2025-W01', '1970-W01']);
    // Ten days from a Thursday: four in the first week, six in the next; the painting that comes later bears nothing of what is built.
    const plan = planOf({ 10: { start: '2027-01-07', finish: '2027-01-16', elements: [100, 101] }, 11: { start: '2027-02-01', finish: '2027-02-05', elements: [101], type: 'RENOVATION' }, 12: { start: '2027-01-25', finish: '2027-01-26', elements: [104] }, 13: { elements: [103] }, 14: { start: '2027-01-25', finish: null } }, [[200, [100]], [102, [120, 121]], [104, [105]]]);
    plan.tasks.get(10).elements.push(120);
    const money = moneyOf({ 20: { total: 1000, elements: [100, 101] }, 21: { total: 90, elements: [103] }, 22: { total: 7, elements: [] }, 23: { total: null, values: [{ amount: null, category: '', error: true }] }, 24: { total: 60, elements: [102] }, 25: { total: 30, elements: [14] }, 26: { total: 10, elements: [200] } });
    const got = flow.curve(plan, 1, money, 2);
    assert.deepEqual(got.weeks.map((w) => w.week), ['2027-W01', '2027-W02', '2027-W03', '2027-W04'], 'every week between, also one without a cost');
    // 1000 for the two, 60 for the whole by its one part with a task, 10 for the whole of element 100.
    near(assert, got.weeks[0].cost, 1070 * 0.4); near(assert, got.weeks[1].cost, 1070 * 0.6); near(assert, got.weeks[2].cost, 0); near(assert, got.weeks[3].cost, 30, 'an item given to a task itself');
    // By a calendar without weekends: Thursday and Friday in the first week, five days in the next; one with no working day in the task changes nothing (G341).
    const works = (ids, weekdays) => ({ id: 5, assigned: ids, off: [], times: [{ name: null, weekdays, hours: [], start: null, finish: null }] });
    const kept = flow.curve(plan, 1, money, 2, [works([1], [1, 2, 3, 4, 5])]).weeks; near(assert, kept[0].cost, 1070 * 2 / 7); near(assert, kept[1].cost, 1070 * 5 / 7); near(assert, kept[3].sum, got.timed, 'nothing is lost');
    near(assert, flow.curve(plan, 1, money, 2, [works([10], [])]).weeks[0].cost, 1070 * 0.4);
    near(assert, got.weeks[3].sum, got.timed); near(assert, got.timed + got.untimed.cost + got.loose.cost, got.total, 'nothing is lost');
    assert.deepEqual([got.untimed, got.loose.cost, got.loose.items.map((k) => k.id), got.unknown.map((k) => k.id)], [{ cost: 90, elements: [103] }, 7, [22], [23]], 'a task without days gives no time');
    assert.deepEqual([got.uncosted.tasks.map((k) => k.id), got.uncosted.elements], [[12], [104]]);
    const table = flow.tableOf(got, 'SEK', t);
    assert.deepEqual(table.rows[0], ['2027-W01', '2027-01-04', '2027-01-10', 428, 428, 'SEK']);
    assert.ok(table.columns.every((c) => c.label && !c.label.startsWith('cashflow.')));
    const text = await (await D.require('io/export').tableBlob(table.columns.map((c) => ({ name: c.label, type: c.type })), table.rows, 'csv', { decimal: 'comma' })).text();
    assert.ok(text.split('\r\n')[1] === '2027-W01;2027-01-04;2027-01-10;428;428;SEK', text);
    return 'ok';
  }, 60000);

  test('cost over time: a price of its own stands for its parts, a sum is its parts\', and dates far apart are not laid out', async (assert) => {
    await D.ensure(['ai']);
    const flow = D.require('data/model-cashflow');
    const plan = planOf({ 10: { start: '2027-01-04', finish: '2027-01-08', elements: [100] }, 11: { start: '2027-01-11', finish: '2027-01-12', elements: [101] } });
    const part = { 31: { total: 40, elements: [100] }, 32: { total: 2, elements: [101] } };
    const run = (top) => flow.curve(plan, 1, moneyOf(Object.assign({ 30: Object.assign({ children: [31, 32] }, top) }, part)), 2).weeks.map((w) => Math.round(w.cost));
    assert.deepEqual(run({ total: 42, rate: null, values: [] }), [40, 2]);
    // A file may nest items in a circle: their cost is told as loose, and nothing hangs.
    const ring = moneyOf({ 20: { total: 5, children: [21] }, 21: { total: 5, children: [] } }); ring.items.get(21).children = [20];
    assert.deepEqual(flow.curve(plan, 1, ring, 2).loose.items.map((k) => k.id).includes(20), true);
    assert.deepEqual(run({ total: 42, rate: null, values: [{ amount: null, category: '*' }] }), [40, 2]);
    assert.deepEqual(run({ total: 100, rate: 100, values: [{ amount: 100, category: '' }] }), [50, 50], 'without elements of its own it takes its parts\', and their prices are in it');
    assert.deepEqual(run({ total: 10, rate: null, values: [{ amount: null, category: 'Arbete' }] }), [5, 5]);
    const far = flow.curve(planOf({ 10: { start: '1027-01-04', finish: '1027-01-08', elements: [100] }, 11: { start: '2027-01-11', finish: '2027-01-12', elements: [101] } }), 1, moneyOf({ 20: { total: 4, elements: [100, 101] } }), 2);
    assert.deepEqual([far.long, far.weeks.length, far.timed], [true, 0, 4]);
    assert.deepEqual(flow.curve(planOf({}), 1, moneyOf({ 20: { total: 4, elements: [100] } }), 2).weeks, []);
    return 'ok';
  }, 60000);

  test('cost over time: the two charts, the week table, the texts of what is left and the file, drawn from a model\'s file', async (assert) => {
    const form = await D.ensure(['ai'], () => D.require('ui/bearbeta/cost-curve'));
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'tid.ifc' });
    const walls = [...plain.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
    const g = (n) => "'0Flow4e" + String(n).padStart(15, '0') + "'";
    const extra = [`#9001=IFCWORKSCHEDULE(${g(1)},$,'Plan',$,$,$,'2027-01-01T00:00:00',$,$,$,$,'2027-01-01T00:00:00',$,.PLANNED.);`, `#9010=IFCTASK(${g(10)},$,'Resa',$,$,'1',$,$,$,.F.,$,#9021,.CONSTRUCTION.);`, "#9021=IFCTASKTIME($,$,$,.ELAPSEDTIME.,'P5D','2027-01-04T07:00:00','2027-01-15T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
      `#9031=IFCRELASSIGNSTOCONTROL(${g(31)},$,$,$,(#9010),$,#9001);`, `#9032=IFCRELASSIGNSTOPROCESS(${g(32)},$,$,$,(#${walls[0]}),$,#9010,$);`, `#9101=IFCCOSTSCHEDULE(${g(41)},$,'Kalkyl',$,$,$,.ESTIMATE.,$,$,$);`, `#9110=IFCCOSTITEM(${g(42)},$,'Väggar',$,$,'1',$,(#9150),$);`.replace('ä', '\\X\\E4'),
      '#9150=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(2400.),$,$,$,$,$,$,$);', `#9121=IFCRELASSIGNSTOCONTROL(${g(43)},$,$,$,(#9110),$,#9101);`, `#9122=IFCRELASSIGNSTOCONTROL(${g(44)},$,$,$,(#${walls[0]},#${walls[1]}),$,#9110);`];
    const bytes = new TextEncoder().encode(plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;'));
    const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:800px; z-index:9000; background:white;'; document.body.appendChild(host);
    const marked = [];
    const view = form.create({ bytes: async () => bytes, name: () => 'Hus', origin: () => ['ds_huset0001'], mark: (ids) => marked.push(...ids) });
    try {
      host.append(view.el); await view.ready;
      assert.equal(host.querySelector('[data-cashflow-timed]').getAttribute('data-cashflow-timed'), '1200');
      assert.equal(host.querySelector('[data-cashflow-weeks]').getAttribute('data-cashflow-weeks'), '2');
      assert.ok(host.querySelector('[data-cashflow-left="untimed"]').textContent.includes('1'), 'the wall without a task');
      host.querySelector('[data-cashflow-mark="untimed"]').click();
      assert.deepEqual(marked, [walls[1]]);
      const table = await view.table(); try { assert.deepEqual(table.source.read, ['ds_huset0001'], 'the model it is made of'); } finally { await D.require('data/datasets').remove(table.id); }
      const t0 = performance.now();
      while (host.querySelectorAll('[data-cashflow-chart][data-drawn] canvas').length < 2) { if (performance.now() - t0 > 60000) throw new Error('the charts were not drawn: ' + host.textContent.slice(0, 300)); await new Promise((r) => setTimeout(r, 30)); }
      const week = form.specOf([{ monday: 20820, week: '2027-W01', cost: 5, sum: 5 }], 'cost', 'SEK').encoding;
      assert.deepEqual(week.x.axis.values, ['2027-01-02'], 'a date where the week begins');
      assert.ok(week.x2.field === 'to' && week.y2.datum === 0, 'a bar as wide as its week stands on zero');
      const bare = Array.from(host.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.equal(bare.length, 0, 'every button has its tip');
      // Another theme draws the chart again in its colours, and the weeks folded out stay (P-3310).
      const theme = D.require('ui/theme'); const was = theme.get(); const fold = () => host.querySelector('details'); fold().open = true; await new Promise((r) => setTimeout(r, 100));
      try { const old = fold(); theme.set(theme.effective() === 'dark' ? 'light' : 'dark'); assert.ok(fold() !== old && fold().open, 'the weeks are still there to read'); } finally { theme.set(was); }
      const files = D.require('platform/files'); const keep = files.download; const saved = [];
      files.download = (blob, name) => { saved.push([name, blob.size > 50]); };
      try { assert.ok(host.querySelector('[data-cashflow-csv]')); await view.csv(); } finally { files.download = keep; }
      assert.ok(saved.length === 1 && /\.csv$/.test(saved[0][0]) && saved[0][1], JSON.stringify(saved));
    } finally { view.destroy(); host.remove(); }
    return 'ok';
  }, 120000);
})();
