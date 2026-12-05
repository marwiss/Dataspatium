// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the libraries of types (fas 4, F509 a): data/ifc-step reads a file's types, data/type-library lists the models of the
 * workspace that hold types as libraries and gives a change set's libraries to the wheel, ai/write-tools checks and describes
 * append_type, update_type, change_type, purge_unused and lift_type, the types taken from a library that has changed since are listed
 * (stale), and the panel Typer under Modellera puts them in the change set. Own test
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
    `#4=IFCWALLTYPE('${WALL}',$,'YV-02','Yttervägg 300',$,$,$,$,$,.SOLIDWALL.);`,
    `#5=IFCDOORTYPE('${DOOR}',$,'D-10',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);`,
    `#6=IFCSLABTYPE('${ROOF}',$,'T-01',$,$,$,$,$,$,.ROOF.);`,
    "#7=IFCRELDECLARES('2O2Fr$t4X7Zf8NOew3FLOL',$,$,$,#2,(#4,#5,#6));",
    '#8=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCUNITASSIGNMENT((#8));',
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
  /** A model holding the library\'s wall type, taken from it at an older version: its origin names the library and that version. */
  const TAKEN = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('hus.ifc','2026-12-05T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('3O2Fr$t4X7Zf8NOew3FLOI',$,'Hus',$,$,$,$,$,#9);",
    `#2=IFCWALLTYPE('${WALL}',$,'YV-02','Yttervägg 300',$,$,$,$,$,.SOLIDWALL.);`,
    "#3=IFCLIBRARYINFORMATION('Organisationens typer','2000-01-01 00:00',$,$,$,$);",
    `#4=IFCLIBRARYREFERENCE($,'${WALL}','YV-02',$,$,#3);`,
    "#5=IFCRELASSOCIATESLIBRARY('3O2Fr$t4X7Zf8NOew3FLOK',$,$,$,(#2),#4);",
    // A project's library, which took the wall type from the organisation's (a model without elements is read in as a library).
    "#6=IFCPROJECTLIBRARY('3O2Fr$t4X7Zf8NOew3FLOL',$,'Projektets typer',$,$,$,$,$,$);",
    "#7=IFCRELDECLARES('3O2Fr$t4X7Zf8NOew3FLOM',$,$,$,#1,(#6));",
    "#10=IFCRELDECLARES('3O2Fr$t4X7Zf8NOew3FLON',$,$,$,#6,(#2));",
    '#8=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCUNITASSIGNMENT((#8));',
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
  const ready = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  /** The created datasets, removed at the end. */
  const made = [];

  test('type library: a file\'s types are read, the models with types are the libraries, and a change set\'s libraries go to the wheel with their files', async (assert) => {
    await ready();
    const read = await D.require('data/ifc-step').types(new TextEncoder().encode(LIBRARY));
    assert.deepEqual(read.types.map((x) => [x.guid, x.name, x.ifcClass, x.predefinedType]).sort(), [[DOOR, 'D-10', 'IfcDoorType', 'DOOR'], [ROOF, 'T-01', 'IfcSlabType', 'ROOF'], [WALL, 'YV-02', 'IfcWallType', 'SOLIDWALL']], 'the types with their classes');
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

  test('type library: a type\'s origin is read, and a type taken from a library that has changed since is listed with Uppdatera (fas 4)', async (assert) => {
    await ready();
    const read = await D.require('data/ifc-step').types(new TextEncoder().encode(TAKEN));
    assert.deepEqual(read.types.map((x) => x.origin), [{ library: 'Organisationens typer', version: '2000-01-01 00:00' }], 'its library and version');
    // IFC2X3: the reference has Location, ItemReference and Name, and the library's information lists it (core 1.12.1).
    const old = TAKEN.replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))")
      .replace("#3=IFCLIBRARYINFORMATION('Organisationens typer','2000-01-01 00:00',$,$,$,$);", "#3=IFCLIBRARYINFORMATION('Organisationens typer','2000-01-01 00:00',$,$,(#4));")
      .replace(`#4=IFCLIBRARYREFERENCE($,'${WALL}','YV-02',$,$,#3);`, `#4=IFCLIBRARYREFERENCE($,'${WALL}','YV-02');`);
    const read2x3 = await D.require('data/ifc-step').types(new TextEncoder().encode(old));
    assert.deepEqual(read2x3.types.map((x) => x.origin), [{ library: 'Organisationens typer', version: '2000-01-01 00:00' }], 'its library and version in IFC2X3');
    const own = (await D.require('data/ifc-step').types(new TextEncoder().encode(LIBRARY))).types;
    assert.ok(own.every((x) => x.origin === null), 'a library\'s own types have no origin');
    const lib = made[1];
    const taken = await importer.run(new File([TAKEN], 'hus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Huset med typ');
    made.push(taken.id);
    const library = D.require('data/type-library');
    const stale = await library.stale(taken.id);
    assert.equal(stale.length, 1, JSON.stringify(stale));
    assert.ok(stale[0].guid === WALL && stale[0].library === lib && stale[0].was === '2000-01-01 00:00' && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(stale[0].now), 'the library by its id, then and now: ' + JSON.stringify(stale[0]));
    assert.deepEqual(await library.stale(made[0]), [], 'a model without types taken has none');
    const steps = [];
    const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => taken.id, marked: () => [], add: (tool, args) => { steps.push([tool, args]); return true; } });
    await new Promise((resolve) => { const tick = () => (panel.state.loading ? setTimeout(tick, 20) : resolve(null)); tick(); });
    const row = panel.el.querySelector(`[data-type-library-stale-type="${WALL}"]`);
    assert.ok(row, 'listed under Ändrade i biblioteket');
    /** @type {HTMLElement} */ (row.querySelector('[data-type-library-stale-update]')).click();
    assert.deepEqual(steps[0], ['update_type', { id: WALL, library: lib }], 'updated from its library');
    // In the library, the model's type can be lifted back; a type the model holds already cannot.
    const pick = (attr, value) => { const el = /** @type {any} */ (panel.el.querySelector(`[${attr}]`)); el.value = value; el.dispatchEvent(new Event('change')); };
    pick('data-type-library-lib', lib);
    await new Promise((resolve) => { const tick = () => (panel.state.loading ? setTimeout(tick, 20) : resolve(null)); tick(); });
    pick('data-type-library-type', WALL);
    panel.render();
    assert.ok(/** @type {any} */ (panel.el.querySelector('[data-type-library-lift]')).hasAttribute('disabled'), 'the model holds the wall type already');
    pick('data-type-library-type', DOOR);
    panel.render();
    /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-lift]')).click();
    assert.deepEqual(steps[1], ['lift_type', { library: lib, type: DOOR }], 'lifted from the model chosen');
  });

  test('type library: lift_type, rotate_elements, mirror_elements and copy_elements are checked and described, a copy with a ref per element (core 1.11.0)', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const lib = made[1];
    const cs = writeTools.create('lift');
    const lifted = writeTools.call(cs, 'lift_type', { library: lib, type: 'YV-02' });
    assert.ok(lifted.ok && lifted.ref === 'new-1', JSON.stringify(lifted));
    assert.equal(lifted.description, t('ai.change.lift_type', { type: 'YV-02', library: 'Organisationens typer' }));
    const copied = writeTools.call(cs, 'copy_elements', { ids: [12, 13], dx: 3, dy: null, dz: null });
    assert.deepEqual([copied.refs, cs.ops[1].dy, cs.ops[1].dz], [['new-2', 'new-3'], 0, 0], 'a ref per element, null as 0');
    assert.ok(writeTools.call(cs, 'rotate_elements', { ids: ['new-2'], angle: 90, about: [0, 0] }).ok, 'a copy is turned by its ref');
    assert.ok(/whole turn/.test(writeTools.call(cs, 'rotate_elements', { ids: [12], angle: -360, about: [0, 0] }).error), 'a whole turn is refused');
    assert.ok(writeTools.call(cs, 'rotate_elements', { ids: [12], angle: 90 }).error, 'about is required');
    assert.equal(writeTools.call(cs, 'mirror_elements', { ids: [12], start: [3, 0], end: [3, 5] }).description, t('ai.change.mirror_elements', { ids: '12', x1: '3', y1: '0', x2: '3', y2: '5' }));
    assert.ok(/same point/.test(writeTools.call(cs, 'mirror_elements', { ids: [12], start: [3, 0], end: [3, 0] }).error));
    assert.equal(cs.refs, 3);
    writeTools.call(cs, 'manage_changeset', { action: 'remove_last' });
    writeTools.call(cs, 'manage_changeset', { action: 'remove_last' });
    writeTools.call(cs, 'manage_changeset', { action: 'remove_last' });
    assert.equal(cs.refs, 1, 'the copy\'s two refs go with it');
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
    // The shared fixture's wall type has IFC4's deprecated STANDARD (IFC102), here and lifted below; the change sets add no other error.
    const errorsOf = (report) => (report.findings || []).filter((f) => f.level === 'error' && !(f.rule === 'IFC102' && /STANDARD/.test(String(f.message))));
    assert.equal(errorsOf(res.report).length, 0, 'no errors: ' + JSON.stringify(errorsOf(res.report)));
    const text = new TextDecoder().decode(res.bytes);
    assert.ok(new RegExp(`IFCWALLTYPE\\('${WALL}'`).test(text), 'the type with the library\'s GlobalId');
    assert.ok(/IFCLIBRARYREFERENCE\(/.test(text) && /IFCRELASSOCIATESLIBRARY\(/.test(text) && text.includes('Organisationens typer') && text.includes(WALL), 'its origin: the library\'s reference to it by name and GlobalId');
    const twice = writeTools.create(own);
    writeTools.call(twice, 'append_type', { library: 'borta', type: 'YV-02' });
    let refused = '';
    try { const out = await ifcOps.previewChangeset(own, writeTools.toWheel(twice)); refused = JSON.stringify(out.report || out); } catch (err) { refused = String(err.message || err); }
    assert.ok(/no library/.test(refused), 'a library not in the workspace is refused by the core: ' + refused);
    // lift_type (core 1.11.0): the model's type into the library, with its GlobalId, declared to the library's IfcProjectLibrary.
    const mine = (await D.require('data/type-library').typesOf(own))[0];
    const lift = writeTools.create(lib);
    assert.ok(writeTools.call(lift, 'lift_type', { library: own, type: mine.guid }).ok);
    const lifted = await ifcOps.previewChangeset(lib, writeTools.toWheel(lift));
    assert.equal(errorsOf(lifted.report).length, 0, 'no errors: ' + JSON.stringify(errorsOf(lifted.report)));
    const after = await D.require('data/ifc-step').types(lifted.bytes);
    const got = after.types.find((x) => x.guid === mine.guid);
    assert.ok(got && got.origin === null, 'the type in the library with its GlobalId and no origin');
    // Declared to the library's IfcProjectLibrary (IfcOpenShell adds it to the relation the library already has).
    const step = new TextDecoder().decode(lifted.bytes);
    const libId = (step.match(/#(\d+)=IFCPROJECTLIBRARY\(/) || [])[1];
    const lines = step.split(/\r?\n/);
    const typeLine = lines.find((l) => /^#\d+=IFC\w+TYPE\(/.test(l) && l.includes(`('${mine.guid}'`)) || '';
    const typeId = (typeLine.match(/^#(\d+)=/) || [])[1];
    const declares = lines.filter((l) => /=IFCRELDECLARES\(/.test(l) && l.includes(`,#${libId},(`));
    assert.ok(libId && typeId && declares.some((l) => /,\(([^)]*)\)\);$/.exec(l)[1].split(',').includes('#' + typeId)), 'declared to the library: ' + declares.join(' | '));
    return 'ok';
  }, 900000);

  test('type library: cleanup', async () => { for (const id of made) await datasets.remove(id); });
})();
