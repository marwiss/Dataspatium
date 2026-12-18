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
 * a dissolved assembly and an IfcOpeningElement RECESS. Own test data only.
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

  test('ai class: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
