// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the files of a model's logbook on a server with containers (data/logbook-server, P-2647): up before the model, known by their
 * sums with the server's search and without it, shared and published before the model, and the model stopped by one that fails. Through the
 * writer of Hantera, against a mocked server under D.net.virtual. Nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const places = D.require('platform/storage/places');
  const datasets = D.require('data/datasets');
  const http = D.require('api/http');
  const fixtures = D.require('tests/fixtures/ifc');
  const BASE = 'dataspatium-asset://logbookserver/one';
  const P = 'eeeeeeee-1111-4222-8333-999999999999';
  const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const seen = /** @type {any[]} */ ([]);
  const w = { n: 0, search: true, refuse: '', lose: '', containers: new Map(), uploads: new Map(), log: /** @type {string[]} */ ([]) };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const json = (data, extra) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {});
  const bodyOf = (req) => { try { return JSON.parse(String(req.body || '{}')); } catch (_e) { return {}; } };
  const etagOf = (c) => `"e${c.etag}"`;
  function seed(id, over) {
    w.containers.set(id, { document_id: id, title: over.title || id, information_id: null, fields: {}, description: '', path: over.path || '/', team: over.team ? { team_id: over.team, name: over.team } : null, etag: 1,
      latest_version: { version_index: 1, files: [{ file_name: over.file || id, size_in_bytes: 1, sha256: over.sum || '' }] }, revision: { revision_id: 'r-' + id, state: over.state || 'wip', code: 'P01.01', status: null }, actions: ['update', 'upload', 'share', 'publish', 'revise'] });
    return w.containers.get(id);
  }
  const parts = () => ['list', 'update', 'create', 'versions', 'transitions', 'revisions', 'information_models'].concat(w.search ? ['search_sha256'] : []);
  const root = `/documents/1.0/projects/${P}/`;
  D.net.virtual('logbookserver/one/', async (url) => {
    const req = seen[seen.length - 1] || { method: 'GET', headers: {} };
    const whole = url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname + new URL(url).search;
    const [path, query] = whole.split('?'); const method = String(req.method || 'GET').toUpperCase(); const ifMatch = (req.headers || {})['If-Match'];
    if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
    if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', supported_oauth2_flows: ['authorization_code_grant'] });
    if (path === '/foundation/oauth2/token') return json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600, scope: 'profile bcf documents project' });
    if (path === '/foundation/1.0/current-user') return json({ id: 'anna', name: 'Anna' });
    if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: { enabled: true, parts: parts(), states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}' } } });
    if (path === '/bcf/3.0/projects') return json([{ project_id: P, name: 'Loggboksprojektet' }]);
    if (path === '/bcf/3.0/projects/' + P) return json({ project_id: P, name: 'Loggboksprojektet', authorization: { project_actions: ['update', 'createDocument'] } });
    if (path === root + 'containers' && method === 'POST') {
      const b = bodyOf(req);
      if (w.refuse && b.title === w.refuse) return json({ code: 'validation_error', message: 'the server says no' }, { status: 400 });
      const id = 'n' + (++w.n); w.log.push('create ' + b.title); w.uploads.set(id, b);
      return json({ container: { document_id: id }, upload: { documents_to_upload: [{ session_id: id, document_id: id, upload_file_parts: [{ url: BASE + '/up/' + id, http_method: 'PUT', additional_headers: { values: [] }, include_authorization: true, content_range_start: 0, content_range_end: b.file.size_in_bytes - 1 }], upload_completion: { url: BASE + '/done/' + id }, upload_cancellation: { url: BASE + '/cancel/' + id } }] } }, { status: 201 });
    }
    const up = path.match(/^\/(up|done|cancel)\/(n\d+)$/);
    if (up && up[1] === 'up') { const b = w.uploads.get(up[2]); const body = req.body; b.sum = await D.require('platform/digest').sha256Hex(new Uint8Array(body && body.arrayBuffer ? await body.arrayBuffer() : body)); return json({}); }
    if (up && up[1] === 'cancel') return json({});
    if (up) { const b = w.uploads.get(up[2]); seed(up[2], { title: b.title, path: b.path, team: b.team_id, file: b.file.file_name, sum: b.sum }); w.log.push('done ' + b.title); return json({ document_id: up[2], version_index: 1, version_number: '1', title: b.title, file_description: { name: b.file.file_name, size_in_bytes: b.file.size_in_bytes }, links: {} }); }
    if (path === root + 'containers') {
      const sum = new URLSearchParams(query || '').get('sha256');
      if (sum && !w.search) return json({ message: 'unknown parameter' }, { status: 400 });
      return json(Array.from(w.containers.values()).filter((c) => !sum || c.latest_version.files[0].sha256 === sum));
    }
    if (path === root + 'information-models/i1') return json({ model_id: 'i1', name: 'Kvarteret', actions: ['update'], members: ['m1', 'x'].map((id) => w.containers.get(id)) }, { headers: { ETag: '"i1"' } });
    const one = path.match(/\/containers\/([^/]+)(\/transitions)?$/); const c = one && w.containers.get(one[1]);
    if (!c) return json({ message: 'Not Found' }, { status: 404 });
    if (method !== 'GET' && ifMatch !== etagOf(c)) return json({ code: ifMatch ? 'precondition_failed' : 'precondition_required', message: 'stale' }, { status: ifMatch ? 412 : 428 });
    if (one[2]) {
      if (w.lose === c.title) return json({ code: 'forbidden', message: 'the server says no' }, { status: 403 });
      c.revision = Object.assign({}, c.revision, { state: bodyOf(req).to }); c.etag++; w.log.push(bodyOf(req).to + ' ' + c.title);
    }
    return json(Object.assign({}, c, { etag: undefined }), { headers: { ETag: etagOf(c) } });
  });

  const IFC = 'ISO-10303-21;';
  let kit = /** @type {any} */ (null);
  const real = { request: /** @type {any} */ (null) };
  async function ready() {
    if (kit) return kit;
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    if (real.request) http.request = real.request;
    real.request = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE)) seen.push(req); return real.request(req); };
    const connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.login(connector, { popup: (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
    const pl = await places.pinServer(connector);
    const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(el);
    const shell = await D.require('app').start(el);
    const d = await shell.ctx.services.importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Hus');
    const logFiles = D.require('data/log-files');
    const files = [await logFiles.put(d.id, { name: 'protokoll.txt', type: 'text/plain', bytes: enc('besiktning') }), await logFiles.put(d.id, { name: 'kvitto.txt', type: 'text/plain', bytes: enc('betalt') })];
    const at = { project: P, path: '/Hus', pl: { connectorId: connector.id } };
    kit = { opencde, connector, pl, el, shell, d, files, at, server: D.require('data/logbook-server'), writer: D.require('ui/datasets/server-send').create(shell.ctx), projectRow: 's:' + pl.id + '|p|' + P };
    await waitFor(() => shell.ctx.store.get().datasets.some((x) => x.id === d.id), 5000, 'the model in the store');
    return kit;
  }
  /** The model's file as the review leaves it. @param {any} [tr] */ const reviewed = (tr) => Object.defineProperty(new File([IFC], 'hus.ifc'), 'reviewedAs', { value: tr || {} });
  const clear = () => { w.containers.clear(); w.log.length = 0; seen.length = 0; w.refuse = ''; w.lose = ''; };
  const lists = () => seen.filter((r) => String(r.method || 'GET').toUpperCase() === 'GET' && /\/containers\?/.test(r.url));
  async function answer(kind, label, look) {
    const body = await waitFor(() => document.querySelector(`dialog[open] [data-server-dialog="${kind}"]`), 8000, 'the dialog ' + kind);
    if (look) await look(body);
    const dlg = /** @type {HTMLElement} */ (body.closest('dialog'));
    const btn = await waitFor(() => Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label), 3000, label);
    /** @type {HTMLElement} */ (btn.querySelector('button')).click();
    return dlg;
  }

  /** The review's own yes, when it can be pressed. @param {any} dlg */
  const press = async (dlg) => { const b = await waitFor(() => dlg.querySelector('dm-button[variant="primary"]:not([disabled]) button:not([disabled])'), 8000, 'the yes of the review'); await wait(200); b.click(); };
  /** Waits for the sending, and says what stands open and what was asked last when it does not end. @param {Promise<any>} p */
  const done = (p) => Promise.race([p, wait(30000).then(() => { throw new Error('the sending does not end: ' + Array.from(document.querySelectorAll('dialog[open]'), (x) => x.textContent.slice(0, 400)).join(' || ') + ' | ' + w.log.join(', ') + ' | ' + seen.slice(-6).map((r) => (r.method || 'GET') + ' ' + r.url.slice(BASE.length)).join(', ')); })]);
  for (const search of [true, false]) {
    test(`logbook server: the files go up before the model, once, and those the review left out stay (${search ? 'with' : 'without'} search_sha256)`, async (assert) => {
      const k = await ready(); clear(); w.search = search;
      const fresh = await k.opencde.capabilities(k.connector, { force: true }).catch(() => null);
      assert.equal(fresh.extensions.containers.parts.includes('search_sha256'), search, 'the server as it is in this test');
      // The whole way, from Hantera's own dialog and through the review.
      const sending = k.writer.send({ id: k.projectRow }, [k.d.id]);
      await answer('create', t('cde.container.new.send'));
      const review = await waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((x) => !x.querySelector('[data-server-dialog]')), 8000, 'the review');
      assert.ok(review.textContent.includes('protokoll.txt') && review.textContent.includes('kvitto.txt'), 'the review names the files: ' + review.textContent.slice(0, 300));
      assert.equal(w.log.length, 0, 'nothing has gone before the review is answered');
      await press(review);
      await done(sending);
      assert.equal(w.log.filter((x) => x.startsWith('done')).length, 3, w.log.join(' | '));
      assert.ok(w.log.findIndex((x) => x === 'create Hus') > Math.max(w.log.indexOf('done protokoll.txt'), w.log.indexOf('done kvitto.txt')), 'the model last: ' + w.log.join(' | '));
      const up = Array.from(w.containers.values()).find((c) => c.title === 'protokoll.txt');
      assert.ok(up.latest_version.files[0].sha256 === k.files[0].sum && up.path.endsWith('/' + t('logbook.server.folder')), JSON.stringify(up));
      if (search) assert.ok(lists().filter((r) => /sha256=[0-9a-f]{64}/.test(r.url)).length >= 2, 'asked for by the sum'); else assert.ok(lists().length && !lists().some((r) => /sha256=/.test(r.url)), 'the list as it is');
      // Again: they are there.
      const model = Array.from(w.containers.values()).find((c) => c.title === 'Hus'); w.log.length = 0;
      assert.deepEqual(await k.server.before(k.opencde, k.connector, { project: P, documentId: model.document_id }, k.d, reviewed()), { sent: 0, there: 2, left: 0 });
      // In work with another team they are not seen by the model's; shared, they are.
      clear(); seed('m', { title: 'Hus', team: 'a', path: '/Hus' }); const x = seed('x', { title: 'protokoll.txt', team: 'k', sum: k.files[0].sum }); seed('y', { title: 'kvitto.txt', team: 'k', state: 'shared', sum: k.files[1].sum });
      assert.deepEqual(await k.server.before(k.opencde, k.connector, { project: P, documentId: 'm' }, k.d, reviewed()), { sent: 1, there: 1, left: 0 });
      const made = Array.from(w.containers.values()).pop();
      assert.ok(made !== x && made.title === 'protokoll.txt' && made.team.team_id === 'a' && made.path === '/Hus/' + t('logbook.server.folder'), JSON.stringify(made));
      // Left out in the review, or a table of the model.
      clear();
      assert.deepEqual(await k.server.before(k.opencde, k.connector, { project: P, path: '/' }, k.d, reviewed({ logbookfiles: 'remove' })), { sent: 0, there: 0, left: 0 });
      assert.deepEqual(await k.server.before(k.opencde, k.connector, { project: P, path: '/' }, k.d, Object.defineProperty(new File(['a'], 'hus.csv'), 'reviewedAs', { value: {} })), { sent: 0, there: 0, left: 0 });
      // No project known before the server's own page, and a file no review has looked into: said, not sent.
      assert.deepEqual(await k.server.before(k.opencde, k.connector, { project: '' }, k.d, reviewed()), { sent: 0, there: 0, left: 2 });
      assert.deepEqual(await k.server.before(k.opencde, k.connector, { project: P }, k.d, new File([IFC], 'hus.ifc')), { sent: 0, there: 0, left: 2 });
      assert.equal(k.server.said({ sent: 0, there: 0, left: 2 }), ' ' + t('logbook.server.left', { n: 2 }));
      assert.equal(w.log.length + seen.length, 0, 'the server is not asked for those');
      return 'ok';
    }, 90000);
  }

  test('logbook server: a file that fails stops the model', async (assert) => {
    const k = await ready(); clear(); w.refuse = 'kvitto.txt';
    const sending = k.writer.send({ id: k.projectRow }, [k.d.id]);
    await answer('create', t('cde.container.new.send'));
    const review = await waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((x) => !x.querySelector('[data-server-dialog]')), 8000, 'the review');
    await press(review);
    await waitFor(() => document.body.textContent.includes(t('logbook.server.err.send', { name: 'kvitto.txt', detail: '' }).trim()), 8000, 'what stopped it');
    assert.ok(!w.log.some((x) => x === 'create Hus'), w.log.join(' | '));
    const again = document.querySelector('dialog[open] [data-server-dialog="create"]');
    if (again) { const no = Array.from(again.closest('dialog').querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('common.cancel')); /** @type {HTMLElement} */ (no.querySelector('button')).click(); }
    await sending;
    return 'ok';
  }, 60000);

  test('logbook server: the files are shared and published before the model, under If-Match', async (assert) => {
    const k = await ready(); clear();
    seed('m1', { title: 'Hus', file: 'hus.ifc', team: 'a' }); seed('x', { title: 'protokoll.txt', team: 'a', sum: k.files[0].sum });
    await datasets.updateMeta(k.d.id, { source: Object.assign({}, k.d.source, { cde: { connectorId: k.connector.id, projectId: P, documentId: 'm1', versionIndex: 1 } }) });
    const row = { id: k.projectRow + '|d|m1', label: 'Hus', data: { container: true } };
    // One that fails keeps the model where it is.
    w.lose = 'protokoll.txt';
    const failing = k.writer.move(row, 'shared');
    await answer('move', t('cde.container.move.go.shared'), (body) => {
      assert.ok(body.querySelector('[data-server-move-files]').textContent.includes('protokoll.txt'), body.textContent);
      assert.ok(body.querySelector('[data-server-move-files-missing]').textContent.includes('kvitto.txt'), body.textContent);
    });
    await waitFor(() => document.body.textContent.includes(t('logbook.server.err.shared', { name: 'protokoll.txt', detail: '' }).trim()), 8000, 'what stopped it');
    const left = document.querySelector('dialog[open] [data-server-dialog="move"]');
    if (left) { const no = Array.from(left.closest('dialog').querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('common.cancel')); /** @type {HTMLElement} */ (no.querySelector('button')).click(); }
    await failing;
    assert.ok(!w.log.length && w.containers.get('m1').revision.state === 'wip', 'the model has not moved');
    w.lose = '';
    const sharing = k.writer.move(row, 'shared'); await answer('move', t('cde.container.move.go.shared')); await sharing;
    assert.deepEqual(w.log, ['shared protokoll.txt', 'shared Hus']);
    // One that came later is shared and then published, each before the model.
    seed('y', { title: 'kvitto.txt', team: 'a', sum: k.files[1].sum }); w.log.length = 0;
    const publishing = k.writer.move(row, 'published'); await answer('move', t('cde.container.move.go.published')); await publishing;
    assert.equal(w.log.pop(), 'published Hus', 'the model last'); assert.deepEqual(w.log.slice().sort(), ['published kvitto.txt', 'published protokoll.txt', 'shared kvitto.txt']);
    assert.ok(w.log.indexOf('shared kvitto.txt') < w.log.indexOf('published kvitto.txt'), w.log.join(' | '));
    // A whole information model, one by one: the file that is a member too goes before the model, and one that stops keeps the model back.
    const node = { id: k.projectRow + '|m|i1', label: 'Kvarteret' };
    const again = (lose) => { clear(); seed('m1', { title: 'Hus', file: 'hus.ifc', state: 'shared' }); seed('x', { title: 'protokoll.txt', state: 'shared', sum: k.files[0].sum }); seed('y', { title: 'kvitto.txt', sum: k.files[1].sum }); w.lose = lose; };
    for (const [lose, want] of [['', ['shared kvitto.txt', 'published kvitto.txt', 'published protokoll.txt', 'published Hus']], ['protokoll.txt', ['shared kvitto.txt', 'published kvitto.txt']]]) {
      again(lose);
      const whole = k.writer.publishModel(node);
      await answer('model-publish', t('cde.model.publish.go', { n: 2 }), (body) => assert.ok(body.querySelector('[data-server-move-files]').textContent.includes('kvitto.txt'), body.textContent));
      await whole;
      assert.deepEqual(w.log, want);
    }
    // An IFC model that is not in this browser says so; any other document says nothing.
    assert.equal((await k.server.ahead(k.opencde, k.connector, P, seed('z', { file: 'annat.ifc' }), 'shared')).unknown, 1);
    assert.equal((await k.server.ahead(k.opencde, k.connector, P, seed('q', { file: 'ritning.pdf' }), 'shared')).unknown, 0);
    return 'ok';
  }, 90000);

  test('logbook server: cleanup', async (assert) => {
    for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
    if (real.request) http.request = real.request;
    D.net.unvirtual('logbookserver/one/');
    if (kit) {
      await places.forget(kit.pl.id).catch(() => {}); await datasets.flushSaves(); await datasets.remove(kit.d.id).catch(() => {});
      await D.require('api/secrets').forget(kit.connector.id); await D.require('api/connectors').remove(kit.connector.id).catch(() => {});
      kit.el.remove(); history.replaceState(null, '', location.pathname + location.search);
    }
    assert.ok(true); return 'ok';
  }, 30000);
})();
