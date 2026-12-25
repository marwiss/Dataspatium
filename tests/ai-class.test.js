// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of change_class, define_pset_template and set_attributes (ifc-model-ops core 1.30.0, catalogue 1.26.0): ai/write-tools
 * checks each as the core does and describes it in Swedish and English; with the real Pyodide (`?python=1` or cached components)
 * the wheel makes a proxy a door keeping both its GlobalId and its STEP id (the core's own reclass, checked here on the app's
 * IfcOpenShell; the app's integrity check then names the door outside an opening), refuses a wall whose type types other walls, defines a property set template that set_properties checks a set
 * against and relates it to by an IfcRelDefinesByTemplate, and writes Description and ObjectType per object; Ändra then reads the
 * element's own PredefinedType and ObjectType, and the class search on a class's name gives all its values. Since core 1.31.0
 * (catalogue 1.27.0) also create_assembly, remove_assembly, array_elements and create_opening's depth (a recess): checked,
 * numbered and described here, and with the real Pyodide made into an IfcElementAssembly with its type, a row of copies in it,
 * a dissolved assembly and an IfcOpeningElement RECESS. Since core 1.32.0 (catalogue 1.28.0) also create_coverings: checked,
 * numbered and described here, and with the real Pyodide a room's flooring and ceiling and a wall's cladding, which deleting the
 * room and the wall take with them. Since core 1.33.0 (catalogue 1.29.0) also create_slab_opening, define_type_from_element,
 * create_separation_line, copy_elements' turn and create_coverings on slabs and between two levels: checked, numbered and described
 * here, and with the real Pyodide a stairwell through a slab with insulation under it, a type made of a column that a turned copy
 * shares, and a room separation line that divides a room in two, whose spaces reach the walls' inner faces (B-145). Since core
 * 1.34.0 (catalogue 1.30.0) also create_terrain, cut_terrain, create_building with create_storeys_and_grid's building,
 * create_existing_building and create_property_line: checked, numbered and described here, and with the real Pyodide the ground
 * cut under a footprint, a second building with a storey of its own named building/storey, a neighbour in a building of its own
 * that deleting its volume takes with it, a shed in the site, and the plot's boundary and building line (B-146). Since core 1.35.0
 * (catalogue 1.31.0) also cut_terrain's slope, margin, within and keep, create_existing_building's roof, mesh and named building,
 * and copy_building: checked, numbered and described here, and with the real Pyodide a pad laid flat with a slope round it within
 * the plot, a neighbour with a gable roof, a garage of a mesh in its building, and a building copied, mirrored. Since core 1.36.0
 * (catalogue 1.32.0) also remove_psets, tidy_owner_history, tidy_relations and set_material's rename and description: checked and
 * described here (tests/ifc-native.test.js applies them with the real Pyodide). Since core 1.37.0 (catalogue 1.33.0) also
 * create_drawing, update_drawing, remove_drawing and set_material_style: checked, rebased, named by GlobalIds and described here
 * (tests/model-sheets.test.js writes the app's drawings with the real Pyodide). Since core 1.38.0 (catalogue 1.34.0) a stair found
 * from its rise, a railing along a stair, a sloping slab and a roof's direction, and since core 1.39.0 (catalogue 1.35.0) set_status,
 * create_phase, assign_phase and remove_phase: checked, rebased, named by GlobalIds and described here. Since core 1.51.0 (catalogue
 * 1.44.0) also set_entity_attributes, each value in its JSON form, the same. Since core 1.52.0 (catalogue 1.45.0) also
 * create_group, create_port, connect_ports, add_to_assembly, create_slab's part_of and create_element's plates, building element
 * parts and fasteners: checked, rebased, named by GlobalIds and described here, and with the real Pyodide a zone of rooms with a zone
 * in it, a distribution system with a part system, two ports connected and a wall added to an assembly. Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, said } = D.require('tests/harness');
  const writeTools = D.require('ai/write-tools');
  const i18n = D.require('ui/i18n');
  const catalog = D.require('engines/python/catalog');
  const { bridge } = D.require('data/python-bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const ifcOps = D.require('data/ifc-ops');
  const fixtures = D.require('tests/fixtures/ifc');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
  const textOf = (res) => (typeof res.bytes === 'string' ? res.bytes : res.bytes ? new TextDecoder().decode(res.bytes) : '');
  const GUID = '2nDt0Hz0f4ExiTVfXjuMKc';
  const TEMPLATE = { name: 'SE-ACME-42_Cleaning', description: 'Cleaning of the rooms', applicable_entity: ['IfcWall'], template_type: null, library: null,
    properties: [{ name: 'CleaningClass', description: null, measure: 'IfcLabel', values: ['A', 'B', 'C'] }, { name: 'VisitsPerWeek', description: 'How often', measure: 'IfcCountMeasure', values: null }] };
  /** A change set with one wall (new-1), so that refs up to new-1 are its own. */
  function withWall(id) {
    const cs = writeTools.create(id);
    writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null });
    writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.5, name: 'V1' });
    return cs;
  }
  const refusedBy = (cs) => (name, args) => { const r = writeTools.call(cs, name, args); return r.ok ? '' : String(r.error); };

  test('ai class: change_class takes ids, an element class, a predefined type in capitals or null, object_type with USERDEFINED and detach only when true (catalogue 1.26.0)', async (assert) => {
    const cs = withWall('class-check');
    const refused = refusedBy(cs);
    assert.ok(writeTools.call(cs, 'change_class', { ids: ['new-1', 12], ifc_class: 'IfcMember', predefined_type: 'brace' }).ok);
    assert.equal(JSON.stringify(cs.ops[2]), JSON.stringify({ tool: 'change_class', ids: ['new-1', 12], ifc_class: 'IfcMember', predefined_type: 'BRACE' }), 'the step as the wheel gets it');
    assert.ok(writeTools.call(cs, 'change_class', { ids: [GUID], ifc_class: 'IfcDoor', predefined_type: null, object_type: ' Port ', detach: true }).ok);
    assert.equal(JSON.stringify(cs.ops[3]), JSON.stringify({ tool: 'change_class', ids: [GUID], ifc_class: 'IfcDoor', predefined_type: null, object_type: 'Port', detach: true }), 'object_type trimmed, detach kept');
    assert.ok(writeTools.call(cs, 'change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'USERDEFINED', object_type: 'Port', detach: false }).ok && !('detach' in cs.ops[4]), 'detach false is left out');
    assert.ok(refused('change_class', { ids: [12] }).includes('ifc_class is required'), 'without a class');
    assert.ok(refused('change_class', { ids: [], ifc_class: 'IfcDoor' }).includes('ids'), 'without elements');
    assert.ok(refused('change_class', { ids: Array.from({ length: 501 }, (_, i) => i + 1), ifc_class: 'IfcDoor' }).includes('at most 500'), 'more than max_ids');
    for (const cls of ['Door', 'IfcDoor2', 'Ifc Door']) assert.ok(refused('change_class', { ids: [12], ifc_class: cls }).includes('as IFC spells it'), cls);
    for (const cls of ['IfcSpace', 'IfcBuildingStorey', 'IfcOpeningElement', 'IfcSpaceType']) assert.ok(refused('change_class', { ids: [12], ifc_class: cls }).includes('building element'), cls);
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'GATE-1' }).includes('predefined_type'), 'a predefined type of other signs');
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'GATE', object_type: 'Port' }).includes('USERDEFINED'), 'object_type with another predefined type');
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'USERDEFINED' }).includes('needs object_type'), 'USERDEFINED without its name');
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', detach: 'yes' }).includes('detach must be'), 'detach not a boolean');
    assert.ok(refused('change_class', { ids: ['new-7'], ifc_class: 'IfcDoor' }).includes('not a ref'), 'a ref not made');
    const typed = withWall('class-type'); assert.ok(writeTools.call(typed, 'change_class', { ids: [12], ifc_class: 'IfcDoorType' }).ok, 'a type takes a class too (catalogue 1.119.0)');
    assert.equal(cs.ops.length, 5, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: define_pset_template keeps every field, refuses Pset_ and Qto_, repeated or long names, values off IfcLabel, and gives the naming advice (catalogue 1.26.0)', async (assert) => {
    const cs = writeTools.create('template-check');
    const refused = refusedBy(cs);
    const ok = writeTools.call(cs, 'define_pset_template', JSON.parse(JSON.stringify(TEMPLATE)));
    assert.ok(ok.ok && !ok.ref && !ok.note, JSON.stringify(ok));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[0]), JSON.stringify(Object.assign({ tool: 'define_pset_template' }, TEMPLATE)), 'the step as the wheel gets it');
    const bare = writeTools.call(cs, 'define_pset_template', { name: ' SE-ACME-42_Room ', properties: [{ name: 'Finish' }], template_type: 'pset_occurrencedriven', applicable_entity: ['IfcDoor/gate'] });
    assert.ok(bare.ok, JSON.stringify(bare));
    assert.equal(JSON.stringify(cs.ops[1]), JSON.stringify({ tool: 'define_pset_template', name: 'SE-ACME-42_Room', description: null, applicable_entity: ['IfcDoor/GATE'], template_type: 'PSET_OCCURRENCEDRIVEN', library: null,
      properties: [{ name: 'Finish', description: null, measure: null, values: null }] }), 'nulls for what is not given, capitals for the enumerations');
    const advice = writeTools.call(cs, 'define_pset_template', { name: 'Städning', properties: [{ name: 'städklass' }] });
    assert.ok(advice.ok && String(advice.note).includes('country-origin-project_Name') && String(advice.note).includes('PascalCase'), 'advice, not a refusal: ' + JSON.stringify(advice));
    const prop = (p) => ({ name: 'SE-ACME-42_X', properties: [p] });
    for (const [args, words] of [[{ properties: [{ name: 'A' }] }, 'name is required'], [{ name: 'Pset_Cleaning', properties: [{ name: 'A' }] }, 'buildingSMART'],
      [{ name: 'qto_Cleaning', properties: [{ name: 'A' }] }, 'buildingSMART'], [{ name: 'x'.repeat(201), properties: [{ name: 'A' }] }, 'at most 200'],
      [{ name: 'SE-ACME-42_X', properties: [] }, 'properties is a list of 1 to 100'], [{ name: 'SE-ACME-42_X', properties: Array.from({ length: 101 }, (_, i) => ({ name: 'P' + i })) }, 'properties is a list of 1 to 100'],
      [{ name: 'SE-ACME-42_X', properties: [{ name: 'A' }, { name: 'a' }] }, 'property 2 needs a name'], [prop({ name: ' ' }), 'property 1 needs a name'],
      [prop({ name: 'A', unit: 'm' }), 'property 1 is an object'], [prop({ name: 'A', measure: 'Length' }), 'measure is an IFC measure'],
      [prop({ name: 'A', measure: 'IfcInteger', values: ['1'] }), 'a list of values is of IfcLabel'], [prop({ name: 'A', values: [] }), 'values is a list'],
      [prop({ name: 'A', values: ['x', 'X'] }), 'each once'], [prop({ name: 'A', values: Array.from({ length: 101 }, (_, i) => 'v' + i) }), 'values is a list of 1 to 100'],
      [prop({ name: 'A', description: 7 }), 'description is a text'], [Object.assign(prop({ name: 'A' }), { template_type: 'PSET_PERFORMANCEDRIVEN' }), 'template_type must be'],
      [Object.assign(prop({ name: 'A' }), { applicable_entity: [] }), 'applicable_entity is a list'], [Object.assign(prop({ name: 'A' }), { applicable_entity: ['Space'] }), 'applicable_entity 1 is a class'],
      [Object.assign(prop({ name: 'A' }), { applicable_entity: 'IfcSpace' }), 'applicable_entity is a list']]) {
      const out = writeTools.call(cs, 'define_pset_template', args);
      assert.ok(out.error && out.error.includes(words), `${words}: ${JSON.stringify(out)}`);
    }
    assert.equal(cs.ops.length, 3, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: set_attributes keeps each item\'s fields, null included, cuts nothing and refuses what the core would (catalogue 1.26.0)', async (assert) => {
    const cs = withWall('attributes-check');
    const refused = refusedBy(cs);
    const items = [{ id: 'new-1', description: ' Steel column, painted ', tag: 'C-01' }, { id: GUID, object_type: null, long_name: '' }, { id: '17', name: '101' }];
    assert.ok(writeTools.call(cs, 'set_attributes', { items }).ok);
    assert.equal(JSON.stringify(cs.ops[2]), JSON.stringify({ tool: 'set_attributes', items: [{ id: 'new-1', description: 'Steel column, painted', tag: 'C-01' }, { id: GUID, long_name: '', object_type: null }, { id: 17, name: '101' }] }),
      'texts trimmed, "" and null kept, an id as a number');
    assert.ok(writeTools.call(cs, 'set_attributes', { items: [{ id: 12, name: 'x'.repeat(255) }] }).ok, '255 characters');
    for (const [args, words] of [[{}, 'items must be a list'], [{ items: [] }, 'items must be a list'], [{ items: Array.from({ length: 501 }, (_, i) => ({ id: i + 1, name: 'n' })) }, 'at most 500 items'],
      [{ items: [{ id: 12, name: 'x'.repeat(256) }] }, 'at most 255'], [{ items: [{ id: 12, tag: 5 }] }, 'item 1: tag is a text'], [{ items: [{ id: 12, name: 'A' }, { id: 13 }] }, 'item 2 gives no attribute'],
      [{ items: [{ id: 12, object_type: null }] }, 'item 1 gives no attribute'], [{ items: [{ id: 12, Name: 'A' }] }, 'only id, name'], [{ items: [{ id: 12, is_external: true }] }, 'set_properties'],
      [{ items: [{ name: 'A' }] }, 'items must hold'], [{ items: [{ id: 'new-9', name: 'A' }] }, 'not a ref'], [{ items: ['x'] }, 'item 1 is an object']]) {
      const out = writeTools.call(cs, 'set_attributes', args);
      assert.ok(out.error && out.error.includes(words), `${words}: ${JSON.stringify(out)}`);
    }
    assert.equal(cs.ops.length, 4, 'nothing refused was added');
    // Python's dm_changeset counts its refs from its own first step; rebase shifts the items' ids, and withGuids names them by GlobalId.
    assert.equal(JSON.stringify(writeTools.rebase({ items: [{ id: 'new-1', name: 'A' }, { id: 12, tag: 'T' }] }, 3).items), JSON.stringify([{ id: 'new-4', name: 'A' }, { id: 12, tag: 'T' }]));
    const named = writeTools.withGuids(writeTools.toWheel(cs), (id) => (id === 17 ? '3Ax9uWVqb0cOdn1mH3x6Zn' : null));
    assert.equal(named[2].items[2].id, '3Ax9uWVqb0cOdn1mH3x6Zn', 'the STEP id swapped for its GlobalId');
    assert.equal(named[2].items[0].id, 'new-1', 'a ref stays');
    return 'ok';
  });

  test('ai class: the three steps are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('class-languages');
    assert.ok(writeTools.call(cs, 'change_class', { ids: ['new-1', 12], ifc_class: 'IfcMember', predefined_type: 'BRACE' }).ok);
    assert.ok(writeTools.call(cs, 'change_class', { ids: [GUID], ifc_class: 'IfcDoor', object_type: 'Port', detach: true }).ok);
    assert.ok(writeTools.call(cs, 'define_pset_template', JSON.parse(JSON.stringify(TEMPLATE))).ok);
    assert.ok(writeTools.call(cs, 'define_pset_template', { name: 'SE-ACME-42_Room', properties: [{ name: 'Finish' }] }).ok);
    assert.ok(writeTools.call(cs, 'set_attributes', { items: [{ id: 'new-1', description: 'Brace', object_type: null, tag: '' }, { id: 12, long_name: 'Kök' }] }).ok);
    assert.ok(writeTools.call(cs, 'set_attributes', { items: [{ id: 12, name: '101' }] }).ok);
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(2).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        assert.ok(lines[0].includes('new-1, 12') && lines[0].includes('IfcMember BRACE'), code + ': ' + lines[0]);
        assert.ok(lines[1].includes(GUID) && lines[1].includes('IfcDoor (Port)') && lines[1] !== lines[0], code + ': ' + lines[1]);
        assert.ok(lines[2].includes('SE-ACME-42_Cleaning') && lines[2].includes('IfcWall') && lines[2].includes('CleaningClass (IfcLabel: A/B/C)') && lines[2].includes('VisitsPerWeek (IfcCountMeasure)'), code + ': ' + lines[2]);
        assert.ok(lines[3].includes('IfcObject') && lines[3].includes('Finish (IfcLabel)'), code + ': ' + lines[3]);
        assert.ok(lines[4].includes('2') && lines[4].includes('new-1 Description = Brace') && lines[4].includes('Tag') && !lines[4].includes('ObjectType') && lines[4].includes('12 LongName = Kök'), code + ': ' + lines[4]);
        assert.ok(lines[5].includes('12 Name = 101'), code + ': ' + lines[5]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python makes a proxy a door keeping its GlobalId and STEP id, refuses a wall whose type types others, and writes a template that set_properties checks a set against, and attributes per object (core 1.30.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2, far: true }), { format: 'model' }, null, 'Klassprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const handle = await datasets.ensureOpen(meta.id);
    const row = async (name) => { const r = await handle.engine.exec(`select id, guid from data where namn = '${name}'`); return r[0].values[0]; };
    const [proxyId, proxyGuid] = await row('Markor');
    const [wallId, wallGuid] = await row('Vägg 1.1');
    assert.ok(Number(proxyId) > 0 && /^[0-9A-Za-z_$]{22}$/.test(String(proxyGuid)), 'the proxy\'s id and GlobalId: ' + proxyId + ' ' + proxyGuid);
    const cs = writeTools.create(meta.id);
    const steps = [['change_class', { ids: [proxyGuid], ifc_class: 'IfcDoor', predefined_type: null, object_type: 'Port' }],
      ['define_pset_template', JSON.parse(JSON.stringify(TEMPLATE))],
      ['set_properties', { ids: [wallGuid], pset: TEMPLATE.name, properties: [{ name: 'CleaningClass', value: 'B' }, { name: 'VisitsPerWeek', value: 3 }] }],
      ['set_attributes', { items: [{ id: wallGuid, description: 'Painted concrete', object_type: 'Outer wall' }, { id: Number(proxyId), tag: 'P-01' }] }]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    // No errors, so the step can be approved; the app's integrity check (python/dataspatium.py _ifc_integrity) warns of the door
    // outside an opening, by the proxy's own STEP id.
    const errors = (res.report.findings || []).filter((f) => f.level === 'error');
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    // The count that the approval goes by counts the errors only, so that the warning never blocks Godkänn.
    assert.equal(Number(res.report.errors) || 0, 0, 'the report counts no errors: ' + res.report.errors);
    const filling = (res.report.findings || []).filter((f) => f.kind === 'integrity' && f.message === 'IfcDoor without an opening');
    assert.equal(JSON.stringify(filling.map((f) => [f.level, f.id])), JSON.stringify([['warning', Number(proxyId)]]), 'a warning of the door outside an opening');
    const text = textOf(res);
    // The key check on the app's IfcOpenShell: the same STEP id and GlobalId, now a door, USERDEFINED with its ObjectType and the tag.
    const door = new RegExp(`^#${proxyId}=IFCDOOR\\('${proxyGuid.replace(/\$/g, '\\$')}',[^;]*'Port'[^;]*'P-01'[^;]*\\.USERDEFINED\\.`, 'm');
    assert.ok(door.test(text), 'the proxy is a door with its STEP id #' + proxyId + ' and GlobalId: ' + (text.match(new RegExp(`^#${proxyId}=[^;]*;`, 'm')) || ['none'])[0]);
    assert.ok(!text.includes(`IFCBUILDINGELEMENTPROXY('${proxyGuid}'`), 'no proxy of that GlobalId left');
    assert.equal(text.split(`'${proxyGuid}'`).length - 1, 1, 'the GlobalId once in the file');
    assert.ok(Array.from(text.matchAll(/=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^;]*;/g)).some((m) => new RegExp(`#${proxyId}[,)]`).test(m[0])), 'still on its storey');
    // The template in the project library, the wall's set related to it, its values as the template gives them.
    const template = text.match(/^#(\d+)=IFCPROPERTYSETTEMPLATE\('[^']+',[^;]*'SE-ACME-42_Cleaning'[^;]*;/m);
    assert.ok(template && template[0].includes('.PSET_TYPEDRIVENOVERRIDE.') && template[0].includes("'IfcWall'"), 'the template: ' + (template ? template[0] : 'none'));
    assert.ok(/=IFCPROJECTLIBRARY\(/.test(text) && new RegExp(`=IFCRELDECLARES\\([^;]*#${template && template[1]}[,)]`).test(text), 'declared in the project library');
    assert.ok(/=IFCSIMPLEPROPERTYTEMPLATE\([^;]*'CleaningClass'[^;]*\.P_ENUMERATEDVALUE\.[^;]*'IFCLABEL'/i.test(text), 'CleaningClass enumerated of IfcLabel');
    const pset = text.match(/^#(\d+)=IFCPROPERTYSET\('[^']+',[^;]*'SE-ACME-42_Cleaning'[^;]*;/m);
    assert.ok(pset, 'the wall\'s set');
    assert.ok(new RegExp(`=IFCRELDEFINESBYTEMPLATE\\([^;]*\\(#${pset && pset[1]}\\),#${template && template[1]}\\)`).test(text), 'the set related to its template');
    assert.ok(/'CleaningClass',\$,\(IFCLABEL\('B'\)\)/.test(text) && /'VisitsPerWeek',\$,IFCCOUNTMEASURE\(3\.?\)/.test(text), 'the values: ' + (text.match(/'(CleaningClass|VisitsPerWeek)'[^;]*/g) || []).join(' | '));
    // set_attributes: the wall's Description and ObjectType.
    const wall = (text.match(new RegExp(`^#${wallId}=IFCWALL\\([^;]*;`, 'm')) || [''])[0];
    assert.ok(wall.includes(`'${wallGuid}'`) && wall.includes("'Painted concrete'") && wall.includes("'Outer wall'"), 'the wall\'s Description and ObjectType: ' + wall);
    // Ändra's Klass reads the element's own PredefinedType and ObjectType (python/dataspatium.py _ifc_edit_file).
    const changed = await importer.run(new File([res.bytes], 'klassbytt.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Klassbytt');
    created.push(changed.id);
    const doorInfo = await ifcOps.editInfoOf(changed.id, proxyGuid);
    assert.deepEqual([doorInfo.predefined, doorInfo.objectType], ['USERDEFINED', 'Port'], 'the door\'s own: ' + JSON.stringify([doorInfo.predefined, doorInfo.objectType]));
    const wallInfo = await ifcOps.editInfoOf(changed.id, wallGuid);
    assert.equal(wallInfo.objectType, 'Outer wall', 'the wall\'s ObjectType');
    // Beskrivning and Tag in Ändra (set_attributes): read back as written; Tag only on elements.
    assert.deepEqual([wallInfo.description, doorInfo.tag, doorInfo.taggable], ['Painted concrete', 'P-01', true], 'Description and Tag: ' + JSON.stringify([wallInfo.description, doorInfo.tag]));
    // Byt klass reads the chosen class's PredefinedType values by a search on its own name, which gives them all.
    const member = (await ifcOps.classSearch(changed.id, 'IfcMember', 20)).find((x) => x.class === 'IfcMember');
    const values = member ? member.predefined_types.map((p) => p.name) : [];
    assert.ok(['BRACE', 'POST', 'STUD', 'USERDEFINED', 'NOTDEFINED'].every((v) => values.includes(v)), 'IfcMember\'s values: ' + values.join(', '));
    // The core's refusals, with what to do instead.
    const refusal = async (ops, part, label) => {
      const cs2 = writeTools.create(meta.id);
      for (const [name, args] of ops) assert.ok(writeTools.call(cs2, name, args).ok, label + ': the write tool takes ' + name);
      let message = '';
      try { await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs2)); } catch (err) { message = String((err && err.message) || err); }
      assert.ok(message.includes(part), label + ': ' + message);
    };
    await refusal([['change_class', { ids: [wallGuid], ifc_class: 'IfcColumn' }]], 'give detach true', 'a wall whose type types other walls');
    await refusal([['define_pset_template', JSON.parse(JSON.stringify(TEMPLATE))], ['set_properties', { ids: [wallGuid], pset: TEMPLATE.name, properties: [{ name: 'Rating', value: 'B' }] }]],
      'add it to the template with define_pset_template', 'a property the template lacks');
    return 'ok';
  }, 900000);

  test('ai class: create_assembly and remove_assembly keep every field, capitals for the predefined type, USERDEFINED with object_type (catalogue 1.27.0)', async (assert) => {
    const cs = withWall('assembly-check');
    const refused = refusedBy(cs);
    const made = writeTools.call(cs, 'create_assembly', { ids: ['new-1', 12], name: 'Ram', predefined_type: 'rigid_frame', type_name: 'Ram A' });
    assert.ok(made.ok && made.ref === 'new-2', JSON.stringify(made));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_assembly', ids: ['new-1', 12], name: 'Ram', predefined_type: 'RIGID_FRAME', object_type: null, type_name: 'Ram A' }), 'nulls for what is not given');
    assert.ok(writeTools.call(cs, 'create_assembly', { ids: [GUID], predefined_type: 'USERDEFINED', object_type: 'Bjälklagsfält' }).ok, 'USERDEFINED with its name');
    for (const [args, words] of [[{ ids: [] }, 'ids'], [{ ids: [12], predefined_type: 'BEAM-GRID' }, 'IfcElementAssemblyTypeEnum'], [{ ids: [12], predefined_type: 'userdefined' }, 'needs object_type'],
      [{ ids: ['new-9'] }, 'not a ref'], [{ ids: Array.from({ length: 501 }, (_, i) => i + 1) }, 'at most 500']]) {
      const out = writeTools.call(cs, 'create_assembly', args);
      assert.ok(out.error && out.error.includes(words), `${words}: ${JSON.stringify(out)}`);
    }
    const gone = writeTools.call(cs, 'remove_assembly', { ids: ['new-2', '7'] });
    assert.ok(gone.ok && !gone.ref && !gone.refs, JSON.stringify(gone));
    assert.equal(JSON.stringify(cs.ops[4]), JSON.stringify({ tool: 'remove_assembly', ids: ['new-2', 7] }));
    assert.ok(refused('remove_assembly', { ids: null }).includes('ids'), 'without assemblies');
    assert.equal(cs.ops.length, 5, 'nothing refused was added');
    assert.equal(writeTools.summary(cs).creates, 4, 'the storeys, the wall and the two assemblies are creates, the removal is not');
    return 'ok';
  });

  test('ai class: array_elements gives a ref per copy, checks count, the step, the copies and the assembly, and names the assembly by GlobalId (catalogue 1.27.0)', async (assert) => {
    const cs = withWall('array-check');
    const refused = refusedBy(cs);
    assert.ok(writeTools.call(cs, 'create_assembly', { ids: ['new-1'], name: 'Bjälklag' }).ok);
    const row = writeTools.call(cs, 'array_elements', { ids: ['new-1', 12], count: 3, dx: 0, dy: 0.6, dz: null, assembly: 'new-2' });
    assert.ok(row.ok && !row.ref, JSON.stringify(row));
    assert.deepEqual(row.refs, ['new-3', 'new-4', 'new-5', 'new-6'], 'a ref per copy: (count - 1) × the elements given');
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[3]), JSON.stringify({ tool: 'array_elements', ids: ['new-1', 12], count: 3, dx: 0, dy: 0.6, dz: 0, assembly: 'new-2' }), 'dz null is 0, the assembly kept');
    assert.ok(writeTools.call(cs, 'array_elements', { ids: ['new-6'], count: 200, dx: 0.6 }).ok, 'a ref of the row itself, and the most count');
    assert.equal(cs.ops[4].assembly, null, 'no assembly: null on the step');
    assert.equal(cs.refs, 6 + 199, 'the refs counted');
    for (const [args, words] of [[{ ids: [12], count: 1, dx: 1 }, 'from 2 to 200'], [{ ids: [12], count: 201, dx: 1 }, 'from 2 to 200'], [{ ids: [12], count: 2.5, dx: 1 }, 'whole number'],
      [{ ids: [12], count: '3', dx: 1 }, 'whole number'], [{ ids: [12], count: 3 }, 'the step dx, dy, dz is 0'], [{ ids: [12], count: 3, dx: 0.0001, dy: 0.0001 }, 'is 0'],
      [{ ids: [12], count: 3, dx: '1 m' }, 'dx must be a number'], [{ ids: Array.from({ length: 300 }, (_, i) => i + 1), count: 3, dx: 1 }, 'at most 500 copies'],
      [{ ids: [12], count: 3, dx: 1, assembly: 'new-999' }, 'not a ref'], [{ ids: [], count: 3, dx: 1 }, 'ids']]) {
      assert.ok(refused('array_elements', args).includes(words), `${words}: ${refused('array_elements', args)}`);
    }
    assert.equal(cs.ops.length, 5, 'nothing refused was added');
    // Taking the last step back gives its refs back, so the next create numbers on from the row before it.
    assert.ok(writeTools.call(cs, 'manage_changeset', { action: 'remove_last' }).ok);
    assert.equal(cs.refs, 6, 'the 199 refs given back');
    // Python's dm_changeset counts its refs from its own first step; rebase shifts the assembly too, and withGuids names it by GlobalId.
    assert.equal(JSON.stringify(writeTools.rebase({ ids: ['new-1'], count: 2, dx: 1, assembly: 'new-2' }, 3)), JSON.stringify({ ids: ['new-4'], count: 2, dx: 1, assembly: 'new-5' }));
    const named = writeTools.withGuids([{ tool: 'array_elements', ids: [12], count: 2, dx: 1, dy: 0, dz: 0, assembly: 17 }], (id) => (id === 17 ? '3Ax9uWVqb0cOdn1mH3x6Zn' : null));
    assert.equal(named[0].assembly, '3Ax9uWVqb0cOdn1mH3x6Zn', 'the assembly\'s STEP id swapped for its GlobalId');
    return 'ok';
  });

  test('ai class: create_opening\'s depth makes a recess from the left or right face, holding no door or window (catalogue 1.27.0)', async (assert) => {
    const cs = withWall('recess-check');
    const refused = refusedBy(cs);
    const args = { wall_id: 'new-1', offset: 1, width: 3.6, height: 0.24, sill: 2.2, fill: null, name: 'Urtag', type: null };
    const recess = writeTools.call(cs, 'create_opening', Object.assign({}, args, { side: 'Right', depth: 0.05 }));
    assert.ok(recess.ok && recess.ref === 'new-2', JSON.stringify(recess));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_opening', wall_id: 'new-1', offset: 1, width: 3.6, height: 0.24, sill: 2.2, fill: null, name: 'Urtag', side: 'right', depth: 0.05 }), 'side and depth on the step');
    assert.ok(writeTools.call(cs, 'create_opening', Object.assign({}, args, { side: null, depth: 0.1 })).ok && cs.ops[3].side === 'left', 'side null: the left face');
    assert.ok(writeTools.call(cs, 'create_opening', Object.assign({}, args, { side: 'right', depth: null })).ok && !('depth' in cs.ops[4]) && !('side' in cs.ops[4]), 'an opening through the wall, as before');
    assert.ok(refused('create_opening', Object.assign({}, args, { fill: 'door', depth: 0.05 })).includes('holds no door or window'), 'a recess with a door');
    assert.ok(refused('create_opening', Object.assign({}, args, { depth: 0 })).includes('greater than zero'), 'depth 0');
    assert.ok(refused('create_opening', Object.assign({}, args, { depth: 0.05, side: 'up' })).includes('side must be left or right'), 'another side');
    assert.equal(cs.ops.length, 5, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: assemblies, rows and recesses are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('assembly-languages');
    assert.ok(writeTools.call(cs, 'create_assembly', { ids: ['new-1', 12], name: 'Ram', predefined_type: 'RIGID_FRAME', type_name: 'Ram A' }).ok);
    assert.ok(writeTools.call(cs, 'create_assembly', { ids: [12] }).ok);
    assert.ok(writeTools.call(cs, 'array_elements', { ids: ['new-1'], count: 3, dx: 0, dy: 0.6, dz: 0, assembly: 'new-2' }).ok);
    assert.ok(writeTools.call(cs, 'array_elements', { ids: [12], count: 2, dx: 1 }).ok);
    assert.ok(writeTools.call(cs, 'remove_assembly', { ids: ['new-3'] }).ok);
    assert.ok(writeTools.call(cs, 'create_opening', { wall_id: 'new-1', offset: 1, width: 3.6, height: 0.24, sill: 2.2, fill: null, name: 'Urtag', side: 'right', depth: 0.05 }).ok);
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(2).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        assert.ok(lines[0].startsWith('new-2') && lines[0].includes('Ram') && lines[0].includes('RIGID_FRAME') && lines[0].includes('new-1, 12') && lines[0].includes('Ram A'), code + ': ' + lines[0]);
        assert.ok(lines[1].includes('12') && !lines[1].includes('NOTDEFINED') && !lines[1].includes('Ram'), code + ': ' + lines[1]); // no kind said where there is none (G356)
        assert.ok(lines[2].includes('3') && lines[2].includes(said('(0, 0.6, 0)')) && lines[2].includes('new-4–new-5') && lines[2].includes('new-2'), code + ': ' + lines[2]);
        assert.ok(lines[3].includes('new-6') && !lines[3].includes('new-2'), code + ': ' + lines[3]);
        assert.ok(lines[4].includes('new-3'), code + ': ' + lines[4]);
        assert.ok(lines[5].includes(said('0.05')) && lines[5] !== writeTools.describe(Object.assign({}, cs.ops[7], { side: 'left' })), code + ': ' + lines[5]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python makes an assembly with its type, a row of copies in it, dissolves another and cuts a recess (core 1.31.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Sammansättningsprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const handle = await datasets.ensureOpen(meta.id);
    const guidOf = async (name) => { const r = await handle.engine.exec(`select guid from data where namn = '${name}'`); return String(r[0].values[0][0]); };
    const [wall1, wall2] = [await guidOf('Vägg 1.1'), await guidOf('Vägg 1.2')];
    const cs = writeTools.create(meta.id);
    const wall = (name, y) => ({ storey: 'Plan 1', start: [0, y], end: [6, y], thickness: 0.2, height: 2.5, name, type: null, partition: null, load_bearing: null, status: null });
    const steps = [['create_wall', wall('Ledger', 10)],  // new-1
      ['create_opening', { wall_id: 'new-1', offset: 1, width: 3.6, height: 0.24, sill: 2.2, fill: null, name: 'Recess', type: null, side: 'left', depth: 0.05 }],  // new-2
      ['create_wall', wall('Stud', 12)],  // new-3
      ['create_assembly', { ids: ['new-3'], name: 'Floor', predefined_type: 'BEAM_GRID', object_type: null, type_name: 'Floor A' }],  // new-4
      ['array_elements', { ids: ['new-3'], count: 3, dx: 0, dy: 0.6, dz: null, assembly: 'new-4' }],  // new-5, new-6
      ['create_assembly', { ids: [wall1, wall2], name: 'Temporary' }],  // new-7
      ['remove_assembly', { ids: ['new-7'] }]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    assert.equal(cs.refs, 7, 'the refs as the wheel numbers them');
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    const errors = (res.report.findings || []).filter((f) => f.level === 'error');
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const text = textOf(res);
    const assembly = text.match(/^#(\d+)=IFCELEMENTASSEMBLY\([^;]*'Floor'[^;]*;/m);
    assert.ok(assembly, 'the assembly: ' + (text.match(/^#\d+=IFCELEMENTASSEMBLY\([^;]*;/gm) || []).join(' | '));
    assert.equal((text.match(/=IFCELEMENTASSEMBLY\(/g) || []).length, 1, 'the dissolved one is gone');
    // The predefined type is the type's, which the assembly then leaves unset (OJT001).
    const type = text.match(/^#(\d+)=IFCELEMENTASSEMBLYTYPE\([^;]*'Floor A'[^;]*\.BEAM_GRID\.[^;]*;/m);
    assert.ok(type && assembly && new RegExp(`=IFCRELDEFINESBYTYPE\\([^;]*\\(#${assembly[1]}\\),#${type[1]}\\)`).test(text), 'typed by Floor A, BEAM_GRID: ' + (type ? type[0] : 'none'));
    const studs = Array.from(text.matchAll(/^#(\d+)=IFCWALL\([^;]*'Stud'[^;]*;/gm)).map((m) => m[1]);
    assert.equal(studs.length, 3, 'the stud and its two copies');
    const aggregate = assembly ? (text.match(new RegExp(`=IFCRELAGGREGATES\\([^;]*,#${assembly[1]},\\(([^)]*)\\)\\)`)) || [])[1] || '' : '';
    assert.deepEqual(aggregate.split(',').map((x) => x.replace('#', '')).sort(), studs.slice().sort(), 'the assembly aggregates all three: ' + aggregate);
    const contained = Array.from(text.matchAll(/=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^;]*;/g)).map((m) => m[0]).join(' ');
    assert.ok(studs.every((id) => !new RegExp(`#${id}[,)]`).test(contained)), 'the parts are not contained in the storey themselves');
    const recess = text.match(/^#\d+=IFCOPENINGELEMENT\([^;]*;/gm) || [];
    assert.ok(recess.some((line) => line.includes('.RECESS.')), 'a recess: ' + recess.join(' | '));
    return `${studs.length} studs in assembly #${assembly && assembly[1]}, ${recess.length} opening(s)`;
  }, 900000);

  /** A change set with one wall (new-1), a room (new-2) and a flooring type (new-3), for create_coverings. */
  function withRoom(id) {
    const cs = withWall(id);
    writeTools.call(cs, 'create_spaces', { storey: 'Plan 1', rooms: [{ at: [2, 1], index: null, name: 'Rum', long_name: null }], height: null });
    writeTools.call(cs, 'define_type', { kind: 'covering', name: 'Parkett', layers: [{ material: 'Ek', thickness: 0.014, category: 'wood', role: null }], predefined_type: 'FLOORING' });
    return cs;
  }

  test('ai class: create_coverings keeps every field, a ref per space or wall, the kind from the type, and refuses what the core refuses (catalogue 1.28.0)', async (assert) => {
    const cs = withRoom('covering-check');
    const refused = refusedBy(cs);
    assert.equal(cs.refs, 3, 'the wall, the room and the type');
    const floor = writeTools.call(cs, 'create_coverings', { ids: ['new-2'], predefined_type: null, type: 'new-3', thickness: null, height: null, side: null, name: null });
    assert.ok(floor.ok && !floor.ref, JSON.stringify(floor));
    assert.deepEqual(floor.refs, ['new-4'], 'a ref per space');
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[4]), JSON.stringify({ tool: 'create_coverings', ids: ['new-2'], predefined_type: null, type: 'new-3', thickness: null, height: null, side: null, name: null }), 'nulls for what is not given');
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-2'], predefined_type: 'flooring', type: 'new-3', thickness: 0.014 }).ok, 'the layers\' thickness, and the type\'s kind in small letters');
    const ceiling = writeTools.call(cs, 'create_coverings', { ids: ['new-2', GUID], predefined_type: 'CEILING', thickness: 0.013, height: 2.4, name: 'Gips' });
    assert.deepEqual(ceiling.refs, ['new-6', 'new-7'], 'one ref each, in their order');
    const cladding = writeTools.call(cs, 'create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', thickness: 0.022, side: 'Right' });
    assert.ok(cladding.ok, JSON.stringify(cladding));
    assert.equal(JSON.stringify(cs.ops[7]), JSON.stringify({ tool: 'create_coverings', ids: ['new-1'], predefined_type: 'CLADDING', type: null, thickness: 0.022, height: null, side: 'right', name: null, refs: ['new-8'] }), 'side in small letters');
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: [12], type: GUID }).ok, 'a type of the model: the core checks its kind and layers');
    const ops = cs.ops.length;
    writeTools.call(cs, 'define_type', { kind: 'wall', name: 'Vägg', layers: [{ material: 'Betong', thickness: 0.2, category: 'concrete', role: null }], predefined_type: null });  // new-10
    writeTools.call(cs, 'define_type', { kind: 'covering', name: 'Beklädnad', layers: [{ material: 'Gips', thickness: 0.013, category: 'gypsum', role: null }], predefined_type: null });  // new-11
    for (const [args, words] of [[{ ids: [] }, 'ids'], [{ ids: [12], predefined_type: 'ROOFING', thickness: 0.01 }, 'predefined_type must be FLOORING, CEILING, CLADDING, INSULATION or MEMBRANE'],
      [{ ids: [12], thickness: 0.01 }, 'predefined_type is required'], [{ ids: [12], predefined_type: 'FLOORING' }, 'thickness is required'],
      [{ ids: [12], predefined_type: 'FLOORING', thickness: 6 }, 'at most 5'], [{ ids: [12], predefined_type: 'FLOORING', thickness: 0 }, 'greater than zero'],
      [{ ids: [12], predefined_type: 'FLOORING', thickness: 0.02, height: 1 }, 'a flooring lies'], [{ ids: [12], predefined_type: 'CEILING', thickness: 0.02, height: 201 }, 'at most 200'],
      [{ ids: [12], predefined_type: 'CEILING', thickness: 0.02, side: 'left' }, 'leave it null for a flooring or a ceiling'], [{ ids: [12], predefined_type: 'CLADDING', thickness: 0.02, side: 'up' }, 'side must be left or right'],
      [{ ids: [12, '12'], predefined_type: 'FLOORING', thickness: 0.02 }, 'twice'], [{ ids: ['new-2'], predefined_type: 'INSULATION', thickness: 0.02 }, 'new-2 is a space'],
      [{ ids: ['new-1'], predefined_type: 'CEILING', thickness: 0.02 }, 'new-1 is a wall'], [{ ids: [12], type: 'new-1' }, 'is not a type'],
      [{ ids: [12], type: 'new-10' }, 'takes a covering type'], [{ ids: [12], type: 'new-3', predefined_type: 'CEILING' }, 'a covering of FLOORING, not CEILING'],
      [{ ids: [12], type: 'new-3', thickness: 0.02 }, 'differs from the 0.014 m'], [{ ids: [12], type: 'new-11' }, 'is NOTDEFINED'],
      [{ ids: [12], predefined_type: 'FLOORING', thickness: 0.02, type: 'new-99' }, 'not a ref'], [{ ids: Array.from({ length: 501 }, (_, i) => i + 1), predefined_type: 'FLOORING', thickness: 0.02 }, 'at most 500']]) {
      assert.ok(refused('create_coverings', args).includes(words), `${words}: ${refused('create_coverings', args)}`);
    }
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: [12], type: 'new-11', predefined_type: 'CEILING' }).ok, 'a NOTDEFINED type takes the kind given');
    assert.equal(cs.ops.length, ops + 3, 'nothing refused was added');
    // Since catalogue 1.51.0 a room's walls take a cladding: a space is a host of CLADDING too.
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-2'], predefined_type: 'CLADDING', thickness: 0.02 }).ok, 'the cladding of a room\'s walls');
    assert.ok(writeTools.call(cs, 'manage_changeset', { action: 'remove_last' }).ok);
    assert.ok(writeTools.call(cs, 'manage_changeset', { action: 'remove_last' }).ok);
    assert.equal(cs.refs, 11, 'the covering\'s ref given back');
    assert.equal(JSON.stringify(writeTools.rebase({ ids: ['new-1', 7], type: 'new-2' }, 3)), JSON.stringify({ ids: ['new-4', 7], type: 'new-5' }), 'dm_changeset\'s refs shifted');
    return 'ok';
  });

  test('ai class: coverings are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withRoom('covering-languages');
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-2'], type: 'new-3' }).ok);
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-2', 12], predefined_type: 'CEILING', thickness: 0.013, height: 2.4, name: 'Gips' }).ok);
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', thickness: 0.022, height: 2, side: 'left' }).ok);
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: [12], type: GUID }).ok);
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(4).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        assert.ok(lines[0].startsWith('new-4') && lines[0].includes('new-2') && lines[0].includes('new-3'), code + ': ' + lines[0]);
        assert.ok(lines[1].startsWith('new-5, new-6') && lines[1].includes('Gips') && lines[1].includes(said('0.013')) && lines[1].includes(said('2.4')), code + ': ' + lines[1]);
        assert.ok(lines[2].includes(said('0.022')) && lines[2].includes(' 2 '), code + ': ' + lines[2]);
        assert.ok(lines[3].includes(GUID), code + ': ' + lines[3]);
        const word = (kind) => i18n.t('ai.change.create_coverings.' + kind);
        assert.ok(lines[0].includes(word('typed')) && lines[1].includes(word('CEILING')) && lines[2].includes(word('CLADDING')) && lines[3].includes(word('typed')), code + ': the kinds: ' + lines.join(' | '));
        assert.ok(lines[2].includes(i18n.t('ai.change.create_coverings.left')) && lines[1].includes(i18n.t('ai.change.create_coverings.ceiling_height', { height: said('2.4') })), code + ': the side and the ceiling\'s height');
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python gives a room a flooring and a ceiling and a wall a cladding on its outer face, and deleting the room and the wall takes them along (core 1.32.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Beklädnadsprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 7', elevation: 20 }], grid: null });
    const corners = [[0, 0], [5, 0], [5, 4], [0, 4]];
    const steps = corners.map((start, i) => ['create_wall', { storey: 'Plan 7', start, end: corners[(i + 1) % 4], thickness: 0.2, height: 2.7, name: 'Vägg ' + (i + 1), type: null, partition: null, load_bearing: null, status: null }]);  // new-1 … new-4
    steps.push(['create_spaces', { storey: 'Plan 7', rooms: [{ at: [2.5, 2], index: null, name: 'Rum', long_name: null }], height: null }],  // new-5
      ['define_type', { kind: 'covering', name: 'Parkett', layers: [{ material: 'Ek', thickness: 0.014, category: 'wood', role: null }], predefined_type: 'FLOORING' }],  // new-6
      ['create_coverings', { ids: ['new-5'], predefined_type: null, type: 'new-6', thickness: null, height: null, side: null, name: null }],  // new-7
      ['create_coverings', { ids: ['new-5'], predefined_type: 'CEILING', type: null, thickness: 0.013, height: 2.4, side: null, name: 'Innertak' }],  // new-8
      ['create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', type: null, thickness: 0.022, height: null, side: null, name: 'Panel' }]);  // new-9
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    assert.equal(cs.refs, 9, 'the refs as the wheel numbers them');
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    const errors = (res.report.findings || []).filter((f) => f.level === 'error');
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const byRef = Object.fromEntries((res.report.created || []).filter((e) => e.ref).map((e) => [e.ref, e]));
    assert.deepEqual(['new-7', 'new-8', 'new-9'].map((ref) => byRef[ref] && byRef[ref].ifc_class), ['IfcCovering', 'IfcCovering', 'IfcCovering'], 'the coverings with the refs the panel gave: ' + JSON.stringify(res.report.created));
    const text = textOf(res);
    const line = (ref) => (text.match(new RegExp(`^#${byRef[ref].id}=IFCCOVERING\\([^\\n]*$`, 'm')) || [''])[0];
    // The typed flooring takes the type's FLOORING and leaves its own unset (OJT001).
    assert.ok(line('new-7').endsWith(',$);') && line('new-8').endsWith('.CEILING.);') && line('new-9').endsWith('.CLADDING.);'), [line('new-7'), line('new-8'), line('new-9')].join(' | '));
    // IFC4: the room's coverings are contained in the space and the cladding is a part of its wall; IfcRelCovers* are deprecated (IFC102).
    const space = byRef['new-5'].id; const wall = byRef['new-1'].id;
    const inSpace = (text.match(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^\\n]*\\(([^)]*)\\),#${space}\\);`)) || [])[1] || '';
    assert.ok(inSpace.split(',').includes('#' + byRef['new-7'].id) && inSpace.split(',').includes('#' + byRef['new-8'].id), 'the flooring and the ceiling in the space: ' + inSpace);
    const ofWall = (text.match(new RegExp(`=IFCRELAGGREGATES\\([^\\n]*,#${wall},\\(([^)]*)\\)\\);`)) || [])[1] || '';
    assert.equal(ofWall, '#' + byRef['new-9'].id, 'the cladding a part of the wall');
    assert.ok(!/=IFCRELCOVERS(SPACES|BLDGELEMENTS)\(/.test(text), 'no deprecated IfcRelCovers*');
    const type = (text.match(/^#(\d+)=IFCCOVERINGTYPE\([^\n]*'Parkett'[^\n]*\.FLOORING\.\);$/m) || [])[1];
    assert.ok(type && new RegExp(`=IFCRELDEFINESBYTYPE\\([^\\n]*\\(#${byRef['new-7'].id}\\),#${type}\\);`).test(text), 'the flooring typed by Parkett, FLOORING');
    assert.equal((text.match(/'Qto_CoveringBaseQuantities'/g) || []).length, 3, 'each with its base quantities');
    // Deleting the room and the wall takes their coverings along.
    assert.ok(writeTools.call(cs, 'delete_elements', { ids: ['new-5', 'new-1'], confirm: true }).ok);
    const after = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal((after.report.findings || []).filter((f) => f.level === 'error').length, 0, 'no errors after the delete: ' + JSON.stringify(after.report.findings));
    assert.equal((textOf(after).match(/=IFCCOVERING\(/g) || []).length, 0, 'no covering left');
    return `coverings #${byRef['new-7'].id}, #${byRef['new-8'].id}, #${byRef['new-9'].id}`;
  }, 900000);

  /** A change set with a wall (new-1), a slab (new-2), a roof (new-3), a room (new-4) and a column (new-5), for the K5 steps. */
  function withSlab(id) {
    const cs = withWall(id);
    writeTools.call(cs, 'create_slab', { storey: 'Plan 1', outline: [[0, 0], [4, 0], [4, 3], [0, 3]], thickness: 0.25, name: 'B1' });
    writeTools.call(cs, 'create_roof', { storey: 'Plan 1', shape: 'gable', outline: [[0, 0], [4, 0], [4, 3], [0, 3]] });
    writeTools.call(cs, 'create_spaces', { storey: 'Plan 1', rooms: [{ at: [2, 1], index: null, name: 'Rum', long_name: null }], height: null });
    writeTools.call(cs, 'create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', name: 'Pelare', at: [6, 4], shape: { profile: 'rectangle', x: 0.3, y: 0.3, radius: null, outline: null, depth: 3, along: null } });
    return cs;
  }

  test('ai class: create_slab_opening keeps every field, a ref each, and refuses what the core refuses (catalogue 1.29.0)', async (assert) => {
    const cs = withSlab('slab-opening-check');
    const refused = refusedBy(cs);
    assert.equal(cs.refs, 5, 'the wall, the slab, the roof, the room and the column');
    const well = writeTools.call(cs, 'create_slab_opening', { slab_id: 'new-2', outline: null, at: [1, 1], width: 1.2, length: 3, depth: null, side: null, name: 'Trapphål' });
    assert.ok(well.ok && well.ref === 'new-6', JSON.stringify(well));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[6]), JSON.stringify({ tool: 'create_slab_opening', slab_id: 'new-2', outline: null, at: [1, 1], width: 1.2, length: 3, depth: null, side: null, name: 'Trapphål' }), 'the catalogue\'s first example');
    assert.ok(writeTools.call(cs, 'create_slab_opening', { slab_id: GUID, outline: [[1, 1], [3.4, 1], [3.4, 2.2], [1, 2.2], [1, 1]], depth: 0.05, side: 'TOP', name: 'Urtag' }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[7]), JSON.stringify({ tool: 'create_slab_opening', slab_id: GUID, outline: [[1, 1], [3.4, 1], [3.4, 2.2], [1, 2.2]], at: null, width: null, length: null, depth: 0.05, side: 'top', name: 'Urtag' }), 'the closing corner dropped, side in small letters');
    assert.ok(writeTools.call(cs, 'create_slab_opening', { slab_id: 12, at: [0, 0], width: 1, length: 1, depth: 0.1, side: 'bottom' }).ok, 'a recess from the underside of a slab of the model');
    const ops = cs.ops.length;
    for (const [args, words] of [[{ at: [0, 0], width: 1, length: 1 }, 'slab_id is required'], [{ slab_id: 'new-3', at: [0, 0], width: 1, length: 1 }, 'is a roof'],
      [{ slab_id: 'new-1', at: [0, 0], width: 1, length: 1 }, 'is not a slab'], [{ slab_id: 'new-4', at: [0, 0], width: 1, length: 1 }, 'is not a slab'], [{ slab_id: 'new-6', at: [0, 0], width: 1, length: 1 }, 'is not a slab'],
      [{ slab_id: 'new-2', outline: [[0, 0], [1, 0], [1, 1]], at: [0, 0] }, 'not both'], [{ slab_id: 'new-2', outline: [[0, 0], [1, 0], [1, 1]], width: 1 }, 'not both'],
      [{ slab_id: 'new-2' }, 'give outline'], [{ slab_id: 'new-2', at: [0, 0], length: 1 }, 'width is required'], [{ slab_id: 'new-2', at: [0, 0], width: 0, length: 1 }, 'greater than zero'],
      [{ slab_id: 'new-2', at: [0], width: 1, length: 1 }, '[x, y]'], [{ slab_id: 'new-2', outline: [[0, 0], [1, 0], [0, 0]] }, 'three different corners'],
      [{ slab_id: 'new-2', outline: Array.from({ length: 501 }, (_, i) => [Math.cos(i / 80), Math.sin(i / 80)]) }, 'at most 500'],
      [{ slab_id: 'new-2', at: [0, 0], width: 1, length: 1, side: 'top' }, 'give depth too'], [{ slab_id: 'new-2', at: [0, 0], width: 1, length: 1, depth: 0.05, side: 'left' }, 'top or bottom'],
      [{ slab_id: 'new-2', at: [0, 0], width: 1, length: 1, depth: 0 }, 'greater than zero'], [{ slab_id: 'new-99', at: [0, 0], width: 1, length: 1 }, 'not a ref']]) {
      assert.ok(refused('create_slab_opening', args).includes(words), `${words}: ${refused('create_slab_opening', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // A slab's ref reclassed in the change set is the core's to read.
    assert.ok(writeTools.call(cs, 'change_class', { ids: ['new-1'], ifc_class: 'IfcSlab' }).ok);
    assert.ok(writeTools.call(cs, 'create_slab_opening', { slab_id: 'new-1', at: [0, 0], width: 1, length: 1 }).ok, 'a wall made a slab');
    assert.equal(JSON.stringify(writeTools.rebase({ slab_id: 'new-1', outline: null }, 3)), JSON.stringify({ slab_id: 'new-4', outline: null }), 'dm_changeset\'s slab_id shifted');
    assert.equal(writeTools.withGuids([{ tool: 'create_slab_opening', slab_id: 12 }], (id) => (id === 12 ? GUID : null))[0].slab_id, GUID, 'a slab named by its GlobalId for a server');
    // align_walls and extend_walls name the wall they go to in `to`, which is shifted and named the same way.
    assert.equal(JSON.stringify(writeTools.rebase({ ids: ['new-1'], to: 'new-2' }, 3)), JSON.stringify({ ids: ['new-4'], to: 'new-5' }), 'dm_changeset\'s to shifted');
    assert.equal(writeTools.withGuids([{ tool: 'extend_walls', ids: [7], to: 12 }], (id) => (id === 12 ? GUID : null))[0].to, GUID, 'the wall gone to named by its GlobalId for a server');
    return 'ok';
  });

  test('ai class: define_type_from_element, create_separation_line and copy_elements\' turn are checked as the core checks them (catalogue 1.29.0)', async (assert) => {
    const cs = withSlab('k5-check');
    const refused = refusedBy(cs);
    const type = writeTools.call(cs, 'define_type_from_element', { id: 'new-5', name: 'C1 300x300' });
    assert.ok(type.ok && type.ref === 'new-6', JSON.stringify(type));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[6]), JSON.stringify({ tool: 'define_type_from_element', id: 'new-5', name: 'C1 300x300' }), 'the catalogue\'s first example');
    assert.ok(writeTools.call(cs, 'define_type_from_element', { id: GUID, name: null }).ok && cs.ops[7].name === null, 'the element\'s own name');
    assert.ok(writeTools.call(cs, 'create_opening', { wall_id: 'new-1', offset: 1, width: 0.9, height: 2.1, fill: 'door' }).ok);  // new-8, its door
    assert.ok(writeTools.call(cs, 'define_type_from_element', { id: 'new-8' }).ok, 'a door made without a type');
    assert.ok(writeTools.call(cs, 'create_opening', { wall_id: 'new-1', offset: 2.5, width: 0.5, height: 0.5 }).ok);  // new-10, an opening
    writeTools.call(cs, 'create_slab_opening', { slab_id: 'new-2', at: [1, 1], width: 1, length: 1 });  // new-11
    const typed = writeTools.call(cs, 'create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', type: 'new-6', at: [8, 4], shape: { profile: 'rectangle', x: 0.3, y: 0.3, radius: null, outline: null, depth: 3, along: null } });
    assert.ok(typed.ok && typed.ref === 'new-12', 'a type made of an element types another, as the core checks: ' + JSON.stringify(typed));
    let ops = cs.ops.length;
    for (const [args, words] of [[{ name: 'X' }, 'id is required'], [{ id: 'new-1' }, 'keeps its own shape'], [{ id: 'new-2' }, 'keeps its own shape'],
      [{ id: 'new-4' }, 'not a building element'], [{ id: 'new-6' }, 'not a building element'], [{ id: 'new-11' }, 'not a building element'],
      [{ id: 'new-12' }, 'has a type already'], [{ id: 'new-99' }, 'not a ref']]) {
      assert.ok(refused('define_type_from_element', args).includes(words), `${words}: ${refused('define_type_from_element', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const line = writeTools.call(cs, 'create_separation_line', { storey: 'Plan 1', start: [6, 4], end: [12, 4], name: 'Kök / vardagsrum' });
    assert.ok(line.ok && line.ref === 'new-13', JSON.stringify(line));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[cs.ops.length - 1]), JSON.stringify({ tool: 'create_separation_line', storey: 'Plan 1', start: [6, 4], end: [12, 4], name: 'Kök / vardagsrum' }), 'the catalogue\'s example');
    assert.ok(writeTools.call(cs, 'create_separation_line', { start: [0, 0], end: [0, 0.01] }).ok && cs.ops[cs.ops.length - 1].storey === null, 'the lowest storey, min_wall_length apart');
    ops = cs.ops.length;
    for (const [args, words] of [[{ end: [1, 0] }, 'start must be [x, y]'], [{ start: [0, 0], end: [1] }, 'end must be [x, y]'], [{ start: [0, 0], end: [0.005, 0] }, 'at least 0.01 m apart']]) {
      assert.ok(refused('create_separation_line', args).includes(words), `${words}: ${refused('create_separation_line', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const turned = writeTools.call(cs, 'copy_elements', { ids: ['new-5'], dx: 0, dy: 8, dz: null, angle: 90, about: [6, 0] });
    assert.ok(turned.ok && JSON.stringify(turned.refs) === JSON.stringify(['new-15']), JSON.stringify(turned));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'copy_elements', ids: ['new-5'], dx: 0, dy: 8, dz: 0, angle: 90, about: [6, 0] }), 'the catalogue\'s second example');
    assert.ok(writeTools.call(cs, 'copy_elements', { ids: ['new-5'], dx: 3, dy: null, dz: null }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops + 1]), JSON.stringify({ tool: 'copy_elements', ids: ['new-5'], dx: 3, dy: 0, dz: 0 }), 'without angle and about, as before');
    assert.ok(writeTools.call(cs, 'copy_elements', { ids: ['new-5'], dx: 3, angle: 360, about: null }).ok, 'a whole turn needs no point');
    assert.ok(writeTools.call(cs, 'copy_elements', { ids: ['new-5'], dx: 3, angle: 0, about: [1, 1] }).ok && cs.ops[ops + 3].about[0] === 1, 'about with no turn, as the core takes it');
    ops = cs.ops.length;
    for (const [args, words] of [[{ ids: ['new-5'], angle: 90 }, 'about is missing'], [{ ids: ['new-5'], angle: -450, about: null }, 'about is missing'],
      [{ ids: ['new-5'], angle: 90, about: [1] }, 'about must be [x, y]'], [{ ids: ['new-5'], angle: 'ninety', about: [1, 1] }, 'angle must be a number']]) {
      assert.ok(refused('copy_elements', args).includes(words), `${words}: ${refused('copy_elements', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: create_coverings lays INSULATION and MEMBRANE on slabs and clads a wall between two levels, and refuses what the core refuses (catalogue 1.29.0)', async (assert) => {
    const cs = withSlab('slab-covering-check');
    const refused = refusedBy(cs);
    const under = writeTools.call(cs, 'create_coverings', { ids: ['new-2'], predefined_type: 'insulation', type: null, thickness: 0.1, height: null, side: 'Bottom', name: 'Markisolering' });
    assert.ok(under.ok && JSON.stringify(under.refs) === JSON.stringify(['new-6']), JSON.stringify(under));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[6]), JSON.stringify({ tool: 'create_coverings', ids: ['new-2'], predefined_type: 'INSULATION', type: null, thickness: 0.1, height: null, side: 'bottom', name: 'Markisolering' }), 'as the catalogue\'s third example');
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: [GUID, 12], predefined_type: 'MEMBRANE', thickness: 0.002 }).ok && cs.ops[7].side === null, 'a membrane on slabs of the model, on their tops');
    const band = writeTools.call(cs, 'create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', type: null, thickness: 0.002, height: null, side: 'right', name: 'Sheet metal band', base: 2.7, top: 3 });
    assert.ok(band.ok, JSON.stringify(band));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[8]), JSON.stringify({ tool: 'create_coverings', ids: ['new-1'], predefined_type: 'CLADDING', type: null, thickness: 0.002, height: null, side: 'right', name: 'Sheet metal band', base: 2.7, top: 3 }), 'as the catalogue\'s second example');
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', thickness: 0.002, height: 0.3, base: -0.5 }).ok && cs.ops[9].base === -0.5 && !('top' in cs.ops[9]), 'base with height, below the storey');
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: [12], type: GUID, side: 'top', base: 1 }).ok, 'a type of the model: its kind is the core\'s to read');
    writeTools.call(cs, 'define_type', { kind: 'covering', name: 'Isolering', layers: [{ material: 'Mineralull', thickness: 0.1, category: null, role: 'insulation' }], predefined_type: 'INSULATION' });  // new-12
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: ['new-2'], type: 'new-12' }).ok && cs.ops[12].predefined_type === null, 'the kind from an INSULATION type');
    const ops = cs.ops.length;
    for (const [args, words] of [[{ ids: ['new-2'], predefined_type: 'INSULATION', thickness: 0.1, height: 1 }, 'lies on the slab\'s face'],
      [{ ids: ['new-2'], predefined_type: 'INSULATION', thickness: 0.1, side: 'left' }, 'side is top or bottom for INSULATION'],
      [{ ids: [12], predefined_type: 'FLOORING', thickness: 0.1, side: 'top' }, 'leave it null for a flooring or a ceiling'],
      [{ ids: [12], predefined_type: 'CLADDING', thickness: 0.1, side: 'top' }, 'side must be left or right'],
      [{ ids: [12], type: GUID, side: 'up' }, 'top or bottom for INSULATION and MEMBRANE, or null'],
      [{ ids: ['new-1'], predefined_type: 'INSULATION', thickness: 0.1 }, 'new-1 is a wall; INSULATION covers slabs'],
      [{ ids: ['new-4'], predefined_type: 'MEMBRANE', thickness: 0.1 }, 'new-4 is a space; MEMBRANE covers slabs'],
      [{ ids: ['new-3'], predefined_type: 'INSULATION', thickness: 0.1 }, 'new-3 is a roof; INSULATION covers its roof slabs'],
      [{ ids: ['new-2'], predefined_type: 'FLOORING', thickness: 0.1 }, 'new-2 is a slab; FLOORING covers spaces'],
      [{ ids: ['new-2'], predefined_type: 'CLADDING', thickness: 0.1 }, 'new-2 is a slab; CLADDING covers walls'],
      [{ ids: ['new-3'], predefined_type: 'CLADDING', thickness: 0.1 }, 'new-3 is a roof; CLADDING covers walls'],
      [{ ids: [12], predefined_type: 'INSULATION', thickness: 0.1, base: 1 }, 'base and top are for CLADDING only'],
      [{ ids: [12], predefined_type: 'CEILING', thickness: 0.1, top: 2 }, 'base and top are for CLADDING only'],
      [{ ids: [12], predefined_type: 'CLADDING', thickness: 0.1, height: 1, top: 2 }, 'give top or height, not both'],
      [{ ids: [12], predefined_type: 'CLADDING', thickness: 0.1, base: 3, top: 3.005 }, 'at least 0.01 m above base'],
      [{ ids: [12], predefined_type: 'CLADDING', thickness: 0.1, base: -201 }, 'at most 200 m from the storey'],
      [{ ids: [12], predefined_type: 'CLADDING', thickness: 0.1, top: 'high' }, 'top must be a number'],
      [{ ids: [12], type: 'new-12', predefined_type: 'MEMBRANE' }, 'a covering of INSULATION, not MEMBRANE']]) {
      assert.ok(refused('create_coverings', args).includes(words), `${words}: ${refused('create_coverings', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: slab openings, types from elements, separation lines, turned copies and slab coverings are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withSlab('k5-languages');
    const calls = [['create_slab_opening', { slab_id: 'new-2', at: [1, 1], width: 1.2, length: 3, name: 'Trapphål' }],
      ['create_slab_opening', { slab_id: 12, outline: [[1, 1], [3.4, 1], [3.4, 2.2]], depth: 0.05, side: 'bottom' }],
      ['define_type_from_element', { id: 'new-5', name: 'C1' }],
      ['create_separation_line', { storey: null, start: [6, 4], end: [12, 4], name: 'Gräns' }],
      ['copy_elements', { ids: ['new-5'], dx: 0, dy: 8, angle: 90, about: [6, 0] }],
      ['copy_elements', { ids: ['new-5'], dx: 3, angle: 360 }],
      ['create_coverings', { ids: ['new-2'], predefined_type: 'INSULATION', thickness: 0.1, side: 'bottom' }],
      ['create_coverings', { ids: [12], predefined_type: 'MEMBRANE', thickness: 0.002, side: 'top' }],
      ['create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', thickness: 0.002, base: 2.7, top: 3 }],
      ['create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', thickness: 0.002, base: 2.7 }],
      ['create_coverings', { ids: ['new-1'], predefined_type: 'CLADDING', thickness: 0.002, top: 0.5 }]];
    for (const [name, args] of calls) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(6).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        const say = (key, p) => i18n.t(key, p);
        assert.ok(lines[0].startsWith('new-6') && lines[0].includes('Trapphål') && lines[0].includes('new-2') && lines[0].includes(said(say('ai.change.create_slab_opening.rectangle', { width: '1.2', length: '3', x: '1', y: '1' }))), code + ': ' + lines[0]);
        assert.ok(lines[1].startsWith('new-7') && lines[1].includes('12') && lines[1].includes(said('0.05')) && lines[1].includes(say('ai.change.create_slab_opening.outline', { n: '3' })) && lines[1] !== writeTools.describe(Object.assign({}, cs.ops[7], { side: 'top' })), code + ': ' + lines[1]);
        assert.ok(lines[2].startsWith('new-8') && lines[2].includes('C1') && lines[2].includes('new-5'), code + ': ' + lines[2]);
        assert.ok(lines[3].startsWith('new-9') && lines[3].includes('Gräns') && lines[3].includes(say('ai.change.storey.lowest')) && lines[3].includes(said('(12, 4)')), code + ': ' + lines[3]);
        assert.ok(lines[4].includes(said(say('ai.change.copy_elements.turned', { angle: '90', x: '6', y: '0' }))) && !lines[5].includes('360'), code + ': ' + lines[4] + ' | ' + lines[5]);
        assert.ok(lines[6].includes(say('ai.change.create_coverings.INSULATION')) && lines[6].includes(say('ai.change.create_coverings.bottom')), code + ': ' + lines[6]);
        assert.ok(lines[7].includes(say('ai.change.create_coverings.MEMBRANE')) && lines[7].includes(say('ai.change.create_coverings.top')), code + ': ' + lines[7]);
        assert.ok(lines[8].includes(say('ai.change.create_coverings.levels', { base: said('2.7'), top: '3' })), code + ': ' + lines[8]);
        assert.ok(lines[9].includes(say('ai.change.create_coverings.from', { base: said('2.7') })) && lines[10].includes(say('ai.change.create_coverings.up_to', { top: said('0.5') })), code + ': ' + lines[9] + ' | ' + lines[10]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python cuts a stairwell through a slab with insulation under it, makes a type of a column that a turned copy shares, and divides a room in two by a separation line, the spaces to the walls\' faces (core 1.33.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'K5-prov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 7', elevation: 20 }], grid: null });
    const corners = [[0, 0], [8, 0], [8, 5], [0, 5]];
    const steps = corners.map((start, i) => ['create_wall', { storey: 'Plan 7', start, end: corners[(i + 1) % 4], thickness: 0.2, height: 2.7, name: 'Vägg ' + (i + 1), type: null, partition: null, load_bearing: null, status: null }]);  // new-1 … new-4
    steps.push(['create_separation_line', { storey: 'Plan 7', start: [4, 0], end: [4, 5], name: 'Kök / vardagsrum' }],  // new-5
      ['create_spaces', { storey: 'Plan 7', rooms: [{ at: [2, 2.5], index: null, name: 'Kök', long_name: null }, { at: [6, 2.5], index: null, name: 'Vardagsrum', long_name: null }], height: null }],  // new-6, new-7
      ['create_slab', { storey: 'Plan 7', outline: corners, thickness: 0.25, name: 'Bjälklag K5', type: null, load_bearing: null, status: null }],  // new-8
      ['create_slab_opening', { slab_id: 'new-8', outline: null, at: [5, 1], width: 1.2, length: 3, depth: null, side: null, name: 'Trapphål' }],  // new-9
      ['create_coverings', { ids: ['new-8'], predefined_type: 'INSULATION', type: null, thickness: 0.1, height: null, side: 'bottom', name: 'Markisolering' }],  // new-10
      ['create_element', { storey: 'Plan 7', ifc_class: 'IfcColumn', predefined_type: null, object_type: null, type: null, name: 'Pelare K5', at: [10, 10], z: null, rotation: null,
        shape: { profile: 'rectangle', x: 0.3, y: 0.3, radius: null, outline: null, depth: 2.7, along: null }, stair: null, part_of: null, host: null }],  // new-11
      ['define_type_from_element', { id: 'new-11', name: 'C1 300x300' }],  // new-12
      ['copy_elements', { ids: ['new-11'], dx: 0, dy: 0, dz: null, angle: 90, about: [8, 8] }]);  // new-13
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    assert.equal(cs.refs, 13, 'the refs as the wheel numbers them');
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    const errors = (res.report.findings || []).filter((f) => f.level === 'error');
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const byRef = Object.fromEntries((res.report.created || []).filter((e) => e.ref).map((e) => [e.ref, e]));
    const classes = { 'new-5': 'IfcVirtualElement', 'new-6': 'IfcSpace', 'new-7': 'IfcSpace', 'new-9': 'IfcOpeningElement', 'new-10': 'IfcCovering', 'new-12': 'IfcColumnType', 'new-13': 'IfcColumn' };
    assert.deepEqual(Object.keys(classes).map((ref) => byRef[ref] && byRef[ref].ifc_class), Object.values(classes), 'the refs the panel gave: ' + JSON.stringify(res.report.created));
    const text = textOf(res);
    const lineOf = (id) => (text.match(new RegExp(`^#${id}=([^\\n]*)$`, 'm')) || [])[1] || '';
    /** A STEP line's attributes, split at its top level. @param {string} s */
    const args = (s) => { const body = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')); const out = []; let depth = 0; let cur = ''; let quoted = false;
      for (const c of body) { if (c === "'") quoted = !quoted; if (!quoted && c === '(') depth++; if (!quoted && c === ')') depth--; if (!quoted && !depth && c === ',') { out.push(cur); cur = ''; } else cur += c; }
      out.push(cur); return out; };
    const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
    // The separation line divides the room: two spaces, each bounded by it virtually, each to the walls' inner faces and the line (B-145).
    const line = byRef['new-5'].id;
    for (const ref of ['new-6', 'new-7']) {
      assert.ok(new RegExp(`=IFCRELSPACEBOUNDARY\\w*\\([^\\n]*#${byRef[ref].id},#${line},[^\\n]*\\.VIRTUAL\\.`).test(text), ref + ' bounded virtually by the line');
    }
    assert.ok(lineOf(line).startsWith('IFCVIRTUALELEMENT(') && lineOf(line).includes('vardagsrum'), 'the line: ' + lineOf(line));
    const gross = Array.from(text.matchAll(/IFCQUANTITYAREA\('GrossFloorArea',[^,]*,[^,]*,([-\d.E+]+)/g)).map((m) => Number(m[1]));
    assert.equal(gross.filter((v) => near(v, 3.9 * 4.8)).length, 2, 'both rooms 3.9 × 4.8 m inside the walls\' faces, not 4 × 5 m to their axes: ' + gross.join(', '));
    // The stairwell through the slab, and the insulation under it less the stairwell.
    const slab = byRef['new-8'].id; const opening = byRef['new-9'].id; const insulation = byRef['new-10'].id;
    assert.ok(lineOf(opening).includes('.OPENING.') && new RegExp(`=IFCRELVOIDSELEMENT\\([^\\n]*,#${slab},#${opening}\\);`).test(text), 'the opening voids the slab: ' + lineOf(opening));
    assert.ok(lineOf(insulation).endsWith('.INSULATION.);'), 'the insulation: ' + lineOf(insulation));
    assert.equal((text.match(new RegExp(`=IFCRELAGGREGATES\\([^\\n]*,#${slab},\\(([^)]*)\\)\\);`)) || [])[1], '#' + insulation, 'the insulation a part of the slab');
    const net = Array.from(text.matchAll(/IFCQUANTITYAREA\('NetArea',[^,]*,[^,]*,([-\d.E+]+)/g)).map((m) => Number(m[1]));
    assert.ok(net.filter((v) => near(v, 40 - 1.2 * 3)).length >= 2, 'the slab\'s and the insulation\'s net area less the stairwell: ' + net.join(', '));
    // The column's type with its shape, which the turned copy shares.
    const column = byRef['new-11'].id; const type = byRef['new-12'].id; const copy = byRef['new-13'].id;
    assert.ok(lineOf(type).includes("'C1 300x300'"), 'the type: ' + lineOf(type));
    const typed = (text.match(new RegExp(`=IFCRELDEFINESBYTYPE\\([^\\n]*\\(([^)]*)\\),#${type}\\);`)) || [])[1] || '';
    assert.deepEqual(typed.split(',').sort(), ['#' + column, '#' + copy].sort(), 'the column and its copy take the type: ' + typed);
    assert.ok(/=IFCMAPPEDITEM\(/.test(text) && /=IFCREPRESENTATIONMAP\(/.test(text), 'the shape mapped from the type');
    // The element's ObjectPlacement, its IfcLocalPlacement's RelativePlacement, and that IfcAxis2Placement3D's Location and RefDirection.
    const attr = (id, i) => String(args(lineOf(String(id).replace('#', '')))[i] || '');
    const numbers = (id) => attr(id, 0).replace(/[()]/g, '').split(',').map(Number);
    const place = (id) => { const a2p = attr(attr(id, 5), 1);
      return { pt: numbers(attr(a2p, 0)), dir: attr(a2p, 2) && attr(a2p, 2) !== '$' ? numbers(attr(a2p, 2)) : [1, 0, 0] }; };
    const was = place(column); const now = place(copy);
    assert.ok(near(now.pt[0] / was.pt[0], 0.6, 1e-6) && near(now.pt[1] / was.pt[1], 1, 1e-6), 'the copy turned about (8, 8) to (6, 10): ' + JSON.stringify([was, now]));
    assert.ok(near(was.dir[0], 1, 1e-6) && near(now.dir[0], 0, 1e-6) && near(now.dir[1], 1, 1e-6), 'and turned a quarter: ' + JSON.stringify([was.dir, now.dir]));
    return `spaces #${byRef['new-6'].id}, #${byRef['new-7'].id}, opening #${opening}, insulation #${insulation}, type #${type}`;
  }, 900000);

  /** The catalogue's terrain grid (create_terrain's first example): 5 × 5 heights 6 m apart from (-6, -6), one corner without. */
  const TERRAIN_ROWS = [[-0.6, -0.5, -0.4, -0.3, -0.2], [-0.4, -0.3, -0.2, -0.1, 0], [-0.2, -0.1, 0, 0.1, 0.2], [0, 0.1, 0.2, 0.3, 0.4], [0.2, 0.3, 0.4, 0.5, null]];
  const PLOT = [[-8, -6], [24, -6], [24, 20], [-8, 20]];

  test('ai class: create_terrain and cut_terrain keep every field, a ref for the terrain, and refuse what the core refuses (catalogue 1.30.0)', async (assert) => {
    const cs = withWall('terrain-check');
    const refused = refusedBy(cs);
    const ground = writeTools.call(cs, 'create_terrain', { grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS }, points: null, triangles: null, name: 'Ground' });
    assert.ok(ground.ok && ground.ref === 'new-2', JSON.stringify(ground));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_terrain', grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS }, points: null, triangles: null, name: 'Ground' }), 'the catalogue\'s first example');
    const knoll = { points: [[30, 0, 0.5], [40, 0, 0.8], [40, 10, 1.2], [30, 10, 0.9], [35, 5, 1.4]], triangles: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]] };
    assert.ok(writeTools.call(cs, 'create_terrain', Object.assign({ grid: null, name: 'Surveyed knoll' }, knoll)).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[3]), JSON.stringify(Object.assign({ tool: 'create_terrain', grid: null }, knoll, { name: 'Surveyed knoll' })), 'the catalogue\'s second example');
    assert.ok(writeTools.call(cs, 'create_terrain', { grid: { origin: [0, 0], step: 1, rows: [[0, 0], [null, 0]] } }).ok && cs.ops[4].name === null, 'three heights of a square make one triangle');
    let ops = cs.ops.length;
    const grid = (rows, more) => ({ grid: Object.assign({ origin: [0, 0], step: 1, rows }, more || {}) });
    for (const [args, words] of [[{}, 'give a grid'], [Object.assign(grid([[0, 0], [0, 0]]), { points: knoll.points }), 'not both'],
      [{ grid: [1, 2] }, 'grid must be {origin'], [grid([[0, 0], [0, 0]], { origin: [0] }), 'origin must be [x, y]'], [grid([[0, 0], [0, 0]], { step: 0 }), 'greater than zero'],
      [grid([[0, 0], [0, 0]], { step: 101 }), 'at most 100 m'], [grid([[0, 0]]), 'at least two rows'], [grid([[0], [0]]), 'as many heights, at least two'],
      [grid([[0, 0, 0], [0, 0]]), 'as many heights'], [grid([[0, 'high'], [0, 0]]), 'a height must be a number'], [grid([[0, null], [null, 0]]), 'make no triangle'],
      [grid(Array.from({ length: 2 }, () => new Array(50001).fill(0))), 'at most 100000 points'],
      [{ points: knoll.points }, 'give a grid'], [{ points: knoll.points.slice(0, 2), triangles: [[0, 1, 0]] }, 'at least three [x, y, z]'],
      [{ points: [[0, 0], [1, 0, 0], [0, 1, 0]], triangles: [[0, 1, 2]] }, 'each point must be [x, y, z]'],
      [{ points: knoll.points, triangles: [[0, 1, 5]] }, 'three indices of points from 0 to 4'], [{ points: knoll.points, triangles: [[0, 1, 1.5]] }, 'three indices'],
      [{ points: [[0, 0, 0], [1, 0, 1], [2, 0, 2]], triangles: [[0, 1, 2]] }, 'stands on edge seen from above']]) {
      assert.ok(refused('create_terrain', args).includes(words), `${words}: ${refused('create_terrain', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const cut = writeTools.call(cs, 'cut_terrain', { id: 'new-2', outline: [[0, 0], [12, 0], [12, 8], [0, 8], [0, 0]], level: null });
    assert.ok(cut.ok && !cut.ref && cs.refs === 4, 'a change without a ref: ' + JSON.stringify(cut));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'cut_terrain', id: 'new-2', outline: [[0, 0], [12, 0], [12, 8], [0, 8]], level: null }), 'the catalogue\'s first example, the closing corner dropped');
    assert.ok(writeTools.call(cs, 'cut_terrain', { id: GUID, outline: [[33, 3], [37, 3], [37, 7], [33, 7]], level: 1 }).ok && cs.ops[ops + 1].level === 1, 'a terrain of the model laid flat');
    ops = cs.ops.length;
    for (const [args, words] of [[{ outline: [[0, 0], [1, 0], [1, 1]] }, 'id is required'], [{ id: 'new-1', outline: [[0, 0], [1, 0], [1, 1]] }, 'new-1 is not a terrain'],
      [{ id: 'new-9', outline: [[0, 0], [1, 0], [1, 1]] }, 'not a ref'], [{ id: 'new-2' }, 'outline must be at least three'], [{ id: 'new-2', outline: [[0, 0], [1, 0]] }, 'outline must be at least three'],
      [{ id: 'new-2', outline: [[0, 0], [2, 2], [2, 0], [0, 2]] }, 'crosses itself'], [{ id: 'new-2', outline: [[0, 0], [1, 0], [2, 0]] }, 'crosses itself'],
      [{ id: 'new-2', outline: [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]] }, 'encloses no area'], [{ id: 'new-2', outline: [[0, 0], [1, 0], [1, 1]], level: 'flat' }, 'level must be a number'],
      [{ id: 'new-2', outline: Array.from({ length: 501 }, (_, i) => [Math.cos(i / 80), Math.sin(i / 80)]) }, 'at most 500']]) {
      assert.ok(refused('cut_terrain', args).includes(words), `${words}: ${refused('cut_terrain', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: create_building, a storey\'s building, create_existing_building and create_property_line are checked as the core checks them, with a ref each (catalogue 1.30.0)', async (assert) => {
    const cs = withWall('site-check');
    const refused = refusedBy(cs);
    const garage = writeTools.call(cs, 'create_building', { name: ' Garage ', long_name: 'Garage and store', description: null, at: [20, 2], elevation: -0.3, rotation: 90 });
    assert.ok(garage.ok && garage.ref === 'new-2', JSON.stringify(garage));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_building', name: 'Garage', long_name: 'Garage and store', description: null, at: [20, 2], elevation: -0.3, rotation: 90 }), 'the catalogue\'s example');
    assert.ok(writeTools.call(cs, 'create_building', { name: 'Hus B' }).ok && JSON.stringify(writeTools.toWheel(cs)[3]) === JSON.stringify({ tool: 'create_building', name: 'Hus B', long_name: null, description: null, at: null, elevation: null, rotation: null }), 'every field, null when not given');
    let ops = cs.ops.length;
    for (const [args, words] of [[{}, 'a building needs a name'], [{ name: '  ' }, 'a building needs a name'], [{ name: 'Hus/B' }, 'cannot have a slash'],
      [{ name: 'garage' }, 'makes a building named garage already'], [{ name: 'C', at: [1] }, 'at must be [x, y]'], [{ name: 'C', elevation: 201 }, 'at most 200 m above or below'],
      [{ name: 'C', rotation: 'north' }, 'rotation must be a number (degrees)']]) {
      assert.ok(refused('create_building', args).includes(words), `${words}: ${refused('create_building', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // The storeys of a building: by its ref, its id, its GlobalId or its name, on the step only when given.
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null, building: 'new-2' }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'create_storeys_and_grid', storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null, building: 'new-2' }), 'the building\'s ref');
    for (const building of [7, GUID, 'Testhuset']) assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 2', elevation: 3 }], building }).ok && cs.ops[cs.ops.length - 1].building === building, 'building ' + building);
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 3', elevation: 6 }], building: null }).ok && !('building' in cs.ops[cs.ops.length - 1]), 'without a building, as before');
    assert.ok(writeTools.call(cs, 'create_wall', { storey: 'Garage/Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.5 }).ok, 'a storey named building/storey');
    // An existing building: a volume of its own building, or in the site.
    const neighbour = writeTools.call(cs, 'create_existing_building', { name: "Neighbour's house", outline: [[-5, 11], [-1, 11], [-1, 16], [-5, 16]], base: null, height: 6.5, top: null, status: null, building: null });
    assert.ok(neighbour.ok && neighbour.ref === 'new-5', JSON.stringify(neighbour));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[cs.ops.length - 1]), JSON.stringify({ tool: 'create_existing_building', name: "Neighbour's house", outline: [[-5, 11], [-1, 11], [-1, 16], [-5, 16]], base: null, height: 6.5, top: null, status: null, building: null }), 'the catalogue\'s first example');
    assert.ok(writeTools.call(cs, 'create_existing_building', { name: 'Old shed', outline: [[14, 10], [17, 10], [17, 12.5], [14, 12.5]], base: 0.4, top: 3, status: 'demolish', building: false }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[cs.ops.length - 1]), JSON.stringify({ tool: 'create_existing_building', name: 'Old shed', outline: [[14, 10], [17, 10], [17, 12.5], [14, 12.5]], base: 0.4, height: null, top: 3, status: 'DEMOLISH', building: false }), 'the catalogue\'s second example, the status in capitals');
    assert.ok(writeTools.call(cs, 'create_existing_building', { name: 'Old/shed', outline: [[0, 0], [1, 0], [1, 1]], top: 2, building: false }).ok, 'a slash in the name of a volume in the site');
    assert.ok(writeTools.call(cs, 'create_existing_building', { name: 'Old shed', outline: [[0, 0], [1, 0], [1, 1]], height: 2 }).ok, 'a building of the name of a volume in the site');
    ops = cs.ops.length;
    const box = [[0, 0], [4, 0], [4, 3], [0, 3]];
    for (const [args, words] of [[{ outline: box, height: 3 }, 'an existing building needs a name'], [{ name: 'Hus/C', outline: box, height: 3 }, 'cannot have a slash'],
      [{ name: 'GARAGE', outline: box, height: 3 }, 'makes a building named GARAGE already'], [{ name: "neighbour's house", outline: box, height: 3 }, 'already'],
      [{ name: 'C', outline: box, height: 3, building: 0 }, 'building must hold'], [{ name: 'C', height: 3 }, 'outline must be at least three'],
      [{ name: 'C', outline: [[0, 0], [4, 3], [4, 0], [0, 3]], height: 3 }, 'crosses itself'], [{ name: 'C', outline: [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05]], height: 3 }, 'encloses no area'],
      [{ name: 'C', outline: box }, 'give height'], [{ name: 'C', outline: box, height: 3, top: 3 }, 'give height'], [{ name: 'C', outline: box, height: 0 }, 'greater than zero'],
      [{ name: 'C', outline: box, height: 0.05 }, '0.1 to 200 m high'], [{ name: 'C', outline: box, height: 201 }, '0.1 to 200 m high'],
      [{ name: 'C', outline: box, base: 2, top: 2.05 }, '0.1 to 200 m high'], [{ name: 'C', outline: box, base: -201, height: 3 }, 'base must be at most 200 m'],
      [{ name: 'C', outline: box, top: 401 }, 'top must be -200 to 400 m'], [{ name: 'C', outline: box, height: 3, status: 'OLD' }, 'status must be NEW, EXISTING, DEMOLISH, TEMPORARY']]) {
      assert.ok(refused('create_existing_building', args).includes(words), `${words}: ${refused('create_existing_building', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    for (const [args, words] of [[{ storeys: [{ name: 'Plan 4' }], building: 'new-5' }, 'the volume of an existing building'], [{ storeys: [{ name: 'Plan 4' }], building: 'new-1' }, 'building new-1 is not a building'],
      [{ storeys: [{ name: 'Plan 4' }], building: 'new-99' }, 'not a ref'], [{ storeys: [{ name: 'Plan 4' }], building: 0 }, 'building must hold'], [{ storeys: [{ name: 'Plan 4' }], building: true }, 'building is a building\'s name']]) {
      assert.ok(refused('create_storeys_and_grid', args).includes(words), `${words}: ${refused('create_storeys_and_grid', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // The plot's lines.
    const boundary = writeTools.call(cs, 'create_property_line', { outline: PLOT, points: null, kind: 'boundary', name: null, land_id: 'Exampleton 1:1' });
    assert.ok(boundary.ok && boundary.ref === 'new-9', JSON.stringify(boundary));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'create_property_line', outline: PLOT, points: null, kind: 'boundary', name: null, land_id: 'Exampleton 1:1' }), 'the catalogue\'s first example');
    assert.ok(writeTools.call(cs, 'create_property_line', { outline: null, points: [[-8, -2], [24, -2]], kind: 'SETBACK', name: 'Building line, street', land_id: null }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops + 1]), JSON.stringify({ tool: 'create_property_line', outline: null, points: [[-8, -2], [24, -2]], kind: 'setback', name: 'Building line, street', land_id: null }), 'the catalogue\'s second example');
    assert.ok(writeTools.call(cs, 'create_property_line', { points: [[0, 0], [0, 0.01]] }).ok && cs.ops[ops + 2].kind === null, 'the boundary by default, min_wall_length long');
    ops = cs.ops.length;
    for (const [args, words] of [[{}, 'one of them'], [{ outline: PLOT, points: [[0, 0], [1, 0]] }, 'one of them'], [{ outline: PLOT, kind: 'fence' }, 'kind must be boundary, setback or easement'],
      [{ outline: [[0, 0], [1, 0]] }, 'outline must be at least three'], [{ points: [[0, 0]] }, 'points must be at least two'], [{ points: [[0, 0], [1]] }, 'points must be [x, y]'],
      [{ points: [[0, 0], [1, 0], [1, 0], [2, 0]] }, 'two points in a row are the same'], [{ outline: [[0, 0], [1, 0], [1, 0], [1, 1]] }, 'two points in a row are the same'],
      [{ points: [[0, 0], [2, 2], [2, 0], [0, 2]] }, 'the line crosses itself'], [{ points: [[0, 0], [2, 0], [1, 0]] }, 'the line crosses itself'], [{ points: [[0, 0], [0.005, 0]] }, 'shorter than 0.01 m'],
      [{ outline: [[0, 0], [2, 2], [2, 0], [0, 2]] }, 'the outline crosses itself'], [{ outline: [[0, 0], [0.05, 0], [0.05, 0.05]] }, 'encloses no area'],
      [{ points: Array.from({ length: 501 }, (_, i) => [i, 0]) }, 'at most 500 corners']]) {
      assert.ok(refused('create_property_line', args).includes(words), `${words}: ${refused('create_property_line', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // A terrain's ref, a building's and a plot line's name no slab and no element to make a type of.
    writeTools.call(cs, 'create_terrain', { grid: { origin: [0, 0], step: 1, rows: [[0, 0], [0, 0]] } });  // new-12
    assert.ok(refused('create_slab_opening', { slab_id: 'new-12', at: [0, 0], width: 1, length: 1 }).includes('is not a slab'), 'a terrain is no slab');
    assert.ok(refused('define_type_from_element', { id: 'new-2' }).includes('not a building element') && refused('define_type_from_element', { id: 'new-9' }).includes('not a building element'), 'a building and a plot line are no elements');
    // dm_changeset's refs shifted, and the building named by its GlobalId for a server; a name and create_existing_building's flag stay.
    assert.equal(JSON.stringify(writeTools.rebase({ storeys: [], building: 'new-1' }, 3)), JSON.stringify({ storeys: [], building: 'new-4' }), 'dm_changeset\'s building shifted');
    assert.equal(JSON.stringify(writeTools.rebase({ storeys: [], building: 'Hus B' }, 3)), JSON.stringify({ storeys: [], building: 'Hus B' }), 'a building\'s name kept');
    assert.equal(JSON.stringify(writeTools.rebase({ id: 'new-1', outline: [[0, 0], [1, 0], [1, 1]], level: null }, 3)), JSON.stringify({ id: 'new-4', outline: [[0, 0], [1, 0], [1, 1]], level: null }), 'cut_terrain\'s terrain shifted');
    const swapped = writeTools.withGuids([{ tool: 'create_storeys_and_grid', building: 12 }, { tool: 'create_existing_building', building: false }, { tool: 'create_storeys_and_grid', building: 'Hus B' }, { tool: 'cut_terrain', id: 12 }], (id) => (id === 12 ? GUID : null));
    assert.deepEqual(swapped.map((op) => op.tool === 'cut_terrain' ? op.id : op.building), [GUID, false, 'Hus B', GUID], 'a building and a terrain named by their GlobalIds for a server');
    return 'ok';
  });

  test('ai class: set_properties takes every kind of property and materials and profiles, as the core checks them (catalogue 1.41.0)', async (assert) => {
    const cs = withWall('kinds-check');
    const refused = refusedBy(cs);
    const kinds = [{ name: 'B', value: { lower: 0.3, upper: 0.6, set_point: 0.45 } }, { name: 'L', value: { list: ['A', 'B'] } }, { name: 'T', value: { defining: [1, 2], defined: [0.9, 0.8] } },
      { name: 'R', value: { material: 'Concrete' } }, { name: 'C', value: { properties: { Red: 40, Name: 'Grå' } } }, { name: 'E', value: ['NEW', 'EXISTING'] }];
    assert.ok(writeTools.call(cs, 'set_properties', { ids: ['new-1'], pset: 'SE-Prov_Slag', properties: kinds }).ok);
    const op = cs.ops[cs.ops.length - 1];
    assert.deepEqual(op.properties, { B: { lower: 0.3, upper: 0.6, set_point: 0.45 }, L: { list: ['A', 'B'] }, T: { defining: [1, 2], defined: [0.9, 0.8] }, R: { material: 'Concrete' }, C: { properties: { Red: 40, Name: 'Grå' } }, E: ['NEW', 'EXISTING'] });
    const text = writeTools.describe(op);
    for (const words of ['0,3–0,6 (0,45)', '[A, B]', '1 → 0,9', 'Concrete', 'Red 40']) assert.ok(text.includes(words), `${words}: ${text}`);
    assert.ok(writeTools.call(cs, 'set_properties', { materials: ['Oak'], pset: 'Pset_MaterialCommon', properties: [{ name: 'MassDensity', value: 700 }] }).ok && !('ids' in cs.ops[cs.ops.length - 1]), 'on a material, without ids');
    assert.ok(writeTools.describe(cs.ops[cs.ops.length - 1]).includes('Oak'), 'the material named');
    assert.ok(writeTools.call(cs, 'set_properties', { ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { set_point: 1 } }] }).ok, 'a set point alone (core 1.87.0)');
    const ops = cs.ops.length;
    for (const [args, words] of [[{ pset: 'P', properties: [{ name: 'a', value: 1 }] }, 'give ids, materials or profiles'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { lower: 2, upper: 1 } }] }, 'the lower bound 2 is above the upper 1'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { defining: [1, 1], defined: [2, 3] } }] }, 'each defining value is given once'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { defining: [1], defined: [2, 3] } }] }, 'two lists of equal length'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { lower: 1, list: [1] } }] }, 'a value given as an object is one of'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { properties: { b: { properties: { c: 1 } } } } }] }, 'a complex property inside a complex property'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: { list: [] } }] }, 'list is a list of 1 to 250'],
      [{ ids: ['new-1'], pset: 'P', properties: [{ name: 'a', value: '3 m' }] }, 'without its unit']]) {
      assert.ok(refused('set_properties', args).includes(words), `${words}: ${refused('set_properties', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: set_properties takes a complex property of every kind one level deep and an enumeration\'s several values, as Ändra gives them (PLAN 19 d)', async (assert) => {
    const cs = withWall('complex-check');
    const refused = refusedBy(cs);
    const complex = { properties: { Range: { lower: 50, upper: 65 }, Phases: ['L1', 'L2', 'L3'], Points: { list: [1, 2.5] }, Curve: { defining: [0, 1], defined: [0, 0.5] },
      Doc: { reference: 345 }, Grout: { material: 'Betong' }, Note: 'Prov', Matt: true } };
    assert.ok(writeTools.call(cs, 'set_properties', { ids: ['new-1'], pset: 'Pset_ProvKomplex', properties: [{ name: 'Frequency', value: complex }, { name: 'ConductorFunction', value: ['PHASE_L2', 'PHASE_L3'] }] }).ok);
    const op = cs.ops[cs.ops.length - 1];
    assert.deepEqual([op.tool, op.pset, op.properties], ['set_properties', 'Pset_ProvKomplex', { Frequency: complex, ConductorFunction: ['PHASE_L2', 'PHASE_L3'] }], 'the step as Ändra makes it');
    const text = writeTools.describe(op);
    for (const words of ['Range 50–65', 'Phases L1 | L2 | L3', 'Points [1; 2,5]', 'Curve 0 → 0; 1 → 0,5', 'Doc #345', 'Grout Betong', 'PHASE_L2 | PHASE_L3']) assert.ok(text.includes(words), `${words}: ${text}`);
    const ops = cs.ops.length;
    for (const [value, words] of [[{ properties: { a: [] } }, 'is a list of 1 to'], [{ properties: { a: { lower: true } } }, 'lower is a number'], [{ properties: {} }, 'properties is an object of names and values'],
      [['A', { list: [1] }], 'a value is a text, a number or true/false'], [{ properties: { a: { reference: 1, material: 'Betong' } } }, 'not both']]) {
      const why = refused('set_properties', { ids: ['new-1'], pset: 'Pset_ProvKomplex', properties: [{ name: 'Frequency', value }] });
      assert.ok(why.includes(words), `${words}: ${why}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: radial grids and arc axes, and sets taken off materials and profiles, as the core checks them (catalogue 1.43.0)', async (assert) => {
    const cs = withWall('radial-check');
    const refused = refusedBy(cs);
    const rotunda = writeTools.call(cs, 'create_grid', { name: 'Rotunda grid', container: 'Plan 1', radial: { center: [6, 5], radii: [4, 8], angles: [0, 45, 90, 135, 180], start_angle: 0, end_angle: 180, inner: 2 } });
    assert.ok(rotunda.ok, JSON.stringify(rotunda));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_grid', name: 'Rotunda grid', container: 'Plan 1', storeys: null, rectangular: null,
      radial: { center: [6, 5], radii: [4, 8], angles: [0, 45, 90, 135, 180], start_angle: 0, end_angle: 180, inner: 2, outer: null }, u_axes: null, v_axes: null, origin: null, rotation: null }), 'radial on the step, between rectangular and the axes');
    assert.ok(writeTools.call(cs, 'create_grid', { name: 'Ring', container: 'Plan 1', u_axes: [{ tag: 'A', arc: { radius: 3 } }], v_axes: [{ tag: '1', start: [0, 0], end: [5, 0] }] }).ok, 'a full circle as an axis');
    assert.deepEqual(cs.ops[3].u_axes, [{ tag: 'A', arc: { center: null, radius: 3, start_angle: null, end_angle: null } }]);
    assert.ok(!('radial' in cs.ops[3]), 'no radial where none was given');
    assert.ok(writeTools.call(cs, 'edit_grid', { grid: 'new-2', changes: [{ add: 'u', tag: 'C', arc: { center: [6, 5], radius: 10, start_angle: 0, end_angle: 180 } }, { tag: 'A', move: [0, 0.5] }] }).ok);
    assert.deepEqual(cs.ops[4].changes[0], { add: 'u', tag: 'C', arc: { center: [6, 5], radius: 10, start_angle: 0, end_angle: 180 } });
    const ops = cs.ops.length;
    const grid = (radial) => refused('create_grid', { name: 'G', container: 'Plan 1', radial });
    for (const [radial, words] of [[{ radii: [], angles: [0] }, 'radial.radii is a list'], [{ radii: [4, 4], angles: [0] }, 'each at least 0.01 beyond'],
      [{ radii: [4], angles: [90, 0] }, 'increasing'], [{ radii: [4], angles: [0, 360] }, 'within less than 360'], [{ radii: [4], angles: [0], start_angle: 0 }, 'both, or neither'],
      [{ radii: [4], angles: [0, 200], start_angle: 0, end_angle: 180 }, 'within start_angle and end_angle'], [{ radii: [4], angles: [0], inner: 5, outer: 3 }, 'beyond inner']]) {
      assert.ok(grid(radial).includes(words), `${words}: ${grid(radial)}`);
    }
    assert.ok(refused('create_grid', { name: 'G', container: 'Plan 1', radial: { radii: [4], angles: [0] }, rectangular: { x_spacing: 1, x_count: 1, y_spacing: 1, y_count: 1 } }).includes('one of them'));
    assert.ok(refused('create_grid', { name: 'G', container: 'Plan 1', u_axes: [{ tag: 'A', arc: { radius: 3, start_angle: 0, end_angle: 0.1 } }], v_axes: [{ tag: '1', start: [0, 0], end: [5, 0] }] }).includes('at least 0.01 m long'));
    assert.ok(refused('create_grid', { name: 'G', container: 'Plan 1', u_axes: [{ tag: 'A', start: [0, 0], end: [0, 5], arc: { radius: 3 } }], v_axes: [{ tag: '1', start: [0, 0], end: [5, 0] }] }).includes('not both'));
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    assert.ok(writeTools.call(cs, 'remove_psets', { materials: ['Oak'], psets: ['Pset_MechanicalBeamInPlane'], confirm: true }).ok, 'a standard set off a material');
    assert.deepEqual(cs.ops[ops], { tool: 'remove_psets', materials: ['Oak'], psets: ['Pset_MechanicalBeamInPlane'], confirm: true });
    assert.ok(writeTools.call(cs, 'remove_properties', { profiles: ['IPE 300'], pset: 'Pset_ProfileMechanical', properties: ['CrossSectionArea'], confirm: true }).ok);
    assert.deepEqual(cs.ops[ops + 1], { tool: 'remove_properties', profiles: ['IPE 300'], pset: 'Pset_ProfileMechanical', properties: ['CrossSectionArea'], confirm: true });
    assert.ok(refused('remove_properties', { pset: 'P', properties: ['A'], confirm: true }).includes('give ids, materials or profiles'));
    assert.ok(refused('remove_psets', { psets: ['Pset_WallCommon'], confirm: true }).includes('never the whole model'), 'a standard set never off the whole model');
    assert.ok(refused('remove_psets', { materials: [], psets: ['X'], confirm: true }).includes('materials is a list'));
    for (const op of cs.ops.slice(2)) { const line = writeTools.describe(op); assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line), line); }
    assert.ok(writeTools.describe(cs.ops[2]).includes('180'), writeTools.describe(cs.ops[2]));
    assert.ok(writeTools.describe(cs.ops[ops]).includes('Oak'), writeTools.describe(cs.ops[ops]));
    return 'ok';
  });

  test('ai class: create_spatial is checked as the core checks it, its refs named by later steps (catalogue 1.42.0, PLAN 27 c)', async (assert) => {
    const cs = withWall('spatial-check');
    const refused = refusedBy(cs);
    const road = writeTools.call(cs, 'create_spatial', { ifc_class: 'ifcroad', parent: 'Site', name: ' Access road ', at: [0, 60], elevation: 0, rotation: 0 });
    assert.ok(road.ok && road.ref === 'new-2', JSON.stringify(road));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_spatial', ifc_class: 'IfcRoad', parent: 'Site', name: 'Access road', long_name: null, description: null,
      predefined_type: null, object_type: null, usage_type: null, at: [0, 60], elevation: 0, rotation: 0 }), 'every field, the class as the catalogue spells it, a zero kept');
    assert.ok(writeTools.call(cs, 'create_spatial', { ifc_class: 'IfcRoadPart', parent: 'new-2', name: 'Carriageway', predefined_type: 'carriageway', usage_type: 'longitudinal' }).ok, 'a part of the road by its ref');
    assert.equal(cs.ops[3].predefined_type, 'CARRIAGEWAY');
    assert.equal(cs.ops[3].usage_type, 'LONGITUDINAL');
    assert.ok(writeTools.call(cs, 'create_spatial', { ifc_class: 'IfcBuilding', parent: 'project', name: 'Depot' }).ok && cs.ops[4].parent === null, '"project" is the IfcProject');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { building: 'new-4', storeys: [{ name: 'Depot 1', elevation: 0 }], grid: null }).ok, 'storeys in the building it made');
    assert.ok(writeTools.call(cs, 'create_grid', { name: 'Road grid', container: 'new-2', rectangular: { x_spacing: 10, x_count: 2, y_spacing: 10, y_count: 1 } }).ok, 'a grid in the road');
    const ops = cs.ops.length;
    for (const [args, words] of [[{ ifc_class: 'IfcWall', name: 'W' }, 'ifc_class is one of'], [{ ifc_class: 'IfcFacilityPart', name: 'P' }, 'IfcFacilityPart is abstract'],
      [{ ifc_class: 'IfcSpace' }, 'an IfcSpace needs a name'], [{ ifc_class: 'IfcSpace', name: 'S', parent: 'new-1' }, 'parent new-1 is not the project or a spatial element'],
      [{ ifc_class: 'IfcSpace', name: 'S', predefined_type: 'USERDEFINED' }, 'needs object_type'], [{ ifc_class: 'IfcSpace', name: 'S', usage_type: 'REGION' }, 'only for a facility\'s part'],
      [{ ifc_class: 'IfcRoadPart', name: 'S', usage_type: 'SIDEWAYS' }, 'usage_type is one of'], [{ ifc_class: 'IfcSite', name: 'S', elevation: 300 }, 'at most 200 m']]) {
      assert.ok(refused('create_spatial', args).includes(words), `${words}: ${refused('create_spatial', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const said = writeTools.describe(cs.ops[3]);
    assert.ok(said.includes('IfcRoadPart (CARRIAGEWAY)') && said.includes('Carriageway') && said.includes('new-2'), said);
    assert.ok(writeTools.describe(cs.ops[4]).includes(i18n.t('ai.change.create_spatial.project')), writeTools.describe(cs.ops[4]));
    return 'ok';
  });

  test('ai class: create_site, create_grid and edit_grid are checked as the core checks them, a building in a site (catalogue 1.39.0)', async (assert) => {
    const cs = withWall('grid-check');
    const refused = refusedBy(cs);
    const plot = writeTools.call(cs, 'create_site', { name: ' North plot ', long_name: 'The plot north of the road', at: [0, 80], elevation: 1.5 });
    assert.ok(plot.ok && plot.ref === 'new-2', JSON.stringify(plot));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[2]), JSON.stringify({ tool: 'create_site', name: 'North plot', long_name: 'The plot north of the road', description: null, at: [0, 80], elevation: 1.5, rotation: null }), 'every field, null when not given');
    assert.ok(writeTools.call(cs, 'create_building', { name: 'Barn', site: 'new-2' }).ok && cs.ops[3].site === 'new-2', 'a building in the site by its ref');
    assert.ok(writeTools.call(cs, 'create_building', { name: 'Shed' }).ok && !('site' in cs.ops[4]), 'without a site, as before');
    let ops = cs.ops.length;
    for (const [tool, args, words] of [['create_site', {}, 'a site needs a name'], ['create_site', { name: 'north PLOT' }, 'makes a site named north PLOT already'],
      ['create_site', { name: 'S', elevation: 300 }, 'at most 200 m'], ['create_building', { name: 'C', site: 'new-1' }, 'site new-1 is not a site'],
      ['create_building', { name: 'C', site: true }, "site is a site's name"]]) {
      assert.ok(refused(tool, args).includes(words), `${words}: ${refused(tool, args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const grid = writeTools.call(cs, 'create_grid', { name: 'Plot grid', container: 'new-2', storeys: null, rectangular: { x_spacing: 10, x_count: 3, y_spacing: 10, y_count: 2 }, origin: [-5, -5], rotation: 15 });
    assert.ok(grid.ok && grid.ref === 'new-5', JSON.stringify(grid));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'create_grid', name: 'Plot grid', container: 'new-2', storeys: null, rectangular: { x_spacing: 10, x_count: 3, y_spacing: 10, y_count: 2 }, u_axes: null, v_axes: null, origin: [-5, -5], rotation: 15 }));
    const u = [{ tag: 'A', start: [0, -1], end: [0, 11] }, { tag: 'B', start: [6, -1], end: [6, 11] }];
    const v = [{ tag: '1', start: [-1, 0], end: [13, 0] }];
    assert.ok(writeTools.call(cs, 'create_grid', { name: 'Frame grid', container: 'Building', storeys: ['Building/Plan 1'], u_axes: u, v_axes: v }).ok, 'axis by axis, in a building by its name');
    ops = cs.ops.length;
    for (const [args, words] of [[{ container: 'new-2', rectangular: { x_spacing: 1, x_count: 1, y_spacing: 1, y_count: 1 } }, 'a grid needs a name'],
      [{ name: 'plot GRID', container: 'new-2', rectangular: { x_spacing: 1, x_count: 1, y_spacing: 1, y_count: 1 } }, 'makes a grid named plot GRID already'],
      [{ name: 'G', rectangular: { x_spacing: 1, x_count: 1, y_spacing: 1, y_count: 1 } }, 'container is required'],
      [{ name: 'G', container: 'new-1', rectangular: { x_spacing: 1, x_count: 1, y_spacing: 1, y_count: 1 } }, 'container new-1 is not a site'],
      [{ name: 'G', container: 'new-2' }, 'one of them'], [{ name: 'G', container: 'new-2', rectangular: { x_spacing: 1, x_count: 1, y_spacing: 1, y_count: 1 }, u_axes: u, v_axes: v }, 'one of them'],
      [{ name: 'G', container: 'new-2', rectangular: { x_spacing: 1, x_count: 1.5, y_spacing: 1, y_count: 1 } }, 'whole numbers, at most 100'],
      [{ name: 'G', container: 'new-2', rectangular: { x_spacing: 0, x_count: 1, y_spacing: 1, y_count: 1 } }, 'greater than zero'],
      [{ name: 'G', container: 'new-2', u_axes: u, v_axes: [] }, 'v_axes is a list of 1 to 101'],
      [{ name: 'G', container: 'new-2', u_axes: u, v_axes: [{ tag: 'A', start: [0, 0], end: [1, 0] }] }, 'two axes tagged A'],
      [{ name: 'G', container: 'new-2', u_axes: u, v_axes: [{ tag: '1', start: [0, 0], end: [0.005, 0] }] }, 'at least 0.01 m long'],
      [{ name: 'G', container: 'new-2', u_axes: u, v_axes: [{ start: [0, 0], end: [1, 0] }] }, 'needs a tag']]) {
      assert.ok(refused('create_grid', args).includes(words), `${words}: ${refused('create_grid', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const changes = [{ tag: 'B', move: [0.6, 0] }, { tag: '3', rename: '4' }, { add: 'v', tag: '3', start: [-1, 7.5], end: [13, 7.5] }, { remove: 'C' }];
    assert.ok(writeTools.call(cs, 'edit_grid', { grid: 'new-5', changes }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'edit_grid', grid: 'new-5', changes }), 'the catalogue\'s example');
    ops = cs.ops.length;
    for (const [args, words] of [[{ changes }, 'grid is required'], [{ grid: 'new-2', changes }, 'grid new-2 is not a grid'], [{ grid: 'new-5', changes: [] }, 'changes is a list of 1 to 101'],
      [{ grid: 'new-5', changes: [{ tag: 'A' }] }, 'needs move [dx, dy] or rename'], [{ grid: 'new-5', changes: [{ tag: 'A', move: [0, 0] }] }, 'is [0, 0]'],
      [{ grid: 'new-5', changes: [{ add: 'w', tag: 'D', start: [0, 0], end: [1, 0] }] }, 'add is u or v']]) {
      assert.ok(refused('edit_grid', args).includes(words), `${words}: ${refused('edit_grid', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // A measurement kept in the model (catalogue 1.40.0, F623 a).
    const dim = writeTools.call(cs, 'create_dimension', { container: 'Building/Plan 1', points: [[0, 0, 0], [6, 0, 0], [6, 5, 0]], name: 'Kedja' });
    assert.ok(dim.ok, JSON.stringify(dim));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'create_dimension', container: 'Building/Plan 1', points: [[0, 0, 0], [6, 0, 0], [6, 5, 0]], name: 'Kedja', description: null }));
    ops = cs.ops.length;
    for (const [args, words] of [[{ points: [[0, 0, 0], [1, 0, 0]] }, 'container is required'], [{ container: 'new-5', points: [[0, 0, 0], [1, 0, 0]] }, 'container new-5 is not a site'],
      [{ container: 'S', points: [[0, 0, 0]] }, 'points is a list of 2 to 100'], [{ container: 'S', points: [[0, 0], [1, 0]] }, 'point 1 must be [x, y, z]'],
      [{ container: 'S', points: [[0, 0, 0], [0, 0, 0.0005]] }, 'less than 1 mm apart']]) {
      assert.ok(refused('create_dimension', args).includes(words), `${words}: ${refused('create_dimension', args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const texts = cs.ops.slice(2).map((op) => writeTools.describe(op)).join(' | ');
    for (const words of ['North plot', 'Plot grid', 'B', said('0.6'), '11']) assert.ok(texts.includes(words), `${words}: ${texts}`);
    return 'ok';
  });

  test('ai class: terrains, cuts, buildings, existing buildings and plot lines are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('site-languages');
    const calls = [['create_terrain', { grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS }, name: 'Mark' }],
      ['create_terrain', { points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], triangles: [[0, 1, 2]] }],
      ['cut_terrain', { id: 'new-2', outline: [[0, 0], [12, 0], [12, 8], [0, 8]] }],
      ['cut_terrain', { id: 'new-2', outline: [[0, 0], [12, 0], [12, 8], [0, 8]], level: 1 }],
      ['create_building', { name: 'Garage', long_name: 'Garage och förråd', at: [20, 2], elevation: -0.3, rotation: 90 }],
      ['create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], building: 'new-4' }],
      ['create_existing_building', { name: 'Grannhuset', outline: [[-5, 11], [-1, 11], [-1, 16], [-5, 16]], height: 6.5 }],
      ['create_existing_building', { name: 'Förrådet', outline: [[14, 10], [17, 10], [17, 12.5], [14, 12.5]], base: 0.4, top: 3, status: 'DEMOLISH', building: false }],
      ['create_property_line', { outline: PLOT, land_id: 'Exempelby 1:1' }],
      ['create_property_line', { points: [[-8, -2], [24, -2]], kind: 'setback', name: 'Mot gatan' }]];
    for (const [name, args] of calls) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(2).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        const say = (key, p) => i18n.t(key, p);
        assert.ok(lines[0].startsWith('new-2') && lines[0].includes('Mark') && lines[0].includes(said(say('ai.change.create_terrain.grid', { rows: '5', columns: '5', step: '6', x: '-6', y: '-6' }))), code + ': ' + lines[0]);
        assert.ok(lines[1].startsWith('new-3') && lines[1].includes(say('ai.change.create_terrain.points', { points: '3', triangles: '1' })), code + ': ' + lines[1]);
        assert.equal(lines[2], say('ai.change.cut_terrain', { id: 'new-2', corners: '4' }), code + ': ' + lines[2]);
        assert.equal(lines[3], say('ai.change.cut_terrain.level', { id: 'new-2', corners: '4', level: '1' }), code + ': ' + lines[3]);
        assert.ok(lines[4].startsWith('new-4') && lines[4].includes('Garage (Garage och förråd)') && lines[4].includes(said('(20, 2)')) && lines[4].includes(said('-0.3')) && lines[4].endsWith(say('ai.change.create_building.rotation', { angle: '90' })), code + ': ' + lines[4]);
        assert.ok(lines[5].endsWith(say('ai.change.create_storeys_and_grid.building', { building: 'new-4' })), code + ': ' + lines[5]);
        assert.ok(lines[6].startsWith('new-5') && lines[6].includes('Grannhuset') && lines[6].includes(say('ai.change.create_existing_building.height', { height: said('6.5') }) + say('ai.change.create_existing_building.ground'))
          && !lines[6].includes(say('ai.change.status.existing')), code + ': ' + lines[6]);
        assert.ok(lines[7].includes(say('ai.change.create_existing_building.top', { top: '3' }) + say('ai.change.create_existing_building.base', { base: said('0.4') }) + say('ai.change.status.demolish'))
          && lines[7].endsWith(say('ai.change.create_existing_building.site')), code + ': ' + lines[7]);
        assert.ok(lines[8].startsWith('new-7') && lines[8].includes(say('ai.change.create_property_line.outline', { corners: '4' })) && lines[8].endsWith(say('ai.change.create_property_line.land', { land: 'Exempelby 1:1' })), code + ': ' + lines[8]);
        assert.ok(lines[9].startsWith('new-8') && lines[9].includes('Mot gatan') && lines[9].includes(say('ai.change.create_property_line.points', { points: '2' })) && lines[9] !== writeTools.describe(Object.assign({}, cs.ops[11], { kind: null })), code + ': ' + lines[9]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python makes the ground and cuts it under a footprint, adds a building with a storey of its own, a neighbour and a shed to be demolished, and the plot\'s boundary and building line (core 1.34.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'K6-prov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const steps = [['create_terrain', { grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS }, points: null, triangles: null, name: 'Mark' }],  // new-1
      ['cut_terrain', { id: 'new-1', outline: [[0, 0], [12, 0], [12, 8], [0, 8]], level: null }],
      ['create_building', { name: 'Hus B', long_name: null, description: null, at: [20, 2], elevation: 0, rotation: 90 }],  // new-2
      ['create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null, building: 'new-2' }],
      ['create_wall', { storey: 'Hus B/Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.7, name: 'Vägg B', type: null, partition: null, load_bearing: null, status: null }],  // new-3
      ['create_existing_building', { name: 'Grannhuset', outline: [[-5, 11], [-1, 11], [-1, 16], [-5, 16]], base: null, height: 6.5, top: null, status: null, building: null }],  // new-4
      ['create_existing_building', { name: 'Förrådet', outline: [[14, 10], [17, 10], [17, 12.5], [14, 12.5]], base: 0.4, height: null, top: 3, status: 'DEMOLISH', building: false }],  // new-5
      ['create_property_line', { outline: PLOT, points: null, kind: 'boundary', name: null, land_id: 'Exempelby 1:1' }],  // new-6
      ['create_property_line', { outline: null, points: [[-8, -2], [24, -2]], kind: 'setback', name: 'Byggnadslinje mot gatan', land_id: null }]];  // new-7
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    assert.equal(cs.refs, 7, 'the refs as the wheel numbers them');
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    const errors = (res.report.findings || []).filter((f) => f.level === 'error');
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const byRef = Object.fromEntries((res.report.created || []).filter((e) => e.ref).map((e) => [e.ref, e]));
    const classes = { 'new-1': 'IfcGeographicElement', 'new-2': 'IfcBuilding', 'new-4': 'IfcBuildingElementProxy', 'new-5': 'IfcBuildingElementProxy', 'new-6': 'IfcAnnotation', 'new-7': 'IfcAnnotation' };
    assert.deepEqual(Object.keys(classes).map((ref) => byRef[ref] && byRef[ref].ifc_class), Object.values(classes), 'the refs the panel gave: ' + JSON.stringify(res.report.created));
    assert.ok(byRef['new-3'] && /^IfcWall/.test(byRef['new-3'].ifc_class), 'the wall: ' + JSON.stringify(byRef['new-3']));
    const text = textOf(res);
    const lineOf = (id) => (text.match(new RegExp(`^#${id}=([^\\n]*)$`, 'm')) || [])[1] || '';
    // The ground: a triangulated surface in IFC4, the 4 × 4 squares less the corner without a height and the footprint cut away.
    const ground = lineOf(byRef['new-1'].id);
    assert.ok(ground.startsWith('IFCGEOGRAPHICELEMENT(') && ground.endsWith('.TERRAIN.);'), 'the terrain: ' + ground);
    /** A STEP line's attributes, split at its top level. @param {string} s */
    const args = (s) => { const body = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')); const out = []; let depth = 0; let cur = ''; let quoted = false;
      for (const c of body) { if (c === "'") quoted = !quoted; if (!quoted && c === '(') depth++; if (!quoted && c === ')') depth--; if (!quoted && !depth && c === ',') { out.push(cur); cur = ''; } else cur += c; }
      out.push(cur); return out; };
    const attr = (id, i) => String(args(lineOf(String(id).replace(/[#()]/g, '')))[i] || '');
    // The terrain's Representation, its one IfcShapeRepresentation and that one's one item.
    const surface = attr(attr(attr(byRef['new-1'].id, 6), 2), 3).replace(/[#()]/g, '');
    assert.ok(lineOf(surface).startsWith('IFCTRIANGULATEDFACESET(') && attr(surface, 2) === '.F.', 'an open triangulated surface: ' + lineOf(surface).slice(0, 80));
    const triangles = (attr(surface, 3).match(/\(\d+,\d+,\d+\)/g) || []).length;
    assert.ok(triangles > 0 && triangles !== 30, 'the ground cut under the footprint, not the grid\'s 30 triangles: ' + triangles);
    // The building with its storey, whose wall is contained in it, not in Testhuset's Plan 1.
    const house = byRef['new-2'].id;
    const storey = (text.match(new RegExp(`=IFCRELAGGREGATES\\([^\\n]*,#${house},\\(#(\\d+)\\)\\);`)) || [])[1];
    assert.ok(storey && lineOf(storey).startsWith('IFCBUILDINGSTOREY(') && lineOf(storey).includes("'Plan 1'"), 'Hus B\'s Plan 1: ' + lineOf(storey || 0));
    assert.ok(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^\\n]*\\([^)]*#${byRef['new-3'].id}\\b[^)]*\\),#${storey}\\);`).test(text), 'the wall in Hus B/Plan 1');
    // The neighbour in a building of its own, the shed in the site, each with its status.
    const neighbour = byRef['new-4'].id; const shed = byRef['new-5'].id;
    const holder = (text.match(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^\\n]*\\(#${neighbour}\\),#(\\d+)\\);`)) || [])[1];
    assert.ok(holder && lineOf(holder).startsWith('IFCBUILDING(') && lineOf(holder).includes("'Grannhuset'"), 'the neighbour in its building: ' + lineOf(holder || 0));
    const site = (text.match(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^\\n]*\\([^)]*#${shed}\\b[^)]*\\),#(\\d+)\\);`)) || [])[1];
    assert.ok(site && lineOf(site).startsWith('IFCSITE('), 'the shed in the site: ' + lineOf(site || 0));
    assert.ok(/IFC\w+\('EXISTING'\)/.test(text) && /IFC\w+\('DEMOLISH'\)/.test(text), 'the statuses EXISTING and DEMOLISH');
    // The plot's lines: annotations in the site, with ObjectType, and the land register's designation on the site.
    assert.ok(lineOf(byRef['new-6'].id).startsWith('IFCANNOTATION(') && lineOf(byRef['new-6'].id).includes("'PROPERTYLINE'"), 'the boundary: ' + lineOf(byRef['new-6'].id));
    assert.ok(lineOf(byRef['new-7'].id).includes("'SETBACK'") && lineOf(byRef['new-7'].id).includes('Byggnadslinje mot gatan'), 'the building line: ' + lineOf(byRef['new-7'].id));
    assert.ok(/IFCPROPERTYSINGLEVALUE\('LandID',\$,IFCIDENTIFIER\('Exempelby 1:1'\)/.test(text) || /'LandID'[^\n]*'Exempelby 1:1'/.test(text), 'the land register\'s designation');
    assert.ok(/=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Annotation','Plan',/.test(text), 'the plan\'s Annotation context');
    // Deleting the neighbour takes its building, now empty, with it.
    const gone = writeTools.create(meta.id);
    for (const [name, args] of [steps[5], ['delete_elements', { ids: ['new-1'], confirm: true }]]) assert.ok(writeTools.call(gone, name, args).ok, name);
    const after = textOf(await ifcOps.previewChangeset(meta.id, writeTools.toWheel(gone)));
    assert.ok(!/=IFCBUILDING\([^\n]*'Grannhuset'/.test(after) && /=IFCBUILDING\(/.test(after), 'the empty building gone with its volume, Testhuset left');
    return `terrain #${byRef['new-1'].id} (${triangles} triangles), building #${house}, neighbour #${neighbour}, boundary #${byRef['new-6'].id}`;
  }, 900000);

  /** A closed box of eight points and twelve triangles, 4 × 4 m and 3 m high (catalogue 1.31.0's garage). */
  const BOX = { points: [[12, -13, -0.4], [16, -13, -0.4], [16, -9, -0.4], [12, -9, -0.4], [12, -13, 2.6], [16, -13, 2.6], [16, -9, 2.6], [12, -9, 2.6]],
    triangles: [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]] };

  test('ai class: cut_terrain\'s slope, margin, within and keep, create_existing_building\'s roof, mesh and building, and copy_building are checked as the core checks them, on the step only when given (catalogue 1.31.0)', async (assert) => {
    const cs = withWall('site-1-31');
    const refused = refusedBy(cs);
    assert.equal(writeTools.call(cs, 'create_terrain', { grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS }, name: 'Ground' }).ref, 'new-2');
    const pad = [[14, 2], [17, 2], [17, 6], [14, 6]];
    const yard = [[10, -2], [22, -2], [22, 10], [10, 10]];
    assert.ok(writeTools.call(cs, 'cut_terrain', { id: 'new-2', outline: pad, level: -0.1, slope: 0.33, margin: null, within: yard.concat([yard[0]]), keep: [[[33, 3], [37, 3], [37, 7], [33, 7]]] }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[3]), JSON.stringify({ tool: 'cut_terrain', id: 'new-2', outline: pad, level: -0.1, slope: 0.33, within: yard, keep: [[[33, 3], [37, 3], [37, 7], [33, 7]]] }), 'the catalogue\'s third example, within\'s closing corner dropped');
    assert.ok(writeTools.call(cs, 'cut_terrain', { id: 'new-2', outline: pad, level: -0.3, slope: null, margin: 1.5, within: null, keep: null }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[4]), JSON.stringify({ tool: 'cut_terrain', id: 'new-2', outline: pad, level: -0.3, margin: 1.5 }), 'the fourth: only what is given');
    assert.ok(writeTools.call(cs, 'cut_terrain', { id: 'new-2', outline: pad, level: null }).ok && JSON.stringify(Object.keys(cs.ops[5])) === JSON.stringify(['tool', 'id', 'outline', 'level']), 'without them, as before');
    let ops = cs.ops.length;
    for (const [more, words] of [[{ level: 0, slope: 0.3, margin: 1 }, 'not both'], [{ slope: 0.3 }, 'give level too'], [{ level: 0, margin: 2 }, null],
      [{ level: 0, slope: 0 }, 'greater than zero'], [{ level: 0, slope: 11 }, 'at most 10'], [{ level: 0, slope: 'steep' }, 'slope must be a number'], [{ level: 0, margin: 201 }, 'at most 200 m'],
      [{ level: 0, within: yard }, 'give one of them too'], [{ level: 0, keep: [yard] }, 'give one of them too'], [{ level: 0, slope: 0.3, within: [[0, 0], [1, 0]] }, 'within must be at least three'],
      [{ level: 0, slope: 0.3, within: [[0, 0], [2, 2], [2, 0], [0, 2]] }, 'the within crosses itself'], [{ level: 0, slope: 0.3, keep: yard }, 'keep must be at least three'],
      [{ level: 0, slope: 0.3, keep: Array.from({ length: 101 }, () => yard) }, 'at most 100 closed outlines'], [{ level: 0, slope: 0.3, keep: 'all' }, 'keep must be a list']]) {
      if (words === null) { assert.ok(writeTools.call(cs, 'cut_terrain', Object.assign({ id: 'new-2', outline: pad }, more)).ok, 'a band alone'); ops++; continue; }
      assert.ok(refused('cut_terrain', Object.assign({ id: 'new-2', outline: pad }, more)).includes(words), `${words}: ${refused('cut_terrain', Object.assign({ id: 'new-2', outline: pad }, more))}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // Existing buildings: a gable roof, a mesh in a building of the model named, and a volume in a building of the change set.
    const street = [[2, -14], [12, -14], [12, -8], [2, -8]];
    const house = writeTools.call(cs, 'create_existing_building', { name: 'House across the street', outline: street, base: -0.5, height: null, top: 7.2, status: null, building: null, roof: { shape: 'gable', eaves: 3.8, ridge_along: null }, mesh: null });
    assert.ok(house.ok && house.ref === 'new-3', JSON.stringify(house));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[cs.ops.length - 1]), JSON.stringify({ tool: 'create_existing_building', name: 'House across the street', outline: street, base: -0.5, height: null, top: 7.2, status: null, building: null, roof: { shape: 'gable', eaves: 3.8, ridge_along: null } }), 'the catalogue\'s third example');
    assert.ok(writeTools.call(cs, 'create_existing_building', { name: 'Garage across the street', outline: null, base: null, height: null, top: null, status: null, building: 'House across the street', roof: null, mesh: BOX }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[cs.ops.length - 1]), JSON.stringify({ tool: 'create_existing_building', name: 'Garage across the street', outline: null, base: null, height: null, top: null, status: null, building: 'House across the street', mesh: BOX }), 'the fourth, a mesh in a building named');
    assert.ok(writeTools.call(cs, 'create_building', { name: 'Hus B' }).ref === 'new-5');
    assert.ok(writeTools.call(cs, 'create_existing_building', { name: 'Hus B', outline: street, height: 3, building: 'new-5', roof: { shape: 'hip', eaves: 2 } }).ok && cs.ops[cs.ops.length - 1].building === 'new-5', 'a wing in the change set\'s building, its name not unique');
    assert.ok(writeTools.call(cs, 'create_existing_building', { name: 'Skjul', outline: street, height: 3, roof: { shape: 'flat' } }).ok && JSON.stringify(cs.ops[cs.ops.length - 1].roof) === JSON.stringify({ shape: 'flat', eaves: null, ridge_along: null }), 'a flat roof');
    ops = cs.ops.length;
    const open = { points: BOX.points, triangles: BOX.triangles.slice(1) };
    for (const [args, words] of [[{ roof: 'gable' }, 'roof must be {shape'], [{ roof: { shape: 'dome', eaves: 3 } }, 'flat, gable or hip'], [{ roof: { shape: 'flat', eaves: 3 } }, 'a flat roof has no eaves'],
      [{ roof: { shape: 'hip', eaves: 3, ridge_along: 'short' } }, 'runs along the longer side'], [{ roof: { shape: 'gable' } }, 'needs eaves'], [{ roof: { eaves: 7.15 } }, 'below the top'],
      [{ roof: { eaves: -0.45 } }, 'above the base'], [{ roof: { shape: 'gable', eaves: 3, pitch: 30 } }, 'not pitch'], [{ roof: { eaves: 3, ridge_along: 'diagonal' } }, 'ridge_along must be'],
      [{ mesh: BOX }, 'a mesh is the whole volume'], [{ outline: null, base: null, top: null, mesh: { points: BOX.points } }, 'mesh must be'], [{ outline: null, base: null, top: null, mesh: open }, 'does not close a volume'],
      [{ outline: null, base: null, top: null, mesh: { points: BOX.points.slice(0, 3), triangles: BOX.triangles } }, 'at least four points'],
      [{ outline: null, base: null, top: null, mesh: { points: BOX.points, triangles: BOX.triangles.slice(0, 11).concat([[0, 0, 1]]) } }, 'has no area'],
      [{ outline: null, base: null, top: null, mesh: { points: BOX.points, triangles: BOX.triangles.slice(0, 11).concat([[3, 4, 8]]) } }, 'from 0 to 7'],
      [{ outline: null, base: null, top: null, mesh: { points: BOX.points.map((p) => [p[0], p[1], p[2] / 100]), triangles: BOX.triangles } }, '0.1 to 200 m high'],
      [{ building: 'new-3' }, 'the volume of an existing building'], [{ building: 'new-1' }, 'building new-1 is not a building']]) {
      const a = Object.assign({ name: 'X', outline: street, base: -0.5, top: 7.2 }, args);
      assert.ok(refused('create_existing_building', a).includes(words), `${words}: ${refused('create_existing_building', a)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // copy_building: the catalogue's examples, only what moves the copy on the step.
    const copy = writeTools.call(cs, 'copy_building', { id: 'Building', name: 'House 2', at: [40, 0], elevation: -0.4, rotation: 0, mirror: null });
    assert.ok(copy.ok && copy.ref === 'new-8', JSON.stringify(copy));
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'copy_building', id: 'Building', name: 'House 2', at: [40, 0], elevation: -0.4 }), 'the catalogue\'s first example');
    assert.ok(writeTools.call(cs, 'copy_building', { id: 'new-5', name: 'House 3', at: [40, 40], elevation: null, rotation: 180, mirror: true }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops + 1]), JSON.stringify({ tool: 'copy_building', id: 'new-5', name: 'House 3', at: [40, 40], rotation: 180, mirror: true }), 'the second, of the change set\'s building');
    for (const id of ['new-8', 7, GUID]) assert.ok(writeTools.call(cs, 'copy_building', { id, name: 'Copy of ' + id, mirror: false, rotation: 360 }).ok && JSON.stringify(Object.keys(cs.ops[cs.ops.length - 1])) === JSON.stringify(['tool', 'id', 'name', 'ref']), 'id ' + id + ', no turn and no mirror left out');
    ops = cs.ops.length;
    for (const [args, words] of [[{ name: 'X' }, 'id names the building'], [{ id: true, name: 'X' }, 'id names the building'], [{ id: 'new-3', name: 'X' }, 'the volume of an existing building'],
      [{ id: 'new-1', name: 'X' }, 'id new-1 is not a building'], [{ id: 'new-99', name: 'X' }, 'not a ref'], [{ id: 'Building' }, 'needs a name'], [{ id: 'Building', name: 'A/B' }, 'cannot have a slash'],
      [{ id: 'Building', name: 'house 2' }, 'makes a building named house 2 already'], [{ id: 'Building', name: 'X', elevation: 201 }, 'at most 200 m'],
      [{ id: 'Building', name: 'X', mirror: 'yes' }, 'mirror must be true, false or null'], [{ id: 'Building', name: 'X', rotation: 'east' }, 'rotation must be a number (degrees)'], [{ id: 'Building', name: 'X', at: [1] }, 'at must be [x, y]']]) {
      assert.ok(refused('copy_building', args).includes(words), `${words}: ${refused('copy_building', args)}`);
    }
    assert.ok(refused('create_building', { name: 'HOUSE 3' }).includes('already'), 'a copy\'s name is taken');
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Vind', elevation: 6 }], building: 'new-8' }).ok, 'a storey in a copy');
    assert.ok(refused('define_type_from_element', { id: 'new-8' }).includes('not a building element') && refused('create_slab_opening', { slab_id: 'new-8', at: [0, 0], width: 1, length: 1 }).includes('is not a slab'), 'a copy is no element and no slab');
    // dm_changeset's refs shifted, and the building named by its GlobalId for a server; a name stays.
    assert.equal(JSON.stringify(writeTools.rebase({ id: 'new-1', name: 'House 2' }, 3)), JSON.stringify({ id: 'new-4', name: 'House 2' }), 'copy_building\'s building shifted');
    assert.equal(JSON.stringify(writeTools.rebase({ name: 'Wing', building: 'new-2', roof: null }, 3)), JSON.stringify({ name: 'Wing', building: 'new-5', roof: null }), 'an existing building\'s building shifted');
    const swapped = writeTools.withGuids([{ tool: 'copy_building', id: 12, name: 'House 2' }, { tool: 'copy_building', id: 'Building', name: 'House 3' }, { tool: 'create_existing_building', building: 12 }], (id) => (id === 12 ? GUID : null));
    assert.deepEqual(swapped.map((op) => (op.tool === 'copy_building' ? op.id : op.building)), [GUID, 'Building', GUID], 'buildings named by their GlobalIds, a name kept');
    return 'ok';
  });

  test('ai class: slopes, bands, roofs, meshes and copied buildings are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('site-1-31-languages');
    const pad = [[14, 2], [17, 2], [17, 6], [14, 6]];
    const calls = [['create_terrain', { grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS } }],
      ['cut_terrain', { id: 'new-2', outline: pad, level: -0.1, slope: 0.33, within: [[10, -2], [22, -2], [22, 10], [10, 10]], keep: [[[33, 3], [37, 3], [37, 7], [33, 7]]] }],
      ['cut_terrain', { id: 'new-2', outline: pad, level: -0.3, margin: 1.5, keep: [pad, [[30, 0], [31, 0], [31, 1]]] }],
      ['create_existing_building', { name: 'Grannhuset', outline: [[2, -14], [12, -14], [12, -8], [2, -8]], base: -0.5, top: 7.2, roof: { shape: 'gable', eaves: 3.8, ridge_along: 'short' } }],
      ['create_existing_building', { name: 'Garaget', building: 'Grannhuset', mesh: BOX }],
      ['create_existing_building', { name: 'Flygeln', outline: [[2, -14], [12, -14], [12, -8], [2, -8]], height: 4, building: 'Testhuset', roof: { shape: 'hip', eaves: 2 } }],
      ['copy_building', { id: 'Testhuset', name: 'Hus 2', at: [40, 0], elevation: -0.4, rotation: 90, mirror: true }]];
    for (const [name, args] of calls) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(3).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        const say = (key, p) => i18n.t(key, p);
        assert.equal(lines[0], say('ai.change.cut_terrain.level', { id: 'new-2', corners: '4', level: said('-0.1') }) + say('ai.change.cut_terrain.slope', { slope: said('0.33') }) + say('ai.change.cut_terrain.within', { corners: '4' }) + say('ai.change.cut_terrain.keep', { n: 1 }), code + ': ' + lines[0]);
        assert.ok(lines[1].endsWith(say('ai.change.cut_terrain.margin', { margin: said('1.5') }) + say('ai.change.cut_terrain.keep', { n: 2 })) && lines[1] !== lines[0], code + ': ' + lines[1]);
        assert.ok(lines[2].startsWith('new-3') && lines[2].includes(say('ai.change.create_existing_building.roof.gable', { eaves: said('3.8') }) + say('ai.change.create_existing_building.roof.short')), code + ': ' + lines[2]);
        assert.ok(lines[3] === say('ai.change.create_existing_building.mesh', { ref: 'new-4', name: 'Garaget', points: '8', triangles: '12' }) + say('ai.change.create_existing_building.in', { building: 'Grannhuset' }), code + ': ' + lines[3]);
        assert.ok(lines[4].includes(say('ai.change.create_existing_building.roof.hip', { eaves: '2' })) && lines[4].endsWith(say('ai.change.create_existing_building.in', { building: 'Testhuset' })), code + ': ' + lines[4]);
        assert.equal(lines[5], said(say('ai.change.copy_building', { ref: 'new-6', name: 'Hus 2', id: 'Testhuset', x: '40', y: '0', elevation: '-0.4' })) + say('ai.change.create_building.rotation', { angle: '90' }) + say('ai.change.copy_building.mirror'), code + ': ' + lines[5]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python lays a pad with a band round it within a yard, adds a neighbour with a gable roof and a garage of a mesh in its building, and copies the house mirrored (core 1.35.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'K7-prov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const steps = [['create_terrain', { grid: { origin: [-6, -6], step: 6, rows: TERRAIN_ROWS }, name: 'Mark' }],  // new-1
      ['cut_terrain', { id: 'new-1', outline: [[0, 0], [6, 0], [6, 4], [0, 4]], level: 0, margin: 2, within: [[-4, -4], [14, -4], [14, 12], [-4, 12]] }],
      ['create_existing_building', { name: 'Grannhuset', outline: [[-5, 11], [-1, 11], [-1, 17], [-5, 17]], base: 0, top: 7, roof: { shape: 'gable', eaves: 4 } }],  // new-2
      ['create_existing_building', { name: 'Garaget', building: 'Grannhuset', mesh: BOX }],  // new-3
      ['copy_building', { id: 'Testhuset', name: 'Testhuset 2', at: [40, 0], rotation: 90, mirror: true }]];  // new-4
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs), { changesetId: cs.id });
    // The test house's walls have PredefinedType SOLIDWALL beside their type's STANDARD (OJT001), and their copies keep it, as copies do.
    const errors = (res.report.findings || []).filter((f) => f.level === 'error' && !(f.rule === 'OJT001' && f.ifc_class === 'IfcWall'));
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const byRef = Object.fromEntries((res.report.created || []).filter((e) => e.ref).map((e) => [e.ref, e]));
    const classes = { 'new-1': 'IfcGeographicElement', 'new-2': 'IfcBuildingElementProxy', 'new-3': 'IfcBuildingElementProxy', 'new-4': 'IfcBuilding' };
    assert.deepEqual(Object.keys(classes).map((ref) => byRef[ref] && byRef[ref].ifc_class), Object.values(classes), 'the refs the panel gave: ' + JSON.stringify(res.report.created));
    const text = textOf(res);
    const count = (re) => (text.match(re) || []).length;
    assert.ok(count(/=IFCBOOLEANCLIPPINGRESULT\(/g) >= 2 && /'Clipping'/.test(text), 'the neighbour\'s volume clipped by its roof\'s faces');
    assert.ok(/=IFCTRIANGULATEDFACESET\([^\n]*,\.T\.,/.test(text), 'the garage a closed triangulated face set');
    const garage = byRef['new-3'].id;
    const holder = (text.match(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^\\n]*\\([^)]*#${garage}\\b[^)]*\\),#(\\d+)\\);`)) || [])[1];
    assert.ok(holder && (text.match(new RegExp(`^#${holder}=([^\\n]*)$`, 'm')) || [])[1].includes("'Grannhuset'"), 'the garage in the neighbour\'s building');
    assert.equal(count(/=IFCBUILDING\('[^']*',[^,]*,'Testhuset 2'/g), 1, 'the copy, a building of its own');
    const walls = count(/=IFCWALL(?:STANDARDCASE)?\(/g);
    assert.equal(walls, 8, 'the four walls and their copies: ' + walls);
    assert.equal(count(/=IFCBUILDINGSTOREY\(/g), 4, 'the two storeys and their copies');
    // Copied again in the same change set, the copies' GlobalIds are the same (core 1.35.0: derived from the change set's id).
    const again = textOf(await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs), { changesetId: cs.id }));
    const guids = (s) => (s.match(/=IFCWALL(?:STANDARDCASE)?\('([^']+)'/g) || []).sort().join();
    assert.equal(guids(again), guids(text), 'the same GlobalIds both times');
    return `neighbour #${byRef['new-2'].id}, garage #${garage}, copy #${byRef['new-4'].id}`;
  }, 900000);

  test('ai class: remove_psets, tidy_owner_history and tidy_relations need confirm as delete_elements does, and set_material takes rename and description, on the step only when given (catalogue 1.32.0)', async (assert) => {
    const cs = withWall('tidy-1-32');
    const refused = refusedBy(cs);
    let ops = cs.ops.length;
    // The catalogue's examples: without ids off every object, with ids a standard set too; the first a deletion the person confirms.
    assert.ok(writeTools.call(cs, 'remove_psets', { ids: null, psets: ['SE-ACME-42_Structure', ' SE-ACME-42_Structure '], confirm: true }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'remove_psets', psets: ['SE-ACME-42_Structure'], confirm: true }), 'no ids, each name once');
    assert.ok(writeTools.call(cs, 'remove_psets', { ids: ['new-1', 12, GUID], psets: ['Pset_WallCommon'], confirm: true }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops + 1]), JSON.stringify({ tool: 'remove_psets', ids: ['new-1', 12, GUID], psets: ['Pset_WallCommon'], confirm: true }), 'a standard set off the objects named');
    assert.ok(writeTools.call(cs, 'tidy_owner_history', { anonymise: null, confirm: true }).ok && writeTools.call(cs, 'tidy_owner_history', { anonymise: false, confirm: true }).ok && writeTools.call(cs, 'tidy_owner_history', { anonymise: true, confirm: true }).ok);
    assert.deepEqual(writeTools.toWheel(cs).slice(ops + 2), [{ tool: 'tidy_owner_history', confirm: true }, { tool: 'tidy_owner_history', confirm: true }, { tool: 'tidy_owner_history', anonymise: true, confirm: true }], 'anonymise only when true');
    assert.ok(writeTools.call(cs, 'tidy_relations', { confirm: true }).ok);
    assert.equal(writeTools.summary(cs).deletes, 2, 'remove_psets counts as a deletion, the tidying does not');
    assert.ok(writeTools.DELETES.includes('remove_psets') && writeTools.DELETES.includes('purge_unused') && !writeTools.DELETES.includes('tidy_owner_history'));
    ops = cs.ops.length;
    for (const [name, args, words] of [['remove_psets', { psets: ['BBIM_Array'] }, 'needs confirm: true'], ['remove_psets', { psets: ['BBIM_Array'], confirm: 'yes' }, 'needs confirm: true'],
      ['remove_psets', { psets: [], confirm: true }, 'psets must be a list'], ['remove_psets', { psets: 'BBIM_Array', confirm: true }, 'psets must be a list'], ['remove_psets', { psets: [' '], confirm: true }, 'psets must be a list'],
      ['remove_psets', { psets: ['x'.repeat(201)], confirm: true }, 'at most 200 characters'], ['remove_psets', { psets: Array.from({ length: 51 }, (_, i) => 'Set' + i), confirm: true }, 'at most 50 property sets'],
      ['remove_psets', { ids: null, psets: ['EPset_Status', 'Pset_WallCommon', 'Qto_WallBaseQuantities'], confirm: true }, "Pset_WallCommon, Qto_WallBaseQuantities are buildingSMART's standard"],
      ['remove_psets', { ids: ['new-9'], psets: ['EPset_Status'], confirm: true }, 'not a ref'],
      ['tidy_owner_history', { anonymise: true }, 'needs confirm: true'], ['tidy_owner_history', { anonymise: 'yes', confirm: true }, 'anonymise is true, false or null'], ['tidy_relations', {}, 'needs confirm: true'],
      ['set_material', { material: 'Steel S355' }, 'give a category'], ['set_material', { material: 'Steel S355', rename: 'x'.repeat(201) }, 'at most 200 characters'],
      ['set_material', { material: 'Steel S355', rename: 7 }, 'rename is the material\'s new name'], ['set_material', { material: 'Steel S355', description: 'x'.repeat(201) }, 'at most 200 characters'],
      ['set_material', { material: 'Steel S355', description: 7 }, 'description is a text']]) {
      assert.ok(refused(name, args).includes(words), `${name} ${words}: ${refused(name, args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // set_material: the catalogue's example, an empty description that clears, and the older form unchanged.
    assert.ok(writeTools.call(cs, 'set_material', { material: 'Steel S355', category: null, density: null, resource: null, rename: ' Steel ', description: 'S355J2 to EN 10025-2' }).ok);
    assert.equal(JSON.stringify(writeTools.toWheel(cs)[ops]), JSON.stringify({ tool: 'set_material', material: 'Steel S355', category: null, density: null, resource: null, rename: 'Steel', description: 'S355J2 to EN 10025-2' }), 'the catalogue\'s example');
    assert.ok(writeTools.call(cs, 'set_material', { material: 'Steel', description: '' }).ok && cs.ops[ops + 1].description === '' && !('rename' in cs.ops[ops + 1]), 'an empty description clears it');
    assert.ok(writeTools.call(cs, 'set_material', { material: 'Steel', category: 'steel' }).ok && JSON.stringify(Object.keys(cs.ops[ops + 2])) === JSON.stringify(['tool', 'material', 'category', 'density', 'resource']), 'as before without them');
    const swapped = writeTools.withGuids([{ tool: 'remove_psets', ids: [12], psets: ['EPset_Status'], confirm: true }, { tool: 'remove_psets', psets: ['BBIM_Array'], confirm: true }], (id) => (id === 12 ? GUID : null));
    assert.deepEqual(swapped.map((op) => op.ids || null), [[GUID], null], 'the objects named by their GlobalIds for a server');
    return 'ok';
  });

  test('ai class: removing sets, tidying and renaming a material are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('tidy-1-32-languages');
    const calls = [['remove_psets', { ids: ['new-1', 12], psets: ['EPset_Status', 'BBIM_Array'], confirm: true }], ['remove_psets', { psets: ['SE-ACME-42_Structure'], confirm: true }],
      ['tidy_owner_history', { confirm: true }], ['tidy_owner_history', { anonymise: true, confirm: true }], ['tidy_relations', { confirm: true }],
      ['set_material', { material: 'Betong C30/37', rename: 'Betong', description: 'C30/37 XC4' }], ['set_material', { material: 'Betong', description: '' }]];
    for (const [name, args] of calls) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(2).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        const say = (key, p) => i18n.t(key, p);
        assert.ok(lines[0].includes('EPset_Status, BBIM_Array') && lines[0].includes('new-1') && lines[0] !== lines[1], code + ': ' + lines[0]);
        assert.equal(lines[1], say('ai.change.remove_psets.all', { psets: 'SE-ACME-42_Structure' }), code + ': ' + lines[1]);
        assert.deepEqual(lines.slice(2, 5), [say('ai.change.tidy_owner_history'), say('ai.change.tidy_owner_history.anonymise'), say('ai.change.tidy_relations')], code);
        assert.equal(lines[5], say('ai.change.set_material', { material: 'Betong C30/37', facts: say('ai.change.set_material.rename', { name: 'Betong' }) + ', ' + say('ai.change.set_material.description', { description: 'C30/37 XC4' }) }), code + ': ' + lines[5]);
        assert.equal(lines[6], say('ai.change.set_material', { material: 'Betong', facts: say('ai.change.set_material.nodescription') }), code + ': ' + lines[6]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: create_drawing, update_drawing, remove_drawing and set_material_style are checked as the core checks them, a drawing\'s members and labels name elements as ids do (catalogue 1.33.0)', async (assert) => {
    const cs = withWall('drawings-1-33');
    const refused = refusedBy(cs);
    const camera = { location: [2, 0, 1.2], axis: [0, 0, -1], ref_direction: [1, 0, 0] };
    const volume = { width: 8, height: 6, near: 0, far: 1.2 };
    const plan = { name: 'Plan 1, 1:100', identification: null, target_view: 'plan_view', target_scale: 100, camera, volume, storey: 'Plan 1', members: null,
      labels: [{ element: 'new-1', text: 'V1', position: [2, -0.5, 1.2], extent: [0.4, 0.25] }, { text: 'Norr', position: [2, 3, 1.2], extent: [0.6, 0.25] }],
      sheet: { identification: 'A-40-1-101', name: 'Planer', revision: 'A', status: 'draft' } };
    const made = writeTools.call(cs, 'create_drawing', plan);
    assert.ok(made.ok && made.ref === 'new-2', 'a drawing has a ref: ' + JSON.stringify(made));
    assert.deepEqual(writeTools.toWheel(cs)[2], { tool: 'create_drawing', name: 'Plan 1, 1:100', target_view: 'PLAN_VIEW', target_scale: 100, camera, volume, storey: 'Plan 1',
      labels: [{ element: 'new-1', text: 'V1', position: [2, -0.5, 1.2], extent: [0.4, 0.25] }, { text: 'Norr', position: [2, 3, 1.2], extent: [0.6, 0.25] }],
      sheet: { identification: 'A-40-1-101', name: 'Planer', revision: 'A', status: 'DRAFT' } }, 'only what is given, the view and status in capitals');
    assert.ok(writeTools.CREATES.includes('create_drawing') && writeTools.DELETES.includes('remove_drawing'), 'a create, and its removal a deletion');
    assert.ok(writeTools.call(cs, 'update_drawing', { id: 'new-2', target_scale: 50, members: [], labels: [] }).ok);
    assert.deepEqual(writeTools.toWheel(cs)[3], { tool: 'update_drawing', id: 'new-2', target_scale: 50, members: [], labels: [] }, '[] removes the members and the labels');
    assert.ok(writeTools.call(cs, 'update_drawing', { id: 'Plan 1, 1:100', name: 'Plan 1', members: ['new-1', 12, 'new-1'] }).ok && JSON.stringify(cs.ops[4].members) === JSON.stringify(['new-1', 12]), 'by its name, each member once');
    assert.ok(writeTools.call(cs, 'remove_drawing', { id: GUID, confirm: true }).ok);
    assert.equal(writeTools.summary(cs).deletes, 1, 'removing a drawing is a deletion the person confirms again');
    assert.ok(writeTools.call(cs, 'set_material_style', { material: 'Betong', target_view: null, target_scale: null, curve: { colour: '#000000', width: 0.5 }, hatching: [{ angle: 45, spacing: 1.6, colour: '#000000', width: 0.13 }], fill: null, remove: null }).ok);
    assert.deepEqual(writeTools.toWheel(cs)[6], { tool: 'set_material_style', material: 'Betong', curve: { colour: '#000000', width: 0.5 }, hatching: [{ angle: 45, spacing: 1.6, colour: '#000000', width: 0.13 }] }, 'only what is given');
    assert.ok(writeTools.call(cs, 'set_material_style', { material: 'Betong', target_view: 'SECTION_VIEW', target_scale: 50, remove: true }).ok && cs.ops[7].remove === true);
    const ops = cs.ops.length;
    for (const [name, args, words] of [
      ['create_drawing', Object.assign({}, plan, { name: 'plan 1, 1:100' }), 'makes a drawing named'], ['create_drawing', Object.assign({}, plan, { name: 'A/B' }), 'slash'],
      ['create_drawing', Object.assign({}, plan, { name: null }), 'name is required'], ['create_drawing', Object.assign({}, plan, { name: 'X', target_view: 'TOP_VIEW' }), 'target_view must be'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', target_scale: 0 }), 'target_scale'], ['create_drawing', Object.assign({}, plan, { name: 'X', target_scale: 200000 }), 'target_scale'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', camera: null }), 'camera is required'], ['create_drawing', Object.assign({}, plan, { name: 'X', camera: { location: [0, 0, 0], axis: [0, 0, 0], ref_direction: [1, 0, 0] } }), 'must not be [0, 0, 0]'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', camera: { location: [0, 0, 0], axis: [0, 0, -1], ref_direction: [0, 0, 2] } }), 'along the view direction'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', volume: { width: 8, height: 6, near: 2, far: 1 } }), 'volume.far more than near'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', volume: { width: 20000, height: 6, near: 0, far: 1 } }), 'at most 10000 m'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', labels: [{ text: ' ', position: [0, 0, 0], extent: [1, 1] }] }), 'text is required'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', labels: [{ text: 'a', position: [0, 0], extent: [1, 1] }] }), 'position must be [x, y, z]'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', labels: [{ text: 'a', position: [0, 0, 0], extent: [1, 0] }] }), 'extent must be'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', labels: [{ element: 'new-9', text: 'a', position: [0, 0, 0], extent: [1, 1] }] }), 'not a ref'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', labels: [{ element: 'new-2', text: 'a', position: [0, 0, 0], extent: [1, 1] }] }), 'is a drawing'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', members: ['new-2'] }), 'is a drawing'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', sheet: { identification: 'A', name: 'B', status: 'DONE' } }), 'sheet.status must be'],
      ['create_drawing', Object.assign({}, plan, { name: 'X', sheet: { identification: 'A' } }), 'name is required'],
      ['update_drawing', { id: 'new-2' }, 'nothing to change'], ['update_drawing', { id: 'new-1', target_scale: 50 }, 'not a drawing'], ['update_drawing', { id: null, target_scale: 50 }, 'id names the drawing'],
      ['remove_drawing', { id: 'new-2' }, 'needs confirm: true'], ['remove_drawing', { id: 'new-1', confirm: true }, 'not a drawing'],
      ['set_material_style', { material: 'Betong' }, 'give curve, hatching or fill'], ['set_material_style', { material: 'Betong', target_scale: 50, fill: '#ffffff' }, 'target_scale needs a target_view'],
      ['set_material_style', { material: 'Betong', fill: 'red' }, 'colour #rrggbb'], ['set_material_style', { material: 'Betong', curve: { colour: '#000000', width: 11 } }, 'at most 10'],
      ['set_material_style', { material: 'Betong', hatching: Array.from({ length: 5 }, () => ({ angle: 0, spacing: 1, colour: '#000000', width: 0.1 })) }, 'at most four'],
      ['set_material_style', { material: 'Betong', remove: true, fill: '#ffffff' }, 'leave curve, hatching, fill and surface null'], ['set_material_style', { material: null, fill: '#ffffff' }, 'material is required']]) {
      assert.ok(refused(name, args).includes(words), `${name} ${words}: ${refused(name, args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // Steps made elsewhere (Python, the drawing form) count their refs from their own first step: members and labels' elements too.
    const moved = writeTools.rebase({ id: 'new-1', members: ['new-1', 12], labels: [{ element: 'new-2', text: 'a', position: [0, 0, 0], extent: [1, 1] }, { text: 'b', position: [0, 0, 0], extent: [1, 1] }] }, 3);
    assert.deepEqual([moved.id, moved.members, moved.labels.map((l) => l.element)], ['new-4', ['new-4', 12], ['new-5', undefined]], 'rebased');
    const swapped = writeTools.withGuids([{ tool: 'update_drawing', id: 12, members: [12, 'new-1'], labels: [{ element: 12, text: 'a', position: [0, 0, 0], extent: [1, 1] }, { text: 'b', position: [0, 0, 0], extent: [1, 1] }] }], (id) => (id === 12 ? GUID : null));
    assert.deepEqual([swapped[0].id, swapped[0].members, swapped[0].labels.map((l) => l.element)], [GUID, [GUID, 'new-1'], [GUID, undefined]], 'named by their GlobalIds for a server');
    return 'ok';
  });

  test('ai class: drawings and a material\'s style are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('drawings-1-33-languages');
    const camera = { location: [2, 0, 1.2], axis: [0, 0, -1], ref_direction: [1, 0, 0] };
    const calls = [['create_drawing', { name: 'Plan 1', target_view: 'PLAN_VIEW', target_scale: 100, camera, volume: { width: 8, height: 6, near: 0, far: 1.2 }, storey: 'Plan 1', labels: [{ element: 'new-1', text: 'V1', position: [2, -0.5, 1.2], extent: [0.4, 0.25] }], sheet: { identification: 'A-101', name: 'Planer' } }],
      ['update_drawing', { id: 'new-2', name: 'Plan 1 rivning', members: [], labels: [] }], ['remove_drawing', { id: 'new-2', confirm: true }],
      ['set_material_style', { material: 'Betong', curve: { colour: '#000000', width: 0.5 }, hatching: [{ angle: 45, spacing: 1.6, colour: '#000000', width: 0.13 }] }],
      ['set_material_style', { material: 'Betong', target_view: 'SECTION_VIEW', target_scale: 50, remove: true }]];
    for (const [name, args] of calls) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(2).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        const say = (key, p) => i18n.t(key, p);
        assert.ok(lines[0].startsWith('new-2 ') && lines[0].includes('1:100') && lines[0].includes('A-101 Planer') && lines[0].includes(say('ai.change.drawing.labels', { n: 1 })), code + ': ' + lines[0]);
        assert.ok(lines[1].includes('Plan 1 rivning') && lines[1].includes(say('ai.change.drawing.members.none')) && lines[1].includes(say('ai.change.drawing.labels.none')), code + ': ' + lines[1]);
        assert.equal(lines[2], say('ai.change.remove_drawing', { id: 'new-2' }));
        assert.ok(lines[3].includes('Betong') && lines[3].includes(say('ai.change.set_material_style.every')) && lines[3].includes(said('0.5 mm')), code + ': ' + lines[3]);
        assert.ok(lines[4].includes('1:50') && lines[4].includes(say('ai.change.drawing.view.section_view')), code + ': ' + lines[4]);
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' || '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: a stair found from its rise, a railing along it, a sloping slab and a roof\'s direction are checked as the core checks them (catalogue 1.34.0)', async (assert) => {
    const cs = withWall('stair-1-34');
    const refused = refusedBy(cs);
    const stair = { storey: 'Plan 1', ifc_class: 'IfcStair', predefined_type: null, object_type: null, type: null, name: 'T1', at: [9, 2], z: null, rotation: null, shape: null,
      stair: { risers: null, riser_height: null, tread_length: null, width: 1.2, thickness: null, landing: null, turn: null, first: null, angle: null, rise: 2.8, max_riser: 0.18, end: [9, 6.5] }, curtain: null, part_of: null, host: null };
    const made = writeTools.call(cs, 'create_element', stair);
    assert.ok(made.ok && made.ref === 'new-2', JSON.stringify(made));
    assert.deepEqual([cs.ops[2].rotation, cs.ops[2].stair.risers, cs.ops[2].stair.rise, cs.ops[2].stair.max_riser, cs.ops[2].stair.end, cs.ops[2].stair.thickness], [null, null, 2.8, 0.18, [9, 6.5], 0.2], 'found by the core, rotation toward end');
    const rail = { storey: null, ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', object_type: null, type: null, name: null, at: null, z: null, rotation: null, shape: null, stair: null,
      railing: { path: null, height: 0.9, rail: 0.04, spacing: null, panel: null, sides: 'left', inset: null }, curtain: null, part_of: 'new-2', host: null };
    assert.ok(writeTools.call(cs, 'create_element', rail).ok);
    assert.deepEqual(writeTools.toWheel(cs)[3].railing, { path: null, height: 0.9, rail: 0.04, spacing: 1.2, panel: null, sides: 'left', inset: 0.05 }, 'sides and inset only along a stair');
    assert.deepEqual([cs.ops[3].z, cs.ops[3].rotation], [null, null], 'it follows the flights');
    const slab = { storey: 'Plan 1', outline: [[0, 0], [6, 0], [6, 1.5], [0, 1.5]], thickness: 0.2, name: 'Ramp', slope: { direction: 0, angle: null, rise: 0.3, at: null } };
    assert.ok(writeTools.call(cs, 'create_slab', slab).ok);
    assert.deepEqual(cs.ops[4].slope, { direction: 0, angle: null, rise: 0.3, at: null });
    assert.ok(writeTools.call(cs, 'create_roof', { storey: 'Plan 1', shape: 'shed', outline: [[0, 0], [6, 0], [6, 4], [3, 4], [3, 2], [0, 2]], pitch: 5, overhang: null, thickness: null, ridge: null, base: null, name: null, direction: 30 }).ok);
    assert.equal(cs.ops[5].direction, 30);
    assert.ok(!('direction' in cs.ops[2]) && !('slope' in writeTools.toWheel(withWall('x'))[1]), 'nothing new on a step without it');
    const ops = cs.ops.length;
    const withStair = (patch) => Object.assign({}, stair, { stair: Object.assign({}, stair.stair, patch) });
    for (const [name, args, words] of [
      ['create_element', withStair({ risers: 16, riser_height: 0.18, rise: 2.8, max_riser: null }), 'is not risers × riser_height'],
      ['create_element', withStair({ riser_height: 0.17, max_riser: null }), 'does not divide the rise'],
      ['create_element', withStair({ risers: 16 }), 'max_riser chooses the risers'],
      ['create_element', withStair({ end: [9, 2.05] }), 'at least 0.1 m from at'],
      ['create_element', Object.assign(withStair({}), { rotation: 0 }), 'not the direction from at to stair.end'],
      ['create_element', withStair({ risers: 16, max_riser: null, tread_length: 0.25 }), 'leave tread_length null to fit them'],
      ['create_element', withStair({ turn: 'left' }), 'stair.end is for a straight stair'],
      ['create_element', withStair({ risers: 1.5, max_riser: null }), 'stair.risers must be a whole number'],
      ['create_element', Object.assign({}, rail, { part_of: 'new-5' }), 'follows a stair'],
      ['create_element', Object.assign({}, rail, { part_of: null }), 'give part_of the stair'],
      ['create_element', Object.assign({}, rail, { z: 0.5 }), 'z must be null or 0'],
      ['create_element', Object.assign({}, rail, { railing: Object.assign({}, rail.railing, { sides: 'up' }) }), 'railing.sides must be'],
      ['create_element', Object.assign({}, rail, { railing: Object.assign({}, rail.railing, { inset: 0.7 }) }), 'less than half the flight'],
      ['create_element', Object.assign({}, rail, { railing: Object.assign({}, rail.railing, { path: [[0, 0], [1, 0]] }) }), 'with path null'],
      ['create_slab', Object.assign({}, slab, { slope: { direction: 0, angle: 5, rise: 0.3, at: null } }), 'one of the two'],
      ['create_slab', Object.assign({}, slab, { slope: { direction: 0, angle: 70, rise: null, at: null } }), 'at most 60 degrees'],
      ['create_slab', Object.assign({}, slab, { slope: { direction: null, angle: 5, rise: null, at: null } }), 'slope.direction is required'],
      ['create_slab', Object.assign({}, slab, { slope: { direction: 0, angle: 5, rise: null, at: [1] } }), 'slope.at must be'],
      ['create_roof', { storey: 'Plan 1', shape: 'gable', outline: null, ridge: 'x', direction: 10 }, 'ridge or direction, not both'],
      ['create_roof', { storey: 'Plan 1', shape: 'hip', outline: null, direction: 10 }, 'leave it null for a hip roof']]) {
      assert.ok(refused(name, args).includes(words), `${name} ${words}: ${refused(name, args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    return 'ok';
  });

  test('ai class: set_status, create_phase, assign_phase and remove_phase are checked as the core checks them, a phase named as ids are (catalogue 1.35.0)', async (assert) => {
    const cs = withWall('phases-1-35');
    const refused = refusedBy(cs);
    assert.ok(writeTools.call(cs, 'set_status', { ids: ['new-1', 12, 'new-1'], status: 'demolish' }).ok);
    assert.deepEqual(writeTools.toWheel(cs)[2], { tool: 'set_status', ids: ['new-1', 12], status: 'DEMOLISH' }, 'each element once, the status in capitals');
    const phase = writeTools.call(cs, 'create_phase', { name: 'Rivning', identification: 'E1', description: null, schedule: null, predefined_type: 'demolition', start: '2027-03-01', finish: '2027-03-31', sequence_after: null });
    assert.ok(phase.ok && phase.ref === 'new-2', JSON.stringify(phase));
    assert.deepEqual(writeTools.toWheel(cs)[3], { tool: 'create_phase', name: 'Rivning', identification: 'E1', predefined_type: 'DEMOLITION', start: '2027-03-01', finish: '2027-03-31' }, 'only what is given');
    assert.ok(writeTools.call(cs, 'create_phase', { name: 'Nybyggnad', predefined_type: 'CONSTRUCTION', sequence_after: 'new-2' }).ok && cs.ops[4].sequence_after === 'new-2');
    assert.ok(writeTools.call(cs, 'assign_phase', { ids: ['new-1'], phase: 'new-2', remove: null }).ok && !('remove' in cs.ops[5]));
    assert.ok(writeTools.call(cs, 'assign_phase', { ids: [12], phase: 'Nybyggnad', remove: true }).ok && cs.ops[6].remove === true);
    assert.ok(writeTools.call(cs, 'remove_phase', { id: GUID, confirm: true }).ok);
    assert.ok(writeTools.CREATES.includes('create_phase') && writeTools.DELETES.includes('remove_phase') && writeTools.summary(cs).deletes === 1, 'a create, and its removal a deletion the person confirms again');
    const ops = cs.ops.length;
    for (const [name, args, words] of [
      ['set_status', { ids: ['new-1'], status: 'GONE' }, 'status must be'], ['set_status', { ids: [], status: 'NEW' }, 'ids must be'],
      ['set_status', { ids: ['new-2'], status: 'NEW' }, 'made by create_phase'],
      ['create_phase', { name: 'rivning', predefined_type: 'DEMOLITION' }, 'makes a phase named'], ['create_phase', { name: ' ', predefined_type: 'DEMOLITION' }, 'name is required'],
      ['create_phase', { name: 'X', predefined_type: 'USERDEFINED' }, 'predefined_type must be'], ['create_phase', { name: 'X', predefined_type: 'MOVE', start: '2027-02-30' }, 'YYYY-MM-DD'],
      ['create_phase', { name: 'X', predefined_type: 'MOVE', start: '2027-04-01', finish: '2027-03-01' }, 'is before start'],
      ['create_phase', { name: 'X', predefined_type: 'MOVE', sequence_after: 'new-1' }, 'is not a phase'],
      ['assign_phase', { ids: ['new-1'], phase: null }, 'names the phase'], ['assign_phase', { ids: ['new-1'], phase: 'new-1' }, 'is not a phase'],
      ['assign_phase', { ids: ['new-2'], phase: 'new-3' }, 'never types, phases or drawings'], ['assign_phase', { ids: ['new-1'], phase: 'new-2', remove: 'yes' }, 'remove must be'],
      ['remove_phase', { id: 'new-2' }, 'needs confirm: true'], ['remove_phase', { id: 'new-1', confirm: true }, 'is not a phase']]) {
      assert.ok(refused(name, args).includes(words), `${name} ${words}: ${refused(name, args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    const moved = writeTools.rebase({ ids: ['new-1'], phase: 'new-2' }, 3);
    assert.deepEqual([moved.ids, moved.phase, writeTools.rebase({ name: 'B', predefined_type: 'MOVE', sequence_after: 'new-1' }, 2).sequence_after], [['new-4'], 'new-5', 'new-3'], 'rebased');
    const swapped = writeTools.withGuids([{ tool: 'assign_phase', ids: [12], phase: 13 }, { tool: 'create_phase', name: 'B', predefined_type: 'MOVE', sequence_after: 13 }, { tool: 'assign_phase', ids: [12], phase: 'Rivning' }], (id) => (id === 12 ? GUID : id === 13 ? '1kTvXnbbzCWw8lcMd1dR4o' : null));
    assert.deepEqual([swapped[0].ids, swapped[0].phase, swapped[1].sequence_after, swapped[2].phase], [[GUID], '1kTvXnbbzCWw8lcMd1dR4o', '1kTvXnbbzCWw8lcMd1dR4o', 'Rivning'], 'named by their GlobalIds for a server, a name as it is');
    return 'ok';
  });

  test('ai class: stairs from their rise, railings along them, sloping slabs, statuses and phases are described in Swedish and English, every placeholder filled', async (assert) => {
    const cs = withWall('phases-1-35-languages');
    const calls = [['create_element', { storey: 'Plan 1', ifc_class: 'IfcStair', name: 'T1', at: [9, 2], stair: { width: 1, rise: 2.8, end: [9, 6.5] } }],
      ['create_element', { ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', railing: { path: null, height: 0.9, sides: 'both' }, part_of: 'new-2' }],
      ['create_slab', { storey: 'Plan 1', outline: [[0, 0], [6, 0], [6, 1.5], [0, 1.5]], thickness: 0.2, slope: { direction: 90, angle: 3 } }],
      ['create_roof', { storey: 'Plan 1', shape: 'gable', outline: null, direction: 45 }],
      ['set_status', { ids: ['new-1'], status: 'EXISTING' }], ['set_status', { ids: ['new-1', 12], status: 'NOTKNOWN' }],
      ['create_phase', { name: 'Rivning', identification: 'E1', schedule: 'Ombyggnad', predefined_type: 'DEMOLITION', start: '2027-03-01', finish: '2027-03-31' }],
      ['create_phase', { name: 'Nybyggnad', predefined_type: 'CONSTRUCTION', sequence_after: 'new-6' }],
      ['assign_phase', { ids: ['new-1'], phase: 'new-6' }], ['assign_phase', { ids: ['new-1', 12], phase: 'Nybyggnad', remove: true }], ['remove_phase', { id: 'new-7', confirm: true }]];
    for (const [name, args] of calls) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.slice(2).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\.|model\.(edit|phase)\./.test(line), code + ': ' + line);
        const say = (key, p) => i18n.t(key, p);
        assert.ok(lines[0].includes(said('2.8')) && lines[0].includes(said('(9, 6.5)')), code + ': ' + lines[0]);
        assert.ok(lines[1].includes(say('ai.change.railing.sides.both')), code + ': ' + lines[1]);
        assert.ok(lines[2].includes(say('ai.change.slab.slope.angle', { angle: '3', direction: '90' })), code + ': ' + lines[2]);
        assert.ok(lines[3].includes(say('ai.change.roof.direction.gable', { direction: '45' })), code + ': ' + lines[3]);
        assert.equal(lines[4], say('ai.change.set_status.one', { ids: 'new-1', status: say('model.edit.props.status.EXISTING') }));
        assert.ok(lines[5].includes(say('model.edit.props.status.NOTKNOWN')) && lines[5].includes('new-1, 12'), code + ': ' + lines[5]);
        assert.ok(lines[6].startsWith('new-6 ') && lines[6].includes('E1') && lines[6].includes(say('model.phase.type.DEMOLITION')) && lines[6].includes('Ombyggnad'), code + ': ' + lines[6]);
        assert.ok(lines[7].includes(say('ai.change.phase.after', { phase: 'new-6' })), code + ': ' + lines[7]);
        assert.ok(lines[9].includes('Nybyggnad') && lines[9] === say('ai.change.assign_phase.remove', { n: 2, ids: 'new-1, 12', phase: 'Nybyggnad' }), code + ': ' + lines[9]);
        assert.equal(lines[10], say('ai.change.remove_phase', { id: 'new-7' }));
        seen.push(lines.join(' | '));
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ');
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: set_entity_attributes keeps each value\'s JSON form, refuses the GlobalId, NUL and bad names, rebases and names refs by GlobalId and is described in Swedish and English (catalogue 1.44.0)', async (assert) => {
    const cs = withWall('entity-attributes-check');
    const refused = refusedBy(cs);
    const values = { XDim: 2.5, Name: 'Vägg \'A\' \\ 😀', IsExternal: 'UNKNOWN', PredefinedType: { enum: 'PARTIAL' }, ObjectPlacement: { ref: 'new-1' },
      Coordinates: [0, 0, 0.125], NominalValue: { type: 'IfcLabel', value: 'EI 60' }, Description: null, Points: [{ ref: 12 }, { ref: GUID }] };
    assert.ok(writeTools.call(cs, 'set_entity_attributes', { id: '17', attributes: values }).ok);
    assert.equal(JSON.stringify(cs.ops[2]), JSON.stringify({ tool: 'set_entity_attributes', id: 17, attributes: values }), 'every value in its own form, the id a number');
    assert.ok(writeTools.call(cs, 'set_entity_attributes', { id: GUID, attributes: { Flag: true } }).ok, 'a GlobalId names the instance');
    for (const [args, words] of [[{ attributes: { Name: 'A' } }, 'id is required'], [{ id: 17 }, 'attributes is an object'], [{ id: 17, attributes: {} }, 'attributes is an object'],
      [{ id: 17, attributes: [] }, 'attributes is an object'], [{ id: 17, attributes: { GlobalId: '1kTvXnbbzCWw8lcMd1dR4o' } }, 'GlobalId never changes'],
      [{ id: 17, attributes: { name: 'A' } }, 'no attribute\'s name'], [{ id: 17, attributes: { 'Na me': 'A' } }, 'no attribute\'s name'],
      [{ id: 17, attributes: { Name: 'a\u0000b' } }, 'U+0000'], [{ id: 17, attributes: { Name: 'a\ud800b' } }, 'lone surrogate'], [{ id: 17, attributes: { Name: 'a\udc00' } }, 'lone surrogate'],
      [{ id: 17, attributes: { Name: 'x'.repeat(10001) } }, 'at most 10000'], [{ id: 17, attributes: { XDim: Infinity } }, 'finite'],
      [{ id: 17, attributes: { PredefinedType: { enum: 'partial' } } }, 'in capitals'], [{ id: 17, attributes: { Points: [1, null] } }, 'holds no $'],
      [{ id: 17, attributes: { NominalValue: { type: 'label', value: 'A' } } }, 'names its IFC type'], [{ id: 17, attributes: { X: { a: 1 } } }, 'a value is a number'],
      [{ id: 17, attributes: { ObjectPlacement: { ref: 'new-9' } } }, 'not a ref'], [{ id: 'new-9', attributes: { Name: 'A' } }, 'not a ref'],
      [{ id: 17, attributes: { Points: Array.from({ length: 10000 }, () => 1) } }, 'at most 10000 values']]) {
      assert.ok(refused('set_entity_attributes', args).includes(words), `${words}: ${refused('set_entity_attributes', args)}`);
    }
    assert.equal(cs.ops.length, 4, 'nothing refused was added');
    assert.ok(writeTools.call(cs, 'set_entity_attributes', { id: 17, attributes: { Points: Array.from({ length: 9999 }, () => 1) } }).ok, 'a list and 9999 items are 10000 values');
    cs.ops.pop();
    // Python's dm_changeset counts its refs from its own first step; rebase shifts the id and every {ref} at any depth, and withGuids names STEP ids by GlobalId.
    assert.equal(JSON.stringify(writeTools.rebase({ id: 'new-1', attributes: { A: { ref: 'new-2' }, B: [[{ ref: 'new-1' }, { ref: 12 }]], C: { type: 'IfcLabel', value: 'new-1' } } }, 3)),
      JSON.stringify({ id: 'new-4', attributes: { A: { ref: 'new-5' }, B: [[{ ref: 'new-4' }, { ref: 12 }]], C: { type: 'IfcLabel', value: 'new-1' } } }), 'refs shifted, a text that looks like one kept');
    const named = writeTools.withGuids(writeTools.toWheel(cs), (id) => (id === 17 ? '3Ax9uWVqb0cOdn1mH3x6Zn' : id === 12 ? '1kTvXnbbzCWw8lcMd1dR4o' : null));
    assert.equal(named[2].id, '3Ax9uWVqb0cOdn1mH3x6Zn', 'the STEP id swapped for its GlobalId');
    assert.deepEqual(named[2].attributes.Points, [{ ref: '1kTvXnbbzCWw8lcMd1dR4o' }, { ref: GUID }], 'a {ref} swapped too');
    assert.deepEqual(named[2].attributes.ObjectPlacement, { ref: 'new-1' }, 'a ref stays');
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const line = writeTools.describe(cs.ops[2]);
        assert.ok(line && !/\{\w+\}/.test(line) && !line.includes('ai.change.'), code + ': every placeholder filled: ' + line);
        assert.ok(line.includes('17') && line.includes('XDim = 2.5') && line.includes('IsExternal = .U.') && line.includes('PredefinedType = .PARTIAL.') && line.includes('Description = $') && line.includes((code === 'sv' ? 'namn' : 'name') + " Vägg 'A' \\ 😀"), code + ': ' + line);
        assert.ok(line.includes('NominalValue = IFCLABEL(\'EI 60\')') && line.includes('Points = (#12, ' + GUID + ')'), code + ': ' + line);
        seen.push(line);
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ');
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python sets a wall\'s Name and a solid\'s Depth in place as ISO 10303-21 writes them, and refuses what the class lacks, a reference of the wrong class and a broken WHERE rule (core 1.51.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const stepAttr = D.require('data/step-attr');
    const solid = Number((fixtures.ifcText({ walls: 1 }).match(/#(\d+)=IFCEXTRUDEDAREASOLID\(/) || [])[1]);
    assert.ok(solid > 0, 'an extruded solid in the fixture');
    const meta = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Postprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const handle = await datasets.ensureOpen(meta.id);
    const [wallId, wallGuid] = (await handle.engine.exec("select id, guid from data where namn = 'Vägg 1.1'"))[0].values[0];
    const NAME = "O'Brien \\ åäö 😀\nrad 2";
    const cs = writeTools.create(meta.id);
    for (const [id, attributes] of [[wallGuid, { Name: NAME, Description: 'å' }], [solid, { Depth: 1e-12 }]]) assert.ok(writeTools.call(cs, 'set_entity_attributes', { id, attributes }).ok, JSON.stringify(attributes));
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    const text = textOf(res);
    const wall = (text.match(new RegExp(`^#${wallId}=IFCWALL[A-Z]*\\([^\\n]*;$`, 'm')) || [''])[0];
    // IfcOpenShell's own Part 21: a text beyond the BMP wholly in \X4\, an apostrophe and a backslash doubled; the app writes the same.
    assert.ok(wall.startsWith(`#${wallId}=IFCWALL`) && wall.includes(`'${wallGuid}'`), 'the same STEP id and GlobalId: ' + wall);
    assert.ok(wall.includes(stepAttr.encodeString(NAME) + ",'\\X2\\00E5\\X0\\'"), 'the Name and Description as Part 21: ' + wall);
    assert.ok(stepAttr.encodeString(NAME).startsWith("'O''Brien \\\\ \\X4\\000000E5000000E4000000F6\\X0\\ \\X4\\0001F600"), 'the app\'s encoding: ' + stepAttr.encodeString(NAME));
    assert.ok(new RegExp(`^#${solid}=IFCEXTRUDEDAREASOLID\\([^\\n]*,1\\.E-12\\);$`, 'm').test(text), 'the Depth as 1.E-12');
    // The 1e-12 m extrusion fails as a shape in the preview's topology, after which IfcOpenShell 0.9.1 in Pyodide wrote '#0=' before
    // the header's entities in every file: the app's writer takes it away, so a model made after it can be read again.
    const after = await bridge.run(['import json, os, ifcopenshell', 'os.makedirs("/data/step", exist_ok=True)', 'p = "/data/step/after-shape.ifc"',
      '_dataspatium._ifc_new_model("IFC4", json.dumps({"storey": "Plan 1"}), p)', 'n = ifcopenshell.file(schema="IFC4")',
      'print(json.dumps([b"#0=" in open(p, "rb").read(), len(ifcopenshell.open(p).by_type("IfcProject")), "#0=" in n.to_string()]))'].join('\n'));
    assert.equal(after.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('').trim(), '[false, 1, false]', 'a new model after the failed shape: ' + JSON.stringify(after.entries));
    const changed = await importer.run(new File([res.bytes], 'postbytt.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Postbytt');
    created.push(changed.id);
    const back = await datasets.ensureOpen(changed.id);
    assert.equal((await back.engine.exec(`select namn from data where guid = '${wallGuid}'`))[0].values[0][0], NAME, 'read back by the app\'s reader as written');
    const refusal = async (id, attributes, part) => {
      const cs2 = writeTools.create(meta.id);
      assert.ok(writeTools.call(cs2, 'set_entity_attributes', { id, attributes }).ok, 'the write tool takes ' + JSON.stringify(attributes));
      let message = '';
      try { await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs2)); } catch (err) { message = String((err && err.message) || err); }
      assert.ok(message.includes(part), part + ': ' + message);
    };
    await refusal(wallGuid, { Colour: 'red' }, 'has no attribute Colour');
    await refusal(solid, { Depth: -1 }, 'IfcPositiveLengthMeasure.WR1');
    await refusal(Number(wallId), { ObjectPlacement: { ref: Number(wallId) } }, 'it takes IfcObjectPlacement');
    return 'ok';
  });

  test('ai class: create_group, create_port, connect_ports and add_to_assembly are checked as the core checks them, with create_slab\'s part_of and the new parts, rebased, named by GlobalIds and described in Swedish and English (catalogue 1.45.0)', async (assert) => {
    const cs = withWall('groups-1-45');
    const refused = refusedBy(cs);
    const made = (name, args) => { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); return out.ref; };
    const shape = { profile: 'rectangle', x: 0.4, y: 0.6, depth: 0.4, along: 'z' };
    const room = made('create_spatial', { ifc_class: 'IfcSpace', parent: 'Plan 1', name: '101' });  // new-2
    const wc = made('create_element', { storey: 'Plan 1', ifc_class: 'IfcSanitaryTerminal', name: 'WC', at: [1, 1], z: 0, rotation: 0, shape });  // new-3
    const basin = made('create_element', { storey: 'Plan 1', ifc_class: 'IfcSanitaryTerminal', name: 'Tvättställ', at: [2, 1], z: 0, rotation: 0, shape });  // new-4
    assert.deepEqual([room, wc, basin], ['new-2', 'new-3', 'new-4']);
    // create_group: the class as the catalogue spells it, a member once, only what is given on the step.
    const zone = made('create_group', { ifc_class: 'ifczone', name: ' Lgh 1101 ', description: null, object_type: null, long_name: 'Två rum', predefined_type: null, ids: [room, room], parent: null, spatial: 'Plan 1', origin_port: null });
    assert.equal(JSON.stringify(cs.ops[cs.ops.length - 1]), JSON.stringify({ tool: 'create_group', ifc_class: 'IfcZone', name: 'Lgh 1101', long_name: 'Två rum', ids: ['new-2'], spatial: 'Plan 1', ref: 'new-5' }));
    const part = made('create_group', { ifc_class: 'IfcZone', name: 'Sovdel', parent: zone });  // new-6, a zone in a zone
    const heating = made('create_group', { ifc_class: 'IfcDistributionSystem', name: 'VS1', predefined_type: 'heating', ids: [wc, basin], spatial: 'Plan 1' });  // new-7
    assert.equal(cs.ops[cs.ops.length - 1].predefined_type, 'HEATING');
    assert.ok(writeTools.call(cs, 'create_group', { ifc_class: null, name: 'Att kontrollera', ids: [12, GUID, 'new-1'] }).ok && !('ifc_class' in cs.ops[cs.ops.length - 1]), 'null left out, as the catalogue writes it: an IfcGroup, which groups anything');  // new-8
    // create_port: the flow and kinds in capitals, a place in the element's own coordinates.
    const out = made('create_port', { element: wc, name: 'Ut', flow_direction: 'source', predefined_type: 'pipe', system_type: 'heating', object_type: null, at: [0, 0.3, 0.2] });  // new-9
    assert.equal(JSON.stringify(cs.ops[cs.ops.length - 1]), JSON.stringify({ tool: 'create_port', element: 'new-3', name: 'Ut', flow_direction: 'SOURCE', predefined_type: 'PIPE', system_type: 'HEATING', at: [0, 0.3, 0.2], ref: 'new-9' }));
    const into = made('create_port', { element: basin, name: 'In', flow_direction: 'SINK', predefined_type: 'PIPE' });  // new-10
    const circuit = made('create_group', { ifc_class: 'IfcDistributionCircuit', name: 'Krets 1', parent: heating, origin_port: out });  // new-11, a part of the system
    assert.ok(part && circuit);
    assert.ok(writeTools.call(cs, 'connect_ports', { port: out, other: into, realizing_element: null, remove: null }).ok);
    assert.equal(JSON.stringify(cs.ops[cs.ops.length - 1]), JSON.stringify({ tool: 'connect_ports', port: 'new-9', other: 'new-10' }), 'the step as the catalogue\'s example');
    // More ports for the refusals: two sources, a sink on the same terminal and a duct's sink.
    const out2 = made('create_port', { element: wc, name: 'Ut 2', flow_direction: 'SOURCE', predefined_type: 'PIPE' });
    const out3 = made('create_port', { element: basin, name: 'Ut 3', flow_direction: 'SOURCE' });
    const in2 = made('create_port', { element: wc, name: 'In 2', flow_direction: 'SINK' });
    const duct = made('create_port', { element: basin, name: 'Luft', flow_direction: 'SINK', predefined_type: 'DUCT' });
    const both = made('create_port', { element: basin, name: 'Båda', flow_direction: 'SOURCEANDSINK' });
    // add_to_assembly, create_slab's part_of and the new classes as parts.
    const frame = made('create_assembly', { ids: ['new-1'], name: 'Ram' });
    assert.ok(writeTools.call(cs, 'add_to_assembly', { whole: frame, ids: [12, GUID, 12] }).ok);
    assert.equal(JSON.stringify(cs.ops[cs.ops.length - 1]), JSON.stringify({ tool: 'add_to_assembly', whole: frame, ids: [12, GUID] }), 'each part once');
    made('create_slab', { storey: null, outline: [[0, 0], [2, 0], [2, 1], [0, 1]], thickness: 0.2, name: 'Vilplan', type: null, load_bearing: null, status: null, part_of: frame });
    assert.equal(cs.ops[cs.ops.length - 1].part_of, frame, 'a slab as a part of the whole');
    assert.ok(!('part_of' in writeTools.toWheel(cs)[1]), 'not on a slab without one (additive)');
    for (const [cls, predefined] of [['IfcPlate', 'sheet'], ['IfcBuildingElementPart', 'INSULATION'], ['IfcMechanicalFastener', 'BOLT']]) {
      assert.ok(writeTools.ELEMENT_CLASSES.includes(cls), cls + ' in the catalogue\'s element classes');
      made('create_element', { storey: null, ifc_class: cls, predefined_type: predefined, name: cls, at: [0, 0], z: 0, rotation: 0, shape: { profile: 'rectangle', x: 0.1, y: 0.1, depth: 1, along: 'z' }, part_of: frame });
    }
    const ops = cs.ops.length;
    for (const [name, args, words] of [
      ['create_group', { ifc_class: 'IfcWall', name: 'X' }, 'ifc_class is one of'], ['create_group', { name: ' ' }, 'a group needs a name'],
      ['create_group', { ifc_class: 'IfcZone', name: 'Lgh 1101' }, 'makes an IfcZone named Lgh 1101 already'], ['create_group', { ifc_class: 'IfcBuiltSystem', name: 'VS1' }, 'makes an system named VS1 already'],
      ['create_group', { ifc_class: 'IfcSystem', name: 'S', predefined_type: 'HEATING' }, 'IfcSystem has no PredefinedType'], ['create_group', { name: 'G', long_name: 'L' }, 'IfcGroup has no LongName'],
      ['create_group', { ifc_class: 'IfcDistributionSystem', name: 'D', predefined_type: 'USERDEFINED' }, 'needs object_type'], ['create_group', { ifc_class: 'IfcZone', name: 'Z', ids: ['new-1'] }, 'a zone groups spaces'],
      ['create_group', { ifc_class: 'IfcDistributionSystem', name: 'D', ids: ['new-1'] }, 'groups distribution elements'], ['create_group', { ifc_class: 'IfcSystem', name: 'S', ids: [out] }, 'groups elements, not'],
      ['create_group', { ifc_class: 'IfcBuiltSystem', name: 'B', ids: [wc] }, 'built elements'], ['create_group', { ifc_class: 'IfcStructuralAnalysisModel', name: 'M', ids: ['new-1'] }, 'structural members'],
      ['create_group', { ifc_class: 'IfcZone', name: 'Z', parent: heating }, 'IFC does not put an IfcZone in the IfcDistributionSystem new-7'], ['create_group', { ifc_class: 'IfcZone', name: 'Z', parent: 'new-1' }, 'parent names a group'],
      ['create_group', { ifc_class: 'IfcZone', name: 'Z', parent: zone, ids: [zone] }, 'cannot be its member'], ['create_group', { ifc_class: 'IfcZone', name: 'Z', spatial: 'project' }, 'not the project'],
      ['create_group', { ifc_class: 'IfcZone', name: 'Z', spatial: 'new-1' }, 'spatial new-1 is not a spatial element'], ['create_group', { ifc_class: 'IfcZone', name: 'Z', origin_port: out }, 'origin_port is the port'],
      ['create_group', { ifc_class: 'IfcDistributionSystem', name: 'D', origin_port: wc }, 'origin_port new-3 is made by create_element'], ['create_group', { name: 'G', ids: ['new-99'] }, 'not a ref'],
      ['create_port', { name: 'P' }, 'element is required'], ['create_port', { element: 'new-1', name: 'P' }, 'a port goes on a distribution element'], ['create_port', { element: wc }, 'a port needs a name'],
      ['create_port', { element: wc, name: 'P', flow_direction: 'UP' }, 'flow_direction is'], ['create_port', { element: wc, name: 'P', predefined_type: 'USERDEFINED' }, 'needs object_type'],
      ['create_port', { element: wc, name: 'P', predefined_type: 'pipe-1' }, 'in capitals'], ['create_port', { element: wc, name: 'P', at: [0, 0] }, 'at must be [x, y, z]'],
      ['create_port', { element: wc, name: 'P', at: [0, 0, 201] }, 'at most 200 m'],
      ['connect_ports', { port: out }, 'other is required'], ['connect_ports', { port: out, other: out }, 'connected to itself'], ['connect_ports', { port: out, other: wc }, 'other new-3 is made by create_element'],
      ['connect_ports', { port: out, other: into }, 'connected to new-10 already'], ['connect_ports', { port: out2, other: out3 }, 'both ports are SOURCE'], ['connect_ports', { port: out2, other: in2 }, 'both ports are on new-3'],
      ['connect_ports', { port: out2, other: duct }, 'of one kind'], ['connect_ports', { port: both, other: in2 }, 'flows both ways'],
      ['connect_ports', { port: out2, other: in2, remove: true, realizing_element: 12 }, 'leave it null with remove'], ['connect_ports', { port: out2, other: in2, remove: 'yes' }, 'remove must be'],
      ['connect_ports', { port: out3, other: in2, realizing_element: zone }, 'realizing_element new-5 is made by create_group'],
      ['add_to_assembly', { ids: [12] }, 'whole is required'], ['add_to_assembly', { whole: zone, ids: [12] }, 'whole new-5 is made by create_group'],
      ['add_to_assembly', { whole: frame, ids: [frame] }, 'cannot be one of its parts'], ['add_to_assembly', { whole: frame, ids: [out] }, 'a part is an element'], ['add_to_assembly', { whole: frame, ids: [] }, 'ids must be a list'],
      ['create_slab', { outline: [[0, 0], [1, 0], [1, 1]], part_of: zone }, 'part_of new-5 is the create_group step'],
      ['set_status', { ids: [zone], status: 'NEW' }, 'no common set'], ['set_status', { ids: [out], status: 'NEW' }, 'no common set']]) {
      assert.ok(refused(name, args).includes(words), `${name} ${words}: ${refused(name, args)}`);
    }
    assert.equal(cs.ops.length, ops, 'nothing refused was added');
    // A connection taken away may be made again; a port connects to one other at most, as the change set leaves them.
    assert.ok(writeTools.call(cs, 'connect_ports', { port: into, other: out, remove: true }).ok);
    assert.equal(JSON.stringify(cs.ops[cs.ops.length - 1]), JSON.stringify({ tool: 'connect_ports', port: 'new-10', other: 'new-9', remove: true }));
    assert.ok(writeTools.call(cs, 'connect_ports', { port: out, other: into, realizing_element: 12 }).ok, 'free again');
    // Python's dm_changeset counts its refs from its own first step; rebase shifts the new fields, and withGuids names STEP ids by GlobalId.
    assert.equal(JSON.stringify(writeTools.rebase({ whole: 'new-1', ids: ['new-2'], element: 'new-1', port: 'new-1', other: 'new-2', origin_port: 'new-2', realizing_element: 12, spatial: 'new-1', parent: 'new-2' }, 3)),
      JSON.stringify({ whole: 'new-4', ids: ['new-5'], element: 'new-4', port: 'new-4', other: 'new-5', origin_port: 'new-5', realizing_element: 12, spatial: 'new-4', parent: 'new-5' }));
    const named = writeTools.withGuids(writeTools.toWheel(cs).concat([{ tool: 'create_group', name: 'G', parent: 12, spatial: 13 }, { tool: 'create_port', element: 12, name: 'P' }]), (id) => (id === 12 ? '1kTvXnbbzCWw8lcMd1dR4o' : id === 13 ? '3Ax9uWVqb0cOdn1mH3x6Zn' : null));
    assert.deepEqual(named.find((o) => o.tool === 'add_to_assembly').ids, ['1kTvXnbbzCWw8lcMd1dR4o', GUID], 'the parts by GlobalId');
    assert.equal(named[named.length - 1].element, '1kTvXnbbzCWw8lcMd1dR4o');
    assert.deepEqual([named[named.length - 2].parent, named[named.length - 2].spatial], ['1kTvXnbbzCWw8lcMd1dR4o', '3Ax9uWVqb0cOdn1mH3x6Zn'], 'a group\'s parent and spatial element by GlobalId');
    assert.equal(named.filter((o) => o.tool === 'connect_ports').pop().realizing_element, '1kTvXnbbzCWw8lcMd1dR4o');
    // Described in Swedish and English, every placeholder filled.
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.filter((op) => ['create_group', 'create_port', 'connect_ports', 'add_to_assembly'].includes(op.tool) || (op.tool === 'create_slab' && op.part_of)).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !line.includes('ai.change.'), code + ': every placeholder filled: ' + line);
        const text = lines.join(' | ');
        assert.ok(text.includes('IfcZone') && text.includes('Lgh 1101 (Två rum)') && text.includes('IfcDistributionSystem (HEATING) VS1') && text.includes('new-9') && text.includes('(PIPE, HEATING)') && text.includes('Plan 1'), code + ': ' + text);
        seen.push(text);
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ');
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai class: Python makes a zone of the rooms with a zone in it, a heating system with a part system, two terminals\' ports connected and a wall added to an assembly (core 1.52.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const source = fixtures.ifcText({ walls: 2, spaces: true });
    const idOf = (re) => { const m = re.exec(source); return m ? { id: Number(m[1]), guid: m[2] } : null; };
    const rooms = ['101', '201'].map((n) => idOf(new RegExp(`#(\\d+)=IFCSPACE\\('([^']+)',[^,]*,'${n}'`)));
    const walls = ['1.1', '1.2'].map((n) => idOf(new RegExp(`#(\\d+)=IFCWALL\\('([^']+)',[^,]*,'V\\S*gg ${n.replace('.', '\\.')}'`)));
    const house = idOf(/#(\d+)=IFCBUILDING\('([^']+)',[^,]*,'Testhuset'/);
    assert.ok(rooms.every(Boolean) && walls.every(Boolean) && house, 'the fixture\'s rooms, walls and building');
    const meta = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Grupper och portar');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const shape = { profile: 'rectangle', x: 0.4, y: 0.6, depth: 0.4, along: 'z' };
    const steps = [['create_element', { storey: 'Plan 1', ifc_class: 'IfcSanitaryTerminal', name: 'WC', at: [1, 3], z: 0, rotation: 0, shape }],  // new-1
      ['create_element', { storey: 'Plan 1', ifc_class: 'IfcSanitaryTerminal', name: 'Tvättställ', at: [2.5, 3], z: 0, rotation: 0, shape }],  // new-2
      ['create_group', { ifc_class: 'IfcZone', name: 'Lgh 1', long_name: 'Två rum', ids: rooms.map((r) => r.guid), spatial: 'Testhuset' }],  // new-3
      ['create_group', { ifc_class: 'IfcZone', name: 'Lgh 1, sovdel', ids: [rooms[1].guid], parent: 'new-3' }],  // new-4
      ['create_group', { ifc_class: 'IfcDistributionSystem', name: 'VS1', predefined_type: 'HEATING', spatial: 'Testhuset' }],  // new-5
      ['create_group', { ifc_class: 'IfcDistributionSystem', name: 'VS1 norr', predefined_type: 'HEATING', ids: ['new-1', 'new-2'], parent: 'new-5' }],  // new-6
      ['create_port', { element: 'new-1', name: 'Ut', flow_direction: 'SOURCE', predefined_type: 'PIPE', system_type: 'HEATING', at: [0, 0.3, 0.2] }],  // new-7
      ['create_port', { element: 'new-2', name: 'In', flow_direction: 'SINK', predefined_type: 'PIPE' }],  // new-8
      ['connect_ports', { port: 'new-8', other: 'new-7' }],
      ['create_assembly', { ids: [walls[0].guid], name: 'Ram' }],  // new-9
      ['add_to_assembly', { whole: 'new-9', ids: [walls[1].guid] }]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs), { changesetId: cs.id });
    // The test house's walls have PredefinedType SOLIDWALL beside their type's STANDARD (OJT001).
    const errors = (res.report.findings || []).filter((f) => f.level === 'error' && !(f.rule === 'OJT001' && f.ifc_class === 'IfcWall'));
    assert.equal(errors.length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const byRef = Object.fromEntries((res.report.created || []).filter((e) => e.ref).map((e) => [e.ref, e]));
    const classes = { 'new-1': 'IfcSanitaryTerminal', 'new-3': 'IfcZone', 'new-4': 'IfcZone', 'new-5': 'IfcDistributionSystem', 'new-6': 'IfcDistributionSystem', 'new-7': 'IfcDistributionPort', 'new-8': 'IfcDistributionPort', 'new-9': 'IfcElementAssembly' };
    assert.deepEqual(Object.keys(classes).map((ref) => byRef[ref] && byRef[ref].ifc_class), Object.values(classes), 'the refs the panel gave: ' + JSON.stringify(res.report.created));
    const id = (ref) => byRef[ref].id;
    const text = textOf(res);
    const line = (re) => re.test(text);
    const list = (...ids) => ids.map((x) => '#' + x).join(',');
    // The zone of both rooms serves the building (IFC4: a zone is a system there); the bedroom's zone is a member of it, beside the rooms.
    assert.ok(line(new RegExp(`=IFCRELASSIGNSTOGROUP\\([^\\n]*\\(${list(rooms[0].id, rooms[1].id, id('new-4'))}\\),[^\\n]*,#${id('new-3')}\\);`)), 'the rooms and the inner zone in Lgh 1');
    assert.ok(line(new RegExp(`=IFCRELASSIGNSTOGROUP\\([^\\n]*\\(#${rooms[1].id}\\),[^\\n]*,#${id('new-4')}\\);`)), 'the bedroom in the inner zone');
    assert.ok(line(new RegExp(`=IFCRELSERVICESBUILDINGS\\([^\\n]*,#${id('new-3')},\\(#${house.id}\\)\\);`)), 'Lgh 1 serves the building');
    assert.ok(line(new RegExp(`=IFCRELSERVICESBUILDINGS\\([^\\n]*,#${id('new-5')},\\(#${house.id}\\)\\);`)), 'VS1 serves the building');
    // The part system aggregated in VS1, the terminals its members, a port nested by each, the connection from the source to the sink.
    assert.ok(line(new RegExp(`=IFCRELAGGREGATES\\([^\\n]*,#${id('new-5')},\\(#${id('new-6')}\\)\\);`)), 'VS1 norr a part of VS1');
    assert.ok(line(new RegExp(`=IFCRELASSIGNSTOGROUP\\([^\\n]*\\(${list(id('new-1'), id('new-2'))}\\),[^\\n]*,#${id('new-6')}\\);`)), 'the terminals in VS1 norr');
    assert.ok(line(new RegExp(`=IFCRELNESTS\\([^\\n]*,#${id('new-1')},\\(#${id('new-7')}\\)\\);`)) && line(new RegExp(`=IFCRELNESTS\\([^\\n]*,#${id('new-2')},\\(#${id('new-8')}\\)\\);`)), 'each port nested by its terminal');
    assert.ok(line(new RegExp(`^#${id('new-7')}=IFCDISTRIBUTIONPORT\\([^\\n]*\\.SOURCE\\.,\\.PIPE\\.,\\.HEATING\\.\\);$`, 'm')), 'the source port\'s flow and kinds');
    assert.ok(line(new RegExp(`=IFCRELCONNECTSPORTS\\([^\\n]*,#${id('new-7')},#${id('new-8')},\\$\\);`)), 'the source relating, the sink related, whichever was named first');
    // The second wall a part of the assembly, no longer contained in the storey itself.
    assert.ok(line(new RegExp(`=IFCRELAGGREGATES\\([^\\n]*,#${id('new-9')},\\(${list(walls[0].id, walls[1].id)}\\)\\);`)), 'both walls in Ram');
    assert.ok(!line(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^\\n]*[(,]#${walls[1].id}[,)]`)), 'the wall stands in the storey through the assembly');
    return `zone #${id('new-3')}, system #${id('new-5')}, ports #${id('new-7')} and #${id('new-8')}, assembly #${id('new-9')}`;
  }, 900000);

  test('ai class P-1454: a lamp nested in a ceiling follows the ceiling to a new height', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const make = async (cs) => { const res = await ifcOps.previewChangeset(cs.datasetId, writeTools.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []); return typeof res.bytes === 'string' ? new TextEncoder().encode(res.bytes) : res.bytes; };
    const load = async (bytes, name) => { const meta = await importer.run(new File([bytes], name + '.ifc'), { format: 'model' }, null, name); created.push(meta.id); return meta.id; };
    /** Runs lines over the file as `m`, with the lamp and the ceiling, and gives what they print last. */
    const python = async (bytes, lines) => {
      await bridge.writeFile('/data/step/lamp.ifc', bytes.slice());
      const out = await bridge.run(['import json', 'import ifcopenshell', 'import ifcopenshell.util.placement as pl', 'm = ifcopenshell.open("/data/step/lamp.ifc")', 'matrix = getattr(pl, "get_placement", None) or pl.get_local_placement',
        'lamp = m.by_type("IfcLightFixture")[0]', 'cover = [c for c in m.by_type("IfcCovering") if c.PredefinedType == "CEILING"][0]'].concat(lines).join('\n'));
      const error = out.entries.find((x) => x.kind === 'error'); if (error) throw new Error(String(error.text));
      return JSON.parse(out.entries.filter((x) => x.kind === 'stdout').map((x) => x.text).join('').trim().split('\n').pop() || 'null');
    };
    const HEIGHTS = ['M = matrix(cover.ObjectPlacement)', 'pts = [p for r in cover.Representation.Representations for i in r.Items for p in _dataspatium._cs_item_points(i)]',
      'print(json.dumps({"lamp": round(float(matrix(lamp.ObjectPlacement)[2][3]), 4), "ceiling": round(float(min(M[2][0]*p[0] + M[2][1]*p[1] + M[2][2]*p[2] + M[2][3] for p in pts)), 4), "guid": cover.GlobalId, "nested": bool(lamp.Nests)}))'];
    const start = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Lampprov'); created.push(start.id);
    await bridge.start(); await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(start.id); const corners = [[0, 0], [5, 0], [5, 4], [0, 4]];
    const steps = [['create_storeys_and_grid', { storeys: [{ name: 'Plan 7', elevation: 20 }], grid: null }], ...corners.map((from, i) => ['create_wall', { storey: 'Plan 7', start: from, end: corners[(i + 1) % 4], thickness: 0.2, height: 2.7, name: 'V' + i }]),
      ['create_spaces', { storey: 'Plan 7', rooms: [{ at: [2.5, 2], index: null, name: 'Rum', long_name: null }], height: null }], ['create_coverings', { ids: ['new-5'], predefined_type: 'CEILING', thickness: 0.013, height: 2.4, name: 'Innertak' }],
      ['create_element', { storey: 'Plan 7', ifc_class: 'IfcLightFixture', name: 'Lampa', at: [2.5, 2], z: 2.35, shape: { profile: 'rectangle', x: 0.6, y: 0.6, radius: null, outline: null, depth: 0.05, along: null } }], ['nest_elements', { ids: ['new-7'], host: 'new-6' }]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    const lower = async (bytes, name) => { const before = await python(bytes, HEIGHTS); const id = await load(bytes, name); const next = writeTools.create(id); assert.ok(writeTools.call(next, 'update_coverings', { ids: [before.guid], height: 2.2 }).ok); return [before, await python(await make(next), HEIGHTS)]; };
    const made = await make(cs); const [before, after] = await lower(made, 'Lampan i taket'); const unit = (before.ceiling / 22.4); const near = (a, b) => Math.abs(a - b) < 0.002 * unit;
    assert.ok(before.nested && after.nested && near(after.ceiling - before.ceiling, -0.2 * unit), JSON.stringify([before, after])); assert.ok(near(after.lamp - before.lamp, -0.2 * unit), 'the lamp follows: ' + JSON.stringify([before, after]));
    // Another program may set the ceiling's placement at the floor and its body at the height: what the lamp does then is only said (the core's).
    const moved = await python(made, ['P = cover.ObjectPlacement.RelativePlacement', 'c = P.Location.Coordinates', `d = ${2.4 * unit}`, 'P.Location = m.create_entity("IfcCartesianPoint", (c[0], c[1], c[2] - d))', 'Q = lamp.ObjectPlacement.RelativePlacement', 'q = Q.Location.Coordinates', 'Q.Location = m.create_entity("IfcCartesianPoint", (q[0], q[1], q[2] + d))',
      'for r in cover.Representation.Representations:', '    for i in r.Items:', '        k = i.Position.Location.Coordinates if i.Position else (0., 0., 0.)', '        i.Position = m.create_entity("IfcAxis2Placement3D", m.create_entity("IfcCartesianPoint", (k[0], k[1], k[2] + d)), i.Position.Axis if i.Position else None, i.Position.RefDirection if i.Position else None)', 'print(json.dumps(m.to_string()))']);
    const other = await lower(new TextEncoder().encode(moved), 'Taket från ett annat program');
    return 'the app\'s own: ' + JSON.stringify([before, after]) + '; the placement at the floor: ' + JSON.stringify(other);
  }, 900000);

  test('ai class: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
