// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Only a person makes a version of a server's openly available or gives a file a fixed address (P-3129): the server's addresses for it
 * (…/versions/{n}/open and …/open-address) are never called from the app, whichever way the call is made: the commands, a saved fetch, a
 * flow, a file by its address, the bridge and Python's code. Made-up servers; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets'); const connectors = D.require('api/connectors'); const commands = D.require('data/commands');
  const ASSET = 'dataspatium-asset://tests/oppna-server'; const HOST = 'https://cde.example';
  const VERSION = '/documents/1.0/documents/d-1/versions/3/open';
  /** What the server takes as its addresses for opening and for a fixed address, also written in other ways it reads the same. */
  const CLOSED = [VERSION, VERSION + '/', VERSION + '?x=1', '/documents/1.0/documents/d-1/versions/3/%6Fpen', '/documents/1.0//documents/d-1/versions/3//open', '/documents/1.0/documents/d-1%2Fversions/3%2Fopen', '/documents/1.0/x/../documents/d-1/versions/3/open',
    '/documents/d-1/versions/3/details/open', '/documents/1.0/documents/d-1/open-address', '/documents/1.0/type-libraries/l-1/open-address', '/documents/1.0/type-libraries/l-1/versions/2/open', '/admin/cde/type-libraries/l-1/open', '/documents/1.0/type-libraries/l-1/open%2Daddress/', '/under/documents/1.0/documents/d-1/open-address'];
  /** What lies near them and is read by anyone or by the app. */
  const LATEST = '/open/latest/0b5c1f6e-1111-4222-8333-444455556677';
  const OPEN = [LATEST, LATEST + '/about', '/open/o-1/file', '/open/o-1/about', '/documents/1.0/projects/p-1/open-files', '/documents/1.0/documents/d-1/versions/3/ifc-validation', '/documents/1.0/documents/open'];
  /** Another service's own addresses that end in the same word. */
  const FOREIGN = ['https://tjanst.example/api/shops/3/open', 'https://tjanst.example/open', 'https://tjanst.example/documents/2026/open', 'https://tjanst.example/versions/3/open', 'https://tjanst.example/data/open-address', 'https://tjanst.example/x?next=/documents/1.0/documents/d-1/versions/3/open'];
  const failed = async (work) => { try { await work(); return null; } catch (err) { return /** @type {any} */ (err); } };
  /** The work with the page's own fetch, the question for consent and the bridge counted. */
  async function watched(work) {
    const consent = D.require('platform/consent'); const bridge = D.require('api/bridge'); const sent = []; const asked = [];
    const kept = { fetch: globalThis.fetch, require: consent.require, can: bridge.canRelay, relay: bridge.relay };
    globalThis.fetch = /** @type {any} */ (async (/** @type {any} */ u) => { const url = String((u && u.url) || u); if (/^https?:/.test(url)) { sent.push(url); return new Response('{"items":[{"a":1}]}', { headers: { 'Content-Type': 'application/json' } }); } return kept.fetch(u); });
    consent.require = async (/** @type {string} */ purpose, /** @type {any} */ info) => { asked.push(`${purpose} ${info && info.host}`); return true; };
    bridge.canRelay = async () => true; bridge.relay = async (/** @type {string} */ url) => { sent.push('bridge ' + url); return new Response('{}'); };
    try { return await work({ sent, asked }); } finally { globalThis.fetch = kept.fetch; consent.require = kept.require; bridge.canRelay = kept.can; bridge.relay = kept.relay; }
  }

  test('person addresses: no request of the app goes to the server\'s addresses for opening a version or for a fixed address, however they are written', (assert) => watched(async ({ sent, asked }) => {
    const http = D.require('api/http');
    for (const path of CLOSED) for (const method of ['PUT', 'DELETE', 'POST', 'GET']) {
      const err = await failed(() => http.request({ url: HOST + path, method, headers: { Authorization: 'Bearer x' }, retries: 0 }));
      assert.ok(err && err.message === t('api.err.person'), `${method} ${path}: ${err && err.message}`);
    }
    assert.deepEqual([sent, asked], [[], []], 'nothing sent, nothing asked, and not through the bridge');
    for (const path of OPEN) await http.request({ url: HOST + path, method: 'GET', retries: 0 });
    assert.equal(sent.length, OPEN.length, 'what lies near is fetched as before');
    for (const url of FOREIGN) await http.request({ url, method: 'POST', body: '{}', retries: 0 });
    assert.deepEqual(sent.slice(OPEN.length), FOREIGN, 'and another service that has such a word at the end');
  }));

  test('person addresses: a command, a saved fetch and a flow of the AI\'s do not reach them through a source of the person\'s own', (assert) => watched(async ({ sent }) => {
    const calls = []; D.net.virtual('tests/oppna-server/', async (/** @type {string} */ url) => { calls.push(url); return { kind: 'text', data: '{"items":[{"a":1}]}' }; });
    const param = { name: 'path', label: 'Sökväg', in: 'path', type: 'string', raw: true };
    const source = { format: D.require('api/schema').FORMAT_ID, id: 'oppnakalla', name: 'Öppnakälla', baseUrl: ASSET, auth: { type: 'none' }, endpoints: ['GET', 'POST'].map((method) => ({ id: method.toLowerCase(), name: method, method, path: '/documents/1.0/{path}', params: [param], response: { format: 'json', path: 'items' } })) };
    const list = connectors.list; const get = connectors.get; const made = [];
    connectors.list = async (/** @type {any[]} */ ...a) => (await list.apply(connectors, a)).concat([source]); connectors.get = async (/** @type {string} */ id) => (id === source.id ? source : get.call(connectors, id));
    try {
      const yes = { approve: async () => true, ai: true };
      for (const endpoint of ['get', 'post']) for (const path of ['documents/d-1/versions/3/open', 'documents/d-1/open-address']) {
        const r = await commands.run('fetch_source', { source: source.id, endpoint, values: { path } }, yes);
        assert.ok(!r.ok && String(r.error).includes(t('api.err.person')), JSON.stringify(r));
      }
      const near = await commands.run('fetch_source', { source: source.id, endpoint: 'get', values: { path: 'projects' } }, yes);
      assert.ok(near.ok && calls.length === 1, JSON.stringify(near)); made.push(near.result.id);
      // The saved fetch as a dataset keeps it, with the address in its values.
      await datasets.updateMeta(near.result.id, { source: { kind: 'api', connectorId: source.id, endpointId: 'post', params: { path: 'documents/d-1/versions/3/open' } } });
      const runner = await D.ensure(['families'], () => D.require('api/runner'));
      const again = await failed(() => runner.refreshDataset(near.result.id)); assert.ok(again && again.message.includes(t('api.err.person')), String(again && again.message));
      const kinds = (await D.ensure(['flows'], () => D.require('data/flows'))).STEPS;
      const step = await failed(() => kinds.refresh.run({ datasetId: near.result.id }, { ai: true, step: {} })); assert.ok(step && step.message.includes(t('api.err.person')), String(step && step.message));
      const file = await commands.run('import_file', { address: HOST + VERSION }, yes);
      assert.ok(!file.ok && String(file.error).includes(t('api.err.person')), JSON.stringify(file));
      assert.deepEqual([calls.length, sent], [1, []], 'no more than the first reached the server');
      const open = await commands.run('import_file', { address: HOST + LATEST, name: 'senaste.json' }, yes); assert.ok(open.ok, JSON.stringify(open)); made.push(...open.result.datasets.map((/** @type {any} */ d) => d.id));
      assert.deepEqual(sent, [HOST + LATEST], 'the address everyone reads is fetched as before');
    } finally { connectors.list = list; connectors.get = get; D.net.unvirtual('tests/oppna-server/'); for (const id of made) await datasets.remove(id); }
  }));

  test('person addresses: Python\'s code gets no to them without a question, and the host is asked about for its other addresses', (assert) => watched(async ({ asked }) => {
    const { PythonEngine } = await D.ensure(['engines'], () => D.require('engines/python')); const engine = new PythonEngine();
    for (const path of CLOSED) assert.equal(await engine.allowNet(new URL(HOST + path).href), false, path);
    assert.deepEqual([asked, engine.netRefused], [[], false], 'nobody is asked, and the code\'s other questions are not refused for it');
    for (const url of [HOST + '/documents/1.0/projects', HOST + LATEST, FOREIGN[0]]) assert.equal(await engine.allowNet(url), true, url);
    assert.deepEqual(asked, ['python cde.example', 'python cde.example', 'python tjanst.example']);
  }));
})();
