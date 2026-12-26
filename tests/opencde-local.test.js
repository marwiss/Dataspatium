// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a Dataregium on the person's own computer (P-2110): one press and one yes from the form in Inhämta to the sign-in, nothing
 * before the press, and what is missing said when the server, the browser or the page's origin stands in the way. The server is made up
 * in the page: every call to 127.0.0.1 is answered here, and none leaves.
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
  const PORT = 8790; const BASE = `http://127.0.0.1:${PORT}`; const ID = `opencde-127-0-0-1-${PORT}`;
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  const answersOf = () => ({
    '/.well-known/dataregium': { server: { name: 'Dataregium', version: '0.1.0', public_url: BASE }, tier: 'bim-gis', apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: {} },
    '/foundation/versions': { versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] },
    '/foundation/1.0/auth': { oauth2_auth_url: BASE + '/oauth2/authorize', oauth2_token_url: BASE + '/oauth2/token', oauth2_dynamic_client_reg_url: BASE + '/foundation/oauth2/reg', oauth2_pkce_required: true },
    '/foundation/oauth2/reg': { client_id: 'made-up-local-client' },
  });
  /**
   * The made-up server and a browser that has answered nothing. `mode`: 'up', 'down' (nothing listens, or the browser stops the call) or
   * 'closed' (it answers, but not to this page: only a request without CORS gets through). `paths` is what it answers.
   * @param {(world: any) => Promise<any>} fn
   */
  async function own(fn) {
    const key = 'dataspatium.consent'; const override = localStorage.getItem(key); localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('opencde'); await consent.set('opencde', null);
    const realFetch = globalThis.fetch; const realOpen = window.open; const before = (await connectors.list()).map((c) => c.id);
    const world = /** @type {any} */ ({ mode: 'up', status: {}, allow: true, asked: /** @type {string[]} */ ([]), calls: /** @type {any[]} */ ([]), opened: /** @type {string[]} */ ([]), paths: /** @type {any} */ (answersOf()) });
    globalThis.fetch = /** @type {any} */ (async function (/** @type {any} */ input, /** @type {any} */ init) {
      const url = String(input && input.url ? input.url : input);
      if (!/^http:\/\/(127\.0\.0\.1|localhost):87\d\d\//.test(url)) return realFetch.call(globalThis, input, init);
      const path = new URL(url).pathname; const opaque = !!init && init.mode === 'no-cors';
      world.calls.push({ url, path, method: (init && init.method) || 'GET', body: init && init.body, opaque });
      if (world.mode === 'down' || (world.mode === 'closed' && !opaque)) throw new TypeError('Failed to fetch');
      const data = world.paths[path];
      return new Response(typeof data === 'string' ? data : JSON.stringify(data || { message: 'Not Found' }), { status: data ? (world.status[path] || 200) : 404, headers: { 'Content-Type': 'application/json' } });
    });
    window.open = /** @type {any} */ ((/** @type {any} */ url) => { world.opened.push(String(url || '')); return null; });
    const asker = async (/** @type {any} */ purpose, /** @type {any} */ info) => { world.asked.push(`${purpose} ${info.host}`); return { allow: world.allow, remember: false }; };
    world.ask = () => consent.setAsker(asker); world.ask();
    try { return await fn(world); } finally {
      consent.setAsker(null); globalThis.fetch = realFetch; window.open = realOpen;
      for (const c of await connectors.list()) if (!before.includes(c.id)) { await secrets.forget(c.id); await connectors.remove(c.id); }
      await consent.set('opencde', prior === 'granted' || prior === 'denied' ? prior : null);
      if (override !== null) localStorage.setItem(key, override);
    }
  }
  /** The browser's own answer about the loopback while `fn` runs. @param {any} state @param {() => Promise<any>} fn */
  async function permitted(state, fn) {
    const real = Object.getOwnPropertyDescriptor(navigator, 'permissions'); const names = /** @type {string[]} */ ([]);
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async (/** @type {any} */ q) => { names.push(q.name); if (!state) throw new TypeError('unknown name'); return { state }; } } });
    try { await fn(); return names; } finally { if (real) Object.defineProperty(navigator, 'permissions', real); else delete (/** @type {any} */ (navigator)).permissions; }
  }
  const press = (/** @type {any} */ root, /** @type {string} */ sel) => { const b = root.querySelector(sel); (b.querySelector('button') || b).click(); };

  test('opencde local: one press and one yes find the server on this computer, register the app, add the source and begin the sign-in (P-2110)', async (assert) => {
    await D.ensure(['sources']); const local = D.require('api/families/opencde-local'); const dialog = D.require('ui/api/family-dialog'); const box = document.createElement('div'); document.body.appendChild(box);
    try {
      await own(async (w) => {
        const f = dialog.form({}, { family: 'opencde', values: { baseUrl: BASE } }); box.appendChild(f.el);
        const card = f.el.querySelector('[data-local-server]'); assert.ok(card, 'the card stands in the form');
        await wait(50); assert.equal(w.calls.length, 0, 'nothing is asked before the press'); assert.equal(w.asked.length, 0);
        assert.equal(/** @type {any} */ (card.querySelector('[data-local-port]')).value, String(PORT), 'the port of the link that opened the form');
        // The source's page opens as Inhämta opens it, and takes the sign-in it was offered.
        f.done.then((/** @type {any} */ c) => { const ui = D.require('ui/api/opencde-view').create({ connector: c, ctx: {}, log() {}, onDataset() {} }); box.appendChild(ui.el); ui.start(); });
        press(card, '[data-local-connect]');
        await until(() => box.querySelector('[data-opencde-local]') && w.opened.length, 'the sign-in begun');
        const c = /** @type {any} */ (await connectors.get(ID)); assert.ok(c, (await connectors.list()).filter((/** @type {any} */ x) => local.isLocal(x)).map((/** @type {any} */ x) => x.id).join());
        assert.equal(c.name, t('opencde.local.name.port', { port: String(PORT) })); assert.equal(c.auth.clientId, 'made-up-local-client');
        const reg = w.calls.find((/** @type {any} */ x) => x.method === 'POST'); const sent = JSON.parse(reg.body); const redirect = D.require('api/families/opencde').redirectUri() || 'http://127.0.0.1/dataspatium-callback';
        assert.deepEqual(sent.redirect_uris, [redirect], 'opened from a file the app registers too'); assert.equal(sent.token_endpoint_auth_method, 'none');
        assert.deepEqual(Array.from(new Set(w.asked)), [`opencde 127.0.0.1:${PORT}`]); assert.equal(w.asked.length, 1, 'one question for all of it: ' + w.asked.join());
        const url = new URL(w.opened.find((/** @type {string} */ u) => u.startsWith(BASE)) || BASE + '/none'); assert.equal(url.pathname, '/oauth2/authorize'); assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
        assert.ok(w.calls.every((/** @type {any} */ x) => x.url.startsWith(BASE)), 'no other machine is asked'); assert.ok(!JSON.stringify(c).includes('verifier'));
        // Pressed again without a sign-in: the same source with a client of now, not a second one.
        w.paths['/foundation/oauth2/reg'] = { client_id: 'made-up-second-client' }; const again = await local.connect({ port: PORT }); assert.equal(again.added, false); assert.equal(again.connector.id, ID); assert.equal(again.connector.auth.clientId, 'made-up-second-client');
        secrets.set(ID, { token: 'made-up-token', expiresAt: Date.now() + 3600000 }); const posts = w.calls.filter((/** @type {any} */ x) => x.method === 'POST').length; assert.equal((await local.connect({ port: PORT })).connector.id, ID); assert.equal(w.calls.filter((/** @type {any} */ x) => x.method === 'POST').length, posts, 'signed in: nothing is registered');
      });
    } finally { box.remove(); }
  });

  test('opencde local: what is missing is said: no server, another page allowed, the browser\'s no, Safari, http and another program (P-2110)', async (assert) => {
    await D.ensure(['sources']); const local = D.require('api/families/opencde-local'); const host = `127.0.0.1:${PORT}`;
    const chrome = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36'; const safari = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
    const web = { origin: 'https://client.example.org', local: false, secure: true, agent: chrome }; const file = { origin: 'null', local: true, secure: true, agent: chrome };
    const said = (/** @type {any} */ options) => local.connect(Object.assign({ port: PORT }, options)).then(() => 'connected', (/** @type {any} */ e) => e.local + '|' + e.message);
    const expected = (/** @type {string} */ reason, origin = 'null') => reason + '|' + t('opencde.local.err.' + reason, { host, origin });
    await own(async (w) => {
      w.mode = 'down';
      const names = await permitted('prompt', async () => {
        assert.equal(await said({ page: file }), expected('silent')); assert.equal(await said({ page: web }), expected('silent.web')); assert.equal(await said({ page: Object.assign({}, web, { agent: safari }) }), expected('safari'));
        assert.equal(await said({ page: Object.assign({}, web, { secure: false }) }), expected('insecure'));
      });
      assert.ok(names.length && names.every((n) => n === 'loopback-network'), 'the older name brings down some browsers: ' + names.join());
      await permitted('denied', async () => { assert.equal(await said({ page: web }), expected('denied')); });
      await permitted(null, async () => { assert.equal(await said({ page: web }), expected('silent.web'), 'a browser that does not know the permission'); });
      w.mode = 'closed'; await permitted('granted', async () => { assert.equal(await said({ page: web }), expected('origin', web.origin)); }); assert.equal(await said({ page: file }), expected('origin'));
      w.mode = 'up'; w.paths['/.well-known/dataregium'] = '<html>'; assert.equal(await said({ page: file }), expected('other')); delete w.paths['/.well-known/dataregium']; assert.equal(await said({ page: file }), expected('other'));
      assert.equal(await connectors.get(ID), null, 'nothing is added'); w.allow = false; const calls = w.calls.length; const no = await local.connect({ port: PORT }).catch((/** @type {any} */ e) => e); assert.equal(no.name, 'ConsentError'); assert.equal(w.calls.length, calls, 'a no asks nothing of the server');
    });
    assert.deepEqual(['', 8000, ' 9000 '].map(local.portOf), [8000, 8000, 9000]); for (const bad of ['0', '70000', '80a', '-1', '8000/evil', '8000@example.org']) { let refused = false; try { local.portOf(bad); } catch (_e) { refused = true; } assert.ok(refused, bad); }
    assert.deepEqual(['http://127.0.0.1:8000', 'http://localhost:8000/', 'http://[::1]:8000', 'https://cde.example.org', 'http://127.0.0.1.example.org', 'http://192.168.0.10:8000', 'x'].map(local.isLocal), [true, true, true, false, false, false, false]);
  });

  test('opencde local: the start files are offered for this computer once they are released, and the guide alone until then (P-2110)', async (assert) => {
    await D.ensure(['sources']); const local = D.require('api/families/opencde-local'); const dialog = D.require('ui/api/family-dialog'); const was = local.FILES.released;
    const names = (/** @type {string} */ agent, touch = 0) => local.filesFor({ agent, touch }).map((/** @type {any} */ f) => f.name);
    assert.deepEqual(names('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), ['dataregium.cmd', 'dataregium-containers.cmd']); assert.deepEqual(names('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), ['dataregium.sh', 'dataregium-containers.sh']); assert.deepEqual(names('Mozilla/5.0 (X11; Linux x86_64)'), ['dataregium.sh', 'dataregium-containers.sh']);
    assert.deepEqual([names('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), names('Mozilla/5.0 (Linux; Android 16)'), names('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)')], [[], [], []], 'no server on a phone or a tablet');
    const links = (/** @type {any} */ el) => Array.from(el.querySelectorAll('[data-local-install] a')).map((/** @type {any} */ a) => a.getAttribute('href'));
    try {
      local.FILES.released = false; const before = links(dialog.form({}, { family: 'opencde' }).el); assert.equal(before.length, 1); assert.ok(/^https:\/\/github\.com\/marwiss\/Dataregium\/blob\/main\/docs\/(sv|en)\/deploy\/local\.md$/.test(before[0]), before[0]);
      local.FILES.released = true; const after = links(dialog.form({}, { family: 'opencde' }).el); const n = local.filesFor().length; assert.equal(after.length, n + 1); assert.ok(after.slice(0, n).every((/** @type {string} */ u) => u.startsWith(local.FILES.at)), after.join());
    } finally { local.FILES.released = was; }
  });

  test('opencde local: a source whose server is not started says so in its page, and Inhämta marks it (P-2110)', async (assert) => {
    await D.ensure(['sources']); const local = D.require('api/families/opencde-local'); const box = document.createElement('div'); document.body.appendChild(box);
    try {
      await own(async (w) => {
        const { connector } = await local.connect({ port: PORT }); secrets.set(ID, { token: 'made-up-token', expiresAt: Date.now() + 3600000 }); w.mode = 'down';
        const ui = D.require('ui/api/opencde-view').create({ connector, ctx: {}, log() {}, onDataset() {} }); box.appendChild(ui.el); ui.start();
        await until(() => Array.from(box.querySelectorAll('.dm-error')).some((e) => e.textContent === t('opencde.local.err.silent', { host: `127.0.0.1:${PORT}` }) || e.textContent === t('opencde.local.err.silent.web', { host: `127.0.0.1:${PORT}` })), 'what is missing');
        assert.equal(/** @type {any} */ (box.querySelector('[data-opencde-local]')).textContent, t('opencde.local.badge'));
      });
    } finally { box.remove(); }
  });

  test('opencde local: a server set up again no longer knows the app, and the sign-in of the source registers it anew (P-2835)', async (assert) => {
    await D.ensure(['sources']); const local = D.require('api/families/opencde-local'); const opencde = D.require('api/families/opencde'); const box = document.createElement('div'); document.body.appendChild(box);
    const TOKEN = '/oauth2/token'; const REG = '/foundation/oauth2/reg';
    try {
      await own(async (w) => {
        const { connector } = await local.connect({ port: PORT });
        const clientOf = async () => /** @type {any} */ (await connectors.get(ID)).auth.clientId;
        /** Presses Logga in on the source's own page; gives the client the sign-in window was opened for. */
        const signIn = async () => {
          w.calls.length = 0; w.opened.length = 0; box.replaceChildren();
          const ui = D.require('ui/api/opencde-view').create({ connector: await connectors.get(ID), ctx: {}, log() {}, onDataset() {} }); box.appendChild(ui.el); ui.start();
          await wait(100); assert.equal(w.calls.length + w.opened.length, 0, 'nothing before the press');
          press(box, '[data-opencde-signin]');
          const url = await until(() => w.opened.find((/** @type {string} */ u) => u.startsWith(BASE + '/oauth2/authorize')) || (box.querySelector('.dm-error') && box.textContent.includes(t('opencde.manual.blocked')) && 'blocked') || (box.textContent.includes(t('opencde.manual.blocked')) && 'blocked'), 'the sign-in begun');
          opencde.cancelPopup(); await wait(50); return url;
        };
        const registered = () => w.calls.filter((/** @type {any} */ c) => c.path === REG).length;
        // The server knows the client and says no to the code: nothing is registered.
        w.paths[TOKEN] = { error: 'invalid_grant', error_description: 'unknown authorization code' }; w.status[TOKEN] = 400;
        await signIn(); assert.equal(registered(), 0, 'a known client is kept'); assert.equal(await clientOf(), 'made-up-local-client');
        // Set up again: the client is unknown there, and the app gets a new one before the window goes to the server.
        w.paths[TOKEN] = { error: 'invalid_client', error_description: 'client authentication failed' }; w.status[TOKEN] = 401; w.paths[REG] = { client_id: 'made-up-client-of-the-new-server' };
        const url = await signIn(); assert.equal(await clientOf(), 'made-up-client-of-the-new-server', 'kept with the source');
        assert.ok(registered() >= 1, 'registered'); if (url !== 'blocked') assert.equal(new URL(url).searchParams.get('client_id'), 'made-up-client-of-the-new-server');
        const asked = w.calls.find((/** @type {any} */ c) => c.path === TOKEN); const form = new URLSearchParams(asked.body); assert.equal(form.get('code'), 'none', 'no real code is sent'); assert.equal(form.get('client_id'), 'made-up-local-client');
        assert.equal((await connectors.list()).filter((/** @type {any} */ c) => local.isLocal(c) && local.portIn(c.baseUrl) === PORT).length, 1, 'the same source');
        // A client with a secret was handed out by somebody: it is never replaced.
        secrets.set(ID, { clientSecret: 'made-up-secret' }); await signIn(); assert.equal(registered(), 0, 'a client with a secret stays'); assert.ok(!w.calls.some((/** @type {any} */ c) => c.path === TOKEN));
      });
    } finally { box.remove(); }
  });

  test('opencde local: the link of the server\'s start file opens the card with its port and calls nothing before the press; a source already there opens on its page with the sign-in offered (P-2814)', async (assert) => {
    await D.ensure(['sources']); const local = D.require('api/families/opencde-local'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const names = [BASE, `http://localhost:${PORT}/`, `http://[::1]:${PORT}`];
    for (const url of names) assert.ok(local.fits(url), url);
    for (const url of ['https://127.0.0.1:8790', 'http://127.0.0.1:8790/other', 'https://cde.example.org', 'http://192.168.1.4:8000', 'http://127.0.0.1.example.org:8000']) assert.ok(!local.fits(url), url);
    const link = (/** @type {string} */ server, more = '') => ({ mode: 'inhamta', object: `opencde?server=${server}${more}` });
    const center = () => /** @type {any} */ (root.querySelector('.dm-center'));
    const seen = (/** @type {string} */ sel) => { const el = center().querySelector(sel); return el && el.getClientRects().length ? el : null; };
    try {
      await own(async (w) => {
        // As the start file writes it: the whole address escaped.
        history.replaceState(null, '', location.pathname + location.search + '#/inhamta/opencde?server=' + encodeURIComponent(BASE));
        const shell = await D.require('app').start(root); w.ask(); // the app sets its own dialog as it starts
        const go = async (/** @type {string} */ server, more = '') => { await shell.activate('inhamta'); await shell.openRoute(link(server, more)); };
        await until(() => seen('[data-local-connect]'), 'the card with Anslut');
        assert.equal(seen('[data-local-port]').value, String(PORT), 'the port of the link, in sight'); assert.ok(!center().querySelector('[data-local-other]').open, 'the address of another server waits folded'); assert.ok(!document.querySelector('dialog[open]'));
        for (const url of names.slice(1)) {
          await go('http://127.0.0.1:8001'); await until(() => seen('[data-local-port]') && seen('[data-local-port]').value === '8001', 'another port'); await go(url); await until(() => seen('[data-local-connect]') && seen('[data-local-port]').value === String(PORT), url);
        }
        await go('http://127.0.0.1:8000'); await until(() => seen('[data-local-port]') && seen('[data-local-port]').value === '8000', 'the usual port is written out too');
        await go(BASE, '&project=p1&document=d1&version=2'); await until(() => seen('[data-local-port]') && seen('[data-local-port]').value === String(PORT), 'the port of the newest link');
        await wait(200); assert.equal(w.calls.length, 0, 'nothing is called before the press: ' + w.calls.map((/** @type {any} */ c) => c.url).join()); assert.equal(w.asked.length, 0, 'and nothing is asked'); assert.equal(w.opened.length, 0);
        press(center(), '[data-local-connect]');
        await until(() => center().querySelector('[data-opencde-local]') && w.opened.length, 'the sign-in begun').catch((/** @type {any} */ e) => { throw new Error([e.message, w.asked.join(), w.calls.map((/** @type {any} */ c) => c.path).join(), w.opened.join(), document.querySelectorAll('dialog[open]').length, center().innerText.slice(0, 700)].join(' ## ')); });
        assert.equal(w.asked.length, 1, 'one question for all of it: ' + w.asked.join());
        // From a web server the test's window that never opens is a blocked one, and the page says that instead.
        await until(() => [t('opencde.deeplink.signin'), t('opencde.manual.blocked')].some((x) => center().textContent.includes(x)), 'the document of the link waits for the sign-in').catch((/** @type {any} */ e) => { throw new Error(e.message + ' ## ' + center().innerText.slice(0, 700)); });
        // The same link again, by another of the computer's names: the source's own page, the sign-in offered and not begun.
        const kept = (await connectors.list()).length; await shell.activate('hantera'); D.require('api/families/opencde').cancelPopup(); await wait(100);
        w.calls.length = 0; w.asked.length = 0; w.opened.length = 0;
        await go(names[1], '&project=p1'); await until(() => seen('[data-opencde-local]') && seen('[data-opencde-signin]'), 'the page of the source with its sign-in');
        await wait(200); assert.equal(w.calls.length + w.asked.length + w.opened.length, 0, 'nothing before the press there either: ' + w.calls.map((/** @type {any} */ c) => c.url).join()); assert.equal((await connectors.list()).length, kept, 'no second source');
      });
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      history.replaceState(null, '', location.pathname + location.search); root.remove();
    }
  }, 60000);
})();
