// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Ändra med AI (step 2 of the AI modelling): the write tools check every call and fill a change set with refs, the agent in
 * change mode fills it through a mocked provider, the panel previews the candidate in 3D and approves it as the recipe step
 * ifc_changeset with the wheel stubbed (Pyodide never runs in the suite), undo restores the file exactly, a change set with schema
 * errors cannot be approved, a publish on a stale base is refused with 412 version_conflict by a mocked Dataregium, the preview asks
 * the server's precheck, and a change set goes to the server as a change proposal (a BCF topic with the snippet in its form).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.lastProvider');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const recipes = D.require('data/recipes');
  const providers = D.require('ai/providers');
  const agent = D.require('ai/agent');
  const writeTools = D.require('ai/write-tools');
  const { bridge } = D.require('data/python-bridge');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const CHANGE = 'dataspatium-asset://tests/ai-change';
  const world = { calls: 0 };
  let ds = null; let provider = null;
  /** The mocked Anthropic in change mode: a storey, a grid and a wall; then properties on the wall by its ref and a delete nobody asked for; then the answer. */
  D.net.virtual('tests/ai-change/', (url) => {
    if (!url.endsWith('/v1/messages')) return Promise.resolve(json({ error: { message: 'no such path' } }, 404));
    world.calls++;
    const n = world.calls % 3;
    if (n === 1) return Promise.resolve(json({ id: 'm1', content: [{ type: 'tool_use', id: 'tu1', name: 'create_storeys_and_grid', input: { storeys: [{ name: 'Plan 3', elevation: 6 }], grid: { x_spacing: 6, x_count: 1, y_spacing: 4, y_count: 1 } } }, { type: 'tool_use', id: 'tu2', name: 'create_wall', input: { storey: 'Plan 3', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3, name: 'Vägg S' } }], stop_reason: 'tool_use', usage: { input_tokens: 100, output_tokens: 50 } }));
    if (n === 2) return Promise.resolve(json({ id: 'm2', content: [{ type: 'tool_use', id: 'tu3', name: 'set_properties', input: { ids: ['new-1'], pset: 'Pset_WallCommon', properties: [{ name: 'IsExternal', value: true }] } }, { type: 'tool_use', id: 'tu4', name: 'delete_elements', input: { ids: ['new-1'], confirm: false } }], stop_reason: 'tool_use', usage: { input_tokens: 100, output_tokens: 50 } }));
    return Promise.resolve(json({ id: 'm3', content: [{ type: 'text', text: 'Ändringssetet har en våning med rutnät, en vägg och dess egenskaper.' }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 20 } }));
  });

  test('ai change: the write tools check each call, fill the change set with refs and refuse what the person has not asked for', async (assert) => {
    const cs = writeTools.create('x');
    const storeys = writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], grid: { x_spacing: 6, x_count: 1, y_spacing: 4, y_count: 1 } });
    assert.ok(storeys.ok && storeys.step === 1 && !storeys.ref, 'storeys and a grid, no ref');
    const wall = writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: null, height: null, name: 'Vägg S' });
    assert.equal(wall.ref, 'new-1'); assert.equal(cs.ops[1].thickness, 0.2); assert.equal(cs.ops[1].height, 3, 'defaults filled in');
    const slab = writeTools.call(cs, 'create_slab', { storey: 'Plan 1', outline: null, thickness: null, name: null });
    assert.equal(slab.ref, 'new-2');
    const door = writeTools.call(cs, 'create_opening', { wall_id: 'new-1', offset: 1, width: null, height: null, sill: null, fill: 'door', name: 'Dörr' });
    assert.equal(door.ref, 'new-3'); assert.equal(cs.ops[3].fill, 'door');
    assert.ok(writeTools.call(cs, 'create_opening', { wall_id: 'new-9', offset: 1, width: null, height: null, sill: null, fill: null, name: null }).error, 'a ref that does not exist');
    // As model-ops.json 1.0.0 states the form: no ref with a leading zero, and a name of spaces only is no name.
    assert.ok(writeTools.call(cs, 'create_opening', { wall_id: 'new-01', offset: 1, width: null, height: null, sill: null, fill: null, name: null }).error, 'new-01 is no ref');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: '   ', elevation: 6 }], grid: null }).error, 'a storey named with spaces only');
    assert.ok(writeTools.call(cs, 'set_properties', { ids: ['new-1'], pset: '  ', properties: [{ name: 'a', value: 1 }] }).error, 'a set named with spaces only');
    assert.ok(writeTools.call(cs, 'create_wall', { storey: null, start: [0, 0], end: [0, 0], thickness: 0.2, height: 3, name: null }).error, 'a wall without length');
    assert.ok(writeTools.call(cs, 'create_wall', { storey: null, start: [0, 0], end: [1, 0], thickness: -1, height: 3, name: null }).error, 'a negative thickness');
    const props = writeTools.call(cs, 'set_properties', { ids: ['new-1', 12], pset: 'Pset_WallCommon', properties: [{ name: 'IsExternal', value: true }, { name: 'FireRating', value: 'EI60' }] });
    assert.ok(props.ok); assert.deepEqual(cs.ops[4].properties, { IsExternal: true, FireRating: 'EI60' }); assert.deepEqual(cs.ops[4].ids, ['new-1', 12]);
    assert.ok(writeTools.call(cs, 'set_properties', { ids: [], pset: 'x', properties: [{ name: 'a', value: 1 }] }).error, 'ids required');
    assert.ok(writeTools.call(cs, 'assign', { ids: [12], storey: null, material: null }).error, 'assign needs a storey or a material');
    assert.ok(writeTools.call(cs, 'transform_elements', { ids: [12], dx: 0, dy: null, dz: 0 }).error, 'a move of nothing');
    const refused = writeTools.call(cs, 'delete_elements', { ids: [12], confirm: null });
    assert.ok(refused.error && refused.error.includes('confirm'), 'deleting without confirm is refused: ' + refused.error);
    assert.ok(writeTools.call(cs, 'delete_elements', { ids: [12], confirm: true }).ok);
    assert.equal(cs.ops.length, 6); assert.deepEqual(writeTools.summary(cs), { steps: 6, creates: 4, deletes: 1 });
    const list = writeTools.call(cs, 'manage_changeset', { action: 'list' });
    assert.equal(list.steps.length, 6); assert.equal(list.steps[1].ref, 'new-1'); assert.ok(list.steps[1].description.includes('Vägg S'), list.steps[1].description);
    assert.ok(writeTools.call(cs, 'manage_changeset', { action: 'remove_last' }).ok); assert.equal(cs.ops.length, 5);
    assert.ok(writeTools.toWheel(cs).every((op) => !('ref' in op)), 'the wheel counts refs itself');
    // What the app sends to a model has a name in the person's language where none was given (B-168); the steps themselves stay as made.
    const named = writeTools.create('names'); const step = (tool, args) => { const r = writeTools.call(named, tool, args); assert.ok(r.ok, tool + ': ' + r.error); };
    step('create_wall', { storey: 'Plan 1', start: [0, 0], end: [5, 0] }); step('create_wall', { storey: 'Plan 1', start: [0, 0], end: [0, 5], name: 'V9' });
    step('create_opening', { wall_id: 'new-1', offset: 1, width: 1, height: 2.1, fill: 'door' }); step('create_opening', { wall_id: 'new-1', offset: 3, width: 1, height: 1 });
    step('create_elements', { operation: 'create_wall', items: [{ start: [0, 0], end: [1, 0] }, { start: [1, 0], end: [1, 3], name: 'Egen' }], common: { storey: 'Plan 1' } });
    step('create_property_line', { outline: [[0, 0], [9, 0], [9, 9]], kind: 'setback' }); step('create_storeys_and_grid', { storeys: [{ name: 'P2', elevation: 3 }], grid: null });
    const n = (key) => D.t('model.name.' + key); const sent = writeTools.toModel(named);
    assert.deepEqual(sent.map((op) => op.name), [n('wall'), 'V9', n('door'), n('opening'), undefined, n('setback'), undefined]);
    assert.deepEqual(sent[4].items.map((x) => x.name), [n('wall'), 'Egen']);
    assert.ok(!named.ops[0].name && !writeTools.toWheel(named)[0].name, 'the change set is as it was made');
    assert.ok(writeTools.call(cs, 'manage_changeset', { action: 'clear' }).ok); assert.equal(cs.ops.length, 0); assert.equal(cs.refs, 0);
    assert.ok(writeTools.call(cs, 'publish_version', {}).error, 'publishing is not a tool');
    for (const tool of writeTools.TOOLS) assert.ok(tool.description && tool.parameters && tool.parameters.type === 'object', tool.name);
    return 'ok';
  });

  test('ai change: in change mode the agent fills the change set through the write tools, and a delete nobody asked for stays out', async (assert) => {
    ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'AI-ändring');
    provider = await providers.save({ id: 'ai-change-anthropic', kind: 'anthropic', name: 'Mock Claude', baseUrl: CHANGE, model: 'claude-test' });
    providers.setKey(provider.id, 'sk-test-change');
    await providers.setPolicy('ask');
    world.calls = 0;
    const cs = writeTools.create(ds.id);
    const out = await agent.ask({ provider, datasetId: ds.id, question: 'Lägg till plan 3 med en vägg', changeset: cs });
    assert.equal(out.stopped, 'answered'); assert.equal(out.changes, 3); assert.equal(cs.ops.length, 3);
    assert.deepEqual(cs.ops.map((op) => op.tool), ['create_storeys_and_grid', 'create_wall', 'set_properties']);
    assert.equal(cs.ops[1].ref, 'new-1'); assert.deepEqual(cs.ops[2].ids, ['new-1']);
    const refused = out.steps.find((s) => s.name === 'delete_elements');
    assert.ok(refused && refused.error && refused.error.includes('confirm'), 'the delete was refused and the model told why');
    assert.ok(out.answer.includes('Ändringssetet'), out.answer);
    // The read loop is untouched: without a change set the write tools are not even offered.
    const plain = await agent.ask({ provider, datasetId: ds.id, question: 'hej', budget: { turns: 1 } });
    assert.ok(plain.steps.every((s) => s.error), 'write tools called without a change set are unknown tools: ' + JSON.stringify(plain.steps.map((s) => s.error)));
    return 'ok';
  }, 20000);

  test('ai change: the AI asks before it takes away steps the person made, and drops its own freely (P-594)', async (assert) => {
    let turn = 0; let asks = []; const answers = [];
    const say = (name, input) => ({ type: 'tool_use', id: 'c' + turn, name, input });
    const wall = { storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, name: 'AI' };
    const plan = [say('create_wall', wall), say('manage_changeset', { action: 'remove_last' }), say('manage_changeset', { action: 'clear' })];
    D.net.virtual('tests/ai-clear/', (url, init) => {
      const last = JSON.parse(init.body).messages.slice(-1)[0];
      if (Array.isArray(last.content)) answers.push(JSON.stringify(last.content));
      const next = plan[turn++];
      return Promise.resolve(json({ id: 'c', content: next ? [Object.assign({}, next, { id: 'c' + turn })] : [{ type: 'text', text: 'Klart.' }], stop_reason: next ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }));
    });
    const pre = await providers.save({ id: 'ai-clear-anthropic', kind: 'anthropic', name: 'Mock clear', baseUrl: 'dataspatium-asset://tests/ai-clear', model: 'claude-test' });
    providers.setKey(pre.id, 'sk-test-clear');
    try {
      const cs = writeTools.create(ds.id);
      writeTools.call(cs, 'create_wall', Object.assign({}, wall, { name: 'Min' }));
      const run = (confirm) => { turn = 0; asks = []; answers.length = 0; return agent.ask({ provider: pre, datasetId: ds.id, question: 'Börja om', changeset: cs, confirm }); };
      await run(async (n) => { asks.push(n); return false; });
      assert.deepEqual([asks, cs.ops.map((o) => o.name)], [[1], ['Min']], 'its own wall went without a question, the person\'s stayed');
      assert.ok(/the person made 1 of these steps/.test(answers[answers.length - 1]), 'the AI is told');
      await run(undefined);
      assert.equal(cs.ops.length, 1, 'nobody to ask: kept');
      await run(async (n) => { asks.push(n); return true; });
      assert.deepEqual([asks, cs.ops.length, cs.refs], [[1], 0, 0], 'taken away with the person\'s yes');
    } finally { await providers.remove(pre.id).catch(() => {}); }
    return 'ok';
  }, 20000);

  test('ai change: the agent previews its own change set and mends what the wheel finds, but never starts Python itself', async (assert) => {
    const PRE = 'dataspatium-asset://tests/ai-preview';
    let calls = 0; const seen = [];
    D.net.virtual('tests/ai-preview/', (url, init) => {
      calls++;
      const r = (content, stop) => Promise.resolve(json({ id: 'p' + calls, content, stop_reason: stop || 'tool_use', usage: { input_tokens: 10, output_tokens: 5 } }));
      if (calls === 1) return r([{ type: 'tool_use', id: 'a1', name: 'create_wall', input: { storey: 'Plan 9', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, name: 'Vägg X' } }]);
      if (calls === 2) return r([{ type: 'tool_use', id: 'a2', name: 'preview_changeset', input: {} }]);
      if (calls === 3) return r([{ type: 'tool_use', id: 'a3', name: 'manage_changeset', input: { action: 'remove_last' } }, { type: 'tool_use', id: 'a4', name: 'create_wall', input: { storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, name: 'Vägg X' } }]);
      if (calls === 4) return r([{ type: 'tool_use', id: 'a5', name: 'preview_changeset', input: {} }]);
      return r([{ type: 'text', text: 'Ändringssetet har en vägg på Plan 1.' }], 'end_turn');
    });
    const pre = await providers.save({ id: 'ai-preview-anthropic', kind: 'anthropic', name: 'Mock preview', baseUrl: PRE, model: 'claude-test' });
    providers.setKey(pre.id, 'sk-test-preview');
    const real = bridge.runIfcChangeset; const state = bridge.state;
    bridge.runIfcChangeset = async (changes) => {
      seen.push(changes.map((op) => op.storey));
      if (changes.some((op) => op.storey === 'Plan 9')) throw new Error("step 1 (create_wall): no storey named 'Plan 9'; the storeys are Plan 1, Plan 2");
      return { bytes: new Uint8Array(4), info: { created: [{ id: 900, ifc_class: 'IfcWall' }], changed: [], deleted: [], findings: [], errors: 0 }, log: [] };
    };
    try {
      bridge.state = 'ready';
      const cs = writeTools.create(ds.id);
      const out = await agent.ask({ provider: pre, datasetId: ds.id, question: 'En vägg på plan 9', changeset: cs });
      assert.equal(out.stopped, 'answered');
      const previews = out.steps.filter((s) => s.name === 'preview_changeset');
      assert.equal(previews.length, 2, 'previewed twice');
      assert.ok(previews[0].error && previews[0].error.includes('Plan 9'), 'the first preview told the agent what was wrong: ' + previews[0].error);
      assert.ok(!previews[1].error, 'the second preview was clean');
      assert.deepEqual(cs.ops.map((op) => op.storey), ['Plan 1'], 'the agent mended its change set');
      assert.deepEqual(seen, [['Plan 9'], ['Plan 1']], 'the wheel ran on each version of the set');
      const fed = JSON.stringify(out.messages);
      assert.ok(fed.includes('\\"errors\\":0') && fed.includes('\\"created\\":1'), 'the verdict went back to the agent as data');
      // Without a running Python the tool says so and starts nothing.
      calls = 0; seen.length = 0; bridge.state = 'idle';
      const cs2 = writeTools.create(ds.id);
      const out2 = await agent.ask({ provider: pre, datasetId: ds.id, question: 'En vägg på plan 9', changeset: cs2 });
      const p2 = out2.steps.find((s) => s.name === 'preview_changeset');
      assert.ok(p2 && p2.error && p2.error.includes('Python'), 'told that Python does not run: ' + (p2 && p2.error));
      assert.equal(seen.length, 0, 'the wheel did not run');
      assert.ok(agent.SYSTEM_CHANGE.includes('preview_changeset') && agent.MAX_PREVIEWS === 3, 'the agent is told to preview, within a limit');
    } finally {
      bridge.runIfcChangeset = real; bridge.state = state;
      await providers.remove(pre.id);
    }
    return 'ok';
  }, 20000);

  /** What the wheel's steps did in IFC (ifc-model-ops's step_log), as a preview reports it; the third made nothing but the place on the map. */
  const STEP_LOG = [
    { step: 1, tool: 'create_storeys_and_grid', made: [['IfcBuildingStorey', 1], ['IfcGrid', 1]], resources: [['IfcLocalPlacement', 2]], more: 0, instances: 4, created: [101], changed: [], deleted: [] },
    { step: 2, tool: 'create_wall', made: [['IfcWall', 1], ['IfcRelContainedInSpatialStructure', 1]], resources: [['IfcExtrudedAreaSolid', 1], ['<b>x</b>', 1]], more: 3, instances: 8, created: [102], changed: [], deleted: [] },
    { step: 3, tool: 'edit_georeference', made: [], resources: [['IfcMapConversion', 1], ['IfcProjectedCRS', 1]], more: 0, instances: 2, created: [], changed: [], deleted: [] },
    { step: 0, tool: null, made: [['IfcRelConnectsPathElements', 1]], resources: [], more: 0, instances: 1, created: [], changed: [102], deleted: [] }];
  test('ai change: the panel previews the candidate in 3D, approves it as a recipe step with provenance, undo restores the file exactly, and schema errors block approval', async (assert) => {
    const engine = (await datasets.ensureOpen(ds.id)).engine;
    const wallId = Number((await engine.exec("select id from data where namn = 'Vägg 1.1'"))[0].values[0][0]);
    const changed = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }).replace("'Vägg 1.1'", "'Vägg AI'"));
    const real = bridge.runIfcChangeset;
    const calls = []; const changesetIds = [];
    bridge.runIfcChangeset = async (changes, _bytes, opts) => { calls.push(changes); changesetIds.push(opts && opts.changesetId); return { bytes: changed, info: { elements: 6, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [{ id: wallId, ifc_class: 'IfcWall', name: 'Vägg AI' }], deleted: [], findings: [], errors: 0, steps: STEP_LOG }, log: [] }; };
    const previews = [];
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, preview: (p) => { previews.push(p); } });
    document.body.appendChild(panel.el);
    try {
      await waitFor(() => panel.state.providers.length, 3000, 'the providers loaded');
      panel.state.providerId = provider.id;
      panel.setMode('change');
      assert.ok(panel.el.querySelector('[data-ai-changeset]'), 'the change set shown in change mode');
      world.calls = 0;
      await panel.ask('Lägg till plan 3 med en vägg');
      assert.equal(panel.state.changeset.ops.length, 3); assert.equal(panel.el.querySelectorAll('[data-ai-changes] li').length, 3, 'the steps listed');
      assert.ok(/** @type {any} */ (panel.el.querySelector('[data-ai-approve]')).disabled, 'no approval before a preview');
      assert.ok(!panel.el.querySelector('[data-ai-propose]') && panel.el.querySelector('[data-ai-propose-why="unlinked"]') && panel.el.querySelector('[data-ai-propose-why="unlinked"]').textContent.length < 90, 'a local model says why Föreslå på servern is missing');
      await panel.preview();
      assert.equal(calls.length, 1); assert.equal(calls[0][1].tool, 'create_wall'); assert.ok(!('ref' in calls[0][1]), 'the wheel gets the operations without the panel\'s refs');
      assert.ok(previews[0] && previews[0].bytes === changed && previews[0].colors.length === 1 && previews[0].colors[0].ids[0] === wallId, 'the candidate drawn with the changed wall coloured');
      assert.ok(panel.el.querySelector('[data-ai-report]'), 'the report shown'); assert.ok(panel.el.querySelector('[data-check-compare]'), 'the checks can be compared before the approval (P-822)'); assert.equal(panel.el.querySelector('[data-ai-findings]').getAttribute('data-ai-findings'), '0');
      assert.ok(!(/** @type {any} */ (panel.el.querySelector('[data-ai-approve]')).disabled), 'approval possible');
      // What each step did in IFC (phase 3 g): folded under its step, and the work after the steps under the list.
      const ifc = panel.el.querySelectorAll('[data-ai-changes] [data-ai-step-ifc]');
      assert.deepEqual(Array.from(ifc).map((d) => d.getAttribute('data-ai-step-ifc')), ['1', '2', '3'], 'under the steps that have a record');
      assert.equal(ifc[2].querySelector('summary').textContent, D.t('changes.ifc', { classes: 'IfcMapConversion, IfcProjectedCRS' }), 'a map conversion is something made, though it has no GUID (G464)');
      assert.equal(panel.el.querySelectorAll('[data-ai-changes] li').length, 3, 'still one item per step');
      assert.ok(ifc[1].querySelector('summary').textContent.includes('IfcWall, IfcRelContainedInSpatialStructure'), 'the summary names what the step made: ' + ifc[1].textContent);
      assert.ok(ifc[1].textContent.includes('IfcExtrudedAreaSolid × 1') && ifc[1].textContent.includes('<b>x</b> × 1') && !ifc[1].querySelector('b'), 'the resources as text, never as markup');
      const afterSteps = panel.el.querySelector('[data-ai-changeset] > [data-ai-step-ifc="0"]');
      assert.ok(afterSteps && afterSteps.textContent.includes('IfcRelConnectsPathElements × 1'), 'the work after the steps under the list');
      const before = new TextDecoder().decode((await model.original(ds.id)).bytes);
      const changesetId = panel.state.changeset.id;
      await panel.approve();
      const line = (await D.require('data/ai-log').list()).entries.find((e) => e.command === 'change_model'); assert.ok(line && line.own && line.by.way === 'panel' && line.approved && line.state === 'done' && line.dataset.id === ds.id, 'what was approved is in the log (P-2885): ' + JSON.stringify(line));
      assert.ok(/^[0-9a-f]{32}$/.test(changesetId), 'the change set has its own id');
      assert.deepEqual(changesetIds, [changesetId, changesetId], 'the preview and the approval derive the GlobalIds from the same id');
      assert.ok(panel.state.changeset.id && panel.state.changeset.id !== changesetId, 'the next change set has a new id');
      assert.equal(panel.state.error, '', 'approved without error');
      assert.ok(new TextDecoder().decode((await model.original(ds.id)).bytes).includes("'Vägg AI'"), 'the approved change set is the model');
      assert.equal((await model.rowsOf(ds.id, "select namn from data where namn = 'Vägg AI'")).length, 1, 'the tables rebuilt');
      assert.equal(panel.state.changeset.ops.length, 0, 'the change set is spent');
      const last = previews[previews.length - 1];
      assert.ok(last && !last.bytes && last.colors.length === 1, 'after approval only the colours remain on the model');
      const steps = await recipes.steps(ds.id);
      const step = steps.find((st) => st.op === 'ifc_changeset');
      assert.ok(step, 'a recipe step');
      assert.equal(JSON.parse(step.params.changes).length, 3); assert.equal(JSON.parse(step.params.provenance).model, provider.model, 'the provenance names the model');
      assert.equal(step.params.changeset_id, changesetId, 'the recipe step keeps the id, so that a replay gives the same GlobalIds');
      assert.ok(recipes.canUndo(ds.id));
      await recipes.undo(ds.id);
      assert.equal(new TextDecoder().decode((await model.original(ds.id)).bytes), before, 'undo restores the file exactly');
      // Schema errors block approval.
      bridge.runIfcChangeset = async (changes) => ({ bytes: changed, info: { elements: 6, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [{ level: 'error', ifc_class: 'IfcWall', id: wallId, attribute: 'Name', message: 'Attribute not optional' }], errors: 1 }, log: [] });
      world.calls = 0;
      await panel.ask('igen');
      assert.equal(panel.state.changeset.ops.length, 3);
      await panel.preview();
      assert.equal(panel.el.querySelector('[data-ai-findings]').getAttribute('data-ai-findings'), '1');
      assert.ok(/** @type {any} */ (panel.el.querySelector('[data-ai-approve]')).disabled, 'no approval with schema errors');
      const stepsBefore = (await recipes.steps(ds.id)).length;
      await panel.approve();
      assert.equal((await recipes.steps(ds.id)).length, stepsBefore, 'approve did nothing');
      await panel.reject();
      assert.equal(panel.state.changeset.ops.length, 0); assert.equal(previews[previews.length - 1], null, 'the preview ended');
      // Faults the model had before the change are told in the app's words, not the schema check's, and block nothing (K46).
      const raw = `On instance:\n    #${wallId}=IfcWall('bad',$,'Ny',$,$,$,$,$,$)\nIfcGloballyUniqueId base64 validation:\n    The attribute GlobalId should be valid base64 encoded 128-bit number.\n`;
      bridge.runIfcChangeset = async (changes) => ({ bytes: changed, info: { elements: 6, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0, before: { errors: 1, findings: [{ level: 'error', ifc_class: 'IfcWall', id: wallId, name: 'Vägg 1', attribute: null, message: raw }] } }, log: [] });
      world.calls = 0;
      await panel.ask('och igen');
      await panel.preview();
      const had = panel.el.querySelector('[data-ai-findings-before]');
      assert.ok(had && had.textContent.includes(t('ai.change.findings.before', { n: 1 })) && had.textContent.includes('IfcWall "Vägg 1": ' + t('finding.guid.invalid')) && !had.textContent.includes('On instance'), had && had.textContent);
      assert.ok(!(/** @type {any} */ (panel.el.querySelector('[data-ai-approve]')).disabled), 'the change can be approved');
      // A property set taken off is no element, and the question says so (G444).
      const kept = panel.state.changeset.ops; panel.state.changeset.ops = [{ tool: 'remove_psets', ids: [wallId], psets: ['Qto_WallBaseQuantities'], confirm: true }];
      const asked = panel.approve(); const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the question of the set');
      assert.ok(dlg.textContent.includes(t('ai.change.confirm.sets', { n: 1 })) && !dlg.textContent.includes(t('ai.change.confirm.delete', { n: '1' })), dlg.textContent);
      assert.ok(Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).some((x) => x.textContent.trim() === t('ai.change.confirm.ok')), 'the button says what it does (G531)'); /** @type {any} */ (dlg.querySelector('.dm-dialog-actions dm-button button')).click(); await asked;
      panel.state.changeset.ops = kept;
      await panel.reject();
      // What IfcOpenShell could not read of the file is shown, and Godkänn asks before a version without it becomes the model (P-486).
      bridge.runIfcChangeset = async (changes) => ({ bytes: changed, info: { elements: 6, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0, losses: { instances: 18, types: { IFCX: 18 }, values: 2, fields: { 'IFCWALL.9': 2 }, examples: [{ id: 7 }], cut: false } }, log: [] });
      world.calls = 0;
      await panel.ask('en gång till');
      await panel.preview();
      assert.ok(panel.el.querySelector('[data-ai-losses]').textContent.includes('IFCX (18)'), 'the losses in the report');
      const answer = async (variant) => {
        const going = panel.approve();
        const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the question');
        const said = dlg.textContent;
        /** @type {any} */ (variant ? dlg.querySelector('.dm-dialog-actions dm-button[variant="danger"] button') : dlg.querySelector('.dm-dialog-actions dm-button button')).click();
        await going;
        return said;
      };
      assert.ok((await answer(false)).includes('IFCWALL.9 (2)'), 'the question names them');
      assert.equal((await recipes.steps(ds.id)).length, stepsBefore, 'not approved');
      await answer(true);
      assert.equal((await recipes.steps(ds.id)).length, stepsBefore + 1, 'approved, knowing it');
      await recipes.undo(ds.id);
    } finally { bridge.runIfcChangeset = real; panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 30000);

  test('ai change: a publish on a stale base version is refused with 412 version_conflict, told in the user\'s words', async (assert) => {
    const CDE = 'dataspatium-asset://tests/ai-change-cde';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const hits = [];
    D.net.virtual('tests/ai-change-cde/', (url) => {
      const rest = url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname;
      const path = rest.split('?')[0];
      hits.push(path);
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/documents/1.0/upload-documents') return Promise.resolve(json({ upload_ui_url: CDE + '/ui', expires_in: 600, max_size_in_bytes: 0 }));
      if (path === '/documents/1.0/upload-instructions') return Promise.resolve(json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: CDE + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: 9 }], upload_completion: { url: CDE + '/complete' } }] }));
      if (path === '/part') return Promise.resolve({ kind: 'text', data: '' });
      if (path === '/complete') return Promise.resolve(json({ code: 'version_conflict', message: 'The upload builds on version 1, but the document\'s latest version is 2' }, 412));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const file = new File(['0123456789'], 'hus.ifc', { type: 'application/octet-stream' });
      const err = await opencde.uploadDocument(connector, file, { documentId: 'doc-1', baseVersionIndex: 1, redirectUri: REDIRECT, popup: () => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(CDE + '/documents/1.0/upload-instructions')}`) }).catch((e) => e);
      assert.ok(err instanceof Error, 'the upload failed');
      assert.equal(err.code, 'version_conflict'); assert.equal(err.status, 412);
      assert.ok(err.message.includes(t('opencde.err.code.version_conflict', { detail: '' }).trim()), 'told in the user\'s words: ' + err.message);
      assert.ok(!err.message.includes('builds on version 1') && err.detail.includes('builds on version 1'), 'the server\'s own English words kept apart, not mixed into the Swedish (R5)');
      assert.ok(hits.includes('/complete') && hits.includes('/part'), 'the parts went up and the completion was refused');
    } finally { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    return 'ok';
  }, 20000);

  test('ai change: the preview asks Dataregium\'s precheck of the candidate for a fetched model, and a refused upload carries the report', async (assert) => {
    const CDE = 'dataspatium-asset://tests/ai-change-cde2';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const hits = []; let polls = 0; let faulty = false; let expired = false; let unmade = /** @type {any} */ (null);
    const checked = /** @type {string[]} */ ([]);
    D.net.virtual('tests/ai-change-cde2/', (url, init) => {
      const rest = url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname;
      const path = rest.split('?')[0];
      hits.push(path);
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_precheck: { enabled: true, url: '/documents/1.0/projects/{project_id}/ifc-precheck' } } }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/documents/1.0/projects/p-1/ifc-precheck') checked.push(typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body));
      if (path === '/documents/1.0/projects/p-1/ifc-precheck') return Promise.resolve(json({ id: 'pc1', status: 'pending', file_name: 'testhus.ifc', url: CDE + '/precheck/pc1' }, 202));
      if (path === '/documents/1.0/documents/doc-1/versions/1/ifc-validation') return Promise.resolve(json({ status: 'issues', issue_count: 2, error_count: 2, issues: [] }));
      if (path === '/precheck/pc1' && expired) return Promise.resolve(json({ message: 'Precheck not found', code: 'not_found' }, 404));
      if (path === '/precheck/pc1' && unmade) return Promise.resolve(json(Object.assign({ id: 'pc1', status: 'unknown', issues: [] }, unmade)));
      if (path === '/precheck/pc1' && faulty) return Promise.resolve(json({ id: 'pc1', status: 'issues', issue_count: 3, error_count: 2, issues: [], checks: [{ name: 'ids', state: 'done', ruleset: 'IfcTester', issue_count: 2, rules_not_run: [], documents: [{ requirement_id: 'q1', level: 'AIR', sha256: 'ab', title: 'Förvaltningens krav' }], specifications: [{ requirement_id: 'q1', name: 'Rum har nummer', usage: 'required', ifc_versions: ['IFC4'], for_this_schema: true, status: 'failed', applicable: 2, issues: 2 }] }] }));
      if (path === '/precheck/pc1') { polls++; return Promise.resolve(json(polls < 2 ? { id: 'pc1', status: 'pending', url: CDE + '/precheck/pc1' } : { id: 'pc1', status: 'warnings', issue_count: 1, error_count: 0, issues: [{ kind: 'gherkin', rule: 'ALB001', severity: 'warning', message: 'Alignment', step_id: 1, global_id: null }] })); }
      if (path === '/documents/1.0/upload-documents') return Promise.resolve(json({ upload_ui_url: CDE + '/ui', expires_in: 600, max_size_in_bytes: 0 }));
      if (path === '/documents/1.0/upload-instructions') return Promise.resolve(json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: CDE + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: 9 }], upload_completion: { url: CDE + '/complete' } }] }));
      if (path === '/part') return Promise.resolve({ kind: 'text', data: '' });
      // A check that took long: 200 with the refusal in the body.
      if (path === '/complete') return Promise.resolve(json({ message: 'The file has 2 validation errors', code: 'ifc_validation_failed', report: CDE + '/precheck/pc2' }));
      if (path === '/precheck/pc2') return Promise.resolve(json({ id: 'pc2', status: 'issues', issue_count: 3, error_count: 2, issues: [] }));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const meta = await datasets.get(ds.id);
    const changed = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }));
    const real = bridge.runIfcChangeset; const scrub = bridge.runIfcScrub; const scrubbed = /** @type {any[]} */ ([]);
    const candidate = new TextDecoder().decode(changed); const person = (/** @type {RegExpExecArray|null} */ (/IFCPERSON\([^;]*;/.exec(candidate)))[0];
    bridge.runIfcScrub = async (bytes, options) => { scrubbed.push(options); const text = new TextDecoder().decode(/** @type {Uint8Array} */ (bytes)); structuredClone(null, { transfer: [/** @type {any} */ (bytes).buffer] }); return { bytes: new TextEncoder().encode(text.replace(person, "IFCPERSON('a1b2c3d4e5f60718','a1b2c3d4e5f60718',$,$,$,$,$,$);").replace("('Testare'),('Testbolaget')", "('a1b2c3d4e5f60718'),('a1b2c3d4e5f60718')")), info: {}, log: [] }; };
    bridge.runIfcChangeset = async (changes) => ({ bytes: changed, info: { elements: 6, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0 }, log: [] });
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-1', versionIndex: 1 } }) });
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      await waitFor(() => panel.state.providers.length, 3000, 'the providers loaded');
      panel.state.providerId = provider.id; panel.setMode('change');
      world.calls = 0;
      await panel.ask('Lägg till plan 3 med en vägg');
      await panel.preview();
      assert.ok(hits.includes('/documents/1.0/projects/p-1/ifc-precheck'), 'the candidate went to the precheck'); assert.equal(polls, 2, 'polled until done');
      // The server checks the candidate without a person's name it has not got: nobody has been asked yet (P-1923).
      assert.deepEqual([checked.length, checked[0].includes(person), checked[0].includes('a1b2c3d4e5f60718'), scrubbed.map((x) => [x.persons, x.header, /^[0-9a-f]{16}$/.test(x.salt)])], [1, false, true, [['hash', 'hash', true]]]); assert.ok(!checked[0].includes("('Testare'),('Testbolaget')") && !panel.el.querySelector('[data-ai-precheck-coded]'), 'nor the header\'s, and no text went as a code');
      assert.ok(new TextDecoder().decode(panel.state.preview.bytes).includes(person), 'the preview here keeps it');
      const line = panel.el.querySelector('[data-ai-precheck]');
      assert.ok(line && line.getAttribute('data-ai-precheck') === 'warnings' && line.textContent.includes('1'), 'the server\'s verdict shown: ' + (line && line.textContent));
      assert.ok(!(/** @type {any} */ (panel.el.querySelector('[data-ai-approve]'))).disabled, 'warnings do not block approval');
      // Errors the version on the server had already are told as such, beside the count of all (K46).
      assert.ok(!panel.el.querySelector('[data-ai-precheck-before]')); faulty = true; await panel.preview();
      const had = panel.el.querySelector('[data-ai-precheck-before]');
      const failed = panel.el.querySelector('[data-ai-precheck-ids]'); assert.ok(failed && failed.textContent.includes('Rum har nummer') && failed.textContent.includes(t('validation.source.requirement', { level: 'AIR', title: 'Förvaltningens krav' })), 'the organisation\'s requirement that is not met (P-2530): ' + (failed && failed.textContent));
      assert.equal(had && had.textContent, t('ai.change.precheck.before', { version: '1', n: 2 }), panel.el.querySelector('[data-ai-precheck]').textContent);
      // A precheck the server no longer has (404, after a day; simulated here): not checked, in plain words, and no verdict of the one before (P-2517).
      expired = true; await panel.preview(); const goneLine = panel.el.querySelector('[data-ai-precheck]'); assert.deepEqual([panel.state.preview.server.status, goneLine.getAttribute('data-ai-precheck'), goneLine.textContent.includes(t('opencde.err.precheck.gone')), !!panel.el.querySelector('[data-ai-precheck-before]')], ['failed', 'failed', true, false], goneLine.textContent); expired = false; checked.pop(); scrubbed.pop();
      // One that could not be made says why when the server does, and one from an older server only that (P-3212).
      for (const [given, code, text] of [[{ error_code: 'timeout', error: 'Stopped' }, 'timeout', t('validation.reason.timeout')], [{ error_code: 'new_one', error: 'A <b>new</b> thing' }, 'other', t('validation.reason.said', { error: 'A <b>new</b> thing' })], [{}, null, null]]) {
        unmade = given; await panel.preview(); checked.pop(); scrubbed.pop(); const why = panel.el.querySelector('[data-ai-precheck-reason]');
        assert.deepEqual([panel.el.querySelector('[data-ai-precheck]').textContent, why && why.getAttribute('data-ai-precheck-reason'), why && why.textContent], [t('ai.change.precheck.unknown'), code, text]);
      }
      unmade = null;
      // One that is never done is not left standing as being checked.
      polls = -1000; faulty = false; const slow = await opencde.precheck(connector, 'p-1', new Uint8Array([1]), 'Łódź – prov.ifc', { pollMs: 5, timeoutMs: 20 }).catch((e) => e); assert.ok(slow instanceof Error && slow.message === t('opencde.err.precheck.slow'), String(slow)); polls = 2; faulty = true; checked.pop();
      // The names the server has already go as they are; and with the codes not written, nothing goes.
      await opencde.keepBase(connector, 'doc-1', 1, changed); await panel.preview(); assert.deepEqual([checked.length, checked[2].includes(person), scrubbed.length], [3, true, 2]);
      await opencde.keepBase(connector, 'doc-1', 1, new TextEncoder().encode(candidate.replace(person, "IFCPERSON($,'Annan',$,$,$,$,$,$);"))); bridge.runIfcScrub = async () => { throw new Error('ingen Python'); };
      panel.state.preview.server.coded = 2; panel.render(); assert.equal(panel.el.querySelector('[data-ai-precheck-coded]').textContent, t('ai.change.precheck.coded', { n: 2 }));
      await panel.preview(); assert.deepEqual([checked.length, panel.state.preview.server.status, panel.state.preview.server.error], [3, 'failed', 'ingen Python'], 'said as not checked');
      assert.ok(!(/** @type {any} */ (panel.el.querySelector('[data-ai-approve]'))).disabled, 'and they block nothing');
      // The refusal at publish: the code in the body decides, and the report's address comes along.
      const file = new File(['0123456789'], 'hus.ifc', { type: 'application/octet-stream' });
      const err = await opencde.uploadDocument(connector, file, { documentId: 'doc-1', baseVersionIndex: 1, redirectUri: REDIRECT, popup: () => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(CDE + '/documents/1.0/upload-instructions')}`) }).catch((e) => e);
      assert.ok(err instanceof Error && err.code === 'ifc_validation_failed' && err.status === 422 && err.report === CDE + '/precheck/pc2', 'refused with the report: ' + err.message);
      assert.ok(err.message.includes(t('opencde.err.code.ifc_validation_failed', { detail: '' }).trim()), 'told in the user\'s words');
      const validation = D.require('data/ifc-validation');
      const report = await opencde.api(connector, err.report);
      assert.deepEqual(validation.counts(report), { findings: 3, errors: 2 }, 'the report counts for the message and the card');
      await panel.reject();
    } finally {
      bridge.runIfcChangeset = real; bridge.runIfcScrub = scrub; panel.destroy(); panel.el.remove();
      await datasets.updateMeta(ds.id, { source: meta.source || { kind: 'file' } });
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 30000);

  test('ai change: a previewed change set goes to Dataregium as a change proposal, a BCF topic with the snippet in the server\'s form', async (assert) => {
    const CDE = 'dataspatium-asset://tests/ai-change-cde3';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const hits = []; const bodies = {}; let trials = 0; let cleanTrial = false; let approveAnswer = 'ok'; let trialTeams = null;
    // The virtual server sees only addresses; the bodies are read off fetch itself.
    const realFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => { const u = String(url); if (u.startsWith(CDE) && init && init.body !== undefined) bodies[u.slice(CDE.length).split('?')[0]] = { method: init.method, body: String(init.body), headers: init.headers || {} }; return realFetch(url, init); };
    D.net.virtual('tests/ai-change-cde3/', (url) => {
      const rest = url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname;
      const path = rest.split('?')[0];
      hits.push(path);
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { ifc_changes: { enabled: true, schema: '/documents/1.0/ifc-changes/schema', snippet_type: 'DataregiumIfcChangeSet', max_changes: 10000, proposal_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal', approve_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal/approve', tried: true } } }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'anna', name: 'Anna' }));
      if (path === '/bcf/3.0/projects/p-1/extensions') return Promise.resolve(json({ topic_type: ['Issue', 'Change proposal'], topic_status: ['Open'] }));
      if (path === '/bcf/3.0/projects/p-1/topics') return Promise.resolve(json({ guid: 't-1', title: 'x' }, 201));
      if (path === '/bcf/3.0/projects/p-1/topics/t-1/snippet') return Promise.resolve({ kind: 'text', data: '' });
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-1', version_index: 2, version_number: '2' }, { document_id: 'doc-1', version_index: 4, version_number: '4' }] }));
      if (path === '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal') { trials++; return Promise.resolve(json(trials < 2 ? { state: 'queued', base: { document_id: 'doc-1', version_index: 2 }, change_count: 2 } : cleanTrial ? { state: 'clean', proposal_id: 'try-1', teams: trialTeams || [], base: { document_id: 'doc-1', version_index: 2 }, change_count: 1, applied: 1, issue_count: 0, error_count: 0, issues: [] } : { state: 'issues', base: { document_id: 'doc-1', version_index: 2 }, change_count: 2, applied: 1, issue_count: 2, error_count: 2, checks: [{ name: 'ids', state: 'done', documents: [{ requirement_id: 'oir-1', level: 'OIR', sha256: 'ab', title: 'Väggarnas littera' }] }], issues: [{ kind: 'proposal', severity: 'error', message: 'change 1: RelatedElements has no member #99' }, { kind: 'ids', severity: 'error', message: 'Tag saknas', requirement_id: 'oir-1' }] })); }
      if (path === '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal/approve') {
        if (approveAnswer === 'team') return Promise.resolve(json({ message: 'Only the responsible of the team Stomme approves a change that touches only its part', code: 'forbidden' }, 403));
        if (approveAnswer === 'conflict') return Promise.resolve(json({ message: 'The document has 2 newer versions and 1 of its changes collide with what came between', code: 'version_conflict', conflicts: ['#1062.NominalValue'] }, 412));
        if (approveAnswer === 'stale') { cleanTrial = false; trials = 0; return Promise.resolve(json({ message: 'On version 4 the trial is issues; see the trial' }, 409)); }
        if (approveAnswer === 'details') return Promise.resolve(json({ message: 'The document has 2 newer versions and 1 of its changes collide with what came between', code: 'version_conflict', conflicts: ['#1062.NominalValue'], conflict_details: [{ key: '#1062.NominalValue', step_id: 1062, attribute: 'NominalValue', op: 'set', base: { type: 'IfcLabel', value: 'EI60' }, theirs: { type: 'IfcLabel', value: 'EI120' }, ours: { type: 'IfcLabel', value: 'EI90' }, version_index: 4, duplicate_if_kept: [{ step_id: 77, side: 'theirs', guid: '2DuplicateKeptGuid0001' }] }] }, 412));
        return Promise.resolve(json({ version_index: 3, version_number: '3', title: 'Hus', file_name: 'hus.ifc', metadata: { base_version_index: 2, change_set_id: 't-1', proposed_by: 'anna', approved_by: 'anna' } }, 201));
      }
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const meta = await datasets.get(ds.id);
    const changed = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }));
    const real = bridge.runIfcChangeset;
    const proposal = { changes: [{ step_id: 1062, attribute: 'NominalValue', op: 'set', old: { type: 'IfcLabel', value: 'EI60' }, new: { type: 'IfcLabel', value: 'EI90' } }, { step_id: 71, attribute: 'RelatedElements', op: 'remove', old: { step_id: 99 } }], truncated: false, instances: 2, unexpressed: { created: 1, deleted: 0, relations: 1 } };
    bridge.runIfcChangeset = async (changes) => ({ bytes: changed, info: { elements: 6, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [{ id: 200, ifc_class: 'IfcWall' }], changed: [{ id: 99, ifc_class: 'IfcWall' }], deleted: [], findings: [], errors: 0, proposal }, log: [] });
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, preview: () => {}, drafts: true });
    document.body.appendChild(panel.el);
    try {
      await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 2 } }) });
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      await waitFor(() => panel.state.providers.length, 3000, 'the providers loaded');
      panel.state.providerId = provider.id; panel.setMode('change');
      world.calls = 0;
      await panel.ask('Sätt brandklass EI90 på väggen');
      const early = /** @type {any} */ (panel.el.querySelector('[data-ai-propose]'));
      assert.ok(early && early.disabled && /** @type {any} */ (panel.el.querySelector('[data-ai-propose-why="preview"]') || {}).textContent === t('ai.change.propose.why.preview'), 'Föreslå shown before the preview, disabled with its reason');
      await panel.preview();
      const line = panel.el.querySelector('[data-ai-proposal]');
      assert.ok(line && line.getAttribute('data-ai-proposal') === '2' && line.textContent.includes('1'), 'the proposal\'s form and what it leaves out: ' + (line && line.textContent));
      const btn = /** @type {any} */ (panel.el.querySelector('[data-ai-propose]'));
      assert.ok(btn && !btn.disabled, 'the button Föreslå på servern for a fetched model');
      // What leaves the app goes through the review, the AI's proposal too.
      const reviewModule = D.require('ui/share/review');
      const realReview = reviewModule.changeSet;
      /** @type {any[]} */ const reviewed = [];
      reviewModule.changeSet = async (c, info) => { reviewed.push(info); return realReview(c, info); };
      try { await panel.propose({ title: 'Brandklass EI90 på väggen', description: 'Väggen får EI90.' }); } finally { reviewModule.changeSet = realReview; }
      assert.ok(reviewed.length === 1 && reviewed[0].changes.length === 2 && reviewed[0].project === 'Testprojekt', 'the changes through the review: ' + JSON.stringify(reviewed.map((x) => x.project)));
      assert.equal(panel.state.error, '', 'no error');
      assert.ok(hits.includes('/bcf/3.0/projects/p-1/topics') && hits.includes('/bcf/3.0/projects/p-1/topics/t-1/snippet'), 'the topic and then its snippet: ' + hits.join(' '));
      const topic = JSON.parse(bodies['/bcf/3.0/projects/p-1/topics'].body);
      assert.equal(topic.title, 'Brandklass EI90 på väggen'); assert.equal(topic.topic_type, 'Change proposal', 'the project\'s type for proposals');
      assert.deepEqual(topic.bim_snippet, { snippet_type: 'DataregiumIfcChangeSet', is_external: false, reference: 'changes.json', reference_schema: CDE + '/documents/1.0/ifc-changes/schema' }, 'the bim_snippet names the type and the schema');
      const put = bodies['/bcf/3.0/projects/p-1/topics/t-1/snippet'];
      assert.equal(put.method, 'PUT'); assert.equal(String(put.headers['Content-Type'] || put.headers['content-type']), 'application/json');
      const snippet = JSON.parse(put.body);
      assert.equal(snippet.schema, CDE + '/documents/1.0/ifc-changes/schema');
      assert.deepEqual(snippet.base, { document_id: 'doc-1', version_index: 2 }, 'the base version the model was fetched as');
      assert.equal(snippet.provenance.user, 'Anna', 'the signed-in user'); assert.equal(snippet.provenance.ai_model, 'claude-test');
      assert.ok(snippet.provenance.tool_call.includes('create_storeys_and_grid') && /^\d{4}-\d\d-\d\dT/.test(snippet.provenance.created_at), 'the tools and the time');
      assert.deepEqual(snippet.changes, proposal.changes, 'the wheel\'s changes as they are');
      assert.ok(Object.keys(snippet).sort().join() === 'base,changes,provenance,schema', 'nothing else in the snippet');
      const sent = panel.el.querySelector('[data-ai-proposed]');
      assert.ok(sent && sent.getAttribute('data-ai-proposed') === 't-1' && sent.textContent.includes('Brandklass'), 'the topic shown');
      assert.ok((/** @type {any} */ (panel.el.querySelector('[data-ai-propose]'))).disabled, 'sent once');
      // The server's trial of the proposal: polled until final, the verdict and the change that could not be applied shown.
      await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'issues', 8000, 'the trial finished');
      assert.equal(trials, 2, 'polled until final');
      const trial = panel.el.querySelector('[data-ai-trial]');
      assert.ok(trial && trial.getAttribute('data-ai-trial') === 'issues' && trial.textContent.includes('1') && trial.textContent.includes('2'), 'the trial\'s verdict: ' + (trial && trial.textContent));
      const issue = panel.el.querySelector('[data-ai-trial-issues] li');
      assert.ok(issue && issue.textContent.includes('proposal') && issue.textContent.includes('change 1'), 'the change that could not be applied: ' + (issue && issue.textContent));
      const asked = Array.from(panel.el.querySelectorAll('[data-ai-trial-issues] li')).map((x) => x.textContent).find((x) => x.includes('Tag saknas')); assert.ok(asked && asked.includes(t('validation.source.requirement', { level: 'OIR', title: 'Väggarnas littera' })), 'the organisation\'s requirement it comes from (P-2530): ' + asked);
      assert.ok(!panel.el.querySelector('[data-ai-approve-server]'), 'a trial with issues cannot be approved');
      // The model opened anew: the draft of the same steps knows the topic they went as, and does not make a second one (G740).
      const anew = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {}, drafts: true });
      document.body.appendChild(anew.el);
      try {
        anew.offer(await D.require('data/model-drafts').open(ds.id));
        await waitFor(() => anew.state.changeset.ops.length && anew.el.querySelector('[data-ai-proposed="t-1"]'), 5000, 'the topic in view again');
        assert.equal(anew.el.querySelector('[data-ai-trial]').getAttribute('data-ai-trial'), 'issues', 'with its trial');
        await anew.preview();
        const same = await waitFor(() => anew.el.querySelector('[data-ai-propose]'), 5000, 'the button');
        assert.ok(same.disabled && same.getAttribute('title') === t('ai.change.propose.sent', { title: 'Brandklass EI90 på väggen' }) || same.disabled && same.outerHTML.includes(t('ai.change.propose.sent', { title: 'Brandklass EI90 på väggen' })), 'sent already: ' + same.outerHTML.slice(0, 300));
        /** @type {any} */ (anew.el.querySelector('[data-ai-proposed-close]')).click();
        assert.ok(!(/** @type {any} */ (anew.el.querySelector('[data-ai-propose]'))).disabled, 'put away, it can be sent again');
      } finally { anew.destroy(); anew.el.remove(); }
      // A clean trial: a manager makes the proposal the next version on the server.
      cleanTrial = true; trials = 0; proposal.changes = proposal.changes.slice(0, 1);
      await panel.reject();
      // Avvisa drops the local changes, not the proposal on the server: it stays in view until put away.
      const kept = panel.el.querySelector('[data-ai-proposal-flow="past"] [data-ai-proposed]');
      assert.ok(kept && kept.getAttribute('data-ai-proposed') === 't-1', 'the sent proposal still shown after Avvisa');
      (/** @type {any} */ (panel.el.querySelector('[data-ai-proposed-close]'))).click();
      assert.ok(!panel.state.proposed && !panel.el.querySelector('[data-ai-proposed]'), 'put away');
      world.calls = 0;
      await panel.ask('Sätt brandklass EI90 på väggen');
      await panel.preview();
      await panel.propose({ title: 'Brandklass EI90', description: 'Bara egenskapen.' });
      await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'clean', 8000, 'the clean trial');
      // Who may approve is asked for between the state and the drawing.
      const approveBtn = /** @type {any} */ (await waitFor(() => panel.el.querySelector('[data-ai-approve-server]'), 8000, 'the button'));
      assert.ok(approveBtn && !approveBtn.disabled, 'Godkänn på servern after a clean trial');
      await panel.approveOnServer({ confirmed: true });
      assert.equal(panel.state.error, '', 'approved without error');
      assert.ok(hits.includes('/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal/approve') && bodies['/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal/approve'] === undefined, 'POST without a body');
      const approved = panel.el.querySelector('[data-ai-approved-server]');
      assert.ok(approved && approved.getAttribute('data-ai-approved-server') === '3' && approved.textContent.includes('3'), 'the new version shown: ' + (approved && approved.textContent));
      assert.ok(!panel.el.querySelector('[data-ai-approve-server]'), 'approved once');
      const adoptBtn = panel.el.querySelector('[data-ai-adopt-server]');
      assert.ok(adoptBtn && adoptBtn.getAttribute('data-ai-adopt-server') === '3' && adoptBtn.textContent.includes('3'), 'the approved version offered as this model: ' + (adoptBtn && adoptBtn.textContent));
      // A stale base: the changes collide with what came between (412 with the keys), told with the keys under the topic.
      for (const answer of ['team', 'conflict', 'stale', 'details']) {
        approveAnswer = answer; cleanTrial = true; trials = 0;
        // Dataregium 3.0.0: a change that touches one team's part is its responsible's to approve, and the trial names the team.
        trialTeams = answer === 'team' ? [{ team_id: 'team-1', name: 'Stomme' }] : null;
        await panel.reject();
        world.calls = 0;
        await panel.ask('Sätt brandklass EI90 på väggen');
        await panel.preview();
        await panel.propose({ title: 'Brandklass EI90 igen', description: '' });
        await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'clean', 8000, 'the clean trial');
        await panel.approveOnServer({ confirmed: true });
        if (answer === 'details') {
          // OB-19 d: the three values per collision, the person keeps the proposal, and it goes again against the latest version.
          assert.equal(panel.state.error, t('ai.change.approve.server.conflict.choose', { k: '1' }), 'told to choose');
          const row = panel.el.querySelector('[data-ai-conflict="0"]');
          assert.ok(row.textContent.startsWith(t('ifcvalue.FireRating')) && row.querySelector('[data-tip="#1062.NominalValue"]'), 'the record by its name, the key in the tip: ' + row.textContent);
          assert.ok(row && row.textContent.includes('EI60') && row.textContent.includes('EI120') && row.textContent.includes('EI90') && row.textContent.includes('4'), 'base, what came between and the proposal: ' + (row && row.textContent));
          assert.ok(row.textContent.includes(t('cde.merge.duplicate.kept', { guid: '2DuplicateKeptGuid0001', ids: '#77', who: t('cde.merge.side.theirs', { latest: '4' }) })), 'the server\'s duplicate_if_kept said in words (ifc3way)');
          assert.ok(row.textContent.includes('EI90. '), 'a full stop between the value and what follows (P-829): ' + row.textContent);
          assert.ok(panel.el.querySelector('[data-ai-conflict-pick="0"]') && panel.el.querySelector('[data-ai-conflict-resend]'), 'a choice and the button');
          await panel.resolveConflicts(['ours']);
          assert.equal(panel.state.error, '', 'sent again without error');
          const again = JSON.parse(bodies['/bcf/3.0/projects/p-1/topics/t-1/snippet'].body);
          assert.equal(again.base.version_index, 4, 'against the latest version');
          assert.deepEqual(again.changes.map((c) => [c.step_id, c.old, c.new]), [[1062, { type: 'IfcLabel', value: 'EI120' }, { type: 'IfcLabel', value: 'EI90' }]], 'the kept change with what came between as its old value');
          assert.ok(!panel.el.querySelector('[data-ai-conflicts]'), 'the collisions are decided');
          await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'clean', 8000, 'the new trial');
          approveAnswer = 'ok';
          await panel.approveOnServer({ confirmed: true });
          assert.ok(panel.el.querySelector('[data-ai-approved-server]'), 'approved after the choice');
        } else if (answer === 'team') {
          const teams = panel.el.querySelector('[data-ai-trial-teams]');
          assert.ok(teams && teams.getAttribute('data-ai-trial-teams') === '1' && teams.textContent.includes('Stomme'), 'the team the change touches: ' + (teams && teams.textContent));
          const who = panel.el.querySelector('[data-ai-approve-who]');
          assert.ok(who && who.textContent === t('ai.change.approve.server.team', { team: 'Stomme' }), 'who approves it, in the app\'s words alone (G712): ' + (who && who.textContent));
          assert.ok(!panel.state.error && !panel.el.querySelector('[data-ai-approve-server]'), 'and no button that is refused: ' + panel.state.error);
          assert.ok(!panel.el.querySelector('[data-ai-approved-server]'), 'not approved');
        } else if (answer === 'conflict') {
          const list = panel.el.querySelector('[data-ai-approve-conflicts]'); const said = list && list.querySelector('li').textContent;
          assert.ok(said.startsWith(t('ifcvalue.FireRating')) && !said.includes('NominalValue'), 'the property in the app\'s word: ' + said);
          assert.equal(panel.state.error, t('ai.change.approve.server.conflict', { k: '1', keys: said }), 'the collisions in the person\'s words');
          assert.ok(list && list.getAttribute('data-ai-approve-conflicts') === '1' && list.querySelector('li').getAttribute('data-tip') === '#1062.NominalValue', 'the key in the tip');
          assert.ok(!panel.el.querySelector('[data-ai-approved-server]'), 'not approved');
        } else {
          assert.ok(panel.state.error.includes('version 4'), 'the server\'s words on the retried trial: ' + panel.state.error);
          await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'issues', 8000, 'the trial on the latest version fetched again');
          assert.ok(panel.el.querySelector('[data-ai-trial]').getAttribute('data-ai-trial') === 'issues', 'the new verdict shown');
        }
      }
      approveAnswer = 'ok';
      // A change set that only creates: nothing in the server's form, and the button says so.
      cleanTrial = false; proposal.changes = [];
      await panel.reject();
      world.calls = 0;
      await panel.ask('Lägg till en vägg');
      await panel.preview();
      assert.ok((/** @type {any} */ (panel.el.querySelector('[data-ai-propose]'))).disabled, 'nothing to propose');
      await panel.propose({ title: 'x' });
      assert.ok(panel.state.error && panel.state.error === t('ai.change.propose.none'), 'told why: ' + panel.state.error);
      await panel.reject();
    } finally {
      globalThis.fetch = realFetch;
      bridge.runIfcChangeset = real; panel.destroy(); panel.el.remove();
      await datasets.updateMeta(ds.id, { source: meta.source || { kind: 'file' } });
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 70000);

  test('ai change: a change set the change form cannot carry goes as the whole previewed file, through the review (F124 a)', async (assert) => {
    const CDE = 'dataspatium-asset://tests/ai-change-file';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const sent = []; let trials = 0;
    // The names in the file start on pseudonymised (K33): the person keeps them here, so that the file goes as previewed.
    // The review offers to clean the model's copy only while Python runs (share-scan.pythonRuns), and an earlier test in the suite with
    // ?python=1 may have started it; this test is about the file as previewed, so Python counts as not running here.
    const pythonState = bridge.state;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => { const u = String(url); if (u.startsWith(CDE) && init && init.body !== undefined) sent.push({ url: u, method: init.method, body: init.body, headers: init.headers || {} }); return realFetch(url, init); };
    D.net.virtual('tests/ai-change-file/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { ifc_changes: { enabled: true, schema: '/documents/1.0/ifc-changes/schema', snippet_type: 'DataregiumIfcChangeSet', file_snippet_type: 'DataregiumIfcFile', max_changes: 10000, proposal_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal', approve_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal/approve', tried: true } }, limits: { max_upload_bytes: 10 * 1024 * 1024 } }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/bcf/3.0/projects/p-1') return Promise.resolve(json({ project_id: 'p-1', name: 'Testprojekt', authorization: { project_actions: ['createTopic', 'createDocument'] } }));
      if (path === '/bcf/3.0/projects/p-1/extensions') return Promise.resolve(json({ topic_type: ['Issue', 'Change proposal'] }));
      if (path === '/bcf/3.0/projects/p-1/topics') return Promise.resolve(json({ guid: 't-7', title: 'x' }, 201));
      if (path === '/bcf/3.0/projects/p-1/topics/t-7/snippet') return Promise.resolve({ kind: 'text', data: '' });
      if (path === '/bcf/3.0/projects/p-1/topics/t-7/ifc-proposal') { trials++; return Promise.resolve(json(trials < 2 ? { state: 'queued', kind: 'file' } : { state: 'issues', kind: 'file', commit: 'f'.repeat(40), base: { document_id: 'doc-1', version_index: 2 }, issue_count: 2, error_count: 1, issues: [{ kind: 'schema', message: 'IfcWall without a placement' }] })); }
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const meta = await datasets.get(ds.id);
    const candidate = new TextEncoder().encode(fixtures.ifcText({ walls: 3 }));
    const real = bridge.runIfcChangeset;
    // New elements and a deletion only: nothing the change form can carry, so the whole previewed file goes.
    const proposal = { changes: [], truncated: false, instances: 0, unexpressed: { created: 2, deleted: 1, relations: 2 } };
    bridge.runIfcChangeset = async (changes) => ({ bytes: candidate, info: { elements: 7, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [{ id: 200, ifc_class: 'IfcWall' }], changed: [], deleted: [], findings: [], errors: 0, proposal }, log: [] });
    const reviewModule = D.require('ui/share/review'); const realReview = reviewModule.review; const realChangeSet = reviewModule.changeSet;
    const reviewed = []; let changeSetReviewed = 0;
    reviewModule.review = async (c, ids, options) => { reviewed.push(ids.slice()); return realReview(c, ids, options); };
    reviewModule.changeSet = async (c, info) => { changeSetReviewed++; return realChangeSet(c, info); };
    const ctx = { shell: { log: () => {} }, ui: { dialog: { open: async (/** @type {any} */ o) => { for (const el of o.body && o.body.querySelectorAll ? o.body.querySelectorAll('[data-review-ifc]') : []) { el.value = 'keep'; el.dispatchEvent(new Event('change', { bubbles: true })); } return true; } } }, store: { get: () => ({ datasets: [] }) } };
    const panel = D.require('ui/bearbeta/ai-panel').create(ctx, { datasetId: ds.id, preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      bridge.state = 'idle';
      await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 2 } }) });
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      await waitFor(() => panel.state.providers.length, 3000, 'the providers loaded');
      panel.state.providerId = provider.id; panel.setMode('change');
      world.calls = 0;
      await panel.ask('Lägg till två väggar och ta bort en');
      await panel.preview();
      await waitFor(() => panel.state.takesFiles === true, 3000, 'the server takes files');
      const line = panel.el.querySelector('[data-ai-proposal]');
      assert.ok(line && line.textContent === t('ai.change.propose.file', { n: '0', created: '2', deleted: '1', relations: '2' }), 'told it goes as a whole file: ' + (line && line.textContent));
      const btn = /** @type {any} */ (panel.el.querySelector('[data-ai-propose]'));
      assert.ok(btn && !btn.disabled, 'the button is offered without any change of the change form');
      await panel.propose({ title: 'Två nya väggar', description: 'Och en borttagen.' });
      assert.equal(panel.state.error, '', 'no error');
      assert.ok(reviewed.some((ids) => ids.includes(ds.id)) && changeSetReviewed === 0, 'through the review of the model, as an upload');
      const topic = JSON.parse(String(sent.find((r) => /\/topics$/.test(r.url)).body));
      assert.deepEqual([topic.bim_snippet.snippet_type, topic.bim_snippet.is_external, topic.bim_snippet.reference], ['DataregiumIfcFile', false, 'testhus.ifc'], 'the topic\'s own file');
      const put = sent.find((r) => /\/topics\/t-7\/snippet\?/.test(r.url));
      const q = new URL(put.url).searchParams;
      assert.deepEqual([q.get('base_document_id'), q.get('base_version_index'), q.get('ai_model')], ['doc-1', '2', 'claude-test'], 'the base and the AI model in the query');
      assert.ok(String(q.get('tool_call')).includes('create_wall'), 'and the tools');
      assert.equal(new TextDecoder().decode(put.body), new TextDecoder().decode(candidate), 'the previewed candidate, nothing else');
      await waitFor(() => panel.state.proposed && panel.state.proposed.trial && panel.state.proposed.trial.state === 'issues', 8000, 'the trial');
      assert.equal(panel.el.querySelector('[data-ai-trial]').textContent, t('ai.change.trial.file.issues', { issues: '2', errors: '1' }), 'the whole file\'s findings');
      assert.ok(!panel.el.querySelector('[data-ai-approve-server]'), 'not approved with findings');
    } finally {
      globalThis.fetch = realFetch; reviewModule.review = realReview; reviewModule.changeSet = realChangeSet;
      bridge.runIfcChangeset = real; bridge.state = pythonState; panel.destroy(); panel.el.remove();
      await datasets.updateMeta(ds.id, { source: meta.source || { kind: 'file' } });
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 40000);

  test('ai change: a class whose name is its code is said once in the step', (assert) => {
    const say = (op) => D.require('ai/write-tools').describe(Object.assign({ tool: 'set_classification', targets: ['1AbCdEfGhIjKlMnOpQrStU'], system: 'Egna koder' }, op));
    assert.equal(say({ code: '27.C', name: '27.C' }).split('27.C').length, 2, 'once');
    assert.ok(say({ code: '27.C', name: 'Innervägg' }).includes('27.C Innervägg'));
  });

  test('ai change: cleanup', async () => {
    if (provider) await providers.remove(provider.id);
    if (ds) await datasets.remove(ds.id);
    return 'ok';
  });

  test('ai change: the collisions find their changes by change_index, else by the address of the change, and a whole instance never goes to keep_theirs', async (assert) => {
    const { decideConflicts } = D.require('ui/bearbeta/ai-panel');
    const L = (v) => ({ type: 'IfcLabel', value: v });
    const changeSet = { changes: [
      { guid: '2O2Fr$t4X7Zf8NOew3FLOH', attribute: 'Name', op: 'set', old: L('Vägg'), new: L('Vägg A') },
      { guid: '2O2Fr$t4X7Zf8NOew3FLOH', path: 'IsDefinedBy[0].RelatingPropertyDefinition.HasProperties[1]', attribute: 'NominalValue', op: 'set', old: L('EI60'), new: L('EI90') },
      { step_id: 170, attribute: 'Description', op: 'set', old: null, new: L('Ny') },
      { step_id: 170, attribute: 'Name', op: 'set', old: L('X'), new: L('Y') },
      { step_id: 88, attribute: 'Name', op: 'set', old: L('Dörr'), new: L('Dörr B') },
    ] };
    // Dataregium 5.4: the key and step_id in the base's numbering, guid where the instance has one, change_index into changes.
    const details = [
      { key: '#12.Name', guid: '2O2Fr$t4X7Zf8NOew3FLOH', step_id: 12, attribute: 'Name', op: 'set', base: L('Vägg'), theirs: L('Vägg B'), ours: L('Vägg A'), version_index: 4, change_index: 0 },
      { key: '#301.NominalValue', step_id: 301, attribute: 'NominalValue', op: 'set', base: L('EI60'), theirs: L('EI120'), ours: L('EI90'), version_index: 4, change_index: 1 },
      { key: '#170', step_id: 170, base: null, theirs: null, ours: null, version_index: 4, change_index: 2 },
      { key: '#40.RelatedElements', step_id: 40, attribute: 'RelatedElements', op: 'remove', version_index: 4, change_index: null },
    ];
    const got = decideConflicts(changeSet, details, ['ours', 'ours', 'theirs', 'theirs']);
    assert.deepEqual(got.changes.map((c) => [c.guid || c.step_id, c.attribute, c.old]), [
      ['2O2Fr$t4X7Zf8NOew3FLOH', 'Name', L('Vägg B')], ['2O2Fr$t4X7Zf8NOew3FLOH', 'NominalValue', L('EI120')], [88, 'Name', L('Dörr')]],
      'kept with what came between as the old value; every change of the whole instance struck; the rest untouched');
    assert.deepEqual([got.kept, got.dropped], [2, 2]);
    assert.deepEqual(got.keepTheirs, ['#40.RelatedElements'], 'the collision of the operations given up; the whole instance is not');
    // Without change_index (an older server, an upload's report): the STEP id when both have one, else the GlobalId and path.
    const older = [
      { key: '2O2Fr$t4X7Zf8NOew3FLOH/IsDefinedBy[0].RelatingPropertyDefinition.HasProperties[1].NominalValue', guid: '2O2Fr$t4X7Zf8NOew3FLOH', path: 'IsDefinedBy[0].RelatingPropertyDefinition.HasProperties[1]', attribute: 'NominalValue', op: 'set', theirs: L('EI120') },
      { key: '#170.Name', step_id: 170, attribute: 'Name', op: 'set', theirs: L('Z') },
      { key: '#12.Name', guid: '2O2Fr$t4X7Zf8NOew3FLOH', step_id: 12, attribute: 'Name', op: 'set', theirs: L('Vägg B') },
    ];
    const byAddress = decideConflicts(changeSet, older, ['theirs', 'ours', 'theirs']);
    assert.deepEqual(byAddress.changes.map((c) => [c.guid || c.step_id, c.attribute, c.old]), [[170, 'Description', null], [170, 'Name', L('Z')], [88, 'Name', L('Dörr')]],
      'the change by path and the change by GlobalId found and struck, the one by STEP id kept with the latest value');
    assert.equal(t('ai.change.conflict.whole') !== 'ai.change.conflict.whole', true, 'the whole instance has its words');
    return 'ok';
  });

  test('ai change: a step taken away from the middle takes those that build on it along, and the refs after it are counted anew', async (assert) => {
    const ops = [{ tool: 'a', ref: 'new-1' }, { tool: 'b', ref: 'new-2', host: 'new-1' }, { tool: 'c', refs: ['new-3', 'new-4'] }, { tool: 'd', ids: ['new-3', 7], name: 'new-3' }];
    const one = writeTools.without(ops, 0);
    assert.deepEqual(one.gone, [0, 1], 'the step and what stood in it');
    assert.deepEqual(one.ops, [{ tool: 'c', refs: ['new-1', 'new-2'] }, { tool: 'd', ids: ['new-1', 7], name: 'new-3' }], 'the refs from one again, the words of the person kept');
    assert.equal(one.moved('new-4'), 'new-2');
    assert.deepEqual(writeTools.without(ops, 3).ops, ops.slice(0, 3), 'the last alone');
    assert.equal(ops[2].refs[0], 'new-3', 'the steps given are untouched');
    return 'ok';
  });
})();
