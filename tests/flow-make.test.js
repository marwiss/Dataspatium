// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of create_flow and create_dashboard (P-2807): every step is told in words before a flow is saved, its steps that change
 * something, send or run code ask when they run whoever runs it, a no ends it, it is skipped at start, an AI's flow never approves in a
 * model, and a dashboard takes the saved charts in order. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const flows = D.require('data/flows'); const datasets = D.require('data/datasets'); const words = D.require('data/step-words'); const dashboards = D.require('viz/dashboards'); const charts = D.require('viz/charts');
  commands.setStrict(true);
  const t = D.t; const trusted = { trusted: true };
  const command = (/** @type {string} */ name, /** @type {any} */ args, more = {}) => Object.assign({ type: 'command', params: { command: name, args } }, more);
  const table = async (/** @type {string} */ name) => datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 20]] });
  const make = async (/** @type {any} */ assert, /** @type {string} */ name, /** @type {any[]} */ steps, more = {}, options = /** @type {any} */ (trusted)) => { const out = await commands.run('create_flow', Object.assign({ name, steps: JSON.stringify(steps) }, more), options); assert.ok(out.ok, out.error); return out.result; };

  test('flows by command: the person sees every step before the flow is saved, and what is wrong is told before they are asked (P-2807)', async (assert) => {
    const ds = await table('Flödesprov ett'); const made = [];
    try {
      const rename = { dataset: ds.id, operation: 'rename_column', params: JSON.stringify({ column: 'antal', name: 'invånare' }) }; const code = 'x = 1\n'.repeat(3) + 'print(x)';
      const steps = [command('list_datasets', {}, { id: 'alla' }), { type: 'if', params: { condition: 'alla.datasets.length > 0' }, steps: [command('apply_operation', rename)], otherwise: [command('run_python', { code })] }, { type: 'stop', params: { message: 'Klart' } }];
      const args = { name: 'Provflödet', steps: JSON.stringify(steps), description: 'Döper om' }; let seen = /** @type {any[]} */ ([]);
      const none = await commands.run('create_flow', args); assert.ok(!none.ok && none.refused, 'nobody to ask: refused');
      const no = await commands.run('create_flow', args, { ai: true, approve: async (cmd, a) => { seen.push([cmd.name, words.title(cmd.name, a), words.details(cmd.name, a)]); return false; } });
      assert.ok(!no.ok && no.refused && !(await flows.list()).some((f) => f.name === 'Provflödet'), 'a no saves nothing');
      const [name, title, rows] = seen[0]; const text = rows.map((/** @type {string[]} */ r) => r.join(': ')).join('\n');
      assert.deepEqual([name, title], ['create_flow', t('commands.do.create_flow', { name: 'Provflödet' })]);
      for (const part of ['Döper om', 'antal', 'invånare', code, 'Klart', 'alla.datasets.length > 0', t('flows.branch.otherwise'), t('commands.do.list_datasets').replace('commands.do.list_datasets', 'list_datasets')]) assert.ok(text.includes(part), part + ' is not told in ' + text);
      const asked = rows.filter((/** @type {string[]} */ r) => r[1].includes(t('flows.step.asks'))).map((/** @type {string[]} */ r) => r[0].split(' ')[0]); assert.deepEqual(asked, ['2.1', '2.1'], 'the two that change or run code');
      const out = await make(assert, 'Provflödet', steps, {}, { approve: async () => true }); made.push(out.id); assert.deepEqual([out.steps, out.asks], [5, ['2.1', '2.1']]);
      const wrong = async (/** @type {any} */ change, /** @type {RegExp} */ re) => { let times = 0; const r = await commands.run('create_flow', Object.assign({ name: 'Provflöde fel' }, change), { approve: async () => { times++; return true; } }); assert.ok(!r.ok && re.test(r.error) && !times, JSON.stringify(r)); };
      await wrong({ name: 'provflödet', steps: JSON.stringify(steps) }, /provflödet/); await wrong({ steps: '[]' }, /\S/); await wrong({ steps: '{' }, /\S/); await wrong({ steps: [{ type: 'export', params: { datasetId: ds.id } }] }, /export/); await wrong({ steps: [command('finns_inte', {})] }, /finns_inte/); await wrong({ steps: [{ type: 'repeat', params: { until: 'round > 1' }, steps: [command('export_dataset', { format: 'csv' })] }] }, /1\.1.*dataset/s);
      return `${rows.length} rows`;
    } finally { for (const id of made) await flows.remove(id); await datasets.remove(ds.id); }
  });

  test('flows by command: the steps that change something ask when they run, whoever runs the flow, and a no ends it (P-2807)', async (assert) => {
    const ds = await table('Flödesprov två'); const made = []; const seen = /** @type {any[]} */ ([]); let answer = true; const ask = async (/** @type {any} */ cmd, /** @type {any} */ a) => { seen.push([cmd.name, a.operation || a.format]); return answer; };
    const rename = (/** @type {string} */ from, /** @type {string} */ to) => command('apply_operation', { dataset: ds.id, operation: 'rename_column', params: JSON.stringify({ column: from, name: to }) }); const names = async () => (await datasets.columns(ds.id)).map((c) => c.name).join();
    const was = D.require('ui/approve').approve;
    try {
      const flow = await make(assert, 'Frågeflödet', [command('describe_dataset', { dataset: ds.id }), rename('antal', 'n'), command('export_dataset', { dataset: ds.id, format: 'csv' })], { continue_on_error: true }); made.push(flow.id);
      flows.setApprover(ask); const run = async () => flows.run(await flows.get(flow.id));
      answer = false; const no = await run(); assert.ok(!no.ok && no.steps.length === 2, 'a no ends it, though it goes on after errors: ' + JSON.stringify(no.steps)); assert.equal(await names(), 'kommun,antal'); assert.deepEqual(seen, [['apply_operation', 'rename_column']]);
      answer = true; seen.length = 0; const yes = await run(); assert.ok(yes.ok, JSON.stringify(yes.steps)); assert.equal(await names(), 'kommun,n'); assert.deepEqual(seen, [['apply_operation', 'rename_column'], ['export_dataset', 'csv']], 'reading asks nothing');
      // The mark holds through a save from the editor and through a file.
      const kept = await flows.get(flow.id); await flows.save(Object.assign({}, kept, { asks: undefined, description: 'ändrad' })); assert.ok((await flows.get(flow.id)).asks, 'saved again it still asks');
      const file = JSON.parse(flows.exportJson(await flows.get(flow.id))); assert.equal(file.asks, true); file.id = null; file.name = 'Frågeflödet från fil'; const copy = await flows.importJson(JSON.stringify(file)); made.push(copy.id); assert.ok(copy.asks, 'and from a file');
      assert.ok((await flows.blockers(await flows.get(flow.id))).includes(t('flows.block.asks')), 'it does not run at start'); seen.length = 0; const alone = await flows.run(await flows.get(flow.id), { unattended: true }); assert.ok(!alone.ok && !seen.length, 'unwatched nothing is asked and nothing is done');
      const own = await flows.save(Object.assign(flows.blank('Eget flöde'), { steps: [{ type: 'export', params: { datasetId: ds.id, format: 'csv' } }] })); made.push(own.id); seen.length = 0;
      const byOther = await commands.run('run_flow', { flow: own.id }, { ai: true, approve: ask }); assert.ok(byOther.ok && byOther.result.ok, JSON.stringify(byOther)); assert.deepEqual(seen.map((x) => x[0]), ['run_flow'], 'the whole is approved once');
      seen.length = 0; assert.ok((await flows.run(await flows.get(own.id))).ok && !seen.length, 'the person who runs their own is not asked'); return `${yes.steps.length} steps`;
    } finally { flows.setApprover(was); for (const f of commands.files()) commands.take(f.name); for (const id of made) await flows.remove(id); await datasets.remove(ds.id); }
  });

  test('flows by command: the person\'s own flow, started by somebody else, is approved with every step shown (P-2807, F821 a)', async (assert) => {
    const ds = await table('Flödesprov fyra'); const made = []; let seen = /** @type {any[]} */ ([]); let on = /** @type {(name: string) => any} */ (() => true); const ask = async (/** @type {any} */ cmd, /** @type {any} */ a) => { seen.push([cmd.name, (words.details(cmd.name, a) || []).map((r) => r.join(': ')).join('\n'), a]); return on(cmd.name); };
    const other = { ai: true, approve: ask }; const save = async (/** @type {string} */ name, /** @type {any[]} */ steps) => { const f = await flows.save(Object.assign(flows.blank(name), { steps })); made.push(f.id); return f; }; const alone = t('flows.step.asks');
    const rename = (/** @type {string} */ from, /** @type {string} */ to) => command('apply_operation', { dataset: ds.id, operation: 'rename_column', params: JSON.stringify({ column: from, name: to }) });
    try {
      const flow = await save('Mitt flöde', [rename('antal', 'n'), { type: 'export', params: { datasetId: ds.id, format: 'csv' } }, { type: 'if', params: { condition: '1 > 2' }, steps: [command('run_python', { code: 'print("dold kod")' })], otherwise: [] }]);
      const ran = await commands.run('run_flow', { flow: 'Mitt flöde' }, other); assert.ok(ran.ok && ran.result.ok, JSON.stringify(ran)); assert.deepEqual(seen.map((x) => x[0]), ['run_flow']);
      for (const part of ['Flödesprov fyra', 'antal', 'csv', 'dold kod']) assert.ok(seen[0][1].includes(part), part + ' is not shown in ' + seen[0][1]); assert.ok(!seen[0][1].includes(ds.id) && !seen[0][1].includes(alone), seen[0][1]);
      // Changed between the yes and the run, the yes is for nothing.
      on = async () => { const f = await flows.get(flow.id); f.steps[1].params.format = 'json'; await flows.save(f); return true; }; const changed = await commands.run('run_flow', { flow: flow.id }, other); assert.ok(!changed.ok && changed.refused && changed.error === t('commands.err.flow.changed', { name: 'Mitt flöde' }), JSON.stringify(changed)); on = () => true;
      // What an earlier step fills in, and what goes out of the app, asks for itself, in a flow and in a plan.
      const steps = [command('describe_dataset', { dataset: ds.id }, { id: 'd' }), command('create_document', { name: 'Fyllt {{d.name}}', body: 'x' }), command('cde_add_comment', { source: 'x', project: 'y', topic: 'z', comment: 'hej' })]; const filled = await save('Fyllda steg', steps); const no = (/** @type {string} */ name) => name === 'run_flow' || name === 'run_plan';
      for (const [name, args] of /** @type {any[]} */ ([['run_flow', { flow: filled.id }], ['run_plan', { name: 'Plan', steps: JSON.stringify(steps) }]])) {
        seen = []; on = no; const r = await commands.run(name, args, other); assert.ok(r.ok && !r.result.ok, JSON.stringify(r)); assert.deepEqual(seen.map((x) => x[0]), [name, 'create_document'], 'a no to it ends the run'); assert.equal(seen[1][2].name, 'Fyllt Flödesprov fyra', 'asked with what it became'); assert.equal(seen[0][1].split(alone).length, 3, seen[0][1]);
      }
      const sends = await save('Skickar', steps.slice(2)); seen = []; const out = await commands.run('run_flow', { flow: sends.id }, other); assert.ok(out.ok && !out.result.ok, JSON.stringify(out)); assert.deepEqual(seen.map((x) => x[0]), ['run_flow', 'cde_add_comment']); return 'shown';
    } finally { for (const f of commands.files()) commands.take(f.name); for (const id of made) await flows.remove(id); await datasets.remove(ds.id); }
  });

  test('flows by command: an AI\'s flow never approves in a model, neither when it is made nor when the person runs it (P-2807)', async (assert) => {
    const { text } = D.require('tests/house-fixture').house(); const id = (await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Flödesprov hus')).id; const made = [];
    try {
      const change = JSON.stringify([{ tool: 'set_approval', name: 'Granskning', status: 'Approved', ids: [1] }]); const steps = [command('change_model', { dataset: id, steps: change })]; let times = 0;
      const no = await commands.run('create_flow', { name: 'Godkänner', steps: JSON.stringify(steps) }, { ai: true, approve: async () => { times++; return true; } }); assert.ok(!no.ok && no.error === t('commands.err.person') && !times, JSON.stringify(no));
      const hidden = [{ type: 'each', params: { items: '1', as: 'x' }, steps: [command('change_model', { dataset: id, steps: change.replace('set_approval', 'set_{{word}}').replace('Approved', '{{state}}') })] }]; const flow = await make(assert, 'Döljer', hidden, {}, { ai: true, approve: async () => true }); made.push(flow.id); assert.ok((await flows.get(flow.id)).ai);
      const stored = await flows.get(flow.id); stored.steps[0].steps[0].params.args.steps = change; const ran = await flows.run(stored, { approve: async () => { times++; return true; } }); assert.ok(!ran.ok && !times && ran.steps.some((s) => s.message === t('commands.err.person')), JSON.stringify(ran.steps)); return 'refused';
    } finally { for (const f of made) await flows.remove(f); await datasets.remove(id); }
  });

  test('dashboards by command: the charts in order, the shared filters, and what does not fit (P-2807)', async (assert) => {
    const ds = await table('Flödesprov tre'); const chartIds = []; let board = null;
    try {
      for (const name of ['Prov A', 'Prov B']) { const c = await commands.run('create_chart', { dataset: ds.id, name, type: 'bar', x: 'kommun', y: 'antal' }, trusted); assert.ok(c.ok, c.error); chartIds.push(c.result.id); }
      const out = await commands.run('create_dashboard', { name: 'Provpanelen', charts: ['Prov B', chartIds[0]], columns: 1, filters: ['kommun'] }, trusted); assert.ok(out.ok, out.error); board = out.result.id; const saved = await dashboards.get(board);
      assert.deepEqual([out.result.charts, saved.columns, saved.items.map((i) => i.chartId), saved.filters], [2, 1, [chartIds[1], chartIds[0]], [{ column: 'kommun' }]]);
      for (const [args, re] of /** @type {any[]} */ ([[{ name: 'Provpanelen', charts: ['Prov A'] }, /Provpanelen/], [{ name: 'P2', charts: [] }, /\S/], [{ name: 'P2', charts: ['Saknas'] }, /Saknas/], [{ name: 'P2', charts: ['Prov A'], filters: ['län'] }, /län.*kommun/s]])) { const r = await commands.run('create_dashboard', args, trusted); assert.ok(!r.ok && re.test(r.error), JSON.stringify(r)); }
      return `${saved.items.length} charts`;
    } finally { if (board) await dashboards.remove(board); for (const id of chartIds) await charts.remove(id); await datasets.remove(ds.id); }
  });
})();
