// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Kostnader (P-81): data/model-costs over small hand-written models (nesting, unit prices with components and unit basis,
 * sums, currency, quantities against the elements' own, IFC2X3), the table, and the strip in Bearbeta with a price changed and a
 * quantity taken from the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const guid = (n) => ('0Cost5d' + String(n).padStart(15, '0'));
  const lines = (list) => list.map((l) => l.replace(/\bG(\d+)\b/g, (_m, n) => "'" + guid(n) + "'"));
  const ifc = (list, schema) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('c.ifc','2026-12-22T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema || 'IFC4'}'));`, 'ENDSEC;', 'DATA;']
    .concat(lines(list), ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));
  /** A cost schedule over two walls: a sum of a wall priced per volume and a door priced each, the wall's price in two parts. */
  const COSTS = (a, b) => ["#9101=IFCCOSTSCHEDULE(G1,$,'Kalkyl',$,$,'K1',.ESTIMATE.,'Utkast',$,$);", "#9110=IFCCOSTITEM(G10,$,'Stomme',$,$,'1',$,(#9150),$);", "#9150=IFCCOSTVALUE($,$,$,$,$,$,'*',$,$,$);",
    "#9111=IFCCOSTITEM(G11,$,'Yttervägg'  ,$,$,'1.1',$,(#9151),(#9161));".replace('ä', '\\X\\E4'), "#9112=IFCCOSTITEM(G12,$,'Montering',$,$,'1.2',$,(#9152),(#9162));", "#9113=IFCCOSTITEM(G13,$,'Fast',$,$,'2',$,(#9155),$);",
    "#9151=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(2000.),#9170,$,$,'Material',$,$,$);", '#9170=IFCMEASUREWITHUNIT(IFCVOLUMEMEASURE(2.),#9171);', '#9171=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);',
    "#9152=IFCCOSTVALUE($,$,$,$,$,$,$,$,.ADD.,(#9153,#9154));", "#9153=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(10.),$,$,$,'Arbete',$,$,$);", "#9154=IFCCOSTVALUE($,$,IFCREAL(2.5),$,$,$,'Material',$,$,$);", "#9155=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(500.),$,$,$,$,$,$,$);",
    "#9161=IFCQUANTITYVOLUME('NetVolume',$,#9172,3000.,$);", '#9172=IFCSIUNIT(*,.VOLUMEUNIT.,.DECI.,.CUBIC_METRE.);', "#9162=IFCQUANTITYCOUNT('Antal',$,$,4.,$);",
    '#9120=IFCRELNESTS(G20,$,$,$,#9110,(#9111,#9112));', '#9121=IFCRELASSIGNSTOCONTROL(G21,$,$,$,(#9110,#9113),$,#9101);', `#9122=IFCRELASSIGNSTOCONTROL(G22,$,$,$,(#${a},#${b}),$,#9111);`, `#9123=IFCRELASSIGNSTOCONTROL(G23,$,$,$,(#${a},#${b}),$,#9112);`];
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('costs: items nested and in order, their unit prices, quantities and sums, and the elements they cover', async (assert) => {
    await D.ensure(['ai']);
    const costs = D.require('data/model-costs');
    const model = await costs.load(ifc(["#1=IFCPROJECT(G101,$,'P',$,$,$,$,$,#2);", '#2=IFCUNITASSIGNMENT((#3,#4));', "#3=IFCMONETARYUNIT('SEK');", '#4=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);', "#5=IFCWALL(G105,$,'A',$,$,$,$,$,$);", "#6=IFCWALL(G106,$,'B',$,$,$,$,$,$);"].concat(COSTS(5, 6))));
    assert.equal(model.currency, 'SEK');
    assert.deepEqual(model.schedules.map((s) => [s.name, s.type, s.status, s.roots]), [['Kalkyl', 'ESTIMATE', 'Utkast', [9110, 9113]]]);
    const rows = costs.rowsOf(model, 9101);
    assert.deepEqual(rows.map((r) => [r.item.identification, r.depth, r.item.rate, r.item.quantity, r.item.unit, r.item.total]), [['1', 0, null, null, '', 3050], ['1.1', 1, 1000, 3, 'm³', 3000], ['1.2', 1, 12.5, 4, '', 50], ['2', 0, 500, null, '', 500]]);
    assert.equal(model.schedules[0].total, 3550);
    assert.deepEqual(rows[1].item.elements, [5, 6]);
    // The model's quantities are in SI: 4 m³ is 4 000 dm³, the item's own unit.
    const volume = costs.follow(rows[1].item, { NetVolume: 4 });
    assert.deepEqual([volume.now, volume.differs, volume.step], [4000, true, { tool: 'set_entity_attributes', args: { id: 9161, attributes: { VolumeValue: 4000 } } }]);
    assert.equal(costs.follow(rows[1].item, { NetVolume: 3 }).differs, false);
    assert.equal(costs.follow(rows[1].item, {}), null, 'nothing to compare with');
    assert.equal(costs.follow(rows[2].item, {}).now, 2, 'a count follows the number of elements');
    const table = costs.tableOf(model, 9101, t);
    assert.deepEqual(table.rows[1].slice(0, 9), [2, '1.1', 'Yttervägg', 3, 'm³', 1000, 3000, 'SEK', 2]);
    assert.deepEqual(table.rows.filter((r) => r[4] === t('ai.change.cost.pcs')).map((r) => r[1]), ['1.2'], 'a count is in pieces (P-2674)');
    assert.ok(table.columns.every((c) => c.label && !c.label.startsWith('costs5d.')), 'every column has its text');
    return 'ok';
  }, 60000);

  test('costs: a price per metre on a length in millimetres counts in metres, and one per square metre on a length counts nothing', async (assert) => {
    await D.ensure(['ai']);
    const costs = D.require('data/model-costs');
    const price = (id, amount, per) => [`#${id}=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(${amount}.),${per ? '#' + per : '$'},$,$,$,$,$,$);`];
    const model = await costs.load(ifc(["#1=IFCPROJECT(G101,$,'P',$,$,$,$,$,#2);", '#2=IFCUNITASSIGNMENT((#4));', '#4=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#70=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#71=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(1.),#70);', '#72=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);', '#73=IFCMEASUREWITHUNIT(IFCAREAMEASURE(1.),#72);',
      "#61=IFCQUANTITYLENGTH('Length',$,$,3178.05,$);", "#62=IFCQUANTITYLENGTH('Length',$,#70,2.,$);", "#10=IFCCOSTITEM(G10,$,'Balk',$,$,$,$,(#50),(#61));", "#11=IFCCOSTITEM(G11,$,'Två längder',$,$,$,$,(#50),(#61,#62));", "#12=IFCCOSTITEM(G12,$,'Yta',$,$,$,$,(#51),(#61));", "#13=IFCCOSTITEM(G13,$,'Utan enhet',$,$,$,$,(#52),(#62));",
      "#14=IFCCOSTITEM(G14,$,'Två delar',$,$,$,$,(#53),(#61));", "#53=IFCCOSTVALUE($,$,$,$,$,$,$,$,.ADD.,(#50,#54));"].concat(price(50, 1000, 71), price(51, 900, 73), price(52, 30, 0), price(54, 200, 71))));
    const of = (id) => { const k = model.items.get(id); return [k.quantity, k.unit, k.rate, k.total === null ? null : Number(k.total.toFixed(4))]; };
    assert.deepEqual([10, 11, 13, 14].map(of), [[3.17805, 'm', 1000, 3178.05], [5.17805, 'm', 1000, 5178.05], [2, 'm', 30, 60], [3.17805, 'm', 1200, 3813.66]]);
    assert.deepEqual([model.items.get(12).total, model.items.get(12).left], [null, 1], 'a price per square metre says nothing of a length');
    return 'ok';
  }, 60000);

  test('costs: a sum of one category, a quantity two items share, units that do not add up, and the values of IFC2X3', async (assert) => {
    await D.ensure(['ai']);
    const costs = D.require('data/model-costs');
    const model = await costs.load(ifc(["#10=IFCCOSTITEM(G10,$,'Arbete',$,$,$,$,(#50),$);", "#50=IFCCOSTVALUE($,$,$,$,$,$,'Arbete',$,$,$);", "#11=IFCCOSTITEM(G11,$,'a',$,$,$,$,(#51,#52),(#61));", "#12=IFCCOSTITEM(G12,$,'b',$,$,$,$,(#52),(#61,#62));", "#13=IFCWALL(G13,$,$,$,$,$,$,$,$);",
      "#51=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(3.),$,$,$,'Arbete',$,$,$);", "#52=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(7.),$,$,$,'Material',$,$,$);", "#61=IFCQUANTITYLENGTH('Length',$,#70,5.,$);", "#62=IFCQUANTITYAREA('Area',$,#71,5.,$);", '#70=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#71=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);',
      '#20=IFCRELNESTS(G20,$,$,$,#10,(#11,#12));', '#21=IFCRELASSIGNSTOCONTROL(G21,$,$,$,(#13),$,#11);']));
    const item = (id) => model.items.get(id);
    assert.deepEqual([item(10).total, item(11).total, item(12).total, item(12).quantity], [15, 50, null, null], 'the work alone; metres and square metres give no sum');
    // A price per m² with no quantity is in no sum (G477), and an item under one with a price of its own is outside its sum: both are told (G340).
    const bare = await costs.load(ifc(["#10=IFCCOSTITEM(G10,$,'Golv',$,$,$,$,(#50),$);", "#50=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(850.),#51,$,$,$,$,$,$);", '#51=IFCMEASUREWITHUNIT(IFCAREAMEASURE(1.),#71);', '#71=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);',
      "#11=IFCCOSTITEM(G11,$,'Lim',$,$,$,$,(#52),$);", '#52=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(120.),$,$,$,$,$,$,$);', '#20=IFCRELNESTS(G20,$,$,$,#10,(#11));']));
    const [floor, glue] = [10, 11].map((id) => bare.items.get(id));
    assert.deepEqual([floor.total, floor.unmeasured, floor.apart, glue.total, glue.unmeasured, glue.apart], [null, 'm²', true, 120, '', false]);
    assert.deepEqual([bare.schedules[0].total, bare.schedules[0].left, floor.left, glue.left], [0, 1, 1, 0], 'the sum says that one is left out');
    // The steps of a price and of the critical path in words (G330, G339).
    const say = (attributes) => D.require('ai/write-tools').describe({ tool: 'set_entity_attributes', id: 9, attributes });
    assert.ok(say({ AppliedValue: { type: 'IfcMonetaryMeasure', value: 900 } }).endsWith(': ' + D.t('ai.change.cost.price', { n: '900' })), say({ AppliedValue: { type: 'IfcMonetaryMeasure', value: 900 } }));
    assert.equal(say({ IsCritical: true, TotalFloat: 'P0D' }), D.t('ai.change.set_entity_attributes', { id: '9', attributes: `${D.t('ai.change.task.critical')}, ${D.t('ai.change.task.float.total', { n: 0 })}` }));
    assert.ok(say({ Name: 'A' }).endsWith(': ' + D.t('ai.change.attribute.Name', { value: 'A' })) && say({ Tag: 'A' }).includes("Tag = 'A'"));
    assert.ok(say({ Name: 'VS-01', LongName: 'Värme hus A' }).endsWith(`${D.t('ai.change.attribute.designation', { value: 'VS-01' })}, ${D.t('ai.change.attribute.LongName', { value: 'Värme hus A' })}`), 'a system\'s designation and name (G370)');
    assert.ok(D.require('ai/write-tools').describe({ tool: 'set_units', angle: 'deg' }).includes(`${D.t('ai.change.units.angle')} ${D.t('ai.change.units.deg')}`), 'degrees by their name (G336)');
    assert.equal(model.schedules[0].id, 0, 'items no schedule holds');
    const got = costs.follow(item(11), { Length: 0.006 });
    assert.deepEqual([got.now, got.differs, got.step], [6, true, null], 'another item has the quantity too');
    const old = await costs.load(ifc(["#1=IFCCOSTSCHEDULE(G1,$,'Kalkyl',$,$,$,$,$,'Klar',$,$,'K1',.TENDER.);", "#2=IFCCOSTITEM(G2,$,'Grund',$,$);", '#3=IFCRELASSIGNSTOCONTROL(G3,$,$,$,(#2),$,#1);', '#4=IFCRELASSOCIATESAPPLIEDVALUE(G4,$,$,$,(#2),#5);', "#5=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(900.),$,$,$,'Total',$);"], 'IFC2X3'));
    assert.deepEqual([old.schedules[0].type, old.schedules[0].status, old.schedules[0].total], ['TENDER', 'Klar', 900]);
    return 'ok';
  }, 60000);

  test('costs: an item that counts with an element\'s own quantity follows the file shown, and is offered no other (G476)', async (assert) => {
    const view = await D.ensure(['ai'], () => D.require('ui/bearbeta/costs-view')); const costs = D.require('data/model-costs');
    // The beam is 4 m in the file shown and 5 m in the one saved; the second item has the length of one beam and covers two.
    const bytes = ifc(["#1=IFCPROJECT(G101,$,'P',$,$,$,$,$,#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', "#5=IFCBEAM(G105,$,'A',$,$,$,$,$,$);", "#6=IFCBEAM(G106,$,'B',$,$,$,$,$,$);",
      "#7=IFCQUANTITYLENGTH('Length',$,$,4000.,$);", "#8=IFCELEMENTQUANTITY(G108,$,'Qto_BeamBaseQuantities',$,$,(#7));", '#9=IFCRELDEFINESBYPROPERTIES(G109,$,$,$,(#5,#6),#8);',
      "#10=IFCCOSTSCHEDULE(G1,$,'Kalkyl',$,$,$,.ESTIMATE.,$,$,$);", "#11=IFCCOSTITEM(G11,$,'Balk',$,$,'1',$,(#15),(#7));", "#12=IFCCOSTITEM(G12,$,'Balkar',$,$,'2',$,(#15),(#16));", '#15=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(2.),$,$,$,$,$,$,$);', "#16=IFCQUANTITYLENGTH('Length',$,$,5000.,$);",
      '#20=IFCRELASSIGNSTOCONTROL(G20,$,$,$,(#11,#12),$,#10);', '#21=IFCRELASSIGNSTOCONTROL(G21,$,$,$,(#5),$,#11);', '#22=IFCRELASSIGNSTOCONTROL(G22,$,$,$,(#5,#6),$,#12);']);
    assert.deepEqual(await costs.quantitiesIn(bytes, [5]), [{ id: 5, namn: 'Length', varde: 4 }], 'in metres, as the model\'s table has it');
    assert.deepEqual([...await costs.heldIn(bytes, [7, 16])], [7]);
    const added = [];
    const strip = view.create({ name: () => 'x', origin: () => ['ds_huset0001'], choose: () => {}, add: async (tool, args) => { added.push(args); return {}; }, onClose: () => {}, quantities: async (ids) => ids.map((id) => ({ id, namn: 'Length', varde: 5 })) });
    document.body.appendChild(strip.el);
    try {
      await strip.show('a', async () => bytes);
      assert.deepEqual(strip.differing().map((k) => k.id), [12], 'only the item with a quantity of its own is offered the model\'s');
      await strip.update([strip.state.model.items.get(11)]); assert.equal(added.length, 0, 'the beam\'s own length is not written over');
      assert.ok(strip.el.querySelector('[data-costs5d-take="11"]').hasAttribute('disabled'));
      await strip.update(strip.differing()); assert.deepEqual(added, [{ id: 16, attributes: { LengthValue: 10000 } }]);
      const table = await strip.table(); try { assert.deepEqual(table.source.read, ['ds_huset0001'], 'the model it is made of'); } finally { await D.require('data/datasets').remove(table.id); }
    } finally { strip.destroy(); }
    // B is a part that is all of A: the item that covers both has the length once, as the file says (P-2650).
    const whole = view.create({ name: () => 'x', choose: () => {}, add: async () => ({}), onClose: () => {}, quantities: async (ids) => ids.map((id) => ({ id, namn: 'Length', varde: 5 })), wholes: async (ids) => { assert.deepEqual(ids, [5, 6]); return new Map([[5, [6]]]); } });
    document.body.appendChild(whole.el);
    try { await whole.show('a', async () => bytes); assert.deepEqual(whole.differing().map((k) => k.id), [], 'the whole and its part once'); } finally { whole.destroy(); }
    return 'ok';
  }, 60000);

  test('costs in Bearbeta: the items under the view, a unit price changed and a quantity taken from the model in Ändringar', async (assert) => {
    const view = await D.ensure(['ai'], () => D.require('ui/bearbeta/costs-view'));
    assert.deepEqual(view.rateStep({ values: [{ id: 5, amount: 2000, basis: { value: 2, unit: 'm³' } }] }, 1100), { tool: 'set_entity_attributes', args: { id: 5, attributes: { AppliedValue: { type: 'IfcMonetaryMeasure', value: 2200 } } } });
    assert.equal(view.rateStep({ values: [{ id: 5, amount: 1, basis: null }, { id: 6, amount: 1, basis: null }] }, 1), null);
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'kostnad.ifc' });
      const walls = [...plain.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
      const text = plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => lines(COSTS(walls[0], walls[1])).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;');
      const ds = await D.require('io/import').run(new File([text], 'kostnad.ifc'), { format: 'model' }, null, 'Kostnadshus');
      made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      q('[data-model-costs5d-toggle]').click();
      await waitFor(() => q('[data-costs5d-rows="4"]'), 60000, 'the items');
      assert.equal(q('[data-costs5d-total]').getAttribute('data-costs5d-total'), '3550');
      const bare = Array.from(root.querySelectorAll('[data-costs5d] dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.deepEqual(bare.map((b) => b.outerHTML.slice(0, 120)), [], 'every button has its tip');
      const tops = Array.from(root.querySelectorAll('[data-costs5d] .dm-model-strip-end > *')).map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
      assert.ok(tops.length > 7 && Math.max(...tops) - Math.min(...tops) < 6, 'the buttons in one row (P-2884): ' + tops);
      // Över tiden opens under the head and closes again.
      q('[data-cashflow-open]').click(); await waitFor(() => q('[data-cost-curve]'), 20000, 'the costs over time');
      q('[data-cashflow-open]').click(); await waitFor(() => !q('[data-cost-curve]'), 5000, 'closed');
      // Four pieces, two walls: the count is taken from the model.
      const offered = Number(q('[data-costs5d-update]').getAttribute('data-costs5d-update'));
      q('[data-costs5d-take="9112"]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 1, 20000, 'the quantity in Ändringar');
      // The step waits in Ändringar, so neither the row nor Uppdatera mängderna offers it again (P-678).
      await waitFor(() => q('[data-costs5d-take="9112"]').hasAttribute('disabled'), 5000, 'the row says that the quantity waits');
      assert.equal(Number(q('[data-costs5d-update]').getAttribute('data-costs5d-update')), offered - 1, 'one less to update');
      q('[data-costs5d-pick="9111"]').click();
      await waitFor(() => q('.dm-right [data-record-card="9111"]'), 60000, 'the item in the inspector');
      await waitFor(() => q('[data-model-stack-element="9111"]'), 20000, 'the item among the chosen');
      assert.ok(q('[data-model-stack-element="9111"]').textContent.includes('Yttervägg'), 'the chosen item by its name, not its number: ' + q('[data-model-stack-element="9111"]').textContent);
      const rate = q('[data-costs5d-rate]');
      assert.equal(rate.value, '1000');
      rate.value = '1100'; rate.dispatchEvent(new Event('change'));
      q('[data-costs5d-change]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 2, 20000, 'the price in Ändringar');
      // A new item under the one chosen, and the elements marked given to it (core 1.58.0).
      q('[data-costs5d-add]').click();
      const field = (key, value) => { const x = q(`[data-costs5d] [data-op-field="${key}"]`); x.value = value; x.dispatchEvent(new Event('change')); };
      field('name', 'Målning'); field('amount', 'abc'); q('[data-op-form="item"] [data-op-go]').click();
      assert.ok(q('[data-op-form="item"] [data-op-error]').textContent.includes(t('field.err.number')) && root.querySelectorAll('[data-ai-changes] li').length === 2, 'letters are no price, and it is said (G338)');
      const gives = (on) => { const x = q('[data-op-form="item"] [data-op-field="gives"]'); x.checked = on; x.dispatchEvent(new Event('change')); };
      field('amount', '180'); field('currency', 'nok'); gives(true); q('[data-op-form="item"] [data-op-go]').click();
      await waitFor(() => q('[data-op-form="item"] [data-op-error]').textContent === t('costs5d.assign.none'), 5000, 'no element is marked'); assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 2, 'and nothing made'); gives(false);
      const box = q('[data-op-form="item"]').parentElement; assert.ok(box.scrollHeight <= box.clientHeight + 1, `the form in its whole height (G479): ${box.scrollHeight} in ${box.clientHeight}`);
      q('[data-op-form="item"] [data-op-go]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 4, 20000, 'the currency the model lacks, and the item, in Ändringar');
      assert.ok(q('[data-ai-changes]').textContent.includes('NOK'), q('[data-ai-changes]').textContent);
      assert.ok(!q('[data-costs5d] [data-op-field="currency"]'), 'asked for once');
      q('[data-costs5d-assign]').click();
      assert.ok(q('[data-op-form="assign"]') && !q('[data-op-form="item"]'), 'one form at a time');
      assert.equal(q('[data-op-form="assign"] [data-op-field="quantity"]').getAttribute('label'), t('costs5d.assign.quantity'), 'a name is asked for (G816)'); const pane = q('[data-costs5d]'); const inner = Array.from(pane.children).reduce((sum, x) => sum + x.getBoundingClientRect().height, 0);
      assert.ok(pane.getBoundingClientRect().height <= inner + 4 && q('[data-costs5d] .dm-model-strip-body').getBoundingClientRect().height <= q('[data-costs5d] .dm-model-strip-body').scrollHeight + 1, `no empty area under the form (G816): ${pane.getBoundingClientRect().height} for ${inner}`);
      // The item chosen has its elements lit in the view, but is no element itself (G337).
      q('[data-op-go]').click(); await waitFor(() => q('[data-op-form="assign"] [data-op-error]').textContent === t('costs5d.assign.none'), 5000, 'mark elements first'); assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 4);
      q('[data-uncosted-open]').click(); (await waitFor(() => q('[data-uncosted-mark] button') || q('[data-uncosted-mark]'), 20000, 'the elements without a cost')).click();
      await waitFor(() => !q('[data-model-stack-element="9111"]') && q('[data-model-stack-element]'), 20000, 'elements chosen in place of the item');
      if (!q('[data-op-form="assign"]')) q('[data-costs5d-assign]').click();
      q('[data-op-go]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 5, 20000, 'the elements in Ändringar');
      // The step is there before the form is done with the press, and a press meanwhile is not taken: the next one comes as an event of its own, as a person's does.
      await new Promise((r) => { setTimeout(r, 0); });
      // A quantity the elements do not have is measured first, in a step of its own (P-1538).
      if (!q('[data-op-form="assign"]')) q('[data-costs5d-assign]').click();
      field('quantity', 'GrossSideArea'); q('[data-op-go]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 7, 20000, 'the measuring and the assignment in Ändringar');
      assert.ok(Array.from(root.querySelectorAll('[data-ai-changes] li'))[5].textContent.includes('Räkna basmängder'), 'measured before it is used');
      // An item made for what is marked, in one go (G478).
      if (!q('[data-op-form="item"]')) q('[data-costs5d-add]').click();
      field('name', 'Fogning'); field('amount', '10'); gives(true); q('[data-op-form="item"] [data-op-go]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 9, 20000, 'the item and what it covers in Ändringar'); assert.ok(Array.from(root.querySelectorAll('[data-ai-changes] li'))[8].textContent.includes('Fogning'), 'given to the item just made');
      q('[data-model-schedule4d-toggle]').click();
      await waitFor(() => q('[data-schedule4d-none]'), 60000, 'Tidplan in its place, empty');
      assert.ok(!q('[data-costs5d]'), 'one strip at a time');
      // A task added waits in Ändringar, and the empty Tidplan says so (P-1625).
      q('[data-schedule4d-add]').click(); const name = await waitFor(() => q('[data-op-form="task"] [data-op-field="name"]'), 10000, 'Ny uppgift'); name.value = 'Grund'; name.dispatchEvent(new Event('change'));
      q('[data-op-form="task"] [data-op-go]').click();
      const waits = await waitFor(() => q('[data-schedule4d-none="waits"]'), 20000, 'the task waits'); assert.equal(waits.getAttribute('heading'), D.t('schedule4d.waits', { n: 1 }));
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();
