// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of schedules (K6, analysis/schedule): a definition with the selection as IDS's applicability and the columns as
 * IfcTableColumn's ReferencePath; a door, room and wall schedule of the test house; a schedule saved with its definition in the
 * recipe, counted again with the person's step when the model changes; its CSV, Excel and PDF; the IFC file untouched; and the tool
 * Förteckning in Analysera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const schedule = () => D.ensure(['model'], () => D.require('analysis/schedule'));
  async function house(options, name) {
    const fixtures = D.require('tests/fixtures/ifc');
    return D.require('io/import').run(fixtures.ifcFile(options), { format: 'model' }, null, name);
  }
  const col = (out, id) => out.columns.findIndex((c) => c.name === id);

  test('schedule: paths are IfcTableColumn\'s ReferencePath, the definition is checked, and values meet IDS\'s', async (assert) => {
    const s = await schedule();
    const p = s.referenceOf(s.parsePath('Pset_DoorCommon.FireRating'));
    assert.equal(p.AttributeIdentifier, 'IsDefinedBy');
    assert.equal(p.InnerReference.TypeIdentifier, 'IfcRelDefinesByProperties');
    assert.deepEqual(p.InnerReference.InnerReference, { TypeIdentifier: 'IfcPropertySet', InstanceName: 'Pset_DoorCommon', AttributeIdentifier: 'HasProperties', InnerReference: { InstanceName: 'FireRating', AttributeIdentifier: 'NominalValue' } });
    assert.equal(s.referenceOf(s.parsePath('Qto_DoorBaseQuantities.Width')).InnerReference.InnerReference.TypeIdentifier, 'IfcElementQuantity');
    for (const text of ['class', 'Name', 'Tag', 'OverallWidth', 'Pset_DoorCommon.FireRating', 'Qto_SpaceBaseQuantities.NetFloorArea', 'type.Name', 'type.Pset_DoorTypeCommon.FireRating', 'storey.Name', 'room.Name', 'room.LongName', 'material.Name', 'material.1.Name', 'material.12.Name', 'classification.Identification', 'classification.Name']) {
      assert.equal(s.textOf(s.fromReference(JSON.parse(JSON.stringify(s.referenceOf(s.parsePath(text)))))), text, 'round trip ' + text);
    }
    const said = (key, params) => new RegExp(t(key, params).slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    await assert.throws(() => s.parsePath('storey.Elevation.x'), said('schedule.err.path', { path: 'storey.Elevation.x' }));
    await assert.throws(() => s.normalise({ applicability: [{ entity: {} }], columns: [{ path: 'Name' }] }), said('schedule.err.facet', { n: 1 }));
    await assert.throws(() => s.normalise('{"columns": ['), said('schedule.err.json', { message: '' }));
    await assert.throws(() => s.normalise({ columns: [{ path: 'Name', Unit: 'yard' }] }), said('schedule.err.unit', { unit: 'yard', units: '' }));
    await assert.throws(() => s.normalise({ columns: [{ path: 'Name', Decimals: 7 }] }), said('schedule.err.decimals', { value: '7' }));
    await assert.throws(() => s.parsePath('material.0.Name'), said('schedule.err.path', { path: 'material.0.Name' }));
    assert.deepEqual(s.referenceOf(s.parsePath('material.2.Name')).InnerReference.InnerReference, { ListPositions: [2], InnerReference: { AttributeIdentifier: 'Material', InnerReference: { AttributeIdentifier: 'Name' } } }, 'the layer by IfcReference.ListPositions');
    const def = s.template('doors');
    assert.equal(def.format, 'dataspatium-schedule/1');
    assert.ok(def.columns.every((c) => c.Identifier && c.Name && c.ReferencePath && !c.path), 'kept as IfcTableColumn');
    assert.deepEqual(s.normalise(def), def, 'checking again changes nothing');
    assert.equal(s.compact(def).columns.find((c) => c.Identifier === 'brandklass').path, 'Pset_DoorCommon.FireRating', 'the short form for writing');
    // Identifiers are unique, and never the group count's.
    assert.deepEqual(s.normalise({ columns: [{ Name: 'Antal', path: 'Name' }, { Name: 'Bredd', path: 'Tag' }, { Name: 'Bredd', path: 'Name' }] }).columns.map((c) => c.Identifier), ['antal_2', 'bredd', 'bredd_2']);
    assert.ok(s.matches('EI30', 'EI30') && !s.matches('EI30', 'EI60'));
    assert.ok(s.matches({ enumeration: ['A', 'B'] }, 'B') && s.matches({ pattern: 'EI[0-9]+' }, 'EI60') && !s.matches({ pattern: 'EI' }, 'EI60'), 'restrictions');
    assert.ok(s.matches({ minInclusive: 0.8 }, 0.9) && !s.matches({ maxExclusive: 0.9 }, 0.9), 'bounds');
    assert.ok(s.matches('TRUE', 'true') && s.matches('0.9', 0.9000000001) && s.matches(undefined, 'x') && !s.matches(undefined, null), 'booleans, numbers and existence');
    assert.deepEqual(s.argsOf("'g',#5,$,'D\\X2\\00F6\\X0\\rr',(#1,#2),.T.,2100.,IFCLABEL('x')"), ['g', { r: 5 }, null, 'Dörr', [{ r: 1 }, { r: 2 }], { e: 'T' }, 2100, { t: 'IFCLABEL', v: 'x' }]);
    return 'ok';
  });

  test('schedule: doors with number, type, size, storey, room and fire rating; the selection as IDS; rooms and walls grouped and summed', async (assert) => {
    const s = await schedule();
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const m = await house({ doors: 1, spaces: true, walls: 2 }, 'Förteckningshuset');
      made.push(m.id);
      const out = await s.run(m.id, s.template('doors'));
      assert.deepEqual(out.columns.map((c) => c.name), ['nr', 'typ', 'bredd', 'hojd', 'vaning', 'rum', 'brandklass']);
      assert.equal(out.columns[col(out, 'bredd')].label, t('schedule.col.width') + ' (mm)');
      assert.equal(out.columns[col(out, 'bredd')].type, 'number');
      assert.deepEqual(out.rows, [['D1', null, 900, 2100, 'Plan 1', '101', 'EI60'], ['D21', 'D 10x21', 1000, 2100, 'Plan 2', '201', 'EI30']], JSON.stringify(out.rows));
      const count = async (applicability, columns = [{ path: 'Tag' }]) => (await s.run(m.id, { applicability, columns })).rows.map((r) => r[0]);
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { property: { propertySet: 'Pset_DoorCommon', baseName: 'FireRating', value: 'EI30' } }]), ['D21'], 'a property, from the type too');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { classification: { value: 'B123' } }]), ['D1'], 'a classification');
      assert.deepEqual(await count([{ entity: { name: 'IfcDoor', predefinedType: 'DOOR' } }]), ['D1', 'D21'], 'a predefined type');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { attribute: { name: 'Name', value: { pattern: 'Dörr 2\\..*' } } }]), ['D21'], 'an attribute');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { partOf: { entity: { name: 'IFCBUILDING' }, relation: 'IFCRELCONTAINEDINSPATIALSTRUCTURE' } }]), ['D1', 'D21'], 'part of the building, through the storey');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { partOf: { entity: { name: 'IFCBUILDING' }, relation: 'IFCRELAGGREGATES' } }]), [], 'not aggregated');
      assert.equal((await count([{ entity: { name: 'IFCWALL' } }, { material: { value: 'Mineralull' } }])).length, 4, 'a material of the layers');
      assert.equal((await count([{ material: { value: 'Mineralull' } }, { entity: { name: 'IFCSLAB' } }])).length, 0);
      const typed = await s.run(m.id, { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [{ path: 'Tag' }, { path: 'type.Pset_DoorCommon.FireRating' }, { path: 'type.PredefinedType' }, { path: 'PredefinedType' }, { path: 'class' }, { path: 'room.LongName' }, { path: 'classification.Identification' }] });
      assert.deepEqual(typed.rows, [['D1', null, null, 'DOOR', 'IfcDoor', 'Kök', 'B123'], ['D21', 'EI30', 'DOOR', 'DOOR', 'IfcDoor', 'Sovrum', null]], JSON.stringify(typed.rows));
      // Rooms with their long names and a total; walls per type with sums in metres whatever the file's millimetres.
      const rooms = await s.run(m.id, s.template('rooms'));
      assert.deepEqual(rooms.rows.slice(0, 2).map((r) => r.slice(0, 3)), [['101', 'Kök', 'Plan 1'], ['201', 'Sovrum', 'Plan 2']]);
      assert.equal(rooms.rows.length, 3, 'and the total');
      const walls = await s.run(m.id, s.template('walls'));
      assert.deepEqual(walls.columns.map((c) => c.name), ['typ', 'langd', 'area', 'volym', 'antal']);
      assert.deepEqual(walls.rows, [['Yttervägg 200', 16, 40, 8, 4], [t('schedule.total'), 16, 40, 8, 4]], JSON.stringify(walls.rows));
      assert.equal(walls.columns[4].type, 'integer');
    } finally {
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('schedule: the material of each layer in its order, elements without a group value left out, and numbers rounded as shown (K6)', async (assert) => {
    const s = await schedule();
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const m = await house({ doors: 1, spaces: true, walls: 2 }, 'Skikthuset');
      made.push(m.id);
      // A layer set usage on the walls: the layers' materials by their place, the same material twice kept, and none past the last.
      const walls = await s.run(m.id, { applicability: [{ entity: { name: { enumeration: ['IFCWALL', 'IFCWALLSTANDARDCASE'] } } }], columns: [
        { Identifier: 'typ', path: 'type.Name' }, { Identifier: 'l1', path: 'material.1.Name' }, { Identifier: 'l2', path: 'material.2.Name' },
        { Identifier: 'l3', path: 'material.3.Name' }, { Identifier: 'area', Unit: 'm²', Decimals: 0, path: 'Qto_WallBaseQuantities.NetSideArea' }],
        groupBy: ['typ'], totals: { area: 'sum' } });
      assert.deepEqual(walls.rows, [['Yttervägg 200', 'Betong', 'Mineralull', null, 40, 4]], JSON.stringify(walls.rows));
      // Doors by type: the door without a type is a group of its own, unless omitEmpty leaves it out.
      const def = { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [{ Identifier: 'typ', path: 'type.Name' }, { Identifier: 'bredd', Unit: 'm', Decimals: 0, path: 'OverallWidth' }], groupBy: ['typ'] };
      const all = await s.run(m.id, def);
      assert.deepEqual(all.rows, [['D 10x21', 1, 1], [null, 1, 1]], JSON.stringify(all.rows));
      const typed = await s.run(m.id, Object.assign({}, def, { omitEmpty: true }));
      assert.deepEqual(typed.rows, [['D 10x21', 1, 1]], JSON.stringify(typed.rows));
      assert.equal(typed.elements, 1, 'the door without a type is not taken');
      assert.ok(s.normalise(Object.assign({}, def, { omitEmpty: true })).omitEmpty && !('omitEmpty' in s.normalise(def)), 'kept only when it is asked for');
      // Without Decimals the width is as the model has it: 0.9 m and 1 m.
      const plain = await s.run(m.id, { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [{ path: 'Tag' }, { Unit: 'm', path: 'OverallWidth' }] });
      assert.deepEqual(plain.rows, [['D1', 0.9], ['D21', 1]], JSON.stringify(plain.rows));
      assert.equal(s.compact(Object.assign({}, def)).columns[1].Decimals, 0, 'the short form keeps Decimals');
    } finally {
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('schedule: saved with its definition in the recipe, counted again with the person\'s step, out as CSV, Excel and PDF, and the IFC file untouched', async (assert) => {
    const s = await schedule();
    const datasets = D.require('data/datasets');
    const model = D.require('data/model');
    const fixtures = D.require('tests/fixtures/ifc');
    const made = [];
    let el = null;
    try {
      const m = await house({ doors: 1, spaces: true }, 'Dörrhuset');
      made.push(m.id);
      const ql = await D.ensure(['draw'], () => D.require('analysis/quantity-list'));
      const before = new Uint8Array((await model.original(m.id)).bytes);
      const list = await ql.create(m.id, s.template('doors'), 'Dörrförteckning', s.TOOL);
      made.push(list.id);
      let ds = await datasets.get(list.id);
      assert.ok(ql.isList(ds) && ds.source.tool === 'model:schedule' && ds.source.from === m.id && /^[0-9a-f]{64}$/.test(ds.source.sha256), JSON.stringify(ds.source).slice(0, 300));
      assert.equal(ds.source.settings.format, 'dataspatium-schedule/1');
      assert.deepEqual(ds.source.settings.applicability, [{ entity: { name: 'IFCDOOR' } }]);
      assert.equal(ds.source.settings.columns.find((c) => c.Identifier === 'brandklass').ReferencePath.InnerReference.InnerReference.InstanceName, 'Pset_DoorCommon', 'the column\'s ReferencePath kept');
      assert.equal(ds.rowCount, 2);
      // A computed field as the person's step in Bearbeta: the door's area.
      const recipes = await D.ensure(['bearbeta'], () => D.require('data/recipes'));
      await recipes.apply(list.id, 'add_column', { name: 'yta_m2', type: 'number', expression: 'bredd * hojd / 1000000.0' });
      // Nothing of the schedule went into the model.
      const after = (await model.original(m.id)).bytes;
      assert.ok(after.length === before.length && after.every((b, i) => b === before[i]), 'the IFC file is as it was');
      const text = new TextDecoder().decode(after);
      assert.ok(!/IFCTABLE|IFCPROPERTYREFERENCEVALUE|IFCMETRIC/.test(text), 'no IfcTable or set of its own');
      // The model gets a new version with two doors on the second storey.
      const handle = await datasets.ensureOpen(m.id);
      await model.replaceOriginal({ engine: handle.engine, datasetId: m.id }, new TextEncoder().encode(fixtures.ifcText({ doors: 2, spaces: true })), 'testhus.ifc');
      await datasets.save(m.id);
      ds = await datasets.get(list.id);
      assert.equal((await ql.state(ds)).stale, true, 'the model has changed');
      // The card in Hantera says so and counts again.
      const card = await D.ensure(['cards'], () => D.require('ui/kinds/quantity-card'));
      el = card.card({ ui: { button: D.require('ui/basic').button } }, ds);
      document.body.appendChild(el);
      assert.equal(el.getAttribute('data-card'), 'schedule');
      assert.ok(el.textContent.includes(t('schedule.card.title')) && el.textContent.includes('IFCDOOR'), el.textContent);
      await waitFor(() => el.querySelector('[data-qlist-state="stale"]'), 10000, 'out of date');
      /** @type {any} */ (el.querySelector('[data-qlist-recount] button')).click();
      await waitFor(() => el.querySelector('[data-qlist-state="current"]'), 30000, 'counted again');
      const rows = await datasets.query(list.id, { limit: 100 });
      const cols = (await datasets.ensureOpen(list.id)).columns.map((c) => c.name);
      assert.deepEqual(cols, ['nr', 'typ', 'bredd', 'hojd', 'vaning', 'rum', 'brandklass', 'yta_m2'], 'the step replayed');
      assert.deepEqual(rows.map((r) => r[0]), ['D1', 'D21', 'D22'], 'three doors now');
      assert.equal(rows[2][cols.indexOf('yta_m2')], 2.1, 'the computed field');
      assert.equal((await datasets.get(list.id)).name, 'Dörrförteckning', 'the same schedule');
      // Out: CSV and Excel as every table; the PDF only for a schedule, marked with the model's version.
      const exporter = D.require('io/export');
      const meta = await datasets.get(list.id);
      assert.ok(exporter.formatsFor(meta).some((f) => f.id === 'schedule-pdf') && !exporter.formatsFor({ kind: 'table' }).some((f) => f.id === 'schedule-pdf'), 'the PDF only for a schedule');
      const csv = await (await exporter.exportDataset(list.id, 'csv')).blob.text();
      assert.ok(/nr[;,]typ[;,]bredd/.test(csv) && csv.includes('D22') && csv.includes('EI30'), csv.slice(0, 200));
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
      const XLSX = /** @type {any} */ (globalThis).XLSX;
      const book = XLSX.read(new Uint8Array(await (await exporter.exportDataset(list.id, 'xlsx')).blob.arrayBuffer()), { type: 'array' });
      const sheet = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1 });
      assert.equal(sheet.length, 4, 'a header and three doors');
      assert.ok(sheet.some((r) => r.includes('D21') && r.includes(1000)), JSON.stringify(sheet));
      const pdfBlob = (await exporter.exportDataset(list.id, 'schedule-pdf')).blob;
      const pdf = D.require('engines/pdf');
      const doc = await pdf.open(new Uint8Array(await pdfBlob.arrayBuffer()));
      try {
        const page = await doc.getPage(1);
        const words = (await page.getTextContent()).items.map((x) => x.str).join(' ');
        assert.ok(words.includes('Dörrförteckning') && words.includes('D22') && words.includes('EI60') && words.includes('Dörrhuset') && words.includes(meta.source.sha256.slice(0, 12)), words.slice(0, 300));
      } finally { await doc.destroy(); }
    } finally {
      if (el) el.remove();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('schedule: the tool Förteckning in Analysera shows a door schedule, switches to walls, says what is wrong, and saves', async (assert) => {
    const datasets = D.require('data/datasets');
    const m = await house({ doors: 1, spaces: true }, 'Analyshuset');
    const made = [m.id];
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === m.id), 3000, 'the dataset');
      shell.store.set({ selectedId: m.id, openModelTool: { datasetId: m.id, tool: 'schedule' } });
      shell.activate('analysera');
      await waitFor(() => root.querySelector('[data-model-result="schedule"]'), 30000, 'the schedule');
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 2, rows: 2 })), 10000, 'two doors');
      assert.ok(root.querySelector('[data-schedule-definition]') && root.querySelector('[data-schedule-run]'), 'the definition and Visa');
      const pick = /** @type {any} */ (root.querySelector('[data-schedule-template]'));
      pick.value = 'walls'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 4, rows: 2 })), 10000, 'four walls in a group and the total');
      // A definition that cannot be read says why.
      const editor = /** @type {any} */ (root.querySelector('[data-schedule-definition]'));
      await waitFor(() => editor.cm, 10000, 'the editor');
      editor.value = '{"columns": [{"path": "storey.Elevation.x"}]}';
      /** @type {any} */ (root.querySelector('[data-schedule-run] button')).click();
      await waitFor(() => root.textContent.includes(t('schedule.err.path', { path: 'storey.Elevation.x' })), 10000, 'the error');
      pick.value = 'doors'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 2, rows: 2 })), 10000, 'doors again');
      /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-save] button'), 5000, 'save')).click();
      const box = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] input, dialog[open] dm-input'), 3000, 'the name'));
      box.value = 'Sparad dörrförteckning'; box.dispatchEvent(new Event('input', { bubbles: true }));
      const ok = await waitFor(() => Array.from(document.querySelectorAll('dialog[open] dm-button')).find((x) => x.textContent.trim() === t('common.ok')), 5000, 'OK');
      /** @type {any} */ (ok.querySelector('button')).click();
      const saved = await waitFor(async () => (await datasets.list()).find((d) => d.name === 'Sparad dörrförteckning'), 10000, 'the schedule saved');
      made.push(saved.id);
      const meta = await datasets.get(saved.id);
      assert.equal(meta.source.tool, 'model:schedule');
      assert.equal(meta.rowCount, 2);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();
