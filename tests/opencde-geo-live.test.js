// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium against a real Dataregium with its geodata module (part IX of the live suite, run by Dataregium's nightly pair test):
 * with ?cdegeo=1 a server with the OpenCDE module, where a GeoJSON goes up as a document and is read to a layer; with ?cdegeo=only a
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
    await D.ensure(['families', 'sources'], () => null);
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
      shared.etag = listed.etag;
      return 'ok';
    }, 420000);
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
    return layer;
  }, 300000);

  test('opencde geo live: cleanup', async (assert) => {
    if (ONLY) for (const id of shared.files) await shared.cdeGeo.deleteFile(shared.connector, shared.projectId, { file_id: id, etag: shared.etag }).catch((e) => log('remove file: ' + e.message));
    for (const id of shared.sources) await connectors.remove(id).catch(() => {});
    if (shared.connector) { await opencde.logout(shared.connector).catch(() => {}); await connectors.remove(shared.connector.id).catch(() => {}); }
    assert.ok(true);
    return 'ok';
  }, 60000);
})();
