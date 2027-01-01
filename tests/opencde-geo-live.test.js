// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium against a real Dataregium with its geodata module (part IX of the live suite, run by Dataregium's nightly pair test):
 * with ?cdegeo=1 a server with the OpenCDE module, where a GeoJSON goes up as a document and is read to a layer, and a GeoPackage of
 * two tables (in SWEREF 99 TM) to two; with ?cdegeo=only a
 * server of the geodata module alone, found through RFC 8414, whose projects come from extensions.geo.projects_url and whose files go
 * up through the module's own way in (Content-Digest, Idempotency-Key, a new version, If-Match). Runs only when the page is served over
 * http and given ?cde=<server>&cdehelper=<helper>&cdeclient=<client id>&cdegeo=1|only[&cdeproject=<name>]; otherwise it is skipped.
 * The helper (tools/cde-helper.py) plays the user at the server's own pages, as in tests/opencde-live.test.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const params = new URLSearchParams(location.search);
  const BASE = (params.get('cde') || '').replace(/\/+$/, '');
  const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, '');
  const CLIENT = params.get('cdeclient') || '';
  const GEO = params.get('cdegeo') || '';
  const ONLY = GEO === 'only';
  const PROJECT_NAME = params.get('cdeproject') || 'Dataspatium-prov';
  const REDIRECT = location.origin + '/oauth-callback.html';
  const log = (text) => console.log('DATASPATIUM-LOG: cdegeo ' + text);
  const shared = { connector: null, cdeGeo: null, caps: null, projectId: '', files: [], sources: [] };
  /** A GeoJSON of one point and one polygon in CRS84 at a made-up test site, stamped so that each run's file is its own. */
  const geojson = (stamp, name) => new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { namn: name || 'Provpunkt', prov: stamp }, geometry: { type: 'Point', coordinates: [18.07, 59.33] } },
    { type: 'Feature', properties: { namn: 'Provyta', prov: stamp }, geometry: { type: 'Polygon', coordinates: [[[18.06, 59.32], [18.08, 59.32], [18.08, 59.34], [18.06, 59.34], [18.06, 59.32]]] } }] }));
  /** The app's own GeoPackage (io/export-kinds) of a point table and a polygon table, stored in SWEREF 99 TM, at the same made-up site. */
  const geopackage = (stamp) => D.require('io/export-kinds').writeGeoPackage({ srs: 3006, features: [
    { table: 'provpunkter', geometryType: 'POINT', columns: [{ name: 'namn' }, { name: 'prov' }], rows: [{ geometry: { type: 'Point', coordinates: [18.07, 59.33] }, values: ['Provpunkt', stamp] }] },
    { table: 'provytor', geometryType: 'POLYGON', columns: [{ name: 'namn' }, { name: 'prov' }], rows: [{ geometry: { type: 'Polygon', coordinates: [[[18.06, 59.32], [18.08, 59.32], [18.08, 59.34], [18.06, 59.34], [18.06, 59.32]]] }, values: ['Provyta', stamp] }] }] });
  async function helper(path, query) {
    const res = await fetch(`${HELPER}${path}?${new URLSearchParams(query).toString()}`);
    const j = await res.json();
    if (j.error) throw new Error('helper: ' + j.error);
    return j;
  }
  const popup = async (url) => (await helper('/authorize', { url })).callback;
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 2000)); }
  }
  if (!BASE || !HELPER || !CLIENT || !GEO || !/^https?:$/.test(location.protocol)) {
    test('opencde geo live: skipped', async () => 'skipped: give ?cde=<server>&cdehelper=<helper>&cdeclient=<client id>&cdegeo=1|only');
    return;
  }

  test('opencde geo live: discovery and sign-in (' + (ONLY ? 'the geodata module alone, RFC 8414' : 'with the OpenCDE module') + ')', async (assert) => {
    await D.ensure(['cde', 'sources', 'export'], () => null);
    shared.cdeGeo = D.require('api/families/opencde-geo');
    const disc = await opencde.discover(BASE);
    if (ONLY) assert.ok(disc.geoOnly && !disc.bcfVersions.length && !disc.foundation, 'no Foundation API or BCF: ' + JSON.stringify(disc.apis));
    else assert.ok(disc.apis.bcf || disc.apis.documents, 'the OpenCDE module: ' + JSON.stringify(disc.apis));
    const res = await families.createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' });
    shared.connector = res.connector;
    if (!shared.connector.auth.authUrl) Object.assign(shared.connector.auth, { authUrl: disc.authUrl, tokenUrl: disc.tokenUrl, revocationUrl: disc.revocationUrl });
    shared.connector = await connectors.save(shared.connector);
    const creds = await opencde.login(shared.connector, { popup, redirectUri: REDIRECT });
    assert.ok(creds.token && creds.refreshToken, 'tokens');
    shared.caps = await opencde.capabilities(shared.connector, { force: true });
    assert.ok(shared.cdeGeo.geoOf(shared.caps), 'extensions.geo');
    assert.equal(shared.cdeGeo.takesFiles(shared.caps), ONLY, 'the files come in through the module itself only without the OpenCDE module');
    return 'ok';
  }, 90000);

  test('opencde geo live: the project from ' + (ONLY ? 'the module\'s own list (projects_url)' : 'the BCF API\'s projects'), async (assert) => {
    if (ONLY) {
      const list = await shared.cdeGeo.projects(shared.connector, shared.caps);
      assert.ok(list, 'the server offers projects_url');
      const mine = list.projects.find((p) => p.name === PROJECT_NAME);
      assert.ok(mine, PROJECT_NAME + ' among ' + list.projects.map((p) => p.name).join(', '));
      assert.ok(Number.isInteger(mine.layers) && mine.layers >= 0 && ['viewer', 'contributor', 'editor', 'manager'].includes(mine.role), JSON.stringify(mine));
      assert.ok(list.user && list.user.id, 'the user in the same answer');
      shared.projectId = mine.project_id;
    } else {
      const mine = (await opencde.projects(shared.connector)).find((p) => p.name === PROJECT_NAME);
      assert.ok(mine, 'project ' + PROJECT_NAME);
      shared.projectId = mine.project_id;
    }
    return shared.projectId;
  }, 60000);

  if (ONLY) {
    test('opencde geo live: a GeoJSON goes up with its digest and key, a repetition gives the same file, a new version follows, and If-Match guards the removal', async (assert) => {
      const stamp = new Date().toISOString();
      const key = 'dm-geo-live-' + Math.random().toString(36).slice(2);
      const first = await shared.cdeGeo.upload(shared.connector, shared.projectId, { bytes: geojson(stamp), name: 'dataspatium-geo-prov.geojson', key, pollMs: 2000, timeoutMs: 180000 });
      shared.files.push(first.fileId);
      assert.equal(first.version.state, 'done', 'read: ' + JSON.stringify(first.version));
      const again = await shared.cdeGeo.upload(shared.connector, shared.projectId, { bytes: geojson(stamp), name: 'dataspatium-geo-prov.geojson', key, pollMs: 2000, timeoutMs: 60000 });
      assert.equal(again.fileId, first.fileId, 'the same key gives the first answer again, not a second file');
      const next = await shared.cdeGeo.upload(shared.connector, shared.projectId, { bytes: geojson(stamp, 'Flyttad punkt'), name: 'dataspatium-geo-prov.geojson', fileId: first.fileId, pollMs: 2000, timeoutMs: 180000 });
      assert.equal(next.versionIndex, first.versionIndex + 1, 'the next version');
      const listed = (await shared.cdeGeo.listFiles(shared.connector, shared.projectId)).find((f) => String(f.file_id) === first.fileId);
      assert.ok(listed && listed.etag, 'listed with its etag');
      const stale = await shared.cdeGeo.deleteFile(shared.connector, shared.projectId, { file_id: first.fileId, etag: '"stale"' }).catch((e) => e);
      assert.ok(stale instanceof Error && (stale.status === 412 || /412|ändrats|changed/i.test(stale.message)), 'an old etag is refused: ' + (stale && stale.message));
      shared.etags = { [first.fileId]: listed.etag };
      return 'ok';
    }, 420000);

    test('opencde geo live: a GeoPackage of two tables goes up and is read to two layers', async (assert) => {
      const stamp = new Date().toISOString();
      const up = await shared.cdeGeo.upload(shared.connector, shared.projectId, { bytes: await geopackage(stamp), name: 'dataspatium-gpkg-prov.gpkg', pollMs: 2000, timeoutMs: 180000 });
      shared.files.push(up.fileId);
      const listed = (await shared.cdeGeo.listFiles(shared.connector, shared.projectId)).find((f) => String(f.file_id) === String(up.fileId));
      if (listed) shared.etags[up.fileId] = listed.etag;
      assert.equal(up.version.state, 'done', 'read: ' + JSON.stringify(up.version));
      assert.equal((up.version.layers || []).length, 2, 'a layer per table: ' + JSON.stringify(up.version));
      return 'ok';
    }, 240000);
  } else {
    test('opencde geo live: a GeoJSON goes up as a document and is read to a layer', async (assert) => {
      const stamp = new Date().toISOString();
      const file = new File([geojson(stamp)], 'dataspatium-geo-prov.geojson', { type: 'application/geo+json' });
      const popupUpload = async (url) => (await helper('/upload', { url, project: shared.projectId, title: 'Geodataprov', version: '1' })).callback;
      const version = await opencde.uploadDocument(shared.connector, file, { redirectUri: REDIRECT, popup: popupUpload });
      assert.ok(version && version.document_id, 'the document: ' + JSON.stringify(version));
      shared.documentId = String(version.document_id);
      return 'ok';
    }, 180000);

    test('opencde geo live: a GeoPackage of two tables goes up as a document', async (assert) => {
      const file = new File([await geopackage(new Date().toISOString())], 'dataspatium-gpkg-prov.gpkg', { type: 'application/geopackage+sqlite3' });
      const popupUpload = async (url) => (await helper('/upload', { url, project: shared.projectId, title: 'Geodataprov GeoPackage', version: '1' })).callback;
      const version = await opencde.uploadDocument(shared.connector, file, { redirectUri: REDIRECT, popup: popupUpload });
      assert.ok(version && version.document_id, 'the document: ' + JSON.stringify(version));
      return 'ok';
    }, 180000);
  }

  test('opencde geo live: the project\'s geodata as a source, signed in through the CDE, with the layer and its objects', async (assert) => {
    const r = await shared.cdeGeo.addSource(shared.connector, { project_id: shared.projectId, name: PROJECT_NAME }, shared.caps);
    shared.sources.push(r.connector.id);
    assert.ok(r.connector.auth && r.connector.auth.via === shared.connector.id, 'signs in through the CDE source');
    const dbs = D.require('api/families/databases');
    const base = r.connector.baseUrl.replace(/\/+$/, '');
    const layer = await waitFor(async () => {
      const cols = await dbs.getJson(r.connector, base + '/collections');
      return ((cols && cols.collections) || []).map((c) => c.id).find((id) => /dataspatium-geo-prov/.test(id)) || null;
    }, 240000, 'the layer read from the file');
    const items = await dbs.getJson(r.connector, base + '/collections/' + encodeURIComponent(layer) + '/items?limit=10');
    const kinds = ((items && items.features) || []).map((f) => f.geometry && f.geometry.type).sort();
    assert.ok(kinds.includes('Point') && kinds.includes('Polygon'), 'the point and the polygon: ' + kinds.join(', '));
    log(`layer ${layer}: ${kinds.length} objects`);
    shared.source = r.connector;
    return layer;
  }, 300000);

  test('opencde geo live: the layer read round a model and carried into its coordinates, the point and the area (P-441)', async (assert) => {
    assert.ok(shared.source, 'the source from the test before');
    const siteLayers = await D.ensure(['kontrollera'], () => D.require('data/site-layers'));
    const mapLayers = D.require('ui/bearbeta/map-layers');
    shared.source = (await D.require('api/families/geodata').refresh(shared.source)).connector;
    const endpoint = shared.source.endpoints.find((e) => /^collection-/.test(String(e.id)) && /dataspatium-geo-prov/.test(JSON.stringify(e)));
    assert.ok(endpoint, 'the layer among ' + shared.source.endpoints.map((e) => e.name).join(', '));
    const o = D.require('data/geo').wgs84ToSweref(18.07, 59.33);
    const meta = await shared.cdeGeo.layerAround(shared.source.id, endpoint.id, siteLayers.boxAround(o));
    assert.ok(meta, 'something lies round the model');
    try {
      const layer = await siteLayers.layerOf(meta.id, { toTM: (x, y) => [o[0] + x, o[1] + y], z0: 0 }, { points: true });
      const point = layer.items.find((i) => i.at); const area = layer.items.find((i) => i.area);
      assert.ok(point && Math.hypot(point.at[0], point.at[1]) < 0.5, 'the point at the model\'s origin: ' + JSON.stringify(point));
      assert.ok(area && area.label === 'Provyta' && area.rings[0].length === 5, 'the area with its name: ' + JSON.stringify(area));
      const said = await siteLayers.factsOf(meta.id, mapLayers.itemAt([layer], [100, 100], 1).item.row);
      assert.ok(said.some((x) => x.label === 'namn' && x.value === 'Provyta'), 'what the layer says of the area: ' + JSON.stringify(said));
      const controls = await mapLayers.create({ chosen: new Map(), place: { toTM: (x, y) => [o[0] + x, o[1] + y] }, datasets: [], alive: () => true, changed: () => {}, cde: { connectorId: shared.connector.id, projectId: shared.projectId, projectName: PROJECT_NAME } });
      const labels = /** @type {any} */ (controls.add()).options.map((x) => x.label);
      assert.ok(labels.length > 1 && !labels.includes(D.t('model.plan.layer.project', { name: PROJECT_NAME })), 'the project\'s layers to choose, and no offer to fetch them again: ' + labels.join(' | '));
    } finally { await D.require('data/datasets').remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('opencde geo live: the GeoPackage\'s two layers answer in degrees at the place they were drawn', async (assert) => {
    assert.ok(shared.source, 'the source from the test before');
    const dbs = D.require('api/families/databases');
    const base = shared.source.baseUrl.replace(/\/+$/, '');
    const layers = await waitFor(async () => {
      const cols = await dbs.getJson(shared.source, base + '/collections');
      const ids = ((cols && cols.collections) || []).map((c) => String(c.id));
      const found = ['provpunkter', 'provytor'].map((n) => ids.filter((id) => id.endsWith('.' + n)).pop());
      return found.every(Boolean) ? found : null;
    }, 240000, 'the layers read from the GeoPackage');
    const [points, areas] = await Promise.all(layers.map((id) => dbs.getJson(shared.source, base + '/collections/' + encodeURIComponent(id) + '/items?limit=10')));
    const at = points.features[0].geometry.coordinates;
    assert.ok(Math.abs(at[0] - 18.07) < 1e-5 && Math.abs(at[1] - 59.33) < 1e-5, 'the point: ' + JSON.stringify(at));
    assert.ok(/Polygon$/.test(areas.features[0].geometry.type) && areas.features[0].properties.namn === 'Provyta', 'the polygon: ' + JSON.stringify(areas.features[0]).slice(0, 200));
    return layers.join(', ');
  }, 300000);

  test('opencde geo live: the vector tiles are found by the collection\'s own link and read with the source\'s sign-in (P-312)', async (assert) => {
    assert.ok(shared.source, 'the source from the test before'); const tiles = D.require('api/ogc-tiles'); const reader = tiles.client({ via: shared.connector.id }); const base = shared.source.baseUrl.replace(/\/+$/, '');
    const cols = (await reader.get(base + '/collections')).collections; const links = cols.map((/** @type {any} */ c) => (c.links || []).filter((/** @type {any} */ l) => l.rel === 'http://www.opengis.net/def/rel/ogc/1.0/tilesets-vector')); assert.ok(cols.length && links.every((/** @type {any[]} */ l) => l.length === 1), 'every collection links its tiles: ' + JSON.stringify(cols).slice(0, 900));
    const found = await tiles.discover(base, reader); const one = found.sources.find((/** @type {any} */ s) => s.kind === 'vector' && /dataspatium-geo-prov/.test(s.id)); assert.ok(one && links.flat().some((/** @type {any} */ l) => new URL(l.href, base).href.split('?')[0] === one.url.split('?')[0]), 'by the link: ' + JSON.stringify(found.sources).slice(0, 900));
    const sets = await tiles.tilesets(one, reader); const set = sets.find((/** @type {any} */ s) => s.webMercator); assert.ok(set, JSON.stringify(sets).slice(0, 900)); log(`tiles of ${one.id}: ${one.url}`); return `${found.sources.length} sources`;
  }, 120000);

  test('opencde geo live: cleanup', async (assert) => {
    if (ONLY) for (const id of shared.files) await shared.cdeGeo.deleteFile(shared.connector, shared.projectId, { file_id: id, etag: (shared.etags || {})[id] }).catch((e) => log('remove file: ' + e.message));
    for (const id of shared.sources) await connectors.remove(id).catch(() => {});
    if (shared.connector) { await opencde.logout(shared.connector).catch(() => {}); await connectors.remove(shared.connector.id).catch(() => {}); }
    assert.ok(true);
    return 'ok';
  }, 60000);
})();
