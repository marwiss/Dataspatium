// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the properties and the material of Ändra de markerade (P-489, ui/bearbeta/batch-properties and elements-batch). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const fire = { name: 'FireRating', kind: 'text', description: 'Fire rating' };
  const TEMPLATES = {
    IfcWall: [{ name: 'Pset_WallCommon', properties: [{ name: 'Status', kind: 'enum', values: ['NEW'] }, fire, { name: 'LoadBearing', kind: 'boolean' }, { name: 'ThermalTransmittance', kind: 'number' }] }],
    IfcSlab: [{ name: 'Pset_SlabCommon', properties: [fire, { name: 'IsExternal', kind: 'boolean' }] }, { name: 'Pset_TypeOnly', targets: ['type'], properties: [fire] }],
    IfcSpace: [],
  };

  test('Ändra de markerade: a property across classes goes in each class\'s own set, a material past those with layers, and what is left out is counted (P-489)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const props = D.require('ui/bearbeta/batch-properties');
    const elements = [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcSlab' }, { id: 3, typ: 'IfcWall' }, { id: 4, typ: 'IfcSpace' }];
    const steps = (rows, more = {}, layered = null) => props.stepsFor(elements, TEMPLATES, Object.assign({ rows, material: '', category: '' }, more), layered);
    assert.deepEqual(props.propertiesOf(elements, TEMPLATES, 'common').map((x) => [x.p.name, x.n]), [['FireRating', 3], ['LoadBearing', 2], ['ThermalTransmittance', 2]], 'neither Status nor IsExternal');
    assert.deepEqual(steps([{ pset: 'common', prop: 'FireRating', value: 'EI 60' }, { pset: 'common', prop: 'ThermalTransmittance', value: '0,18' }]), { steps: [{ tool: 'set_properties', args: { ids: [1, 3], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI 60' }, { name: 'ThermalTransmittance', value: 0.18 }] } }, { tool: 'set_properties', args: { ids: [2], pset: 'Pset_SlabCommon', properties: [{ name: 'FireRating', value: 'EI 60' }] } }],
      left: [t('model.batch.prop.left.one', { prop: 'FireRating' }), t('model.batch.prop.left', { n: 2, prop: 'ThermalTransmittance' })], error: '' }, 'two of one set in one step');
    assert.equal(steps([{ pset: 'common', prop: 'ThermalTransmittance', value: 'låg' }]).error, t('model.batch.prop.err.kind', { prop: 'ThermalTransmittance' }));
    assert.equal(steps([{ pset: 'common', prop: '', value: 'EI 60' }]).error, t('model.batch.prop.err.prop'));
    assert.equal(steps([{ pset: 'common', prop: 'FireRating', value: '' }]).error, t('model.batch.prop.err.value', { prop: 'FireRating' }));
    assert.deepEqual(steps([], { material: 'Betong', category: 'concrete' }, new Set([3])), { steps: [{ tool: 'assign', args: { ids: [1, 2], storey: null, material: 'Betong', category: 'concrete' } }], left: [t('model.batch.material.left', { n: 2 })], error: '' });
  });

  test('Ändra de markerade: values taken from one of the marked, only those that the others can take and have not (P-539)', async (assert) => {
    await ai();
    const props = D.require('ui/bearbeta/batch-properties');
    const byClass = { IfcWall: TEMPLATES.IfcWall.concat([{ name: 'Pset_ManufacturerOccurrence', properties: [{ name: 'SerialNumber', kind: 'text' }] }]), IfcSlab: TEMPLATES.IfcSlab };
    const elements = [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcSlab' }, { id: 3, typ: 'IfcWall' }];
    const v = (id, uppsattning, namn, varde) => ({ id, uppsattning, namn, varde });
    const values = [v(1, 'Pset_WallCommon', 'FireRating', 'EI 60'), v(1, 'Pset_WallCommon', 'LoadBearing', 'TRUE'), v(1, 'Pset_WallCommon', 'ThermalTransmittance', '0.18'), v(1, 'Pset_WallCommon', 'Status', 'NEW'), v(1, 'Pset_WallCommon', 'IsExternal', 'true'),
      v(1, 'Pset_ManufacturerOccurrence', 'SerialNumber', 'A1'), v(1, 'Egen', 'Kod', 'x'), v(3, 'Pset_WallCommon', 'LoadBearing', 'true'), v(3, 'Pset_WallCommon', 'ThermalTransmittance', '0.25')];
    const rows = props.rowsFrom(elements, byClass, values, 1);
    assert.deepEqual(rows, [{ pset: 'common', prop: 'FireRating', value: 'EI 60', from: 1 }, { pset: 'common', prop: 'ThermalTransmittance', value: '0.18', from: 1 }], 'neither the status, the serial number, a set of one\'s own nor what is alike');
    const made = props.stepsFor(elements, byClass, { rows: rows.concat([{ pset: 'common', prop: 'LoadBearing', value: 'true' }]), material: '', category: '' });
    const wrote = (pset) => made.steps.filter((x) => x.args.pset === pset).map((x) => [x.args.ids, x.args.properties.map((p) => p.value)]);
    assert.deepEqual([wrote('Pset_WallCommon'), wrote('Pset_SlabCommon')], [[[[3], ['EI 60', 0.18]], [[1, 3], [true]]], [[[2], ['EI 60']]]], 'the element itself is left alone, but not by a row given by hand');
    assert.deepEqual(props.rowsFrom(elements, byClass, values, 9), []);
    return 'ok';
  });

  test('Ändra de markerade: over several files each gets the number in its own unit, given by hand or taken from an element (P-1390)', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const ifcOps = D.require('data/ifc-ops'); const model = D.require('data/model'); const was = { info: ifcOps.templatesOf, own: model.ownValues, held: model.heldSets, original: model.original };
    const set = (power, warm) => [{ name: 'Pset_ProvPart', properties: [{ name: 'Power', kind: 'number', unit: power }, { name: 'Warm', kind: 'number', unit: warm }, { name: 'Width', kind: 'number', unit: 'm' }, { name: 'Odd', kind: 'number', unit: power === 'W' ? 'W' : 'fot' }] }];
    const values = { a: [{ id: 1, uppsattning: 'Pset_ProvPart', namn: 'Width', varde: '240', enhet: 'mm' }, { id: 1, uppsattning: 'Pset_ProvPart', namn: 'Power', varde: '1500' }], b: [{ id: 1, uppsattning: 'Pset_ProvPart', namn: 'Power', varde: '1.5' }] };
    const where = (id) => ({ datasetId: id > 100 ? 'b' : 'a', id: id > 100 ? id - 100 : id });
    const steps = []; let b = null;
    const make = async () => {
      b = D.require('ui/bearbeta/elements-batch').create({ datasetId: 'a', elements: [1, 2, 101, 102].map((id) => ({ id, typ: 'IfcPump' })), where, add: (tool, args) => { steps.push([tool, args.ids, args.pset, args.properties]); return {}; }, onDone: () => {} });
      const t0 = performance.now(); while (b.state.loading) { if (performance.now() - t0 > 10000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); }
      assert.equal(b.state.error, '');
    };
    const calls = []; ifcOps.templatesOf = async (file, ids) => { calls.push([file, ids.length]); return ids.map(() => (file === 'a' ? set('W', '°C') : set('kW', 'K'))); };
    model.ownValues = async (file) => values[file].map((x) => Object.assign({}, x)); model.heldSets = async () => []; model.original = async () => null;
    try {
      await make(); assert.deepEqual(calls, [['a', 1], ['b', 1]], 'each file is read once');
      Object.assign(b.state.props, { rows: [{ pset: 'Pset_ProvPart', prop: 'Power', value: '750' }, { pset: 'Pset_ProvPart', prop: 'Warm', value: '20' }, { pset: 'Pset_ProvPart', prop: 'Width', value: '0,3' }] });
      await b.apply();
      assert.deepEqual(steps, [['set_properties', [1, 2], 'Pset_ProvPart', [{ name: 'Power', value: 750 }, { name: 'Warm', value: 20 }]], ['set_properties', [101, 102], 'Pset_ProvPart', [{ name: 'Power', value: 0.75 }, { name: 'Warm', value: 293.15 }]], ['set_properties', [1, 2, 101, 102], 'Pset_ProvPart', [{ name: 'Width', value: 0.3 }]]], 'watts in the one and kilowatts in the other, one step where they are alike');
      b.destroy(); steps.length = 0; await make();
      b.state.props.rows = [{ pset: 'Pset_ProvPart', prop: 'Odd', value: '3' }]; assert.equal(await b.apply(), 0);
      assert.deepEqual([steps.length, b.state.error], [0, t('model.batch.prop.err.unit', { prop: 'Odd', from: 'W', to: 'fot' })], 'nothing is written where the units cannot be turned into one another');
      // Taken from an element: its length in the file's millimetres as metres, and its power in the unit of the field.
      const props = D.require('ui/bearbeta/batch-properties'); const elements = [{ id: 1, typ: 'IfcPump' }, { id: 101, typ: 'IfcPump' }]; const own = (e) => (e.id > 100 ? set('kW', 'K') : set('W', '°C'));
      const all = values.a.concat(values.b.map((x) => Object.assign({}, x, { id: 101 }))); const rows = (from) => props.rowsFrom(elements, { IfcPump: set('W', '°C') }, all, from, own).map((r) => [r.prop, r.value]);
      assert.deepEqual([rows(1), rows(101)], [[['Width', '0.24']], []], 'and 1500 W is 1.5 kW already');
      // An angle is given in degrees, whatever the file has it in; not offered when that cannot be told (P-1408).
      const tilt = { IfcPump: [{ name: 'Pset_ProvPart', properties: [{ name: 'Tilt', kind: 'number', unit: '°' }] }] }; const slope = (varde, more) => props.rowsFrom(elements, tilt, [Object.assign({ id: 1, uppsattning: 'Pset_ProvPart', namn: 'Tilt', varde }, more)], 1).map((r) => r.value);
      assert.deepEqual([slope('0.523598775598299', { angle: 1 }), slope('30', { angle: Math.PI / 180 }), slope('0.523598775598299', { enhet: 'rad', angle: Math.PI / 180 }), slope('30', { angle: null })], [['30'], ['30'], ['30'], []]);
    } finally { ifcOps.templatesOf = was.info; Object.assign(model, { ownValues: was.own, heldSets: was.held, original: was.original }); if (b) b.destroy(); }
    return 'ok';
  }, 30000);

  test('Ändra de markerade: the fields of a property and a material, and the steps they add (P-489)', async (assert) => {
    await ai();
    const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.templatesOf; let read = 0;
    ifcOps.templatesOf = async (_id, ids) => { read++; return ids.map((el) => (el === 2 ? TEMPLATES.IfcSlab : TEMPLATES.IfcWall)); };
    const lib = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Markerade');
    const cs = D.require('ai/write-tools').create('batch');
    let done = -1;
    const b = D.require('ui/bearbeta/elements-batch').create({ datasetId: lib.id, elements: [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcSlab' }], add: (name, args) => D.require('ai/write-tools').call(cs, name, args), onDone: (n) => { done = n; } });
    document.body.appendChild(b.el);
    const q = (sel) => /** @type {any} */ (b.el.querySelector(sel));
    const choose = (sel, v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      const t0 = performance.now();
      while (b.state.loading) { if (performance.now() - t0 > 10000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); }
      assert.equal(b.state.error, ''); assert.equal(read, 1, 'two classes, one reading of the file');
      assert.deepEqual(q('[data-model-batch-from]').options.map((o) => o.value), ['', '1', '2'], 'the marked to take values from');
      choose('[data-model-batch-prop]', 'LoadBearing');
      assert.deepEqual(q('[data-model-batch-value]').options.map((o) => o.value), ['', 'true', 'false'], 'yes or no to choose');
      choose('[data-model-batch-value]', 'true');
      q('[data-model-batch-row-add]').click();
      const row = '[data-model-batch-row="1"] ';
      choose(row + '[data-model-batch-prop]', 'FireRating');
      const value = q(row + '[data-model-batch-value]'); value.value = 'REI 60'; value.dispatchEvent(new Event('input', { bubbles: true }));
      const material = q('[data-model-batch-material]'); material.value = 'Betong'; material.dispatchEvent(new Event('input', { bubbles: true }));
      assert.equal(await b.apply(), 3);
      assert.equal(done, 3);
      assert.deepEqual(cs.ops.map((o) => [o.tool, o.ids, o.properties || o.material]), [['set_properties', [1], { LoadBearing: true, FireRating: 'REI 60' }], ['set_properties', [2], { FireRating: 'REI 60' }], ['assign', [1, 2], 'Betong']]);
    } finally { ifcOps.templatesOf = real; b.destroy(); await datasets.remove(lib.id, { quiet: true }).catch(() => {}); }
  }, 30000);

  test('ifc-step: the elements whose material is a set, their own or their type\'s (P-489)', async (assert) => {
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('m.ifc','2026-12-22T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCMATERIAL('Betong',$,$);", '#2=IFCMATERIALLAYER(#1,200.,$,$,$,$,$);', "#3=IFCMATERIALLAYERSET((#2),'V',$);", '#4=IFCMATERIALLAYERSETUSAGE(#3,.AXIS2.,.POSITIVE.,0.,$);',
      "#5=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLTA',$,$,$,(#20),#4);", "#6=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLTB',$,$,$,(#30),#3);", "#7=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLTC',$,$,$,(#22,#23),#1);", "#8=IFCRELDEFINESBYTYPE('2O2Fr$t4X7Zf8NOew3FLTD',$,$,$,(#21,#22),#30);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    const got = await D.require('data/ifc-step').materialSets(new TextEncoder().encode(text));
    assert.deepEqual(got.sort((a, b) => a - b), [20, 21, 30], 'a usage of its own, and its type\'s set, but not one with a single material of its own');
  });

  test('Ändra de markerade: an organisation with its role and a document for the marked elements, and off them again (P-471)', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const rel = D.require('ui/bearbeta/batch-relations'); const writeTools = D.require('ai/write-tools');
    const elements = [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcSlab' }];
    const s = rel.start();
    assert.ok(!rel.given(s) && !rel.stepsFor(elements, s).steps.length, 'nothing filled in: nothing');
    s.role = 'CONTRACTOR';
    assert.equal(rel.stepsFor(elements, s).error, t('party.err.organization'), 'a role needs its organisation');
    s.organization = 'Bygg AB'; s.location = 'www.example.org';
    assert.equal(rel.stepsFor(elements, s).error, t('model.batch.document.err.location'), 'an address without its scheme');
    const box = document.createElement('div'); document.body.appendChild(box);
    try {
      box.append(...rel.fields(s));
      const type = (key, v) => { const el = /** @type {any} */ (box.querySelector(`[data-model-batch-relation="${key}"]`)); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      type('organization', ' Bygg AB '); type('identification', 'A-40-1-101'); type('location', 'https://example.org/a.pdf');
    } finally { box.remove(); }
    const cs = writeTools.create('relations');
    const made = rel.stepsFor(elements, s);
    assert.deepEqual(made.steps.map((x) => x.tool), ['assign_actor', 'set_document']);
    for (const x of made.steps) { const out = writeTools.call(cs, x.tool, x.args); assert.ok(out.ok, x.tool + ': ' + JSON.stringify(out)); }
    assert.deepEqual([cs.ops[0].organization, cs.ops[0].role, cs.ops[0].ids, cs.ops[1].identification, cs.ops[1].location], ['Bygg AB', 'CONTRACTOR', [1, 2], 'A-40-1-101', 'https://example.org/a.pdf']);
    s.actorOff = true; s.docOff = true;
    for (const x of rel.stepsFor(elements, s).steps) { const out = writeTools.call(cs, x.tool, x.args); assert.ok(out.ok && cs.ops[cs.ops.length - 1].remove === true, 'off: ' + JSON.stringify(out)); }
  });
})();
