// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for signing in on this computer's Dataregium from the app opened as a file (P-2983). The server and its window are made up in
 * the page: no request leaves, and the return page's messages are given with the origin and the source each test needs.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('tier.servers');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const consent = D.require('platform/consent');
  const connectors = D.require('api/connectors');
  const secrets = D.require('api/secrets');
  const PORT = 8791; const BASE = `http://127.0.0.1:${PORT}`; const ID = `opencde-127-0-0-1-${PORT}`; const PAGE = BASE + '/return-to-file'; const MANUAL = 'http://127.0.0.1/dataspatium-callback';
  const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await sleep(20); }
  }
  /** A window of the server's: it keeps what the app sends it. */
  function made() {
    const w = /** @type {any} */ ({ closed: false, url: '', got: [], port: null, heard: [], close() { this.closed = true; }, location: { replace(/** @type {string} */ u) { w.url = u; } },
      postMessage(/** @type {any} */ data, /** @type {string} */ to, /** @type {MessagePort[]} */ ports) { w.got.push({ data, to }); w.port = ports && ports[0]; if (w.port) w.port.onmessage = (/** @type {any} */ e) => w.heard.push(e.data); } });
    return w;
  }
  /** A message to the app, as the browser would give it. @param {any} source @param {any} data @param {string} [origin] */
  function say(source, data, origin = BASE) { const ev = new Event('message'); Object.assign(ev, { source, data, origin }); window.dispatchEvent(ev); }
  const hello = (id = 'one') => ({ type: 'dataregium-file-hello', id });
  const callback = (/** @type {string} */ url, id = 'one') => ({ type: 'dataspatium-oauth-callback', url, id });
  const back = (/** @type {string} */ query) => PAGE + '?' + query;
  /** The app as it is opened from a file. @param {(m: any) => Promise<any>} fn */
  async function asFile(fn) {
    await D.ensure(['sources', 'cde']); const m = D.require('api/families/opencde-file-return'); const real = m.protocol; m.protocol = () => 'file:';
    try { return await fn(m); } finally { m.protocol = real; }
  }
  /** What a wait ended in. @param {any} flow */
  const ended = (flow) => flow.answer.then((/** @type {string} */ url) => 'ok ' + url, (/** @type {Error} */ e) => e.message);
  const expected = (/** @type {any} */ more = {}) => Object.assign({ page: PAGE, state: 'made-up-state', issuer: (/** @type {string} */ i) => i === BASE, look: 20 }, more);

  test('file return: only a file, only this computer, and only a server that says it has the page (P-2983)', async (assert) => asFile(async (m) => {
    const caps = (/** @type {any} */ said, url = BASE) => ({ extensions: { file_return: said }, server: { public_url: url } }); const on = { enabled: true, url: '/return-to-file' };
    const at = (/** @type {string} */ baseUrl, /** @type {any} */ c = caps(on)) => m.pageOf({ baseUrl }, c);
    assert.equal(at(BASE), PAGE); assert.equal(at(BASE, caps(on, `http://localhost:${PORT}`)), `http://localhost:${PORT}/return-to-file`, 'the public address is the one registered');
    assert.equal(at(BASE, caps(on, 'https://cde.example.org')), PAGE, 'never on another machine'); assert.equal(at(BASE, caps({ enabled: true, url: 'https://cde.example.org/return-to-file' })), '');
    assert.equal(at(BASE, caps({ enabled: true, url: '//cde.example.org/return-to-file' })).startsWith(BASE), true, 'an address without a scheme is a path here');
    assert.deepEqual([at('https://cde.example.org'), at('http://192.168.0.10:8000'), at('http://127.0.0.1.example.org'), at(BASE, caps({ enabled: false })), at(BASE, caps({ enabled: 'yes', url: '/x' })), at(BASE, caps(undefined)), at(BASE, null)], ['', '', '', '', '', '', '']);
    m.protocol = () => 'https:'; assert.equal(at(BASE), '', 'an app with an address of its own comes back there');
  }));

  test('file return: the port goes to the server\'s page in our own window alone, and the answer is taken once (P-2983)', async (assert) => asFile(async (m) => {
    const win = made(); const other = made(); const flow = m.wait(win, expected({ handover: 5000 })); const done = ended(flow);
    say(win, hello(), 'https://cde.example.org'); say(win, hello(), 'null'); say(win, hello(), `http://127.0.0.1:${PORT + 1}`); say(other, hello()); say(win, { type: 'dataregium-file-hello' }); say(win, 'text');
    assert.deepEqual([win.got.length, other.got.length], [0, 0], 'a wrong origin, a wrong window and a hello without an id get nothing');
    say(win, callback(back('code=made-up&state=made-up-state'))); await sleep(30);
    assert.equal(win.closed, false, 'an answer outside the port is not heard');
    say(win, hello()); assert.deepEqual(win.got, [{ data: { type: 'dataregium-file-here', id: 'one' }, to: BASE }]); assert.ok(win.port);
    say(win, hello('two')); assert.equal(win.got.length, 1, 'one port');
    win.port.postMessage(callback(back('code=wrong&state=made-up-state'), 'two')); win.port.postMessage({ type: 'another', id: 'one' }); await sleep(30); assert.deepEqual(win.heard, [], 'a wrong id is not taken');
    const url = back(`code=made-up&state=made-up-state&iss=${encodeURIComponent(BASE)}`); win.port.postMessage(callback(url)); win.port.postMessage(callback(back('code=second&state=made-up-state')));
    assert.equal(await done, 'ok ' + url); await until(() => win.heard.length, 'the acknowledgement'); await sleep(50); assert.deepEqual(win.heard, [{ type: 'dataspatium-oauth-ack', id: 'one' }], 'the second is not answered');
  }));

  test('file return: another\'s state or issuer, another page, silence, a closed window and Avbryt end the sign-in, and no error holds the code (P-2983)', async (assert) => asFile(async (m) => {
    /** @param {string} url */
    const given = async (url) => { const win = made(); const done = ended(m.wait(win, expected())); say(win, hello()); win.port.postMessage(callback(url)); const said = await done; await sleep(30); assert.deepEqual([win.heard.length, win.closed], [0, true], 'nothing acknowledged: ' + url); assert.ok(!said.includes('made-up'), said); return said; };
    assert.equal(await given(back('code=made-up&state=another')), t('opencde.err.state')); assert.equal(await given(back('code=made-up')), t('opencde.err.state'));
    assert.equal(await given(back('code=made-up&state=made-up-state&iss=https://cde.example.org')), t('opencde.err.state')); assert.equal(await given(BASE + '/elsewhere?code=made-up&state=made-up-state'), t('opencde.err.callback'));
    const quiet = made(); const silent = ended(m.wait(quiet, expected({ handover: 60 }))); await sleep(150); assert.equal(quiet.closed, false, 'no time limit before the hello'); say(quiet, hello()); assert.equal(await silent, t('opencde.err.file.handover')); assert.equal(quiet.closed, true);
    const shut = made(); const left = ended(m.wait(shut, expected())); shut.closed = true; assert.equal(await left, t('opencde.err.closed')); say(shut, hello()); assert.equal(shut.got.length, 0, 'nobody listens any more');
    const win = made(); const flow = m.wait(win, expected()); const stopped = ended(flow); flow.cancel(); assert.equal(await stopped, t('opencde.err.cancelled')); assert.equal(win.closed, true);
  }));

  /**
   * A made-up Dataregium behind fetch, and window.open giving made-up windows.
   * @param {any} said the server's file_return @param {(w: any) => Promise<any>} fn
   */
  const own = (said, fn) => asFile(async () => {
    const key = 'dataspatium.consent'; const override = localStorage.getItem(key); localStorage.setItem(key, 'granted');
    const realFetch = globalThis.fetch; const realOpen = window.open; const before = (await connectors.list()).map((c) => c.id);
    const w = /** @type {any} */ ({ opened: [], blocked: false, sent: [], refuse: false, paths: {
      '/.well-known/dataregium': { server: { version: '0.1.0', public_url: BASE }, tier: 'bim-gis', apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { file_return: said } },
      '/foundation/versions': { versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] },
      '/foundation/1.0/auth': { oauth2_auth_url: BASE + '/oauth2/authorize', oauth2_token_url: BASE + '/oauth2/token', oauth2_dynamic_client_reg_url: BASE + '/foundation/oauth2/reg', oauth2_pkce_required: true },
      '/foundation/oauth2/reg': { client_id: 'made-up-client' }, '/oauth2/token': { access_token: 'made-up-token', refresh_token: 'made-up-refresh', expires_in: 3600 } } });
    globalThis.fetch = /** @type {any} */ (async (/** @type {any} */ input, /** @type {any} */ init) => {
      const url = String(input && input.url ? input.url : input); if (!url.startsWith(BASE)) return realFetch.call(globalThis, input, init);
      const path = new URL(url).pathname; const body = init && init.body ? String(init.body) : ''; if (init && init.method === 'POST') w.sent.push({ path, body });
      const none = path === '/oauth2/token' && body.includes('code=none'); const no = none || (w.refuse && path === '/foundation/oauth2/reg' && body.includes('return-to-file'));
      const data = no ? { error: none ? 'invalid_grant' : 'invalid_redirect_uri' } : w.paths[path];
      return new Response(JSON.stringify(data || {}), { status: no ? 400 : data ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
    });
    window.open = /** @type {any} */ ((/** @type {any} */ url) => { if (w.blocked) return null; const win = made(); win.url = String(url || ''); w.opened.push(win); return win; });
    try { return await fn(w); } finally {
      globalThis.fetch = realFetch; window.open = realOpen; if (override === null) localStorage.removeItem(key); else localStorage.setItem(key, override);
      for (const c of await connectors.list()) if (!before.includes(c.id)) { await secrets.forget(c.id); await connectors.remove(c.id); }
    }
  });
  const registered = (/** @type {any} */ w) => w.sent.filter((/** @type {any} */ x) => x.path === '/foundation/oauth2/reg').map((/** @type {any} */ x) => JSON.parse(x.body).redirect_uris);
  const ON = { enabled: true, url: '/return-to-file' };

  test('file return: from Anslut to signed in without an address to paste, with PKCE and nothing of it in the log (P-2983)', async (assert) => own(ON, async (w) => {
    const local = D.require('api/families/opencde-local'); const opencde = D.require('api/families/opencde'); const { connector } = await local.connect({ port: PORT });
    assert.deepEqual(registered(w), [[MANUAL, PAGE]], 'the app registers both addresses itself'); assert.equal((await connectors.get(ID)).auth.fileReturn, PAGE);
    const lines = /** @type {string[]} */ ([]); const real = D.log; D.log = (/** @type {any[]} */ ...a) => { lines.push(a.map((x) => (x instanceof Error ? x.message : JSON.stringify(x))).join(' ')); };
    try {
      const going = opencde.login(connector); assert.equal(w.opened.length, 1, 'the window opens in the press itself'); const win = w.opened[0];
      await until(() => win.url, 'the sign-in page'); const url = new URL(win.url); const q = url.searchParams; assert.equal(url.pathname, '/oauth2/authorize'); assert.deepEqual([q.get('redirect_uri'), q.get('code_challenge_method'), w.opened.length], [PAGE, 'S256', 1]);
      assert.ok(opencde.popupPending(), 'Avbryt has something to stop'); say(win, hello()); win.port.postMessage(callback(back(`code=made-up-code&state=${q.get('state')}&iss=${encodeURIComponent(BASE)}`))); await going;
      assert.ok(opencde.signedIn(connector) && !opencde.popupPending()); const sent = new URLSearchParams(w.sent.filter((/** @type {any} */ x) => x.path === '/oauth2/token').pop().body);
      assert.deepEqual([sent.get('code'), sent.get('redirect_uri'), sent.get('client_id')], ['made-up-code', PAGE, 'made-up-client']);
      assert.deepEqual(w.sent.filter((/** @type {any} */ x) => x.path === '/oauth2/token').map((/** @type {any} */ x) => new URLSearchParams(x.body).get('code')), ['none', 'made-up-code'], 'one question whether the client is known, which answers 400, and one for the token');
      const b64url = (/** @type {ArrayBuffer} */ b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      assert.equal(b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(sent.get('code_verifier'))))), q.get('code_challenge'));
      const log = D.require('api/cde-log').list(ID); assert.ok(log.some((/** @type {any} */ e) => /token/.test(JSON.stringify(e))), 'the token call is in the log');
      const kept = lines.join('\n') + JSON.stringify(log) + JSON.stringify(await connectors.get(ID));
      for (const secret of ['made-up-code', 'made-up-token', 'made-up-refresh', String(sent.get('code_verifier'))]) assert.ok(!kept.includes(secret), secret);
    } finally { D.log = real; }
  }));

  test('file return: a source from before is registered anew once, one whose client somebody handed out is not, and a refusal leaves the pasted address (P-2983)', async (assert) => own({ enabled: false }, async (w) => {
    const local = D.require('api/families/opencde-local'); const opencde = D.require('api/families/opencde'); const { connector } = await local.connect({ port: PORT });
    assert.deepEqual(registered(w), [[MANUAL]]); assert.equal(await opencde.returnPage(connector), ''); assert.equal(opencde.answersApp(connector), false); assert.equal(opencde.openLoginWindow(connector), null, 'no empty window for a page that is not there');
    const told = await opencde.login(connector, { elsewhere: true }).catch((/** @type {Error} */ e) => e.message); assert.equal(told, t('issues.err.file')); assert.equal(w.opened.length, 0);
    w.paths['/.well-known/dataregium'].extensions.file_return = ON; assert.equal(await opencde.returnPage(connector), PAGE, 'turned on since'); assert.equal(await opencde.returnPage(connector), PAGE); assert.deepEqual(registered(w).slice(1), [[MANUAL, PAGE]], 'once');
    const old = Object.assign({}, connector, { auth: Object.assign({}, connector.auth, { fileReturn: '' }) }); secrets.set(ID, { clientSecret: 'made-up-secret' }); assert.equal(await opencde.returnPage(old), ''); await secrets.forget(ID);
    assert.equal(await opencde.returnPage(opencde.boundTo(old, 'relay', { resource: '', scope: 'x' })), '', 'a client bound to one resource is its source\'s'); assert.equal(registered(w).length, 2);
    w.refuse = true; assert.equal(await opencde.returnPage(old), ''); assert.deepEqual(registered(w).slice(2), [[MANUAL, PAGE], [MANUAL]]); assert.equal((await connectors.get(ID)).auth.clientId, 'made-up-client');
  }));

  test('file return: a source added in the form is registered once, with both addresses, and signs in with that client (P-2983)', async (assert) => own(ON, async (w) => {
    const opencde = D.require('api/families/opencde'); const box = document.createElement('div'); document.body.appendChild(box);
    try {
      const f = D.require('ui/api/family-dialog').form({}, { family: 'opencde', values: { baseUrl: BASE } }); box.appendChild(f.el);
      const go = await until(() => Array.from(box.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === t('families.add')), 'the button'); go.click();
      const connector = await f.done; assert.equal(connector.auth.fileReturn, PAGE); assert.deepEqual(registered(w), [[MANUAL, PAGE]]);
      const going = opencde.login(connector); const win = w.opened[0]; await until(() => win.url, 'the sign-in page'); const q = new URL(win.url).searchParams;
      assert.deepEqual([q.get('redirect_uri'), q.get('client_id')], [PAGE, 'made-up-client']); say(win, hello()); win.port.postMessage(callback(back(`code=made-up-code&state=${q.get('state')}`))); await going;
      assert.ok(opencde.signedIn(connector)); assert.equal(registered(w).length, 1, 'no second client');
    } finally { box.remove(); }
  }));

  test('file return: the source\'s page says what to do: signed in by the page, closed, blocked, and a server without it (P-2983)', async (assert) => own(ON, async (w) => {
    const local = D.require('api/families/opencde-local'); const opencde = D.require('api/families/opencde'); const { connector } = await local.connect({ port: PORT });
    const box = document.createElement('div'); document.body.appendChild(box); const ui = D.require('ui/api/opencde-view').create({ connector, ctx: {}, log() {}, onDataset() {} }); box.appendChild(ui.el); ui.start();
    const press = (/** @type {string} */ sel) => { const b = /** @type {any} */ (box.querySelector(sel)); (b.querySelector('button') || b).click(); }; const errors = () => Array.from(box.querySelectorAll('.dm-error')).map((e) => e.textContent);
    try {
      press('[data-opencde-signin]'); const first = await until(() => w.opened[0] && w.opened[0].url && w.opened[0], 'the window'); first.closed = true;
      await until(() => errors().includes(t('opencde.err.closed')), 'the closed window'); assert.equal(w.opened.length, 1, 'the person broke off, and nothing opens by itself'); assert.ok(!box.textContent.includes(t('opencde.manual.hint')));
      await until(() => !opencde.popupPending(), 'the end'); w.blocked = true; press('[data-opencde-signin]'); await until(() => box.textContent.includes(t('opencde.manual.hint')), 'the field to paste in'); assert.ok(errors().includes(t('opencde.err.popup'))); assert.ok(!box.querySelector('[data-opencde-file-return]'));
      w.blocked = false; w.paths['/.well-known/dataregium'].extensions = {}; press('[data-opencde-signin]'); await until(() => box.querySelector('[data-opencde-file-return]'), 'how the page is turned on'); assert.equal(new URL(w.opened.pop().url).searchParams.get('redirect_uri'), MANUAL, 'as before');
    } finally { opencde.cancelPopup(); box.remove(); }
  }));
})();
