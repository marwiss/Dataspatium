// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for OpenCDE servers that answer the first questions otherwise than Dataregium (P-925), against made-up servers in the page (no
 * network): a version listed twice, the Foundation API of another version and place, a server without the Documents API, answers the
 * browser may not read, broken JSON, sign-in addresses that are not https or lie on another host, and what to ask the vendor for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const http = D.require('api/http');
  const consent = D.require('platform/consent');
  const secrets = D.require('api/secrets');
  const connectors = D.require('api/connectors');
  const families = D.require('api/families/databases');
  const opencde = D.require('api/families/opencde');
  const answers = D.require('api/families/opencde-answers');
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const ROOT = 'dataspatium-asset://tests/cde-answers';
  const LOGIN = 'dataspatium-asset://login-answers';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
  /** What each made-up server answers, by path; `unreadable` paths give no answer the browser may read. */
  /** @type {Record<string, {paths: Record<string, any>, unreadable?: string[]}>} */
  const servers = {};
  const asked = [];
  D.net.virtual('tests/cde-answers/', (url) => {
    const [name, ...rest] = url.slice(ROOT.length + 1).split('?')[0].split('/');
    const answer = servers[name] && servers[name].paths['/' + rest.join('/')];
    return Promise.resolve(answer || json({ message: 'Not Found' }, 404));
  });
  D.net.virtual('login-answers/', (url) => Promise.resolve(url.endsWith('/token') ? json({ access_token: 'made-up-token', refresh_token: 'made-up-refresh', expires_in: 3600 }) : { kind: 'text', data: '' }));
  const realRequest = http.request;
  http.request = (req) => {
    const url = String(req.url);
    if (!url.startsWith(ROOT) && !url.startsWith(LOGIN)) return realRequest(req);
    asked.push(url);
    const [name, ...rest] = url.slice(ROOT.length + 1).split('?')[0].split('/');
    if (url.startsWith(ROOT) && servers[name] && (servers[name].unreadable || []).includes('/' + rest.join('/'))) return Promise.reject(new http.ApiError(t('api.err.network', { host: 'tests' }), { kind: 'network', url }));
    return realRequest(req);
  };
  const auth = (at) => json({ oauth2_auth_url: at + '/authorize', oauth2_token_url: at + '/token' });
  const popup = (url) => { const q = new URL(url).searchParams; popup.last = q; return Promise.resolve(`${q.get('redirect_uri')}?code=c1&state=${q.get('state')}`); };
  /** @type {URLSearchParams} */ popup.last = new URLSearchParams();
  const made = [];
  async function add(name, extra) {
    const out = await families.createConnector('opencde', Object.assign({ baseUrl: `${ROOT}/${name}`, clientId: 'made-up-client' }, extra || {}));
    if (!made.includes(out.connector.id)) made.push(out.connector.id);
    return out;
  }
  async function clear() { for (const id of made.splice(0)) { await connectors.remove(id).catch(() => {}); await secrets.forget(id); } }
  const mount = (connector) => { const ui = D.require('ui/api/opencde-view').create({ connector, ctx: {}, log() {}, onDataset() {} }); document.body.appendChild(ui.el); ui.start(); return ui; };
  const type = (root, name, value) => { const el = root.querySelector(`[data-cde-address="${name}"]`); el.value = value; el.dispatchEvent(new Event(name === 'bcfVersion' || name === 'documents' ? 'change' : 'input')); };

  test('opencde answers: a version listed twice counts once, and the sign-in is found under the version of the Foundation API the server has', async (assert) => {
    const base = `${ROOT}/twice`;
    const listed = answers.versionsOf([
      { api_id: 'bcf', version_id: '2.1', api_base_url: 'https://other.example.test/bcf/2.1' }, { api_id: 'bcf', version_id: '2.0' }, { api_id: 'BCF', version_id: 'v2.1' }, { api_id: 'bcf', version_id: '10.0' }, { api_id: 'bcf', version_id: '3.0' },
      { api_id: 'documents', version_id: '1.0-beta' }, { api_id: 'documents', version_id: '1.0' }, null, 'x', { api_id: 'bcf' },
    ], 'https://cde.example.test');
    assert.deepEqual(listed.bcf.map((v) => v.number), ['10.0', '3.0', '2.1', '2.0'], 'each once, newest first');
    assert.equal(listed.bcf[2].id, 'v2.1', 'the one on the server\'s own machine');
    assert.equal(listed.documents.length, 1); assert.equal(listed.documents[0].id, '1.0', 'the finished one before the preview');
    servers.twice = { paths: {
      '/foundation/versions': json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'foundation', version_id: '1.1' }, { api_id: 'bcf', version_id: '2.0' }, { api_id: 'bcf', version_id: '2.1' }, { api_id: 'bcf', version_id: '2.1' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0 beta', api_base_url: base + '/docs/v1' }] }),
      '/foundation/1.1/auth': auth(base), '/token': json({ access_token: 'made-up-token', expires_in: 3600 }),
      '/foundation/1.1/current-user': json({ id: 'u1', name: 'Una' }), '/bcf/3.0/projects': json([{ project_id: 'p', name: 'Huset' }]), '/docs/v1/document-versions': json({ versions: [{ document_id: 'd', version_index: 1 }] }),
    } };
    try {
      const { connector, discoveryError } = await add('twice');
      assert.equal(discoveryError, null);
      assert.deepEqual(connector.family.bcfVersions, ['3.0', '2.1']); assert.equal(opencde.bcfVersion(connector), '3.0');
      const { bases } = connector.family;
      assert.deepEqual([Object.keys(bases).length, bases.foundation, bases.documents], [2, '/foundation/1.1', '/docs/v1'], 'both, in whatever order');
      await opencde.login(connector, { popup, redirectUri: REDIRECT });
      assert.equal(popup.last.get('code_challenge_method'), 'S256'); assert.ok(popup.last.get('state') && popup.last.get('code_challenge'));
      assert.equal((await opencde.currentUser(connector)).name, 'Una', 'who is signed in, from the version there is');
      assert.equal((await opencde.projects(connector)).length, 1);
      await opencde.api(connector, '/documents/1.0/document-versions');
      assert.ok(asked.includes(base + '/docs/v1/document-versions'), 'the Documents API where the server says it is');
      // Asked for 2.1, which has no sign-in of its own here, the Foundation API's holds; an older Foundation is tried when the newest has none.
      const older = await opencde.discover(base, { bcfVersion: '2.1' });
      assert.equal(older.bcfVersion, '2.1'); assert.equal(older.authUrl, base + '/authorize');
      servers.twice.paths['/foundation/1.0/auth'] = servers.twice.paths['/foundation/1.1/auth']; delete servers.twice.paths['/foundation/1.1/auth'];
      assert.deepEqual((await opencde.discover(base)).bases, { documents: '/docs/v1' }, 'the Foundation API that answered');
      return 'ok';
    } finally { await clear(); }
  }, 30000);

  test('opencde answers: an answer the browser may not read is told, and the version and the addresses are typed; the view says the Documents API is missing', async (assert) => {
    const base = `${ROOT}/closed`;
    servers.closed = { unreadable: ['/foundation/versions', '/bcf/versions', '/.well-known/dataregium', '/foundation/1.0/current-user'], paths: { '/bcf/3.0/projects': json([{ project_id: 'p', name: 'Bron' }]), '/bcf/3.0/projects/p/extensions': json({ project_actions: ['createTopic'] }) } };
    let ui = null;
    try {
      const { connector, discoveryError } = await add('closed');
      const url = base + '/foundation/versions';
      assert.equal(discoveryError, t('opencde.problem.unreadable', { url, host: 'tests' }), 'which address, and why');
      assert.deepEqual((await connectors.get(connector.id)).family.problem, { reason: 'unreadable', url, host: 'tests' }, 'kept with the source');
      ui = mount(connector);
      const card = await waitFor(() => ui.el.querySelector('[data-cde-addresses]'), 4000, 'the card of the addresses');
      assert.ok(card.querySelector('[data-cde-problem="unreadable"]') && card.querySelector('[data-cde-bridge]').textContent.includes('--allow-host tests'), 'the bridge is offered');
      assert.ok(!ui.el.querySelector('[data-opencde-bcf]'), 'no version is claimed');
      // Nothing is filled in for the person: a version, then safe addresses, are asked for.
      type(card, 'authUrl', LOGIN + '/authorize'); type(card, 'tokenUrl', LOGIN + '/token');
      await ui.addresses().save();
      assert.ok(card.querySelector('.dm-error').textContent.includes(t('families.field.bcfVersion')), 'the version is not guessed');
      type(card, 'bcfVersion', '3.0'); type(card, 'authUrl', 'http://login.example.test/authorize');
      await ui.addresses().save();
      assert.equal(card.querySelector('.dm-error').textContent, t('opencde.problem.https', { url: 'http://login.example.test/authorize', host: '' }));
      assert.equal(connector.auth.authUrl, undefined, 'nothing taken');
      type(card, 'authUrl', LOGIN + '/authorize'); type(card, 'scope', 'made up');
      await ui.addresses().save();
      assert.ok(!ui.el.querySelector('[data-cde-addresses]') && !connector.family.problem, 'saved, and the card goes');
      assert.equal(ui.el.querySelector('[data-opencde-lacks]').textContent, t('opencde.lacks.documents'));
      await opencde.login(connector, { popup, redirectUri: REDIRECT });
      assert.equal(popup.last.get('scope'), 'made up'); assert.equal(popup.last.get('code_challenge_method'), 'S256');
      ui.destroy(); ui.el.remove(); ui = mount(connector);
      await waitFor(() => ui.state.projects && ui.state.projects.length === 1 && !ui.state.busy, 6000, 'the projects, though the user could not be read');
      assert.equal(ui.state.error, ''); assert.ok(!ui.el.querySelector('[data-opencde-documents]'), 'no button for documents');
      const refused = await opencde.selectDocuments(connector, { popup, redirectUri: REDIRECT }).catch((e) => e);
      assert.equal(refused.message, t('opencde.err.nodocuments', { name: connector.name }));
      // Another token address: the old token is not sent there.
      await opencde.setAddresses(connector, { clientId: 'made-up-client', authUrl: LOGIN + '/authorize', tokenUrl: LOGIN + '/b/token', bcfVersion: '2.1' });
      assert.equal(opencde.signedIn(connector), false); assert.equal(opencde.bcfVersion(connector), '2.1', 'typed again');
      // The server can be read after all (through the bridge): its own answers take the place of what was typed.
      servers.closed.unreadable = []; Object.assign(servers.closed.paths, { '/foundation/versions': json({ versions: [{ api_id: 'bcf', version_id: '3.0' }] }), '/foundation/1.0/auth': auth(base) });
      await opencde.askAgain(connector);
      assert.equal(connector.auth.tokenUrl, base + '/token'); assert.equal(connector.family.typed, undefined); assert.equal(connector.auth.scope, opencde.SCOPES);
      // Asked again from the view, the answer is told where the person is, not only in the log (J122).
      if (ui) { ui.destroy(); ui.el.remove(); } ui = mount(connector);
      const press = async (sel) => { const el = await waitFor(() => ui.el.querySelector(sel), 5000, sel); (el.querySelector('button') || el).click(); };
      await press('[data-opencde-addresses]'); await press('[data-cde-addresses-again]');
      const said = t('opencde.addresses.read', { name: connector.name });
      await waitFor(() => Array.from(document.querySelectorAll('.dm-toast-text')).some((x) => x.textContent === said), 8000, 'the answer as a notice');
      return 'ok';
    } finally { if (ui) { ui.destroy(); ui.el.remove(); } await clear(); }
  }, 40000);

  test('opencde answers: broken JSON is never repaired; the address that gave it is named and nothing of it is used', async (assert) => {
    const base = `${ROOT}/broken`;
    const text = `{ "oauth2_auth_url": "${base}/authorize" "oauth2_token_url": "${base}/token" }`;
    servers.broken = { paths: { '/foundation/versions': json([{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '2.1' }, { api_id: 'bcf', version_id: '3.0' }]), '/foundation/1.0/auth': { kind: 'text', data: text }, '/bcf/2.1/auth': auth(base) } };
    try {
      const { connector, discoveryError } = await add('broken');
      assert.equal(discoveryError, t('opencde.problem.json', { url: base + '/foundation/1.0/auth', host: 'tests' }));
      assert.equal(connector.auth.authUrl, undefined); assert.equal(connector.auth.tokenUrl, undefined);
      assert.deepEqual(connector.family.bcfVersions, ['3.0', '2.1'], 'what the server did say is kept');
      const ui = mount(connector);
      try {
        const card = await waitFor(() => ui.el.querySelector('[data-cde-problem="json"]') && ui.el.querySelector('[data-cde-addresses]'), 4000, 'the card');
        assert.ok(!card.querySelector('[data-cde-address="bcfVersion"]'), 'the versions are known, so only the addresses are asked for');
        assert.ok(ui.el.querySelector('[data-opencde-bcf="3.0"]'));
        // The log's heading keeps its word's room beside the count, also in a narrow card.
        await waitFor(() => ui.el.querySelector('[data-cde-log] [data-cde-log-summary]'), 4000, 'the log'); const box = ui.el.querySelector('[data-cde-log]'); const log = box.querySelector('[data-cde-log-summary]'); box.style.width = '260px'; const word = document.createRange(); word.selectNodeContents(log.previousElementSibling); assert.ok(word.getBoundingClientRect().right <= log.getBoundingClientRect().left, 'the heading beside its count'); box.style.width = '';
      } finally { ui.destroy(); ui.el.remove(); }
      servers.broken.paths['/foundation/versions'] = { kind: 'text', data: '[{ "api_id": "bcf" "version_id": "3.0" }]' };
      servers.broken.paths['/bcf/versions'] = json([{ version_id: '2.1' }]);
      const err = await opencde.discover(base).catch((e) => e);
      assert.equal(err.message, t('opencde.problem.json', { url: base + '/foundation/versions', host: 'tests' }), 'nor is another answer taken silently in its place');
      // A web page where the list should be says only that there is none.
      servers.broken.paths['/foundation/versions'] = { kind: 'text', data: '<!doctype html><title>x</title>' };
      assert.equal((await opencde.discover(base)).bcfVersion, '2.1');
      servers.broken.paths['/bcf/2.1/auth'] = json({ http_basic_supported: true });
      assert.equal((await opencde.discover(base).catch((e) => e)).message, t('opencde.problem.login', { url: base + '/bcf/2.1/auth', host: 'tests' }));
      return 'ok';
    } finally { await clear(); }
  }, 30000);

  test('opencde answers: a sign-in goes only to https, and to another host than the server\'s only after a consent for that host', async (assert) => {
    for (const url of ['https://login.example.test/a', 'http://127.0.0.1:8000/a', 'http://localhost/a', 'http://[::1]:8000/a']) assert.ok(answers.isSafe(url), url);
    for (const url of ['http://login.example.test/a', 'http://127.0.0.1.example.test/a', 'javascript:alert(1)', 'https://' + 'user:x' + '@login.example.test/a', '/authorize', '', null]) assert.ok(!answers.isSafe(url), String(url));
    const base = `${ROOT}/hosts`;
    servers.hosts = { paths: { '/foundation/versions': json([{ api_id: 'bcf', version_id: '3.0' }]), '/foundation/1.0/auth': auth('http://login.example.test') } };
    const key = 'dataspatium.consent';
    const override = localStorage.getItem(key);
    const before = await D.require('tests/harness').consentKept('opencde');
    const questions = [];
    let yes = false;
    try {
      const plain = await opencde.discover(base).catch((e) => e);
      assert.equal(plain.message, t('opencde.problem.https', { url: 'http://login.example.test/authorize', host: 'login.example.test' }), 'found, but not used');
      servers.hosts.paths['/foundation/1.0/auth'] = auth(LOGIN);
      const { connector } = await add('hosts');
      localStorage.removeItem(key);
      await consent.set('opencde', null); await consent.set('opencde', 'granted'); await consent.setHost('opencde', 'login-answers', null);
      consent.setAsker(async (purpose, info) => { questions.push([purpose, info.perHost, info.host]); return { allow: yes, remember: false }; });
      asked.length = 0; popup.last = new URLSearchParams();
      const refused = await opencde.login(connector, { popup, redirectUri: REDIRECT }).catch((e) => e);
      assert.equal(refused.message, t('opencde.err.hosts', { host: 'tests', hosts: 'login-answers' }));
      assert.deepEqual(questions, [['opencde', true, 'login-answers']], 'one question, for that host');
      assert.equal(popup.last.get('state'), null, 'no window'); assert.deepEqual(asked, [], 'and no request');
      assert.equal(opencde.openLoginWindow(connector), null, 'nor an empty window over the question');
      yes = true;
      await opencde.login(connector, { popup, redirectUri: REDIRECT });
      assert.ok(opencde.signedIn(connector)); assert.equal(questions.length, 2, 'the token goes on the same yes');
      // The answer taken away: a request does not ask by itself, it says what to do.
      await consent.setHost('opencde', 'login-answers', null);
      const later = await opencde.api(Object.assign({}, connector, { family: Object.assign({}, connector.family, { bcfBases: { '3.0': LOGIN + '/bcf' } }) }), LOGIN + '/bcf/projects').catch((e) => e);
      assert.equal(later.kind, 'consent'); assert.equal(questions.length, 2, 'unasked');
      return 'ok';
    } finally {
      if (override !== null) localStorage.setItem(key, override);
      consent.setAsker(null); await consent.setHost('opencde', 'login-answers', null); await consent.set('opencde', before === 'denied' ? 'denied' : null);
      await clear();
    }
  }, 30000);

  test('opencde answers: the form says what to ask the vendor for when the server does not register the app', async (assert) => {
    const base = `${ROOT}/vendor`;
    servers.vendor = { paths: { '/foundation/versions': json([{ api_id: 'bcf', version_id: '3.0' }]), '/foundation/1.0/auth': auth(base) } };
    const realRedirect = opencde.redirectUri;
    opencde.redirectUri = () => REDIRECT;
    const form = D.require('ui/api/family-dialog').form({}, { family: 'opencde', values: { baseUrl: base } });
    document.body.appendChild(form.el);
    try {
      const box = () => form.el.querySelector('[data-cde-vendor]');
      assert.ok(box() && !box().open, 'folded until it is needed');
      const more = form.el.querySelector('[data-cde-more]'); assert.ok(!more.open && more.contains(form.el.querySelector('[data-family-field="clientId"]')), 'an address and a button; the client id is folded (I2)'); assert.ok(!form.el.textContent.includes(t('families.opencde.cors')), 'CORS is said when the server has not answered');
      const add1 = form.el.querySelector('[data-cde-connect]');
      (add1.querySelector('button') || add1).click();
      await waitFor(() => box().open, 5000, 'the list opened'); assert.ok(box().closest('[data-cde-more]').open && form.el.textContent.includes(t('families.opencde.cors')), 'with the fields and the reason in sight');
      assert.equal(form.el.querySelector('.dm-error').textContent, t('opencde.err.noregistration'));
      const text = box().textContent;
      for (const line of [t('opencde.vendor.client'), t('opencde.vendor.pkce'), t('opencde.vendor.redirect', { url: REDIRECT }), t('opencde.vendor.cors', { origin: 'http://127.0.0.1:8080' })]) assert.ok(text.includes(line), line);
      assert.ok(answers.vendorRequest(null).includes(t('opencde.vendor.redirect', { url: answers.MANUAL_REDIRECT })), 'opened from a folder: the address of the pasted sign-in');
      return 'ok';
    } finally { opencde.redirectUri = realRedirect; form.el.remove(); }
  }, 20000);
})();
