// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the register of commands (data/command-register, B-402 and B-404) against the code: every post has its command and the
 * other way round, the tier of the register is the app's, the examples pass the checks, the lists of values in the schemas are the
 * code's, the old names and the addresses (`table.…`, `model.…`) reach the same command under the same approval, and a step reads in
 * the core's form. What needs no app (the texts, the names, the app's lists of functions) is tools/check_ways.py's. The model is
 * stubbed; nothing touches the net, and Python starts only when its components are there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands');
  const register = D.require('data/command-register');
  const datasets = D.require('data/datasets');
  const flows = D.require('data/flows');
  const tier = D.require('platform/tier');
  const words = D.require('data/step-words');
  const t = D.require('ui/i18n').t;
  commands.setStrict(true);
  const yes = async () => true;
  /** @type {string[]} */ const created = [];
  async function table(name) {
    const meta = await datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 20]] });
    created.push(meta.id); return meta;
  }

  test('register: every post has its command and every command its post, with the tier the app has and an example that passes', async (assert) => {
    const all = commands.list({ all: true }); const posts = register.COMMANDS;
    assert.deepEqual(all.map((c) => c.name).filter((n) => n !== 'send_test').sort(), posts.map((c) => c.name).sort());
    for (const c of posts) {
      assert.equal(tier.keyOf(tier.tierOf('cmd:' + c.name)), c.tier, 'the tier of ' + c.name);
      assert.deepEqual(commands.validate(c.name, c.example), [], 'the example of ' + c.name);
      const said = words.title(c.name, c.example);
      assert.ok(said && said !== c.name, c.name + ' in words');
    }
    const schema = (name, arg) => register.entry(name).parameters.properties[arg];
    assert.deepEqual(schema('list_items', 'type').enum, commands.ITEM_TYPES);
    assert.deepEqual(schema('create_chart', 'type').enum, commands.CHART_TYPES);
    for (const type of commands.CHART_TYPES) assert.ok(register.entry('create_chart').description.includes(type), type);
    assert.ok(schema('read_rows', 'limit').description.includes('1–' + commands.MAX_ROWS) && register.entry('run_sql').description.includes(String(commands.MAX_ROWS)), 'the most rows');
    return posts.length + ' commands';
  });

  test('register: an old name is understood under the same rules, told the new one and never listed', async (assert) => {
    const meta = await table('Registerprov namn');
    const names = commands.list({ all: true }).map((c) => c.name).concat(commands.tools().map((c) => c.name));
    for (const c of register.COMMANDS) for (const old of c.replaces || []) {
      assert.ok(!names.includes(old), old + ' is not listed');
      if (old !== 'model_operations') assert.equal(commands.get(old), commands.get(c.name), old + ' is ' + c.name);
    }
    const r = await commands.run('column_stats', { dataset: meta.id, column: 'antal' });
    assert.ok(r.ok && r.result.sum === 30 && r.result.renamed_to === 'summarize_column', JSON.stringify(r));
    const saved = await commands.run('column_stats', { dataset: meta.id, column: 'antal' }, { trusted: true, saved: true });
    assert.ok(saved.ok && !('renamed_to' in saved.result), 'a saved flow keeps the answer it had');
    const list = await commands.run('list_to_dataset', { list: 'x', name: null });
    assert.ok(!list.ok && list.refused, 'an old name that writes asks as the new one does');
    // A flow saved with an old name is kept with the new one.
    const kept = await flows.save({ name: 'Registerprov flöde', steps: [{ type: 'command', params: { command: 'column_stats', args: { dataset: meta.id, column: 'antal' } } }] });
    try { assert.equal(kept.steps[0].params.command, 'summarize_column'); assert.ok((await flows.run(kept)).ok); } finally { await flows.remove(kept.id); }
    return 'ok';
  });

  test('register: an operation of Bearbeta runs by its address, approved and undone as apply_operation; JSON arguments may be objects', async (assert) => {
    const meta = await table('Registerprov adress');
    const listed = await commands.run('list_operations', { group: null });
    const row = listed.result.operations.find((o) => o.id === 'rename_column');
    assert.ok(row && row.address === 'table.rename_column' && row.writes && listed.result.groups.includes('model') && !listed.result.operations.some((o) => o.group === 'model'), JSON.stringify(listed.result.groups));
    const told = await commands.run('describe_operation', { operation: 'table.rename_column' });
    assert.ok(told.ok && told.result.parameters.properties.column, told.error);
    const args = { dataset: meta.id, column: 'antal', name: 'invanare' };
    const unasked = await commands.run('table.rename_column', args);
    assert.ok(!unasked.ok && unasked.refused, 'an address asks for approval');
    /** @type {any[]} */ const asked = [];
    const no = await commands.run('table.rename_column', args, { approve: async (cmd, given) => { asked.push([cmd.name, given]); return false; } });
    assert.ok(!no.ok && no.refused && asked[0][0] === 'apply_operation' && /invanare/.test(asked[0][1].params) && asked[0][1].operation === 'rename_column', JSON.stringify(asked));
    const done = await commands.run('table.rename_column', args, { approve: yes });
    assert.ok(done.ok, done.error);
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), ['kommun', 'invanare']);
    const back = await commands.run('apply_operation', { dataset: meta.id, operation: 'rename_column', params: { column: 'invanare', name: 'antal' } }, { approve: yes });
    assert.ok(back.ok, back.error);
    const missing = await commands.run('table.rename_column', { column: 'a' }, { approve: yes });
    assert.ok(!missing.ok && /dataset/.test(missing.error), missing.error);
    assert.equal(words.title('table.rename_column', args), words.title('apply_operation', { operation: 'rename_column', params: args }), 'in words as the operation');
    return 'ok';
  });

  test('register: a modelling operation runs by its address as a change set of one step, and never past the person', async (assert) => {
    const ifcOps = D.require('data/ifc-ops'); const recipes = D.require('data/recipes');
    const model = await datasets.create({ name: 'Registerprov modell', columns: [{ name: 'id', type: 'integer' }, { name: 'typ', type: 'text' }], rows: [[1, 'IfcWall']], kind: 'model' });
    created.push(model.id);
    const listed = await commands.run('list_operations', { group: 'model' });
    assert.ok(listed.ok, listed.error);
    const wall = listed.result.operations.find((o) => o.address === 'model.create_wall'); const read = listed.result.operations.find((o) => o.address === 'model.list_storeys');
    assert.ok(wall.writes === true && read.writes === false && !listed.result.operations.some((o) => o.id === 'manage_changeset'), 'the operations and the read tools');
    for (const name of register.MODEL_READS) assert.ok(listed.result.operations.some((o) => o.id === name && !o.writes), name + ' is a read tool of the app');
    const bare = await commands.run('describe_operation', { operation: 'create_wall' });
    assert.ok(bare.ok && bare.result.address === 'model.create_wall' && bare.result.parameters.properties.start, bare.error);
    const none = await commands.run('describe_operation', { operation: 'model.read_section' });
    assert.ok(!none.ok, 'a tool that asks a service is none of them');

    const args = { dataset: model.id, storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 2.7, name: 'Vägg S' };
    const flat = Object.assign({ tool: 'create_wall' }, args, { dataset: undefined }); delete flat.dataset;
    const forms = [[flat], [{ tool: 'create_wall', arguments: { ...flat, tool: undefined } }], [{ tool: 'model.create_wall', args: { ...flat, tool: undefined } }]].map((x) => JSON.parse(JSON.stringify(x)));
    for (const steps of forms) {
      const checked = await commands.run('check_model_changes', { dataset: model.id, steps });
      assert.ok(checked.ok && checked.result.wrong === 0 && checked.result.steps[0].ref === 'new-1', JSON.stringify(checked));
    }
    const kept = { preview: ifcOps.previewChangeset, apply: recipes.apply }; /** @type {any[]} */ const applied = []; let errors = 0;
    ifcOps.previewChangeset = async () => ({ report: { errors, findings: errors ? [{ level: 'error', message: 'Fel i schemat' }] : [], created: [{ ref: 'new-1', guid: 'g', ifc_class: 'IfcWall', name: 'Vägg S' }] } });
    recipes.apply = async (id, op, params) => { applied.push([id, op, params]); return { report: { errors: 0, created: [{ ref: 'new-1', guid: 'g', ifc_class: 'IfcWall', name: 'Vägg S' }] } }; };
    try {
      let asks = 0; const ask = async () => { asks += 1; return true; };
      const unasked = await commands.run('model.create_wall', args);
      assert.ok(!unasked.ok && unasked.refused && !applied.length, 'not without the person');
      const unattended = await commands.run('model.create_wall', args, { trusted: true, unattended: true });
      assert.ok(!unattended.ok && !applied.length, 'not in a flow at start');
      const unknown = await commands.run('model.fly', args, { approve: ask });
      assert.ok(!unknown.ok && unknown.error === t('commands.err.model.tool', { name: 'fly' }) && !asks, 'an operation that does not exist is not asked about');
      const other = await commands.run('model.manage_changeset', { dataset: model.id, action: 'clear' }, { approve: ask });
      assert.ok(!other.ok && !asks, other.error);
      // An argument named tool cannot make the step another than the one the person sees.
      const sly = await commands.run('model.create_wall', Object.assign({}, args, { tool: 'delete_elements' }), { approve: async (_cmd, given) => { assert.equal(JSON.parse(given.steps)[0].tool, 'create_wall'); return false; } });
      assert.ok(!sly.ok, 'refused');
      const done = await commands.run('model.create_wall', args, { approve: ask });
      assert.ok(done.ok && done.result.done && done.result.created[0].guid === 'g' && asks === 1 && applied.length === 1 && applied[0][1] === 'ifc_changeset', JSON.stringify(done));
      const wrong = await commands.run('model.create_wall', Object.assign({}, args, { end: [0, 0] }), { approve: ask });
      assert.ok(!wrong.ok && wrong.error && applied.length === 1, 'a wrong step is an error, not an answer: ' + JSON.stringify(wrong));
      errors = 1;
      const bad = await commands.run('model.create_wall', args, { approve: ask });
      assert.ok(!bad.ok && /Fel i schemat/.test(bad.error) && applied.length === 1, bad.error);
    } finally { ifcOps.previewChangeset = kept.preview; recipes.apply = kept.apply; }
    return 'ok';
  });

  test("register: the core's reads take a dataset for the model, never start Python unasked and say a refusal in the app's words", async (assert) => {
    await D.ensure(['engines', 'recipes', 'model-new']);
    const ifcOps = D.require('data/ifc-ops'); const { bridge } = D.require('data/python-bridge');
    const make = async (name) => { const m = await datasets.create({ name, columns: [{ name: 'id', type: 'integer' }], rows: [[1]], kind: 'model' }); created.push(m.id); return m; };
    const a = await make('Registerprov tidigare'); const b = await make('Registerprov senare'); const plain = await table('Registerprov tabell');
    const real = ifcOps.coreRead; const state = bridge.state; /** @type {any[]} */ const asked = []; /** @type {any} */ let answer = { count: 0, classes: {}, elements: [], more: 0 };
    ifcOps.coreRead = async (name, ids, args) => { asked.push([name, ids, args]); if (answer instanceof Error) throw answer; return answer; };
    try {
      bridge.state = 'idle';
      const idle = await commands.run('find_elements', { dataset: a.id });
      assert.ok(!idle.ok && idle.error === t('commands.err.python.read') && !asked.length, idle.error);
      bridge.state = 'ready';
      const none = await commands.run('list_rooms', { dataset: plain.id });
      assert.ok(!none.ok && none.error === t('commands.err.model', { name: plain.name }) && !asked.length, none.error);
      const found = await commands.run('find_elements', { dataset: a.name, ifc_class: 'IfcDoor', storey: null });
      assert.ok(found.ok, found.error); assert.deepEqual(asked.pop(), ['find_elements', [a.id], { ifc_class: 'IfcDoor' }]);
      answer = { by: 'step', unit_scale: { a: 1, b: 1 }, added: [], removed: [], changed: [], replaced: [], truncated: false, unplaced: [], shared: [], same: 1, dangling: [], read: 'whole', why: null };
      const both = await commands.run('compare_versions', { a: a.id, b: b.name, by_guid: true });
      assert.ok(both.ok, both.error); assert.deepEqual(asked.pop(), ['compare_versions', [a.id, b.id], { entries: 200, by_guid: true }]);
      const far = await commands.run('list_rooms', { dataset: a.id, limit: 201 });
      assert.ok(!far.ok && !asked.length, 'over the most');
      for (const [said, key, values] of [["there is no storey named Plan 9; the storeys are Plan 1, Plan 2", 'storey', { name: 'Plan 9', list: 'Plan 1, Plan 2' }], ['IfcDor is no class of IFC4', 'schema', { cls: 'IfcDor', schema: 'IFC4' }],
        ['ifc_class must be an IFC class, such as IfcWall', 'cls', {}], ['IfcOwnerHistory has no GlobalId: ask for a class of IfcRoot, such as IfcWall, IfcSpace or IfcWallType', 'root', { cls: 'IfcOwnerHistory' }],
        ['IfcPropertySet is no object of the model: give the id of an element, a type or a spatial element', 'object', { cls: 'IfcPropertySet' }], ['limit must be a whole number, 0 or more', 'whole', { name: 'limit' }]]) {
        answer = new Error('Traceback (most recent call last):\n  File "x"\nifc_model_ops.ModelOpsError: ' + said);
        const no = await commands.run('find_elements', { dataset: a.id });
        assert.equal(no.error, t('core.err.read.' + key, values));
      }
    } finally { ifcOps.coreRead = real; bridge.state = state; }
    return 'ok';
  });

  test("register: the core's reads of two versions of a house in the app's Python", async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new']);
    const { bridge } = D.require('data/python-bridge'); const text = D.require('tests/fixtures/plan-house').house;
    const wall = /=IFCWALL\('([^']+)',([^,]*),'([^']*)'/.exec(text); assert.ok(wall, 'the fixture has a wall');
    const later = text.replace(wall[0], wall[0].slice(0, -wall[3].length - 1) + "Nytt namn'"); /** @type {string[]} */ const ids = [];
    try {
      for (const [name, body] of [['Register tidigare', text], ['Register senare', later]]) ids.push((await D.require('io/import').run(new File([body], name + '.ifc'), { format: 'model' }, null, name)).id);
      await bridge.start();
      const read = async (name, args) => { const r = await commands.run(name, args); assert.ok(r.ok, name + ': ' + r.error); return r.result; };
      const walls = await read('find_elements', { dataset: ids[1], ifc_class: 'IfcWall', name: 'nytt namn' });
      assert.deepEqual([walls.count, walls.elements.map((x) => x.global_id)], [1, [wall[1]]]);
      assert.equal((await read('read_element', { dataset: ids[1], id: wall[1] })).name, 'Nytt namn');
      const rooms = await read('list_rooms', { dataset: ids[0], contents: true });
      assert.ok(rooms.count === rooms.rooms.length && rooms.rooms.every((r) => r.contents), JSON.stringify(rooms).slice(0, 300));
      const [hall] = rooms.rooms; assert.deepEqual([hall.floor, hall.contents.IfcDoor.elements.map((x) => x.name).sort()], [0, ['Innerdörr', 'Ytterdörr']], 'the room\'s doors (P-3027): ' + JSON.stringify(hall.contents)); assert.deepEqual(hall.outline.map((p) => p.join()).sort(), ['0.1,0.1', '0.1,5.9', '2.9,0.1', '2.9,5.9'], 'its outline as the steps take it');
      const door = await read('read_element', { dataset: ids[0], id: hall.contents.IfcDoor.elements.find((x) => x.name === 'Innerdörr').global_id }); assert.deepEqual([door.place.storey, door.place.at, door.place.z, door.place.rotation, door.place.box.max], ['Plan 1', [3, 2], 0, 90, [3.025, 2.9, 2.1]], JSON.stringify(door.place));
      assert.ok((await read('suspect_classes', { dataset: ids[0] })).bodies > 0, 'bodies');
      const diff = await read('compare_versions', { a: ids[0], b: ids[1] });
      assert.deepEqual([diff.by, diff.added, diff.removed, diff.changed.map((c) => [c.guid, c.attributes.map((x) => [x.path, x.old, x.new])])], ['step', [], [], [[wall[1], [['Name', wall[3], 'Nytt namn']]]]]);
      const no = await commands.run('find_elements', { dataset: ids[0], storey: 'Plan 99' });
      assert.ok(!no.ok && no.error.startsWith(t('core.err.read.storey', { name: 'Plan 99', list: '' }).slice(0, 20)), no.error);
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 900000);

  test('register: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id);
    assert.ok(true); return 'ok';
  });
})();
