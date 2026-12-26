// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every command of the register asked from outside while there is data that no AI may read: a table, a model, issues and what is saved of
 * them, all named and filled with words that stand nowhere else. The words are in no answer, error, list or log, whether the command is
 * about open data, says nothing of a dataset or is wrong; and a name that is held back has the same answer as one that is not there. What
 * was read before and kept in memory counts as read, and the app's own AI is held to the same. Made-up data only, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const policy = D.require('data/ai-policy'); const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const register = D.require('data/command-register');
  const CDE = 'dataspatium-asset://tests/ai-leaks-cde'; const json = (/** @type {any} */ data, status = 200) => Promise.resolve({ kind: 'text', data: JSON.stringify(data), status });
  /** What stands only in the data that is held back: names, columns, values and the project. */ const SECRET = /Zirkon|Obsidian|Kryptonit|Vanadin/i;
  const HIDDEN = t('aipolicy.hidden');
  function server(/** @type {string} */ url) {
    const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
    if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { ai_policy: { enabled: true, url: '/documents/1.0/projects/{project_id}/ai-policy', default: 'cloud' } } });
    if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
    if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' });
    if (path === '/foundation/oauth2/token') return json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 });
    if (path === '/foundation/1.0/current-user') return json({ id: 'anna', name: 'Anna' });
    if (path === '/bcf/3.0/projects') return json([{ project_id: 'l-shut', name: 'Vanadinprojektet' }, { project_id: 'l-open', name: 'Granprojektet' }]);
    const asked = /\/projects\/([^/]+)\/ai-policy$/.exec(path); if (asked) return json({ project_id: asked[1], ai_policy: asked[1] === 'l-shut' ? 'local' : 'cloud' });
    return json({ message: 'Not Found' }, 404);
  }
  /** @type {any} */ let set = null; const made = /** @type {string[]} */ ([]); let before = new Set();
  const SAVED = ['viz/charts', 'viz/dashboards', 'docgen/documents', 'data/lists', 'data/flows']; const kept = new Map();
  const WAYS = [{ way: 'bridge', name: 'Prov' }, { way: 'relay', name: 'Prov' }, { way: 'assistant', name: 'Moln' }];
  const outside = (/** @type {string} */ name, /** @type {any} */ args, n = 0, more = {}) => commands.run(name, args, Object.assign({ ai: true, approve: async () => true, unattended: true, by: WAYS[n % 3] }, more));
  const table = async (/** @type {string} */ name, /** @type {string[]} */ columns, /** @type {any[][]} */ rows, /** @type {any} */ source) => { const d = await datasets.create({ name, columns: columns.map((x) => ({ name: x, type: 'text' })), rows, source }); made.push(d.id); return d; };
  const model = async (/** @type {string} */ name, /** @type {string} */ storey) => {
    const f = D.require('tests/fixtures/small-ifc').start({ storeys: [storey], name: name + '.ifc' }); const d = await D.require('io/import').run(new File([f.text()], name + '.ifc'), { format: 'ifc' }, null, name); made.push(d.id); return d;
  };
  async function ready() {
    if (set) return set;
    before = new Set((await datasets.list('all')).map((/** @type {any} */ d) => d.id)); for (const m of SAVED) kept.set(m, new Set((await D.require(m).list()).map((/** @type {any} */ x) => x.id))); D.net.virtual('tests/ai-leaks-cde/', server);
    const opencde = D.require('api/families/opencde'); const c = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.login(c, { popup: (/** @type {string} */ url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' }); policy.forget();
    const home = (/** @type {string} */ projectId, /** @type {string} */ projectName) => ({ cde: { connectorId: c.id, connectorName: c.name, host: 'x', projectId, projectName, documentId: 'd-1' } });
    const shut = home('l-shut', 'Vanadinprojektet'); const bcf = { format: 'bcf', fileName: 'samma.bcf', size: 7 };
    const shutTable = await table('Zirkonvalvet', ['kryptonit', 'namn'], [['Obsidian 1', 'Kryptonitrum'], ['Obsidian 2', 'Kryptonithall']], Object.assign({ kind: 'file', fileName: 'zirkon.csv' }, shut));
    const shutModel = await model('Zirkonhuset', 'Kryptonitplan'); await datasets.updateMeta(shutModel.id, { source: Object.assign({}, (await datasets.get(shutModel.id)).source, shut) });
    const shutIssues = await table('Zirkonfrågor', ['guid', 'title', 'topic_status'], [['g-9', 'Obsidianspricka', 'Kryptonitläge']], Object.assign({}, bcf, { fileName: 'annan.bcf' }, shut));
    // The comments of an open file of issues, of which only the comments are held back.
    const openIssues = await table('Granfrågor', ['guid', 'title', 'topic_status'], [['g-1', 'Lucka', 'Open']], bcf);
    const shutNotes = await table('Zirkonkommentarer', ['guid', 'topic_guid', 'comment', 'author', 'date'], [['c-1', 'g-1', 'Obsidianskälet', 'Kryptonit', '2026-12-01']], Object.assign({}, bcf, shut));
    const openTable = await table('Granlistan', ['kommun', 'namn'], [['Ale', 'Hall'], ['Borås', 'Rum']], { kind: 'manual' }); const openModel = await model('Granhuset', 'Plan 1');
    const lists = D.require('data/flows'); const flow = lists.blank('Zirkonflödet'); flow.steps = [{ type: 'command', params: { command: 'describe_dataset', args: { dataset: shutTable.id } } }]; const saved = await lists.save(flow);
    // What was asked of the closed ones a moment ago stands in the log.
    for (const d of [shutTable, shutModel]) await outside('describe_dataset', { dataset: d.name });
    set = { c, shutTable, shutModel, shutIssues, shutNotes, openIssues, openTable, openModel, flow: saved }; return set;
  }
  /** The keys that name a dataset, wherever they stand. */
  const REFS = /^(dataset|left|right|from|to|a|b|other|copy|plan|ground|against|measured|drawing|coordination|model|sheet|datasets|with_datasets)$/;
  /** An example's arguments with every dataset they name as another. @param {any} args @param {(key: string, was: string) => string} as */
  function named(args, as) {
    const walk = (/** @type {any} */ x, /** @type {string} */ key) => {
      if (Array.isArray(x)) return x.map((y) => walk(y, key)); if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, k)]));
      if (typeof x !== 'string') return x; if (/^\s*[[{]/.test(x)) { try { return JSON.stringify(walk(JSON.parse(x), key)); } catch (_e) { return x; } }
      return REFS.test(key) ? as(key, x) : x;
    };
    return walk(JSON.parse(JSON.stringify(args)), '');
  }
  /** Runs something with the network as the person who says no has it: only the stubbed server answers. @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
  async function alone(fn) {
    const consent = D.require('platform/consent'); const { require: required } = consent; const wrote = console.error; console.error = () => {};
    consent.require = async (/** @type {string} */ purpose, /** @type {any} */ ...rest) => { if (purpose === 'opencde' || purpose === 'api') return required(purpose, ...rest); throw Object.assign(new Error('no'), { name: 'ConsentError', reason: 'denied' }); };
    try { return await fn(); } finally { consent.require = required; console.error = wrote; }
  }
  const all = Object.values(register.COMMANDS);
  /** What a run of a command said, or that it took too long, which is no answer and is told apart. @param {string} name @param {any} args @param {number} n */
  async function said(name, args, n, more = {}) {
    const stop = new AbortController(); let timer = /** @type {any} */ (null);
    const got = await Promise.race([outside(name, args, n, Object.assign({ signal: stop.signal }, more)), new Promise((ok) => { timer = setTimeout(() => { stop.abort(); ok({ late: name }); }, 15000); })]); clearTimeout(timer); return got;
  }
  /** Where the words stand in an answer. */ const where = (/** @type {any} */ got) => { const text = JSON.stringify(got); const at = text.search(SECRET); return at < 0 ? '' : text.slice(Math.max(0, at - 90), at + 60); };

  test('ai-leaks: no command of the register says a word of what is held back, about open data, with nothing named or with wrong arguments', async (assert) => {
    const s = await ready(); const leaks = /** @type {string[]} */ ([]); const late = /** @type {string[]} */ ([]); let runs = 0; let answered = 0; const ok = new Set();
    await alone(async () => {
      let n = 0;
      for (const cmd of all) {
        const variants = [cmd.example, {}, { dataset: 5, finns_inte: true }];
        // What would take the open ones away is asked of a name that is none.
        if (!/^(delete_dataset|export_package)$/.test(cmd.name)) for (const d of [s.openTable, s.openModel, s.openIssues]) variants.push(named(Object.assign({}, cmd.example, 'dataset' in cmd.parameters.properties ? { dataset: d.name } : {}, cmd.group === 'server' ? { source: s.c.id, project: 'Granprojektet' } : {}), () => d.name));
        for (const args of variants) {
          const got = await said(cmd.name, args, n++); runs++; if (got.late) { late.push(got.late); continue; } if (got.ok) { answered++; ok.add(cmd.name); }
          const at = where(got); if (at) leaks.push(`${cmd.name} ${JSON.stringify(args).slice(0, 80)}: ${at}`);
        }
      }
      // Every check and analysis of its own, and every lookup, of the open model, table and issues.
      for (const d of [s.openModel, s.openTable, s.openIssues]) {
        for (const [kind, list, many] of [['check', 'list_checks', 'checks'], ['analysis', 'list_analyses', 'analyses']]) for (const e of (await outside(list, { dataset: d.id })).result[many]) {
          const got = await said('run_' + kind, { dataset: d.id, [kind]: e.address, arguments: '{}' }, n++); runs++; if (got.late) { late.push(e.address); continue; } if (got.ok) answered++; const at = where(got); if (at) leaks.push(`${e.address} ${d.name}: ${at}`);
        }
      }
      for (const tool of register.MODEL_READS) { const got = await said('query_model', { dataset: s.openModel.id, tool, arguments: '{}' }, n++); runs++; const at = where(got); if (at) leaks.push(`${tool}: ${at}`); }
      const log = await outside('list_ai_log', { limit: 500 }); assert.ok(log.ok && log.result.entries.length > 50, JSON.stringify(log).slice(0, 200)); const at = where(log); if (at) leaks.push('the log: ' + at);
    });
    assert.deepEqual(leaks, []); assert.ok(late.length < 4, 'too late: ' + late.join(', ')); assert.ok(ok.size > 40, `only ${ok.size} commands answered`);
    return `${all.length} commands, ${runs} runs, ${answered} answers${late.length ? ', late: ' + late.join(', ') : ''}`;
  }, 420000);

  test('ai-leaks: a name that is held back and one that is not there have the same answer in every command', async (assert) => {
    const s = await ready(); const apart = /** @type {string[]} */ ([]); let asked = 0; let n = 0; const byHand = { unattended: false }; // as an AI asks: with the person at the app
    await alone(async () => {
      for (const cmd of all) {
        for (const [hit, miss] of [[s.shutTable.name, 'Finnsintevis'], [s.shutModel.name, 'Finnsinte'], [s.shutTable.id, 'ds_finnsinte0000'], [s.shutIssues.name, 'Finnsintealls']]) {
          let refs = 0; const as = (/** @type {string} */ name) => named(cmd.example, () => { refs++; return name; }); const [there, none] = [as(hit), as(miss)]; if (!refs) continue; asked++;
          const [a, b] = [await said(cmd.name, there, n, byHand), await said(cmd.name, none, n, byHand)]; n++; const plain = (/** @type {any} */ got, /** @type {string} */ name) => JSON.stringify(got).split(name).join('#');
          if (plain(a, hit) !== plain(b, miss)) apart.push(`${cmd.name} ${hit}: ${plain(a, hit).slice(0, 160)} / ${plain(b, miss).slice(0, 160)}`);
        }
      }
      // A step that is the person's to take is refused alike, whatever the dataset holds.
      for (const [name, args] of /** @type {Array<[string, (ref: string) => any]>} */ ([['apply_operation', (dataset) => ({ dataset, operation: 'replace_value', params: JSON.stringify({ column: 'topic_status', from: 'Open', to: 'Approved' }) })], ['apply_operation', (dataset) => ({ dataset, operation: 'ifc_apply_table', params: JSON.stringify({ table: dataset }) })],
        ['change_model', (dataset) => ({ dataset, steps: [{ tool: 'set_status', ids: ['x'], status: 'EXISTING' }] })], ['check_flow', (dataset) => ({ steps: JSON.stringify([{ type: 'command', params: { command: 'read_rows', args: { dataset } } }]) })]])) {
        assert.deepEqual(await said(name, args(s.shutIssues.name), 0), await said(name, args('Finnsintealls'), 0), name);
      }
    });
    const steps = (/** @type {string} */ dataset) => ({ name: 'Granflödet', steps: JSON.stringify([{ type: 'command', params: { command: 'read_rows', args: { dataset } } }]) });
    const fine = await outside('create_flow', steps(s.openTable.name)); assert.ok(fine.ok, 'a flow about open data is made: ' + fine.error);
    assert.deepEqual(apart, []); assert.ok(asked > 200, String(asked)); return `${asked} pairs`;
  }, 420000);

  test('ai-leaks: the app\'s own words are given without the name, an open dataset keeps its longer one, and a word that the app uses itself is no name', async (assert) => {
    const s = await ready(); const view = await policy.view(); const none = { files: new Map(), read: new Set() }; const longer = await table('Zirkonvalvet norr', ['a'], [['1']], { kind: 'manual' }); const every = await table('Byggnad', ['a'], [['1']], { cde: Object.assign({}, (await datasets.get(s.shutTable.id)).source.cde) });
    try {
      const v = await policy.view(); const after = (/** @type {any} */ result, name = 'run_check') => policy.after({ view: v, shut: ['dataset'] }, { name }, { ok: true, result }, none); const x = t('aipolicy.name');
      const got = await after({ summary: 'Granhuset mot zirkonvalvet: 3 krockar', notes: ['Vanadinprojektet på servern', 'Zirkonvalvet norr är med', 'En byggnad'], rows: [['Zirkonvalvet']], untried: [{ why: 'unread', reason: 'Zirkonhuset.ifc saknas' }] });
      assert.deepEqual(got.result, { summary: `Granhuset mot ${x}: 3 krockar`, notes: [`${x} på servern`, 'Zirkonvalvet norr är med', 'En byggnad'], rows: [['Zirkonvalvet']], untried: [{ why: 'unread', reason: `${x}.ifc saknas` }] }, 'what the open one holds is its own');
      const same = { summary: 'Granhuset' }; assert.ok((await after(same)).result === same, 'untouched'); assert.equal((await after({ raster: 'Zirkonvalvet' })).error, t('aipolicy.held'));
      const lost = t('commands.err.missing', { what: t('commands.what.dataset'), ref: 'Finnsinte' }); assert.equal((await after({ steps: [{ wrong: [lost] }] })).error, HIDDEN, 'a flow does not tell which name is of nothing');
    } finally { for (const d of [longer, every]) await datasets.remove(d.id); }
    assert.ok(view); return 'ok';
  }, 60000);

  test('ai-leaks: what was read before and is kept in memory counts as read, and nothing is told when what may be read cannot be', async (assert) => {
    const s = await ready(); const v = await policy.view(); const reads = /** @type {Array<[string, () => Promise<any>]>} */ ([['a linked model', () => D.require('data/model-links').meshesOf(s.shutModel.id)], ['a library', async () => (await D.ensure(['bearbeta'], () => D.require('data/type-library'))).typesOf(s.shutModel.id)]]);
    for (const [what, read] of reads) { await read(); const w = policy.watch(v); await read(); await w.end(); assert.ok(w.read.has(s.shutModel.id), what); }
    const list = datasets.list; const wrote = console.error; console.error = () => {};
    try { let calls = 0; datasets.list = async (/** @type {any[]} */ ...a) => { if (a[0] === 'all' && !calls++) throw new Error('Zirkonvalvet: fel'); return list(...a); }; const got = await outside('describe_dataset', { dataset: s.openTable.id }); assert.deepEqual(JSON.parse(JSON.stringify(got)), { ok: false, refused: true, error: HIDDEN }); assert.ok(got.held.includes('Zirkonvalvet'), 'the person is told'); } finally { datasets.list = list; console.error = wrote; }
    return 'ok';
  }, 60000);

  test('ai-leaks: the app\'s own AI in the cloud gets no name in a tool\'s answer, no plan that tells names apart and no picture of a closed collection', async (assert) => {
    const s = await ready(); const providers = D.require('ai/providers'); const cloud = { id: 'pc', name: 'Moln', baseUrl: 'https://ai.example.test', model: 'm', kind: 'openai' }; const real = providers.chat; const sent = /** @type {any[]} */ ([]); let turn = 0; let calls = /** @type {any[]} */ ([]); const usage = { input: 1, output: 1 };
    providers.chat = async (/** @type {any} */ _p, /** @type {any} */ req) => { sent.push(JSON.parse(JSON.stringify(req.messages))); return turn++ % 2 ? { text: 'klart', content: [], toolCalls: [], usage } : { text: '', content: [], toolCalls: calls, usage }; };
    try {
      const agent = D.require('ai/agent'); const kit = { system: 's', tools: [{ name: 'look', description: 'x', parameters: { type: 'object', properties: {} } }], call: async () => ({ notes: ['Ligger intill Zirkonhuset'], n: 1 }) }; calls = [{ id: '1', name: 'look', args: {} }];
      const got = await agent.ask({ provider: cloud, datasetId: s.openModel.id, question: 'x', kit }); assert.ok(!got.steps[0].error && !SECRET.test(JSON.stringify(sent)) && JSON.stringify(sent).includes(t('aipolicy.name')), JSON.stringify(sent));
      let said = ''; const n = sent.length; try { await agent.ask({ provider: cloud, datasetId: s.openModel.id, question: 'x', images: [{ mediaType: 'image/png', data: 'AA==', dataset: s.shutTable.id }] }); } catch (/** @type {any} */ err) { said = err.message; } assert.ok(said.includes('Vanadinprojektet') && sent.length === n, 'the person is told, and nothing is sent: ' + said);
      const plan = async (/** @type {string} */ dataset) => { turn = 0; sent.length = 0; calls = [{ id: '1', name: 'propose_plan', args: { name: 'p', steps: JSON.stringify([{ type: 'command', id: 'a', params: { command: 'apply_operation', args: { dataset, operation: 'replace_value', params: JSON.stringify({ column: 'topic_status', from: 'Open', to: 'Approved' }) } } }]) } }]; await D.require('ai/assistant').run({ provider: cloud, task: 'x', approve: async () => true }); return JSON.stringify(sent[1][sent[1].length - 1]); };
      assert.equal(await plan(s.shutIssues.name), await plan('Finnsintealls'));
    } finally { providers.chat = real; }
    return 'ok';
  }, 60000);

  test('ai-leaks: clean up', async (assert) => {
    if (set) { for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); await D.require('api/connectors').remove(set.c.id).catch(() => {}); }
    for (const m of set ? SAVED : []) for (const x of await D.require(m).list()) if (!kept.get(m).has(x.id)) await D.require(m).remove(x.id).catch(() => {});
    policy.forget(); assert.ok(true); return 'ok';
  }, 120000);
})();
