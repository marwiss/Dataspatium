// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the control by the person's own server (api/relay with api/remote, P-2963): against a made-up Dataregium under D.net.virtual.
 * The sign-in of its own and its scope, the question to each connection before it reads anything, the same approval as by the bridge, a
 * break, a restart, a refused token and another tab, an answer sent twice and one too large, and the end by Stop, sign-out and a page that
 * goes away. No network, no account.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('tier.servers');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const remote = D.require('api/remote'); const secrets = D.require('api/secrets'); const datasets = D.require('data/datasets'); const consent = D.require('platform/consent');
  const CDE = 'dataspatium-asset://tests/relay-cde'; const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const json = (/** @type {any} */ data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
  const wait = (/** @type {number} */ ms) => new Promise((r) => { setTimeout(r, ms); });
  async function waitFor(/** @type {() => any} */ fn, /** @type {string} */ what, ms = 10000) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(20); } }

  /** The server: one account, one active tab, commands in memory, each handed out once. */
  const srv = /** @type {any} */ ({});
  function reset() { Object.assign(srv, { on: true, allowed: true, tab: '', tabs: 0, seq: 0, catalog: null, queue: [], items: new Map(), calls: [], down: 0, asked: [], authorize: [], token: [], revoked: [], tokens: new Set(), grant: 'app:serve', refuses: false, loseResults: 0, n: 0 }); }
  reset();
  srv.ask = (/** @type {string} */ name, /** @type {any} */ args, client = { id: 'k1', name: 'Claude' }) => { const id = 'r' + (++srv.seq) + '-' + Math.random().toString(36).slice(2, 8); srv.items.set(id, { id, name, args, client, state: 'queued', posts: 0 }); srv.queue.push(id); return id; };
  srv.done = (/** @type {string} */ id) => { const it = srv.items.get(id); return it && it.state === 'done' ? it : null; };
  srv.restart = () => { srv.tab = ''; srv.catalog = null; srv.queue = []; srv.items = new Map(); };
  async function cde(/** @type {string} */ url, /** @type {any} */ init = {}) {
    const [path, q] = url.slice(CDE.length).split('?'); const params = new URLSearchParams(q || ''); const bearer = String((init.headers && init.headers.Authorization) || '').replace('Bearer ', ''); const method = init.method || 'GET';
    if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium', version: '3.0.0' }, tier: 'experimental', apis: {}, extensions: { app_relay: { enabled: srv.on, url: CDE + '/app/1.0' } } });
    if (path === '/app/1.0/allowed') { srv.asked.push(bearer); return srv.tokens.has(bearer) && bearer.startsWith('rest-') ? json({ allowed: srv.allowed }) : json({ code: 'unauthorized' }, 401); }
    if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }] });
    if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: CDE + '/oauth2/auth', oauth2_token_url: CDE + '/oauth2/token', oauth2_revocation_url: CDE + '/oauth2/revoke' });
    if (path === '/oauth2/revoke') { srv.revoked.push(new URLSearchParams(init.body).get('token')); srv.calls.push({ path }); return json({}); }
    if (path === '/oauth2/token') {
      const body = Object.fromEntries(new URLSearchParams(init.body)); srv.token.push(body);
      if (body.grant_type === 'refresh_token' && srv.refuses) return json({ error: 'invalid_grant' }, 400);
      const app = body.grant_type === 'refresh_token' ? body.refresh_token.startsWith('app') : srv.authorize.at(-1).scope === 'app:serve'; const token = (app ? 'app-' : 'rest-') + (++srv.n); srv.tokens.add(token);
      return json({ access_token: token, refresh_token: app ? 'app-refresh' : 'rest-refresh', expires_in: 3600, scope: app ? srv.grant : 'openid' });
    }
    if (!path.startsWith('/app/1.0/')) return json({ message: 'Not Found' }, 404);
    const body = init.body ? JSON.parse(init.body) : {}; const call = { path: path.slice(8), method, body, tab: body.tab || params.get('tab') || '', bearer }; srv.calls.push(call);
    if (srv.down) { srv.down--; return json({ message: 'down' }, 502); }
    if (!srv.tokens.has(bearer)) return json({ code: 'unauthorized' }, 401);
    if (!bearer.startsWith('app-') || !srv.allowed) return json({ code: 'forbidden', message: 'Forbidden' }, 403);
    if (call.path === '/commands/catalog' && method === 'DELETE') { if (srv.tab === call.tab) srv.tab = ''; return json({}); }
    if (call.path === '/commands/catalog') { if (srv.tab && srv.tab !== call.tab && !body.take_over) return json({ code: 'other_tab' }, 409); if (srv.tab !== call.tab || !srv.tab) srv.tab = 'flik-' + (++srv.tabs); srv.catalog = body.commands; return json({ tab: srv.tab }); }
    if (!srv.tab) return json({ code: 'not_found' }, 404);
    if (call.tab !== srv.tab) return json({ code: 'other_tab' }, 409);
    if (call.path === '/commands/next') { const id = srv.queue.shift(); if (!id) { await wait(30); return json({}); } const it = srv.items.get(id); it.state = 'running'; return json({ id, name: it.name, args: it.args, client: it.client }); }
    const m = /^\/commands\/([^/]+)(\/result)?$/.exec(call.path); const it = m && srv.items.get(decodeURIComponent(m[1])); if (!it) return json({ code: 'not_found' }, 404);
    if (m[2]) { it.posts++; if (it.state !== 'done') Object.assign(it, { state: 'done', ok: body.ok, result: body.result, error: body.error, size: JSON.stringify(body.result || '').length }); if (srv.loseResults) { srv.loseResults--; return json({}, 502); } return json({ id: it.id, state: 'done' }); }
    return json({ id: it.id, state: it.state });
  }
  const popup = (/** @type {string} */ url) => { const u = new URL(url); srv.authorize.push(Object.fromEntries(u.searchParams)); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const how = { popup, redirectUri: REDIRECT };
  const polls = () => srv.calls.filter((/** @type {any} */ c) => c.path === '/commands/next').length;

  /** @type {any} */ let connector = null; /** @type {any} */ let relay = null; /** @type {any} */ let opencde = null;
  /** Everything as it is with a person signed in to the source and the control off. */
  async function fresh() {
    await D.ensure(['relay', 'flows']); relay = D.require('api/relay'); opencde = D.require('api/families/opencde');
    relay.tuning.pauses = [30, 60, 120]; relay.tuning.last = 1500;
    if (connector) { await remote.setOn(false); await opencde.logout(connector); } reset(); D.net.virtual('tests/relay-cde/', cde);
    if (!connector) connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.login(connector, how);
  }
  /** What the person is asked, and answers. */
  function person(answers = {}) {
    const said = { connect: /** @type {any[]} */ ([]), approve: /** @type {any[]} */ ([]), ended: /** @type {string[]} */ ([]) };
    remote.setAsker(Object.assign({ confirm: async () => true, connect: async (/** @type {any} */ w) => { said.connect.push([w.name, w.server]); return true; }, approve: async (/** @type {any} */ cmd, /** @type {any} */ _a, /** @type {any} */ o) => { said.approve.push([cmd.name, o.source, o.client.name, o.server]); return true; }, ended: (/** @type {string} */ x) => said.ended.push(x), log() {} }, answers));
    return said;
  }
  async function on(options = {}) { if (!relay.signedIn(connector)) await relay.signIn(connector, how); await remote.setOn(true, { asked: true, via: relay.transport(connector, Object.assign({ root: await relay.endpoint(connector) }, options)) }); }
  const connected = () => waitFor(() => remote.status().connected, 'connected');
  const done = async () => { await remote.setOn(false); remote.setAsker(null); };
  const table = (/** @type {string} */ name, rows = [['Ale', 10], ['Borås', 3]]) => datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows });

  test('relay: a sign-in of its own with only its scope, a server that says nothing of it has none, and it is off at the start', async (assert) => {
    await fresh();
    assert.deepEqual([remote.status().on, relay.signedIn(connector), await relay.offered(connector)], [false, false, true]);
    assert.deepEqual(srv.asked, ['rest-1'], 'with the ordinary token'); srv.allowed = false; assert.equal(await relay.offered(connector), false, 'not for this person'); srv.allowed = true;
    const caps = opencde.capabilities; const says = (/** @type {any} */ x) => { opencde.capabilities = async () => ({ extensions: { app_relay: x } }); return relay.endpoint(connector); };
    try { assert.deepEqual([await says({ enabled: true, url: CDE + '/app/1.0/?x=1' }), await says({ enabled: true, url: 'https://evil.example/app/1.0' }), await says({ enabled: true, url: 'dataspatium-asset://other/app/1.0' }), await says({ enabled: false, url: CDE + '/app/1.0' }), await says({ enabled: true }), await says(undefined)], [CDE + '/app/1.0', '', '', '', '', '']); } finally { opencde.capabilities = caps; }
    assert.ok(!/app/.test(srv.authorize[0].scope), 'the ordinary sign-in asks for nothing more: ' + srv.authorize[0].scope);
    await relay.signIn(connector, how); const [, own] = srv.authorize;
    assert.deepEqual([own.scope, own.resource, own.code_challenge_method], ['app:serve', undefined, 'S256']);
    assert.deepEqual([secrets.get(connector.id).token, secrets.get(connector.id + ':relay').token], ['rest-1', 'app-2'], 'kept apart');
    srv.grant = 'openid'; await opencde.logout(relay.client(connector));
    let err = null; try { await relay.signIn(connector, how); } catch (e) { err = e; }
    assert.ok(err && err.reason === 'refused' && !relay.signedIn(connector), 'a sign-in without the scope is none');
    person(); await remote.setOn(true, { asked: true, via: relay.transport(connector, { root: CDE + '/app/1.0' }) }); await waitFor(() => !remote.status().on, 'off without a sign-in');
    assert.deepEqual([remote.status().reason, srv.calls.filter((/** @type {any} */ c) => c.path !== '/oauth2/revoke').length], ['signin', 0], 'nothing sent');
    await done(); return 'ok';
  }, 30000);

  test('relay: each connection is asked about once before it reads anything, a no reads nothing, and a change is approved as by the bridge', async (assert) => {
    await fresh(); const meta = await table('Reläprov'); const said = person({}); const rows = { dataset: meta.id, columns: ['kommun'], filters: null, order_by: 'kommun', descending: null, limit: null, offset: null };
    try {
      await on(); await connected(); assert.ok(srv.catalog.length > 20 && remote.status().way === 'relay' && remote.status().name === connector.name);
      const one = srv.ask('read_rows', rows); const r1 = await waitFor(() => srv.done(one), 'the rows'); assert.deepEqual(r1.result.rows, [['Ale'], ['Borås']], r1.error);
      assert.deepEqual(said.connect, [['Claude', connector.name]], 'asked before reading');
      const two = srv.ask('list_datasets', {}); await waitFor(() => srv.done(two), 'the second'); assert.equal(said.connect.length, 1, 'once for the connection');
      assert.deepEqual(remote.status().clients, ['Claude']);
      const change = srv.ask('apply_operation', { dataset: meta.id, operation: 'rename_column', params: JSON.stringify({ column: 'antal', name: 'n' }) }); assert.ok((await waitFor(() => srv.done(change), 'the change')).ok);
      assert.deepEqual(said.approve, [['apply_operation', 'relay', 'Claude', connector.name]]);
      const log = (await D.require('data/ai-log').list()).entries.find((/** @type {any} */ e) => e.command === 'apply_operation'); assert.deepEqual([log.by.way, log.by.name], ['relay', 'Claude']);
      const approval = srv.ask('model.set_approval', { dataset: meta.id, name: 'E', status: 'Approved', ids: [1] }); assert.equal((await waitFor(() => srv.done(approval), 'the approval')).error, t('commands.err.person')); assert.equal(said.approve.length, 1, 'never asked: only the person approves');
      // Another connection of the same name is another; its no holds and nothing is read.
      const no = person({ connect: async () => { no.connect.push(1); return false; } }); const other = { id: 'k2', name: 'Claude' };
      for (let i = 0; i < 2; i++) { const id = srv.ask('read_rows', rows, other); const r = await waitFor(() => srv.done(id), 'the refusal'); assert.deepEqual([r.ok, r.result, r.error], [false, null, t('relay.err.no')]); }
      assert.equal(no.connect.length, 1, 'asked once');
      // Without an id nobody can be told from another: asked every time.
      const nameless = person(); for (let i = 0; i < 2; i++) { const id = srv.ask('list_datasets', {}, { id: '', name: '' }); await waitFor(() => srv.done(id), 'answered'); } assert.deepEqual(nameless.connect, [[t('relay.client.unknown'), connector.name], [t('relay.client.unknown'), connector.name]]);
      await remote.setOn(false); const again = person(); await on(); await connected(); const id = srv.ask('list_datasets', {}); await waitFor(() => srv.done(id), 'after off and on'); assert.equal(again.connect.length, 1, 'a new session asks anew');
      assert.ok(srv.calls.every((/** @type {any} */ c) => !c.bearer || c.bearer.startsWith('app-')), 'the source\'s own token never goes to the relay');
      assert.ok(!JSON.stringify(D.require('api/cde-log').list ? D.require('api/cde-log').list() : []).includes('Borås'), 'no answer in the log of the server\'s calls');
    } finally { await done(); await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);

  test('relay: what no AI may read has the answer of a name of nothing, and no word of it reaches the server', async (assert) => {
    await fresh(); const open = await table('Granlistan'); const shut = await table('Zirkonvalvet', [['Obsidian', 1]]); const said = person({}); const SECRET = /Zirkon|Obsidian|Vanadin/i;
    // Its source is gone, so nobody can say that an AI may read it.
    await datasets.updateMeta(shut.id, { source: { cde: { connectorId: 'borta', connectorName: 'Borta', host: 'x', projectId: 'v', projectName: 'Vanadinprojektet', documentId: 'd' } } }); await datasets.flushSaves();
    try {
      await on(); await connected(); const ask = async (/** @type {string} */ name, /** @type {any} */ args) => { const id = srv.ask(name, args); const r = await waitFor(() => srv.done(id), name); return { ok: r.ok, result: r.result, error: r.error }; };
      const list = await ask('list_datasets', {}); assert.ok(list.ok && list.result.datasets.some((/** @type {any} */ d) => d.name === 'Granlistan') && list.result.withheld, JSON.stringify(list).slice(0, 300)); const rows = await ask('read_rows', { dataset: 'Granlistan', columns: ['kommun'], order_by: 'kommun' }); assert.deepEqual(rows.result.rows, [['Ale'], ['Borås']]);
      for (const [name, args] of /** @type {any[]} */ ([['read_rows', {}], ['describe_dataset', {}], ['run_sql', { sql: 'select * from data' }], ['render_map', {}], ['export_dataset', { format: 'csv' }], ['apply_operation', { operation: 'rename_column', params: JSON.stringify({ column: 'antal', name: 'n' }) }]])) {
        const [held, none] = [await ask(name, Object.assign({}, args, { dataset: shut.name })), await ask(name, Object.assign({}, args, { dataset: 'Finnsinte' }))]; assert.ok(!held.ok && !held.result && held.error, name); assert.deepEqual(held, none, name);
      }
      assert.deepEqual(said.approve, [], 'the person is not asked about it'); const log = await ask('list_ai_log', { limit: 50 }); assert.ok(log.ok && log.result.entries.length > 5, log.error);
      const heard = JSON.stringify(srv.calls.map((/** @type {any} */ c) => [c.path, c.body])); const at = heard.search(SECRET); assert.ok(at < 0, 'the server heard: ' + heard.slice(Math.max(0, at - 100), at + 60));
    } finally { await done(); for (const d of [open, shut]) await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('relay: a break, a restarted server and a lost token are waited out, and nothing runs twice', async (assert) => {
    await fresh(); person(); const commands = D.require('data/commands'); const was = commands.run; let runs = 0; commands.run = (/** @type {any[]} */ ...a) => { runs++; return was.apply(commands, a); };
    const aways = /** @type {boolean[]} */ ([]); const leave = remote.subscribe((/** @type {any} */ s) => { if (aways.at(-1) !== s.away) aways.push(s.away); });
    try {
      await on(); await connected();
      srv.down = 3; await waitFor(() => remote.status().away, 'the break said'); await waitFor(() => !remote.status().away && remote.status().on, 'back'); assert.deepEqual(aways, [false, true, false]);
      // The answer arrives but the server's word for it is lost: it is sent again, and the command is not run again.
      srv.loseResults = 2; const id = srv.ask('list_datasets', {}); await waitFor(() => srv.items.get(id).posts === 3, 'sent again'); assert.equal(runs, 1);
      // The same command handed out once more: the answer it had, not another run.
      srv.queue.push(id); await waitFor(() => srv.items.get(id).posts === 4, 'answered from memory'); assert.equal(runs, 1, 'not run twice');
      // The same id with something else in it is not run, nor answered with the old.
      Object.assign(srv.items.get(id), { args: { other: 1 }, state: 'queued' }); srv.queue.push(id); await waitFor(() => !srv.queue.length, 'taken'); await wait(200); assert.deepEqual([runs, srv.items.get(id).posts], [1, 4]);
      // Restarted: the tab is made known again without taking over anybody's place.
      const tab = srv.tab; srv.restart(); await waitFor(() => srv.tab && srv.tab !== tab, 'known again'); assert.ok(!srv.calls.filter((/** @type {any} */ c) => c.path === '/commands/catalog').some((/** @type {any} */ c) => c.body.take_over));
      const after = srv.ask('list_datasets', {}); assert.ok((await waitFor(() => srv.done(after), 'after the restart')).ok); assert.equal(runs, 2);
      // A command that the server forgot while it ran: the answer is dropped, and the app goes on.
      commands.run = async (/** @type {any[]} */ ...a) => { srv.items.clear(); commands.run = was; return was.apply(commands, a); }; srv.ask('list_datasets', {}); await waitFor(() => !srv.items.size, 'forgotten'); const next = srv.ask('list_datasets', {}); assert.ok((await waitFor(() => srv.done(next), 'goes on')).ok);
      // The token is not known any more: renewed once, and then the person is told.
      srv.tokens.clear(); const later = srv.ask('list_datasets', {}); assert.ok((await waitFor(() => srv.done(later), 'with a new token')).ok);
      srv.tokens.clear(); srv.refuses = true; await waitFor(() => !remote.status().on, 'off'); assert.deepEqual([remote.status().reason, relay.signedIn(connector), opencde.signedIn(connector)], ['signin', false, true]);
      const n = srv.calls.length; await wait(400); assert.equal(srv.calls.length, n, 'nothing more is asked');
    } finally { commands.run = was; leave(); await done(); }
    return 'ok';
  }, 60000);

  test('relay: another tab is not pushed away without a choice, and the one that loses its place stops', async (assert) => {
    await fresh(); const said = person();
    try {
      srv.tab = 'den-andra'; await on(); await waitFor(() => !remote.status().on, 'refused'); assert.deepEqual([remote.status().reason, srv.tab, polls()], ['other', 'den-andra', 0]); assert.ok(said.ended[0].includes(t('relay.err.other')), said.ended[0]);
      await on({ takeOver: true }); await connected(); assert.ok(srv.tab.startsWith('flik-'), 'taken over by choice');
      srv.tab = 'den-tredje'; await waitFor(() => !remote.status().on, 'stopped'); await wait(200); assert.deepEqual([remote.status().reason, srv.tab], ['other', 'den-tredje'], 'it does not take the place back');
      // An account the server does not let in, or no longer does.
      srv.tab = ''; srv.allowed = false; await on(); await waitFor(() => !remote.status().on, 'not let in'); assert.deepEqual([remote.status().reason, remote.relayText(remote.status())], ['refused', t('relay.state.refused', { server: connector.name })]);
    } finally { await done(); }
    return 'ok';
  }, 30000);

  test('relay: Stop, sign-out and a page that goes away end it on the server, and what was under way is told', async (assert) => {
    await fresh(); person(); const bye = () => srv.calls.filter((/** @type {any} */ c) => c.method === 'DELETE').length;
    try {
      const steps = JSON.stringify([{ type: 'repeat', id: 'u', params: { until: 'round >= 500', wait_seconds: 1, max_rounds: 500 }, steps: [{ type: 'command', params: { command: 'list_datasets', args: {} } }] }]);
      await on(); await connected(); const id = srv.ask('run_plan', { name: 'Lång', steps }); await waitFor(() => srv.items.get(id).state === 'running' && remote.status().running, 'running'); await wait(300);
      D.require('data/ai-log').stop(); const told = await waitFor(() => srv.done(id), 'told'); assert.ok(!told.ok && told.error.includes(t('remote.stopped.person')), told.error); await waitFor(() => !srv.tab, 'ended on the server'); assert.equal(bye(), 1);
      // Off and on at once: this tab is not in its own way.
      await on(); await connected(); await remote.setOn(false); await on(); await connected(); await remote.setOn(false); await waitFor(() => !srv.tab, 'ended');
      await on(); await connected(); const n = bye(); await opencde.logout(connector); assert.deepEqual([remote.status().on, remote.status().reason, srv.tab, bye() - n], [false, 'signin', '', 1]); assert.deepEqual(srv.revoked.sort(), ['app-refresh', 'rest-refresh']);
      const order = srv.calls.map((/** @type {any} */ c) => c.method || c.path); assert.ok(order.lastIndexOf('DELETE') < order.indexOf('/oauth2/revoke'), 'ended while the token still held'); assert.ok(!relay.signedIn(connector));
      // Somebody signs in anew, perhaps another person: the control of before does not go on.
      await opencde.login(connector, how); await on(); await connected(); await opencde.login(connector, how); assert.deepEqual([remote.status().on, srv.tab, relay.signedIn(connector)], [false, '', false]);
      await on(); await connected(); dispatchEvent(new Event('pagehide')); await waitFor(() => !srv.tab, 'the page left'); assert.deepEqual([remote.status().on, remote.status().reason], [false, 'closed']);
    } finally { await done(); }
    return 'ok';
  }, 60000);

  test('relay: an answer that is too large is cut and says so, and a picture that is too large is said', async (assert) => {
    await fresh(); person();
    const big = relay.fitted({ columns: ['a'], rows: Array.from({ length: 20000 }, (_x, i) => [i, 'text ' + i]), total: 20000 }); assert.ok(JSON.stringify(big).length <= 150000 && big.rows.length > 1000 && big.cut.given === big.rows.length && big.cut.of === 20000 && big.total === 20000, JSON.stringify(big.cut));
    const text = relay.fitted({ text: 'å"\\'.repeat(100000) }); assert.ok(JSON.stringify(text).length <= 150000 && text.cut.of > 300000 && text.text.length > 1000, JSON.stringify(text.cut)); assert.deepEqual(relay.fitted({ a: 1 }), { a: 1 });
    const picture = (/** @type {number} */ n) => relay.answerOf({ ok: true, result: { image: { mime_type: 'image/png', base64: 'A'.repeat(n) }, note: 'x' } }); assert.equal(picture(1e6).result.image.base64.length, 1e6); assert.deepEqual([picture(1e6 + 4).ok, picture(1e6 + 4).error], [false, t('relay.err.picture')]);
    const meta = await table('Stor', Array.from({ length: 5000 }, (_x, i) => ['En lång text som tar plats i svaret, rad ' + i, i]));
    try {
      await on(); await connected(); const id = srv.ask('read_rows', { dataset: meta.id, columns: null, filters: null, order_by: null, descending: null, limit: 5000, offset: null }); const r = await waitFor(() => srv.done(id), 'the large answer'); assert.ok(r.ok && r.size <= 150000, r.error + ' ' + r.size);
    } finally { await done(); await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);

  test('relay: without the person\'s yes to the internet question nothing is sent, and a yes that is not kept is asked once', async (assert) => {
    await fresh(); person(); await relay.signIn(connector, how); const kept = localStorage.getItem('dataspatium.consent'); localStorage.removeItem('dataspatium.consent'); const had = await consent.state('opencde'); await consent.set('opencde', null); let asked = 0; let yes = false;
    consent.setAsker(async () => { asked++; return { allow: yes, remember: false }; });
    try {
      // The dialog looks for a server only where the person has said yes to it for good.
      const looked = srv.asked.length; const part = D.require('ui/settings/relay'); part.again(); part.part({}, () => {}, () => {}); await wait(200); assert.deepEqual([asked, srv.asked.length], [0, looked]);
      const n = srv.calls.length; await on(); await waitFor(() => !remote.status().on, 'off after a no'); assert.deepEqual([remote.status().reason, asked, srv.calls.length], ['denied', 1, n]);
      yes = true; await on(); await connected(); const id = srv.ask('list_datasets', {}); await waitFor(() => srv.done(id), 'answered'); assert.equal(asked, 2, 'one yes for the whole session');
    } finally { await done(); consent.setAsker(null); await consent.set('opencde', had); if (kept !== null) localStorage.setItem('dataspatium.consent', kept); }
    return 'ok';
  }, 30000);

  test('relay: the dialog and the settings show it only when a server has it, with where the answers go, on a tablet and a phone', async (assert) => {
    await fresh(); person(); const ctx = { shell: { log() {} } }; await D.ensure(['chat']); const part = D.require('ui/settings/relay'); const chat = D.require('ui/settings/chat'); const body = () => /** @type {any} */ (document.querySelector('[data-chat]'));
    const close = async () => { for (const d of document.querySelectorAll('dialog.dm-dialog')) { /** @type {any} */ (d).close(); } await wait(50); };
    const press = async (/** @type {string} */ name, last = true) => { const d = await waitFor(() => document.querySelector(`dialog[open][data-careful="${name}"]`), name); /** @type {any} */ (d.querySelector(`.dm-dialog-actions dm-button:${last ? 'last' : 'first'}-child button`)).click(); return d; };
    try {
      srv.allowed = false; part.again(); await part.look(); assert.equal(part.part(ctx, () => {}, () => {}), null, 'no server has it for this person');
      srv.allowed = true; part.again(); await part.look(); const el = part.part(ctx, () => {}, (/** @type {any} */ e) => { throw e; }); assert.ok(el.querySelector('[data-relay-on]') && el.textContent.includes(t('relay.what')));
      // A no signs in to nothing; the question says where what is read goes.
      const no = part.turnOn(ctx, connector, { signIn: how }); const q = await waitFor(() => document.querySelector('dialog[open][data-careful="relay.on"]'), 'the question'); assert.ok(/Anthropic/.test(q.textContent) && q.textContent.includes(opencde.hostOf(CDE))); await press('relay.on', false); assert.deepEqual([await no, srv.authorize.length, remote.status().on], [false, 1, false]);
      // The sign-in window opens in the press itself, or Firefox blocks it.
      const own = [opencde.openLoginWindow, opencde.login]; let opened = 0; opencde.openLoginWindow = () => { opened++; return null; }; opencde.login = async () => { throw new Error('stopped here'); };
      try { const real = part.turnOn(ctx, connector).catch((/** @type {any} */ e) => e.message); const box = await waitFor(() => document.querySelector('dialog[open][data-careful="relay.on"]'), 'the question again'); assert.equal(opened, 0, 'no window over the question'); box.querySelector('.dm-dialog-actions dm-button:last-child button').click(); assert.equal(opened, 1, 'before anything is awaited'); assert.equal(await real, 'stopped here'); } finally { [opencde.openLoginWindow, opencde.login] = own; }
      const going = part.turnOn(ctx, connector, { signIn: how }); await press('relay.on'); assert.equal(await going, true); await connected(); assert.equal(srv.authorize.length, 2);
      const shown = chat.open(ctx); await waitFor(() => body() && body().querySelector('[data-relay="on"]'), 'the state in the dialog'); assert.equal(body().querySelector('[data-relay-state]').textContent, t('relay.state.connected', { server: connector.name, n: 0 })); assert.ok(!body().querySelector('[data-chat-link]'), 'not how the bridge is started');
      assert.ok(body().scrollWidth <= body().clientWidth + 1, 'no sideways scrolling');
      srv.down = 2; await waitFor(() => body().querySelector('[data-relay-state="away"]'), 'the break in the dialog'); await waitFor(() => body().querySelector('[data-relay-state="connected"]'), 'and back');
      const box = body().querySelector('[data-relay-off]').getBoundingClientRect(); if (matchMedia('(pointer: coarse)').matches) assert.ok(box.height >= 44, 'room for a finger: ' + box.height);
      body().querySelector('[data-relay-off] button').click(); await waitFor(() => !remote.status().on && !srv.tab, 'off by the button'); await close(); await shown;
      // The question to a connection: names are text, and it goes away with the command.
      const stop = new AbortController(); const ask = part.askClient({ name: '<b>X</b>', server: 'S', signal: stop.signal }); const d = await waitFor(() => document.querySelector('[data-relay-client]'), 'the question'); assert.ok(d.textContent.includes('<b>X</b>') && !d.querySelector('b')); stop.abort(); assert.equal(await ask, false);
      srv.tab = 'den-andra'; await on(); await waitFor(() => !remote.status().on, 'elsewhere'); await part.look(); const move = part.part(ctx, () => {}, () => {}); assert.ok(move.textContent.includes(t('relay.state.other', { server: connector.name }))); assert.equal(move.querySelector('[data-relay-on]').label || move.querySelector('[data-relay-on]').getAttribute('label'), t('relay.move.yes'));
    } finally { await close(); await done(); await opencde.logout(connector); await D.require('api/connectors').remove(connector.id); connector = null; }
    return 'ok';
  }, 60000);
})();
