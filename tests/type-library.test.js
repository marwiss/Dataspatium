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
    assert.deepEqual(read.types.filter((x) => x.operation).map((x) => [x.guid, x.operation]), [[DOOR, 'SINGLE_SWING_LEFT']], 'how a door type opens');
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
    assert.ok(given[0].key === lib.id && new TextDecoder().decode(given[0].bytes.slice(0, 13)) === 'ISO-10303-21;' && given[0].name === 'Organisationens typer', 'its IFC file alone, and its name (P-2040)');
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

  test('type library: a door type nothing in the file has gives the size its shape is drawn with, and none when a part of it cannot be read (P-1414)', async (assert) => {
    const guid = (/** @type {number} */ n) => String(n).padStart(22, '0');
    /** @param {string} items @param {string} [more] */
    const read = async (items, more = '') => {
      const text = ['ISO-10303-21;', 'HEADER;', "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', `#1=IFCPROJECT('${guid(1)}',$,'P',$,$,$,$,$,#3);`, '#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));',
        '#4=IFCCARTESIANPOINT((0.,0.,0.));', '#5=IFCAXIS2PLACEMENT3D(#4,$,$);', '#6=IFCDIRECTION((0.,0.,1.));',
        // The lining lies in the opening's plane, drawn out across it: its own y goes up.
        '#7=IFCDIRECTION((0.,-1.,0.));', '#8=IFCDIRECTION((1.,0.,0.));', '#9=IFCAXIS2PLACEMENT3D(#4,#7,#8);', '#10=IFCCARTESIANPOINTLIST2D(((0.,0.),(990.,0.),(990.,2090.),(0.,2090.)));', '#11=IFCINDEXEDPOLYCURVE(#10,$,.F.);', '#12=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#11);', '#13=IFCEXTRUDEDAREASOLID(#12,#9,#6,100.);',
        // The leaf from below, within it, and a handle.
        '#14=IFCCARTESIANPOINT((500.,20.));', '#15=IFCAXIS2PLACEMENT2D(#14,$);', '#16=IFCRECTANGLEPROFILEDEF(.AREA.,$,#15,900.,40.);', '#17=IFCEXTRUDEDAREASOLID(#16,#5,#6,2050.);', '#18=IFCSWEPTDISKSOLID($,10.,$,$,$);',
        '#19=IFCADVANCEDBREP($);', '#20=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(1.2,0.,0.),(1.2,0.1,1.),(0.,0.,1.)));', '#21=IFCTRIANGULATEDFACESET(#20,$,.F.,((1,2,3)),$);', "#22=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#21));", '#23=IFCREPRESENTATIONMAP(#5,#22);', '#24=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#4,1000.,$);', '#25=IFCMAPPEDITEM(#23,#24);',
        `#30=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(${items}));`, '#31=IFCREPRESENTATIONMAP(#5,#30);', `#32=IFCDOORTYPE('${guid(32)}',$,'D-10',$,$,$,(#31),$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);`, more, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
      const [type] = (await D.require('data/ifc-step').types(new TextEncoder().encode(text))).types; return [type.opening || null, type.drawn || null];
    };
    assert.deepEqual(await read('#13,#17,#18'), [null, { width: 0.99, height: 2.09 }]); assert.deepEqual(await read('#25'), [null, { width: 1.2, height: 1 }], 'a mesh used again in another scale');
    assert.deepEqual(await read('#13,#19'), [null, null]); assert.deepEqual(await read('#18'), [null, null]);
    const used = `#33=IFCDOOR('${guid(33)}',$,'Dörr',$,$,$,$,$,2100.,1000.,.DOOR.,$,$);\n#34=IFCRELDEFINESBYTYPE('${guid(34)}',$,$,$,(#33),#32);`; assert.deepEqual(await read('#13', used), [{ width: 1, height: 2.1 }, null], 'a door says it itself');
    return 'ok';
  });

  test('type library: a library read from an address gives its address as the origin, and Typer links to libraries on the net (F522 a)', async (assert) => {
    await ready();
    const library = D.require('data/type-library');
    assert.equal(library.addressOf({ source: { url: 'https://user:pw@cdn.example.org/typer/dorr.ifc?sig=hemligt&exp=1#x' } }), 'https://cdn.example.org/typer/dorr.ifc', 'without the user, the query and the fragment');
    assert.equal(library.addressOf({ source: { kind: 'file', fileName: 'typer.ifc' } }), null, 'a file has no address');
    assert.equal(library.addressOf({ source: { url: 'file:///C:/typer.ifc' } }), null, 'only http(s)');
    assert.equal(library.addressOf(null), null);
    const lib = made[1];
    const meta = await datasets.get(lib);
    await datasets.updateMeta(lib, { source: Object.assign({}, (meta && meta.source) || {}, { url: 'https://cdn.example.org/typer.ifc?token=abc' }) });
    try {
      const given = await library.forChanges([{ tool: 'append_type', library: lib, type: WALL }]);
      assert.equal(given[0].uri, 'https://cdn.example.org/typer.ifc', 'the address goes to the wheel as the origin\'s Location');
    } finally { await datasets.updateMeta(lib, { source: (meta && meta.source) || null }); }
    // The libraries on the net open in a tab of their own on a click; the app fetches nothing. Läs in bibliotek goes to Inhämta.
    const realOpen = window.open; const opened = []; let fetched = 0;
    window.open = (url, target, features) => { opened.push([String(url), target, features]); return null; };
    const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => made[0], marked: () => [], add: () => true, onFetch: () => { fetched++; } });
    try {
      const settled = () => new Promise((resolve) => { const tick = () => (panel.state.loading ? setTimeout(tick, 20) : resolve(null)); tick(); });
      await settled();
      const sites = Array.from(panel.el.querySelectorAll('[data-type-library-online-site]')).map((x) => x.getAttribute('data-type-library-online-site'));
      assert.ok(sites.length >= 3 && sites.every((u) => /^https:\/\//.test(String(u))) && sites.some((u) => String(u).includes('bimobject.com')), 'the libraries, BIMobject among them: ' + sites.join());
      assert.equal(opened.length, 0, 'nothing opened unasked');
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-online-site]')).click();
      assert.deepEqual(opened, [[sites[0], '_blank', 'noopener']], 'a click opens the library in a new tab, without an opener');
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-fetch]')).click();
      assert.equal(fetched, 1, 'Läs in bibliotek goes to Inhämta');
    } finally { window.open = realOpen; panel.gallery.destroy(); }
  });

  test('type library: Typer under Modellera takes a type, changes the marked elements\' type and purges after a question', async (assert) => {
    await ready();
    const [own, lib] = made;
    const steps = [];
    // The time of a version is the person's own, another version as it is (G306).
    const { versionText } = D.require('ui/bearbeta/type-library-panel'); assert.deepEqual([versionText('2.1'), versionText('2026-12-20 10:05')], ['2.1', D.require('ui/i18n').formatDateTime(new Date('2026-12-20T10:05:00Z'))]);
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
    await new Promise((r) => setTimeout(r, 50)); await (async () => { for (let i = 0; i < 100 && steps.length < 2; i++) await new Promise((r) => setTimeout(r, 30)); })();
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

  /**
   * A library in millimetres with a layered wall type (13 mm gypsum, 95 mm wool), a door type with a box of its own in a
   * RepresentationMap, and a slab type with neither (F521 a).
   */
  const SHAPED = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('former.ifc','2026-12-05T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLPA',$,'Former',$,$,$,$,(#21),#9);",
    '#8=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCUNITASSIGNMENT((#8));',
    `#2=IFCWALLTYPE('${WALL}',$,'YV-03',$,$,$,$,$,$,.SOLIDWALL.);`,
    "#3=IFCMATERIAL('Gips',$,$);", "#4=IFCMATERIAL('Mineralull',$,$);",
    '#5=IFCMATERIALLAYER(#3,13.,$,$,$,$,$);', '#6=IFCMATERIALLAYER(#4,95.,$,$,$,$,$);', "#7=IFCMATERIALLAYERSET((#5,#6),'YV-03',$);",
    "#10=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLPB',$,$,$,(#2),#7);",
    '#20=IFCAXIS2PLACEMENT3D(#22,$,$);', '#22=IFCCARTESIANPOINT((0.,0.,0.));',
    "#21=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#20,$);",
    "#23=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#21,$,.MODEL_VIEW.,$);",
    '#24=IFCAXIS2PLACEMENT2D(#25,$);', '#25=IFCCARTESIANPOINT((450.,50.));',
    '#26=IFCRECTANGLEPROFILEDEF(.AREA.,$,#24,900.,100.);', '#27=IFCDIRECTION((0.,0.,1.));',
    '#28=IFCEXTRUDEDAREASOLID(#26,#20,#27,2100.);',
    "#29=IFCSHAPEREPRESENTATION(#23,'Body','SweptSolid',(#28));", '#30=IFCREPRESENTATIONMAP(#20,#29);',
    `#31=IFCDOORTYPE('${DOOR}',$,'D-11',$,$,$,(#30),$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);`,
    `#32=IFCSLABTYPE('${ROOF}',$,'T-02',$,$,$,$,$,$,.ROOF.);`,
    "#33=IFCPROJECTLIBRARY('2O2Fr$t4X7Zf8NOew3FLPC',$,'Former',$,$,$,$,$,#9);", "#34=IFCRELDECLARES('2O2Fr$t4X7Zf8NOew3FLPD',$,$,$,#33,(#2,#31,#32));",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';

  test('type library: a type\'s shape is read, made into a picture of its own or of its layers, and the gallery shows the types (F521 a)', async (assert) => {
    await ready();
    const read = await D.require('data/ifc-step').types(new TextEncoder().encode(SHAPED));
    const byName = (n) => read.types.find((x) => x.name === n);
    assert.deepEqual(byName('YV-03').layers, [{ material: 'Gips', thickness: 0.013 }, { material: 'Mineralull', thickness: 0.095 }], 'the layers in metres, outside first');
    assert.deepEqual([byName('D-11').maps, byName('T-02').maps, byName('T-02').layers], [[30], [], []], 'the door\'s map; the slab type has neither');
    assert.deepEqual(read.shape, { schema: 'IFC4', maxId: 34, metres: 0.001, context: 23 }, 'the file\'s facts');
    // The showcase: one proxy per type with a shape, which the 3D engine meshes at the type's size.
    const shapes = D.require('data/type-shapes');
    const kinds = { 'YV-03': 'wall', 'D-11': 'door', 'T-02': 'roof' };
    const show = shapes.build(new TextEncoder().encode(SHAPED), read.types.map((x) => Object.assign({}, x, { kind: kinds[x.name] })), read.shape, ['#336699', '#cc9933']);
    assert.deepEqual(Array.from(show.proxies.keys()).sort(), [DOOR, WALL].sort(), 'the wall and the door, not the slab type');
    assert.ok(show.layered.has(WALL) && !show.layered.has(DOOR), 'the wall by its layers');
    const summary = await D.require('data/ifc-step').summary(show.bytes);
    assert.ok(summary.types.some((x) => x.name === 'IfcBuildingElementProxy' && x.count === 2), 'a valid file with the two proxies: ' + JSON.stringify(summary.types.slice(0, 8)));
    const ifc = D.require('engines/ifc');
    const meshes = await ifc.meshes(show.bytes);
    ifc.release();
    const size = (id) => { const st = meshes.stats.find((x) => x[0] === id); return st ? st[4].map((v, k) => Math.round((v - st[3][k]) * 1000) / 1000).sort((a, b) => a - b) : null; };
    assert.deepEqual(size(show.proxies.get(WALL)), [0.108, 1, 1], 'a metre of the wall with its 108 mm of layers');
    assert.deepEqual(size(show.proxies.get(DOOR)), [0.1, 0.9, 2.1], 'the door as its map draws it');
    // The gallery under Typer: the three types, pictures of the two with a shape, and a tile chooses the type.
    const lib = await importer.run(new File([SHAPED], 'former.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Former');
    made.push(lib.id);
    const own = made[0];
    const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => own, marked: () => [], add: () => true });
    document.body.appendChild(panel.el);
    try {
      const settled = () => new Promise((resolve) => { const tick = () => (panel.state.loading ? setTimeout(tick, 20) : resolve(null)); tick(); });
      await settled();
      const libSelect = /** @type {any} */ (panel.el.querySelector('[data-type-library-lib]'));
      libSelect.value = lib.id; libSelect.dispatchEvent(new Event('change'));
      await settled();
      const wait = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 30000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
      const grid = await wait(() => panel.el.querySelector('[data-type-gallery-count="3"]'), 'the three types');
      await wait(() => grid.hasAttribute('data-type-gallery-drawn') || grid.hasAttribute('data-type-gallery-error'), 'the pictures');
      if (grid.hasAttribute('data-type-gallery-drawn')) {
        assert.equal(grid.querySelectorAll('[data-type-gallery-thumb]').length, 2, 'a picture of the wall and of the door');
        assert.ok(String(/** @type {any} */ (grid.querySelector(`[data-type-gallery-item="${WALL}"] img`)).src).startsWith('data:image/png'), 'a PNG');
      }
      /** @type {HTMLElement} */ (grid.querySelector(`[data-type-gallery-item="${DOOR}"]`)).click();
      assert.equal(panel.state.type, DOOR, 'a tile chooses the type');
      assert.equal(/** @type {any} */ (panel.el.querySelector('[data-type-library-type]')).value, DOOR, 'and the list shows it');
      await wait(() => panel.el.querySelector(`[data-type-gallery-shown="${DOOR}"]`) || panel.el.querySelector('[data-type-gallery-error]'), 'the door in the live view');
      /** @type {HTMLElement} */ (panel.el.querySelector(`[data-type-gallery-item="${ROOF}"]`)).click();
      await wait(() => panel.el.querySelector('[data-type-gallery-noshape]'), 'no shape for the slab type');
    } finally {
      panel.gallery.destroy();
      panel.el.remove();
    }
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

  test('type library P-2640: an update from the library is told before it is a step, with the parts and the types that follow or stay, and cancelled it is none', async (assert) => {
    await ready(); await D.ensure(['bearbeta']); const { t } = D.require('ui/i18n'); const update = D.require('ui/bearbeta/type-update'); const until = async (/** @type {() => any} */ f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); return f(); };
    const facts = { type: { id: WALL, name: 'Skylt' }, elements: 3, differs: ['shape', 'parts'], compared: true, occurrences: 3, follow: 3, moved: ['Tavla'], retyped: [], removed: ['Fundament'], added: ['Lampa'], kept: [{ name: 'Tavla', why: 'place' }], untied: [],
      types: { new: ['Lampa'], updated: [{ type: { name: 'Stolpe' }, differs: ['shape'], elements: 1 }], kept: [{ id: DOOR, name: 'Bult', differs: ['material'] }] } };
    const words = (/** @type {any} */ got, pending = false) => { const box = document.createElement('div'); document.body.append(box); box.append(...update.told(got, pending)); const text = String(box.textContent); box.remove(); return text; };
    const said = words(facts, true); for (const x of [t('model.types.ask.count', { n: 3 }), t('model.types.differs.shape') + ', ' + t('model.types.differs.parts'), t('object.follow.why.place'), t('model.types.ask.updated.row', { name: 'Stolpe', what: t('model.types.differs.shape'), n: 1 }),
      t('model.types.ask.kept.row', { name: 'Bult', what: t('model.types.differs.material') }), t('object.follow.pending')]) assert.ok(said.includes(x), x + ' in ' + said);
    const none = { type: { name: 'V' }, elements: 1, differs: [], compared: true, types: { new: [], updated: [], kept: [] } }; assert.ok(words(none).includes(t('model.types.ask.same')), 'as it is already');
    const other = words(Object.assign({}, none, { compared: false })); assert.ok(other.includes(t('model.types.ask.units')) && !other.includes(t('model.types.ask.same')), 'in other units it is not said to be the same');
    // The panel: the question first, and the step only when it is wanted.
    const taken = await importer.run(new File([TAKEN], 'hus-2.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Huset som frågar'); made.push(taken.id);
    const steps = /** @type {any[]} */ ([]); const asked = /** @type {any[]} */ ([]); let may = false;
    const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => taken.id, marked: () => [], add: (tool, args) => { steps.push([tool, args]); return true; }, ask: async (type, library) => { asked.push([type.guid, library]); return may; } });
    await until(() => !panel.state.loading); const press = () => /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-stale-update]')).click();
    press(); await until(() => asked.length === 1); await new Promise((r) => setTimeout(r, 50)); assert.deepEqual([asked, steps], [[[WALL, made[1]]], []], 'asked, and not wanted: no step');
    may = true; press(); await until(() => steps.length); assert.deepEqual(steps, [['update_type', { id: WALL, library: made[1] }]]);
    // The dialog names the type and the library, and nothing can be updated until it is known.
    let give = /** @type {any} */ (null); const answer = update.ask({ name: 'Skylt', library: 'Vägtyper', pending: false, read: () => new Promise((r) => { give = r; }) }); const go = () => /** @type {any} */ (document.querySelector('dialog [data-type-follow-go]')); await until(go);
    assert.ok(go().disabled !== false && String(go().closest('dialog').textContent).includes(t('model.types.ask.title', { name: 'Skylt', library: 'Vägtyper' })), 'not yet'); give(facts); await until(() => go().disabled === false);
    go().click(); assert.equal(await answer, true);
    // What the core is to write of a library's terms comes from whom the dataset credits.
    await datasets.updateMeta(made[1], { source: { attribution: 'Provbolaget', license: 'CC BY 4.0' } }); const [given] = await D.require('data/type-library').forChanges([{ tool: 'append_type', library: made[1], type: WALL }]);
    assert.equal(given.terms, 'Provbolaget, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/');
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
    assert.equal(writeTools.call(cs, 'mirror_elements', { ids: [12], start: [3, 0], end: [3, 5] }).description, t('ai.change.mirror_elements', { ids: '12', x1: '3', y1: '0', x2: '3', y2: '5' }).replace(/, (?=\d+\))/g, D.require('ui/i18n').formatNumber(1.5).charAt(1) === ',' ? '; ' : ', '));
    assert.ok(/same point/.test(writeTools.call(cs, 'mirror_elements', { ids: [12], start: [3, 0], end: [3, 0] }).error));
    assert.equal(cs.refs, 3);
    writeTools.call(cs, 'manage_changeset', { action: 'remove_last' });
    writeTools.call(cs, 'manage_changeset', { action: 'remove_last' });
    writeTools.call(cs, 'manage_changeset', { action: 'remove_last' });
    assert.equal(cs.refs, 1, 'the copy\'s two refs go with it');
  });

  /** A Dataregium server with a project library of types (SA-346): the list, its types and its file (SHAPED). */
  const SRV = 'dataspatium-asset://tests/type-library-srv';
  const SRV_PROJECT = '7c1d2e3f-1111-4222-8333-444455556666';
  const SRV_LIB = '8d2e3f40-1111-4222-8333-444455556666';
  const SRV_ORG = '9e3f4051-1111-4222-8333-444455556666';
  const SRV_BAD = '9e3f4052-1111-4222-8333-444455556666';
  const SRV_AWAY = '9e3f4053-1111-4222-8333-444455556666';
  const SRV_ASSET = '9e3f4054-1111-4222-8333-444455556666';
  /** A binary glTF of one unit cube, as the server draws a type's picture (SA-362). */
  function cubeGlb() {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
    const indices = new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]);
    const bin = new Uint8Array(positions.byteLength + indices.byteLength);
    bin.set(new Uint8Array(positions.buffer), 0); bin.set(new Uint8Array(indices.buffer), positions.byteLength);
    const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: WALL, mesh: 0, extras: { class: 'IfcWallType', step: 1 } }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1] } }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }], buffers: [{ byteLength: bin.byteLength }] };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
    const pad = (n) => (4 - (n % 4)) % 4;
    const jsonLen = jsonBytes.length + pad(jsonBytes.length); const binLen = bin.length + pad(bin.length);
    const out = new Uint8Array(12 + 8 + jsonLen + 8 + binLen);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
    dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4E4F534A, true); out.set(jsonBytes, 20); out.fill(0x20, 20 + jsonBytes.length, 20 + jsonLen);
    dv.setUint32(20 + jsonLen, binLen, true); dv.setUint32(24 + jsonLen, 0x004E4942, true); out.set(bin, 28 + jsonLen);
    return out;
  }
  const srvSums = { shaped: '' };
  const srvAsked = [];
  const srvJson = (data, status) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, status ? { status } : {});
  D.net.virtual('tests/type-library-srv/', (url) => {
    const rest = url.startsWith(SRV) ? url.slice(SRV.length) : new URL(url).pathname;
    const path = rest.split('?')[0] || '/';
    srvAsked.push(rest);
    if (path === '/.well-known/dataregium') return Promise.resolve(srvJson({ server: { name: 'Dataregium OpenCDE server', version: '0.5.0' }, apis: { foundation: '1.0', documents: '1.0' }, scopes: ['documents'],
      extensions: { containers: { enabled: true, parts: ['list', 'type_libraries'], type_libraries_url: '/documents/1.0/projects/{project_id}/type-libraries' } }, limits: {}, links: {} }));
    if (path === '/foundation/versions') return Promise.resolve(srvJson({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(srvJson({ oauth2_auth_url: SRV + '/a', oauth2_token_url: SRV + '/t', oauth2_pkce_required: true }));
    if (path === '/t') return Promise.resolve(srvJson({ access_token: 'srv-tok', refresh_token: 'srv-r', expires_in: 3600, token_type: 'bearer' }));
    const base = `/documents/1.0/projects/${SRV_PROJECT}/type-libraries`;
    const lib = { id: SRV_LIB, level: 'project', name: 'Projektets typer', version: 4, types: 2, updated_at: '2026-12-06T08:00:00Z', document_id: 'doc-typer', team_id: null, container_id: null };
    // Libraries uploaded to the organisation (Dataregium since its libraries on every level): their file at their own address.
    const org = { id: SRV_ORG, level: 'organisation', name: 'Organisationens typer', version: 2, types: 2, organisation_id: 'org-1', document_id: null,
      file: { file_name: 'org.ifc', size_in_bytes: SHAPED.length, sha256: srvSums.shaped }, links: { file: `${SRV}${base}/${SRV_ORG}/file` } };
    const bad = Object.assign({}, org, { id: SRV_BAD, name: 'Ändrad', file: Object.assign({}, org.file, { sha256: '0'.repeat(64) }), links: { file: `${SRV}${base}/${SRV_BAD}/file` } });
    const away = Object.assign({}, org, { id: SRV_AWAY, name: 'Bort', links: { file: 'https://elsewhere.invalid/lib.ifc' } });
    // A library of the asset the project is linked to (SA-371), between the project's and the organisation's.
    const asset = Object.assign({}, org, { id: SRV_ASSET, level: 'asset', name: 'Objektets typer', asset_id: 'asset-1', links: { file: `${SRV}${base}/${SRV_ASSET}/file` } });
    if (path === base) return Promise.resolve(srvJson({ items: [lib, org, bad, away, asset] }));
    // The server's picture of the wall type (SA-362); the door type has none.
    if (path === `${base}/${SRV_LIB}/types/${WALL}/preview.glb`) return Promise.resolve({ kind: 'binary', data: cubeGlb() });
    if (path === `${base}/${SRV_ORG}/file` || path === `${base}/${SRV_BAD}/file`) return Promise.resolve({ kind: 'text', data: SHAPED });
    if (path === `${base}/${SRV_LIB}/types`) return Promise.resolve(srvJson(Object.assign({}, lib, { items: [{ guid: WALL, preview: { gltf_url: `${SRV}${base}/${SRV_LIB}/types/${WALL}/preview.glb` }, name: 'YV-03', ifc_class: 'IfcWallType', predefined_type: 'SOLIDWALL', description: null }, { guid: DOOR, preview: null, name: 'D-11', ifc_class: 'IfcDoorType', predefined_type: 'DOOR', description: '<b>Ytterdörr</b>' }] })));
    if (path === '/documents/1.0/document-versions') return Promise.resolve(srvJson({ versions: [{ document_id: 'doc-typer', version_index: 4, version_number: '4', title: 'Typer', file_description: { name: 'typer.ifc', size_in_bytes: SHAPED.length }, links: { document_version_download: { url: SRV + '/documents/1.0/documents/doc-typer/versions/4/download' } } }] }));
    if (path === '/documents/1.0/documents/doc-typer/versions/4/download') return Promise.resolve({ kind: 'text', data: SHAPED });
    return Promise.resolve(srvJson({ message: 'Not Found' }, 404));
  });

  test('type library: a model from a Dataregium server lists the libraries its file reaches there, their types from the list, and a library\'s file for the pictures and the preview (SA-346)', async (assert) => {
    await ready();
    const opencde = D.require('api/families/opencde');
    const library = D.require('data/type-library');
    const connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: SRV, clientId: 'dm-test-type-library', clientSecret: '' })).connector;
    const own = made[0];
    const meta = await datasets.get(own);
    const askedAtStart = srvAsked.length;
    try {
      assert.equal(await library.serverLibraries(own), null, 'a model of the workspace has no server');
      await datasets.updateMeta(own, { source: Object.assign({}, (meta && meta.source) || {}, { cde: { connectorId: connector.id, projectId: SRV_PROJECT, documentId: 'doc-hus' } }) });
      assert.equal(await library.serverLibraries(own), null, 'nothing is asked before the user has signed in');
      assert.equal(srvAsked.length, askedAtStart, 'not a request');
      await opencde.login(connector, { popup: (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=c&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
      // The panel: the button appears for a model from the server, and its click lists the libraries.
      const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => own, marked: () => [], add: () => true });
      document.body.appendChild(panel.el);
      try {
        const settled = () => new Promise((resolve) => { const tick = () => (panel.state.loading || panel.state.serverBusy ? setTimeout(tick, 20) : resolve(null)); tick(); });
        await settled();
        const before = srvAsked.filter((x) => x.includes('type-libraries')).length;
        assert.equal(before, 0, 'the panel asks the server nothing by itself');
        /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-server]')).click();
        await settled();
        assert.ok(srvAsked.some((x) => x.includes(`/type-libraries?container_id=doc-hus`)), 'the libraries the model\'s file reaches: ' + srvAsked.join(' '));
        const option = Array.from(panel.el.querySelectorAll('[data-type-library-lib] option, [data-type-library-lib]')).length;
        assert.ok(option > 0 && panel.state.libs.some((x) => x.id === SRV_LIB && x.server && x.level === 'project'), 'the server\'s library in the list with its level');
        assert.ok(!panel.el.querySelector('[data-type-library-server]'), 'the button goes once they are listed');
        const assetOption = Array.from(panel.el.querySelectorAll('[data-type-library-lib] option')).find((o) => /** @type {any} */ (o).value === SRV_ASSET);
        assert.ok(assetOption && assetOption.textContent.includes(D.t('model.types.server.level.asset')), 'the library of the asset named by its level: ' + (assetOption && assetOption.textContent));
      } finally { panel.gallery.destroy(); panel.el.remove(); }
      // Its types from the server's list, without its file; then the file for the pictures and for the wheel.
      const downloads = () => srvAsked.filter((x) => x.includes('/download')).length;
      const types = await library.typesOf(SRV_LIB);
      assert.deepEqual(types.map((x) => [x.guid, x.name, x.kind]), [[DOOR, 'D-11', 'door'], [WALL, 'YV-03', 'wall']], 'the types with their kinds');
      assert.equal(types.find((x) => x.guid === DOOR).description, '<b>Ytterdörr</b>', 'the texts as they are, data to escape');
      assert.equal(downloads(), 0, 'the list needs no file');
      const show = await D.require('data/type-shapes').showcase(SRV_LIB, ['#336699', '#cc9933']);
      assert.ok(show && show.proxies.has(WALL) && show.proxies.has(DOOR), 'the pictures from the library\'s file');
      // The server's own picture of a type (SA-362): binary glTF from the address the list gave, once a session; none for the door.
      const pictures = () => srvAsked.filter((x) => x.endsWith('/preview.glb')).length;
      const cube = await library.previewOf(SRV_LIB, WALL);
      assert.ok(cube && new TextDecoder().decode(cube.subarray(0, 4)) === 'glTF', 'the wall type as glTF');
      assert.equal(await library.previewOf(SRV_LIB, DOOR), null, 'the door type has none, and its file draws it');
      await library.previewOf(SRV_LIB, WALL);
      assert.equal(pictures(), 1, 'fetched once a session');
      const gallery = D.require('ui/bearbeta/type-gallery').create({ onSelect: () => {} });
      document.body.appendChild(gallery.el);
      try {
        await gallery.show(SRV_LIB, types, WALL);
        const live = /** @type {HTMLElement} */ (gallery.el.querySelector('[data-type-gallery-view]'));
        assert.equal(getComputedStyle(live).position, 'relative', 'the picture stays in its own box, not at the top of the panel');
        if (live && live.hasAttribute('data-type-gallery-shown')) assert.ok(live.hasAttribute('data-type-gallery-glb') && live.getAttribute('data-type-gallery-shown') === WALL, 'the wall drawn from the server\'s picture');
        else assert.ok(gallery.el.querySelector('[data-type-gallery-error]'), 'without WebGL it says so');
        assert.equal(gallery.state.glb, true, 'the gallery takes the server\'s pictures');
        assert.equal(downloads(), 1, 'the file only once, for the door');
      } finally { gallery.destroy(); gallery.el.remove(); }
      const given = await library.forChanges([{ tool: 'append_type', library: SRV_LIB, type: WALL }]);
      assert.ok(given.length === 1 && given[0].key === SRV_LIB && given[0].name === 'Projektets typer' && given[0].version === '4', 'the library goes to the wheel by its server\'s id');
      assert.equal(new TextDecoder().decode(given[0].bytes.subarray(0, 12)), 'ISO-10303-21', 'as its IFC file');
      assert.equal(downloads(), 1, 'its file fetched once a session');
      // An uploaded library's file comes from its own address on the same server, checked against the server's checksum.
      srvSums.shaped = await D.require('platform/components').sha256Hex(new TextEncoder().encode(SHAPED));
      await library.serverLibraries(own);
      const fileAsked = () => srvAsked.filter((x) => x.endsWith('/file')).length;
      const fromOrg = await library.forChanges([{ tool: 'append_type', library: SRV_ORG, type: WALL }]);
      assert.ok(fromOrg.length === 1 && fromOrg[0].name === 'Organisationens typer' && new TextDecoder().decode(fromOrg[0].bytes.subarray(0, 12)) === 'ISO-10303-21', 'the organisation\'s library as its file');
      assert.ok(srvAsked.includes(`/documents/1.0/projects/${SRV_PROJECT}/type-libraries/${SRV_ORG}/file`) && fileAsked() === 1 && downloads() === 1, 'from its own address, not a document: ' + srvAsked.slice(-3).join(' '));
      const listedNow = await opencde.typeLibraries(connector, SRV_PROJECT, 'doc-hus');
      const entry = (id) => listedNow.find((x) => x.id === id);
      assert.deepEqual(await library.forChanges([{ tool: 'append_type', library: SRV_BAD, type: WALL }]), [], 'a file that does not match the checksum goes to no change set');
      let refused = await opencde.typeLibraryFile(connector, entry(SRV_BAD)).then(() => null, (e) => String(e && e.message || e));
      assert.equal(refused, D.t('model.types.server.checksum', { name: 'Ändrad' }), 'and says why');
      const asked = srvAsked.length;
      assert.deepEqual(await library.forChanges([{ tool: 'append_type', library: SRV_AWAY, type: WALL }]), [], 'nor one on another host');
      refused = await opencde.typeLibraryFile(connector, entry(SRV_AWAY)).then(() => null, (e) => String(e && e.message || e));
      assert.ok(refused === D.t('model.types.server.elsewhere') && srvAsked.length === asked, 'another host is never asked with the token: ' + refused + ' ' + srvAsked.slice(asked).join(' '));
      // The AI's tool lists the server's library beside the workspace's.
      const listed = await D.require('ai/model-tools').call(own, 'list_type_libraries', {});
      assert.ok(listed.libraries.some((x) => x.library === SRV_LIB && x.server === true && x.level === 'project'), 'the AI sees it: ' + JSON.stringify(listed));
      const one = await D.require('ai/model-tools').call(own, 'list_type_libraries', { library: SRV_LIB });
      assert.ok(one.types && one.types.some((x) => x.guid === WALL), 'and its types');
      // With Python, the preview takes the server library's type from its IFC file.
      const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
      if (wantReal() || await D.require('engines/python/catalog').cachedRuntime()) {
        const writeTools = D.require('ai/write-tools');
        const cs = writeTools.create(own);
        assert.ok(writeTools.call(cs, 'append_type', { library: SRV_LIB, type: WALL }).ok);
        const res = await D.require('data/ifc-ops').previewChangeset(own, writeTools.toWheel(cs));
        const text = new TextDecoder().decode(res.bytes);
        assert.ok(new RegExp(`IFCWALLTYPE\\('${WALL}'`).test(text) && text.includes('Projektets typer'), 'the type with its GlobalId and its origin');
      }
    } finally {
      await datasets.updateMeta(own, { source: (meta && meta.source) || null });
      await opencde.logout(connector).catch(() => {});
      await D.require('api/connectors').remove(connector.id).catch(() => {});
    }
  }, 600000);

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

  test('type library P-2640: with Python, a type made of parts comes from a library with its parts and its terms, and follows the library when it has changed', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops'); const step = D.require('data/ifc-step'); const ids = /** @type {string[]} */ ([]);
    const create = async (/** @type {string} */ name) => { const id = (await D.require('data/ifc-new').create({ name, schema: 'IFC4X3_ADD2', project: 'Prov', site: 'Tomt', building: 'Hus', storey: 'Plan 1' })).dataset.id; ids.push(id); return id; };
    const fileOf = async (/** @type {string} */ id) => new Uint8Array((await D.require('data/model').original(id)).bytes);
    const text = async (/** @type {string} */ id) => new TextDecoder().decode(await fileOf(id)); const typesOf = async (/** @type {string} */ id) => (await step.types(await fileOf(id))).types;
    /** Lays steps on a model and applies them as one change. @param {string} id @param {(lay: (tool: string, args: any) => string) => void} say */
    const change = async (id, say) => { const cs = w.create(id + ids.length + Math.random()); say((tool, args) => { const r = w.call(cs, tool, args, { by: 'hand' }); assert.ok(r.ok, tool + ': ' + JSON.stringify(r)); return cs.ops[cs.ops.length - 1].ref; });
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); };
    const box = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {number} */ z, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ height) => ({ storey: 'Plan 1', ifc_class: cls, name, at, z, rotation: 0, type: null, shape: { profile: 'rectangle', x, y, depth: height } });
    try {
      const lib = await create('Skyltbibliotek'); const model = await create('Gatan');
      await change(lib, (lay) => { const parts = [lay('create_element', box('IfcMember', 'Stolpe', [2, 2], 0, 0.08, 0.08, 3)), lay('create_element', box('IfcPlate', 'Tavla', [2, 2.05], 2.3, 0.6, 0.01, 0.6))]; lay('define_type_from_element', { id: lay('create_assembly', { ids: parts, name: 'Skylt' }), name: 'Skylt A' }); });
      await datasets.updateMeta(lib, { source: { attribution: 'Provbolaget', license: 'CC BY 4.0' } }); const guid = (await typesOf(lib)).find((/** @type {any} */ x) => x.name === 'Skylt A').guid;
      await change(model, (lay) => { const ref = lay('append_type', { library: lib, type: guid }); for (const x of [5, 8]) lay('create_element', { storey: 'Plan 1', ifc_class: 'IfcElementAssembly', name: 'Skylt', type: ref, at: [x, 5], z: 0, rotation: 0, shape: null }); });
      const here = await typesOf(model); const mine = here.find((/** @type {any} */ x) => x.guid === guid); assert.ok(mine && mine.parts === 2 && here.some((/** @type {any} */ x) => x.name === 'Tavla'), 'with its parts and their types: ' + JSON.stringify(here.map((/** @type {any} */ x) => [x.name, x.parts])));
      assert.ok(/IFCLIBRARYINFORMATION\([^;]*Provbolaget, CC BY 4\.0, https:/.test(await text(model)), 'and the library\'s terms');
      const same = await ops.libraryUpdateOf(model, guid, lib, []); assert.deepEqual([same.elements, same.differs, same.refused], [2, [], undefined], JSON.stringify(same));
      // The library's board goes lower and a base is new.
      const sign = (await D.require('data/model').rowsOf(lib, "select id, namn from data where namn in ('Skylt', 'Tavla')")); const idOf = (/** @type {string} */ n) => Number(sign.find((/** @type {any} */ r) => r.namn === n).id);
      await change(lib, (lay) => { lay('transform_elements', { ids: [idOf('Tavla')], dx: 0, dy: 0, dz: -0.5 }); lay('update_type_from_element', { id: idOf('Skylt') }); });
      const facts = await ops.libraryUpdateOf(model, guid, lib, []); assert.ok(facts.elements === 2 && facts.follow === 2 && facts.compared && facts.differs.join() === 'parts' && facts.moved.join() === 'Tavla', JSON.stringify(facts));
      const said = document.createElement('div'); document.body.append(said); said.append(...D.require('ui/bearbeta/type-update').told(facts, false)); assert.ok(String(said.textContent).includes(D.require('ui/i18n').t('model.types.differs.parts')), String(said.textContent)); said.remove();
      await change(model, (lay) => { lay('update_type', { id: guid, library: lib }); });
      assert.deepEqual((await ops.libraryUpdateOf(model, guid, lib, [])).differs, [], 'as the library now');
      return 'ok';
    } finally { for (const id of ids) await datasets.remove(id); }
  }, 900000);

  test('type library: cleanup', async () => { for (const id of made) await datasets.remove(id); });
})();
