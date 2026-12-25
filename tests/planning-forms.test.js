// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Arbetstider in Tidplan and Ändra posten in Kostnader (P-696): data/work-calendars over a small hand-written model, the
 * step each form makes of what differs, the forms' own steps, and a storey's texts taken off in Struktur.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const guid = (n) => ("'0Kalender" + String(n).padStart(13, '0') + "'");
  const ifc = (list, schema = 'IFC4') => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('k.ifc','2026-12-23T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;']
    .concat(list.map((l) => l.replace(/\bG(\d+)\b/g, (_m, n) => guid(n))), ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));
  const MODEL = ["#1=IFCWORKSCHEDULE(G1,$,'Bygget',$,$,'B',$,$,$,$,$,'2027-01-01',$,.PLANNED.);", "#2=IFCTASK(G2,$,'Stomme',$,$,'A1',$,$,$,.F.,$,$,.CONSTRUCTION.);",
    "#10=IFCWORKCALENDAR(G10,$,'Dagtid',$,$,$,(#11),(#12,#13),.FIRSTSHIFT.);", "#11=IFCWORKTIME('Vecka',$,$,#14,$,$);", "#12=IFCWORKTIME('Semester',$,$,$,'2027-07-05','2027-07-30');", "#13=IFCWORKTIME('1 maj',$,$,#15,'2027-05-01',$);",
    "#14=IFCRECURRENCEPATTERN(.WEEKLY.,$,(1,2,3,4,5),$,$,$,$,(#16,#17));", "#15=IFCRECURRENCEPATTERN(.YEARLY_BY_DAY_OF_MONTH.,(1),$,(5),$,$,$,$);", "#16=IFCTIMEPERIOD('07:00:00','12:00:00');", "#17=IFCTIMEPERIOD('12:30:00','16:00:00');",
    "#20=IFCWORKCALENDAR(G20,$,'Skift',$,$,$,(#21,#22),(#23),$);", "#21=IFCWORKTIME($,$,$,#24,'2027-01-01','2027-03-31');", '#22=IFCWORKTIME($,$,$,#24,$,$);', '#23=IFCWORKTIME($,$,$,#25,$,$);', '#24=IFCRECURRENCEPATTERN(.DAILY.,$,$,$,$,$,$,$);', '#25=IFCRECURRENCEPATTERN(.WEEKLY.,$,(7),$,$,2,$,$);',
    '#30=IFCRELASSIGNSTOCONTROL(G30,$,$,$,(#1),$,#10);'];

  test('work calendars: the weekdays, hours, days off and what works by each are read, and a form makes a step of what differs', async (assert) => {
    await D.ensure(['ai']);
    const cal = D.require('data/work-calendars');
    const { calendars } = await cal.load(ifc(MODEL)); const [day, shift] = calendars;
    assert.deepEqual([day.name, day.assigned, day.times], ['Dagtid', [1], [{ name: 'Vecka', weekdays: [1, 2, 3, 4, 5], hours: [{ start: '07:00', finish: '12:00' }, { start: '12:30', finish: '16:00' }], start: null, finish: null }]]);
    assert.deepEqual(day.off, [{ name: 'Semester', start: '2027-07-05', finish: '2027-07-30', yearly: false }, { name: '1 maj', start: '2027-05-01', finish: null, yearly: true }]);
    assert.deepEqual([cal.fits(day), cal.fits(shift)], [{ times: true, off: true }, { times: false, off: false }], 'two working times and every other Sunday are more than the form has');
    const v = cal.valuesOf(day);
    assert.deepEqual([v.start, v.breakStart, v.breakFinish, v.finish], ['07:00', '12:00', '12:30', '16:00']);
    assert.deepEqual(cal.stepOf(v, day), { step: null }, 'nothing differs');
    v.weekdays = [5, 1, 2, 3]; v.off.pop();
    assert.deepEqual(cal.stepOf(v, day).step, { tool: 'edit_work_calendar', args: { calendar: 10, name: null, identification: null, description: null, predefined_type: null,
      work_times: [{ name: 'Vecka', weekdays: [1, 2, 3, 5], hours: [{ start: '07:00', finish: '12:00' }, { start: '12:30', finish: '16:00' }], start: null, finish: null }], days_off: [{ name: 'Semester', start: '2027-07-05', finish: '2027-07-30', yearly: null }] } });
    const kept = cal.valuesOf(shift); kept.name = 'Tvåskift';
    assert.deepEqual([cal.stepOf(kept, shift).step.args.name, cal.stepOf(kept, shift).step.args.work_times, cal.stepOf(kept, shift).step.args.days_off], ['Tvåskift', null, null], 'what the form has not is kept');
    const own = Object.assign(cal.valuesOf(null), { name: 'Ny' });
    const why = (more) => cal.stepOf(Object.assign({}, own, { weekdays: [1] }, more), null).why;
    assert.deepEqual([cal.stepOf(cal.valuesOf(null), null).why, cal.stepOf(own, null).why, why({ start: '07:00' }), why({ start: '16:00', finish: '07:00' }), why({ start: '07:00', finish: '16:00', breakStart: '17:00', breakFinish: '18:00' }), why({ off: [{ name: '', start: '', finish: '', yearly: false }] }), why({ off: [{ name: '', start: '2027-02-02', finish: '2027-02-01', yearly: false }] })],
      ['name', 'days', 'hours', 'order', 'order', 'off', 'offorder']);
    for (const k of ['name', 'days', 'hours', 'order', 'off', 'offorder', 'same', 'taken']) assert.ok(t('workcal.err.' + k) !== 'workcal.err.' + k, k);
    return 'ok';
  }, 60000);

  test('work calendars: Arbetstider makes a calendar and gives it to the schedule, changes one, and removes it once confirmed', async (assert) => {
    await D.ensure(['ai', 'model-new']);
    const form = D.require('ui/bearbeta/work-calendar-form'); const w = D.require('ai/write-tools');
    const cs = w.create('kalender'); let sure = true; const asked = [];
    const o = { bytes: async () => ifc(MODEL), targets: () => [{ id: 1, name: 'Bygget' }, { id: 2, name: 'Stomme' }], ops: () => cs.ops, add: async (tool, args) => { const out = w.call(cs, tool, args); return out.ok ? out : { error: out.error || JSON.stringify(out) }; }, confirm: async (text) => { asked.push(text); return sure; } };
    const f = form.create(o); const q = (sel) => /** @type {any} */ (f.el.querySelector(sel));
    document.body.appendChild(f.el);
    try {
      await f.ready;
      assert.equal(f.state.id, 10, 'the calendar the schedule works by is shown first');
      assert.equal(q('[data-workcal-day="5"]').getAttribute('pressed'), 'true'); assert.equal(q('[data-workcal-day="6"]').getAttribute('pressed'), 'false');
      assert.equal(f.el.querySelectorAll('[data-workcal-off]').length, 2);
      const bare = Array.from(f.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.equal(bare.length, 0, 'every button has its tip');
      assert.equal(await f.go(), false, 'nothing is changed'); assert.equal(q('[data-workcal-error]').textContent, t('workcal.err.same'));
      f.state.target = '2'; assert.ok(await f.go(), f.state.error);
      f.choose('0'); assert.equal(f.state.target, '1', 'a new calendar is for the schedule');
      Object.assign(f.state.values, { name: 'dagtid', weekdays: [1, 2], start: '08:00', finish: '17:00' });
      assert.equal(await f.go(), false); assert.equal(f.state.error, t('workcal.err.taken'));
      f.state.values.name = 'Vinter'; assert.ok(await f.go(), f.state.error);
      sure = false; f.choose('20'); assert.ok(q('[data-workcal-help="kept"]'), 'more working times than the form has');
      assert.equal(await f.remove(), false); sure = true; assert.ok(await f.remove(), f.state.error);
      assert.ok(asked.length === 2 && asked[0].includes('Skift'), JSON.stringify(asked));
      assert.deepEqual(cs.ops.map((op) => [op.tool, op.calendar || op.name || op.ids, op.ids || null]), [['assign_work_calendar', 10, [2]], ['create_work_calendar', 'Vinter', null], ['assign_work_calendar', 'new-1', [1]], ['delete_elements', [20], [20]]]);
      assert.ok(cs.ops[3].confirm === true);
      const old = form.create(Object.assign({}, o, { bytes: async () => ifc([], 'IFC2X3') })); await old.ready;
      assert.ok(old.el.querySelector('[data-workcal-help="old"]') && !old.el.querySelector('dm-button'), 'IFC2X3 has none');
      old.destroy();
    } finally { f.destroy(); }
    return 'ok';
  }, 60000);

  test('cost item: Ändra posten changes what differs, an emptied field is taken off, and the item is removed with its parts or without', async (assert) => {
    await D.ensure(['ai', 'model-new']);
    const mod = D.require('ui/bearbeta/cost-item-form'); const costs = D.require('data/model-costs'); const w = D.require('ai/write-tools');
    const model = await costs.load(ifc(["#1=IFCCOSTSCHEDULE(G1,$,'Kalkyl',$,$,'K1',.ESTIMATE.,$,$,$);", "#10=IFCCOSTITEM(G10,$,'Stomme',$,$,'1',$,(#50),$);", "#11=IFCCOSTITEM(G11,$,'Vägg','Tegel',$,'1.1',$,(#51),(#61));".replace('ä', '\\X\\E4'), "#12=IFCCOSTITEM(G12,$,'Delat',$,$,'1.2',$,(#52),$);",
      "#50=IFCCOSTVALUE($,$,$,$,$,$,'*',$,$,$);", "#51=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(2000.),#70,$,$,'Material',$,$,$);", '#70=IFCMEASUREWITHUNIT(IFCVOLUMEMEASURE(2.),#71);', '#71=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);', '#52=IFCCOSTVALUE($,$,$,$,$,$,$,$,.ADD.,(#53,#54));',
      '#53=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(1.),$,$,$,$,$,$,$);', '#54=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(2.),$,$,$,$,$,$,$);', "#61=IFCQUANTITYVOLUME('Volym',$,#71,3.,$);", '#20=IFCRELNESTS(G20,$,$,$,#10,(#11,#12));', '#21=IFCRELASSIGNSTOCONTROL(G21,$,$,$,(#10),$,#1);']));
    const item = (id) => model.items.get(id); const wall = item(11);
    assert.deepEqual([wall.description, mod.fits(wall, false), mod.fits(item(12), false).price, mod.fits(item(10), false)], ['Tegel', { price: true, quantity: true }, false, { price: true, quantity: false }], 'a price in parts has no field');
    const v = mod.valuesOf(wall);
    assert.deepEqual(v, { name: 'Vägg', identification: '1.1', description: 'Tegel', amount: '1000', unit: 'm3', category: 'Material', quantity: '3', quantity_unit: 'm3', quantity_name: 'Volym' });
    assert.deepEqual(mod.stepOf(wall, v, false), { why: 'costitem.err.same' });
    const step = (more) => { const out = mod.stepOf(wall, Object.assign({}, v, more), false); return out.step ? Object.fromEntries(Object.entries(out.step.args).filter(([k, x]) => k !== 'item' && x !== null)) : out.why; };
    assert.deepEqual([step({ description: '' }), step({ amount: '1 250,5' }), step({ amount: '', category: '' }), step({ quantity: '' }), step({ quantity: '4' }), step({ name: ' ' }), step({ amount: 'x' }), step({ quantity: '-1' })],
      [{ description: '' }, { values: [{ amount: 1250.5, category: 'Material', unit_basis: { value: 1, unit: 'm3' } }] }, { values: [] }, { quantities: [] }, { quantities: [{ name: 'Volym', value: 4, unit: 'm3' }] }, 'costs5d.add.none', 'costs5d.err.rate', 'costitem.err.quantity']);
    // Its place: under another item, or the schedule's own (core 1.77.0).
    const put = (id, parent) => { const out = mod.stepOf(item(id), Object.assign(mod.valuesOf(item(id)), { parent }), false, model); return out.step ? Object.fromEntries(Object.entries(out.step.args).filter(([, x]) => x !== null)) : out.why; };
    assert.deepEqual([put(11, '12'), put(11, ''), put(11, '10'), put(10, '')], [{ item: 11, parent: 12 }, { item: 11, schedule: 1 }, 'costitem.err.same', 'costitem.err.same']);
    const cs = w.create('kostnad'); const add = async (tool, args) => { const out = w.call(cs, tool, args); return out.ok ? out : { error: out.error || JSON.stringify(out) }; };
    const f = mod.create({ item: wall, model, old: false, add, confirm: async () => true }); const g = mod.create({ item: item(10), model, old: false, add, confirm: async () => true });
    try {
      const row = f.el.querySelector('[data-op-form] > .dm-field-grid'); assert.ok(row && row.querySelectorAll(':scope > [data-op-field]').length === 9 && row.querySelector(':scope > [data-op-go]'), 'the fields in even columns (P-1490)');
      f.values.description = ''; f.values.quantity = '';
      assert.ok(await f.go()); assert.ok(await f.remove(), f.state.error); g.state.nested = 'delete'; assert.ok(await g.remove(), g.state.error);
      assert.deepEqual(cs.ops.map((op) => JSON.parse(JSON.stringify(op))), [{ tool: 'edit_cost_item', item: 11, description: '', quantities: [] }, { tool: 'remove_cost_item', item: 11, confirm: true }, { tool: 'remove_cost_item', item: 10, nested: 'delete', confirm: true }]);
      assert.ok(g.el.querySelector('[data-costitem-nested]') && !f.el.querySelector('[data-costitem-nested]'), 'only an item with parts asks about them');
      const place = f.el.querySelector('[data-op-field="parent"]'); assert.deepEqual([place.value, place.options.map((x) => x.value)], ['10', ['', '10', '12']]);
      assert.ok(!g.el.querySelector('[data-op-field="parent"]'), 'nowhere to put the only item outside itself');
    } finally { f.destroy(); g.destroy(); }
    // A price in a model without a currency (P-997): the currency first, once.
    const bare = w.create('valuta'); const has = () => bare.ops.some((op) => op.currency);
    const m = mod.create({ item: wall, old: false, add: async (tool, args) => { const out = w.call(bare, tool, args); return out.ok ? out : { error: JSON.stringify(out) }; }, moneyless: () => !has() });
    try { m.values.amount = '1100'; assert.ok(await m.go()); m.values.amount = '1200'; assert.ok(await m.go()); assert.deepEqual(bare.ops.map((op) => [op.tool, op.currency || '']), [['set_units', 'SEK'], ['edit_cost_item', ''], ['edit_cost_item', '']]); } finally { m.destroy(); }
    return 'ok';
  }, 60000);

  test('storey: its description and long name are taken off when asked, and an empty field alone changes nothing', async (assert) => {
    await D.ensure(['bearbeta', 'model-new']);
    const change = D.require('ui/bearbeta/structure-change'); const w = D.require('ai/write-tools');
    const row = { id: 7, g: '0Kalender0000000000007', n: 'Plan 1', c: 'IfcBuildingStorey' };
    assert.ok(change.stepFor('storey', row, { name: 'Plan 1', description: '' }, []).error);
    const step = change.stepFor('storey', row, { name: 'Plan 1', no_description: true, no_long_name: true, long_name: 'x' }, []);
    assert.deepEqual([step.args.name, step.args.description, step.args.long_name], [null, '', '']);
    const out = w.call(w.create('plan'), step.tool, step.args);
    assert.ok(out.ok, JSON.stringify(out));
    return 'ok';
  }, 60000);
})();
