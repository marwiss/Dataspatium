// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the libraries of types (fas 4, F509 a): data/ifc-step reads a file's types, data/type-library lists the models of the
 * workspace that hold types as libraries and gives a change set's libraries to the wheel, ai/write-tools checks and describes
 * append_type, update_type, change_type and purge_unused, and the panel Typer under Modellera puts them in the change set. Own test
 * data only (a library written by hand); Python is not started here (the wheel's part is in ifcopenshell.test.js with ?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');

  const WALL = '1TypbibliotekVaggTyp01';
  const DOOR = '1TypbibliotekDorrTyp01';
  const ROOF = '1TypbibliotekTakTyp001';
  /** A library of three types: a wall type, a door type and a slab type of the roof, declared to an IfcProjectLibrary. */
  const LIBRARY = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('typer.ifc','2026-12-05T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLOI',$,'Typer',$,$,$,$,$,#9);",
    "#2=IFCPROJECTLIBRARY('2O2Fr$t4X7Zf8NOew3FLOJ',$,'Organisationens typer',$,$,$,$,$,$);",
    "#3=IFCRELDECLARES('2O2Fr$t4X7Zf8NOew3FLOK',$,$,$,#1,(#2));",
    `#4=IFCWALLTYPE('${WALL}',$,'YV-02','Yttervägg 300',$,$,$,$,$,.STANDARD.);`,
    `#5=IFCDOORTYPE('${DOOR}',$,'D-10',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);`,
    `#6=IFCSLABTYPE('${ROOF}',$,'T-01',$,$,$,$,$,$,.ROOF.);`,
    "#7=IFCRELDECLARES('2O2Fr$t4X7Zf8NOew3FLOL',$,$,$,#2,(#4,#5,#6));",
    '#8=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCUNITASSIGNMENT((#8));',
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
  const ready = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  /** The created datasets, removed at the end. */
  const made = [];

  test('type library: a file\'s types are read, the models with types are the libraries, and a change set\'s libraries go to the wheel with their files', async (assert) => {
    await ready();
    const read = await D.require('data/ifc-step').types(new TextEncoder().encode(LIBRARY));
    assert.deepEqual(read.types.map((x) => [x.guid, x.name, x.ifcClass, x.predefinedType]).sort(), [[DOOR, 'D-10', 'IfcDoorType', 'DOOR'], [ROOF, 'T-01', 'IfcSlabType', 'ROOF'], [WALL, 'YV-02', 'IfcWallType', 'STANDARD']], 'the types with their classes');
    const own = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Huset');
    const lib = await importer.run(new File([LIBRARY], 'typer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Organisationens typer');
    made.push(own.id, lib.id);
    assert.equal(lib.rowCount, 0, 'a library of types is a model without elements');
    const library = D.require('data/type-library');
    const libs = await library.libraries(own.id);
    const entry = libs.find((x) => x.id === lib.id);
    assert.ok(entry && entry.count === 3 && entry.name === 'Organisationens typer', 'the library with its three types: ' + JSON.stringify(libs));
    assert.ok(!libs.some((x) => x.id === own.id), 'not the model itself');
    assert.ok((await library.libraries(lib.id)).some((x) => x.id === own.id), 'a model with a type is a library for another');
    const types = await library.typesOf(lib.id);
    assert.deepEqual(types.map((x) => [x.name, x.kind]), [['D-10', 'door'], ['T-01', 'roof'], ['YV-02', 'wall']], 'by class, each with its kind');
    assert.equal(library.typeIn(lib.id, 'YV-02').guid, WALL, 'by its unique name');
    assert.equal(library.typeIn(lib.id, DOOR).name, 'D-10', 'by its GlobalId');
    assert.equal(library.nameOf(lib.id), 'Organisationens typer');
    const given = await library.forChanges([{ tool: 'append_type', library: lib.id, type: WALL }, { tool: 'update_type', library: lib.id, id: 5 }, { tool: 'create_wall' }, { tool: 'append_type', library: 'borta', type: 'x' }]);
    assert.equal(given.length, 1, 'each library once, and none that is not in the workspace');
    assert.ok(given[0].key === lib.id && given[0].bytes instanceof Uint8Array && given[0].bytes.length > 0 && given[0].name === 'Organisationens typer', 'its file as SQLite and its name');
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(given[0].date) && given[0].version.startsWith(given[0].date), 'its version and day: ' + given[0].version);
  });

  test('type library: the write tools check and describe the steps of the libraries, and a type taken from one types a wall', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const lib = made[1];
    const cs = writeTools.create('type-library');
    const appended = writeTools.call(cs, 'append_type', { library: lib, type: WALL });
    assert.ok(appended.ok && appended.ref, JSON.stringify(appended));
    assert.equal(appended.description, t('ai.change.append_type', { type: WALL, library: 'Organisationens typer' }), 'described by the library\'s name');
    const wall = writeTools.call(cs, 'create_wall', { storey: null, start: [0, 0], end: [4, 0], thickness: null, height: null, name: null, type: appended.ref, partition: null, load_bearing: null, status: null });
    assert.ok(!wall.error, 'a wall of the library\'s type: ' + wall.error);
    assert.ok(writeTools.call(cs, 'update_type', { id: 5, library: lib }).ok);
    assert.ok(writeTools.call(cs, 'change_type', { ids: [12, 13], type: appended.ref }).ok);
    const refused = writeTools.call(cs, 'purge_unused', {});
    assert.ok(refused.error && /confirm/.test(refused.error), 'purging needs confirm');
    const purged = writeTools.call(cs, 'purge_unused', { confirm: true });
    assert.equal(purged.description, t('ai.change.purge_unused'));
    assert.ok(writeTools.call(cs, 'append_type', { library: '', type: WALL }).error, 'a library is required');
    assert.deepEqual(writeTools.toWheel(cs).map((op) => op.tool), ['append_type', 'create_wall', 'update_type', 'change_type', 'purge_unused']);
  });

  test('type library: Typer under Modellera takes a type, changes the marked elements\' type and purges after a question', async (assert) => {
    await ready();
    const [own, lib] = made;
    const steps = [];
    const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => own, marked: () => [12], add: (tool, args) => { steps.push([tool, args]); return true; } });
    const settled = () => new Promise((resolve) => { const tick = () => (panel.state.loading ? setTimeout(tick, 20) : resolve(null)); tick(); });
    await settled();
    const pick = (attr, value) => { const el = /** @type {any} */ (panel.el.querySelector(`[${attr}]`)); el.value = value; el.dispatchEvent(new Event('change')); };
    pick('data-type-library-lib', lib);
    await settled();
    pick('data-type-library-type', DOOR);
    /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-append]')).click();
    assert.deepEqual(steps[0], ['append_type', { library: lib, type: DOOR }], 'the type chosen from the library chosen');
    assert.ok(!panel.el.querySelector('[data-type-library-update]'), 'nothing to update: the model holds none of the library\'s types');
    const change = /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-change]'));
    change.click();
    assert.equal(steps[1][0], 'change_type'); assert.deepEqual(steps[1][1].ids, [12], 'the marked element');
    const overlays = D.require('ui/overlays');
    const real = overlays.dialog.confirm;
    try {
      overlays.dialog.confirm = async () => false;
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-purge]')).click();
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(steps.length, 2, 'no purge when the question is answered no');
      overlays.dialog.confirm = async () => true;
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-purge]')).click();
      await new Promise((r) => setTimeout(r, 30));
      assert.deepEqual(steps[2], ['purge_unused', { confirm: true }]);
    } finally { overlays.dialog.confirm = real; }
  });

  test('type library: with Python, the preview takes the library\'s wall type into the model with its GlobalId and its origin', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready();
    const [own, lib] = made;
    const writeTools = D.require('ai/write-tools');
    const ifcOps = D.require('data/ifc-ops');
    const cs = writeTools.create(own);
    assert.ok(writeTools.call(cs, 'append_type', { library: lib, type: 'YV-02' }).ok);
    const res = await ifcOps.previewChangeset(own, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const text = new TextDecoder().decode(res.bytes);
    assert.ok(new RegExp(`IFCWALLTYPE\\('${WALL}'`).test(text), 'the type with the library\'s GlobalId');
    assert.ok(/IFCLIBRARYREFERENCE\(/.test(text) && /IFCRELASSOCIATESLIBRARY\(/.test(text) && text.includes('Organisationens typer') && text.includes(WALL), 'its origin: the library\'s reference to it by name and GlobalId');
    const twice = writeTools.create(own);
    writeTools.call(twice, 'append_type', { library: 'borta', type: 'YV-02' });
    let refused = '';
    try { const out = await ifcOps.previewChangeset(own, writeTools.toWheel(twice)); refused = JSON.stringify(out.report || out); } catch (err) { refused = String(err.message || err); }
    assert.ok(/no library/.test(refused), 'a library not in the workspace is refused by the core: ' + refused);
    return 'ok';
  }, 900000);

  test('type library: cleanup', async () => { for (const id of made) await datasets.remove(id); });
})();
