// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a CDE project's geodata (PLAN 0 d; Dataregium's geodata module, SA-200, SA-206, SA-226) against two virtual Dataregium
 * servers, never the network: one with the OpenCDE module, whose capabilities offer geo and whose files' own way in answers 404, and
 * one of the geodata module alone, found through RFC 8414, whose files come in through `…/files`. The layers as a geodata source
 * signed in through the CDE source with the bearer token, the form that follows the server (filter, datetime), the versions with
 * `?version=` kept on the next page and the version links, the comparison of two versions, and the upload with its digest and
 * idempotency key, its reading followed, a new version and a removal with If-Match.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('tier.servers');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const opencde = D.require('api/families/opencde');
  const geodata = D.require('api/families/geodata');
  const cdeGeo = D.require('api/families/opencde-geo');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const runner = D.require('api/runner');
  const datasets = D.require('data/datasets');
  const http = D.require('api/http');
  const BASE = 'dataspatium-asset://tests/cdegeo';
  const ONLY = 'dataspatium-asset://tests/cdegeo-only';
  const PROJECT = 'aaaaaaaa-1111-4222-8333-444444444444';
  const P2 = 'bbbbbbbb-1111-4222-8333-444444444444';
  const DOC = 'dddddddd-1111-4222-8333-444444444444';
  const PLAN = DOC + '.plan';
  const POINTS = DOC + '.punkter';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const CRS84 = 'http://www.opengis.net/def/crs/OGC/1.3/CRS84';
  const CONF = ['http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core', 'http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/geojson'];
  const FILTER = ['http://www.opengis.net/spec/ogcapi-features-3/1.0/conf/queryables', 'http://www.opengis.net/spec/ogcapi-features-3/1.0/conf/filter', 'http://www.opengis.net/spec/ogcapi-features-3/1.0/conf/features-filter', 'http://www.opengis.net/spec/cql2/1.0/conf/basic-cql2', 'http://www.opengis.net/spec/cql2/1.0/conf/cql2-text'];
  const TILES = ['http://www.opengis.net/spec/ogcapi-tiles-1/1.0/conf/core', 'http://www.opengis.net/spec/ogcapi-tiles-1/1.0/conf/geodata-tilesets', 'http://www.opengis.net/spec/ogcapi-tiles-1/1.0/conf/mvt'];
  const WMQ = 'http://www.opengis.net/def/tilematrixset/OGC/1.0/WebMercatorQuad';
  const MVT = 'application/vnd.mapbox-vector-tile';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const fakePopup = (url) => { const u = new URL(url); world.scope = u.searchParams.get('scope') || ''; return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const spy = { requests: [] };
  const realRequest = http.request;
  http.request = (req) => { spy.requests.push(req); return realRequest(req); };
  /** The request the virtual server answers: the latest one for its address (several may be on their way). */
  const requestFor = (url) => spy.requests.slice().reverse().find((r) => r.url === url) || {};
  const json = (data, status, headers) => ({ kind: 'text', data: JSON.stringify(data), status, headers });
  const world = { tokens: 0, scope: '', filter: false, files: [], keys: new Map(), polls: 0 };
  const square = (lon, lat) => ({ type: 'Polygon', coordinates: [[[lon, lat], [lon + 0.1, lat], [lon + 0.1, lat + 0.1], [lon, lat + 0.1], [lon, lat]]] });
  const feat = (id, props, lon) => ({ type: 'Feature', id, properties: props, geometry: square(lon, 59) });
  /** The plan layer in two versions: fid 1 changes, 2 stays, 3 goes and 4 comes. */
  const ITEMS = {
    1: [feat(1, { namn: 'A', anv: 'B' }, 17), feat(2, { namn: 'B', anv: 'B' }, 17.2), feat(3, { namn: 'C', anv: 'N' }, 17.4)],
    2: [feat(1, { namn: 'A', anv: 'C' }, 17), feat(2, { namn: 'B', anv: 'B' }, 17.2), feat(4, { namn: 'D', anv: 'N' }, 17.6)],
  };
  const VERSIONS = [{ version_index: 2, created_at: '2026-11-28T10:00:00Z' }, { version_index: 1, created_at: '2026-11-20T10:00:00Z' }];
  /** A collection as Dataregium gives it (routes._collection): the versions and their links only for one collection. */
  function collection(geo, id, asked, full) {
    const href = `${geo}/collections/${id}`;
    const shown = asked || 2;
    const doc = { id, title: id === PLAN ? 'Plan' : 'Punkter', description: `plan.gpkg, version ${shown}`, itemType: 'feature', crs: [CRS84],
      extent: Object.assign({ spatial: { bbox: [[17, 59, 18, 60]], crs: CRS84 } }, id === POINTS ? { temporal: { interval: [['2026-01-01T00:00:00Z', null]] } } : {}),
      version_index: shown, fid_key: id === PLAN ? 'fid' : 'rowid', fid_stable: id === PLAN, links: [{ rel: 'self', href: asked ? `${href}?version=${asked}` : href }] };
    if (full && id === PLAN) {
      doc.versions = VERSIONS;
      if (shown === 2) doc.links.push({ rel: 'predecessor-version', href: `${href}?version=1` });
      // The successor of version 1 is the latest, linked without ?version=, like the link to the latest.
      if (shown === 1) doc.links.push({ rel: 'successor-version', href }, { rel: 'latest-version', href });
    }
    if (full && id === POINTS) doc.versions = [VERSIONS[0]];
    return doc;
  }
  /** The geodata part of both servers. */
  function geoAnswer(base, project, path, q) {
    const geo = `${base}/geo/1.0/projects/${project}`;
    const rel = path.slice(`/geo/1.0/projects/${project}`.length);
    if (rel === '' || rel === '/') return json({ title: 'Geoprojektet', links: [{ rel: 'conformance', href: `${geo}/conformance` }, { rel: 'data', href: `${geo}/collections` }] });
    if (rel === '/conformance') return json({ conformsTo: CONF.concat(world.filter ? FILTER : [], TILES) });
    // The vector tiles (opencde/geo/tiles.py): the collections do not link them; the standard's path does.
    const sets = /^\/collections\/([^/]+)\/tiles$/.exec(rel);
    if (sets) return json({ tilesets: [{ title: 'Plan', dataType: 'vector', tileMatrixSetURI: WMQ, links: [{ rel: 'self', href: `${geo}/collections/${sets[1]}/tiles/WebMercatorQuad` }, { rel: 'item', type: MVT, templated: true, href: `${geo}/collections/${sets[1]}/tiles/WebMercatorQuad/{tileMatrix}/{tileRow}/{tileCol}` }] }] });
    const set = /^\/collections\/([^/]+)\/tiles\/WebMercatorQuad$/.exec(rel);
    if (set) return json({ title: 'Plan', dataType: 'vector', tileMatrixSetURI: WMQ, minzoom: 0, maxzoom: 22, vector_layers: [{ id: 'plan', fields: { namn: 'String' }, minzoom: 0, maxzoom: 22 }],
      links: [{ rel: 'item', type: MVT, templated: true, href: `${geo}/collections/${set[1]}/tiles/WebMercatorQuad/{tileMatrix}/{tileRow}/{tileCol}` }] });
    if (/^\/collections\/[^/]+\/tiles\/WebMercatorQuad\/\d+\/\d+\/\d+$/.test(rel)) return { kind: 'text', data: '' };
    if (rel === '/collections') return json({ links: [], collections: [collection(geo, PLAN, null, false), collection(geo, POINTS, null, false)] });
    const one = /^\/collections\/([^/]+)$/.exec(rel);
    if (one) return json(collection(geo, decodeURIComponent(one[1]), Number(q.get('version')) || null, true));
    const items = /^\/collections\/([^/]+)\/items$/.exec(rel);
    if (items) {
      const v = Number(q.get('version')) || 2;
      const all = decodeURIComponent(items[1]) === PLAN ? ITEMS[v] : [feat(9, { namn: 'P' }, 18)];
      const offset = Number(q.get('offset')) || 0;
      // Two a page, and a next link without the version, so that the app has to keep it.
      const page = all.slice(offset, offset + 2);
      const links = offset + 2 < all.length ? [{ rel: 'next', type: 'application/geo+json', href: `${geo}/collections/${items[1]}/items?limit=2&offset=${offset + 2}` }] : [];
      return json({ type: 'FeatureCollection', features: page, numberMatched: all.length, numberReturned: page.length, links });
    }
    return null;
  }
  const geoCaps = (files) => ({ enabled: true, url: '/geo/1.0/projects/{project_id}/', collections_url: '/geo/1.0/projects/{project_id}/collections', conformance: CONF, filter: { enabled: true, lang: ['cql2-text'], level: 'basic-cql2' }, crs: [CRS84], default_limit: 1000, max_limit: 10000, formats: ['gpkg', 'geojson'], scope: 'documents',
    files: { enabled: files, url: '/geo/1.0/projects/{project_id}/files', max_size_in_bytes: 4096 }, tiles: { enabled: true } });
  const token = () => { world.tokens++; return json({ access_token: 'secret-token-' + world.tokens, refresh_token: 'r' + world.tokens, expires_in: 3600, scope: world.scope }); };
  // A Dataregium with the OpenCDE module: Foundation, BCF and Documents, geo on, and the files' own way in at 404.
  D.net.virtual('tests/cdegeo/', (url) => {
    const rest = url.slice(BASE.length);
    const path = rest.split('?')[0] || '/';
    const q = new URLSearchParams(rest.split('?')[1] || '');
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', oauth2_revocation_url: BASE + '/foundation/oauth2/revoke' }));
    if (path === '/foundation/oauth2/token') return Promise.resolve(token());
    if (path === '/foundation/oauth2/revoke') return Promise.resolve({ kind: 'text', data: '' });
    if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'planner', name: 'Planeraren' }));
    if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium OpenCDE server', version: '0.1.0' }, tier: 'bim-gis', apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { geo: geoCaps(false) }, limits: { max_upload_bytes: 1048576 } }));
    if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: PROJECT, name: 'Geoprojektet' }]));
    if (path === `/bcf/3.0/projects/${PROJECT}/extensions`) return Promise.resolve(json({ project_actions: ['createTopic'] }));
    if (path.startsWith(`/geo/1.0/projects/${PROJECT}/files`)) return Promise.resolve(json({ message: 'Files come in through the Documents API on this server', code: 'not_found' }, 404));
    if (path.startsWith(`/geo/1.0/projects/${PROJECT}`)) return Promise.resolve(geoAnswer(BASE, PROJECT, path, q) || json({ message: 'Not Found' }, 404));
    return Promise.resolve(json({ message: 'Not Found' }, 404));
  });
  /** RFC 9530's digest of the body as the server takes it. */
  async function digestOf(body) {
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
    return 'sha-256=:' + btoa(String.fromCharCode(...sum)) + ':';
  }
  /** One version as the list and the file give it (files._version); read after two looks at the list. */
  function versionOf(f, v) {
    const read = world.polls - v.seenAt >= 2 ? 'done' : world.polls - v.seenAt >= 1 ? 'running' : 'waiting';
    return { version_index: v.index, file_name: f.name, size_in_bytes: v.size, sha256: v.sha, content_type: v.type, created_at: '2026-11-29T10:00:00Z', etag: `"${f.id}-${v.index}"`, state: read, error: null,
      bbox: read === 'done' ? [17, 59, 18, 60] : null, layers: read === 'done' ? [{ name: 'plan', source_epsg: 3006, features: 3, collection: `${ONLY}/geo/1.0/projects/${P2}/collections/${f.id}.plan?version=${v.index}` }] : [] };
  }
  // A Dataregium of the geodata module alone: no Foundation API or BCF, sign-in from RFC 8414, the files' own way in.
  D.net.virtual('tests/cdegeo-only/', async (url) => {
    const rest = url.slice(ONLY.length);
    const path = rest.split('?')[0] || '/';
    const q = new URLSearchParams(rest.split('?')[1] || '');
    const req = requestFor(url);
    const method = String(req.method || 'GET').toUpperCase();
    const headers = req.headers || {};
    if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium OpenCDE server', version: '0.1.0' }, tier: 'documents', apis: {}, bcf_versions: [], extensions: { geo: Object.assign(geoCaps(true), world.noList ? {} : { projects_url: '/geo/1.0/projects' }) }, limits: { max_upload_bytes: 1048576 } });
    // The module's own list of the user's projects (Dataregium F222 a): only with a token, f=json alone.
    if (path === '/geo/1.0/projects') {
      if (!/^Bearer secret-token-/.test(String(headers.Authorization || ''))) return json({ message: 'Sign in first', code: 'unauthorized' }, 401);
      if (Array.from(q.keys()).some((k) => k !== 'f')) return json({ message: 'Unsupported query parameters', code: 'validation_error' }, 400);
      return json({ user: { id: 'u1', name: 'Provare' }, projects: [{ project_id: 'p-annat', name: 'Annat projekt', role: 'viewer', layers: 0, last_import_at: null, links: [] },
        { project_id: P2, name: 'Planprojektet', role: 'editor', layers: 2, last_import_at: '2026-11-29T10:00:00Z', links: [{ rel: 'self', href: `${ONLY}/geo/1.0/projects/${P2}/` }, { rel: 'files', href: `${ONLY}/geo/1.0/projects/${P2}/files` }] }], links: [] });
    }
    if (path === '/.well-known/oauth-authorization-server') return json({ issuer: ONLY, authorization_endpoint: ONLY + '/foundation/oauth2/auth', token_endpoint: ONLY + '/foundation/oauth2/token', revocation_endpoint: ONLY + '/foundation/oauth2/revoke', scopes_supported: ['profile', 'bcf', 'documents', 'project', 'admin'] });
    if (path === '/foundation/oauth2/token') return token();
    const files = `/geo/1.0/projects/${P2}/files`;
    if (path === files && method === 'POST') {
      const body = req.body instanceof Uint8Array ? req.body : new Uint8Array(0);
      if (headers['Content-Digest'] !== (await digestOf(body))) return json({ message: "The body's SHA-256 is not the one the request gives", code: 'validation_error' }, 400);
      const key = headers['Idempotency-Key'];
      if (key && world.keys.has(key)) return json(world.keys.get(key), 201);
      const f = { id: 'f' + (world.files.length + 1), name: q.get('name'), versions: [] };
      f.versions.push({ index: 1, size: body.byteLength, sha: 'x', type: headers['Content-Type'], seenAt: world.polls });
      world.files.push(f);
      const answer = Object.assign({ file_id: f.id, name: f.name }, versionOf(f, f.versions[0]));
      if (key) world.keys.set(key, answer);
      return json(answer, 201, { Location: `${ONLY}${files}/${f.id}` });
    }
    if (path === files) { world.polls++; return json({ files: world.files.map((f) => ({ file_id: f.id, name: f.name, created_at: '2026-11-29T10:00:00Z', etag: `"${f.id}-${f.versions[0].index}"`, latest: versionOf(f, f.versions[0]) })) }); }
    const m = new RegExp(`^${files}/([^/]+)(/versions)?$`).exec(path);
    const f = m && world.files.find((x) => x.id === decodeURIComponent(m[1]));
    if (m && !f) return json({ message: 'File not found', code: 'not_found' }, 404);
    if (m && m[2] && method === 'POST') {
      const body = req.body instanceof Uint8Array ? req.body : new Uint8Array(0);
      if (headers['Content-Digest'] !== (await digestOf(body))) return json({ message: "The body's SHA-256 is not the one the request gives" }, 400);
      if (headers['Content-Type'] !== f.versions[0].type) return json({ message: 'A new version of this file is a .geojson file too' }, 415);
      f.versions.unshift({ index: f.versions[0].index + 1, size: body.byteLength, sha: 'y', type: headers['Content-Type'], seenAt: world.polls });
      return json(Object.assign({ file_id: f.id, name: f.name }, versionOf(f, f.versions[0])), 201);
    }
    if (m && method === 'DELETE') {
      const tag = `"${f.id}-${f.versions[0].index}"`;
      if (headers['If-Match'] && headers['If-Match'] !== tag) return json({ message: 'The file changed since its etag was read', code: 'version_conflict' }, 412);
      world.files = world.files.filter((x) => x !== f);
      // Dataregium answers 204; a virtual answer cannot be a 204 with a body, so it is an empty 200, read the same way.
      return { kind: 'text', data: '', status: 200 };
    }
    if (m) return json({ file_id: f.id, name: f.name, etag: `"${f.id}-${f.versions[0].index}"`, versions: f.versions.map((v) => versionOf(f, v)) });
    if (path.startsWith(`/geo/1.0/projects/${P2}`)) return geoAnswer(ONLY, P2, path, q) || json({ message: 'Not Found' }, 404);
    return json({ message: 'Not Found' }, 404);
  });
  const geoRequests = () => spy.requests.filter((r) => String(r.url).includes('/geo/1.0/'));
  let cde = null; let source = null; let only = null;
  const made = [];

  test('cde geo: the capabilities offer geo, and the project\'s layers become a geodata source signed in through the CDE source, with its bearer token and never in an address', async (assert) => {
    cde = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium' })).connector;
    made.push(cde.id);
    await opencde.login(cde, { popup: fakePopup, redirectUri: REDIRECT });
    const caps = await opencde.capabilities(cde, { force: true });
    assert.ok(cdeGeo.geoOf(caps), 'extensions.geo is on'); assert.equal(cdeGeo.takesFiles(caps), false, 'no files of its own with the OpenCDE module');
    assert.equal(cdeGeo.geoUrl(cde, caps, PROJECT), `${BASE}/geo/1.0/projects/${PROJECT}`, 'the url with the project filled in');
    spy.requests.length = 0;
    const r = await cdeGeo.addSource(cde, { project_id: PROJECT, name: 'Geoprojektet' }, caps);
    source = r.connector; made.push(source.id);
    assert.equal(r.discoveryError, null, 'discovered: ' + r.discoveryError); assert.equal(r.created, true);
    assert.deepEqual(source.auth, { type: 'oauth2_pkce', via: cde.id }, 'signs in through the CDE source');
    assert.deepEqual([source.family.type, source.family.kind, source.family.cde.connectorId, source.family.cde.projectId], ['geodata', 'ogcapi', cde.id, PROJECT]);
    assert.equal(source.baseUrl, `${BASE}/geo/1.0/projects/${PROJECT}`); assert.equal(source.level, 2);
    assert.ok(!JSON.stringify(source).includes('secret-token'), 'no token in the saved source');
    assert.deepEqual(source.endpoints.map((e) => e.name), ['Plan', 'Punkter', t('geodata.generic.collection')]);
    const ep = source.endpoints[0];
    const table = await runner.fetchTable(source, ep, {});
    assert.equal(table.rows.length, 3, 'the latest version, over two pages'); assert.equal(table.meta.pages, 2);
    const sent = geoRequests();
    assert.ok(sent.length >= 5 && sent.every((x) => x.headers && x.headers.Authorization === 'Bearer secret-token-1'), 'every geodata request carries the CDE token');
    assert.ok(sent.every((x) => !/secret-token/.test(x.url)), 'never in an address');
    const elsewhere = await opencde.tokenFor(source, 'dataspatium-asset://elsewhere/geo/1.0/x').then(() => null, (e) => e);
    assert.ok(elsewhere && elsewhere.message === t('cdegeo.err.host', { host: 'elsewhere', cde: opencde.hostOf(BASE) }), 'no token for another server: ' + (elsewhere && elsewhere.message));
    const again = await cdeGeo.addSource(cde, { project_id: PROJECT, name: 'Geoprojektet' }, caps);
    assert.equal(again.created, false); assert.equal(again.connector.id, source.id, 'the project\'s source is opened again, not made twice');
    return 'ok';
  }, 30000);

  test('cde geo: the model view offers the geodata of the project a model came from, asks the server only when it is chosen, and has its layers in the list then (P-441)', async (assert) => {
    const mapLayers = await D.ensure(['kontrollera'], () => D.require('ui/bearbeta/map-layers'));
    await connectors.remove(source.id);
    const from = { connectorId: cde.id, projectId: PROJECT, projectName: 'Geoprojektet' };
    let changes = 0;
    const make = (origin) => mapLayers.create({ chosen: new Map(), place: { toTM: (x, y) => [674000 + x, 6580000 + y] }, datasets: [], alive: () => true, changed: () => { changes++; }, cde: origin });
    spy.requests.length = 0;
    const none = (await make(null)).add();
    assert.ok(none && none.hasAttribute('data-model-plan-layer-none'), 'a model of no project is offered nothing');
    const controls = await make(from);
    const sel = /** @type {any} */ (controls.add());
    assert.deepEqual(sel.options.map((x) => x.label).slice(1), [t('model.plan.layer.project', { name: 'Geoprojektet' })]);
    assert.equal(spy.requests.length, 0, 'nothing is asked to show the choice');
    sel.value = sel.options[1].value; sel.dispatchEvent(new Event('change'));
    await waitFor(() => changes > 0, 15000, 'the project\'s layers');
    const again = /** @type {any} */ (controls.add());
    const labels = again.options.map((x) => x.label);
    assert.ok(labels.includes(t('model.plan.layer.served', { name: 'Plan', project: 'Geoprojektet' })) && !labels.includes(t('model.plan.layer.project', { name: 'Geoprojektet' })), labels.join(' | '));
    source = (await connectors.list()).find((c) => c.family && c.family.cde && c.family.cde.projectId === PROJECT);
    assert.ok(source, 'the geodata is a source in Inhämta'); made.push(source.id);
    assert.deepEqual(source.auth, { type: 'oauth2_pkce', via: cde.id });
    return 'ok';
  }, 30000);

  test('cde geo: a layer the server keeps in two versions is shown in the older one from the model view, and says what it knows of a shape (P-441)', async (assert) => {
    const [mapLayers, siteLayers] = await D.ensure(['kontrollera'], () => [D.require('ui/bearbeta/map-layers'), D.require('data/site-layers')]);
    const datasets = D.require('data/datasets'); const o = D.require('data/geo').wgs84ToSweref(17.05, 59.05);
    const chosen = new Map(); let changes = 0; const kept = new Set();
    const controls = await mapLayers.create({ chosen, place: { toTM: (x, y) => [o[0] + x, o[1] + y] }, datasets: [], alive: () => true, changed: () => { changes++; } });
    const said = async () => { const [l] = chosen.values(); const hit = mapLayers.itemAt(chosen.values(), [0, 0], 1); return [l.name, (await siteLayers.factsOf(l.id, hit.item.row)).find((x) => x.label === 'anv').value]; };
    try {
      const add = /** @type {any} */ (controls.add()); const plan = add.options.find((x) => x.label.startsWith('Plan')).value;
      // Refused, the choice has its way on beside the list, which makes the choice again (P-1000).
      const geoApi = D.require('api/families/opencde-geo'); const consent = D.require('platform/consent'); const real = geoApi.layerAround;
      geoApi.layerAround = async () => { throw new consent.ConsentError('api', 'denied'); };
      try { add.value = plan; add.dispatchEvent(new Event('change')); await waitFor(() => changes === 1, 15000, 'the refusal'); } finally { geoApi.layerAround = real; }
      const way = /** @type {any} */ (controls.add()).querySelector('[data-consent-way="api"]'); changes = 0;
      assert.ok(way && !chosen.size, 'Allow internet beside the list');
      document.body.appendChild(way); try { way.click(); await waitFor(() => changes === 1, 15000, 'the layer'); } finally { way.remove(); }
      assert.ok(!/** @type {any} */ (controls.add()).querySelector('[data-consent-way]'), 'gone when it went well');
      kept.add(Array.from(chosen.keys())[0]);
      assert.deepEqual(await said(), ['Plan', 'C'], 'the latest version');
      const pick = /** @type {any} */ (controls.shown().find((e) => e.hasAttribute('data-model-plan-layer-version')));
      assert.deepEqual(pick.options.map((x) => x.value), ['', '1'], 'the latest and the older one');
      spy.requests.length = 0;
      pick.value = '1'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => changes === 2, 15000, 'the older version'); kept.add(Array.from(chosen.keys())[0]);
      assert.equal(new URL(geoRequests().find((x) => /\/items/.test(x.url)).url).searchParams.get('version'), '1');
      assert.deepEqual([chosen.size].concat(await said()), [1, t('model.plan.layer.version.name', { name: 'Plan', n: 1 }), 'B'], 'in the other one\'s place');
      assert.equal(/** @type {any} */ (controls.shown().find((e) => e.hasAttribute('data-model-plan-layer-version'))).value, '1');
    } finally { for (const id of kept) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 30000);

  test('cde geo: the project\'s layers as vector tiles: read with the CDE source\'s sign-in at the standard\'s path, and every request and tile carries the token in a header, never in an address or to another server (PLAN 0 d)', async (assert) => {
    const ogc = D.require('api/ogc-tiles');
    const olv = D.require('viz/ol');
    const logins = D.require('api/map-logins');
    const geo = `${BASE}/geo/1.0/projects/${PROJECT}`;
    const sent = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => { sent.push({ url: String(input), auth: new Headers((init && init.headers) || {}).get('Authorization') || '' }); return realFetch(input, init); };
    try {
      const reader = ogc.client({ via: cde.id });
      const service = await ogc.discover(geo, reader);
      assert.deepEqual(service.sources.map((s) => [s.key, s.kind, s.url]), [[`vector:${PLAN}`, 'vector', `${geo}/collections/${PLAN}/tiles`], [`vector:${POINTS}`, 'vector', `${geo}/collections/${POINTS}/tiles`]], 'the layers at the standard\'s path, since the conformance has geodata tile sets');
      const r = await ogc.resolve((await ogc.tilesets(service.sources[0], reader))[0], service, reader);
      assert.deepEqual([r.vector, r.layers, r.minNativeZoom, r.maxNativeZoom, r.format, r.template], [true, ['plan'], 0, 22, MVT, `${geo}/collections/${PLAN}/tiles/WebMercatorQuad/{z}/{y}/{x}`], 'the levels the server has');
      // One tile through the map's layer, signed in through the CDE source.
      await olv.ensure();
      const proj = olv.projection(3857);
      const vt = olv.layerFactory(proj, false)(r.template, { vector: true, via: cde.id, vectorLayers: r.layers, maxNativeZoom: 22 });
      const tile = { features: null, state: null, setLoader(fn) { this.load = fn; }, setFeatures(f) { this.features = f; }, setState(s) { this.state = s; } };
      vt.getSource().getTileLoadFunction()(tile, `${geo}/collections/${PLAN}/tiles/WebMercatorQuad/3/2/4`);
      tile.load([0, 0, 1, 1], 1, proj);
      await waitFor(() => tile.features || tile.state, 5000, 'the tile');
      assert.deepEqual(tile.features, [], 'an empty tile');
      const ours = sent.filter((x) => x.url.startsWith(geo));
      assert.ok(ours.length >= 5 && ours.every((x) => /^Bearer secret-token-\d+$/.test(x.auth)), 'every request carries the CDE token: ' + JSON.stringify(ours.map((x) => x.auth)));
      assert.ok(ours.some((x) => /\/tiles\/WebMercatorQuad\/3\/2\/4$/.test(x.url)), 'the tile itself');
      assert.ok(sent.every((x) => !/secret-token/.test(x.url)), 'never in an address');
      const other = await logins.fetchVia(cde.id, 'dataspatium-asset://elsewhere/geo/1.0/x').then(() => null, (e) => e);
      assert.ok(other && other.kind === 'auth' && !sent.some((x) => x.url.includes('elsewhere')), 'nothing goes to another server');
    } finally { globalThis.fetch = realFetch; }
    return 'ok';
  }, 30000);

  test('cde geo: a layer of the project is read round a model with the layer\'s own box, and kept as a dataset that can be fetched again (P-441)', async (assert) => {
    const datasets = D.require('data/datasets');
    const layers = await D.ensure(['kontrollera'], () => D.require('data/site-layers'));
    const box = layers.boxAround([674000, 6580000]);
    assert.ok(box[2] - box[0] > 0.017 && box[2] - box[0] < 0.019 && box[3] - box[1] > 0.0089 && box[3] - box[1] < 0.0095, 'half a kilometre each way: ' + box.join(', '));
    spy.requests.length = 0;
    const meta = await cdeGeo.layerAround(source.id, source.endpoints[0].id, box);
    try {
      assert.ok(meta && meta.name === 'Plan' && meta.rowCount === 3, JSON.stringify(meta && [meta.name, meta.rowCount]));
      const first = geoRequests().find((x) => /\/items/.test(x.url));
      const asked = String(new URL(first.url).searchParams.get('bbox')).split(',').map(Number);
      assert.ok(asked.length === 4 && asked.every((v, i) => Math.abs(v - box[i]) < 1e-5), 'the box asked for: ' + asked.join(','));
      assert.ok(first.headers.Authorization.startsWith('Bearer secret-token'), 'with the CDE sign-in');
      assert.deepEqual([meta.source.kind, meta.source.connectorId, meta.source.endpointId], ['api', source.id, source.endpoints[0].id]);
      assert.equal(meta.source.beside, true, 'it lies beside the model it was fetched for: the shell stays there');
    } finally { if (meta) await datasets.remove(meta.id); }
    const gone = await cdeGeo.layerAround(source.id, 'collection-none', box).then(() => null, (e) => e);
    assert.ok(gone && gone.message === t('cdegeo.err.layergone'));
    return 'ok';
  }, 30000);

  test('cde geo: the app\'s GeoPackage of several layers is taken as one by the way in, by its name and its first bytes (P-522)', async (assert) => {
    const kinds = await D.ensure(['export'], () => D.require('io/export-kinds'));
    const bytes = await kinds.writeGeoPackage({ srs: 3006, features: [{ table: 'punkter', geometryType: 'POINT', columns: [{ name: 'namn' }], rows: [{ geometry: { type: 'Point', coordinates: [18.07, 59.33] }, values: ['A'] }] },
      { table: 'ytor', geometryType: 'POLYGON', columns: [{ name: 'namn' }], rows: [{ geometry: { type: 'Polygon', coordinates: [[[18, 59], [18.1, 59], [18.1, 59.1], [18, 59]]] }, values: ['B'] }] }] });
    assert.equal(cdeGeo.typeOf('Projekt.GPKG', bytes), 'gpkg');
    assert.equal(cdeGeo.typeOf('projekt.geojson', bytes), null, 'not under another ending');
    return 'ok';
  }, 30000);

  test('cde geo: the form follows the server: no filter without Basic CQL2 in the conformance, datetime only for a layer whose extent has a time', async (assert) => {
    const names = (ep) => ep.params.filter((p) => !p.hidden).map((p) => p.name);
    const [plan, points, generic] = source.endpoints;
    assert.deepEqual(names(plan), ['bbox', 'version'], 'the plan: no filter, no datetime, a version');
    assert.deepEqual(names(points), ['bbox', 'datetime'], 'the points: their extent has a time, one version only');
    assert.deepEqual(names(generic), ['collection', 'bbox', 'version'], 'a layer by name: no datetime, a version by number');
    assert.equal(geodata.hasFilter(CONF), false); assert.equal(geodata.hasFilter(CONF.concat(FILTER)), true);
    assert.equal(geodata.hasTime({ extent: { temporal: { interval: [[null, null]] } } }), false); assert.equal(geodata.hasTime({ extent: { temporal: { interval: [[null, '2026-01-01']] } } }), true);
    world.filter = true;
    try {
      const r = await geodata.refresh(source);
      source = r.connector;
      assert.deepEqual(names(source.endpoints[0]), ['bbox', 'filter', 'version'], 'with CQL2 the filter is there');
      assert.ok(names(source.endpoints[2]).includes('filter'));
    } finally { world.filter = false; }
    return 'ok';
  }, 30000);

  test('cde geo: a version per layer, ?version= on the items and kept on the next page, the version links and fid_stable', async (assert) => {
    const ep = source.endpoints[0];
    assert.deepEqual(ep.geo.versions.map((x) => x.index), [2, 1]); assert.equal(ep.geo.fidStable, true); assert.equal(ep.geo.previous, 1, 'the predecessor link');
    assert.equal(source.endpoints[1].geo.fidStable, false);
    assert.ok(ep.description.includes(t('cdegeo.fid.stable')) && ep.description.includes(t('cdegeo.versions.count', { n: 2 })), ep.description);
    assert.ok(source.endpoints[1].description.includes(t('cdegeo.fid.rows')), 'a row number said so');
    const version = ep.params.find((p) => p.name === 'version');
    assert.deepEqual(version.options.map((o) => o.value), ['1'], 'the older versions to choose; empty is the latest');
    assert.ok(version.emptyLabel.startsWith(t('cdegeo.version.latest', { n: 2 })), version.emptyLabel);
    spy.requests.length = 0;
    const v1 = await runner.fetchTable(source, ep, { version: '1' });
    assert.equal(v1.rows.length, 3); assert.equal(v1.meta.pages, 2);
    const items = geoRequests().filter((x) => /\/items/.test(x.url)).map((x) => new URL(x.url));
    assert.deepEqual(items.map((u) => u.searchParams.get('version')), ['1', '1'], 'the version on the first page and kept on the next');
    assert.equal(items[1].searchParams.get('offset'), '2', 'the server\'s next link');
    const latest = await cdeGeo.collection(source, PLAN, null);
    assert.deepEqual([latest.versionIndex, latest.fidStable, latest.links], [2, true, { predecessor: 1, successor: null, latest: null }]);
    const old = await cdeGeo.collection(source, PLAN, 1);
    assert.deepEqual([old.versionIndex, old.links], [1, { predecessor: null, successor: 2, latest: 2 }], 'a successor and latest without ?version= are the newest');
    return 'ok';
  }, 30000);

  test('cde geo: two versions compared: added, removed and changed by fid, else by attributes, as a table', async (assert) => {
    const out = await cdeGeo.compare(source, source.endpoints[0], 1, 2);
    assert.equal(out.byFid, true);
    assert.deepEqual(out.counts, { added: 1, removed: 1, changed: 1 });
    const col = (name) => out.columns.indexOf(name);
    const rows = out.rows.map((r) => [r[col('andring')], r[col('fid')], r[col('andrade_kolumner')], r[col('namn')]]);
    assert.deepEqual(rows, [[t('cdegeo.diff.changed'), 1, 'anv', 'A'], [t('cdegeo.diff.added'), 4, null, 'D'], [t('cdegeo.diff.removed'), 3, null, 'C']]);
    assert.ok(out.columns.includes('geometri') && out.rows.every((r) => r[col('geometri')]), 'the geometry, so the answer opens as a map');
    assert.ok(out.meta.label.includes(t('cdegeo.compare.by.fid')), out.meta.label);
    // Without a stable fid: equal attributes are the same feature, and one of them with another geometry is changed.
    const tb = (rows) => ({ columns: ['id', 'namn', 'geometri'], rows });
    const byAttr = cdeGeo.diff(tb([[1, 'A', 'g1'], [2, 'B', 'g2'], [3, 'B', 'g3']]), tb([[7, 'A', 'g1'], [8, 'B', 'g9'], [9, 'C', 'g4']]), { byFid: false });
    assert.deepEqual(byAttr.counts, { added: 1, removed: 1, changed: 1 });
    assert.deepEqual(byAttr.rows.map((r) => [r[0], r[3]]), [[t('cdegeo.diff.changed'), 'B'], [t('cdegeo.diff.added'), 'C'], [t('cdegeo.diff.removed'), 'B']]);
    const none = cdeGeo.diff(tb([[1, 'A', 'g1']]), tb([[5, 'A', 'g1']]), { byFid: false });
    assert.equal(none.rows.length, 0, 'a new row number alone is no change');
    return 'ok';
  }, 30000);

  test('cde geo: a server of the geodata module alone is found through RFC 8414; an upload goes with its digest and idempotency key, is followed until read, gets a new version and is removed with If-Match', async (assert) => {
    only = (await families.createConnector('opencde', { baseUrl: ONLY, clientId: 'dataspatium' })).connector;
    made.push(only.id);
    assert.equal(only.family.geoOnly, true, 'the geodata module alone'); assert.equal(opencde.hasBcf(only), false); assert.equal(opencde.hasDocuments(only), false);
    assert.equal(only.auth.tokenUrl, ONLY + '/foundation/oauth2/token'); assert.equal(only.auth.scope, 'profile documents');
    await opencde.login(only, { popup: fakePopup, redirectUri: REDIRECT });
    assert.equal(world.scope, 'profile documents', 'the documents scope asked for');
    assert.deepEqual(await opencde.currentUser(only), { id: '', name: '' }, 'no service names the user');
    const caps = await opencde.capabilities(only, { force: true });
    assert.equal(cdeGeo.takesFiles(caps), true); assert.equal(cdeGeo.maxFileBytes(caps), 4096);
    const bytes = new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features: ITEMS[1] }));
    spy.requests.length = 0;
    const states = [];
    const up = await cdeGeo.upload(only, P2, { bytes, name: 'plan.geojson', pollMs: 20, onState: (v) => states.push(v.state) });
    const post = spy.requests.find((x) => x.method === 'POST' && /\/files\?name=/.test(x.url));
    assert.ok(post, 'POST …/files?name=');
    assert.equal(new URL(post.url).searchParams.get('name'), 'plan.geojson');
    assert.equal(post.headers['Content-Type'], 'application/geo+json');
    assert.equal(post.headers['Content-Digest'], await digestOf(bytes), 'RFC 9530 digest of the body');
    assert.ok(/^[\x21-\x7e]{1,255}$/.test(post.headers['Idempotency-Key']), 'an idempotency key');
    assert.ok(post.headers.Authorization === 'Bearer secret-token-' + world.tokens && !/secret-token/.test(post.url), 'the bearer token, not in the address');
    assert.deepEqual([up.fileId, up.versionIndex, up.version.state, up.version.layers.length], ['f1', 1, 'done', 1]);
    assert.ok(states.includes('waiting') && states.includes('running') && states[states.length - 1] === 'done', 'followed: ' + states.join(','));
    assert.ok(spy.requests.filter((x) => (x.method || 'GET') === 'GET' && /\/files$/.test(x.url)).length >= 2, 'polled from GET …/files');
    // The same key again gives the first answer: no second file.
    const twice = await cdeGeo.upload(only, P2, { bytes, name: 'plan.geojson', key: post.headers['Idempotency-Key'], pollMs: 20 });
    assert.equal(twice.fileId, 'f1'); assert.equal(world.files.length, 1, 'one file');
    // A new version of the file.
    const next = await cdeGeo.upload(only, P2, { bytes: new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features: ITEMS[2] })), name: 'plan.geojson', fileId: 'f1', pollMs: 20 });
    assert.ok(spy.requests.some((x) => x.method === 'POST' && x.url === `${ONLY}/geo/1.0/projects/${P2}/files/f1/versions`), 'POST …/files/{id}/versions');
    assert.deepEqual([next.fileId, next.versionIndex, next.version.state], ['f1', 2, 'done']);
    // Refused before anything goes: another type than its ending, or larger than the server takes.
    const before = spy.requests.length;
    const wrong = await cdeGeo.upload(only, P2, { bytes, name: 'plan.gpkg' }).catch((e) => e);
    assert.equal(wrong && wrong.message, t('cdegeo.err.type'));
    const big = await cdeGeo.upload(only, P2, { bytes: new TextEncoder().encode('{' + ' '.repeat(5000) + '}'), name: 'stor.geojson' }).catch((e) => e);
    assert.ok(big && big.message === t('cdegeo.err.toolarge', { max: D.require('ui/i18n').formatBytes(4096) }), big && big.message);
    assert.equal(spy.requests.filter((x) => x.method === 'POST').length, spy.requests.slice(0, before).filter((x) => x.method === 'POST').length, 'nothing sent');
    // DELETE with If-Match: an old etag is refused in the user's words, the current one removes the file.
    const stale = await cdeGeo.deleteFile(only, P2, { file_id: 'f1', etag: '"f1-1"' }).catch((e) => e);
    assert.ok(stale && stale.status === 412 && stale.message === t('cdegeo.err.changed'), stale && stale.message);
    const [listed] = await cdeGeo.listFiles(only, P2);
    assert.equal(listed.etag, '"f1-2"');
    await cdeGeo.deleteFile(only, P2, listed);
    const del = spy.requests.filter((x) => x.method === 'DELETE').pop();
    assert.equal(del.headers['If-Match'], '"f1-2"', 'If-Match with the file\'s etag');
    assert.deepEqual(await cdeGeo.listFiles(only, P2), [], 'gone');
    return 'ok';
  }, 60000);

  test('cde geo: a server with the OpenCDE module answers 404 for the files, told in the user\'s words, and an upload there is refused before it goes', async (assert) => {
    const err = await cdeGeo.listFiles(cde, PROJECT).catch((e) => e);
    assert.ok(err && err.status === 404 && err.message === t('cdegeo.err.documents'), err && err.message);
    const before = spy.requests.length;
    const up = await cdeGeo.upload(cde, PROJECT, { bytes: new TextEncoder().encode('{}'), name: 'a.geojson' }).catch((e) => e);
    assert.equal(up && up.message, t('cdegeo.err.documents'));
    assert.ok(!spy.requests.slice(before).some((x) => x.method === 'POST'), 'nothing sent');
    return 'ok';
  }, 30000);

  test('ui: the CDE source shows Projektets geodata and opens the layers as a source; the layer compares two versions; a server of the module alone takes a reviewed copy', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:900px;';
    document.body.appendChild(root);
    let ds = null; let plain = null;
    try {
      const opened = [];
      const view = D.require('ui/api/opencde-view').create({ connector: cde, log() {}, onDataset() {}, onConnector: (c) => opened.push(c) });
      root.appendChild(view.el);
      view.start();
      const panel = await waitFor(() => { const p = root.querySelector('[data-cdegeo-panel]'); return p && !p.hidden && p.querySelector('[data-cdegeo-open]') ? p : null; }, 8000, 'the card Projektets geodata');
      assert.ok(!panel.querySelector('[data-cdegeo-project]'), 'the project comes from the list above');
      assert.ok(!panel.querySelector('[data-cdegeo-upload]'), 'no upload where the Documents API is the way in');
      assert.ok(root.querySelector('[data-opencde-capabilities]').textContent.includes(t('opencde.ext.geo')), 'geodata among the extensions');
      // The button is there before the project list has been read, and is off until then.
      const open = await waitFor(() => { const b = /** @type {any} */ (panel.querySelector('[data-cdegeo-open]')); return b && !b.disabled && !b.hasAttribute('disabled') ? b : null; }, 8000, 'the button on, with a project');
      open.click();
      await waitFor(() => opened.length === 1, 8000, 'the source handed to Inhämta');
      assert.equal(opened[0].id, source.id);
      // Opened again, the layers were read again: the server has no CQL2 now.
      source = opened[0];
      view.destroy(); view.el.remove();
      // The geodata view: the layer's form without filter or datetime, and Jämför versioner under it.
      const got = [];
      const gv = D.require('ui/api/geodata-view').create({ connector: source, log() {}, runFetch: async (job) => { got.push(await job.run(() => {}, new AbortController().signal)); } });
      root.appendChild(gv.el);
      gv.start();
      const item = await waitFor(() => root.querySelector(`[data-geo-layer="${source.endpoints[0].id}"]`), 5000, 'the plan layer');
      assert.ok(root.querySelector('[data-cdegeo-hint]'), 'the line about the sign-in');
      /** @type {HTMLElement} */ (item).click();
      const inspect = gv.inspector();
      const card = await waitFor(() => inspect.querySelector('[data-cdegeo-compare]'), 5000, 'the comparison card');
      const labels = Array.from(inspect.querySelectorAll('[data-geo-form] dm-input, [data-geo-form] dm-select')).map((x) => x.getAttribute('label') || '');
      assert.ok(!labels.some((l) => l.startsWith(t('geodata.param.filter')) || l.startsWith(t('geodata.param.datetime'))), 'no filter or datetime: ' + labels.join(' | '));
      assert.ok(labels.some((l) => l.startsWith(t('cdegeo.param.version'))), 'the version choice');
      assert.equal(/** @type {any} */ (card.querySelector('[data-cdegeo-compare-from]')).value, '1'); assert.equal(/** @type {any} */ (card.querySelector('[data-cdegeo-compare-to]')).value, '2');
      /** @type {HTMLElement} */ (card.querySelector('[data-cdegeo-compare-run]')).click();
      await waitFor(() => got.length === 1, 8000, 'the comparison');
      assert.deepEqual(got[0].table.counts, { added: 1, removed: 1, changed: 1 });
      assert.equal(got[0].source.kind, 'compare'); assert.equal(got[0].name, t('cdegeo.compare.name', { layer: 'Plan', from: 1, to: 2 }));
      gv.destroy(); gv.el.remove();
      // The server of the module alone: a field for the project, the files, and a reviewed copy that goes up and is read.
      ds = await datasets.create({ name: 'Plangränser', columns: [{ name: 'beteckning', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['DP-1', JSON.stringify(square(17, 59))]] });
      plain = await datasets.create({ name: 'Utan geometri', columns: [{ name: 'beteckning', type: 'text' }], rows: [['A']] });
      const ctx = { store: { get: () => ({ datasets: [plain, ds].map((d) => Object.assign({ kind: 'table' }, d)), trash: [] }) }, ui: { dialog: D.require('ui/overlays').dialog } };
      const view2 = D.require('ui/api/opencde-view').create({ connector: only, ctx, log() {}, onDataset() {} });
      root.appendChild(view2.el);
      view2.start();
      // The server lists the user's projects (projects_url): a choice instead of the id field, with what each project holds.
      const choice = /** @type {any} */ (await waitFor(() => view2.el.querySelector('[data-cdegeo-projects="2"]'), 8000, 'the project list'));
      assert.ok(!view2.el.querySelector('[data-cdegeo-project]'), 'no id field when the server lists the projects');
      assert.deepEqual(choice.options.map((o) => o.label), [t('cdegeo.project.none'), 'Annat projekt', 'Planprojektet']);
      choice.value = P2; choice.dispatchEvent(new Event('change', { bubbles: true }));
      const p2 = view2.el.querySelector('[data-cdegeo-panel]');
      const about = await waitFor(() => p2.querySelector('[data-cdegeo-project-about]'), 3000, 'what the project holds');
      assert.ok(about.textContent.includes(t('cdegeo.role.editor')) && about.textContent.includes('2'), about.textContent);
      const asked = spy.requests.filter((x) => /\/geo\/1\.0\/projects$/.test(x.url.split('?')[0]));
      assert.ok(asked.length === 1 && /^Bearer /.test(String((asked[0].headers || {}).Authorization || '')), 'the list asked once, with the sign-in');
      assert.equal(view2.geo().state.ownName, 'Planprojektet', 'the name goes with the source');
      assert.ok(p2.querySelector('[data-cdegeo-upload]') && p2.querySelector('[data-cdegeo-dataset]'), 'the upload with the dataset to send');
      // Only what has a geometry can be sent (J127).
      const picked = await waitFor(() => { const e = /** @type {any} */ (p2.querySelector('[data-cdegeo-dataset]')); return e && e.options.some((o) => o.value === ds.id) ? e : null; }, 5000, 'the table with a geometry');
      assert.ok(!picked.options.some((o) => o.value === plain.id), 'a table without one is not offered: ' + picked.options.map((o) => o.label).join(' | '));
      const geo = view2.geo();
      geo.state.what = 'geojson';
      const ok = await geo.send();
      assert.equal(ok, true, 'sent: ' + geo.state.error);
      await waitFor(() => p2.querySelector('[data-cdegeo-done]') && p2.querySelector('[data-cdegeo-list]'), 8000, 'done and listed');
      assert.ok(p2.querySelector('[data-cdegeo-state="done"]'), 'the file read');
      const post = spy.requests.filter((x) => x.method === 'POST' && /\/files\?name=/.test(x.url)).pop();
      assert.equal(new URL(post.url).searchParams.get('name'), 'Plangränser.geojson');
      assert.ok(/^\s*\{/.test(new TextDecoder().decode(post.body)), 'a GeoJSON copy');
      const file = geo.state.files[0];
      assert.equal(await geo.remove(file, { confirmed: true }), true);
      await waitFor(() => !p2.querySelector('[data-cdegeo-list]'), 5000, 'removed');
      view2.destroy();
      // A server without the list (an older one): the field for the project's id, as before.
      world.noList = true; await opencde.capabilities(only, { force: true });
      const view3 = D.require('ui/api/opencde-view').create({ connector: only, ctx, log() {}, onDataset() {} });
      root.appendChild(view3.el);
      view3.start();
      try { await waitFor(() => view3.el.querySelector('[data-cdegeo-project]'), 8000, 'the project id field without the list'); } finally { world.noList = false; view3.destroy(); }
      return 'ok';
    } finally {
      for (const d of [ds, plain]) if (d) await datasets.remove(d.id).catch(() => {});
      root.remove();
    }
  }, 90000);

  test('cde geo: cleanup', async (assert) => {
    for (const id of made) await connectors.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  });
})();
