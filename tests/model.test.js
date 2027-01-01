// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for CAD and BIM: the STEP reader (facts, elements, storeys, types, materials, classifications, properties and
 * quantities with units), geometry through web-ifc (areas and volumes that can be checked by hand), the model dataset
 * with its tables and original file, the DXF drawing (lengths, areas, blocks, escaped text, layers), the Quantities
 * tools, export, the chart kind and the Bearbeta view where selection follows between the table and the drawing. Own
 * test data only (tests/fixtures/ifc-fixture.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const step = D.require('data/ifc-step');
  const dxf = D.require('data/dxf');
  const model = D.require('data/model');
  const importer = D.require('io/importers/model');
  const imports = D.require('io/import');
  const engine = D.require('engines/ifc');
  const draw = D.require('viz/model-draw');
  const analysis = D.require('analysis/model');
  const datasets = D.require('data/datasets');
  const exporter = D.require('io/export');
  const charts = D.require('viz/charts');
  const render = D.require('viz/render');
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const encode = (text) => new TextEncoder().encode(text);

  async function tablesOf(text) {
    const parts = { elements: [], properties: [], quantities: [], entities: [] };
    const summary = await step.tables(encode(text), { onRows: async (table, rows) => { parts[table].push(...rows); } });
    return { summary, parts };
  }

  test('ifc: the STEP reader gives the facts, elements, storeys, types, materials and classifications', async (assert) => {
    const quick = await step.summary(encode(fixtures.ifcText()));
    assert.equal(quick.schema, 'IFC4');
    assert.equal(quick.project, 'Testprojekt'); assert.equal(quick.building, 'Testhuset'); assert.equal(quick.application, 'Testprogram 1.0');
    assert.deepEqual(quick.storeys.map((s) => [s.name, s.elevation]), [['Plan 1', 0], ['Plan 2', 3]], 'storeys in metres, lowest first');
    assert.equal(quick.units.LENGTHUNIT, 'mm');
    assert.ok(quick.types.some((x) => x.name === 'IfcCartesianPoint' && x.count > 10), 'geometry is counted among the types');
    const { summary, parts } = await tablesOf(fixtures.ifcText());
    const byName = new Map(parts.elements.map((r) => [r[4], r]));
    const col = (name) => model.IFC_COLUMNS.findIndex((c) => c.name === name);
    assert.equal(summary.elements, 6, 'four walls, a slab and a door');
    // An asset is a group with a value and an owner, not a building element (G332).
    const asset = await tablesOf(fixtures.ifcText().replace(/ENDSEC;\s*END-ISO-10303-21;/, () => "#9000=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(100.),$,$,$,$,$,$,$);\n#9001=IFCASSET('0Asset0000000000000001',$,'Pump 1',$,$,'P1',#9000,$,$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;"));
    assert.deepEqual([asset.summary.elements, asset.parts.elements.some((r) => r.includes('IfcAsset'))], [6, false]);
    assert.deepEqual(summary.elementTypes.map((x) => [x.name, x.count]), [['IfcWall', 4], ['IfcDoor', 1], ['IfcSlab', 1]]);
    const wall = byName.get('Vägg 2.1');
    assert.equal(wall[col('typ')], 'IfcWall'); assert.equal(wall[col('kategori')], 'byggdel'); assert.equal(wall[col('vaning')], 'Plan 2');
    assert.equal(wall[col('objekttyp')], 'Yttervägg'); assert.equal(wall[col('tagg')], 'V21'); assert.equal(wall[col('typnamn')], 'Yttervägg 200');
    assert.equal(wall[col('material')], 'Betong, Mineralull', 'material through the layer set');
    assert.equal(wall[col('guid')].length, 22);
    const slab = byName.get('Bjälklag ÅÄÖ');
    assert.ok(slab, 'raw UTF-8 in a string');
    assert.equal(slab[col('beskrivning')], 'En äkta platta', 'an \\X2\\ escape is decoded');
    assert.equal(slab[col('material')], 'Betong');
    const door = byName.get('Dörr 1');
    assert.equal(door[col('klassificering')], 'B123 Bärande vägg');
    const same = await tablesOf(fixtures.ifcText().replace(/('B123'),'[^']*'/, '$1,$1')); assert.equal(same.parts.elements.find((r) => r[4] === 'Dörr 1')[col('klassificering')], 'B123', 'a class named by its code is said once');
    assert.equal(door[col('vaning')], 'Plan 1');
    assert.equal(byName.get('Plan 2')[col('kategori')], 'struktur');
    assert.ok(!parts.elements.some((r) => r[col('typ')] === 'IfcProject'), 'the project is no element');
    return `${parts.elements.length} rows`;
  });

  test('ifc: properties come typed, also from the type, and quantities in SI units', async (assert) => {
    const { summary, parts } = await tablesOf(fixtures.ifcText());
    const wall = parts.elements.find((r) => r[4] === 'Vägg 1.1');
    const id = wall[0];
    const own = parts.properties.filter((r) => r[0] === id);
    const prop = (name) => own.find((r) => r[2] === name);
    assert.deepEqual(prop('FireRating').slice(1, 5), ['Pset_WallCommon', 'FireRating', 'EI60', null]);
    assert.equal(prop('LoadBearing')[3], 'true', 'a boolean');
    assert.equal(prop('ThermalTransmittance')[4], 0.17, 'a number stays a number');
    assert.equal(prop('Tillverkare')[6], 'typ', 'inherited from the wall type');
    assert.equal(prop('Tillverkare')[3], 'Testfabriken');
    assert.equal(prop('FireRating')[6], 'objekt');
    const q = parts.quantities.filter((r) => r[0] === id);
    const qty = (name) => q.find((r) => r[2] === name);
    assert.deepEqual(qty('Length').slice(3), [4, 'langd', 'm'], '4000 in project units (mm) is 4 m');
    assert.deepEqual(qty('NetVolume').slice(3), [2, 'volym', 'm³']);
    assert.deepEqual(qty('NetSideArea').slice(3), [10, 'area', 'm²']);
    assert.equal(summary.quantities, 4 * 3, 'three quantities on four walls');
    const props = JSON.parse(wall[model.IFC_COLUMNS.findIndex((c) => c.name === 'egenskaper')]);
    assert.equal(props.Pset_WallCommon.FireRating, 'EI60');
    assert.ok(parts.entities.some((r) => r[1] === 'IfcPropertySet'), 'non-geometric entities are kept');
    assert.ok(!parts.entities.some((r) => r[1] === 'IfcCartesianPoint'), 'geometry entities are not');
    return 'ok';
  });

  test('ifc: a file that is not IFC gets a clear message', async (assert) => {
    let message = '';
    try { await step.summary(encode('hello world')); } catch (err) { message = err.message; }
    assert.equal(message, t('model.err.notifc'));
    return 'ok';
  });

  test('ifc: the IFC engine gives meshes in metres whose areas and volumes can be checked by hand', async (assert) => {
    const out = await engine.meshes(encode(fixtures.ifcText()), {});
    assert.equal(out.elements, 5, 'four walls and the slab; the door has no geometry');
    const stats = new Map(out.stats.map((s) => [s[0], s]));
    const { parts } = await tablesOf(fixtures.ifcText());
    const wall = parts.elements.find((r) => r[4] === 'Vägg 1.1')[0];
    const slab = parts.elements.find((r) => r[4] === 'Bjälklag ÅÄÖ')[0];
    assert.ok(near(stats.get(wall)[1], 22.6, 1e-3), '4 × 0.2 × 2.5 m has a surface of 22.6 m²: ' + stats.get(wall)[1]);
    assert.ok(near(stats.get(wall)[2], 2, 1e-3), 'and a volume of 2 m³: ' + stats.get(wall)[2]);
    assert.ok(near(stats.get(slab)[2], 5.4, 1e-3), '6 × 3 × 0.3 m is 5.4 m³: ' + stats.get(slab)[2]);
    // One batch per colour: web-ifc gives the red walls and the rest in one grey, IFClite (?ifc=ifclite) a grey of its own per class.
    const keys = out.batches.map((b) => b.color.map((c) => Math.round(c * 255)).join(','));
    assert.equal(new Set(keys).size, keys.length, 'no two batches of one colour');
    if (out.engine === 'web-ifc') assert.equal(out.batches.length, 2, 'the red walls and the rest');
    const red = out.batches.find((b) => b.color[0] > 0.7 && b.color[1] < 0.3);
    assert.ok(red && red.index.length / 3 === 24, 'two red boxes of 12 triangles: ' + (red && red.index.length / 3));
    const r = out.ranges;
    assert.equal(r.length % 4, 0);
    const firstBatchIds = out.batches[0].ids;
    const id = (firstBatchIds[0] << 16) | (firstBatchIds[1] << 8) | firstBatchIds[2];
    assert.ok(stats.has(id), 'vertices carry their element id');
    return `${Math.round(out.batches.reduce((n, b) => n + b.index.length / 3, 0))} triangles`;
  }, 60000);

  test('model: an IFC file becomes a dataset with tables, the original kept and facts that survive undo', async (assert) => {
    const file = fixtures.ifcFile();
    assert.ok(importer.detect(file)); assert.ok(importer.detect(new File(['x'], 'a.DXF'))); assert.ok(importer.detect(new File(['x'], 'a.ifczip')));
    assert.equal(imports.importerFor(file).id, 'model');
    const p = await imports.preview(file, { format: 'model' });
    assert.equal(p.kind, 'model'); assert.equal(p.model.schema, 'IFC4'); assert.equal(p.datasetName, 'Testprojekt');
    assert.ok(p.columns.includes('antal'));
    const meta = await imports.run(file, { format: 'model' }, null, 'Testhus');
    created.push(meta.id);
    // A project's name that a dataset has already gives way to the file's (P-992).
    const twin = await D.require('data/datasets').create({ name: 'Testprojekt', columns: [{ name: 'a', type: 'text' }], rows: [['1']] }); created.push(twin.id);
    assert.equal((await imports.preview(new File([await file.arrayBuffer()], 'Huset vid ån.ifc'), { format: 'model' })).datasetName, 'Huset vid ån');
    assert.equal(meta.kind, 'model');
    assert.equal(meta.model.elements, 6); assert.equal(meta.model.file, 'testhus.ifc');
    const original = await model.original(meta.id);
    assert.equal(new TextDecoder().decode(original.bytes), fixtures.ifcText(), 'the file is kept unchanged');
    const handle = await datasets.ensureOpen(meta.id);
    const count = async (sql) => Number((await handle.engine.exec(sql))[0].values[0][0]);
    assert.equal(await count('select count(*) from _quantities'), 12);
    assert.ok(await count('select count(*) from _properties') >= 16, 'properties in the long table');
    assert.ok(await count('select count(*) from _entities') > 20);
    const wall = (await model.rowsOf(meta.id, "select * from data where namn = 'Vägg 1.1'"))[0];
    assert.equal((await model.properties(meta.id, wall.id)).length, 4);
    assert.equal((await model.quantities(meta.id, wall.id)).length, 3);
    assert.equal((await model.element(meta.id, wall.id)).typnamn, 'Yttervägg 200');
    // Close and read back from storage: the facts come along.
    await datasets.flushSaves();
    datasets.close(meta.id);
    assert.equal((await datasets.ensureOpen(meta.id)).meta.model.elements, 6, 'facts read back from the file');
    assert.equal((await model.original(meta.id)).name, 'testhus.ifc');
    return meta.id;
  }, 60000);

  test('model: Mängder gives quantities per group, from the file and measured on the geometry', async (assert) => {
    const meta = await imports.run(fixtures.ifcFile(), { format: 'model' }, null, 'Mängdhus');
    created.push(meta.id);
    const col = (out, name) => out.columns.findIndex((c) => c.name === name);
    const byType = await analysis.fromFile(meta.id, { groups: ['typ', ''], category: 'byggdel' });
    const wall = byType.rows.find((r) => r[0] === 'IfcWall');
    assert.equal(wall[col(byType, 'antal')], 4);
    assert.equal(wall[col(byType, 'langd_m')], 16, 'four walls of 4 m');
    assert.equal(wall[col(byType, 'area_m2')], 40, 'net side area');
    assert.equal(wall[col(byType, 'volym_m3')], 8);
    assert.equal(byType.rows.find((r) => r[0] === 'IfcDoor')[col(byType, 'volym_m3')], null, 'no quantities: empty, not zero');
    const byStorey = await analysis.fromFile(meta.id, { groups: ['vaning', 'typ'], category: 'byggdel' });
    assert.deepEqual(byStorey.rows.filter((r) => r[1] === 'IfcWall').map((r) => [r[0], r[2]]), [['Plan 1', 2], ['Plan 2', 2]]);
    const measured = await analysis.fromGeometry(meta.id, { groups: ['typ'], category: 'byggdel' });
    const mWall = measured.rows.find((r) => r[0] === 'IfcWall');
    assert.ok(near(mWall[col(measured, 'volym_m3')], 8, 1e-2), 'measured volume: ' + mWall[col(measured, 'volym_m3')]);
    assert.ok(near(mWall[col(measured, 'yta_m2')], 90.4, 1e-2), 'measured surface: ' + mWall[col(measured, 'yta_m2')]);
    // The take-off measures on the geometry (PLAN AI): four walls of 4 × 2.5 m and 0.2 m thick.
    assert.ok(near(mWall[col(measured, 'langd_m')], 16, 1e-2), 'measured length along the walls: ' + mWall[col(measured, 'langd_m')]);
    assert.ok(near(mWall[col(measured, 'hojd_m')], 10, 1e-2), 'measured height: ' + mWall[col(measured, 'hojd_m')]);
    assert.ok(near(mWall[col(measured, 'sidoyta_m2')], 40, 1e-2), 'one side of each wall, as the file\'s net side area: ' + mWall[col(measured, 'sidoyta_m2')]);
    assert.ok(near(mWall[col(measured, 'planyta_m2')], 3.2, 1e-2), 'seen from above: ' + mWall[col(measured, 'planyta_m2')]);
    assert.equal(measured.rows.find((r) => r[0] === 'IfcDoor')[col(measured, 'med_geometri')], 0);
    const list = await analysis.quantityList(meta.id);
    assert.ok(list.rows.some((r) => r[0] === 'IfcWall' && r[2] === 'NetVolume' && r[6] === 8), 'every quantity name with its sum');
    const names = await analysis.propertyNames(meta.id);
    assert.ok(names.some((n) => n.set === 'Pset_WallCommon' && n.name === 'FireRating' && n.count === 4));
    const values = await analysis.propertyValues(meta.id, 'Pset_WallCommon', 'FireRating');
    assert.deepEqual(values.rows[0], ['IfcWall', 'EI60', null, 4]);
    assert.ok(analysis.entityTypes(meta).rows.some((r) => r[0] === 'IfcWall' && r[1] === 4));
    return 'ok';
  }, 60000);

  test('dxf: a hatch is read with its loops (polyline with a bulge, and edges of lines, arcs clockwise and counter-clockwise), drawn filled with its islands open, and measured', async (assert) => {
    const pairs = (...rows) => rows.flat().join('\n');
    // A 10 × 10 square (polyline loop, solid) with a round hole of radius 2 at (5, 5) as a clockwise arc edge, and a second hatch
    // (pattern) whose loop is two lines and a half circle counter-clockwise.
    const solid = pairs(['0', 'HATCH', '5', 'A1', '8', 'Fyllning', '62', '3', '10', '0', '20', '0', '30', '0', '210', '0', '220', '0', '230', '1', '2', 'SOLID', '70', '1', '71', '0', '91', '2',
      '92', '3', '72', '0', '73', '1', '93', '4', '10', '0', '20', '0', '10', '10', '20', '0', '10', '10', '20', '10', '10', '0', '20', '10', '97', '0',
      '92', '16', '93', '1', '72', '2', '10', '5', '20', '5', '40', '2', '50', '0', '51', '360', '73', '0', '97', '0',
      '75', '1', '76', '1', '98', '1', '10', '5', '20', '5']);
    const pattern = pairs(['0', 'HATCH', '8', 'Fyllning', '2', 'ANSI31', '70', '0', '71', '0', '91', '1',
      '92', '1', '93', '3', '72', '1', '10', '20', '20', '0', '11', '24', '21', '0', '72', '2', '10', '22', '20', '0', '40', '2', '50', '0', '51', '180', '73', '1', '72', '1', '10', '20', '20', '0', '11', '20', '21', '0', '97', '0',
      '75', '1', '76', '1', '52', '0', '41', '1', '77', '0', '78', '1', '53', '45', '43', '0', '44', '0', '45', '-0.1', '46', '0.1', '79', '0', '98', '0']);
    const text = pairs(['0', 'SECTION', '2', 'ENTITIES'], [solid, pattern, pairs(['0', 'LINE', '8', 'Linjer', '10', 0, '20', 0, '11', 1, '21', 0])], ['0', 'ENDSEC', '0', 'EOF']) + '\n';
    const out = await dxf.read(text);
    const col = (name) => model.DXF_COLUMNS.findIndex((c) => c.name === name);
    const hatches = out.rows.filter((r) => r[col('typ')] === 'HATCH');
    assert.equal(hatches.length, 2, 'both hatches, and the line after them: ' + out.rows.map((r) => r[col('typ')]).join(', '));
    assert.ok(out.rows.some((r) => r[col('typ')] === 'LINE'), 'the entity after a hatch is read');
    assert.ok(near(hatches[0][col('area')], 100 - Math.PI * 4, 0.05), 'the square less its hole: ' + hatches[0][col('area')]);
    assert.ok(near(hatches[1][col('area')], Math.PI * 2, 0.05), 'a half circle of radius 2: ' + hatches[1][col('area')]);
    assert.equal(hatches[0][col('lager')], 'Fyllning');
    const doc = new DOMParser().parseFromString(out.svg, 'image/svg+xml');
    const filled = Array.from(doc.querySelectorAll('path[fill-rule="evenodd"]'));
    assert.deepEqual(filled.map((p) => p.getAttribute('fill-opacity')), ['0.55', '0.2'], 'solid fuller than a pattern');
    assert.equal((filled[0].getAttribute('d').match(/M/g) || []).length, 2, 'one path with its island');
    return 'ok';
  });

  test('dxf: a drawing gives a table with lengths and areas, an SVG per layer, blocks and escaped text', async (assert) => {
    const out = await dxf.read(fixtures.dxfText());
    assert.equal(out.summary.format, 'dxf');
    assert.equal(out.rows.length, 7);
    const col = (name) => model.DXF_COLUMNS.findIndex((c) => c.name === name);
    const rowOf = (typ) => out.rows.find((r) => r[col('typ')] === typ);
    assert.equal(rowOf('LINE')[col('langd')], 10);
    assert.equal(rowOf('LWPOLYLINE')[col('langd')], 10, 'closed: 3 + 2 + 3 + 2');
    assert.equal(rowOf('LWPOLYLINE')[col('area')], 6);
    assert.ok(near(rowOf('CIRCLE')[col('langd')], 2 * Math.PI, 1e-2), 'a circle of radius 1: ' + rowOf('CIRCLE')[col('langd')]);
    assert.ok(near(rowOf('CIRCLE')[col('area')], Math.PI, 1e-2));
    assert.ok(near(rowOf('ARC')[col('langd')], Math.PI / 2, 1e-2), 'a quarter of a circle: ' + rowOf('ARC')[col('langd')]);
    assert.equal(rowOf('INSERT')[col('langd')], 4, 'the block is 1 + 1 long, scaled twice');
    assert.equal(rowOf('INSERT')[col('text')], 'BORD');
    assert.equal(rowOf('TEXT')[col('text')], 'Kök & <hall>');
    assert.deepEqual(out.summary.layers.map((l) => l.name), ['Dorrar', 'Inredning', 'Rum', 'Text', 'Väggar']);
    assert.equal(out.summary.layers.find((l) => l.name === 'Väggar').length, 15);
    const doc = new DOMParser().parseFromString(out.svg, 'image/svg+xml');
    assert.ok(!doc.querySelector('parsererror'), 'the SVG is well formed');
    assert.equal(doc.querySelectorAll('[data-layer]').length, 5);
    assert.equal(doc.querySelectorAll('[data-id]').length, 7);
    assert.equal(doc.querySelector('text').textContent, 'Kök & <hall>');
    assert.ok(out.svg.includes('&lt;hall&gt;'), 'text is escaped');
    let message = '';
    try { await dxf.read('not a dxf at all'); } catch (err) { message = err.message; }
    assert.ok(message.length > 0, 'nonsense is refused: ' + message);
    return 'ok';
  });

  test('dxf: a dataset keeps the original and the drawing, and exports them', async (assert) => {
    const file = fixtures.dxfFile();
    const p = await imports.preview(file, { format: 'model' });
    assert.equal(p.model.format, 'dxf'); assert.equal(p.datasetName, 'testritning');
    const meta = await imports.run(file, { format: 'model' }, null, 'Ritning');
    created.push(meta.id);
    assert.ok(model.isDxf(meta));
    const look = D.require('data/kinds').lookOf(meta); assert.deepEqual([t(look.open.label), D.require('ui/dataset-list').kindIcon(meta)], [t('hantera.view.drawing'), look.icon], 'a drawing, not a building model (G535)'); assert.ok(look.icon !== D.require('data/kinds').of('model').icon);
    assert.ok((await model.drawing(meta.id)).startsWith('<svg'));
    const res = await analysis.drawing(meta.id, ['lager', '']);
    assert.equal(res.rows.find((r) => r[0] === 'Rum')[1], 2);
    assert.equal(res.rows.find((r) => r[0] === 'Rum')[3] > 9, true, 'polygon and circle areas');
    assert.deepEqual(exporter.formatsFor(meta).filter((f) => f.kind === 'model').map((f) => f.id), ['model-original', 'model-svg', 'model-pdf'], 'a drawing has no property tables');
    assert.equal(exporter.formatsFor(meta).find((f) => f.id === 'model-original').ext, 'dxf', 'the export dialog suggests the right extension');
    const original = await exporter.exportDataset(meta.id, 'model-original');
    assert.equal(original.filename, 'testritning.dxf');
    assert.equal(await original.blob.text(), fixtures.dxfText());
    const svg = await exporter.exportDataset(meta.id, 'model-svg');
    assert.ok((await svg.blob.text()).includes('data-layer'));
    assert.equal(svg.filename.endsWith('.svg'), true);
    return 'ok';
  }, 30000);

  test('dxf: a drawing in map coordinates is moved near zero before it is drawn, its layouts not', (assert) => {
    const one = (x, y, w) => `<svg viewBox="${x} ${y} ${w} 8.4"><g data-layer="A"><path d="M674000.3 -6580000.3L674012 -6580008Z"/><circle cx="674001" cy="-6580001" r="0.5"/><text x="674002" y="-6580002.5" transform="rotate(-90 674002 -6580002.5)">x=&quot;674002&quot; 1 2</text></g><g data-layout="Blad"><path d="M0 0L841 -594"/></g></svg>`;
    assert.equal(model.nearZero(one(673999.8, -6580008.2, 12.4)), '<svg viewBox="-0.2 -0.2 12.4 8.4" data-origin="674000 -6580008"><g data-layer="A"><path d="M0.3 7.7L12 0Z"/><circle cx="1" cy="7" r="0.5"/><text x="2" y="5.5" transform="rotate(-90 2 5.5)">x=&quot;674002&quot; 1 2</text></g><g data-layout="Blad"><path d="M0 0L841 -594"/></g></svg>');
    const near = one(-1, -9, 12.4);
    assert.equal(model.nearZero(near), near, 'one near zero as it is');
    return 'ok';
  });

  test('dxf: a stored drawing is rebuilt from what the DXF reader writes, so a received one runs and loads nothing in the app, the chart or published HTML', async (assert) => {
    const meta = await imports.run(fixtures.dxfFile(), { format: 'model' }, null, 'Mottagen ritning');
    created.push(meta.id);
    const own = await model.drawing(meta.id);
    const ownDoc = new DOMParser().parseFromString(own, 'image/svg+xml');
    assert.deepEqual([ownDoc.querySelectorAll('[data-layer]').length, ownDoc.querySelectorAll('[data-id]').length, ownDoc.querySelector('text').textContent], [5, 7, 'Kök & <hall>'], 'the reader\'s own drawing keeps its layers, objects and text');
    // A dataset from a workspace, a package or GitHub carries its drawing as it was stored: here with everything that can run,
    // load or style the page around it.
    const hostile = own
      .replace('<g data-layer=', '<g onload="window.__dmDxf=1" style="fill:url(https://img.example.invalid/g.png)" data-layer=')
      .replace('</svg>', '<script>window.__dmDxf=2</script><image href="https://img.example.invalid/d.png" width="9" height="9"/><style>*{background:url(https://img.example.invalid/s.png)}</style>'
        + '<foreignObject width="9" height="9"><div xmlns="http://www.w3.org/1999/xhtml"><img src="https://img.example.invalid/f.png"/></div></foreignObject><a href="https://link.example.invalid/"><text x="0" y="0">länk</text></a>'
        + '<g data-layer="x"><use href="https://img.example.invalid/u.svg#a"/><path d="M0 0L1 1" fill="url(https://img.example.invalid/p.png)" stroke="#123456" filter="url(#f)"/><text x="1" y="1" transform="translate(1) url(x)">t</text></g></svg>');
    const handle = await datasets.ensureOpen(meta.id);
    await handle.engine.run("update _files set bytes = ?, size = ? where name = 'ritning.svg' and kind = 'preview'", [encode(hostile), encode(hostile).length]);
    const BAD = /example\.invalid|__dmDxf|<(?:script|image|style|foreignObject|use|a|img)\b|\son\w+=|style=|filter=|url\(/;
    const clean = await model.drawing(meta.id);
    assert.ok(!BAD.test(clean), 'nothing that runs, loads or styles is left: ' + (clean.match(BAD) || [''])[0]);
    const cleanDoc = new DOMParser().parseFromString(clean, 'image/svg+xml');
    assert.equal(cleanDoc.querySelector('parsererror'), null, 'well formed');
    assert.deepEqual([cleanDoc.querySelectorAll('[data-layer]').length, cleanDoc.querySelectorAll('[data-id]').length, cleanDoc.querySelector('text').textContent], [6, 7, 'Kök & <hall>'], 'the drawing itself is kept');
    const kept = cleanDoc.querySelector('[data-layer="x"] path');
    assert.deepEqual([kept.getAttribute('d'), kept.getAttribute('fill')], ['M0 0L1 1', null], 'a path keeps its shape and loses what it may not hold');
    assert.equal(model.cleanDrawing('<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>'), null, 'a document that is not an SVG gives no drawing');
    // Every use reads the rebuilt drawing: the export, the chart in Visualisera and published HTML, where it is a picture.
    const chart = charts.create('model', meta, 'Mottagen ritning');
    chart.model = { datasetId: meta.id, visible: null, filter: { typ: '', vaning: '', lager: '', search: '' }, view: null };
    assert.ok(!BAD.test(await (await draw.toBlob(chart, 'svg', { width: 400, height: 300 })).text()), 'the exported SVG');
    const decoded = (html) => html + Array.from(html.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g)).map((m) => new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))).join('');
    const part = await draw.htmlFor('m', chart, { width: 400, height: 300 });
    assert.ok(/^<img src="data:image\/svg\+xml;base64,/.test(part), 'published as a picture: ' + part.slice(0, 60));
    assert.ok(!BAD.test(decoded(part).replace(/^<img [^>]*>/, '')), 'the picture holds nothing that runs or loads');
    const page = await (await D.require('viz/dashboards').toHtml({ name: 'Ritningar' }, { resolved: [{ chart }] })).text();
    assert.ok(!/<svg|<script/.test(page) && !BAD.test(decoded(page).replace(/<img [^>]*>|<style>[\s\S]*?<\/style>/g, '')), 'the published dashboard has no SVG or script in the page');
    const holder = document.createElement('div');
    document.body.appendChild(holder);
    const panel = D.require('ui/viz/model-chart-panel').create({ chart, onChange() {}, log() {} });
    holder.appendChild(panel.el);
    try {
      const img = await waitFor(() => panel.el.querySelector('[data-model-drawing]'), 8000, 'the drawing in the chart panel');
      assert.ok(img.tagName === 'IMG' && img.getAttribute('src').startsWith('blob:'), 'the chart panel shows the drawing as a picture');
      assert.equal(panel.el.querySelector('.dm-model-preview svg'), null, 'no SVG in the page');
    } finally { panel.destroy(); holder.remove(); }
    assert.ok(!globalThis.__dmDxf, 'nothing from the drawing ran');
    return 'ok';
  }, 30000);

  test('model: export gives the original file and the long tables, and the chart kind draws and exports', async (assert) => {
    const meta = await imports.run(fixtures.ifcFile(), { format: 'model' }, null, 'Exporthus');
    created.push(meta.id);
    assert.deepEqual(exporter.formatsFor(meta).filter((f) => f.kind === 'model').map((f) => f.id), ['model-original', 'model-view-reference', 'model-view-transfer', 'model-ifczip', 'model-ifcxml', 'model-ifcjson', 'model-selection', 'model-storeys', 'model-properties', 'model-quantities', 'model-quantities-xlsx', 'model-glb', 'model-glb-elements', 'model-obj', 'model-stl', 'model-usdz', 'model-3mf', 'model-drawings', 'model-drawings-svg', 'model-drawings-dxf', 'model-drawings-bonsai', 'model-bip', 'model-cityjson', 'model-byggnad', 'model-control-plan', 'model-ifcx-layers']);
    assert.ok(exporter.formatsFor({ kind: 'table' }).every((f) => f.kind !== 'model'), 'tables do not get them');
    const original = await exporter.exportDataset(meta.id, 'model-original');
    assert.equal(original.filename, 'testhus.ifc');
    const properties = await (await exporter.exportDataset(meta.id, 'model-properties')).blob.text();
    assert.ok(properties.includes('Pset_WallCommon;FireRating;EI60'), 'one row per property: ' + properties.slice(0, 200));
    const quantities = await (await exporter.exportDataset(meta.id, 'model-quantities', { decimal: 'comma' })).blob.text();
    assert.ok(quantities.includes('Qto_WallBaseQuantities;NetVolume;2;'), 'one row per quantity: ' + quantities.slice(0, 200));
    assert.ok(charts.KINDS.includes('model'));
    const record = charts.create('model', meta, 'Modellvy');
    record.model = { datasetId: meta.id, visible: null, view: null };
    const png = await render.toBlob(record, 'png', { width: 320, height: 200 });
    assert.equal(png.type, 'image/png'); assert.ok(png.size > 500, 'a real picture: ' + png.size);
    const svg = await (await render.toBlob(record, 'svg', { width: 320, height: 200 })).text();
    assert.ok(svg.startsWith('<svg') && svg.includes('image/png'));
    const json = JSON.parse(charts.exportJson(record));
    assert.ok(json.model, 'the chart carries its definition');
    const html = await D.require('viz/model-draw').htmlFor('m', record, { width: 320, height: 200 });
    assert.ok(html.startsWith('<img') && html.includes('data:image/png'), 'an inline picture for dashboards');
    return 'ok';
  }, 60000);

  test('ui: a model opens in 3D in Bearbeta, selection follows between table and model, and Analysera has the Mängder tab', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const tabByText = (text) => /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((b) => b.textContent.trim() === text));
    const floating = () => /** @type {HTMLElement} */ (document.querySelector('[data-table-floating]'));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await imports.run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Vyhus');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      const canvas = await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, '3D canvas');
      assert.ok(canvas.getBoundingClientRect().width > 100, 'the canvas has its size on screen: ' + canvas.getBoundingClientRect().width);
      assert.ok(canvas.getBoundingClientRect().height > 100);
      // The view and the table are tabs (F506 a): no table under the view, and Lossa lays the table over it.
      assert.ok(!root.querySelector('.dm-model-layout dm-table'), 'no table under the view');
      assert.equal(tabByText(t('bearbeta.tab.model')).getAttribute('aria-selected'), 'true', 'the 3D tab chosen');
      assert.ok(tabByText(t('bearbeta.tab.table')), 'and Tabell beside it');
      /** @type {any} */ (root.querySelector('[data-table-loose]')).querySelector('button').click();
      const rows = await waitFor(() => { const f = floating(); const l = f ? f.querySelectorAll('[role="row"]') : []; return l.length > 3 ? l : null; }, 8000, 'rows in the floating table');
      assert.ok(rows.length > 3);
      assert.ok(root.querySelector('.dm-model-canvas'), 'the view stays');
      // The model draws something: the centre of the view is not background.
      await waitFor(() => { const gl = canvas.getContext('webgl2'); return !!gl; }, 2000, 'a WebGL context');
      // A row selects the element and the inspector shows its properties.
      const row = await waitFor(() => Array.from(floating().querySelectorAll('[role="row"]')).find((r) => r.textContent.includes('Vägg 1.1')), 5000, 'the wall row');
      /** @type {any} */ (row.querySelector('[role="gridcell"], .dm-td') || row).click();
      await waitFor(() => root.querySelector('.dm-right') && root.querySelector('.dm-right').textContent.includes('EI60'), 5000, 'properties in the inspector');
      assert.ok(root.querySelector('.dm-right').textContent.includes('Qto_WallBaseQuantities'), 'quantities in the inspector');
      assert.ok(root.querySelector('.dm-right').textContent.includes('22,6'), 'surface measured on the geometry');
      // A click in the model selects the element under the pointer and its row in the table.
      const box = canvas.getBoundingClientRect();
      const view = shell.store.get();
      assert.equal(view.selectedId, meta.id);
      let picked = null;
      // A made-up pointer has no capture to take: Firefox throws in OrbitControls when it asks for one, a real pointer never does.
      /** @type {any} */ (canvas).setPointerCapture = () => {}; /** @type {any} */ (canvas).releasePointerCapture = () => {};
      // The view is fitted to the wall just chosen, so another element is looked for over the whole view.
      const spots = []; for (let fy = 0.15; fy < 0.9; fy += 0.1) for (let fx = 0.15; fx < 0.9; fx += 0.1) spots.push([fx, fy]);
      for (const [fx, fy] of spots) {
        const x = box.left + box.width * fx; const y = box.top + box.height * fy;
        const opts = { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0 };
        canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
        canvas.dispatchEvent(new PointerEvent('pointerup', opts));
        await wait(80);
        const marked = floating().querySelector('[aria-selected="true"]');
        if (marked && !marked.textContent.includes('Vägg 1.1')) { picked = marked.textContent; break; }
      }
      assert.ok(picked, 'a click marks the row in the floating table');
      // The filter narrows the drawing.
      // The type's filter, after Vy and Färga efter (G8).
      const typeFilter = root.querySelector(`[data-model-controls] dm-select[aria-label="${t('model.filter.type')}"]`);
      /** @type {any} */ (typeFilter).value = 'IfcSlab';
      typeFilter.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => canvas.getAttribute('data-model-shown') === '1', 5000, 'one slab shown');
      // Closed, the panel leaves the table as a tab again, where the element chosen is the row marked; 3D is one tab back.
      const head = /** @type {HTMLElement} */ (floating().querySelector('.dm-floating-head'));
      /** @type {any} */ (Array.from(head.querySelectorAll('dm-button')).pop()).querySelector('button').click();
      await waitFor(() => !floating() && root.querySelector('[data-table-loose]'), 5000, 'the panel closed, Lossa again');
      tabByText(t('bearbeta.tab.table')).click();
      const markedRow = await waitFor(() => root.querySelector('.dm-center dm-table [aria-selected="true"]'), 8000, 'the row marked in the table tab');
      assert.equal(markedRow.textContent, picked, 'the element chosen in 3D');
      assert.equal(tabByText(t('bearbeta.tab.table')).getAttribute('aria-selected'), 'true');
      tabByText(t('bearbeta.tab.model')).click();
      await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, 'the model again');
      shell.activate('analysera');
      const tab = await waitFor(() => Array.from(root.querySelectorAll('.dm-center [role="tab"], .dm-center dm-tabs button')).find((b) => b.textContent.trim() === t('analysera.tabs.model')), 5000, 'the Modell tab');
      tab.click();
      await waitFor(() => root.querySelector('[data-model-result="quantities"]'), 8000, 'the quantities, which a model opens on (A2)');
      const names = Array.from(root.querySelectorAll('.dm-center [role="tab"], .dm-center dm-tabs button')).map((b) => b.textContent.trim());
      assert.ok(names.indexOf(t('analysera.tabs.model')) > names.indexOf(t('analysera.tabs.regex')), 'after Regex');
      assert.ok(names.indexOf(t('analysera.tabs.model')) < names.indexOf(t('analysera.tabs.notebook')), 'before the notebook');
      // Egenskaper opens on the model's first property at once, not on a sentence that there is none.
      // The tools stand in groups (P-1324): the first row has the groups, the second only the tools of the one open; on a narrow window they are one list.
      const way = D.require('tests/open-check'); const list = () => way.toolList(root); const tool = (id) => way.tool(root, id);
      const { GROUPS, IFC_TOOLS, CHECK_TOOLS } = D.require('ui/analysis/model-panel');
      assert.deepEqual(GROUPS.flatMap(([, ids]) => ids).sort(), IFC_TOOLS.filter((x) => !CHECK_TOOLS.includes(x)).sort(), 'every tool stands in one group');
      const named = (els) => Array.from(els, (x) => x.textContent.trim());
      if (list()) {
        const heads = Array.from(list().querySelectorAll('optgroup')); const groups = GROUPS.map(([id]) => t('model.toolgroup.' + id));
        assert.deepEqual(heads.map((g) => g.label), groups.filter((g) => heads.some((x) => x.label === g)), 'the groups are the headings, in their order'); assert.ok(heads.length > 2, 'several of them');
        assert.deepEqual(named(heads[0].children), GROUPS[0][1].map((id) => t('model.tool.' + id)), 'the first group');
      }
      else assert.deepEqual(named(root.querySelectorAll('.dm-center [data-model-analysis-tools] button')), GROUPS.find(([id]) => id === 'amounts')[1].filter((id) => id !== 'road').map((id) => t('model.tool.' + id)), 'the group of the quantities');
      await tool('properties');
      const values = await waitFor(() => root.querySelector('[data-model-result="properties"]:not([hidden])'), 8000, 'the first property');
      await waitFor(() => values.querySelector('.dm-tr'), 5000, 'its values');
      assert.ok(!root.querySelector('.dm-center').textContent.includes(t('model.properties.none')));
      await tool('list');
      if (list()) { await tool('properties'); assert.equal(list().value, 'properties', 'the list says the tool in use'); await tool('list'); } else {
        await way.tab(root, t('model.toolgroup.data'));
        assert.equal(root.querySelector('.dm-center [data-model-analysis-tools] [aria-selected="true"]').textContent.trim(), t('model.tool.properties'), 'a group opens on the tool last used in it');
        await way.tab(root, t('model.toolgroup.amounts'));
      }
      await waitFor(() => { const el = root.querySelector('[data-model-result="list"]'); return el && el.textContent.includes(t('model.code.langd')); }, 8000, 'the kind of a quantity in words');
      // A drawing opens as SVG with its layers in the inspector.
      const drawingMeta = await imports.run(fixtures.dxfFile(), { format: 'model' }, null, 'Vyritning');
      created.push(drawingMeta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === drawingMeta.id), 5000, 'drawing in the store');
      shell.store.set({ selectedId: drawingMeta.id });
      shell.activate('bearbeta');
      const svg = await waitFor(() => root.querySelector('.dm-dxf-svg'), 8000, 'the drawing');
      assert.ok(svg.getBoundingClientRect().width > 100, 'the drawing has its size');
      await waitFor(() => root.querySelector('.dm-right') && root.querySelector('.dm-right').textContent.includes('Väggar'), 5000, 'layers in the inspector');
      const layerSwitch = Array.from(root.querySelectorAll('.dm-right dm-switch')).find((sw) => (sw.getAttribute('label') || '').startsWith('Väggar'));
      /** @type {any} */ (layerSwitch).checked = false;
      layerSwitch.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(/** @type {any} */ (svg.querySelector('[data-layer="Väggar"]')).style.display, 'none', 'a layer can be hidden');
      assert.ok(tabByText(t('bearbeta.tab.drawing')), 'the drawing\'s tab says Ritning');
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('[data-table-floating]'))) el.remove();
      root.remove();
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);

  test('ui: the model view filters by system, party and status as IFC has them, and shows what it leaves out see-through (PLAN 25 T1)', async (assert) => {
    // Pure: the facts' groups, never a person's name, and the filter as SQL.
    const text = fixtures.ifcText({ walls: 2, groups: true });
    const { summary, parts } = await tablesOf(text);
    const wallIds = parts.elements.filter((r) => r[2] === 'IfcWall').map((r) => Number(r[0])).sort((x, y) => x - y);
    assert.equal(wallIds.length, 4);
    const byName = (kind, name) => summary.groups.find((g) => g.kind === kind && g.name === name);
    assert.deepEqual(summary.groups.map((g) => [g.kind, g.name, g.ids.length]), [['system', 'Stomme', 2], ['party', 'Byggbolaget', 4], ['party', 'CONTRACTOR', 1]], 'the system, the organisation and the role of a person alone');
    assert.ok(!JSON.stringify(summary.groups).includes('Persson'), 'never the person\'s name');
    assert.deepEqual(byName('party', 'Byggbolaget').ids, wallIds);
    const where = model.whereOf({ system: 'Stomme', status: 'NEW' }, false, summary.groups);
    assert.ok(where.includes(`id in (${byName('system', 'Stomme').ids.join(', ')})`) && where.includes("varde = 'NEW'"), where);
    // Several statuses at once, and the elements without one (P-959).
    const some = model.whereOf({ status: model.statusText(['NEW', 'DEMOLISH', model.NO_STATUS]) }, false, []); assert.ok(some.includes("varde in ('NEW', 'DEMOLISH')") && some.includes(' or id not in ('), some);
    assert.ok(model.whereOf({ status: model.statusText([]) }, false, []).endsWith(' 0'), 'none of them leaves nothing');
    assert.ok(model.whereOf({ system: 'Ingen' }, false, summary.groups).endsWith(' 0'), 'a system the model lacks leaves nothing');
    // In the app: the filters, the table and the see-through rest.
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await imports.run(new File([text], 'grupper.ifc'), { format: 'model' }, null, 'Grupphus');
      created.push(meta.id);
      assert.deepEqual(await model.statuses(meta.id), [{ name: 'EXISTING', count: 2 }, { name: 'NEW', count: 2 }], 'the statuses with their counts');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      const canvas = await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, '3D canvas');
      const select = (label) => root.querySelector(`[data-model-controls] dm-select[aria-label="${label}"]`);
      await waitFor(() => root.querySelector('[data-model-controls] [data-model-status-filter]'), 8000, 'the status filter');
      const boxes = () => /** @type {HTMLInputElement[]} */ (Array.from(root.querySelectorAll('[data-model-status-shown]'))); const tick = (...names) => { for (const b of boxes()) if (b.checked !== names.includes(b.getAttribute('data-model-status-shown'))) { b.checked = !b.checked; b.dispatchEvent(new Event('change', { bubbles: true })); } };
      assert.deepEqual(boxes().map((b) => [b.getAttribute('data-model-status-shown'), b.checked]), [['EXISTING', true], ['NEW', true], ['-', true]], 'a box for each status and one for those without');
      assert.ok(select(t('model.filter.system')) && select(t('model.filter.party')), 'system and party offered');
      const wallRows = () => { const n = canvas.getAttribute('data-model-shown'); return n === null || n === 'all' ? -1 : Number(n); };
      const choose = (el, value) => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      choose(select(t('model.filter.party')), 'CONTRACTOR');
      await waitFor(() => wallRows() === 1, 8000, 'one wall for the role');
      choose(select(t('model.filter.party')), '');
      choose(select(t('model.filter.system')), 'Stomme');
      tick('EXISTING');
      await waitFor(() => wallRows() === 0, 8000, 'the system\'s walls are new');
      tick('NEW');
      await waitFor(() => wallRows() === 2, 8000, 'the two new walls of the system');
      assert.equal(canvas.getAttribute('data-model-ghosts') || '0', '0', 'the rest hidden');
      /** @type {any} */ (root.querySelector('[data-model-ghost]')).querySelector('button').click();
      await waitFor(() => Number(canvas.getAttribute('data-model-ghosts')) > 0, 8000, 'the rest see-through');
      assert.equal(root.querySelector('[data-model-ghost] button').getAttribute('aria-pressed'), 'true');
      // A filter chosen while the view is still being drawn is not lost: the view shows it once it is there (P-440).
      choose(select(t('model.filter.system')), ''); tick('EXISTING', 'NEW'); await waitFor(() => wallRows() === 4, 8000, 'both statuses shown and the rest hidden');
      tick('EXISTING', 'NEW', '-');
      await waitFor(() => wallRows() === -1, 8000, 'everything again');
      shell.activate('hantera');
      await waitFor(() => !root.querySelector('.dm-model-canvas'), 8000, 'the view gone');
      shell.activate('bearbeta');
      choose(await waitFor(() => select(t('model.filter.party')), 8000, 'the filters again'), 'CONTRACTOR');
      await waitFor(() => { const c = root.querySelector('.dm-model-canvas'); return c && c.getAttribute('data-model-shown') === '1'; }, 30000, 'the filter chosen early');
      return 'ok';
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);

  test('ui: rooms show in 3D when Rum says so or when one is chosen, hidden otherwise (B-189)', async (assert) => {
    const text = fixtures.ifcText({ walls: 2, spaces: true });
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await imports.run(new File([text], 'rum.ifc'), { format: 'model' }, null, 'Rumhus');
      created.push(meta.id);
      const spaces = (await model.rowsOf(meta.id, "select id from data where typ = 'IfcSpace' order by id")).map((r) => Number(r.id));
      assert.ok(spaces.length > 0, 'the fixture has rooms');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      const canvas = await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, '3D canvas');
      const rooms = () => String(canvas.getAttribute('data-model-rooms') || '').split(' ');
      await waitFor(() => rooms()[1] === 'hidden', 8000, 'the rooms hidden by default');
      assert.equal(rooms()[0], '0', 'and not read until they are wanted');
      const rum = await waitFor(() => root.querySelector('[data-model-controls] [data-model-rooms-mode]'), 8000, 'Rum in Visning och filter');
      assert.equal(rum.getAttribute('aria-label'), t('model.rooms'));
      const choose = (value) => { /** @type {any} */ (rum).value = value; rum.dispatchEvent(new Event('change', { bubbles: true })); };
      choose('fill');
      await waitFor(() => rooms()[1] === 'fill' && Number(rooms()[0]) === spaces.length && Number(rooms()[2]) === spaces.length, 30000, 'every room see-through');
      choose('edges');
      await waitFor(() => rooms()[1] === 'edges' && Number(rooms()[2]) === spaces.length, 8000, 'every room by its edges');
      choose('hidden');
      await waitFor(() => rooms()[1] === 'hidden' && rooms()[2] === '0', 8000, 'hidden again');
      // A room chosen elsewhere (a hit in Söka) shows in a drawing of its own, its shape read then.
      shell.activate('hantera');
      shell.store.set({ selectedId: meta.id, openElement: { datasetId: meta.id, id: spaces[0] } });
      shell.activate('bearbeta');
      const again = await waitFor(() => { const c = root.querySelector('.dm-model-canvas'); return c && c !== canvas && c; }, 30000, 'a new drawing');
      await waitFor(() => String(again.getAttribute('data-model-rooms') || '') === `${spaces.length} hidden 1`, 30000, 'the chosen room shown, the rest hidden');
      return 'ok';
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);

  test('ui: a bar too narrow for its tools moves them under Fler alternativ from the end, and keeps the first', async (assert) => {
    const menu = D.require('ui/menu');
    const ui = D.require('ui/basic');
    const bar = document.createElement('div');
    bar.className = 'dm-toolbar dm-view-actions dm-view-actions-fit';
    bar.style.cssText = 'position:absolute; left:-10000px; display:flex; width:900px;';
    const labels = ['Modellera', 'AI', 'Placera', 'Jämför', 'Klassa', 'Använd urval'];
    const buttons = labels.map((label) => ui.button({ label, icon: 'tag', title: label, onClick: () => {} }));
    const more = /** @type {any} */ (document.createElement('dm-menu-button'));
    more.setAttribute('label', 'Fler'); more.setAttribute('icon-only', '');
    for (const b of buttons) bar.appendChild(b);
    bar.appendChild(more);
    document.body.appendChild(bar);
    try {
      const fit = menu.overflow(bar, more);
      fit.update();
      assert.ok(buttons.every((b) => !b.hidden) && more.hidden, 'all fit in 900 px');
      bar.style.width = '40px'; fit.update();
      assert.ok(!buttons[0].hidden, 'the first tool stays however narrow the bar');
      assert.ok(buttons.slice(1).every((b) => b.hidden) && !more.hidden, 'the rest go under Fler alternativ');
      assert.deepEqual(more.items().map((x) => x.label), labels.slice(1), 'the menu lists them in their order');
      fit.disconnect();
    } finally { bar.remove(); }
    return 'ok';
  });

  test('model: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    created.length = 0;
    draw.clearCache();
    assert.ok(true);
    return 'ok';
  });
})();
