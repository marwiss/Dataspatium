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
      // The list of files has the latest version alone, as Dataregium's.
      if (/\/files_information$/.test(path)) return json([{ display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }, { field_display_name: 'Document id', field_value: 'd-9' }, { field_display_name: 'Version index', field_value: '2' }], file: { filename: 'mangder.csv', reference: base + '/documents/1.0/documents/d-9/versions/2/download' } }]);
      const v = /^\/documents\/1\.0\/documents\/d-9\/versions\/([12])(\/download)?$/.exec(path); if (v && v[2]) return Promise.resolve({ kind: 'text', data: 'del;antal\n' + 'Vägg;3\nTak;4\n'.repeat(Number(v[1])) });
      if (v) return json({ document_id: 'd-9', version_index: Number(v[1]), title: 'Mangder', file_description: { name: 'mangder.csv' }, links: { document_version_download: { url: base + path + '/download' } } });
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
  /** What the person reads: the project, the server and who can change it. */ const shutBy = (/** @type {string} */ project) => t('aipolicy.refused', { project, server: cons.cde.name });
  const HIDDEN = t('aipolicy.hidden');
  /** Whether an answer holds back and names nothing: neither the project, the server nor a dataset, though the person is told which. */
  const mute = (/** @type {any} */ got, /** @type {string} */ held, /** @type {string} */ words = HIDDEN) => got.ok === false && got.error === words && got.held === held && !NAMES.test(JSON.stringify(got));
  const NAMES = /Kvarteret Stängt|p-local|p-fails|ai-policy-|Dataregium|Stängt hus|Valv/;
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
    assert.ok(mute(no, shutBy('Kvarteret Stängt')) && no.refused === true, JSON.stringify([no, no.held]));
    for (const d of [s.open, s.bare, s.own]) { const got = await read(d); assert.ok(got.ok && got.result.rows.length === 2, d.name + JSON.stringify(got.error)); }
    assert.equal((await read('stängt HUS')).ok, false, 'by its name');
    let asked = 0; const approve = async () => { asked++; return true; };
    for (const [name, args] of /** @type {Array<[string, any]>} */ ([['update_dataset', { dataset: s.shut.id, name: 'Nytt namn' }], ['export_dataset', { dataset: s.shut.id, format: 'csv' }], ['copy_dataset', { dataset: s.shut.id }], ['delete_dataset', { dataset: s.shut.id }], ['apply_operation', { dataset: s.own.id, operation: 'join', params: JSON.stringify({ with: s.shut.id }) }], ['export_package', { datasets: null }], ['run_plan', { name: 'x', steps: JSON.stringify([{ type: 'command', params: { command: 'describe_dataset', args: { dataset: s.shut.id } } }]) }]])) {
      const got = await outside(name, args, { approve }); assert.ok(mute(got, shutBy('Kvarteret Stängt'), name === 'export_package' ? t('aipolicy.whole') : HIDDEN), name + ' ' + JSON.stringify([got, got.held]));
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
      assert.ok(mute(got, t('aipolicy.unread', { project, server: source.cde.connectorName })), name + JSON.stringify([got, got.held])); await datasets.remove(d.id);
    }
    const odd = await table('Okänt värde', home(cons.cde, 'p-odd')); assert.equal((await read(odd)).held, shutBy('p-odd')); await datasets.remove(odd.id);
    assert.equal(await opencde.aiPolicy(cons.cde, 'p-fails'), 'local', 'whatever the capability gives as its default');
    const consent = D.require('platform/consent'); const { state, require: required } = consent; let asks = 0;
    try {
      consent.state = async (/** @type {string} */ p) => (p === 'opencde' ? 'unknown' : state(p)); consent.require = async (/** @type {any[]} */ ...a) => { asks++; return required(...a); }; policy.forget();
      const n = hits.length; const got = await read(set.open);
      assert.equal(got.held, t('aipolicy.unread', { project: 'Kvarteret Öppet', server: cons.cde.name })); assert.ok(asks === 0 && hits.length === n, 'neither asked for nor fetched');
    } finally { consent.state = state; consent.require = required; policy.forget(); }
    return 'ok';
  }, 60000);

  test('ai-policy: an answer is kept two minutes and a failure fifteen seconds, and a changed policy is seen after that', async (assert) => {
    const s = await ready(); assert.deepEqual([policy.tuning.keep, policy.tuning.retry], [120000, 15000]); const kept = Object.assign({}, policy.tuning); const asked = () => hits.filter((x) => x.endsWith('p-cloud/ai-policy')).length;
    try {
      policy.forget(); assert.equal((await read(s.open)).ok, true); const n = asked(); says['p-cloud'] = 'local'; assert.equal((await read(s.open)).ok, true, 'kept'); assert.equal(asked(), n, 'not asked again');
      policy.forget(); policy.tuning.keep = 0; assert.equal((await read(s.open)).held, shutBy('Kvarteret Öppet')); says['p-cloud'] = 'cloud'; await new Promise((r) => setTimeout(r, 5)); assert.equal((await read(s.open)).ok, true, 'open again');
    } finally { Object.assign(policy.tuning, kept); says['p-cloud'] = 'cloud'; policy.forget(); }
    return 'ok';
  }, 60000);

  test('ai-policy: a no that was kept is asked for once more before a command is refused, so that a policy just changed holds at once (P-3071)', async (assert) => {
    const s = await ready(); const kept = Object.assign({}, policy.tuning); assert.equal(kept.again, 3000); const asked = () => hits.filter((x) => x.endsWith('p-local/ai-policy')).length; const cloud = { baseUrl: 'https://ai.example', model: 'm', type: 'openai' };
    try {
      policy.forget(); assert.equal((await read(s.shut)).ok, false); let n = asked(); assert.equal((await read(s.shut)).ok, false); assert.equal(asked(), n, 'not asked again within three seconds');
      policy.tuning.again = 0; assert.equal((await read(s.shut)).held, shutBy('Kvarteret Stängt')); assert.equal(asked(), n + 1, 'asked once more, and still closed');
      n = asked(); assert.equal((await read(s.own)).ok, true); assert.equal(asked(), n, 'nothing is asked where nothing is refused');
      says['p-local'] = 'cloud'; const got = await read(s.shut); assert.ok(got.ok && got.result.rows.length === 2, 'opened: the very next command is let in ' + JSON.stringify(got.error));
      says['p-local'] = 'local'; policy.forget(); let no = ''; await policy.closedTo(cloud, [s.shut.id]).catch((/** @type {any} */ err) => { no = String(err.message); }); assert.ok(no.includes('Kvarteret Stängt'), no);
      says['p-local'] = 'cloud'; assert.equal(await policy.closedTo(cloud, [s.shut.id]), null, 'and so is the app\'s own AI');
    } finally { Object.assign(policy.tuning, kept); says['p-local'] = 'local'; policy.forget(); }
    return 'ok';
  }, 60000);

  test('ai-policy: a federation with one closed part and a table made of a closed one follow it, also when what it was made of is gone', async (assert) => {
    const s = await ready();
    const both = await table('Samordnat', { kind: 'coordination', host: s.open.id, files: [{ dataset: s.open.id }, { dataset: s.shut.id }] });
    const derived = await table('Rumslista', { kind: 'query', from: [s.shut.id] }); const second = await table('Summering', { kind: 'query', from: derived.id });
    for (const d of [both, derived, second]) assert.ok(mute(await read(d), shutBy('Kvarteret Stängt')), d.name);
    assert.deepEqual((await datasets.get(derived.id)).source.homes, [{ connectorId: cons.cde.id, host: 'x', projectId: 'p-local' }], 'the ids, not the name');
    await datasets.remove(derived.id); assert.equal((await read(second)).ok, false, 'its own maker is gone');
    // What is saved about a dataset follows it.
    const flows = D.require('data/flows'); const flow = flows.blank('Stängt flöde'); flow.steps = [{ type: 'command', params: { command: 'describe_dataset', args: { dataset: s.shut.name } } }]; const saved = await flows.save(flow);
    try {
      assert.equal((await outside('run_flow', { flow: saved.id }, { approve: async () => true })).held, shutBy('Kvarteret Stängt'));
      const items = await outside('list_items', { type: 'flows' }); assert.ok(items.ok && !items.result.items.some((/** @type {any} */ x) => x.id === saved.id) && items.result.withheld && items.held === shutBy('Kvarteret Stängt') && !NAMES.test(JSON.stringify(items)), JSON.stringify(items));
    } finally { await flows.remove(saved.id); for (const d of [both, second]) await datasets.remove(d.id); }
    assert.deepEqual(ties.of({ source: { other: { projectId: 'p' } } }), [], 'a project without a server is none'); return 'ok';
  }, 60000);

  test('ai-policy: cde_fetch_file fetches the version it is asked for, for an AI and from the command line, after the same yes, and a version that is not there fetches nothing', async (assert) => {
    await ready(); const at = { source: cons.cde.id, project: 'Kvarteret Öppet', file: 'mangder.csv' }; const words = D.require('data/step-words');
    const downloads = () => hits.filter((x) => /\/download$/.test(x)).map((x) => x.replace(/^.*versions\//, '')); let asks = 0; const approve = async () => { asks++; return true; };
    // An AI sends every argument, with null for what it leaves out; the command line sends what the person wrote.
    for (const [who, by] of /** @type {Array<[string, any]>} */ ([['AI', { way: 'assistant', name: 'Prov' }], ['line', { way: 'bridge', name: 'dataspatium.py', version: '1' }]])) {
      const run = async (/** @type {any} */ args) => { const from = downloads().length; asks = 0; const got = await outside('cde_fetch_file', JSON.parse(JSON.stringify(Object.assign({}, at, args))), { by, approve }); const r = got.result; const rows = got.ok ? (await datasets.get(r.id)).rowCount : 0; if (got.ok) await datasets.remove(r.id); return [got.ok ? r.server_version : got.error, rows, downloads().slice(from), asks]; };
      assert.deepEqual(await run({ version: 1 }), [1, 2, ['1/download'], 1], who + ': the first version');
      assert.deepEqual(await run(who === 'AI' ? { version: null } : {}), [2, 4, ['2/download'], 1], who + ': the latest, as before'); assert.deepEqual(await run({ version: 2 }), [2, 4, ['2/download'], 1], who + ': the latest by its number');
      assert.deepEqual(await run({ version: 9 }), [t('commands.err.cde.version', { version: 9, name: 'mangder.csv' }), 0, [], 1], who + ': none in its place');
      const zero = await run({ version: 0 }); assert.deepEqual([zero[1], zero[2]], [0, []], who + ': no version 0');
    }
    assert.deepEqual([words.title('cde_fetch_file', { ...at, version: 1 }), words.title('cde_fetch_file', at)], [t('commands.do.cde_fetch_file.version', { version: '1', name: 'mangder.csv' }), t('commands.do.cde_fetch_file', { name: 'mangder.csv' })], 'what is approved names the version'); return 'ok';
  }, 60000);

  test('ai-policy: the commands to a server, the lists, the log, the files and code from outside give nothing of a closed project', async (assert) => {
    const s = await ready(); const at = { source: cons.cde.id }; const fetched = () => hits.filter((x) => /topics|documents\/1/.test(x) && !/ai-policy/.test(x)).length;
    for (const [name, args] of /** @type {Array<[string, any]>} */ ([['cde_list_topics', { project: 'Kvarteret Stängt' }], ['cde_read_topic', { project: 'p-local', topic: 't-1' }], ['cde_list_files', { project: 'p-local' }], ['cde_list_versions', { project: 'p-local', file: 'hus.ifc' }], ['cde_fetch_file', { project: 'p-local', file: 'hus.ifc' }], ['cde_fetch_file', { project: 'p-local', file: 'hus.ifc', version: 1 }], ['cde_add_comment', { project: 'p-local', topic: 't-1', comment: 'x' }], ['cde_create_topic', { project: 'p-local', title: 'x' }]])) {
      const n = fetched(); const got = await outside(name, Object.assign({}, at, args), { approve: async () => { throw new Error('asked'); } });
      assert.ok(mute(got, shutBy('Kvarteret Stängt')), name + JSON.stringify([got, got.held])); assert.equal(fetched(), n, name + ' fetched nothing');
    }
    const topics = await outside('cde_list_topics', Object.assign({ project: 'Kvarteret Öppet' }, at)); assert.ok(topics.ok && topics.result.rows.length === 1, JSON.stringify(topics));
    const list = await outside('list_datasets', {}); const names = list.result.datasets.map((/** @type {any} */ d) => d.name);
    assert.ok(names.includes('Öppet hus') && !names.includes('Stängt hus') && list.result.withheld && !NAMES.test(JSON.stringify(list)) && list.held.includes('Kvarteret Stängt'), JSON.stringify([list, list.held]));
    assert.ok((await commands.run('list_datasets', {})).result.datasets.some((/** @type {any} */ d) => d.name === 'Stängt hus'), 'the person\'s own list is whole');
    // A search in everything says as much whether the closed one holds the word or not, and one in it by name is refused (B-439).
    const sought = async (/** @type {string} */ text, datasets = null) => outside('search_rows', { text, datasets, limit: null }); const found = await sought('hus'); const nothing = await sought('finnsinteialls');
    for (const r of [found, nothing]) assert.ok(r.ok && !r.result.results.some((/** @type {any} */ x) => x.dataset === s.shut.id) && !NAMES.test(JSON.stringify(r)), JSON.stringify(r)); assert.equal(found.result.withheld, nothing.result.withheld); assert.ok(found.result.withheld);
    assert.equal((await sought('hus', /** @type {any} */ ([s.shut.id]))).ok, false, 'refused by its id'); assert.ok((await commands.run('search_rows', { text: 'finnsinteialls', datasets: null, limit: null })).result.results.some((/** @type {any} */ x) => x.dataset === s.shut.id), 'the person\'s own search has it');
    await read(s.shut); const log = await outside('list_ai_log', { limit: 200 }); assert.ok(log.ok && !/Stängt hus|Rumslista/.test(JSON.stringify(log.result)), 'the log, also for one that is gone');
    // A file the person's own command made of it.
    const file = (await commands.run('export_dataset', { dataset: s.shut.id, format: 'csv' }, { trusted: true })).result.files[0];
    const files = await outside('list_files', {}); assert.ok(!files.result.files.some((/** @type {any} */ f) => f.name === file) && files.result.withheld, JSON.stringify(files)); { const [hit, miss] = [await outside('fetch_file', { file }, { approve: async () => true }), await outside('fetch_file', { file: 'finns-inte.csv' }, { approve: async () => true })]; assert.deepEqual(hit, miss); assert.equal(hit.error, HIDDEN); }
    const code = await outside('run_python', { code: 'print(1)' }, { approve: async () => true }); assert.ok(!code.ok && mute(code, shutBy('Kvarteret Stängt'), t('aipolicy.code')), JSON.stringify(code));
    assert.equal((await outside('run_sql', { dataset: s.own.id, sql: 'select * from "Stängt hus"' })).ok, false);
    const missing = await read('finns inte'); assert.ok(!missing.ok && !missing.error.includes('Stängt hus'), missing.error); return 'ok';
  }, 60000);

  test('ai-policy: a guessed name is not confirmed: what is held back and what is not there have the same answer, and the log says which to the person alone', async (assert) => {
    const s = await ready(); const yes = { approve: async () => true }; const same = async (/** @type {string} */ name, /** @type {(ref: string) => any} */ args, /** @type {string[]} */ there) => {
      const [hit, miss] = [await outside(name, args(there[0]), yes), await outside(name, args(there[1] || 'Finns alls inte'), yes)]; assert.deepEqual(hit, miss, name); assert.ok(!hit.ok && hit.error === HIDDEN && !NAMES.test(JSON.stringify(hit)), JSON.stringify(hit)); return miss;
    };
    const short = (await datasets.get(s.shut.id)).shortName; const flows = D.require('data/flows'); const flow = flows.blank('Hemligt flöde'); flow.steps = [{ type: 'command', params: { command: 'describe_dataset', args: { dataset: s.shut.id } } }]; const saved = await flows.save(flow);
    try {
      await same('read_rows', rowsOf, ['Stängt hus']); await same('read_rows', rowsOf, [s.shut.id, 'ds_finnsinte01']); await same('describe_dataset', (dataset) => ({ dataset }), ['stängt hus']); await same('delete_dataset', (dataset) => ({ dataset }), ['Stängt hus']);
      await same('run_sql', (x) => ({ dataset: s.own.id, sql: `select * from ${x}` }), [short, 'finns_inte']); await same('run_flow', (ref) => ({ flow: ref }), ['Hemligt flöde']);
      const none = await same('cde_list_topics', (project) => ({ source: cons.cde.id, project }), ['Kvarteret Stängt']); assert.ok(none.held.includes('Finns alls inte'), 'the person is told that it is not there: ' + none.held);
      await same('cde_list_files', (project) => ({ source: cons.cde.id, project }), ['p-local']);
      // What is wrong whatever the name is comes first, also for one that is held back.
      const bad = (/** @type {string} */ dataset) => outside('read_rows', { dataset, columns: 5 }); assert.deepEqual(await bad('Stängt hus'), await bad('Finns alls inte')); assert.ok((await bad('Stängt hus')).error !== HIDDEN);
      // In the log as an AI reads it the two look the same; the person's own has the project, the server and who can change it.
      await read('Stängt hus'); await read('Finns alls inte'); const seen = (await outside('list_ai_log', { limit: 2 })).result.entries; assert.deepEqual(seen.map((/** @type {any} */ e) => [e.command, e.dataset, e.state]), [['read_rows', null, 'refused'], ['read_rows', null, 'refused']]);
      const own = (await D.require('data/ai-log').list(3)).entries.filter((/** @type {any} */ e) => e.command === 'read_rows'); assert.deepEqual([own[1].held, own[1].error], [shutBy('Kvarteret Stängt'), HIDDEN]); assert.ok(own[0].held.includes('Finns alls inte'));
      // The words of a string in SQL are not a name.
      assert.equal((await outside('run_sql', { dataset: s.own.id, sql: "select 'Stängt hus' as x" })).ok, true);
    } finally { await flows.remove(saved.id); }
    return 'ok';
  }, 60000);

  test('ai-policy: the projects of a server are listed without those that are closed or cannot be read, and many are asked a few at a time', async (assert) => {
    await ready(); const at = { source: cons.cde.id }; const got = await outside('cde_list_projects', at);
    assert.ok(got.ok && got.result.withheld === t('aipolicy.withheld', { n: 1 }), JSON.stringify(got)); assert.deepEqual(got.result.projects.map((/** @type {any} */ p) => p.name), ['Kvarteret Öppet']); assert.ok(!NAMES.test(JSON.stringify(got)) && got.held === shutBy('Kvarteret Stängt'), got.held);
    assert.equal((await commands.run('cde_list_projects', at)).result.projects.length, 2, 'the person\'s own list is whole');
    assert.equal((await outside('cde_list_projects', at, { asker: null, by: { way: 'assistant', name: 'x', device: true } })).result.projects.length, 2, 'and that of a model on this computer');
    const bare = await outside('cde_list_projects', { source: cons.bare.id }); if (bare.ok) assert.ok(!bare.result.withheld, 'a server without a policy');
    // A hundred: at most six at once, the second time none; a server that fails is not asked a hundred times.
    const many = Array.from({ length: 100 }, (_x, i) => ({ project_id: `m-${i}`, name: `Projekt ${i}` })); const keep = { projects: opencde.projects, policy: opencde.aiPolicyRead }; let calls = 0; let now = 0; let most = 0; let fails = false;
    try {
      opencde.projects = async () => many; opencde.aiPolicyRead = async (/** @type {any} */ _c, /** @type {string} */ id) => { calls++; most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 1)); now--; if (fails) throw new Error('busy'); return id.endsWith('7') ? 'local' : 'cloud'; };
      const all = await outside('cde_list_projects', at); assert.deepEqual([all.result.projects.length, calls, most], [90, 100, 6]); assert.equal(all.result.withheld, t('aipolicy.withheld', { n: 10 })); await outside('cde_list_projects', at); assert.equal(calls, 100, 'kept');
      policy.forget(); fails = true; calls = 0; const none = await outside('cde_list_projects', at); assert.deepEqual([none.result.projects.length, none.result.withheld], [0, t('aipolicy.withheld', { n: 100 })]); assert.ok(calls <= 20, 'calls: ' + calls);
    } finally { opencde.projects = keep.projects; opencde.aiPolicyRead = keep.policy; policy.forget(); }
    return 'ok';
  }, 60000);

  test('ai-policy: an answer read out of a closed dataset is held back though the arguments named none', async (assert) => {
    const s = await ready(); const v = /** @type {any} */ (await policy.view()); const w = policy.watch(v); const none = { files: new Map(), read: new Set() };
    await datasets.query(s.shut.id, 'select 1'); const born = await table('Ur stängt', { kind: 'manual' }); await w.end();
    assert.ok(w.read.has(s.shut.id)); assert.equal((await read(born)).ok, false, 'what was made meanwhile is tied to it');
    assert.ok(mute(await policy.after({ view: v }, { name: 'x', writes: true }, { ok: true, result: { n: 1 } }, { files: new Map(), read: w.read }), shutBy('Kvarteret Stängt'), t('aipolicy.held.done')));
    assert.ok(mute(await policy.after({ view: v }, { name: 'x' }, { ok: true, result: { list: [{ name: 'Stängt hus' }] } }, none), shutBy('Kvarteret Stängt'), t('aipolicy.held')));
    for (const error of ['No such column in Stängt hus', 'The project Kvarteret Stängt is closed']) assert.ok(mute(await policy.after({ view: v }, { name: 'x' }, { ok: false, error }, none), shutBy('Kvarteret Stängt')), error);
    await datasets.remove(born.id); return 'ok';
  }, 60000);

  test('ai-policy: what SQL, a step, a tool or code makes of a closed dataset follows it (P-2995)', async (assert) => {
    const s = await ready(); const shut = shutBy('Kvarteret Stängt'); const name = (await datasets.get(s.shut.id)).shortName; assert.ok(name, 'a short name'); const mine = /** @type {any[]} */ ([]);
    try {
      // Joined by its short name, from a dataset that is open.
      const joined = await D.require('data/query').createDataset(s.own.id, `select b.rum from data a join ${name} b on a.rum = b.rum`, { name: 'Hopslaget' }); mine.push(joined);
      assert.deepEqual((await datasets.get(joined.id)).source.read, [s.shut.id]); assert.equal((await read(joined)).held, shut);
      // A step that takes values in from it closes the dataset it is run on; one that takes in nothing does not.
      const step = await table('Steg', { kind: 'manual' }); mine.push(step); const recipes = D.require('data/recipes');
      await recipes.apply(step.id, 'sql', { statement: 'update data set yta = 1' }); assert.equal((await read(step)).ok, true, 'its own values'); assert.ok(!(await datasets.get(step.id)).source.read);
      await recipes.apply(step.id, 'sql', { statement: `update data set rum = (select rum from ${name} limit 1)` }); assert.equal((await read(step)).held, shut); await datasets.flushSaves();
      assert.deepEqual((await datasets.get(step.id)).source.read, [s.shut.id], 'kept with the data');
      // A tool of a view says what it read, and what is made of that table follows in turn.
      const cost = await table('Kassaflöde', { kind: 'derived', tool: 'model:cashflow', read: [s.shut.id] }); const next = await table('Av kassaflödet', { kind: 'derived', read: [cost.id] }); mine.push(cost, next);
      for (const d of [cost, next]) assert.equal((await read(d)).held, shut, d.name);
      await datasets.tieTo(next.id, [s.open.id, s.open.id, next.id]); assert.deepEqual((await datasets.get(next.id)).source.read, [cost.id, s.open.id], 'added once, and never itself');
      const fine = await table('Av öppet', { kind: 'derived', read: [s.open.id] }); mine.push(fine); assert.equal((await read(fine)).ok, true, 'one made of an open project is open');
    } finally { for (const d of mine) await datasets.remove(d.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('ai-policy: code that names its datasets is tied to them, and code that names none to all it could read (P-2995)', async (assert) => {
    const one = D.require('data/code-origin'); const all = ['ds_a', 'ds_b', 'ds_c'];
    /** What a session's output is made of after these runs. */ const after = (/** @type {Array<[string, string[]]>} */ ...runs) => { const o = one.session(); for (const [code, ids] of runs) o.note(code, ids); return [o.wrote(all), o.step(all)]; };
    assert.deepEqual(after(['x = 1', []]), [all, []], 'none is named'); assert.deepEqual(after(['a = dm_read("a")', ['ds_a']]), [['ds_a'], ['ds_a']]);
    assert.deepEqual(after(['a <- dm_read("a")', ['ds_a']], ['b <- dm_read_properties(\'b\')', ['ds_b']], ['dm_write(a)', []]), [['ds_a', 'ds_b'], ['ds_a', 'ds_b']], 'what an earlier run read is still there');
    for (const code of ['a = dm_read(name)', 'a = dm_read("a" if x else y)\nb = dm_read(n)', 'dm_index()', 'open("/data/ds_b.sqlite")', 'import sqlite3', 'await dm_run("read_rows", dataset=x)', 'list.files(d)', 'dm_read("finns inte")']) assert.deepEqual(after(['a = dm_read("a")', ['ds_a']], [code, []]), [all, all], code);
    const twins = one.session(); twins.note('dm_read("Hus")', ['ds_a'], [{ id: 'ds_a', name: 'Hus' }, { id: 'ds_b', name: 'hus' }, { id: 'ds_c', name: 'Annat' }]); assert.deepEqual(twins.wrote(all), ['ds_a', 'ds_b'], 'two of the same name');
    const o = one.session(); o.note('dm_index()', []); o.clear(); o.note('dm_read("a")', ['ds_a']); assert.deepEqual(o.wrote(all), ['ds_a'], 'a new session'); return 'ok';
  });

  test('ai-policy: the issues are counted without those of a closed dataset (P-2995)', async (assert) => {
    const s = await ready(); const mine = /** @type {any[]} */ ([]);
    const topics = async (/** @type {string} */ name, /** @type {any} */ source, /** @type {string[]} */ titles) => { const d = await datasets.create({ name, columns: ['guid', 'title', 'topic_status'].map((x) => ({ name: x, type: 'text' })), rows: titles.map((x, i) => [`${name}-${i}`, x, 'Open']), source: Object.assign({ format: 'bcf' }, source) }); mine.push(d); return d; };
    try {
      const closed = await topics('Stängda', home(cons.cde, 'p-local', 'Kvarteret Stängt'), ['Hemlig spricka', 'Hemlig fukt', 'Hemlig dörr']); await topics('Öppna', { kind: 'query', from: [s.open.id] }, ['Lucka']);
      const all = { dataset: null, issue: null, status: null }; const whole = (await commands.run('list_issues', all)).result; const got = await outside('list_issues', all);
      assert.ok(got.ok, got.error); assert.deepEqual([whole.total - got.result.total, whole.issues.length - got.result.issues.length], [3, 3]); assert.equal(got.result.total, got.result.issues.length);
      assert.ok(!/Hemlig|Stängda/.test(JSON.stringify(got.result)) && got.held.includes('Kvarteret Stängt'), JSON.stringify(got.result)); assert.ok(got.result.issues.some((/** @type {any} */ x) => x.title === 'Lucka'));
      assert.equal((await outside('list_issues', Object.assign({}, all, { dataset: closed.id }))).held, shutBy('Kvarteret Stängt'));
    } finally { for (const d of mine) await datasets.remove(d.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('ai-policy: the app\'s own AI is held to it with a provider in the cloud, and not with a model on this computer', async (assert) => {
    const s = await ready(); const cloud = { id: 'pc', name: 'Moln', baseUrl: 'https://ai.example.test', model: 'm', kind: 'openai' }; const here = Object.assign({}, cloud, { id: 'ph', baseUrl: 'http://localhost:11434' });
    const real = providers.chat; const sent = /** @type {any[]} */ ([]); let turn = 0;
    const call = { id: 'c1', name: 'read_rows', args: rowsOf(s.shut) };
    providers.chat = async (/** @type {any} */ _p, /** @type {any} */ req) => { sent.push(JSON.parse(JSON.stringify(req.messages))); return turn++ % 2 ? { text: 'klart', content: [], toolCalls: [], usage: { input: 1, output: 1 } } : { text: '', content: [{ type: 'tool_use', id: 'c1', name: 'read_rows', input: call.args }], toolCalls: [call], usage: { input: 1, output: 1 } }; };
    try {
      const assistant = D.require('ai/assistant'); const agent = D.require('ai/agent');
      const far = await assistant.run({ provider: cloud, task: 'läs', approve: async () => true }); assert.deepEqual([far.steps[0].error, far.steps[0].held], [HIDDEN, shutBy('Kvarteret Stängt')], 'the panel says which'); assert.ok(!NAMES.test(JSON.stringify(sent)), 'nothing went, nor whose it is'); assert.equal(far.local, false);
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
      const asked = await agent.ask({ provider: cloud, datasetId: s.own.id, question: 'x', kit }); assert.ok(asked.steps[0].error === t('aipolicy.held') && !/Kvarteret Stängt/.test(JSON.stringify(sent)) && !JSON.stringify(sent).includes('Valv'), JSON.stringify(asked.steps));
    } finally { providers.chat = real; }
    return 'ok';
  }, 60000);

  test('ai-policy: clean up', async (assert) => {
    for (const id of made) await datasets.remove(id).catch(() => {}); for (const c of Object.values(cons)) await connectors.remove(c.id).catch(() => {}); policy.forget();
    assert.ok(true); return 'ok';
  });
})();
