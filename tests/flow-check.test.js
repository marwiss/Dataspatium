// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of check_flow (P-2862): a plan of many commands is tried step by step without anything being run or changed, with how many times
 * each step runs, how many changes it holds, what is wrong and what cannot be known yet; and of the search among the operations and the
 * next page of a check's answer (P-2864).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  const table = (name) => datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 3], ['Kil', 5]] });
  const command = (name, args, more = {}) => Object.assign({ type: 'command', params: { command: name, args } }, more);
  const model = (name) => D.ensure(['import'], () => D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText()], name + '.ifc'), { format: 'ifc' }, null, name));
  const tryIt = async (assert, steps, o = {}) => { const got = await commands.run('check_flow', { steps: JSON.stringify(steps), flow: null, preview: null }, Object.assign({ ai: true, approve: async () => { throw new Error('nothing to approve'); } }, o)); assert.ok(got.ok, got.error); return got.result; };
  const brief = (r) => r.steps.map((s) => [s.path, s.command || s.type, s.status, s.times, s.count]);

  test('check_flow: counts the changes of every step, runs nothing and changes nothing', async (assert) => {
    const a = await table('Planprov'); const before = JSON.stringify([await datasets.version(a.id), (await datasets.list()).length]);
    try {
      const r = await tryIt(assert, [
        command('read_rows', { dataset: 'Planprov' }),
        command('apply_operation', { dataset: 'Planprov', operation: 'rename_column', params: { column: 'antal', name: 'invånare' } }),
        { type: 'each', params: { dataset: 'Planprov', as: 'rad' }, steps: [command('apply_operation', { dataset: 'Planprov', operation: 'replace_values', params: { column: 'kommun', find: '{{rad.kommun}}', replace: 'x' } }), command('list_datasets', {})] },
      ]);
      assert.deepEqual(brief(r).map((x) => x.slice(0, 1).concat(x.slice(3))), [['1', 1, 1], ['2', 1, 1], ['3', 1, 3], ['3.1', 3, 1], ['3.2', 3, 1]], JSON.stringify(r.steps));
      assert.deepEqual([r.commands, r.changes], [8, 4], 'the loop\'s rounds are counted'); assert.deepEqual(r.steps.slice(0, 2).map((s) => s.status), ['ok', 'ok'], JSON.stringify(r.steps));
      assert.equal(JSON.stringify([await datasets.version(a.id), (await datasets.list()).length]), before, 'nothing changed'); assert.deepEqual((await datasets.columns(a.id)).map((c) => c.name), ['kommun', 'antal']);
    } finally { await datasets.remove(a.id); }
    return 'ok';
  }, 60000);

  test('check_flow: says what is wrong in each step, and what cannot be known is never said to be right', async (assert) => {
    const a = await table('Felprov');
    try {
      const r = await tryIt(assert, [
        command('no_such_command', {}), command('read_rows', { dataset: 'Finns inte' }), command('read_rows', { dataset: 'Felprov', limit: 'många' }),
        command('describe_dataset', { dataset: 'Felprov' }, { id: 'd' }), command('read_rows', { dataset: '{{d.name}}' }), command('read_rows', { dataset: '{{ingen.name}}' }),
        command('apply_operation', { dataset: 'Felprov', operation: 'rename_column', params: { column: 'antal', name: 'n' } }), command('apply_operation', { dataset: 'Felprov', operation: 'rename_column', params: { column: 'n', name: 'm' } }), command('read_rows', { dataset: 'Felprov', columns: ['kommun', 'n'] }),
        command('copy_dataset', { dataset: 'Felprov', name: 'Kopian' }), command('read_rows', { dataset: 'Kopian' }),
      ]);
      assert.deepEqual(r.steps.map((s) => s.status), ['wrong', 'wrong', 'wrong', 'ok', 'waits', 'wrong', 'ok', 'unsure', 'unsure', 'ok', 'waits'], JSON.stringify(r.steps));
      assert.deepEqual([r.ok, r.wrong, r.unsure, r.waits], [false, 4, 2, 2]);
      assert.ok(r.steps[0].wrong[0].includes('no_such_command') && r.steps[1].wrong[0].includes('Finns inte') && r.steps[2].wrong[0].includes('limit') && r.steps[5].wrong[0].includes('ingen'), JSON.stringify(r.steps.map((s) => s.wrong)));
      assert.ok(r.steps.every((s) => s.status === 'ok' || s.wrong.concat(s.waits).every((x) => x && !/undefined|\{\w+\}|^(\w+\.)+\w+$/.test(x))), 'in words');
      const none = await commands.run('check_flow', { steps: null, flow: null, preview: null }); assert.equal(none.error, t('checkflow.err.one'));
      const bad = await commands.run('check_flow', { steps: '[{"type":"command"', flow: null, preview: null }); assert.equal(bad.error, t('commands.err.json'));
    } finally { await datasets.remove(a.id); }
    return 'ok';
  }, 60000);

  test('check_flow: the steps of a change to a model are counted and tried, a person\'s part is wrong for an AI, and a saved flow is tried by its name', async (assert) => {
    const m = await model('Planhuset'); const flows = D.require('data/flows'); let flow = null;
    try {
      const change = (steps) => command('change_model', { dataset: 'Planhuset', steps: JSON.stringify(steps) }); const WALL = (y) => ({ tool: 'create_wall', arguments: { storey: 'Plan 1', start: [0, y], end: [6, y], thickness: 0.2, height: 2.7, name: 'Vägg ' + y } }); const was = await datasets.version(m.id);
      const good = [WALL(0), WALL(2)];
      const r = await tryIt(assert, [change(good), change([{ tool: 'no_such_tool', arguments: {} }].concat(good))]);
      assert.deepEqual(r.steps.map((s) => s.count), [2, 3], JSON.stringify(r.steps)); assert.equal(r.steps[0].status, 'ok', JSON.stringify(r.steps[0])); assert.ok(r.steps[1].status !== 'ok' && r.steps[1].wrong.some((x) => /^1\. no_such_tool/.test(x)), JSON.stringify(r.steps[1])); assert.equal(r.changes, 5);
      assert.equal(await datasets.version(m.id), was, 'the model is as it was');
      const person = [change([{ tool: 'set_approval', arguments: { name: 'Godkänd', elements: ['x'] } }])]; assert.equal((await tryIt(assert, person)).steps[0].status, 'wrong', 'approving is the person\'s');
      flow = flows.blank('Sparat prov'); flow.steps = [command('read_rows', { dataset: 'Finns inte' })]; await flows.save(flow);
      const saved = await commands.run('check_flow', { steps: null, flow: 'Sparat prov', preview: null }); assert.ok(saved.ok, saved.error); assert.deepEqual([saved.result.wrong, saved.result.steps[0].path], [1, '1']);
    } finally { if (flow) await flows.remove(flow.id); await datasets.remove(m.id); }
    return 'ok';
  }, 90000);

  test('list_operations finds the operations whose name or description has the words, and a check\'s answer goes on where it ended (P-2864)', async (assert) => {
    const all = (await commands.run('list_operations', { group: null, text: null })).result; const found = (await commands.run('list_operations', { group: null, text: 'wall' })).result;
    assert.ok(found.operations.length && found.operations.some((o) => o.address === 'model.create_wall'), JSON.stringify(found.operations.map((o) => o.address))); assert.deepEqual(found.groups, all.groups);
    assert.equal(new Set(found.operations.map((o) => o.address)).size, found.operations.length, 'each once'); assert.ok(/wall/i.test(found.operations[0].address + found.operations[0].title), 'those named so first: ' + found.operations[0].address);
    const both = (await commands.run('list_operations', { group: 'model', text: 'create WALL' })).result.operations; assert.ok(both.length <= found.operations.length && both.some((o) => o.address === 'model.create_wall'), 'every word is needed');
    assert.deepEqual((await commands.run('list_operations', { group: null, text: 'xyzzyq' })).result.operations, []);
    // The best first, whatever of the three languages it is asked in, and a word that is two (P-3087).
    const first = async (/** @type {string} */ text, n = 1) => (await commands.run('list_operations', { group: 'model', text })).result.operations.slice(0, n).map((o) => o.id);
    for (const [text, id] of [['wall top', 'extend_walls'], ['väggens överkant', 'extend_walls'], ['Wand verlängern', 'extend_walls'], ['slab opening', 'create_slab_opening'], ['hål i bjälklag', 'create_slab_opening'], ['Deckenöffnung', 'create_slab_opening'], ['split wall', 'split_wall'], ['innertak', 'create_coverings']]) assert.equal((await first(text))[0], id, text);
    for (const text of ['room height', 'rumshöjd', 'Raumhöhe']) assert.ok((await first(text, 6)).includes('create_spaces') && (await first(text, 6)).includes('edit_element'), text + ': ' + (await first(text, 6)));
    const terms = D.require('data/operation-search').termsOf; assert.deepEqual([terms('takhöjden').map((x) => x.own[0]), terms('the walls').map((x) => x.word), terms('ords').map((x) => x.own)], [['roof', 'height'], ['wall'], [[]]]);
    const ds = await datasets.create({ name: 'Ordprov', kind: 'document', columns: [{ name: 'fil', type: 'text' }, { name: 'text', type: 'text' }], rows: [['a.txt', 'alfa beta gamma delta epsilon beta alfa']] });
    try {
      const ask = (more) => commands.run('run_analysis', Object.assign({ dataset: ds.id, analysis: 'words', arguments: null, limit: null, offset: null }, more)); const whole = await ask({}); assert.ok(whole.ok, whole.error); assert.ok(whole.result.total >= 4, JSON.stringify(whole.result.rows));
      const rows = []; for (let offset = 0; ; offset += 2) { const got = (await ask({ limit: 2, offset })).result; rows.push(...got.rows); assert.equal(got.total, whole.result.total); if (!got.truncated) break; if (offset > 50) throw new Error('never ends'); }
      assert.deepEqual(rows, whole.result.rows, 'page by page the same rows'); assert.deepEqual([(await ask({ offset: 999 })).result.rows, (await ask({ offset: 999 })).result.truncated], [[], false]);
    } finally { await datasets.remove(ds.id); }
    return `${found.operations.length} of ${all.operations.length}`;
  }, 60000);
})();
