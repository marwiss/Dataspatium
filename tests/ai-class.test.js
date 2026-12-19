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
 * shares, and a room separation line that divides a room in two, whose spaces reach the walls' inner faces (B-145). Own test data
 * only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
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
    for (const cls of ['IfcSpace', 'IfcBuildingStorey', 'IfcOpeningElement', 'IfcDoorType']) assert.ok(refused('change_class', { ids: [12], ifc_class: cls }).includes('building element'), cls);
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'GATE-1' }).includes('predefined_type'), 'a predefined type of other signs');
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'GATE', object_type: 'Port' }).includes('USERDEFINED'), 'object_type with another predefined type');
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', predefined_type: 'USERDEFINED' }).includes('needs object_type'), 'USERDEFINED without its name');
    assert.ok(refused('change_class', { ids: [12], ifc_class: 'IfcDoor', detach: 'yes' }).includes('detach must be'), 'detach not a boolean');
    assert.ok(refused('change_class', { ids: ['new-7'], ifc_class: 'IfcDoor' }).includes('not a ref'), 'a ref not made');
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
        assert.ok(lines[1].includes('NOTDEFINED') && !lines[1].includes('Ram'), code + ': ' + lines[1]);
        assert.ok(lines[2].includes('3') && lines[2].includes('(0, 0.6, 0)') && lines[2].includes('new-4–new-5') && lines[2].includes('new-2'), code + ': ' + lines[2]);
        assert.ok(lines[3].includes('new-6') && !lines[3].includes('new-2'), code + ': ' + lines[3]);
        assert.ok(lines[4].includes('new-3'), code + ': ' + lines[4]);
        assert.ok(lines[5].includes('0.05') && lines[5] !== writeTools.describe(Object.assign({}, cs.ops[7], { side: 'left' })), code + ': ' + lines[5]);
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
      [{ ids: [12, '12'], predefined_type: 'FLOORING', thickness: 0.02 }, 'twice'], [{ ids: ['new-2'], predefined_type: 'CLADDING', thickness: 0.02 }, 'new-2 is a space'],
      [{ ids: ['new-1'], predefined_type: 'CEILING', thickness: 0.02 }, 'new-1 is a wall'], [{ ids: [12], type: 'new-1' }, 'is not a type'],
      [{ ids: [12], type: 'new-10' }, 'takes a covering type'], [{ ids: [12], type: 'new-3', predefined_type: 'CEILING' }, 'a covering of FLOORING, not CEILING'],
      [{ ids: [12], type: 'new-3', thickness: 0.02 }, 'differs from the 0.014 m'], [{ ids: [12], type: 'new-11' }, 'is NOTDEFINED'],
      [{ ids: [12], predefined_type: 'FLOORING', thickness: 0.02, type: 'new-99' }, 'not a ref'], [{ ids: Array.from({ length: 501 }, (_, i) => i + 1), predefined_type: 'FLOORING', thickness: 0.02 }, 'at most 500']]) {
      assert.ok(refused('create_coverings', args).includes(words), `${words}: ${refused('create_coverings', args)}`);
    }
    assert.ok(writeTools.call(cs, 'create_coverings', { ids: [12], type: 'new-11', predefined_type: 'CEILING' }).ok, 'a NOTDEFINED type takes the kind given');
    assert.equal(cs.ops.length, ops + 3, 'nothing refused was added');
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
        assert.ok(lines[1].startsWith('new-5, new-6') && lines[1].includes('Gips') && lines[1].includes('0.013') && lines[1].includes('2.4'), code + ': ' + lines[1]);
        assert.ok(lines[2].includes('0.022') && lines[2].includes(' 2 '), code + ': ' + lines[2]);
        assert.ok(lines[3].includes(GUID), code + ': ' + lines[3]);
        const word = (kind) => i18n.t('ai.change.create_coverings.' + kind);
        assert.ok(lines[0].includes(word('typed')) && lines[1].includes(word('CEILING')) && lines[2].includes(word('CLADDING')) && lines[3].includes(word('typed')), code + ': the kinds: ' + lines.join(' | '));
        assert.ok(lines[2].includes(i18n.t('ai.change.create_coverings.left')) && lines[1].includes(i18n.t('ai.change.create_coverings.ceiling_height', { height: '2.4' })), code + ': the side and the ceiling\'s height');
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
        assert.ok(lines[0].startsWith('new-6') && lines[0].includes('Trapphål') && lines[0].includes('new-2') && lines[0].includes(say('ai.change.create_slab_opening.rectangle', { width: '1.2', length: '3', x: '1', y: '1' })), code + ': ' + lines[0]);
        assert.ok(lines[1].startsWith('new-7') && lines[1].includes('12') && lines[1].includes('0.05') && lines[1].includes(say('ai.change.create_slab_opening.outline', { n: '3' })) && lines[1] !== writeTools.describe(Object.assign({}, cs.ops[7], { side: 'top' })), code + ': ' + lines[1]);
        assert.ok(lines[2].startsWith('new-8') && lines[2].includes('C1') && lines[2].includes('new-5'), code + ': ' + lines[2]);
        assert.ok(lines[3].startsWith('new-9') && lines[3].includes('Gräns') && lines[3].includes(say('ai.change.storey.lowest')) && lines[3].includes('(12, 4)'), code + ': ' + lines[3]);
        assert.ok(lines[4].includes(say('ai.change.copy_elements.turned', { angle: '90', x: '6', y: '0' })) && !lines[5].includes('360'), code + ': ' + lines[4] + ' | ' + lines[5]);
        assert.ok(lines[6].includes(say('ai.change.create_coverings.INSULATION')) && lines[6].includes(say('ai.change.create_coverings.bottom')), code + ': ' + lines[6]);
        assert.ok(lines[7].includes(say('ai.change.create_coverings.MEMBRANE')) && lines[7].includes(say('ai.change.create_coverings.top')), code + ': ' + lines[7]);
        assert.ok(lines[8].includes(say('ai.change.create_coverings.levels', { base: '2.7', top: '3' })), code + ': ' + lines[8]);
        assert.ok(lines[9].includes(say('ai.change.create_coverings.from', { base: '2.7' })) && lines[10].includes(say('ai.change.create_coverings.up_to', { top: '0.5' })), code + ': ' + lines[9] + ' | ' + lines[10]);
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

  test('ai class: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
