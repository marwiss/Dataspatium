// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Road parts with their design facts (P-1947): 80 km/h is written in metres a second and read as 80, a part has its road's facts unless it
 * has its own, what is missing is told, the forms in Struktur write on the part chosen, and the card in Kontrollera with its table.
 * Made-up files only. The last test runs the core (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async (/** @type {string[]} */ ...groups) => { await D.ensure(['lines', ...groups]); return D.require('data/road-parts'); };
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  const metresASecond = (/** @type {any} */ add) => [add(`IFCDERIVEDUNIT((#${add(`IFCDERIVEDUNITELEMENT(#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},1)`)},#${add(`IFCDERIVEDUNITELEMENT(#${add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)')},-1)`)}),.LINEARVELOCITYUNIT.,$)`)];
  /** A road with a segment of 50 km/h that has the road's class, a carriageway in it, an intersection with nothing of its own, and a part without a kind. @param {any} [units] the project's more units, metres a second unless said */
  function road(units = metresASecond) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc', units });
    const part = (/** @type {string} */ name, /** @type {string} */ kind) => m.add(`IFCROADPART('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.ELEMENT.,.LONGITUDINAL.,${kind ? `.${kind}.` : '$'})`);
    const whole = m.add(`IFCROAD('${m.G()}',$,'Storgatan',$,$,#${m.place()},$,$,.ELEMENT.,.NOTDEFINED.)`); m.aggregate(m.site, [whole]);
    const segment = part('Sträckan', 'ROADSEGMENT'); const crossing = part('Korsningen', 'INTERSECTION'); const lane = part('Körbanan', 'CARRIAGEWAY'); const odd = part('Delen', ''); m.aggregate(whole, [segment, crossing, odd]); m.aggregate(segment, [lane]);
    m.properties([whole], 'Pset_RoadDesignCriteriaCommon', { RoadDesignClass: "IFCLABEL('Huvudgata')" }); m.properties([segment], 'Pset_RoadDesignCriteriaCommon', { DesignSpeed: 'IFCLINEARVELOCITYMEASURE(13.8888889)', LaneWidth: 'IFCPOSITIVELENGTHMEASURE(3.5)', Crossfall: 'IFCRATIOMEASURE(0.025)' });
    return { whole, segment, crossing, lane, odd, file: new File([m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")], 'vag.ifc', { type: 'application/octet-stream' }) };
  }
  const read = (/** @type {File} */ file, /** @type {string} */ name) => D.ensure(['import'], () => D.require('io/import').run(file, { format: 'model' }, null, name));
  const partsIn = async (/** @type {string} */ id) => { const src = await D.ensure(['road'], () => D.require('data/road-reading').sourceOf(id)); return D.require('data/ifc-step').details('roadparts', src.key + Math.random(), src.bytes); };

  test('road parts: 80 km/h is written in metres a second and read as 80, a wrong value is refused, and only what is changed is written (P-1947)', async (assert) => {
    const road_ = await load(); const step = road_.stepOf({ DesignSpeed: '80', DesignTrafficVolume: '4 000', RoadDesignClass: 'Huvudgata', LaneWidth: '3,5', Crossfall: '-2,5' });
    assert.deepEqual(step, { properties: [{ name: 'DesignSpeed', value: 22.2222222222 }, { name: 'DesignTrafficVolume', value: 4000 }, { name: 'RoadDesignClass', value: 'Huvudgata' }, { name: 'LaneWidth', value: 3.5 }, { name: 'Crossfall', value: -0.025 }], gone: [], bad: null });
    assert.equal(road_.shownOf({ design: { DesignSpeed: 22.2222222 } }).DesignSpeed, '80'); assert.deepEqual(road_.stepOf({ DesignSpeed: '80' }, {}, 1 / 3.6).properties, [{ name: 'DesignSpeed', value: 80 }], 'a file whose unit is km/h');
    assert.deepEqual(road_.stepOf({ DesignSpeed: '80,0', LaneWidth: '', RoadDesignClass: 'B' }, { DesignSpeed: '80', LaneWidth: '3.5', RoadDesignClass: 'B' }), { properties: [], gone: ['LaneWidth'], bad: null });
    assert.deepEqual([{ DesignSpeed: 'fort' }, { DesignSpeed: '0' }, { NumberOfThroughLanes: '1,5' }].map((v) => road_.stepOf(v).bad), [{ name: 'DesignSpeed', why: 'number' }, { name: 'DesignSpeed', why: 'over' }, { name: 'NumberOfThroughLanes', why: 'whole' }]);
    assert.deepEqual([['IfcRoad'], ['IfcRoadPart', 'ROADSEGMENT'], ['IfcRoadPart', 'CARRIAGEWAY'], ['IfcRoadPart'], ['IfcBridge']].map(([c, k]) => road_.takes(c, k)), [true, true, false, false, false], 'as the template of the set says');
    return 'ok';
  });

  test('road parts: a part has its road\'s facts unless it has its own, and what is missing is told of the parts that carry traffic (P-1947)', async (assert) => {
    const road_ = await load(); const part = (/** @type {number} */ id, /** @type {string} */ cls, /** @type {string} */ kind, /** @type {number|null} */ whole, design = {}) => ({ id, guid: 'g' + id, name: 'n' + id, cls, kind, whole, elements: [], design });
    const parts = [part(1, 'IfcRoad', 'NOTDEFINED', null, { RoadDesignClass: 'A', DesignSpeed: 20 }), part(2, 'IfcRoadPart', 'ROADSEGMENT', 1, { DesignSpeed: 10 }), part(3, 'IfcRoadPart', 'SIDEWALK', 1), part(4, 'IfcRoadPart', '', 1), part(5, 'IfcRoadPart', 'INTERSECTION', 2), part(6, 'IfcRoad', '', null)];
    const got = road_.missingOf(parts); const ids = (/** @type {string} */ k) => got.checks[k].map((/** @type {any} */ x) => x.id); assert.deepEqual(got.asked.map((/** @type {any} */ x) => x.id), [2, 5, 6], 'the road with parts is asked through them, one without by itself');
    assert.deepEqual([ids('V01'), ids('V02'), ids('V04'), ids('V06')], [[4], [6], [6], [2, 5, 6]]); const five = got.parts.find((/** @type {any} */ x) => x.id === 5); assert.deepEqual([five.facts.DesignSpeed, five.from.DesignSpeed.id, five.facts.RoadDesignClass, five.from.RoadDesignClass.id], ['36', 2, 'A', 1], 'the nearest whole that has it');
    return 'ok';
  });

  test('road parts: the forms in Struktur write on the part chosen, and a new part gets its facts in a step after its own (P-1947)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const road_ = await load('bearbeta'); D.require('ui/components'); const form = D.require('ui/bearbeta/road-part-form'); const x = road(); const ds = await read(x.file, 'Väg'); made.push(ds.id);
    const added = /** @type {any[]} */ ([]); const add = (/** @type {string} */ tool, /** @type {any} */ args) => { added.push([tool, args]); return { ok: true, ref: tool === 'create_spatial' ? 'new-1' : undefined }; };
    try {
      const src = await D.ensure(['road'], () => D.require('data/road-reading').sourceOf(ds.id)); const row = { c: 'IfcRoadPart', p: 'ROADSEGMENT', id: x.segment, n: 'Sträckan' };
      assert.deepEqual([[row, 'IFC4X3_ADD2'], [Object.assign({}, row, { p: 'CARRIAGEWAY' }), 'IFC4X3_ADD2'], [row, 'IFC4']].map(([r, schema]) => form.choicesFor(r, { schema }).length), [1, 0, 0]);
      let done = 0; const f = form.create({ row, source: src, add, onDone: () => { done++; } }); document.body.append(f.el); await f.ready; assert.ok(f.title && !f.el.textContent.includes(f.title), 'the section has the heading, the form not once more (G810)');
      try {
        const field = (/** @type {string} */ k) => f.el.querySelector(`[data-op-field="${k}"]`); assert.deepEqual(['DesignSpeed', 'LaneWidth', 'Crossfall', 'RoadDesignClass'].map((k) => field(k).value), ['50', '3.5', '2.5', '']); assert.ok(/Huvudgata.*Storgatan/.test(f.el.querySelector('[data-road-part-from]').textContent), f.el.textContent); assert.ok(!/road\.part/.test(f.el.textContent), f.el.textContent);
        assert.equal(await f.make(), false, 'nothing changed'); const type = (/** @type {string} */ k, /** @type {string} */ v) => { const i = field(k); i.value = v; i.dispatchEvent(new Event('input')); }; type('DesignSpeed', '80'); type('LaneWidth', ''); assert.equal(await f.make(), true);
        assert.deepEqual([added, done], [[['set_properties', { ids: [x.segment], pset: road_.PSET, properties: [{ name: 'DesignSpeed', value: 22.2222222222 }] }], ['remove_properties', { ids: [x.segment], pset: road_.PSET, properties: ['LaneWidth'], confirm: true }]], 1], 'on the part and not on the road');
        // Genomgående körfält, saved by the button (P-2097): whole lanes only.
        added.length = 0; const lanes = field('NumberOfThroughLanes'); assert.equal(lanes.getAttribute('label'), D.t('road.part.NumberOfThroughLanes')); const save = () => f.el.querySelector('[data-op-go] button').click(); type('NumberOfThroughLanes', '1,5'); save(); await waitFor(() => f.el.querySelector('[data-op-error]').textContent, 3000, 'the refusal'); assert.equal(added.length, 0);
        type('NumberOfThroughLanes', '2'); save(); await waitFor(() => added.length, 3000, 'saved'); assert.deepEqual(added, [['set_properties', { ids: [x.segment], pset: road_.PSET, properties: [{ name: 'NumberOfThroughLanes', value: 2 }] }]]);
      } finally { f.destroy(); }
      added.length = 0; const fresh = D.require('ui/bearbeta/structure-new').create({ choice: 'spatial-IfcRoadPart', row: { c: 'IfcRoad', id: x.whole, n: 'Storgatan', children: [] }, schema: 'IFC4X3_ADD2', marked: () => [], source: src, add, predefined: () => Promise.resolve(['ROADSEGMENT', 'SIDEWALK']) }); document.body.append(fresh.el);
      try {
        const kind = await waitFor(() => fresh.el.querySelector('[data-structure-new-field="predefined"]'), 3000, 'the kinds'); const speed = () => fresh.el.querySelector('[data-structure-new-field="DesignSpeed"]'); const choose = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        assert.ok(!speed(), 'no kind, no facts'); fresh.state.values.name = 'Etapp 2'; choose(kind, 'ROADSEGMENT'); const box = await waitFor(speed, 3000, 'the speed of a segment'); box.value = 'fort'; box.dispatchEvent(new Event('input')); assert.equal(await fresh.make(), false); assert.equal(added.length, 0, 'a wrong fact stops the part too');
        fresh.state.values.DesignSpeed = '60'; assert.equal(await fresh.make(), true); assert.deepEqual(added.map((a) => a[0]), ['create_spatial', 'set_properties']); assert.deepEqual([added[0][1].predefined_type, added[1][1].ids, added[1][1].properties], ['ROADSEGMENT', ['new-1'], [{ name: 'DesignSpeed', value: 16.6666666667 }]]);
      } finally { fresh.destroy(); }
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('road parts: the card in Kontrollera lists what is missing and gives every part with its facts as a table (P-1947)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await read(road().file, 'Väg'); made.push(ds.id); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'road-parts'); const press = (/** @type {string} */ q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      press('[data-road-parts-run]'); await waitFor(() => card.querySelector('[data-road-parts-counts], [data-road-parts-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-road-parts-error]'), card.textContent);
      const count = (/** @type {string} */ id) => { const x = card.querySelector(`[data-road-parts-check="${id}"]`); return x ? x.getAttribute('data-road-parts-count') : ''; }; assert.deepEqual(['V01', 'V02', 'V03', 'V04', 'V06'].map(count), ['1', '1', '2', '', '1'], card.textContent); assert.ok(!/road\.part|undefined|NaN/.test(card.textContent), card.textContent);
      const asked = shell.ctx.ui.dialog.prompt; shell.ctx.ui.dialog.prompt = async () => 'Vägdelarna'; try { press('[data-road-parts-table]'); const d = await waitFor(async () => (await datasets.list()).find((/** @type {any} */ y) => y.name === 'Vägdelarna'), 10000, 'the table'); made.push(d.id); assert.equal(d.rowCount, 5); } finally { shell.ctx.ui.dialog.prompt = asked; }
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('road parts: a speed is read by the file\'s own unit, derived or one by itself (P-2609)', async (assert) => {
    await load('import'); const datasets = D.require('data/datasets'); const base = await road().file.text(); const list = /IFCUNITASSIGNMENT\(\(/; assert.ok(list.test(base));
    const own = ["#9000=IFCSIUNIT(*,.LENGTHUNIT.,.KILO.,.METRE.);", '#9001=IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.);', '#9002=IFCMEASUREWITHUNIT(IFCTIMEMEASURE(3600.),#9001);', '#9003=IFCDIMENSIONALEXPONENTS(0,0,1,0,0,0,0);', "#9004=IFCCONVERSIONBASEDUNIT(#9003,.TIMEUNIT.,'hour',#9002);", '#9005=IFCDERIVEDUNITELEMENT(#9000,1);', '#9006=IFCDERIVEDUNITELEMENT(#9004,-1);', '#9007=IFCDERIVEDUNIT((#9005,#9006),.LINEARVELOCITYUNIT.,$);'];
    const text = base.replace(list, 'IFCUNITASSIGNMENT((#9007,').replace('IFCLINEARVELOCITYMEASURE(13.8888889)', 'IFCLINEARVELOCITYMEASURE(40.)').replace(/ENDSEC;\s*END-ISO/, own.join('\n') + '\nENDSEC;\nEND-ISO');
    const ds = await read(new File([text], 'vag.ifc'), 'Väg i km/h');
    try { const got = await partsIn(ds.id); assert.ok(Math.abs(got.speedUnit - 1 / 3.6) < 1e-9, String(got.speedUnit)); assert.equal(D.require('data/road-parts').shownOf(got.parts.find((/** @type {any} */ p) => p.name === 'Sträckan')).DesignSpeed, '40'); } finally { await datasets.remove(ds.id); }
  }, 60000);

  test('road parts: a file without a unit of speed has the number alone in the form, the table and the step, and a property\'s own unit goes before the project\'s (P-2609)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const road_ = await load('import', 'bearbeta', 'kontrollera', 'ai'); D.require('ui/components'); const speed = 'IFCLINEARVELOCITYMEASURE(13.8888889)';
    const own = ['#9000=IFCSIUNIT(*,.LENGTHUNIT.,.KILO.,.METRE.);', '#9001=IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.);', '#9002=IFCMEASUREWITHUNIT(IFCTIMEMEASURE(3600.),#9001);', '#9003=IFCDIMENSIONALEXPONENTS(0,0,1,0,0,0,0);', "#9004=IFCCONVERSIONBASEDUNIT(#9003,.TIMEUNIT.,'hour',#9002);", '#9005=IFCDERIVEDUNITELEMENT(#9000,1);', '#9006=IFCDERIVEDUNITELEMENT(#9004,-1);', '#9007=IFCDERIVEDUNIT((#9005,#9006),.LINEARVELOCITYUNIT.,$);'];
    try {
      for (const [name, units, unit, text, step, field] of /** @type {any[]} */ ([['utan enhet', null, null, '40', '40', ''], ['egen enhet', metresASecond, 1 / 3.6, '40', '40 km/h', 'km/h'], ['egen enhet, projektet utan', null, 1 / 3.6, '40', '40 km/h', 'km/h']])) {
        const x = road(units || (() => [])); let file = await x.file.text(); assert.ok(file.includes(speed + ',$)'), 'the property'); file = file.replace(speed + ',$)', `IFCLINEARVELOCITYMEASURE(40.),${unit ? '#9007' : '$'})`).replace(/ENDSEC;\s*END-ISO/, own.join('\n') + '\nENDSEC;\nEND-ISO');
        const ds = await read(new File([file], 'vag.ifc'), name); made.push(ds.id); const got = await partsIn(ds.id); const part = got.parts.find((/** @type {any} */ p) => p.id === x.segment);
        assert.ok(unit === null ? part.speedUnit === null && part.speed === null : Math.abs(part.speedUnit - unit) < 1e-9, `${name}: ${part.speedUnit}`); assert.equal(got.speedUnit, units ? 1 : null); assert.equal(road_.shownOf(part).DesignSpeed, text);
        const src = await D.ensure(['road'], () => D.require('data/road-reading').sourceOf(ds.id)); const added = /** @type {any[]} */ ([]); const form = D.require('ui/bearbeta/road-part-form').create({ row: { c: 'IfcRoadPart', p: 'ROADSEGMENT', id: x.segment, n: 'Sträckan' }, source: src, add: (/** @type {string} */ tool, /** @type {any} */ args) => { added.push(args); return { ok: true }; } }); document.body.append(form.el); await form.ready;
        try {
          const box = form.el.querySelector('[data-op-field="DesignSpeed"]'); assert.equal(box.value, text); assert.equal(form.el.textContent.includes('km/h') || form.el.innerHTML.includes('km/h'), !!field, `${name}: ${form.el.textContent}`);
          box.value = '60'; box.dispatchEvent(new Event('input')); assert.equal(await form.make(), true); assert.ok(Math.abs(added[0].properties[0].value - 60) < 1e-6, 'written in the unit it is in: ' + JSON.stringify(added));
        } finally { form.destroy(); }
        const op = { tool: 'set_properties', ids: [x.segment], pset: road_.PSET, properties: { DesignSpeed: 40 } }; const namer = D.require('ui/bearbeta/change-steps').namer({ datasetId: ds.id }); await namer.ready([op]); const said = namer.text(op, [op]); assert.ok(said.includes(step) && (field || !/km\/h|m\/s/.test(said)), `${name}: ${said}`);
        const card = D.require('ui/kinds/road-parts-card'); const table = card.tableOf(await card.run(ds.id)); const at = table.columns.findIndex((/** @type {any} */ c) => c.name.startsWith(D.t('road.part.DesignSpeed'))); assert.equal(table.columns[at].name.includes('km/h'), !!field, table.columns[at].name); assert.equal(table.rows.find((/** @type {any} */ r) => r[0] === 'Sträckan')[at], 40);
      }
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('road parts with Python: 80 km/h is written on the part alone, read back as 80, and undone (P-1947)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const datasets = D.require('data/datasets'); const road_ = await load('engines', 'ai', 'recipes'); const x = road(); const ds = await read(x.file, 'Väg'); const of = async (/** @type {number} */ id) => { const p = (await partsIn(ds.id)).parts.find((/** @type {any} */ y) => y.id === id); return road_.shownOf(p); };
    try {
      const w = D.require('ai/write-tools'); const cs = w.create('road-parts'); const recipes = D.require('data/recipes'); const step = road_.stepOf({ DesignSpeed: '80', DesignTrafficVolume: '4000', LaneWidth: '3,25', NumberOfThroughLanes: '2', Crossfall: '2,5', RoadDesignClass: 'Huvudgata' }, await of(x.crossing), (await partsIn(ds.id)).speedUnit);
      const out = w.call(cs, 'set_properties', { ids: [x.crossing], pset: road_.PSET, properties: step.properties }); assert.ok(out.ok, out.error); await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)) });
      assert.deepEqual(await of(x.crossing), { DesignSpeed: '80', DesignTrafficVolume: '4000', RoadDesignClass: 'Huvudgata', DesignVehicleClass: '', LaneWidth: '3.25', NumberOfThroughLanes: '2', Crossfall: '2.5' }); assert.deepEqual([(await of(x.whole)).DesignSpeed, (await of(x.segment)).DesignSpeed], ['', '50'], 'the road and the other part as they were');
      await recipes.undo(ds.id); assert.equal((await of(x.crossing)).DesignSpeed, ''); return 'ok';
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 420000);
})();
