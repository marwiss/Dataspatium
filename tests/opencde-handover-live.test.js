// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium closing a project on a real Dataregium and reading what its asset was handed over (Dataregium's step 10 e, K17,
 * SA-319): the handover read with its ETag, a POST without If-Match (428), with a stale one (412) and with a date that does not hold
 * (400 with `field`) refused, the project closed, its containers then marked closed and refusing writes, the tree in Hantera saying
 * so, and the asset's handed-over information read and one file fetched from the server's own path. Closing cannot be undone, so it
 * runs only when the page is served over http and given ?cde=<server>&cdehelper=<helper>&cdeclient=<client id>&cdehandover=<name of
 * a project the run may close>; otherwise it is skipped. The helper (tools/cde-helper.py) plays a manager at the server's own pages,
 * as in tests/opencde-live.test.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const datasets = D.require('data/datasets');
  const places = D.require('platform/storage/places');
  const params = new URLSearchParams(location.search);
  const BASE = (params.get('cde') || '').replace(/\/+$/, '');
  const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, '');
  const CLIENT = params.get('cdeclient') || '';
  const PROJECT_NAME = params.get('cdehandover') || '';
  const REDIRECT = location.origin + '/oauth-callback.html';
  const log = (text) => console.log('DATASPATIUM-LOG: cdehandover ' + text);
  const shared = { connector: null, caps: null, projectId: '', before: null, containers: [], closed: null, created: [] };
  async function helper(path, query) {
    const res = await fetch(`${HELPER}${path}?${new URLSearchParams(query).toString()}`);
    const j = await res.json();
    if (j.error) throw new Error('helper: ' + j.error);
    return j;
  }
  const popup = async (url) => (await helper('/authorize', { url })).callback;
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 1000)); }
  }
  /** A call with the bearer token where the status itself is what is checked. */
  async function raw(method, path, headers, body) {
    const token = await opencde.ensureToken(shared.connector);
    const res = await fetch(BASE + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + token, Accept: 'application/json' }, body ? { 'Content-Type': 'application/json' } : {}, headers || {}), body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, etag: res.headers.get('ETag'), json };
  }
  /** The project's containers, all pages. */
  async function containersOf() {
    const ext = shared.caps.extensions.containers;
    const url = ext.list_url.replace('{project_id}', encodeURIComponent(shared.projectId));
    const out = [];
    for (let skip = 0; skip < 5000; skip += 200) {
      const page = await opencde.api(shared.connector, `${url}?$top=200&$skip=${skip}`, { page: true });
      const list = Array.isArray(page.data) ? page.data : (page.data && Array.isArray(page.data.containers) ? page.data.containers : []);
      out.push(...list);
      if (!page.more || list.length < 200) break;
    }
    return out;
  }
  if (!BASE || !HELPER || !CLIENT || !PROJECT_NAME || !/^https?:$/.test(location.protocol)) {
    test('opencde handover live: skipped', async () => 'skipped: give ?cde=<server>&cdehelper=<helper>&cdeclient=<client id>&cdehandover=<project the run may close>');
    return;
  }

  test('opencde handover live: sign-in, the part in the capabilities and the project open with close among its actions', async (assert) => {
    const disc = await opencde.discover(BASE);
    const res = await families.createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' });
    shared.connector = res.connector;
    if (!shared.connector.auth.authUrl) Object.assign(shared.connector.auth, { authUrl: disc.authUrl, tokenUrl: disc.tokenUrl, revocationUrl: disc.revocationUrl });
    shared.connector = await connectors.save(shared.connector);
    const creds = await opencde.login(shared.connector, { popup, redirectUri: REDIRECT });
    assert.ok(creds.token, 'a token');
    shared.caps = await opencde.capabilities(shared.connector, { force: true });
    const ext = shared.caps.extensions && shared.caps.extensions.containers;
    assert.ok(ext && ext.parts.includes('handover') && ext.handover_url && ext.asset_information_url, 'the handover part with its two addresses: ' + JSON.stringify(ext && ext.parts));
    const mine = (await opencde.projects(shared.connector)).find((p) => p.name === PROJECT_NAME);
    assert.ok(mine, 'project ' + PROJECT_NAME);
    shared.projectId = mine.project_id;
    const got = await opencde.handover(shared.connector, shared.projectId);
    shared.before = got;
    assert.ok(got.etag, 'the handover read with its ETag');
    assert.equal(got.data.state, 'open', 'the project is open: ' + JSON.stringify(got.data).slice(0, 300));
    assert.ok(Array.isArray(got.data.actions) && got.data.actions.includes('close'), 'the person may close it: ' + JSON.stringify(got.data.actions));
    shared.containers = await containersOf();
    const states = shared.containers.map((c) => (c.revision && c.revision.state) || 'wip');
    log(`project ${PROJECT_NAME}: asset ${got.data.asset_id || '(none)'}, containers ${states.join(', ') || '(none)'}`);
    return got.data.asset_id || 'no asset';
  }, 90000);

  test('opencde handover live: no If-Match (428), a stale one (412) and a date in the past (400 with field) are refused', async (assert) => {
    const path = shared.caps.extensions.containers.handover_url.replace('{project_id}', encodeURIComponent(shared.projectId));
    const none = await raw('POST', path, {}, { retain_until: '2036-12-05' });
    assert.equal(none.status, 428, 'without If-Match: ' + JSON.stringify(none.json));
    const stale = await raw('POST', path, { 'If-Match': '"dataspatium-stale"' }, { retain_until: '2036-12-05' });
    assert.ok(stale.status === 412 && stale.json && stale.json.field === 'If-Match', 'a stale ETag: ' + stale.status + ' ' + JSON.stringify(stale.json));
    const past = await opencde.closeProject(shared.connector, shared.projectId, { retain_until: '2001-01-01' }, shared.before.etag).catch((e) => e);
    assert.ok(past.status === 400 && past.field === 'retain_until', 'a date in the past: ' + past.status + ' ' + past.field);
    const still = await opencde.handover(shared.connector, shared.projectId);
    assert.equal(still.data.state, 'open', 'nothing closed by the refusals');
    shared.before = still;
    return 'refused';
  }, 60000);

  test('opencde handover live: the project closes; the published revisions are handed over, the rest are not', async (assert) => {
    const later = new Date(); later.setFullYear(later.getFullYear() + 10);
    const retain = later.toISOString().slice(0, 10);
    const done = await opencde.closeProject(shared.connector, shared.projectId, { retain_until: retain, reason: 'Dataspatiums liveprov av avslutet' }, shared.before.etag);
    const s = done.data || {};
    assert.ok(s.state === 'closed' && s.closed_at && s.retain_until === retain, 'closed with its retention: ' + JSON.stringify(s).slice(0, 300));
    assert.ok(Array.isArray(s.handed_over) && Array.isArray(s.not_handed_over), 'both lists');
    const published = shared.containers.filter((c) => c.revision && c.revision.state === 'published').map((c) => c.document_id).sort();
    if (s.asset_id) assert.deepEqual(s.handed_over.map((x) => x.document_id).sort(), published, 'each published container handed over');
    assert.equal(s.handed_over.length + s.not_handed_over.length, shared.containers.length, 'every container in one list or the other');
    shared.closed = s;
    const again = await opencde.handover(shared.connector, shared.projectId);
    assert.ok(again.data.state === 'closed' && !(again.data.actions || []).includes('close'), 'closed, and no second close');
    log(`closed: ${s.handed_over.length} handed over, ${s.not_handed_over.length} not, kept until ${retain}`);
    return `${s.handed_over.length}/${shared.containers.length}`;
  }, 90000);

  test('opencde handover live: the containers say closed, a write is refused, and the tree in Hantera shows the closed project', async (assert) => {
    const after = await containersOf();
    assert.ok(after.length && after.every((c) => c.handover_state === 'closed'), 'handover_state on each: ' + after.map((c) => c.handover_state).join(', '));
    const one = after[0];
    const read = await opencde.container(shared.connector, shared.projectId, one.document_id);
    const refused = await opencde.updateContainer(shared.connector, shared.projectId, one.document_id, { title: 'Ändrad efter avslutet' }, read.etag).catch((e) => e);
    assert.ok(refused && (refused.status === 409 || refused.status === 403), 'no change after closing: ' + (refused && refused.status));
    const serverPlace = D.require('ui/datasets/server-place');
    const pl = await places.pinServer(shared.connector);
    try {
      const top = await serverPlace.loadChildren({ id: serverPlace.PREFIX + pl.id });
      const project = top.find((r) => r.id.endsWith('|p|' + shared.projectId));
      assert.ok(project, 'the project in the tree');
      const rows = await serverPlace.loadChildren(project);
      assert.ok(rows.some((r) => r.rowAttrs && r.rowAttrs['data-server-info'] === 'closed'), 'the closed row first');
    } finally { await places.forget(pl.id).catch(() => null); }
    return 'read-only';
  }, 60000);

  test('opencde handover live: the asset\'s handed-over information lists the revisions, and one file comes in from the server\'s own path', async (assert) => {
    const s = shared.closed;
    if (!s.asset_id) return 'skipped: the project had no asset, so it was only archived';
    const where = await opencde.projectOrganisation(shared.connector, shared.projectId);
    const org = where.organisation && where.organisation.organisation_id;
    assert.ok(org, 'the project\'s organisation');
    const list = await opencde.assetInformation(shared.connector, org, s.asset_id);
    const ours = list.filter((x) => x.project && x.project.project_id === shared.projectId);
    assert.deepEqual(ours.map((x) => x.document_id).sort(), s.handed_over.map((x) => x.document_id).sort(), 'the same revisions as the close said');
    if (!ours.length) return 'nothing published to hand over';
    const item = ours.find((x) => x.file) || ours[0];
    assert.ok(item.handed_over_at && item.code !== undefined, 'when and which revision: ' + JSON.stringify(item).slice(0, 300));
    const entry = await opencde.assetEntry(shared.connector, org, s.asset_id, item);
    const meta = await opencde.importFile(shared.connector, { project_id: shared.projectId, name: PROJECT_NAME }, entry);
    shared.created.push(meta.id);
    const ds = await waitFor(async () => (await datasets.list()).find((d) => d.id === meta.id), 30000, 'the fetched file');
    assert.ok(ds.source && ds.source.cde && ds.source.cde.documentId === String(item.document_id), 'the dataset remembers the container');
    log(`asset ${s.asset_id}: ${ours.length} handed over; fetched ${entry.filename}`);
    return entry.filename;
  }, 120000);

  test('opencde handover live: clean up', async () => {
    for (const id of shared.created) await datasets.remove(id).catch(() => null);
    if (shared.connector) await opencde.logout(shared.connector).catch(() => null);
    return 'ok';
  }, 30000);
})();
