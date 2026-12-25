// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the server's tools in the AI panel (P-178): the sign-in of their own against a virtual Dataregium, the tools offered and
 * called, a working copy that has gone, Cancel, and the switch and the button of the panel. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('tier.servers');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const secrets = D.require('api/secrets');
  const providers = D.require('ai/providers');
  const CDE = 'dataspatium-asset://tests/ai-server-cde';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const json = (data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
  const EMPTY = { type: 'object', properties: {}, required: [], additionalProperties: false };
  const tool = (name, readOnlyHint) => ({ name, title: name, description: `What ${name} does`, inputSchema: EMPTY, annotations: { readOnlyHint } });
  const TOOLS = [tool('list_models', true), tool('ifc_summary', true), tool('ifc_open', false), tool('ifc_edit', false), tool('ifc_close', false), tool('ifc_propose', false), tool('propose_changes', false), tool('manage_changeset', false), tool('ifc_tree', false)];
  const GONE = 'There is no such working copy of yours: ifc_open makes one, and one expires unused';
  /** What the virtual server was sent. */
  const seen = { authorize: [], token: [], mcp: [], rest: [], revoked: [] };
  let answers = {}; let hold = null; let mcpOff = false;
  function cde(url, init = {}) {
    const path = url.slice(CDE.length).split('?')[0];
    const bearer = String((init.headers && init.headers.Authorization) || '');
    if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, tier: 'experimental', apis: { bcf: '3.0', documents: '1.0' }, extensions: { mcp: mcpOff ? { enabled: false } : { enabled: true, url: CDE + '/mcp', scopes: ['mcp', 'mcp:propose'] } } }));
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/oauth2/auth', oauth2_token_url: CDE + '/oauth2/token', oauth2_revocation_url: CDE + '/oauth2/revoke' }));
    if (path === '/oauth2/revoke') { seen.revoked.push(new URLSearchParams(init.body).get('token')); return Promise.resolve(json({})); }
    if (path === '/oauth2/token') {
      const body = Object.fromEntries(new URLSearchParams(init.body)); seen.token.push(body);
      const mcp = !!body.resource;
      return Promise.resolve(json({ access_token: mcp ? 'mcp-token-1' : 'rest-token-1', refresh_token: mcp ? 'mcp-refresh' : 'rest-refresh', expires_in: 3600 }));
    }
    if (path === '/mcp' && mcpOff) return Promise.resolve(json({ code: 'not_found', message: 'Not Found' }, 404));
    if (path === '/mcp') {
      const body = JSON.parse(init.body); seen.mcp.push({ body, bearer });
      if (bearer !== 'Bearer mcp-token-1') return Promise.resolve(json({ message: 'no' }, 401));
      const reply = (result) => json({ jsonrpc: '2.0', id: body.id, result });
      if (body.method === 'tools/list') return Promise.resolve(reply({ tools: TOOLS }));
      if (hold) return hold.then(() => reply({}));
      const said = answers[body.params.name];
      return Promise.resolve(reply(typeof said === 'string' ? { content: [{ type: 'text', text: said }], isError: true } : { content: [{ type: 'text', text: JSON.stringify(said) }], structuredContent: said }));
    }
    seen.rest.push({ path, bearer });
    return Promise.resolve(json({ message: 'Not Found' }, 404));
  }
  const popup = (url) => { const u = new URL(url); seen.authorize.push(Object.fromEntries(u.searchParams)); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  let connector = null;
  async function ready() {
    if (connector) return D.require('api/mcp');
    await D.ensure(['ai']);
    D.net.virtual('tests/ai-server-cde/', cde);
    connector = (await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.login(connector, { popup, redirectUri: REDIRECT });
    return D.require('api/mcp');
  }

  test('server tools: a sign-in and a token of their own, for the endpoint alone, revoked with the source\'s', async (assert) => {
    const mcp = await ready();
    assert.ok(!mcp.signedIn(connector), 'the source\'s sign-in is not the endpoint\'s');
    await mcp.signIn(connector, { popup, redirectUri: REDIRECT });
    const [first, second] = seen.authorize;
    assert.ok(first.resource === undefined && !/mcp/.test(first.scope), 'the source asks for nothing of the endpoint');
    assert.deepEqual([second.resource, second.scope, second.code_challenge_method], [CDE + '/mcp', 'mcp mcp:propose', 'S256']);
    assert.equal(seen.token[1].resource, CDE + '/mcp');
    assert.deepEqual([secrets.get(connector.id).token, secrets.get(connector.id + ':mcp').token], ['rest-token-1', 'mcp-token-1'], 'kept apart');
    await mcp.tools(connector);
    await opencde.api(connector, '/documents/1.0/x').catch(() => null);
    assert.equal(seen.mcp[0].bearer, 'Bearer mcp-token-1');
    assert.ok(seen.rest.length && seen.rest.every((r) => r.bearer !== 'Bearer mcp-token-1'), 'the endpoint\'s token goes nowhere else');
    assert.ok(!(await connectors.get(connector.id + ':mcp')), 'no source is saved for it');
    assert.ok(!JSON.stringify(D.require('api/cde-log').list ? D.require('api/cde-log').list() : []).includes('mcp-token-1'), 'the log has no token');
    const elsewhere = Object.assign({}, connector, { baseUrl: 'dataspatium-asset://tests-other/ai-server' });
    D.net.virtual('tests-other/', () => Promise.resolve(json({ extensions: { mcp: { enabled: true, url: CDE + '/mcp' } } })));
    assert.equal(await mcp.endpoint(elsewhere), null, 'an endpoint on another server is none');
    D.net.unvirtual('tests-other/');
    await opencde.logout(connector);
    assert.deepEqual(seen.revoked.slice().sort(), ['mcp-refresh', 'rest-refresh'], 'both withdrawn');
    assert.ok(!mcp.signedIn(connector) && !opencde.signedIn(connector));
    await opencde.login(connector, { popup, redirectUri: REDIRECT });
    await mcp.signIn(connector, { popup, redirectUri: REDIRECT });
  }, 20000);

  test('server tools: only reading and a working copy are offered, proposing never, and a lost copy says what to do', async (assert) => {
    const mcp = await ready();
    assert.deepEqual((await mcp.tools(connector)).map((x) => x.name), ['server_list_models', 'server_ifc_summary'], 'a reading tool the server does not call reading is left out');
    assert.deepEqual((await mcp.tools(connector, { copies: true })).map((x) => x.name), ['server_list_models', 'server_ifc_summary', 'server_ifc_open', 'server_ifc_edit', 'server_ifc_close']);
    const calls = seen.mcp.length;
    for (const name of ['server_ifc_propose', 'server_propose_changes', 'ifc_open', 'server_']) assert.ok(/no such tool/.test((await mcp.call(connector, name, {})).error), name);
    assert.equal(seen.mcp.length, calls, 'refused before anything is sent');
    answers = { list_models: { models: [{ document_id: 'd-1' }] }, ifc_edit: GONE, ifc_summary: 'The worker holding the copy ended: the copy is as its worker last wrote it, and an edit since then may be lost; read it again' };
    assert.deepEqual(await mcp.call(connector, 'server_list_models', {}), { models: [{ document_id: 'd-1' }] });
    const gone = await mcp.call(connector, 'server_ifc_edit', { copy_id: 'c-1' });
    assert.ok(gone.error === GONE && /server_ifc_open/.test(gone.next) && gone.person === t('ai.server.copy.gone'), JSON.stringify(gone));
    const lost = await mcp.call(connector, 'server_ifc_summary', { copy_id: 'c-1' });
    assert.ok(/read the copy again/.test(lost.next) && lost.person === t('ai.server.copy.lost'), JSON.stringify(lost));
  }, 20000);

  test('server tools: the loop runs them, marks their answers as data, tells the person of a lost copy, and Cancel ends a slow call', async (assert) => {
    await ready();
    const agent = D.require('ai/agent');
    const aiServer = D.require('ui/bearbeta/ai-server');
    const asked = [];
    const say = (name, input) => ({ type: 'tool_use', name, input });
    let plan = [say('server_ifc_open', { document_id: 'd-1', version_index: null }), say('server_ifc_edit', { copy_id: 'c-1', ops: [{ tool: 'assign_actor', ids: [7], organization: 'Bygg AB', role: 'CONTRACTOR', person: { family_name: 'Testsson' } }] }), say('server_ifc_summary', { copy_id: 'c-1' })];
    let turn = 0;
    D.net.virtual('tests/ai-server-llm/', (url, init) => {
      asked.push(JSON.parse(init.body)); const next = plan[turn++];
      return Promise.resolve(json({ id: 'c', content: next ? [Object.assign({ id: 'c' + turn }, next)] : [{ type: 'text', text: 'Klart.' }], stop_reason: next ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }));
    });
    const provider = await providers.save({ id: 'ai-server-llm', kind: 'anthropic', name: 'Mock', baseUrl: 'dataspatium-asset://tests/ai-server-llm', model: 'claude-test' });
    providers.setKey(provider.id, 'sk-test-server');
    const side = aiServer.create({ connector: () => connector, render() {}, log() {}, file: false });
    try {
      await side.know();
      assert.ok(side.state.offered, 'the server has the endpoint');
      assert.equal(await side.forRun({ changing: true, provider }), null, 'nothing before the person turns it on');
      await side.turn(true);
      answers = { ifc_open: { copy_id: 'c-1' }, ifc_edit: { ok: true, elements: [{ id: 7 }] }, ifc_summary: GONE };
      const out = await agent.ask({ provider, datasetId: 'none', question: 'Hur många väggar?', server: await side.forRun({ changing: false, provider }) });
      assert.equal(out.steps[0].error && /no such tool|unknown/i.test(out.steps[0].error) ? 'refused' : 'ran', 'refused', 'a reading question has no working copy');
      turn = 0; asked.length = 0;
      const kit = await side.forRun({ changing: true, provider }); const sentBefore = seen.mcp.length;
      const approving = await kit.call('server_ifc_edit', { copy_id: 'c-1', ops: [{ tool: 'set_approval', name: 'Etapp 1', ids: [7] }] });
      assert.ok(approving.error === D.require('ai/person-only').SAID && seen.mcp.length === sentBefore, 'approving is the person\'s, on the server\'s copy too');
      const changeset = D.require('ai/write-tools').create('none');
      const run = await agent.ask({ provider, datasetId: 'none', question: 'Ändra', changeset, server: await side.forRun({ changing: true, provider }) });
      const calls = JSON.stringify(seen.mcp); assert.ok(calls.includes('Bygg AB') && !/Testsson|"person"/.test(calls), 'the organisation goes to the server, a person\'s name never (P-1900): ' + calls.slice(-600));
      assert.ok(asked[0].tools.some((x) => x.name === 'server_ifc_edit') && asked[0].tools.some((x) => x.name === 'create_wall'), 'beside the app\'s own');
      assert.ok(/server_ifc_open/.test(JSON.stringify(asked[0].system)), 'the guide goes along');
      assert.ok(/\[data from the server\]/.test(JSON.stringify(asked[1].messages)), 'marked as data');
      assert.deepEqual(run.elements, [], 'the server\'s ids are not the model\'s');
      assert.deepEqual(run.steps.map((x) => x.error), [null, null, t('ai.server.copy.gone')], 'the person is told in words');
      assert.ok(!JSON.stringify(asked[3].messages).includes(t('ai.server.copy.gone')) && /open a new copy/.test(JSON.stringify(asked[3].messages)), 'the AI is told what to do');
      assert.equal(side.state.copies.size, 0, 'the copy that has gone is not offered as a proposal');
      let release = () => {}; hold = new Promise((r) => { release = () => r(null); });
      turn = 0; const abort = new AbortController(); const events = [];
      const slow = agent.ask({ provider, datasetId: 'none', question: 'Ändra', changeset, signal: abort.signal, server: await side.forRun({ changing: true, provider }), onEvent: (ev) => { events.push(ev.type); if (ev.type === 'tool-start') setTimeout(() => { abort.abort(); setTimeout(release, 50); }, 20); } });
      assert.equal((await slow).stopped, 'cancelled');
      assert.ok(events.includes('tool-start') && turn === 1, 'the call was under way, and nothing more was asked');
    } finally { hold = null; await providers.remove(provider.id).catch(() => {}); D.net.unvirtual('tests/ai-server-llm/'); }
  }, 20000);

  test('server tools: the switch of the panel, a copy proposed with the person\'s button, and the local engine only for a local model', async (assert) => {
    const mcp = await ready();
    const aiServer = D.require('ui/bearbeta/ai-server');
    const cloud = { baseUrl: 'https://api.example.org' }; const local = { baseUrl: 'http://127.0.0.1:11434/v1' };
    const now = (provider) => ({ provider, busy: false, defaults: () => ({ title: 'Nya fönster', description: '' }) });
    const side = aiServer.create({ connector: () => connector, render() {}, log() {}, file: false });
    await side.know();
    assert.ok(side.view(now(cloud)).querySelector('[data-ai-server]') && !side.view(now(cloud)).querySelector('[data-ai-server-held]'));
    side.state.copies.set('c-2', 2);
    // A dm-button draws its label when it comes into the page, so the view is read there.
    const drawn = side.view(now(cloud)); document.body.appendChild(drawn);
    try {
      const button = drawn.querySelector('[data-ai-server-propose="c-2"]');
      assert.ok(button && button.textContent.includes('2'), 'the changed copy has its button: ' + drawn.textContent);
    } finally { drawn.remove(); }
    answers = { ifc_propose: { topic_guid: 't-1' } };
    assert.deepEqual(await mcp.propose(connector, { copyId: 'c-2', title: 'Nya fönster' }), { topic_guid: 't-1' });
    assert.deepEqual(seen.mcp[seen.mcp.length - 1].body.params, { name: 'ifc_propose', arguments: { copy_id: 'c-2', title: 'Nya fönster', description: null, ai_model: null } });
    const engine = aiServer.create({ connector: () => ({ id: 'x', name: 'Lokal', baseUrl: 'http://127.0.0.1:8000' }), render() {}, log() {}, file: false });
    Object.assign(engine.state, { offered: true, on: true });
    assert.ok(engine.view(now(cloud)).querySelector('[data-ai-server-held]'), 'the person is told why');
    assert.equal(await engine.forRun({ changing: false, provider: cloud }), null, 'nothing for a model in the cloud');
    assert.ok(!engine.view(now(local)).querySelector('[data-ai-server-held]'));
    const asFile = aiServer.create({ connector: () => connector, render() {}, log() {}, file: true });
    await asFile.know(); await asFile.turn(true);
    assert.equal(asFile.state.on, false, 'not turned on, and no sign-in asked, from a file');
    assert.equal(asFile.view(now(local)).querySelector('[data-ai-server-held]').textContent, t('ai.server.file'));
  }, 20000);

  test('server tools: a server that has them switched off says so in plain words, also when it happens while they are in use (P-712)', async (assert) => {
    const mcp = await ready(); const aiServer = D.require('ui/bearbeta/ai-server');
    const now = { provider: { baseUrl: 'https://api.example.org' }, busy: false, defaults: () => ({ title: '', description: '' }) };
    try {
      assert.ok(await mcp.endpoint(connector) && !(await mcp.off(connector)), 'on to begin with');
      mcpOff = true;
      const got = await mcp.call(connector, 'server_list_models', {});
      assert.equal(got.error, t('ai.server.none'), 'not "not found"');
      assert.ok(await mcp.off(connector), 'the capabilities are read again');
      const side = aiServer.create({ connector: () => connector, render() {}, log() {}, file: false });
      await side.know();
      const line = side.view(now);
      assert.ok(line && line.hasAttribute('data-ai-server-off') && line.textContent === t('ai.server.off', { server: connector.name }), line && line.textContent);
      assert.equal(await side.forRun({ changing: false, provider: now.provider }), null, 'nothing for the AI');
      const none = aiServer.create({ connector: () => null, render() {}, log() {}, file: false });
      await none.know();
      assert.equal(none.view(now), null, 'nothing is said of a model from a file');
    } finally { mcpOff = false; await opencde.capabilities(connector, { force: true }); }
  }, 20000);

  test('server tools: cleanup', async (assert) => {
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id).catch(() => {}); }
    D.net.unvirtual('tests/ai-server-cde/');
    assert.ok(true);
  });
})();
