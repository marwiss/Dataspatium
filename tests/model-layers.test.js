// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for an information model's geodata layers together (P-533; api/families/opencde-model-layers and the model's row in Hantera):
 * the collections of the model's containers read page by page into one dataset of layers, against a virtual server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const places = D.require('platform/storage/places');
  const datasets = D.require('data/datasets');
  const http = D.require('api/http');
  const BASE = 'dataspatium-asset://modellayers/one';
  const P = 'eeeeeeee-1111-4222-8333-555555555555';
  const A = 'aaaaaaaa-1111-4222-8333-000000000001';
  const B = 'bbbbbbbb-1111-4222-8333-000000000002';
  const json = (data, extra) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {});
  const popup = (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const point = (id, lon) => ({ type: 'Feature', id, properties: { namn: 'P' + id }, geometry: { type: 'Point', coordinates: [lon, 59] } });
  const GEO = `/geo/1.0/projects/${P}`;
  const collection = (doc, layer, title) => ({ id: `${doc}.${layer}`, title: layer, description: title });

  function serve() {
    D.net.virtual('modellayers/one/', (url) => {
      const u = new URL(url);
      const path = url.slice(BASE.length).split('?')[0];
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/.well-known/dataregium') {
        return Promise.resolve(json({ server: { name: 'Dataregium' }, apis: {}, extensions: {
          containers: { enabled: true, parts: ['list', 'information_models'], states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}' },
          geo: { enabled: true, url: '/geo/1.0/projects/{project_id}/', model_collections_url: '/geo/1.0/projects/{project_id}/collections?model={model_id}' } } }));
      }
      if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: P, name: 'Kvarteret' }]));
      if (path === `/documents/1.0/projects/${P}/containers`) return Promise.resolve(json([]));
      if (path === `/documents/1.0/projects/${P}/information-models`) return Promise.resolve(json([{ model_id: 'im1', name: 'Marken', member_count: 2, actions: [] }, { model_id: 'im2', name: 'Tom', member_count: 0, actions: [] }]));
      if (path === GEO + '/collections') return Promise.resolve(json({ collections: u.searchParams.get('model') === 'im1' ? [collection(A, 'plan', 'Karta, version 1'), collection(B, 'plan', 'Karta, version 1'), collection(B, 'tom', 'Karta, version 1')] : [] }));
      // The next page is linked at another server: only its query may be used.
      if (path === `${GEO}/collections/${A}.plan/items`) return Promise.resolve(json(u.searchParams.get('offset') ? { type: 'FeatureCollection', features: [point(3, 17.3)], links: [] } : { type: 'FeatureCollection', features: [point(1, 17.1), point(2, 17.2)], links: [{ rel: 'next', href: 'https://elsewhere.example/items?limit=1000&offset=2' }] }));
      if (path === `${GEO}/collections/${B}.plan/items`) return Promise.resolve(json({ type: 'FeatureCollection', features: [point(1, 18)], links: [] }));
      if (path === `${GEO}/collections/${B}.tom/items`) return Promise.resolve(json({ type: 'FeatureCollection', features: [], links: [] }));
      return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
    });
  }

  test('model layers: the layers of an information model\'s containers become one dataset of layers, page by page and only from the source\'s own server (P-533)', async (assert) => {
    serve();
    const { opencde, families, reader } = await D.ensure(['cde', 'dela', 'sources', 'plan'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases'), reader: D.require('api/families/opencde-model-layers') }));
    const seen = []; const realRequest = http.request;
    http.request = (req) => { seen.push(req); return realRequest(req); };
    let connector = null; let pl = null; let made = null; let root = null;
    try {
      connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
      await opencde.login(connector, { popup, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
      const caps = await opencde.capabilities(connector);

      assert.ok(reader.offered(caps), 'the server lists them by model');
      assert.ok(!reader.offered({ extensions: { geo: { enabled: true, model_collections_url: 'https://elsewhere.example/{model_id}' } } }), 'a whole address is not taken');
      const some = []; const cut = await reader.read(connector, caps, P, 'im1', { onRows: (r) => some.push(...r), max: 2 });
      assert.ok(cut.truncated && some.length === 2 && cut.features === 2, 'more than the most is said: ' + JSON.stringify(cut));

      pl = await places.pinServer(connector);
      root = document.createElement('div');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
      document.body.appendChild(root);
      const ctx = (await D.require('app').start(root)).ctx;
      const writer = D.require('ui/datasets/server-send').create(ctx);
      const tree = D.require('ui/datasets/server-place');
      const project = (await tree.loadChildren({ id: 's:' + pl.id })).find((r) => r.id.endsWith('|p|' + P));
      const models = (await tree.loadChildren(project)).find((r) => r.rowAttrs && r.rowAttrs['data-server-models'] !== undefined);
      const rows = await tree.loadChildren(models);
      const row = rows.find((r) => r.rowAttrs['data-server-model'] === 'im1');
      assert.ok(writer.menu(row).some((i) => i.id === 'server-model-layers'), 'the model offers its layers');
      const from = seen.length;
      await writer.modelLayers(row);
      made = ctx.store.get().selectedId;
      const ds = await datasets.get(made);
      assert.equal(ds.kind, 'layers');
      assert.equal(ds.name, t('cdegeo.model.name', { model: 'Marken' }));
      assert.deepEqual(ds.layers.lager.map((l) => [l.namn, l.fil, l.antal, l.geometrityp]), [['plan', 'Karta, version 1', 3, 'Point'], ['plan', 'Karta, version 1 (bbbbbbbb)', 1, 'Point']], 'two documents of the same name are two');
      assert.deepEqual(ds.layers.tomma, ['tom']);
      const data = await datasets.query(made, {});
      assert.equal(data.length, 4);
      assert.deepEqual(JSON.parse(data[2][4]).coordinates, [17.3, 59]);
      const asked = seen.slice(from).map((r) => String(r.url));
      assert.ok(asked.length >= 5 && asked.every((x) => x.startsWith(BASE + '/')), 'only the source\'s own server: ' + asked.join(' '));
      assert.ok(asked.every((x) => !x.includes('token-for-the-test')), 'the token is never in an address');

      const before = (await datasets.list()).length;
      await writer.modelLayers(rows.find((r) => r.rowAttrs['data-server-model'] === 'im2'));
      assert.equal((await datasets.list()).length, before, 'a model without layers makes no dataset');
    } finally {
      http.request = realRequest;
      if (root) { root.remove(); history.replaceState(null, '', location.pathname + location.search); }
      if (pl) await places.forget(pl.id).catch(() => {});
      await datasets.flushSaves();
      if (made) await datasets.remove(made).catch(() => {});
      if (connector) { await D.require('api/secrets').forget(connector.id); await D.require('api/connectors').remove(connector.id).catch(() => {}); }
    }
    return 'ok';
  }, 60000);
})();
