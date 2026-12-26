// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what an AI may read of a server's projects (data/ai-policy, data/project-ties) against stubbed servers: a project that
 * allows only a model on the person's own computer is closed to every command from outside, with what was made of its data, before
 * anybody is asked; one that allows the cloud and a server without a policy are open; what cannot be read counts as local. Lists, the
 * log, files and errors name nothing of it, and the app's own AI is held to the same with a provider in the cloud.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const policy = D.require('data/ai-policy'); const ties = D.require('data/project-ties'); const commands = D.require('data/commands'); const datasets = D.require('data/datasets');
  const opencde = D.require('api/families/opencde'); const families = D.require('api/families/databases'); const connectors = D.require('api/connectors'); const providers = D.require('ai/providers');
  const json = (/** @type {any} */ data, status = 200) => Promise.resolve({ kind: 'text', data: JSON.stringify(data), status });
  const CDE = 'dataspatium-asset://tests/ai-policy-cde'; const BARE = 'dataspatium-asset://tests/ai-policy-bare'; const DOWN = 'dataspatium-asset://tests/ai-policy-down';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  /** What each project answers; a number is an error. */ const says = /** @type {Record<string, any>} */ ({ 'p-local': 'local', 'p-cloud': 'cloud', 'p-fails': 500, 'p-odd': 'later' });
  const hits = /** @type {string[]} */ ([]); const made = /** @type {string[]} */ ([]); const cons = /** @type {any} */ ({});
  function server(/** @type {string} */ base, /** @type {boolean} */ withPolicy) {
    return (/** @type {string} */ url) => {
      const path = (url.startsWith(base) ? url.slice(base.length) : new URL(url).pathname).split('?')[0]; hits.push(path);
      if (base === DOWN && path === '/.well-known/dataregium') return json({ message: 'busy' }, 503);
      if (path === '/.well-known/dataregium') return withPolicy ? json({ server: { name: 'Dataregium' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { ai_policy: { enabled: true, url: '/documents/1.0/projects/{project_id}/ai-policy', default: 'cloud' } } }) : json({}, 404);
      if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: base + '/foundation/oauth2/auth', oauth2_token_url: base + '/foundation/oauth2/token' });
      if (path === '/foundation/oauth2/token') return json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 });
      if (path === '/foundation/1.0/current-user') return json({ id: 'anna', name: 'Anna' });
      if (path === '/bcf/3.0/projects') return json(['p-local', 'p-cloud'].map((id) => ({ project_id: id, name: id === 'p-local' ? 'Kvarteret Stängt' : 'Kvarteret Öppet' })));
      const topics = /^\/bcf\/3\.0\/projects\/([^/]+)\/topics$/.exec(path); if (topics) return json([{ guid: 't-1', title: 'Hemlig spricka', creation_date: '2026-12-01T10:00:00Z', creation_author: 'anna' }]);
      const asked = /\/projects\/([^/]+)\/ai-policy$/.exec(path); if (asked) { const s = says[asked[1]]; return typeof s === 'number' ? json({ message: 'x' }, s) : json({ project_id: asked[1], ai_policy: s }); }
      return json({ message: 'Not Found' }, 404);
    };
  }
  const signIn = (/** @type {any} */ c) => opencde.login(c, { popup: (/** @type {string} */ url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
  const home = (/** @type {any} */ c, /** @type {string} */ projectId, projectName = '') => ({ kind: 'file', fileName: 'x', cde: { connectorId: c.id, connectorName: c.name, host: 'x', projectId, projectName, documentId: 'd-1' } });
  async function table(/** @type {string} */ name, /** @type {any} */ source) { const d = await datasets.create({ name, columns: [{ name: 'rum', type: 'text' }, { name: 'yta', type: 'integer' }], rows: [['Valv', 12], ['Hall', 7]], source }); made.push(d.id); return d; }
  const outside = (/** @type {string} */ name, /** @type {any} */ args, /** @type {any} */ more = {}) => commands.run(name, args, Object.assign({ ai: true, by: { way: 'bridge', name: 'Prov', version: '1' } }, more));
  const rowsOf = (/** @type {any} */ d) => ({ dataset: d.id || d, columns: null, filters: null, order_by: null, descending: null, limit: 5, offset: null });
  const read = (/** @type {any} */ d) => outside('read_rows', rowsOf(d));
  const shutBy = (/** @type {string} */ project) => t('aipolicy.refused', { project, server: cons.cde.name });
  /** Everything the tests make stands here, and is taken away at the end. @type {any} */ let set = null;
  async function ready() {
    if (set) return set;
    D.net.virtual('tests/ai-policy-cde/', server(CDE, true)); D.net.virtual('tests/ai-policy-bare/', server(BARE, false)); D.net.virtual('tests/ai-policy-down/', server(DOWN, false));
    for (const [k, baseUrl] of [['cde', CDE], ['bare', BARE], ['down', DOWN]]) cons[k] = (await families.createConnector('opencde', { baseUrl, clientId: 'dataspatium', clientSecret: '' })).connector;
    await signIn(cons.cde); policy.forget();
    set = { shut: await table('Stängt hus', home(cons.cde, 'p-local', 'Kvarteret Stängt')), open: await table('Öppet hus', home(cons.cde, 'p-cloud', 'Kvarteret Öppet')), bare: await table('Hus utan regel', home(cons.bare, 'p-local')), own: await table('Egen tabell', null) };
    return set;
  }

  test('ai-policy: a project for local models is closed to a command from outside before anyone is asked, one for the cloud and a server without a policy are open', async (assert) => {
    const s = await ready(); const no = await read(s.shut);
    assert.ok(!no.ok && no.refused === true && no.error === shutBy('Kvarteret Stängt'), JSON.stringify(no));
    assert.ok(!/Valv|Stängt hus/.test(no.error), 'nothing of the data in the words');
    for (const d of [s.open, s.bare, s.own]) { const got = await read(d); assert.ok(got.ok && got.result.rows.length === 2, d.name + JSON.stringify(got.error)); }
    assert.equal((await read('stängt HUS')).ok, false, 'by its name');
    let asked = 0; const approve = async () => { asked++; return true; };
    for (const [name, args] of /** @type {Array<[string, any]>} */ ([['update_dataset', { dataset: s.shut.id, name: 'Nytt namn' }], ['export_dataset', { dataset: s.shut.id, format: 'csv' }], ['copy_dataset', { dataset: s.shut.id }], ['delete_dataset', { dataset: s.shut.id }], ['apply_operation', { dataset: s.own.id, operation: 'join', params: JSON.stringify({ with: s.shut.id }) }], ['export_package', { datasets: null }], ['run_plan', { name: 'x', steps: JSON.stringify([{ type: 'command', params: { command: 'describe_dataset', args: { dataset: s.shut.id } } }]) }]])) {
      const got = await outside(name, args, { approve }); assert.ok(!got.ok && got.error === shutBy('Kvarteret Stängt'), name + ' ' + JSON.stringify(got));
    }
    assert.equal(asked, 0, 'nobody was asked'); assert.equal((await datasets.get(s.shut.id)).name, 'Stängt hus');
    // The person's own run, their own code and a flow of theirs are not an AI's.
    for (const options of [{}, { by: { way: 'code' } }, { trusted: true, saved: true }]) assert.equal((await commands.run('read_rows', rowsOf(s.shut), options)).ok, true, JSON.stringify(options));
    return 'ok';
  }, 60000);

  test('ai-policy: what cannot be read is local: a failing answer, an unknown value, a server that is down, a source that is gone and a missing consent', async (assert) => {
    await ready();
    for (const [name, source, project] of /** @type {Array<[string, any, string]>} */ ([['Svarar fel', home(cons.cde, 'p-fails'), 'p-fails'], ['Server nere', home(cons.down, 'p-cloud'), 'p-cloud'], ['Källan borta', home({ id: 'borta-kalla', name: 'Borta' }, 'p-cloud'), 'p-cloud']])) {
      const d = await table(name, source); const got = await read(d);
      assert.ok(!got.ok && got.error === t('aipolicy.unread', { project, server: source.cde.connectorName }), name + JSON.stringify(got)); await datasets.remove(d.id);
    }
    const odd = await table('Okänt värde', home(cons.cde, 'p-odd')); assert.equal((await read(odd)).error, shutBy('p-odd')); await datasets.remove(odd.id);
    assert.equal(await opencde.aiPolicy(cons.cde, 'p-fails'), 'local', 'whatever the capability gives as its default');
    const consent = D.require('platform/consent'); const { state, require: required } = consent; let asks = 0;
    try {
      consent.state = async (/** @type {string} */ p) => (p === 'opencde' ? 'unknown' : state(p)); consent.require = async (/** @type {any[]} */ ...a) => { asks++; return required(...a); }; policy.forget();
      const n = hits.length; const got = await read(set.open);
      assert.equal(got.error, t('aipolicy.unread', { project: 'Kvarteret Öppet', server: cons.cde.name })); assert.ok(asks === 0 && hits.length === n, 'neither asked for nor fetched');
    } finally { consent.state = state; consent.require = required; policy.forget(); }
    return 'ok';
  }, 60000);

  test('ai-policy: an answer is kept two minutes and a failure fifteen seconds, and a changed policy is seen after that', async (assert) => {
    const s = await ready(); assert.deepEqual([policy.tuning.keep, policy.tuning.retry], [120000, 15000]); const kept = Object.assign({}, policy.tuning); const asked = () => hits.filter((x) => x.endsWith('p-cloud/ai-policy')).length;
    try {
      policy.forget(); assert.equal((await read(s.open)).ok, true); const n = asked(); says['p-cloud'] = 'local'; assert.equal((await read(s.open)).ok, true, 'kept'); assert.equal(asked(), n, 'not asked again');
      policy.forget(); policy.tuning.keep = 0; assert.equal((await read(s.open)).error, shutBy('Kvarteret Öppet')); says['p-cloud'] = 'cloud'; await new Promise((r) => setTimeout(r, 5)); assert.equal((await read(s.open)).ok, true, 'open again');
    } finally { Object.assign(policy.tuning, kept); says['p-cloud'] = 'cloud'; policy.forget(); }
    return 'ok';
  }, 60000);

  test('ai-policy: a federation with one closed part and a table made of a closed one follow it, also when what it was made of is gone', async (assert) => {
    const s = await ready();
    const both = await table('Samordnat', { kind: 'coordination', host: s.open.id, files: [{ dataset: s.open.id }, { dataset: s.shut.id }] });
    const derived = await table('Rumslista', { kind: 'query', from: [s.shut.id] }); const second = await table('Summering', { kind: 'query', from: derived.id });
    for (const d of [both, derived, second]) assert.equal((await read(d)).error, shutBy('Kvarteret Stängt'), d.name);
    assert.deepEqual((await datasets.get(derived.id)).source.homes, [{ connectorId: cons.cde.id, host: 'x', projectId: 'p-local' }], 'the ids, not the name');
    await datasets.remove(derived.id); assert.equal((await read(second)).ok, false, 'its own maker is gone');
    // What is saved about a dataset follows it.
    const flows = D.require('data/flows'); const flow = flows.blank('Stängt flöde'); flow.steps = [{ type: 'command', params: { command: 'describe_dataset', args: { dataset: s.shut.name } } }]; const saved = await flows.save(flow);
    try {
      assert.equal((await outside('run_flow', { flow: saved.id }, { approve: async () => true })).error, shutBy('Kvarteret Stängt'));
      const items = await outside('list_items', { type: 'flows' }); assert.ok(items.ok && !items.result.items.some((/** @type {any} */ x) => x.id === saved.id) && items.result.withheld.includes('Kvarteret Stängt'), JSON.stringify(items));
    } finally { await flows.remove(saved.id); for (const d of [both, second]) await datasets.remove(d.id); }
    assert.deepEqual(ties.of({ source: { other: { projectId: 'p' } } }), [], 'a project without a server is none'); return 'ok';
  }, 60000);

  test('ai-policy: the commands to a server, the lists, the log, the files and code from outside give nothing of a closed project', async (assert) => {
    const s = await ready(); const at = { source: cons.cde.id }; const fetched = () => hits.filter((x) => /topics|documents\/1/.test(x) && !/ai-policy/.test(x)).length;
    for (const [name, args] of /** @type {Array<[string, any]>} */ ([['cde_list_topics', { project: 'Kvarteret Stängt' }], ['cde_read_topic', { project: 'p-local', topic: 't-1' }], ['cde_list_files', { project: 'p-local' }], ['cde_fetch_file', { project: 'p-local', file: 'hus.ifc' }], ['cde_add_comment', { project: 'p-local', topic: 't-1', comment: 'x' }], ['cde_create_topic', { project: 'p-local', title: 'x' }]])) {
      const n = fetched(); const got = await outside(name, Object.assign({}, at, args), { approve: async () => { throw new Error('asked'); } });
      assert.equal(got.error, shutBy('Kvarteret Stängt'), name); assert.equal(fetched(), n, name + ' fetched nothing');
    }
    const topics = await outside('cde_list_topics', Object.assign({ project: 'Kvarteret Öppet' }, at)); assert.ok(topics.ok && topics.result.rows.length === 1, JSON.stringify(topics));
    const list = await outside('list_datasets', {}); const names = list.result.datasets.map((/** @type {any} */ d) => d.name);
    assert.ok(names.includes('Öppet hus') && !names.includes('Stängt hus') && list.result.withheld, JSON.stringify(list.result.withheld));
    assert.ok((await commands.run('list_datasets', {})).result.datasets.some((/** @type {any} */ d) => d.name === 'Stängt hus'), 'the person\'s own list is whole');
    await read(s.shut); const log = await outside('list_ai_log', { limit: 200 }); assert.ok(log.ok && !/Stängt hus|Rumslista/.test(JSON.stringify(log.result)), 'the log, also for one that is gone');
    // A file the person's own command made of it.
    const file = (await commands.run('export_dataset', { dataset: s.shut.id, format: 'csv' }, { trusted: true })).result.files[0];
    const files = await outside('list_files', {}); assert.ok(!files.result.files.some((/** @type {any} */ f) => f.name === file) && files.result.withheld, JSON.stringify(files)); assert.equal((await outside('fetch_file', { file }, { approve: async () => true })).error, shutBy('Kvarteret Stängt'));
    const code = await outside('run_python', { code: 'print(1)' }, { approve: async () => true }); assert.ok(!code.ok && code.error === t('aipolicy.code', { why: shutBy('Kvarteret Stängt') }), JSON.stringify(code));
    assert.equal((await outside('run_sql', { dataset: s.own.id, sql: 'select * from "Stängt hus"' })).ok, false);
    const missing = await read('finns inte'); assert.ok(!missing.ok && !missing.error.includes('Stängt hus'), missing.error); return 'ok';
  }, 60000);

  test('ai-policy: an answer read out of a closed dataset is held back though the arguments named none', async (assert) => {
    const s = await ready(); const v = /** @type {any} */ (await policy.view()); const w = policy.watch(v); const none = { files: new Map(), read: new Set() };
    await datasets.query(s.shut.id, 'select 1'); const born = await table('Ur stängt', { kind: 'manual' }); await w.end();
    assert.ok(w.read.has(s.shut.id)); assert.equal((await read(born)).ok, false, 'what was made meanwhile is tied to it');
    assert.equal(policy.after(v, { name: 'x', writes: true }, { ok: true, result: { n: 1 } }, { files: new Map(), read: w.read }).error, t('aipolicy.held.done', { why: shutBy('Kvarteret Stängt') }));
    assert.equal(policy.after(v, { name: 'x' }, { ok: true, result: { list: [{ name: 'Stängt hus' }] } }, none).ok, false);
    assert.ok(!policy.after(v, { name: 'x' }, { ok: false, error: 'No such column in Stängt hus' }, none).error.includes('Stängt hus'));
    await datasets.remove(born.id); return 'ok';
  }, 60000);

  test('ai-policy: the app\'s own AI is held to it with a provider in the cloud, and not with a model on this computer', async (assert) => {
    const s = await ready(); const cloud = { id: 'pc', name: 'Moln', baseUrl: 'https://ai.example.test', model: 'm', kind: 'openai' }; const here = Object.assign({}, cloud, { id: 'ph', baseUrl: 'http://localhost:11434' });
    const real = providers.chat; const sent = /** @type {any[]} */ ([]); let turn = 0;
    const call = { id: 'c1', name: 'read_rows', args: rowsOf(s.shut) };
    providers.chat = async (/** @type {any} */ _p, /** @type {any} */ req) => { sent.push(JSON.parse(JSON.stringify(req.messages))); return turn++ % 2 ? { text: 'klart', content: [], toolCalls: [], usage: { input: 1, output: 1 } } : { text: '', content: [{ type: 'tool_use', id: 'c1', name: 'read_rows', input: call.args }], toolCalls: [call], usage: { input: 1, output: 1 } }; };
    try {
      const assistant = D.require('ai/assistant'); const agent = D.require('ai/agent');
      const far = await assistant.run({ provider: cloud, task: 'läs', approve: async () => true }); assert.equal(far.steps[0].error, shutBy('Kvarteret Stängt')); assert.ok(!JSON.stringify(sent).includes('Valv'), 'nothing went'); assert.equal(far.local, false);
      const near = await assistant.run({ provider: here, task: 'läs', approve: async () => true }); assert.equal(near.steps[0].ok, true, near.steps[0].error); assert.equal(near.local, true);
      // What was said with the model here does not follow to another.
      sent.length = 0; await assistant.run({ provider: cloud, task: 'och nu?', history: near.messages, approve: async () => true }); assert.ok(!JSON.stringify(sent).includes('Valv'), 'the earlier answers stay');
      assert.deepEqual(assistant.historyOf([{ task: 'a', answer: 'b', local: true }]).map((/** @type {any} */ m) => m.local), [true, true]);
      sent.length = 0;
      for (const ask of [() => agent.ask({ provider: cloud, datasetId: s.shut.id, question: 'x' }), () => D.require('ai/ids-writer').write({ provider: cloud, datasetId: s.shut.id, description: 'x' }), () => D.require('data/plan-ai-read').ask({ provider: cloud, pages: [{ place: { dataset: s.shut.id }, pictures: [], text: 'x' }], day: '2026-12-01' })]) {
        let said = ''; try { await ask(); } catch (/** @type {any} */ err) { said = err.message; } assert.ok(said.includes('Kvarteret Stängt'), said);
      }
      assert.equal(sent.length, 0, 'before anything is sent');
      // A tool of the plan's and the map's AI that reaches a closed dataset beside the one that is open.
      turn = 0; const kit = { system: 's', tools: [{ name: 'read_rows', description: 'x', parameters: { type: 'object', properties: {} } }], call: async () => ({ rows: (await datasets.query(s.shut.id, 'select * from data')).rows }) };
      const asked = await agent.ask({ provider: cloud, datasetId: s.own.id, question: 'x', kit }); assert.ok(/Kvarteret Stängt/.test(asked.steps[0].error) && !JSON.stringify(sent).includes('Valv'), JSON.stringify(asked.steps));
    } finally { providers.chat = real; }
    return 'ok';
  }, 60000);

  test('ai-policy: clean up', async (assert) => {
    for (const id of made) await datasets.remove(id).catch(() => {}); for (const c of Object.values(cons)) await connectors.remove(c.id).catch(() => {}); policy.forget();
    assert.ok(true); return 'ok';
  });
})();
