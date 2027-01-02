// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of ai/model-ops, ifc-model-ops's catalogue as tools/model_ops.py writes it (fas 1 b): the module is the copied catalogue's,
 * the write tools take their tools, limits and value lists from it, and the catalogue's examples, one change set in its order,
 * become its operations through the write tools; set_material (core 1.5.0) and remove_classification (core 1.6.0) are checked and
 * described.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const CATALOGUE_FILE = 'python/ifc-model-ops/model-ops.json';
  const ready = () => new Promise((resolve, reject) => D.ensure(['model-new'], resolve).catch(reject));

  test('model-ops: the module is the copied catalogue\'s, at the core\'s form', async (assert) => {
    await ready();
    const catalogue = D.require('ai/model-ops');
    const text = await D.assets.loadText(CATALOGUE_FILE);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    assert.equal(Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join(''), catalogue.SHA256, 'run python -I tools/model_ops.py after copying the catalogue');
    const json = JSON.parse(text);
    assert.equal(catalogue.FORM, json.form);
    assert.equal(catalogue.VERSION, json.catalogue);
    assert.deepEqual(Object.keys(catalogue.LIMITS), Object.keys(json.limits));
    assert.deepEqual(catalogue.ENUMS.statuses, json.enums.statuses.values);
    assert.deepEqual(catalogue.TOOLS.map((tool) => tool.name), json.operations.map((op) => op.name).concat(json.tools.map((tool) => tool.name)));
  });

  test('model-ops: the write tools take their tools, limits and value lists from the catalogue', async (assert) => {
    await ready();
    const { LIMITS, ENUMS, TOOLS } = D.require('ai/model-ops');
    const writeTools = D.require('ai/write-tools');
    assert.deepEqual(writeTools.TOOLS.filter((tool, i) => tool !== TOOLS[i]).map((tool) => tool.name), ['delete_elements'], 'the same tools');
    const [own, core] = [writeTools.TOOLS, TOOLS].map((list) => list.find((tool) => tool.name === 'delete_elements')); assert.deepEqual([Object.keys(own.parameters.properties), own.description.startsWith(core.description)], [Object.keys(core.parameters.properties).concat('opening'), true], 'but for the hole, which is the app\'s own (B-456)'); assert.ok(/underside/.test(TOOLS.find((tool) => tool.name === 'create_element').parameters.properties.z.description), 'how the height is read (P-3037)');
    assert.equal(writeTools.MAX_OPS, LIMITS.max_steps);
    const lists = { TYPE_KINDS: 'type_kinds', MATERIAL_CATEGORIES: 'material_categories', LAYER_ROLES: 'layer_roles', STATUSES: 'statuses', ROLES: 'roles', ELEMENT_CLASSES: 'element_classes', DOOR_OPERATIONS: 'door_operations', WINDOW_PARTITIONS: 'window_partitions' };
    for (const [name, key] of Object.entries(lists)) assert.deepEqual(writeTools[name], ENUMS[key], name);
    // A text is cut at the catalogue's length, and a value with its unit is refused with a unit of the catalogue's list.
    const cs = writeTools.create('model-ops');
    const name = 'x'.repeat(LIMITS.text_length + 5);
    assert.ok(!writeTools.call(cs, 'create_wall', { storey: null, start: [0, 0], end: [4, 0], thickness: null, height: null, name, type: null, partition: null, load_bearing: null, status: null }).error);
    assert.equal(cs.ops[0].name.length, LIMITS.text_length);
    const unit = ENUMS.value_units[ENUMS.value_units.length - 1];
    const refused = writeTools.call(cs, 'set_properties', { ids: ['new-1'], pset: 'Pset_WallCommon', properties: [{ name: 'AcousticRating', value: `40 ${unit}` }] });
    assert.ok(refused.error, `"40 ${unit}" carries a unit`);
  });

  test('model-ops: the catalogue\'s examples, one change set in its order, become its operations through the write tools', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const conformance = D.require('tests/fixtures/conformance');
    const json = JSON.parse(await D.assets.loadText(CATALOGUE_FILE));
    const cs = writeTools.create('model-ops');
    // The catalogue's rule for its examples (conventions.examples, ifc-model-ops's check_catalogue.in_change_set): an example that
    // names an element of another model by its GlobalId or STEP id (in id, ids, wall_id, slab_id, to or items' id), takes a type from
    // a library, or makes rooms is not of the examples' change set, and its refs are not counted; a name, as copy_building's id may
    // be, is the change set's (catalogue 1.31.0). Such an example is called on a copy of the change set as it stands, so that the
    // refs it names are there but the refs it gives are not kept. Since catalogue 1.45.0 part_of, whole, element, port, other,
    // origin_port and realizing_element name elements too, and since 1.53.0 segments, spaces and shape.alignment.id (check_catalogue's NAMING).
    const REF = /^new-[1-9]\d*$/;
    const GUID = /^[0-9A-Za-z_$]{22}$/;
    const inChangeSet = (o) => {
      const named = ['id', 'wall_id', 'slab_id', 'to', 'part_of', 'whole', 'element', 'port', 'other', 'origin_port', 'realizing_element'].map((k) => o[k]).concat((o.shape && o.shape.alignment ? [o.shape.alignment.id] : []), o.ids || [], o.segments || [], o.spaces || [], (o.items || []).filter((x) => x && typeof x === 'object').map((x) => x.id));
      return !(o.tool === 'create_spaces' || (o.library !== undefined && o.library !== null) || named.some((n) => Number.isInteger(n) || (typeof n === 'string' && GUID.test(n) && !REF.test(n))));
    };
    const examples = json.operations.flatMap((op) => op.examples.map((example) => ({ name: op.name, example })));
    // The library of append_flat's example is no file here: its rooms are taken as they are named.
    const source = D.require('data/flat-source'); const { resolve } = source; source.resolve = (_id, given) => ({ named: given, rooms: [] });
    const steps = []; let count = 0;
    try { for (const [i, { name, example }] of examples.entries()) {
      const own = inChangeSet(example.operation);
      const target = own ? cs : Object.assign({}, cs, { ops: cs.ops.slice() });
      const out = writeTools.call(target, name, JSON.parse(JSON.stringify(example.tool)));
      assert.ok(!out.error, `example ${i + 1} (${name}${own ? '' : ', not of the change set'}): ${out.error}`);
      steps.push(writeTools.toWheel(target)[target.ops.length - 1]);
      // The examples are more than a change set holds (max_steps); a step that gives no ref and says nothing of another's is taken out when read.
      const last = cs.ops[cs.ops.length - 1];
      if (own) { count++; if (!last.ref && !last.refs && last.tool !== 'change_class') cs.ops.pop(); }
    } } finally { source.resolve = resolve; }
    assert.ok(count < examples.length, 'some examples are not of the change set');
    // The words the wheel gives the parts and rooms are in the person's language, the catalogue's in English; a dormer's parts have the app's words also where the example names none.
    // A field given as null is one not given, as the core reads it (op.get), and the catalogue's newer examples leave such fields out
    // (catalogue 1.31.0), while the write tools keep an older operation's every field: the two are compared without their nulls.
    const bare = (v) => (Array.isArray(v) ? v.map(bare) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, bare(x)])) : v);
    const words = (op) => { const o = bare(op); for (const key of ['part_names', 'default_name']) if (key in o) o[key] = typeof o[key]; if (o.tool === 'create_dormer') delete o.part_names; return o; };
    for (const [i, { name, example }] of examples.entries()) assert.deepEqual(conformance.canon(words(steps[i])), conformance.canon(words(example.operation)), `example ${i + 1} (${name})`);
  });

  test('model-ops: set_material (core 1.5.0) is checked as the core checks it, and described in the language of the person', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const cs = writeTools.create('model-ops');
    const resource = { library: 'Boverkets klimatdatabas', version: '09.09.000', date: null, library_uri: null, code: '7124', name: 'Betong C30/37', uri: null };
    const ok = writeTools.call(cs, 'set_material', { material: 'Betong', category: 'Concrete', density: 2400, resource });
    assert.ok(ok.ok, JSON.stringify(ok));
    assert.deepEqual(writeTools.toWheel(cs)[0], { tool: 'set_material', material: 'Betong', category: 'concrete', density: 2400, resource });
    assert.equal(ok.description || writeTools.describe(cs.ops[0]), t('ai.change.set_material', { material: 'Betong', facts: [t('ai.change.set_material.category', { category: 'concrete' }),
      t('ai.change.set_material.density', { density: '2400' }), t('ai.change.set_material.resource', { resource: '7124 Betong C30/37', library: 'Boverkets klimatdatabas 09.09.000' })].join(', ') }));
    for (const [args, words] of [[{ material: 'Betong' }, 'give a category, a density, a resource'], [{ material: ' ', density: 2400 }, 'material is required'],
      [{ material: 'Betong', category: 'mud' }, 'category must be'], [{ material: 'Betong', density: 0 }, 'greater than zero'],
      [{ material: 'Betong', density: 40000 }, 'at most 30000'], [{ material: 'Betong', density: '2400 kg/m3' }, 'must be a number'],
      [{ material: 'Betong', resource: { library: 'L' } }, 'its own name'], [{ material: 'Betong', resource: { library: 'L', name: 'N', date: '1/2/2026' } }, 'YYYY-MM-DD'],
      [{ material: 'Betong', resource: { library: 'L', name: 'N', publisher: 'X' } }, 'no field publisher'], [{ material: 'Betong', resource: 'Betong C30/37' }, 'resource is an object']]) {
      const out = writeTools.call(cs, 'set_material', args);
      assert.ok(out.error && out.error.includes(words), `${JSON.stringify(args)}: ${out.error}`);
    }
    assert.equal(cs.ops.length, 1, 'nothing refused was added');
  });

  test('model-ops: set_document (core 1.9.0) names its document, checks the address, cuts the texts but never the address, and is described by the name with the identification and the address, or what there is of them (SA-311, P-3051)', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const cs = writeTools.create('model-ops');
    const plan = writeTools.call(cs, 'set_document', { ids: [7], name: 'Detaljplan för Provby', identification: '1280-P2020/1', location: 'https://example.org/plans/1', description: null, remove: null });
    assert.deepEqual(writeTools.toWheel(cs)[0], { tool: 'set_document', ids: [7], name: 'Detaljplan för Provby', identification: '1280-P2020/1', location: 'https://example.org/plans/1', description: null });
    assert.equal(plan.description, t('ai.change.set_document', { ids: '7', doc: 'Detaljplan för Provby (1280-P2020/1)' }) + t('ai.change.set_document.location', { value: 'https://example.org/plans/1' }), 'the name and the address, for the person who says yes', 'the name, the identification and the address (P-3051)');
    assert.equal(writeTools.call(cs, 'set_document', { ids: [7], name: 'Planen' }).description, t('ai.change.set_document', { ids: '7', doc: 'Planen' }), 'the name without an identification');
    assert.equal(writeTools.call(cs, 'set_document', { ids: [7], location: ' https://example.org/p ' }).description, t('ai.change.set_document', { ids: '7', doc: 'https://example.org/p' }), 'the address, trimmed');
    cs.ops.splice(1, 2);
    const off = writeTools.call(cs, 'set_document', { ids: [7], identification: '1280-P2020/1', remove: true });
    assert.equal(writeTools.toWheel(cs)[1].remove, true);
    assert.equal(off.description, t('ai.change.set_document.remove', { ids: '7', doc: '1280-P2020/1' }));
    writeTools.call(cs, 'set_document', { ids: [7], name: 'x'.repeat(300) });
    assert.equal(writeTools.toWheel(cs)[2].name.length, 255, 'document_text_length');
    for (const [args, words] of [[{ ids: [7] }, 'name, identification or location is required'], [{ ids: [7], location: 'not an address' }, 'location must be an address'], [{ ids: [7], location: 'https://example.org/' + 'x'.repeat(2000) }, 'longer than 2000'], [{ ids: [7], name: 'P', remove: 'yes' }, 'remove must be true, false or null']]) {
      const r = writeTools.call(cs, 'set_document', args);
      assert.ok(r.error && r.error.includes(words), words + ': ' + JSON.stringify(r));
    }
    return 'ok';
  });

  test('model-ops: remove_classification (core 1.6.0) needs its system, keeps code and name as given, and is described by the code first', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const cs = writeTools.create('model-ops');
    const byCode = writeTools.call(cs, 'remove_classification', { ids: [12, 13], system: 'CoClass_KO', code: 'QQA', name: 'Yttervägg' });
    assert.ok(byCode.ok, JSON.stringify(byCode));
    assert.deepEqual(writeTools.toWheel(cs)[0], { tool: 'remove_classification', ids: [12, 13], system: 'CoClass_KO', code: 'QQA', name: 'Yttervägg' });
    assert.equal(byCode.description, t('ai.change.remove_classification', { ids: '12, 13', system: 'CoClass_KO', cls: 'QQA' }), 'the core takes the code first');
    const byName = writeTools.call(cs, 'remove_classification', { ids: [12], system: 'BSAB 96', name: 'Väggar' });
    assert.equal(byName.description, t('ai.change.remove_classification', { ids: '12', system: 'BSAB 96', cls: 'Väggar' }));
    const all = writeTools.call(cs, 'remove_classification', { ids: [12], system: 'BSAB 96' });
    assert.deepEqual(writeTools.toWheel(cs)[2], { tool: 'remove_classification', ids: [12], system: 'BSAB 96', code: null, name: null });
    assert.equal(all.description, t('ai.change.remove_classification', { ids: '12', system: 'BSAB 96', cls: t('ai.change.remove_classification.all') }), 'every class of the system');
    for (const [args, words] of [[{ ids: [12], system: ' ' }, 'system is required'], [{ ids: [], system: 'BSAB 96' }, 'ids']]) {
      const out = writeTools.call(cs, 'remove_classification', args);
      assert.ok(out.error && out.error.includes(words), `${JSON.stringify(args)}: ${out.error}`);
    }
    assert.equal(cs.ops.length, 3, 'nothing refused was added');
  });

  test('model-ops: set_classification\'s parents (catalogue 1.3.0) are checked as the core checks them and named in its description', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const cs = writeTools.create('model-ops');
    const parents = [{ code: '2', name: 'Byggdelar', uri: null }, { code: '21', name: 'Väggar' }];
    const ok = writeTools.call(cs, 'set_classification', { ids: [12], system: 'Exempelsystem', code: '21.11', name: 'Bärande ytterväggar', parents });
    assert.ok(ok.ok, JSON.stringify(ok));
    assert.deepEqual(writeTools.toWheel(cs)[0].parents, [{ code: '2', name: 'Byggdelar', uri: null }, { code: '21', name: 'Väggar', uri: null }], 'every field given, null when left out');
    assert.equal(ok.description, t('ai.change.set_classification', { ids: '12', system: 'Exempelsystem', cls: `21.11 Bärande ytterväggar (${t('ai.change.set_classification.under', { path: '2 › 21' })})` }));
    const none = writeTools.call(cs, 'set_classification', { ids: [12], system: 'Exempelsystem', code: '21', name: 'Väggar', parents: [] });
    assert.ok(none.ok && !('parents' in writeTools.toWheel(cs)[1]), 'an empty list is none');
    for (const [p, words] of [[[{ code: '2' }, { code: '2' }], 'none may repeat'], [[{ code: '21.11' }], 'none may repeat'], [[{ uri: 'x' }], 'parent 1 needs a code or a name'],
      [[{ code: '2', label: 'x' }], 'parent 1 is an object'], ['2', 'parents is a list'], [Array.from({ length: 17 }, (_, i) => ({ code: String(i) })), 'at most 16 parents']]) {
      const out = writeTools.call(cs, 'set_classification', { ids: [12], system: 'Exempelsystem', code: '21.11', name: 'Bärande ytterväggar', parents: p });
      assert.ok(out.error && out.error.includes(words), `${JSON.stringify(p)}: ${out.error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
  });

  test('model-ops: set_classification and remove_classification take materials by name (catalogue 1.4.0), with ids or without', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const cs = writeTools.create('model-ops');
    const set = writeTools.call(cs, 'set_classification', { materials: ['Betong', ' Puts ', 'Betong'], system: 'Exempelsystem', code: 'M1', name: 'Mineraliska material' });
    assert.ok(set.ok, JSON.stringify(set));
    assert.deepEqual(writeTools.toWheel(cs)[0], { tool: 'set_classification', materials: ['Betong', 'Puts'], system: 'Exempelsystem', code: 'M1', name: 'Mineraliska material', uri: null }, 'no ids, the names trimmed and once each');
    assert.equal(set.description, t('ai.change.set_classification', { ids: t('ai.change.classification.materials', { n: 2, names: 'Betong, Puts' }), system: 'Exempelsystem', cls: 'M1 Mineraliska material' }));
    const both = writeTools.call(cs, 'remove_classification', { ids: [12], materials: ['Puts'], system: 'Exempelsystem', code: 'M1' });
    assert.ok(both.ok, JSON.stringify(both));
    assert.deepEqual(writeTools.toWheel(cs)[1], { tool: 'remove_classification', ids: [12], materials: ['Puts'], system: 'Exempelsystem', code: 'M1', name: null });
    assert.ok(both.description.includes('12, ' + t('ai.change.classification.materials', { n: 1, names: 'Puts' })), both.description);
    for (const [args, words] of [[{ system: 'Exempelsystem', name: 'X' }, 'give ids (elements, types or the spatial structure), materials'],
      [{ materials: [], system: 'Exempelsystem', name: 'X' }, 'materials must be a list'], [{ materials: 'Betong', system: 'Exempelsystem', name: 'X' }, 'materials must be a list'],
      [{ materials: [' '], system: 'Exempelsystem', name: 'X' }, 'materials must be a list']]) {
      const out = writeTools.call(cs, 'set_classification', args);
      assert.ok(out.error && out.error.includes(words), `${JSON.stringify(args)}: ${out.error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
  });

  test('model-ops: set_classification and remove_classification take profiles by name (catalogue 1.18.0, F196 c, F501 a)', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/i18n');
    const cs = writeTools.create('model-ops');
    const set = writeTools.call(cs, 'set_classification', { profiles: ['L40 90x225', ' L40 90x225 '], materials: ['Limträ'], system: 'Exempelsystem', code: 'P1', name: 'Balk' });
    assert.ok(set.ok, JSON.stringify(set));
    assert.deepEqual(writeTools.toWheel(cs)[0], { tool: 'set_classification', materials: ['Limträ'], profiles: ['L40 90x225'], system: 'Exempelsystem', code: 'P1', name: 'Balk', uri: null }, 'the names trimmed and once each');
    assert.ok(set.description.includes(t('ai.change.classification.profiles', { n: 1, names: 'L40 90x225' })), set.description);
    const off = writeTools.call(cs, 'remove_classification', { profiles: ['L40 90x225'], system: 'Exempelsystem', code: 'P1' });
    assert.ok(off.ok, JSON.stringify(off));
    assert.deepEqual(writeTools.toWheel(cs)[1], { tool: 'remove_classification', profiles: ['L40 90x225'], system: 'Exempelsystem', code: 'P1', name: null });
    for (const args of [{ profiles: [], system: 'Exempelsystem', name: 'X' }, { profiles: 'L40', system: 'Exempelsystem', name: 'X' }, { profiles: [' '], system: 'Exempelsystem', name: 'X' }]) {
      const out = writeTools.call(cs, 'set_classification', args);
      assert.ok(out.error && out.error.includes('profiles must be a list'), `${JSON.stringify(args)}: ${out.error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
  });
})();
