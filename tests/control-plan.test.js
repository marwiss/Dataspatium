// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the control plan (data/control-plan, ui/kinds/control-plan; Boverket's proposal B1, UL-66) against a mocked OpenCDE server
 * (a virtual provider and a spy on api/http, no network): a point made in the 3D view keeps the marked elements, the camera and a
 * snapshot in the model's file; the card in Kontrollera lists it, sets its status and opens it in the model; the plan as a BCF file
 * reads back; what leaves is a copy through the review (names pseudonymised or dropped, texts masked, pictures kept or removed);
 * Skicka till CDE sends one topic per point with its viewpoint in the server's own words, then only the status; Hämta status reads it back; the review before sharing sees the names.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const bcfXml = D.require('data/bcf-xml');
  const http = D.require('api/http');
  const fixtures = D.require('tests/fixtures/ifc');
  const BASE = 'dataspatium-asset://tests/controlplan';
  const PROJECT = 'bbbbbbbb-1111-4222-8333-444444444444';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  const buttonIn = (el, text) => Array.from(el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === text);
  const openDialog = () => document.querySelector('dialog[open]');
  const fakePopup = (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const spy = { requests: [] };
  let realRequest = null;
  const spyRequest = (req) => { spy.requests.push(req); return realRequest(req); };
  const last = () => spy.requests[spy.requests.length - 1] || {};
  const bodyOf = (req) => { try { return typeof req.body === 'string' ? JSON.parse(req.body) : null; } catch (_e) { return null; } };
  const json = (data) => ({ kind: 'text', data: JSON.stringify(data) });
  const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-00000000c0c0`;
  const world = { tokens: 0, topics: [], viewpoints: new Map() };
  D.net.virtual('tests/controlplan/', (url) => {
    const u = new URL(url);
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : u.pathname;
    const path = rest.split('?')[0].split('#')[0] || '/';
    const req = last(); const method = (req.method || 'GET').toUpperCase(); const body = bodyOf(req) || {};
    const p = `/bcf/3.0/projects/${PROJECT}`;
    let r;
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', oauth2_pkce_required: true }));
    if (path === '/foundation/oauth2/token') { world.tokens++; return Promise.resolve(json({ access_token: 'a' + world.tokens, refresh_token: 'r' + world.tokens, expires_in: 3600 })); }
    if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'ka', name: 'KA' }));
    if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: PROJECT, name: 'Kontrollprojektet' }]));
    if (path === p) return Promise.resolve(json({ project_id: PROJECT, name: 'Kontrollprojektet', authorization: { project_actions: ['createTopic'] } }));
    if (path === `${p}/extensions`) return Promise.resolve(json({ topic_type: ['Issue', 'Kontrollpunkt'], topic_status: ['Ny kommentar', 'Ska åtgärdas', 'Godkänd'], topic_label: ['Kontrollplan', 'Säkerhet'], stage: ['Före gjutning'], users: ['ka@example.se'], project_actions: ['createTopic'], topic_actions: ['update', 'createViewpoint'] }));
    if (path === `${p}/topics`) {
      if (method === 'POST') { const tp = Object.assign({ guid: uuid(100 + world.topics.length), server_assigned_id: 'KP-' + (1 + world.topics.length), creation_author: 'ka', creation_date: '2026-11-30T10:00:00Z' }, body); world.topics.push(tp); return Promise.resolve(json(tp)); }
      if (u.searchParams.get('$skip') && u.searchParams.get('$skip') !== '0') return Promise.resolve(json([]));
      return Promise.resolve(json(world.topics));
    }
    if ((r = /^\/bcf\/3\.0\/projects\/[^/]+\/topics\/([^/]+)$/.exec(path))) {
      const tp = world.topics.find((x) => x.guid === r[1]);
      if (method === 'PUT' && tp) { Object.assign(tp, body); return Promise.resolve(json(tp)); }
      return Promise.resolve(tp ? json(tp) : { kind: 'text', data: '{"message":"Not Found"}', status: 404 });
    }
    if ((r = /^\/bcf\/3\.0\/projects\/[^/]+\/topics\/([^/]+)\/viewpoints$/.exec(path))) {
      const list = world.viewpoints.get(r[1]) || [];
      if (method === 'POST') { const vp = Object.assign({ guid: uuid(700 + list.length) }, body); list.push(vp); world.viewpoints.set(r[1], list); return Promise.resolve(json({ guid: vp.guid })); }
      return Promise.resolve(json(list));
    }
    return Promise.resolve({ kind: 'text', data: JSON.stringify({ message: 'Not Found' }), status: 404 });
  });
  let connector = null; let model = null; let walls = [];

  test('control plan: points in the model file, the server\'s own words for a topic, and the plan as BCF', async (assert) => {
    const plan = D.require('data/control-plan');
    model = await D.require('io/import').run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Kontrollplanshuset');
    created.push(model.id);
    const cols = await datasets.columns(model.id);
    const g = cols.findIndex((c) => c.name === 'guid'); const typ = cols.findIndex((c) => c.name === 'typ'); const idAt = cols.findIndex((c) => c.name === 'id');
    walls = (await datasets.query(model.id, {})).filter((r) => /wall/i.test(String(r[typ]))).map((r) => ({ id: Number(r[idAt]), guid: String(r[g]) }));
    assert.ok(!(await plan.has(model.id)), 'no plan yet');
    const refused = await plan.add(model.id, { title: '  ' }).catch((e) => e);
    assert.equal(refused.message, t('controlplan.err.title'), 'a point says what is checked');
    const badDate = await plan.add(model.id, { title: 'X', due: '30/11/2026' }).catch((e) => e);
    assert.equal(badDate.message, t('controlplan.err.due'));
    const snap = { bytes: new Uint8Array(await (await new Promise((res) => { const c = document.createElement('canvas'); c.width = 8; c.height = 6; c.toBlob(res, 'image/png'); })).arrayBuffer()), type: 'png' };
    const p = await plan.add(model.id, { title: 'Brandavskiljning', requirement: 'BBR 5:5', who: 'ka@example.se', stage: 'Före gjutning', due: '2026-12-15', elementIds: [walls[0].id], elements: [walls[0].guid], viewpoint: { perspective_camera: { camera_view_point: { x: 10, y: -10, z: 5 }, camera_direction: { x: -0.6, y: 0.6, z: -0.5 }, camera_up_vector: { x: 0, y: 0, z: 1 }, field_of_view: 45, aspect_ratio: 1.6 } }, snapshot: snap });
    assert.equal(p.status, 'open'); assert.deepEqual(p.elements, [walls[0].guid]);
    assert.ok(p.snapshot && p.snapshot.bytes.length === snap.bytes.length, 'the snapshot kept as bytes');
    assert.ok(await plan.has(model.id));
    await plan.setStatus(model.id, p.guid, 'deviation');
    assert.equal((await plan.get(model.id, p.guid)).status, 'deviation');
    assert.ok(/** @type {any} */ (await plan.setStatus(model.id, p.guid, 'whatever').catch((e) => e)) instanceof Error, 'an unknown status is refused');
    const log = await datasets.log(model.id).catch(() => null);
    if (Array.isArray(log)) assert.ok(log.some((e) => e.action === 'control-plan'), 'noted in the history');
    // In the server's own words: its type, the status of the same meaning, its label and stage, its user; the rest in the description.
    const pt = await plan.get(model.id, p.guid);
    const ext = { topic_type: ['Issue', 'Kontrollpunkt'], topic_status: ['Ny kommentar', 'Ska åtgärdas', 'Godkänd'], topic_label: ['Säkerhet'], stage: ['Efter gjutning'], users: ['someone@example.se'] };
    const tp = plan.topicOf(pt, ext);
    assert.equal(tp.topic_type, 'Kontrollpunkt'); assert.equal(tp.topic_status, 'Ska åtgärdas', 'a deviation is work to do');
    assert.ok(!tp.labels && !tp.stage && !tp.assigned_to, 'what the lists lack is not sent as a field');
    assert.ok(tp.description.includes('BBR 5:5') && tp.description.includes('ka@example.se') && tp.description.includes('Före gjutning'), tp.description);
    assert.equal(tp.due_date, '2026-12-15');
    assert.equal(plan.statusOfTopic('Godkänd'), 'done'); assert.equal(plan.statusOfTopic('Ny kommentar'), 'open');
    // The plan as BCF: one topic with its label, its viewpoint's selection and its snapshot.
    const blob = await plan.toBcf(await datasets.get(model.id), await plan.list(model.id), { author: 'Test' });
    const read = await bcfXml.read(new Uint8Array(await blob.arrayBuffer()));
    assert.equal(read.topics.length, 1);
    assert.equal(read.topics[0].title, 'Brandavskiljning');
    assert.deepEqual(read.topics[0].labels, ['Kontrollplan']);
    assert.equal(read.topics[0].topic_status, 'In progress');
    assert.ok(read.components.some((c) => c.ifc_guid === walls[0].guid), 'the wall is the selection');
    assert.equal(read.snapshots.length, 1, 'with its snapshot');
    // The review before anything leaves sees the name under "who".
    const scan = await D.require('data/share-scan').inspect(model.id);
    assert.ok(scan.parts.some((x) => x.id === 'side:' + plan.TABLE), 'the plan\'s names are reviewed: ' + JSON.stringify(scan.parts.map((x) => x.id)));
    // What leaves is a reviewed copy: the name pseudonymised (the same code for the same name) or dropped, personal data in the texts
    // masked, the pictures removed; the stored points stay as they are.
    const shareScan = D.require('data/share-scan');
    const stored = await plan.list(model.id);
    const two = stored.concat([Object.assign({}, stored[0], { guid: 'x', requirement: 'Ring 070-123 45 67 eller skriv till ka@example.se' })]);
    const found = await shareScan.pointFindings(two);
    assert.deepEqual(found, { who: 2, texts: 1, pictures: 2 }, JSON.stringify(found));
    const hashed = await shareScan.cleanPoints(two, { who: 'hash', texts: 'mask', pictures: 'remove' });
    assert.ok(hashed[0].who && hashed[0].who !== 'ka@example.se' && hashed[0].who === hashed[1].who, 'pseudonymised, the same code for the same name: ' + hashed[0].who);
    assert.ok(!hashed[1].requirement.includes('ka@example.se'), 'the text masked: ' + hashed[1].requirement);
    assert.ok(hashed.every((x) => x.snapshot === null), 'the pictures removed');
    assert.equal((await shareScan.cleanPoints(two, { who: 'drop' }))[0].who, '', 'the name dropped');
    assert.equal((await plan.list(model.id))[0].who, 'ka@example.se', 'the stored point is unchanged');
    const noPictures = await bcfXml.read(new Uint8Array(await (await plan.toBcf(await datasets.get(model.id), hashed.slice(0, 1))).arrayBuffer()));
    assert.equal(noPictures.snapshots.length, 0, 'a file without the pictures');
    assert.ok(!JSON.stringify(noPictures.topics).includes('ka@example.se'), 'nor the name');
    await plan.remove(model.id, p.guid);
    assert.equal((await plan.list(model.id)).length, 0);
    return 'ok';
  }, 60000);

  test('control plan: a point from the 3D view, the card in Kontrollera, sent to the CDE and its status read back', async (assert) => {
    const opencde = await D.ensure(['families'], () => D.require('api/families/opencde'));
    const families = D.require('api/families/databases');
    realRequest = http.request; http.request = spyRequest;
    const plan = D.require('data/control-plan');
    try {
      connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'kp-client', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'dataset');
        shell.activate('bearbeta');
        shell.store.set({ selectedId: model.id, openElement: { datasetId: model.id, id: walls[1].id } });
        await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, 'the 3D view');
        const btn = await waitFor(() => root.querySelector('[data-model-control-point] button'), 5000, 'Kontrollpunkt');
        /** @type {any} */ (btn).click();
        const dlg = await waitFor(openDialog, 3000, 'the dialog');
        assert.ok(dlg.textContent.includes(t('controlplan.new.marked', { n: '1' })), 'one marked element');
        const field = (key) => /** @type {any} */ (dlg.querySelector(`[data-control-field="${key}"]`));
        field('title').value = 'Fuktsäkerhet'; field('requirement').value = 'BBR 6:5'; field('who').value = 'ka@example.se'; field('stage').value = 'Före gjutning'; field('due').value = '2026-12-20';
        buttonIn(dlg, t('controlplan.new.create')).click();
        const points = await waitFor(async () => { const l = await plan.list(model.id); return l.length ? l : null; }, 8000, 'the point kept');
        const pt = points[0];
        assert.deepEqual(pt.elements, [walls[1].guid], 'the marked wall');
        assert.ok(pt.viewpoint && pt.viewpoint.perspective_camera && typeof pt.viewpoint.perspective_camera.camera_view_point.x === 'number', 'the camera');
        assert.ok(pt.snapshot && pt.snapshot.bytes.length > 100, 'a snapshot of the view');
        // Kontrollera: the card lists it with its status.
        shell.activate('kontrollera');
        const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-point]') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card');
        assert.ok(card.textContent.includes('Fuktsäkerhet') && card.textContent.includes(t('controlplan.status.open')), card.textContent.slice(0, 300));
        // Skicka till CDE: the review first (the name pseudonymised by default, the pictures said to go unread); then one topic with
        // its viewpoint, made from the reviewed copy.
        /** @type {any} */ (card.querySelector('[data-control-send] button')).click();
        const reviewDlg = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review');
        const whoSel = /** @type {any} */ (reviewDlg.querySelector('[data-review-points="who"]'));
        assert.ok(whoSel && whoSel.value === 'hash' && whoSel.getAttribute('label').includes('ka@example.se'), 'the name, pseudonymised by default');
        assert.ok(reviewDlg.querySelector('[data-review-points="pictures"]') && reviewDlg.querySelector('[data-review-points-unread]'), 'the pictures go along unread');
        buttonIn(reviewDlg, t('review.continue')).click();
        await waitFor(() => world.topics.length === 1, 8000, 'the topic sent');
        const posted = world.topics[0];
        assert.equal(posted.title, 'Fuktsäkerhet'); assert.equal(posted.topic_type, 'Kontrollpunkt'); assert.equal(posted.topic_status, 'Ny kommentar');
        assert.deepEqual(posted.labels, ['Kontrollplan']); assert.equal(posted.stage, 'Före gjutning'); assert.ok(!posted.assigned_to, 'a code is no user of the project'); assert.equal(posted.due_date, '2026-12-20');
        assert.ok(!JSON.stringify(spy.requests.map((r) => r.body || '')).includes('ka@example.se'), 'the name never left');
        assert.equal((await plan.list(model.id))[0].who, 'ka@example.se', 'the stored point keeps it');
        const vp = (world.viewpoints.get(posted.guid) || [])[0];
        assert.ok(vp && vp.snapshot && vp.snapshot.snapshot_data.length > 100 && vp.perspective_camera, 'the viewpoint with its snapshot');
        assert.deepEqual(vp.components.selection.map((c) => c.ifc_guid), [walls[1].guid]);
        await waitFor(() => card.querySelector('[data-control-done]'), 5000, 'done');
        assert.ok((await plan.list(model.id))[0].server.guid === posted.guid, 'the point knows its topic');
        // A new status goes as a PUT that keeps the server's fields; nothing new is created.
        const status = /** @type {any} */ (await waitFor(() => card.querySelector('[data-control-status]'), 5000, 'the status'));
        status.value = 'deviation'; status.dispatchEvent(new Event('change'));
        await waitFor(async () => (await plan.list(model.id))[0].status === 'deviation', 5000, 'the status kept');
        // The card is drawn again when the work is done: the point's badge says so.
        await waitFor(() => { const b = card.querySelector('[data-control-point] dm-badge'); return b && b.textContent === t('controlplan.status.deviation'); }, 5000, 'the card redrawn');
        const sendBtn = card.querySelector('[data-control-send] button');
        /** @type {any} */ (sendBtn).click();
        buttonIn(await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review again'), t('review.continue')).click();
        await waitFor(() => world.topics[0].topic_status === 'Ska åtgärdas', 8000, 'the status on the server');
        assert.equal(world.topics.length, 1, 'no second topic');
        assert.equal(world.topics[0].server_assigned_id, 'KP-1');
        // Hämta status: the server's word comes back as the point's status.
        world.topics[0].topic_status = 'Godkänd';
        await waitFor(() => { const d = card.querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.sent', { created: '0', updated: '1', same: '0' }); }, 5000, 'the second send done');
        /** @type {any} */ (card.querySelector('[data-control-pull] button')).click();
        await waitFor(async () => (await plan.list(model.id))[0].status === 'done', 8000, 'the status read back');
        // Visa i modellen: Bearbeta with the point's elements marked.
        await waitFor(() => { const d = card.querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.pulled', { changed: '1', missing: '0' }); }, 5000, 'the pull done');
        const show = root.querySelector('[data-control-show] button');
        /** @type {any} */ (show).click();
        await waitFor(() => shell.store.get().mode === 'bearbeta' || root.querySelector('[data-model-control-point]'), 8000, 'Bearbeta');
      });
    } finally { http.request = realRequest; }
    return 'ok';
  }, 120000);

  test('control plan: cleanup', async () => {
    if (connector) { const opencde = D.require('api/families/opencde'); await opencde.logout(connector).catch(() => {}); await D.require('api/connectors').remove(connector.id); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    D.require('viz/model-draw').clearCache();
    return 'ok';
  });
})();
