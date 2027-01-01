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
  const world = { tokens: 0, topics: [], viewpoints: new Map(), comments: new Map(), references: [], documents: [] };
  D.net.virtual('tests/controlplan/', (url) => {
    const u = new URL(url);
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : u.pathname;
    const path = rest.split('?')[0].split('#')[0] || '/';
    const req = last(); const method = (req.method || 'GET').toUpperCase(); const body = bodyOf(req) || {};
    const p = `/bcf/3.0/projects/${PROJECT}`;
    let r;
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }] }));
    if (world.kpl) { const answer = kplAnswer(path, method, req, body); if (answer) return answer; }
    if (world.jws) { const answer = jwsAnswer(path, method, req); if (answer) return answer; }
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', oauth2_pkce_required: true }));
    if (path === '/foundation/oauth2/token') { world.tokens++; return Promise.resolve(json({ access_token: 'a' + world.tokens, refresh_token: 'r' + world.tokens, expires_in: 3600 })); }
    if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'ka', name: 'KA' }));
    if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: PROJECT, name: 'Kontrollprojektet' }]));
    if (path === p) return Promise.resolve(json({ project_id: PROJECT, name: 'Kontrollprojektet', authorization: { project_actions: ['createTopic'] } }));
    if (path === `${p}/extensions`) return Promise.resolve(json({ topic_type: ['Issue', 'Kontrollpunkt'], topic_status: ['Ny kommentar', 'Ska åtgärdas', 'Godkänd'], topic_label: ['Kontrollplan', 'Säkerhet'], stage: ['Före gjutning'], users: ['ka@example.se'], project_actions: ['createTopic'], topic_actions: ['update', 'createViewpoint'].concat(world.relations ? ['updateRelatedTopics'] : []) }));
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
    if ((r = /^\/bcf\/3\.0\/projects\/[^/]+\/topics\/([^/]+)\/comments$/.exec(path))) {
      const list = world.comments.get(r[1]) || [];
      if (method === 'POST') { const c = Object.assign({ guid: uuid(900 + list.length), topic_guid: r[1] }, body); list.push(c); world.comments.set(r[1], list); return Promise.resolve(json(c)); }
      return Promise.resolve(json(list));
    }
    if (world.relations && (r = /^\/bcf\/3\.0\/projects\/[^/]+\/topics\/([^/]+)\/related_topics$/.exec(path))) {
      if (method === 'PUT') { world.relations.puts++; world.relations.of.set(r[1], body); }
      return Promise.resolve(json(world.relations.of.get(r[1]) || []));
    }
    if ((r = /^\/bcf\/3\.0\/projects\/[^/]+\/topics\/([^/]+)\/document_references$/.exec(path))) {
      if (method === 'POST') { world.references.push(Object.assign({ topic: r[1] }, body)); return Promise.resolve(json(body)); }
      return Promise.resolve(json(world.references.filter((x) => x.topic === r[1])));
    }
    if (path === `${p}/documents`) { const doc = { guid: uuid(950 + world.documents.length), filename: /filename="([^"]+)"/.exec(String((req.headers || {})['Content-Disposition'] || ''))?.[1] || 'document' }; world.documents.push(doc); return Promise.resolve(json(doc)); }
    if ((r = /^\/bcf\/3\.0\/projects\/[^/]+\/topics\/([^/]+)\/viewpoints$/.exec(path))) {
      const list = world.viewpoints.get(r[1]) || [];
      // As Dataregium has it: a viewpoint needs a camera, a snapshot or both.
      if (method === 'POST' && !body.perspective_camera && !body.orthogonal_camera && !body.snapshot) return Promise.resolve({ kind: 'text', data: '{"message":"a viewpoint needs a camera, a snapshot or both"}', status: 400 });
      if (method === 'POST') { const vp = Object.assign({ guid: uuid(700 + list.length) }, body); list.push(vp); world.viewpoints.set(r[1], list); return Promise.resolve(json({ guid: vp.guid })); }
      return Promise.resolve(json(list));
    }
    return Promise.resolve({ kind: 'text', data: JSON.stringify({ message: 'Not Found' }), status: 404 });
  });
  /** RFC 8785 for what a verifikat holds (strings, integers, arrays, objects, null): sorted keys, no whitespace. */
  const jcs = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(jcs).join(',') + ']' : '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + jcs(v[k])).join(',') + '}');
  const b64url = (bytes) => btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hexOf = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  /** Dataregium's /kpl/1.0 as SA-271 gives it, without the signature routes it had before 0.7.0 (P-311). */
  function kplAnswer(path, method, req, body) {
    const k = world.kpl;
    const ok = (data, extra = {}) => Promise.resolve(Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra));
    let r;
    if (path === '/.well-known/dataregium') return ok({ server: 'Dataregium', extensions: { kpl: { enabled: true, version: '1.0', projects_url: '/kpl/1.0/projects', properties_url: '/kpl/1.0/projects/{project_id}/topics/{topic_id}/properties', templates: ['kontrollplan-pbl'], roles: ['commenter', 'performer'] }, publication: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/publication' } } });
    if (path === '/kpl/1.0/projects') return ok({ user: { id: 'ka', name: 'KA' }, projects: [{ project_id: PROJECT, name: 'Kontrollprojektet', role: 'performer', template: 'kontrollplan-pbl', links: {} }], links: {} });
    if ((r = /^\/kpl\/1\.0\/projects\/[^/]+\/topics\/([^/]+)\/properties$/.exec(path))) {
      const held = k.props.get(r[1]) || { properties: {}, etag: '"e0"' };
      if (method === 'PUT') {
        const ifMatch = (req.headers || {})['If-Match'];
        if (ifMatch && ifMatch !== held.etag) return ok({ message: 'The properties have changed since they were read' }, { status: 412 });
        k.puts.push({ topic: r[1], properties: body.properties, ifMatch });
        k.props.set(r[1], { properties: body.properties, etag: '"e' + (k.puts.length) + '"' });
        return ok({ properties: body.properties }, { headers: { ETag: '"e' + k.puts.length + '"' } });
      }
      return ok({ properties: held.properties }, { headers: { ETag: held.etag } });
    }
    if ((r = /^\/documents\/1\.0\/documents\/([^/]+)\/versions\/(\d+)\/publication$/.exec(path)) && method === 'POST') {
      k.published.push(body);
      return ok(Object.assign({ published_at: '2026-12-01T11:00:00Z', published_by: 'ka', file_name: 'modell.ifczip', sha256: 'ab' }, body));
    }
    return null;
  }
  /**
   * A server that signs as JWS (F266 d, SA-364): its keys as a JWK set on `jwks_url` among the containers' capabilities, the project's
   * documents kept with their bytes, and `world.jws.sign` making the signature documents as the server does when a comment or a
   * version comes in (the test calls it where the server would).
   */
  function jwsAnswer(path, method, req) {
    const k = world.jws;
    const ok = (data, extra = {}) => Promise.resolve(Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra));
    const p = `/bcf/3.0/projects/${PROJECT}`;
    let r;
    if (path === '/.well-known/dataregium') return ok({ server: 'Dataregium', extensions: { containers: { enabled: true, parts: ['containers'], list_url: '/documents/1.0/projects/{project_id}/containers', signing_key_url: '/documents/1.0/signing-key', jwks_url: '/documents/1.0/jwks' } } });
    if (path === '/documents/1.0/jwks') return ok({ keys: k.keys });
    if (path === `${p}/documents` && method === 'GET') return ok(world.documents);
    if (path === `${p}/documents` && method === 'POST') {
      const doc = { guid: uuid(950 + world.documents.length), filename: /filename="([^"]+)"/.exec(String((req.headers || {})['Content-Disposition'] || ''))?.[1] || 'document' };
      world.documents.push(doc);
      k.bytes.set(doc.guid, new Uint8Array(req.body instanceof ArrayBuffer ? req.body : new ArrayBuffer(0)));
      return ok(doc);
    }
    if ((r = /^\/bcf\/3\.0\/projects\/[^/]+\/documents\/([^/]+)$/.exec(path))) {
      const bytes = k.bytes.get(r[1]);
      return Promise.resolve(bytes ? { kind: 'binary', data: bytes.slice().buffer } : { kind: 'text', data: '{"message":"Not Found"}', status: 404 });
    }
    return null;
  }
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
    assert.deepEqual(found, { who: 2, texts: 1, guess: 0, pictures: 2 }, JSON.stringify(found));
    const hashed = await shareScan.cleanPoints(two, { who: 'hash', texts: 'mask', pictures: 'remove' });
    assert.ok(hashed[0].who && hashed[0].who !== 'ka@example.se' && hashed[0].who === hashed[1].who, 'pseudonymised, the same code for the same name: ' + hashed[0].who);
    const people = [{ role: 'ka', name: 'Kim K', initials: 'KK', email: 'k@example.se' }, { role: 'client', name: 'Bo B' }];
    const numbered = shareScan.numberedNames(people);
    const named = await shareScan.cleanPoints([{ who: 'Bo B' }, { who: 'KK' }, { who: 'bo b' }, { who: 'Eva' }], { who: 'hash' }, numbered);
    const person = (n) => t('review.points.person', { n });
    assert.deepEqual(named.map((x) => x.who), [person(1), person(2), person(1), person(3)], 'names a person can read, the same for the same (G100)');
    assert.deepEqual((await shareScan.cleanOrganisation(people, 'hash', numbered)).map((x) => [x.name, x.initials, x.email]), [[person(2), person(2), ''], [person(1), '', '']], 'and in the organisation the same as in the points');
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

  test('control plan: pressed while the model is drawn, and the drawing fails, the dialog still opens, once', async (assert) => {
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw')); const real = draw.render; let fail = /** @type {any} */ (null);
    draw.render = () => new Promise((_resolve, reject) => { fail = reject; });
    try {
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'dataset');
        shell.activate('bearbeta'); shell.store.set({ selectedId: model.id });
        await waitFor(() => fail, 30000, 'the drawing begun');
        const btn = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-control-point] button'), 5000, 'Kontrollpunkt'));
        btn.click(); btn.click(); await new Promise((r) => setTimeout(r, 100)); assert.ok(!openDialog(), 'waits for the view');
        await waitFor(() => { fail(new Error('ingen WebGL')); return openDialog(); }, 5000, 'the dialog without a view'); await new Promise((r) => setTimeout(r, 100));
        assert.equal(document.querySelectorAll('[data-control-dialog]').length, 1, 'one dialog');
      });
    } finally { draw.render = real; }
    return 'ok';
  }, 60000);

  test('control plan: the point has the view it was pressed in, also when the model is drawn anew while the dialog is open', async (assert) => {
    const mod = await D.ensure(['bearbeta', 'kontrollera'], () => D.require('ui/kinds/control-plan')); const plan = D.require('data/control-plan'); const c = document.createElement('canvas'); c.width = 40; c.height = 30; const url = c.toDataURL('image/png'); let gone = false;
    const view = { position: [10, 5, 10], target: [0, 0, 0], fov: 45, aspect: 1.6, projection: 'perspective', ifc: { position: [10, -10, 5], target: [0, 0, 0] } };
    const dialog = { open: async (/** @type {any} */ o) => { document.body.appendChild(o.body); o.body.querySelector('[data-control-field="title"]').value = 'Tätskikt'; o.body.remove(); gone = true; return true; } };
    const pt = await mod.newPoint({ ui: { dialog, toast: { show: () => {} } }, shell: { log: () => {} } }, model, { view: () => (gone ? null : view), png: () => (gone ? '' : url), marked: () => [walls[1].id] });
    try { const kept = (await plan.list(model.id)).find((x) => x.guid === pt.guid); assert.equal(kept.viewpoint.perspective_camera.camera_view_point.x, 10, JSON.stringify(kept.viewpoint)); assert.ok(kept.snapshot && kept.snapshot.bytes.length, 'and its picture'); } finally { await plan.remove(model.id, pt.guid); }
    return 'ok';
  }, 30000);

  test('control plan: a point from the 3D view, the card in Kontrollera, sent to the CDE and its status read back', async (assert) => {
    const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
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
        const dlg = await waitFor(openDialog, 30000, 'the dialog'); // the canvas stands there before the model is drawn, and the dialog waits for the drawing
        assert.ok(dlg.textContent.includes(t('controlplan.new.marked', { n: '1' })), 'one marked element');
        const field = (key) => /** @type {any} */ (dlg.querySelector(`[data-control-field="${key}"]`));
        buttonIn(dlg, t('controlplan.new.create')).click();
        assert.ok(dlg.isConnected && dlg.textContent.includes(t('controlplan.err.title')), 'without a title the dialog stays and says so');
        field('title').value = 'Fuktsäkerhet'; field('requirement').value = 'BBR 6:5'; field('who').value = 'ka@example.se'; field('stage').value = 'Före gjutning'; field('due').value = '2026-12-20';
        buttonIn(dlg, t('controlplan.new.create')).click();
        const points = await waitFor(async () => { const l = await plan.list(model.id); return l.length ? l : null; }, 8000, 'the point kept');
        const pt = points[0];
        assert.deepEqual(pt.elements, [walls[1].guid], 'the marked wall');
        assert.ok(pt.viewpoint && pt.viewpoint.perspective_camera && typeof pt.viewpoint.perspective_camera.camera_view_point.x === 'number', 'the camera: ' + JSON.stringify([pt.viewpoint, !!pt.snapshot, (root.querySelector('.dm-model-canvas') ? 'drawn' : 'no canvas')]));
        assert.ok(pt.snapshot && pt.snapshot.bytes.length > 100, 'a snapshot of the view');
        // Kontrollera: the card lists it with its status.
        shell.activate('kontrollera');
        await D.require('tests/open-check').open(root, 'control-plan');
        // Kontrollera makes the card again when the model's record changes, which the sending does: always the one shown.
        const card = () => /** @type {HTMLElement} */ (root.querySelector('[data-card="control-plan"]'));
        const button = (sel) => waitFor(() => { const c = card(); const x = c && /** @type {any} */ (c.querySelector(sel + ' button')); return x && !x.disabled ? x : null; }, 8000, sel);
        await waitFor(() => card() && card().querySelector('[data-control-point]'), 15000, 'the card');
        assert.ok(card().textContent.includes('Fuktsäkerhet') && card().textContent.includes(t('controlplan.status.open')), card().textContent.slice(0, 300));
        // Skicka till CDE: the review first (the name pseudonymised by default, the pictures said to go unread); then one topic with
        // its viewpoint, made from the reviewed copy.
        (await button('[data-control-send]')).click();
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
        const vp = await waitFor(() => (world.viewpoints.get(posted.guid) || [])[0], 5000, 'the viewpoint, sent after its topic');
        assert.ok(vp.snapshot && vp.snapshot.snapshot_data.length > 100 && vp.perspective_camera, 'the viewpoint with its snapshot');
        assert.deepEqual(vp.components.selection.map((c) => c.ifc_guid), [walls[1].guid]);
        await waitFor(() => card().querySelector('[data-control-done]'), 5000, 'done');
        assert.ok((await plan.list(model.id))[0].server.guid === posted.guid, 'the point knows its topic');
        // The card made again for the model's changed record still says what was sent.
        const was = card();
        shell.store.set({ datasets: shell.store.get().datasets.map((d) => (d.id === model.id ? Object.assign({}, d, { updatedAt: new Date().toISOString() }) : d)) });
        await waitFor(() => card() && card() !== was, 5000, 'the card made again');
        assert.ok(card().querySelector('[data-control-done]'), 'with the outcome of the sending');
        // A new status goes as a PUT that keeps the server's fields; nothing new is created.
        const status = /** @type {any} */ (await waitFor(() => card().querySelector('[data-control-status]'), 5000, 'the status'));
        status.value = 'deviation'; status.dispatchEvent(new Event('change'));
        await waitFor(async () => (await plan.list(model.id))[0].status === 'deviation', 5000, 'the status kept');
        // The card is drawn again when the work is done: the point's badge says so.
        await waitFor(() => { const b = card().querySelector('[data-control-point] dm-badge'); return b && b.textContent === t('controlplan.status.deviation'); }, 5000, 'the card redrawn');
        (await button('[data-control-send]')).click();
        buttonIn(await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review again'), t('review.continue')).click();
        await waitFor(() => world.topics[0].topic_status === 'Ska åtgärdas', 8000, 'the status on the server');
        assert.equal(world.topics.length, 1, 'no second topic');
        assert.equal(world.topics[0].server_assigned_id, 'KP-1');
        // Hämta status: the server's word comes back as the point's status.
        world.topics[0].topic_status = 'Godkänd';
        await waitFor(() => { const d = card().querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.sent', { created: '0', updated: '1', same: '0' }); }, 5000, 'the second send done');
        (await button('[data-control-pull]')).click();
        await waitFor(async () => (await plan.list(model.id))[0].status === 'done', 8000, 'the status read back');
        // Visa i modellen: Bearbeta with the point's elements marked.
        await waitFor(() => { const d = card().querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.pulled', { changed: '1', missing: '0' }); }, 5000, 'the pull done');
        const show = root.querySelector('[data-control-show] button');
        /** @type {any} */ (show).click();
        await waitFor(() => shell.store.get().mode === 'bearbeta' || root.querySelector('[data-model-control-point]'), 8000, 'Bearbeta');
      });
    } finally { http.request = realRequest; }
    return 'ok';
  }, 120000);

  test('control plan (KPL-1): property requirements, method and role, deviations, verifications with attachments, notices and site visits, the checks of the plan, and all of it in BCF and to the CDE', async (assert) => {
    const plan = D.require('data/control-plan');
    const id = model.id;
    realRequest = http.request; http.request = spyRequest;
    try {
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    const a = await plan.add(id, { title: 'Armering före gjutning', properties: [1, 2, 99], requirement: 'EKS 12', basis: 'K-20-1-001', method: 'measure', who: 'E', role: 'contractor', stage: 'Före gjutning', documentation: 'measure', elements: [walls[0].guid], elementIds: [walls[0].id] });
    assert.deepEqual(a.properties, [1, 2], 'only the requirements 1–11');
    assert.equal(a.kind, 'point'); assert.equal(a.method, 'measure'); assert.equal(a.role, 'contractor');
    const b = await plan.add(id, { title: 'Brandtätning', properties: [2] });
    let facts = await plan.info(id);
    let codes = (f) => plan.check(f.points, f.facts).map((x) => `${x.level}:${x.code}${x.guid === b.guid ? '@b' : x.guid === a.guid ? '@a' : ''}`);
    let found = codes({ points: await plan.list(id), facts });
    for (const c of ['info:wording.unknown', 'warn:nonotice', 'warn:novisit', 'warn:noclient', 'error:who@b', 'error:method@b', 'error:requirement@b', 'warn:documentation@b']) assert.ok(found.includes(c), c + ' in ' + found.join(' '));
    assert.ok(!found.some((c) => c.endsWith('@a')), 'the complete point passes: ' + found.join(' '));
    // An application before 1 July 2026: the older wording, where how and against what are not yet required.
    await plan.setInfo(id, { project: { property: 'Kvarnen 1', caseNumber: 'BN 2026-123', action: 'Nybyggnad', applied: '2026-05-04' }, organisation: [
      { role: 'client', name: 'Byggherren AB' }, { role: 'ka', name: 'Kim Karlsson', initials: 'KK' }, { role: 'designer', name: 'Kim Karlsson', initials: 'KK', designed: 'Konstruktion' }, { role: 'contractor', name: 'Erik Entreprenör', initials: 'E' }, { role: 'x', name: '' }] });
    facts = await plan.info(id);
    assert.equal(facts.organisation.length, 4, 'a person without a name is left out');
    assert.equal(plan.wordingOf(facts.project), 'old');
    await plan.add(id, { title: 'Bärande vägg', properties: [1], requirement: 'EKS', method: 'visual', who: 'KK', documentation: 'self' });
    found = codes({ points: await plan.list(id), facts });
    assert.ok(found.includes('info:wording.old') && found.includes('warn:method@b') && found.includes('warn:requirement@b'), 'the older wording warns: ' + found.join(' '));
    assert.ok(found.includes('warn:ka.designer') && found.includes('warn:ka.own') && !found.includes('error:ka.own'), 'the controlling official who has designed is for a person to assess (10 kap. 11 a §): ' + found.join(' '));
    assert.ok(!found.includes('warn:noclient'));
    // A certificate's last day: passed, before the project's end, and long enough.
    const until = (day) => plan.check([], { project: { end: '2027-06-30' }, organisation: [{ role: 'ka', name: 'Kim', certificateUntil: day }] }, '2027-01-01').map((x) => x.code).filter((c) => c.startsWith('certificate'));
    assert.deepEqual([until('2026-12-31'), until('2027-03-01'), until('2027-06-30'), until('')], [['certificate.passed'], ['certificate.ends'], [], []], 'the certificate');
    // The controlling official (10 kap. 9 §), and the start notice before the start and after the technical consultation (3, 18, 23 §§).
    const order = (project, role = 'ka') => plan.check([], { project, organisation: [{ role, name: 'Kim' }] }, '2027-01-01').map((x) => `${x.level}:${x.code}`).filter((c) => /noka|start|consultation/.test(c));
    assert.deepEqual([order({}), order({}, 'client')], [[], ['warn:noka']], 'the controlling official');
    assert.deepEqual([order({ start: '2027-02-01' }), order({ start: '2026-12-01' }), order({ start: '2027-02-01', adopted: '2027-02-10' }), order({ start: '2027-02-10', adopted: '2027-02-01', consultation: '2027-01-20' })], [[], ['error:start.none'], ['error:start.before'], []], 'the start');
    assert.deepEqual([order({ consultation: '2027-01-20' }), order({ consultation: '2026-12-20' }), order({ consultation: '2027-01-20', adopted: '2027-01-10' })], [['info:consultation.ahead'], [], ['warn:consultation.after']], 'the consultation');
    // An expert who has designed or built may not check that work (10 kap. 12 a §).
    const expert = (organisation, who = 'SS') => plan.check([{ kind: 'point', status: 'open', guid: 'g', title: 'Stomme', properties: [1], who, role: 'expert', verifications: [] }], { project: {}, organisation }).filter((x) => x.code === 'expert.own').map((x) => `${x.level}:${x.params.name}`);
    const sam = { role: 'expert', name: 'Sam Sakkunnig', initials: 'SS' };
    assert.deepEqual([expert([sam]), expert([sam, { role: 'designer', name: 'sam sakkunnig' }]), expert([sam, { role: 'contractor', initials: 'SS' }]), expert([Object.assign({ designed: 'Stommen' }, sam)]), expert([sam, { role: 'designer', name: 'Dan' }]), expert([Object.assign({ designed: 'Stommen' }, sam)], 'EE')], [[], ['warn:Sam Sakkunnig'], ['warn:Sam Sakkunnig'], ['warn:Sam Sakkunnig'], [], []], 'the expert');
    // Nor one of the client's, a designer's or a contractor's own company, for the properties 1, 2 and 4 (its second sentence).
    const tied = (role, company, properties = [1]) => plan.check([{ kind: 'point', status: 'open', guid: 'g', title: 'Stomme', properties, who: 'SS', role: 'expert', verifications: [] }], { project: {}, organisation: [Object.assign({ company: 'Bygg AB' }, sam), { role, name: 'Bo', company }] }).some((x) => x.code === 'expert.tied');
    assert.deepEqual([tied('client', 'bygg ab'), tied('designer', 'Bygg AB', [3, 4]), tied('contractor', 'Bygg AB'), tied('contractor', 'Bygg AB', [3, 5]), tied('contractor', 'Annat AB'), tied('contractor', ''), tied('ka', 'Bygg AB')], [true, true, true, false, false, false, false], 'the expert\'s company');
    // The plan secures the ban on distortion and the duty of care too (10 kap. 7 §): such a point needs no property requirement.
    const kept = (requirement) => plan.check([{ kind: 'point', status: 'open', guid: 'g', title: 'x', properties: [], requirement, verifications: [] }], { project: {}, organisation: [] }).some((x) => x.code === 'properties');
    assert.deepEqual(['PBL 8 kap. 13 §', 'Varsamhetskravet', 'PBL 8:17', 'PBL 8 kap. 4 §', 'BBR 8:17', ''].map(kept), [false, false, false, true, true, true], 'what a point without a number concerns');
    // What a row says changed: the rest of it stays, and a requirement written anew lets go of its section.
    const loose = await plan.add(id, { title: 'Ur riskbedömningen', properties: [1], method: 'egen metod', requirement: 'BFS 2024:6', requirementRef: { regulation: 'bfs-2024-6', abbreviation: 'BFS 2024:6', id: '1_1', paragraph: '1_1' }, stage: 'Före gjutning' });
    await plan.edit(id, loose.guid, { who: 'EE', role: 'contractor' });
    let changed = await plan.get(id, loose.guid);
    assert.deepEqual([changed.title, changed.who, changed.role, changed.method, changed.requirement, changed.properties, changed.stage], ['Ur riskbedömningen', 'EE', 'contractor', 'egen metod', 'BFS 2024:6', [1], 'Före gjutning'], 'the person added');
    assert.deepEqual(changed.requirementRef, loose.requirementRef, 'the section kept');
    await plan.edit(id, loose.guid, { requirement: 'Konstruktionshandlingen' });
    changed = await plan.get(id, loose.guid);
    assert.deepEqual([changed.requirement, changed.requirementRef], ['Konstruktionshandlingen', null], 'the section let go');
    await plan.edit(id, loose.guid, { title: ' ' }).then(() => assert.ok(false, 'a row without a name'), (e) => assert.equal(e.message, t('controlplan.err.title')));
    await plan.remove(id, loose.guid);
    // A failed verification, a deviation, and the deviation put right with an attachment.
    await plan.addVerification(id, a.guid, { result: 'fail', value: '18', unit: 'mm', method: 'measure', note: 'Täckskiktet för tunt', who: 'E', date: '2026-12-01' });
    assert.equal((await plan.get(id, a.guid)).status, 'deviation', 'a failed check is a deviation');
    const dev = await plan.addDeviation(id, a.guid, { action: 'Komplettera distanser', who: 'E', due: '2026-12-03' });
    assert.ok(dev.kind === 'deviation' && dev.related === a.guid && dev.elements[0] === walls[0].guid, 'a deviation of its own, linked, about the same elements');
    await plan.addVerification(id, dev.guid, { result: 'pass', value: '32', unit: 'mm', who: 'KK', files: [{ name: 'matning.jpg', type: 'image/jpeg', bytes: new Uint8Array([255, 216, 255, 217]) }] });
    assert.equal((await plan.get(id, dev.guid)).status, 'fixed'); assert.equal((await plan.get(id, a.guid)).status, 'fixed', 'the point is put right with its deviation');
    assert.ok(/** @type {any} */ (await plan.addVerification(id, a.guid, { result: 'maybe' }).catch((e) => e)) instanceof Error, 'a result is required');
    // Notices and site visits.
    const notice = await plan.add(id, { kind: 'notice', title: 'Anmälan om färdig grund', who: 'Byggherren AB', due: '2027-01-10' });
    const visit = await plan.add(id, { kind: 'visit', title: 'Besök när stommen är rest', stage: 'Stomme' });
    await plan.addVerification(id, visit.guid, { result: 'held', note: 'Inga anmärkningar', who: 'Inspektören' });
    assert.equal((await plan.get(id, visit.guid)).status, 'done');
    found = codes({ points: await plan.list(id), facts });
    assert.ok(!found.includes('warn:nonotice') && !found.includes('warn:novisit'), 'notices and visits are there');
    // The plan as BCF: the types, the deviation related to its point, verifications as comments, the attachment as a document, the line.
    const all = await plan.list(id);
    const read = await bcfXml.read(new Uint8Array(await (await plan.toBcf(await datasets.get(id), all)).arrayBuffer()));
    const byTitle = (x) => read.topics.find((tp) => tp.title === x);
    assert.equal(byTitle('Armering före gjutning').topic_type, 'Kontrollpunkt');
    assert.ok(byTitle('Armering före gjutning').labels.includes('Kontrollplan') && byTitle('Armering före gjutning').labels.includes(t('controlplan.label.property', { n: 1 })), 'labels: ' + byTitle('Armering före gjutning').labels.join(', '));
    const devTopic = byTitle(dev.title);
    assert.equal(devTopic.topic_type, 'Avvikelse');
    assert.deepEqual((devTopic.related_topics || []).map((r) => r.related_topic_guid), [a.guid], 'related to its point');
    assert.equal(byTitle(notice.title).topic_type, 'Anmälan till nämnden'); assert.equal(byTitle(visit.title).topic_type, 'Arbetsplatsbesök');
    assert.equal(read.comments.length, 3, 'three verifications as comments');
    assert.ok(read.comments.some((c) => c.comment.includes('18 mm')), 'with the measured value');
    assert.ok(read.documents.some((d) => d.filename === 'matning.jpg'), 'the attachment as a document');
    const line = plan.readLine(byTitle('Armering före gjutning').description);
    assert.ok(line && line.kind === 'point' && line.properties.join() === '1,2' && line.method === 'measure' && line.basis === 'K-20-1-001', 'the machine-readable line: ' + JSON.stringify(line));
    // The review sees the names of the verifications and the attachment.
    const shareScan = D.require('data/share-scan');
    const findings = await shareScan.pointFindings(all);
    assert.ok(findings.who >= 4 && findings.pictures >= 1, JSON.stringify(findings));
    const bare = await shareScan.cleanPoints(all, { who: 'drop', pictures: 'remove' });
    assert.ok(bare.every((x) => !x.who && x.verifications.every((v) => !v.who && !v.files.length)), 'names and attachments out of the copy');
    // To the CDE: topics, verifications as comments, the attachment as a document referred to from its topic.
    world.topics = []; world.comments = new Map(); world.references = []; world.documents = [];
    const sent = await plan.send(connector, PROJECT, id, { points: await shareScan.cleanPoints(all, { who: 'keep', pictures: 'keep' }) });
    assert.equal(sent.created, all.length); assert.equal(sent.comments, 3);
    assert.ok(world.documents.some((d) => d.filename === 'matning.jpg') && world.references.length === 1, 'the attachment went as a document with a reference');
    const devPosted = world.topics.find((x) => x.title === dev.title);
    assert.ok(devPosted.description.includes(a.title), 'the deviation names its point');
    const again = await plan.send(connector, PROJECT, id);
    assert.equal(again.comments, 0, 'a verification goes once'); assert.equal(again.created, 0);
    // Where the person may relate topics, the deviation sent before is related to its point beside what it had there, once (P-2532).
    const [other, pointThere] = [uuid(55), world.topics.find((x) => x.title === a.title).guid];
    world.relations = { puts: 0, of: new Map([[devPosted.guid, [{ related_topic_guid: other }]]]) };
    try {
      await plan.send(connector, PROJECT, id); await plan.send(connector, PROJECT, id);
      assert.deepEqual([world.relations.puts, (world.relations.of.get(devPosted.guid) || []).map((x) => x.related_topic_guid)], [1, [other, pointThere]], 'related once, beside the other');
    } finally { world.relations = null; }
    // The card: the checks, a notice added and carried out.
    await withApp(async (shell, root) => {
      shell.store.set({ selectedId: id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(root, 'control-plan');
      const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-checks]') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card with its checks');
      assert.ok(card.querySelector('[data-control-check="ka.designer"]'), 'the controlling official named');
      assert.ok(card.querySelector(`[data-control-point="${b.guid}"] [data-control-check="who"]`), 'the point\'s own findings under it');
      assert.ok(card.querySelector(`[data-control-point="${a.guid}"] [data-control-props]`).textContent.includes('1, 2'));
      /** @type {any} */ (card.querySelector('[data-control-add="notice"] button')).click();
      const dlg = await waitFor(openDialog, 5000, 'the notice dialog');
      /** @type {any} */ (dlg.querySelector('[data-control-field="title"]')).value = 'Anmälan om färdig stomme';
      buttonIn(dlg, t('controlplan.new.create')).click();
      // The card may have been made again when the model's record changed, and the one taken away draws rows without their buttons.
      const press = await waitFor(() => Array.from(root.querySelectorAll('[data-card="control-plan"] [data-control-kind="notice"]')).filter((x) => x.textContent.includes('färdig stomme')).map((x) => x.querySelector('[data-control-verify] button'))[0], 8000, 'the notice row with its button');
      /** @type {any} */ (press).click();
      const vd = await waitFor(openDialog, 5000, 'the verification dialog');
      buttonIn(vd, t('controlplan.verify.save')).click();
      await waitFor(async () => (await plan.list(id)).some((x) => x.title === 'Anmälan om färdig stomme' && x.status === 'done'), 8000, 'the notice carried out');
    });
    } finally { http.request = realRequest; }
    return 'ok';
  }, 120000);

  /** A virtual Boverkets författningssamling (api/bfs): the base regulations, a search, a regulation and the path to one section. */
  const BFS_BASE = 'dataspatium-asset://tests/bfs';
  const bfsServed = { list: 0, search: [], content: [] };
  const REGS = [
    { id: 'BFS2011-6', forfattning: 'BFS 2011:6', typ: 'grundforfattning', titel: 'Boverkets byggregler (föreskrifter och allmänna råd);', forkortning: 'BBR 18', ikraft: '2011-05-02', upphavdDatum: '2026-10-01', apiHarFulltext: true, dokumentlank: 'https://rinfo.boverket.se/BFS2011-6/pdf/BFS2011-6.pdf' },
    { id: 'BFS2024-7', forfattning: 'BFS 2024:7', typ: 'grundforfattning', titel: 'Boverkets föreskrifter och allmänna råd om säkerhet i händelse av brand i byggnader;', ikraft: '2025-07-01', apiHarFulltext: true, dokumentlank: 'https://rinfo.boverket.se/BFS2024-7/pdf/BFS2024-7.pdf' },
    { id: 'BFS2026-9', forfattning: 'BFS 2026:9', typ: 'grundforfattning', titel: 'Boverkets föreskrifter om energihushållning och värmeisolering i byggnader;', ikraft: '2026-10-01', apiHarFulltext: true },
    { id: 'BFS1993-57', forfattning: 'BFS 1993:57', typ: 'grundforfattning', titel: 'Boverkets byggregler', forkortning: 'BBR 1', ikraft: '1994-01-01', upphavdDatum: '2011-05-02' },
  ];
  D.net.virtual('tests/bfs/', (url) => {
    const u = new URL(url);
    const path = String(url).slice(BFS_BASE.length).split('?')[0];
    const ok = (data) => Promise.resolve({ kind: 'text', data: JSON.stringify(data) });
    if (path === '/forfattningar' && u.searchParams.get('typ') === 'grundforfattning') { bfsServed.list++; return ok(REGS); }
    if (path === '/forfattningar/sok') {
      bfsServed.search.push({ text: u.searchParams.get('text'), grund: u.searchParams.get('grundforfattning') });
      return ok(u.searchParams.get('grundforfattning') === 'BFS 2024:7' ? [{ id: 'BFS2024-7', forfattning: 'BFS 2024:7', typ: 'grundforfattning', utdrag: 'egen brandcell', paragrafer: [{ paragraf: '2-22', rubrik: '22 §', utdrag: 'Brandslussar ska vara utformade som egen brandcell' }] }] : []);
    }
    if (path === '/forfattningar/BFS2024-7') return ok(Object.assign({}, REGS[1], { apiUppdaterat: Date.UTC(2026, 7, 28) }));
    if (path === '/forfattningar/BFS2024-7/innehall') {
      bfsServed.content.push(u.searchParams.get('paragraf'));
      return ok({ kategori: 'rubrik', egenskaper: { paragraf: 'regler', rubrik: 'Regler' }, underavsnitt: [{ kategori: 'rubrik', egenskaper: { paragraf: '2', rubrik: '2 kap. Dimensionerande förutsättningar', niva: 1 }, underavsnitt: [{ kategori: 'rubrik', egenskaper: { rubrik: 'Brandsluss', niva: 3 }, underavsnitt: [{ kategori: 'rubrik', egenskaper: { paragraf: '2-22', rubrik: '22 §', niva: 5 }, underavsnitt: [
        { kategori: 'foreskrift', block: [{ typ: ' text', format: 'html', data: 'Brandslussar ska vara utformade som egen brandcell.' }, { typ: 'listpunkt', format: 'html', data: '2. Med brandgastäthet S<sub>200</sub><img src=x onerror="globalThis.__bfsRan=1">' }] },
        { kategori: 'allmant_rad', block: [{ typ: 'text', format: 'html', data: 'Dörrar bör vara <b>självstängande</b>.' }] }] }] }] }] });
    }
    return Promise.resolve({ kind: 'text', data: '{"message":"Not Found"}', status: 404 });
  });

  test('control plan (KPL-3): requirements from Boverket\'s statute book, the regulations in force on the application date, the section\'s text as plain text with its version and the source named', async (assert) => {
    const plan = D.require('data/control-plan');
    const bfs = D.require('api/bfs');
    const preset = await D.require('api/connectors').get(bfs.CONNECTOR);
    assert.ok(preset && preset.baseUrl === 'https://api.boverket.se/forfattningssamling/v1' && (preset.auth || {}).type === 'none', 'the preset, open and without a key');
    assert.ok(preset.endpoints.find((e) => e.id === 'sok').params.some((x) => x.name === 'grundforfattning') && preset.endpoints.find((e) => e.id === 'innehall').params.some((x) => x.name === 'paragraf'), 'the parameters the plan uses');
    bfs.setConnector(Object.assign({}, preset, { id: 'test-bfs', baseUrl: BFS_BASE }));
    try {
      const after = await bfs.inForce('2026-11-01', { properties: [2] });
      assert.deepEqual(after.map((r) => r.id), ['BFS2024-7', 'BFS2026-9'], 'after 1 October 2026: the new rules, the fire regulation first, BBR repealed');
      const before = await bfs.inForce('2026-05-01', { properties: [2] });
      assert.deepEqual(before.map((r) => r.id), ['BFS2024-7', 'BFS2011-6'], 'a case under the old rules still gets BBR, the energy rules not yet');
      assert.equal(bfsServed.list, 1, 'the list is fetched once');
      assert.ok(/** @type {any} */ (await bfs.search('ab', after[0]).catch((e) => e)).message === t('bfs.err.short'));
      const hits = await bfs.search('brandcell', after[0]);
      assert.deepEqual(hits.map((x) => x.paragraf), ['2-22']);
      assert.deepEqual(bfsServed.search.pop(), { text: 'brandcell', grund: 'BFS 2024:7' }, 'searched within the regulation');
      const sec = await bfs.section(after[0], '2-22');
      assert.equal(bfsServed.content.pop(), '2-22');
      assert.equal(sec.heading, 'Brandsluss', 'the heading in words above the section');
      assert.ok(sec.text.includes('egen brandcell') && sec.text.includes('S200') && sec.text.includes(t('bfs.advice')) && sec.text.includes('självstängande'), sec.text);
      assert.ok(!/[<>]/.test(sec.text), 'plain text, no HTML: ' + sec.text);
      await wait(50);
      assert.ok(!globalThis.__bfsRan, 'nothing in the text ran');
      assert.equal(sec.inForce, '2025-07-01'); assert.equal(sec.updated, '2026-08-28');
      assert.equal(bfs.label(sec), 'BFS 2024:7 2:22 Brandsluss');
      // Kept with a control point, in BCF with the source and the link.
      const p = await plan.add(model.id, { title: 'Brandsluss vid trapphus', properties: [2], method: 'visual', who: 'E', documentation: 'self' });
      await plan.setRequirement(model.id, p.guid, sec);
      const kept = await plan.get(model.id, p.guid);
      assert.equal(kept.requirement, 'BFS 2024:7 2:22 Brandsluss');
      assert.ok(kept.requirementText.includes('egen brandcell') && kept.requirementRef.link === 'https://rinfo.boverket.se/BFS2024-7/pdf/BFS2024-7.pdf');
      const topic = plan.topicOf(kept);
      assert.ok(topic.description.includes('egen brandcell') && topic.description.includes(t('bfs.source.name')), 'the text and the source in the description');
      assert.deepEqual(topic.reference_links, ['https://rinfo.boverket.se/BFS2024-7/pdf/BFS2024-7.pdf']);
      assert.equal(plan.readLine(topic.description).requirementRef.paragraph, '2-22', 'the version in the machine-readable line');
      // The card: the source named, the text without legal force; the picker on the application date.
      await plan.setInfo(model.id, { project: { applied: '2026-11-15' } });
      await withApp(async (shell, root) => {
        shell.store.set({ selectedId: model.id });
        shell.activate('kontrollera');
        await D.require('tests/open-check').open(root, 'control-plan');
        const row = await waitFor(() => root.querySelector(`[data-card="control-plan"] [data-control-point="${p.guid}"] [data-bfs-source]`) && root.querySelector(`[data-control-point="${p.guid}"]`), 15000, 'the row with its source');
        const link = row.querySelector('[data-bfs-source] a');
        assert.ok(link.getAttribute('href') === bfs.SOURCE_URL && link.getAttribute('rel').includes('noopener') && row.querySelector('[data-bfs-source]').textContent.includes(t('bfs.nolegal')), 'the source with its link and the note');
        assert.ok(!row.querySelector('[data-bfs-source] img'), 'no logo');
        /** @type {any} */ (row.querySelector('[data-control-bfs] button')).click();
        const dlg = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-bfs-regulation]') ? d : null; }, 8000, 'the picker');
        assert.ok(dlg.textContent.includes('2026-11-15'), 'on the application date');
        assert.equal(/** @type {any} */ (dlg.querySelector('[data-bfs-regulation]')).value, 'BFS2024-7', 'the fire regulation first');
        /** @type {any} */ (dlg.querySelector('[data-bfs-words]')).value = 'brandcell';
        /** @type {any} */ (dlg.querySelector('[data-bfs-search] button')).click();
        /** @type {any} */ (await waitFor(() => dlg.querySelector('[data-bfs-hit="2-22"]'), 5000, 'the hit')).click();
        await waitFor(() => dlg.querySelector('[data-bfs-text]'), 5000, 'the text');
        assert.ok(dlg.querySelector('[data-bfs-preview] [data-bfs-source]'), 'the source under the text');
        buttonIn(dlg, t('bfs.use')).click();
        await waitFor(() => { const d = root.querySelector('[data-card="control-plan"] [data-control-done]'); return d && d.textContent === t('bfs.saved', { ref: 'BFS 2024:7 2:22 Brandsluss' }); }, 8000, 'saved');
      });
      await plan.remove(model.id, p.guid);
    } finally { bfs.setConnector(null); }
    return 'ok';
  }, 60000);

  test('control plan (KPL-4): the plan as PDF and Word in the municipal column forms and as kontrollplan.json checked against its schema, both from the reviewed copy', async (assert) => {
    const plan = D.require('data/control-plan');
    await D.ensure(['docgen']);
    const cpdoc = D.require('docgen/control-plan-doc');
    const generate = D.require('docgen/generate');
    const docs = D.require('docgen/documents');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    await plan.setInfo(id, { project: { property: 'Kvarnen 1', caseNumber: 'BN 2026-77', action: 'Nybyggnad', applied: '2026-11-15' }, organisation: [{ role: 'client', name: 'Byggherren AB' }, { role: 'ka', name: 'Kim Karlsson', initials: 'KK', certificate: 'SC 1234-56' }, { role: 'contractor', name: 'Erik Entreprenör', initials: 'EE' }] });
    const a = await plan.add(id, { title: 'Armering | täckskikt *före* gjutning', properties: [1], requirement: 'BFS 2024:6', basis: 'K-20-1-001', method: 'measure', who: 'EE', role: 'contractor', stage: 'Före gjutning', documentation: 'measure', elements: [walls[0].guid] });
    await plan.addVerification(id, a.guid, { result: 'pass', value: '32', unit: 'mm', note: 'Uppmätt på tre ställen', who: 'EE', date: '2026-12-01', files: [{ name: 'matning.jpg', type: 'image/jpeg', bytes: new Uint8Array([255, 216, 255, 217]) }] });
    await plan.add(id, { kind: 'notice', title: 'Anmälan om färdig grund', who: 'Byggherren AB', due: '2027-01-10' });
    await plan.add(id, { kind: 'visit', title: 'Besök när stommen är rest', stage: 'Stomme' });
    const templates = (await docs.list()).filter((d) => d.controlplan);
    assert.deepEqual(templates.map((d) => d.id), cpdoc.TEMPLATES, 'three column forms, the agenda, the minutes, the summary and the statement');
    const points = await plan.list(id);
    for (const doc of templates.filter((d) => !/sammanstallning|utlatande/.test(d.id))) {
      const md = await (await generate.generate(doc, id, 'md', { points })).blob.text();
      assert.ok(md.includes('Kvarnen 1') && md.includes('Kim Karlsson') && md.includes('SC 1234-56'), doc.id + ' holds the project and the organisation');
      const html = new DOMParser().parseFromString(await (await generate.generate(doc, id, 'html', { points })).blob.text(), 'text/html');
      const cell = Array.from(html.querySelectorAll('td')).find((td) => td.textContent.includes('Armering | täckskikt *före* gjutning'));
      // The minutes have no table of the points: what was agreed is written there.
      if (!/protokoll/.test(doc.id)) assert.ok(cell && !cell.querySelector('em, strong'), doc.id + ': the text stays text in its own cell, not markup');
      assert.ok(md.includes('Anmälan om färdig grund') && md.includes('Besök när stommen är rest'), doc.id + ': notices and visits');
    }
    const knivsta = await (await generate.generate(await docs.get('builtin-kontrollplan-knivsta'), id, 'md', { points })).blob.text();
    assert.ok(/\| Nr \| Kontrollpunkt \| Kontrolleras mot \| Kontrollmetod \| Initialer \|/.test(knivsta) || /\| No\. \| Control point \|/.test(knivsta), 'Knivsta\'s columns');
    assert.ok(/^\| 1 \|/m.test(knivsta) && !/^\| 0 \|/m.test(knivsta), 'the numbers start at one');
    assert.ok(knivsta.includes(t('controlplan.result.pass') + ', 32 mm'), 'the result with its value');
    const pdf = await generate.generate(await docs.get('builtin-kontrollplan-kalmar'), id, 'pdf', { points });
    assert.ok(pdf.blob.size > 1000 && pdf.filename.endsWith('.pdf'), 'a PDF: ' + pdf.blob.size);
    const docx = await generate.generate(await docs.get('builtin-kontrollplan-haninge'), id, 'docx', { points });
    assert.ok(docx.blob.size > 1000 && docx.filename.endsWith('.docx'), 'a Word document: ' + docx.blob.size);
    // The organisation's names left out of the copy.
    const shareScan = D.require('data/share-scan');
    const facts = await plan.info(id);
    const gone = await shareScan.cleanOrganisation(facts.organisation, 'drop');
    const mdGone = await (await generate.generate(await docs.get('builtin-kontrollplan-kalmar'), id, 'md', { points, organisation: gone })).blob.text();
    assert.ok(!mdGone.includes('Kim Karlsson') && !mdGone.includes('SC 1234-56') && mdGone.includes(t('controlplan.role.ka')), 'names out, roles kept');
    // kontrollplan.json against its schema.
    const schema = await cpdoc.schema();
    assert.equal(schema.properties.format.const, cpdoc.FORMAT);
    const data = cpdoc.toJson(await datasets.get(id), points, facts);
    assert.deepEqual(cpdoc.validate(schema, data), [], 'valid');
    const begun = Object.assign({}, facts, { project: Object.assign({}, facts.project, { consultation: '2026-11-20', adopted: '2026-12-01', decision: 'Startbesked 12', committee: 'Byggnadsnämnden' }) });
    assert.deepEqual(cpdoc.validate(schema, cpdoc.toJson(await datasets.get(id), points, begun)), [], 'and valid when the start notice is given');
    assert.equal(data.wording, 'new'); assert.equal(data.items.length, 3);
    assert.deepEqual(data.items[0].verifications[0].attachments, [{ name: 'matning.jpg', type: 'image/jpeg', size: 4 }], 'attachments by name, type and size');
    const broken = JSON.parse(JSON.stringify(data));
    broken.items[0].kind = 'wish'; broken.items[0].properties = [12]; delete broken.items[1].title; broken.extra = 1; broken.project.applied = '15/11/2026';
    const errors = cpdoc.validate(schema, broken);
    for (const bit of ['$.items[0].kind', '$.items[0].properties[0]', '$.items[1]: title is required', '$: extra is not allowed', '$.project.applied']) assert.ok(errors.some((e) => e.startsWith(bit)), bit + ' in ' + errors.join(' | '));
    // The card: JSON and a document through the review.
    await withApp(async (shell, root) => {
      const real = shell.ctx.services.files.download;
      /** @type {any[]} */ const saved = [];
      shell.ctx.services.files.download = (blob, name) => { saved.push({ blob, name }); };
      try {
        shell.store.set({ selectedId: id });
        shell.activate('kontrollera');
        await D.require('tests/open-check').open(root, 'control-plan');
        // The rows drawn: the buttons are on once the plan is read.
        const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-point]') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card with its rows');
        /** @type {any} */ (card.querySelector('[data-control-json] button')).click();
        const rev = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review');
        const org = /** @type {any} */ (rev.querySelector('[data-review-points="organisation"]'));
        assert.ok(org && org.value === 'keep', 'the organisation\'s names, kept by default');
        org.value = 'hash'; org.dispatchEvent(new Event('change'));
        buttonIn(rev, t('review.continue')).click();
        await waitFor(() => saved.length === 1, 8000, 'the JSON');
        assert.ok(saved[0].name.endsWith('.kontrollplan.json'), saved[0].name);
        const json = JSON.parse(await saved[0].blob.text());
        assert.deepEqual(cpdoc.validate(schema, json), [], 'the file is valid');
        assert.ok(!JSON.stringify(json).includes('Kim Karlsson') && !JSON.stringify(json).includes('"who":"EE"'), 'names pseudonymised in the copy');
        // Kontrollera may have made the card anew meanwhile: the one that stands in the page is the one a person presses.
        const now = await waitFor(() => { const c = root.querySelector('[data-card="control-plan"]'); return c && c.querySelector('[data-control-done]') && c.querySelector('[data-control-doc] button') ? c : null; }, 5000, 'done');
        /** @type {any} */ (now.querySelector('[data-control-doc] button')).click();
        const pick = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-control-doc-template]') ? d : null; }, 5000, 'the template');
        /** @type {any} */ (pick.querySelector('[data-control-doc-format]')).value = 'docx';
        buttonIn(pick, t('controlplan.doc.make')).click();
        const rev2 = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review again');
        buttonIn(rev2, t('review.continue')).click();
        await waitFor(() => saved.length === 2, 20000, 'the document');
        assert.ok(saved[1].name.endsWith('.docx') && saved[1].blob.size > 1000, saved[1].name);
      } finally { shell.ctx.services.files.download = real; }
    });
    return 'ok';
  }, 120000);

  test('control plan (KPL-5, KPL-6): on a server with Dataregium\'s control plans, the role, the fields BCF has no place for with If-Match, no signature asked of the server, and the committee\'s decision with a publication', async (assert) => {
    const plan = D.require('data/control-plan');
    const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
    const kpl = D.require('api/families/kpl');
    world.kpl = { props: new Map(), puts: [], published: [] };
    world.topics = []; world.comments = new Map(); world.references = []; world.documents = [];
    realRequest = http.request; http.request = spyRequest;
    const id = model.id;
    try {
      await opencde.capabilities(connector, { force: true });
      const before = spy.requests.length;
      assert.ok(await kpl.extension(connector), 'the extension announced');
      assert.equal(await kpl.roleIn(connector, PROJECT), 'performer', 'the role in the project');
      for (const p of await plan.list(id)) await plan.remove(id, p.guid);
      await plan.setInfo(id, { project: { applied: '2026-11-15' }, organisation: [{ role: 'contractor', name: 'Erik Entreprenör', initials: 'EE', certificate: 'C-77' }] });
      const a = await plan.add(id, { title: 'Täckskikt', properties: [1, 2], requirement: 'BFS 2024:6', basis: 'K-20-1-001', method: 'measure', who: 'EE', role: 'contractor', stage: 'Före gjutning', documentation: 'measure' });
      await plan.addVerification(id, a.guid, { result: 'pass', value: '32,5', unit: 'mm', who: 'EE', date: '2026-12-01' });
      const sent = await plan.send(connector, PROJECT, id);
      assert.equal(sent.created, 1); assert.equal(sent.comments, 1); assert.equal(sent.properties, 1);
      const topic = world.topics[0];
      const put = world.kpl.puts[0];
      assert.equal(put.topic, topic.guid); assert.equal(put.ifMatch, '"e0"', 'If-Match with the ETag read');
      assert.deepEqual(put.properties, { requirements: [1, 2], requirement_refs: [{ source: 'BFS 2024:6', section: '', version: '' }], method: t('controlplan.method.measure'), stage: 'Före gjutning', basis: 'K-20-1-001', documentation: t('controlplan.doc.measure'), measured_value: { value: 32.5, unit: 'mm' }, certificate_number: 'C-77' }, JSON.stringify(put.properties));
      const again = await plan.send(connector, PROJECT, id);
      assert.equal(again.properties, 0, 'the same fields are not sent again'); assert.equal(again.comments, 0);
      // Broken off after the topic was made: the next sending goes on with the same topic.
      const cut = await plan.add(id, { title: 'Avbruten', elements: [walls[0].guid], stage: 'Före gjutning' }); const links = []; const had = world.topics.length;
      await assert.throws(() => plan.send(connector, PROJECT, id, { link: async () => { throw new Error('avbrott'); } }), /avbrott/);
      const resumed = await plan.send(connector, PROJECT, id, { link: async (tp) => { links.push(tp.guid); } });
      assert.deepEqual([world.topics.length - had, resumed.created, links.length], [1, 0, 1], 'one topic, with its link'); await plan.send(connector, PROJECT, id, { link: async (tp) => { links.push(tp.guid); } }); assert.equal(links.length, 1, 'once');
      const seen = world.viewpoints.get(links[0]) || []; assert.ok(seen.length === 1 && seen[0].perspective_camera && seen[0].components.selection[0].ifc_guid === walls[0].guid, 'a row with elements and no view of its own goes with a camera on them (P-2532): ' + JSON.stringify(seen));
      world.topics = world.topics.filter((x) => x.guid !== links[0]); await plan.remove(id, cut.guid);
      const stale = await kpl.putProperties(connector, PROJECT, topic.guid, { stage: 'x' }, '"e0"').catch((e) => e);
      assert.equal(stale.status, 412, 'a stale ETag is refused');
      // A server without a JWK set signs nothing the app can check, and none of the old signature routes is asked (P-311).
      const pulled = await plan.pull(connector, PROJECT, id);
      const v = (await plan.list(id))[0].verifications[0];
      assert.ok(!pulled.verified && !pulled.failed && !pulled.unsupported && !v.server.signature && !v.server.jws, JSON.stringify(pulled));
      assert.equal(spy.requests.slice(before).filter((r) => /signature$|signing-key$/.test(String(r.url).split('?')[0])).length, 0, 'the old routes');
      // The card: the role.
      await withApp(async (shell, root) => {
        shell.store.set({ selectedId: id });
        shell.activate('kontrollera');
        await D.require('tests/open-check').open(root, 'control-plan');
        const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-point]') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card');
        assert.ok(!card.querySelector('[data-control-signature]'), 'no signature, no badge');
        /** @type {any} */ (card.querySelector('[data-control-pull] button')).click();
        await waitFor(() => card.querySelector('[data-control-role="performer"]'), 8000, 'the role shown');
      });
      // KPL-6: the committee's decision with a publication.
      await opencde.publish(connector, 'doc-1', 2, { decision_case: 'BN 2026-123', decision_date: '2026-11-30' });
      assert.deepEqual(world.kpl.published.pop(), { decision_case: 'BN 2026-123', decision_date: '2026-11-30' });
      await opencde.publish(connector, 'doc-1', 2, { decision_case: 'B'.repeat(140) });
      assert.equal(world.kpl.published.pop().decision_case.length, 100, 'no more than the server takes');
      await opencde.publish(connector, 'doc-1', 3, { decision_case: '', decision_date: '30/11' });
      assert.deepEqual(world.kpl.published.pop(), {}, 'nothing empty or malformed goes');
    } finally { http.request = realRequest; world.kpl = null; await opencde.capabilities(connector, { force: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('control plan: a point whose elements have no shape says their GlobalIds in its description, in the BCF file and on the server, and gets no view made up (P-2572)', async (assert) => {
    const plan = D.require('data/control-plan'); const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde')); const f = D.require('tests/fixtures/small-ifc').start({ name: 'utan-form.ifc' });
    const guids = [f.G(), f.G()]; const bare = guids.map((g, i) => f.add(`IFCWALL('${g}',$,'Utan form ${i + 1}',$,$,#${f.place(i * 5)},$,$,$)`)); const solid = f.G(); f.contain(f.storeys[0], bare.concat(f.add(`IFCWALL('${solid}',$,'Med form',$,$,#${f.place(20)},#${f.box(4, 0.3, 2.6)},$,$)`)));
    const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Utan form'); world.topics = []; world.viewpoints = new Map(); world.comments = new Map(); world.references = []; world.documents = []; realRequest = http.request; http.request = spyRequest;
    try {
      await plan.add(ds.id, { title: 'Brandtätning', elements: guids }); await plan.add(ds.id, { title: 'Båda slagen', elements: [guids[0], solid] }); const rows = await plan.list(ds.id);
      const named = (/** @type {any} */ topic) => (plan.readLine(topic.description) || {}).elements; const by = (/** @type {any[]} */ list, /** @type {string} */ title) => list.find((x) => x.title === title);
      const zip = new Uint8Array(await (await plan.toBcf(await datasets.get(ds.id), rows)).arrayBuffer()); const read = await bcfXml.read(zip);
      assert.deepEqual(named(by(read.topics, 'Brandtätning')).sort(), guids.slice().sort(), 'in the file'); assert.equal(named(by(read.topics, 'Båda slagen')), undefined, 'one with a shape among them has a view instead');
      const lost = guids.filter((g) => !read.components.some((/** @type {any} */ c) => c.ifc_guid === g)); assert.deepEqual([lost.includes(guids[0]), read.components.some((/** @type {any} */ c) => c.ifc_guid === solid)], [false, true], 'and that view chooses both of its own: ' + JSON.stringify(read.components));
      const sent = await plan.send(connector, PROJECT, ds.id); assert.equal(sent.created, 2); const [topic, both] = ['Brandtätning', 'Båda slagen'].map((x) => by(world.topics, x));
      assert.deepEqual(named(topic).sort(), guids.slice().sort(), 'on the server'); assert.equal((world.viewpoints.get(topic.guid) || []).length, 0, 'without a view'); const seen = world.viewpoints.get(both.guid) || []; assert.ok(seen.length === 1 && seen[0].perspective_camera && seen[0].components.selection.length === 2, JSON.stringify(seen));
      const again = await plan.send(connector, PROJECT, ds.id); assert.deepEqual([again.created, again.same + again.updated, (world.viewpoints.get(topic.guid) || []).length], [0, 2, 0], 'nothing twice');
      // More than the description names: how many there are is said (P-2572).
      const many = plan.topicOf(Object.assign({}, rows[0], { elements: Array.from({ length: 130 }, () => f.G()) })); assert.equal(named(many).length, 100); assert.ok(many.description.includes(t('controlplan.bcf.elements.cut', { n: 130, most: 100 })), many.description);
    } finally { http.request = realRequest; world.topics = []; await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('control plan (KPL-8): the plan goes to the phone as a form listed by stage, a QR code opens a point, a row with a photo comes back, and Från telefonen makes it a verifikat and a deviation', async (assert) => {
    const plan = D.require('data/control-plan');
    const mobile = D.require('mobile/app');
    const mfield = D.require('mobile/field');
    const share = D.require('ui/share/bundle');
    const fieldForm = D.require('data/field-form');
    const idb = D.require('platform/storage/idb');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    const a = await plan.add(id, { title: 'Armering före gjutning', properties: [1], method: 'measure', who: 'EE', stage: 'Före gjutning', requirement: 'EKS' });
    const b = await plan.add(id, { title: 'Fuktmätning i bjälklag', properties: [3], method: 'measure', who: 'EE', stage: 'Före inbyggnad' });
    const visit = await plan.add(id, { kind: 'visit', title: 'Besök när stommen är rest', stage: 'Före inbyggnad' });
    const desk = document.createElement('div'); desk.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:1000px;'; document.body.appendChild(desk);
    const phone = document.createElement('div'); phone.style.cssText = 'position:absolute; left:-10000px; top:0; width:360px; height:800px;'; document.body.appendChild(phone);
    const press = (rootEl, label) => { const x = Array.from(rootEl.querySelectorAll('dm-button')).find((d) => d.getAttribute('label') === label); if (!x) throw new Error('no button: ' + label); /** @type {HTMLElement} */ (x.querySelector('button')).click(); };
    const lastAction = (dlg) => /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button button')).pop()).click();
    let app = null; let form = null; let tableId = null;
    /** @type {any[]} */ const saved = [];
    history.replaceState(null, '', location.pathname + location.search);
    try {
      assert.equal(mfield.pointOfCode('dataspatium-kp:' + a.guid.toUpperCase()), a.guid, 'a point\'s code read'); assert.equal(mfield.pointOfCode('https://x/#o=abc'), null);
      const shell = await D.require('app').start(desk);
      const real = shell.ctx.services.files.download;
      shell.ctx.services.files.download = (blob, name) => { saved.push({ blob, name }); };
      shell.store.set({ selectedId: id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(desk, 'control-plan');
      const card = await waitFor(() => desk.querySelector('[data-card="control-plan"] [data-control-point]') && desk.querySelector('[data-card="control-plan"]'), 15000, 'the card');
      // The QR sheet: one code per point and visit, through the review.
      /** @type {any} */ (card.querySelector('[data-control-qr] button')).click();
      buttonIn(await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review'), t('review.continue')).click();
      await waitFor(() => saved.length === 1, 15000, 'the QR page');
      const page = new DOMParser().parseFromString(await saved[0].blob.text(), 'text/html');
      assert.deepEqual(Array.from(page.querySelectorAll('section[data-kp]')).map((x) => x.getAttribute('data-kp')), [a.guid, b.guid, visit.guid], 'a code per point and visit');
      assert.ok(Array.from(page.querySelectorAll('img')).every((img) => /^data:image\/png;base64,/.test(img.getAttribute('src'))) && !page.querySelector('script'), 'pictures only');
      // To the phone, through the review.
      await waitFor(() => card.querySelector('[data-control-done]'), 5000, 'done');
      /** @type {any} */ (card.querySelector('[data-control-phone] button')).click();
      buttonIn(await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 5000, 'the review again'), t('review.continue')).click();
      const pending = await waitFor(() => shell.store.get().devicesPending, 15000, 'the form for the phone');
      assert.equal(pending.kind, 'field-form');
      const pack = await fieldForm.readPackage(pending.blob);
      form = pack.manifest.form;
      tableId = form.datasetId;
      assert.equal(form.controlPlan.modelId, id);
      assert.deepEqual(form.controlPlan.points.map((x) => x.guid), [a.guid, b.guid, visit.guid]);
      assert.deepEqual(form.fields.find((f) => f.name === 'punkt').options.map((o) => o.value), [a.guid, b.guid, visit.guid], 'the point as a choice');
      assert.ok(form.fields.find((f) => f.name === 'resultat').required && form.photo === 'optional', 'a result is required, photos are optional');
      shell.store.set({ devicesPending: null });
      // On the phone: the points by stage, one chosen, a failed check with a photo and an action.
      app = await mobile.start(phone, { hash: '' });
      const kept = await mobile.keep(pending.blob, pending.name, 'Datorn');
      app.state.bundles = await mobile.listBundles();
      await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((x) => x.kind === 'form' && x.form.id === form.id));
      const list = await waitFor(() => phone.querySelector('[data-kp-points]'), 5000, 'the points');
      assert.deepEqual(Array.from(list.querySelectorAll('[data-kp-stage]')).map((x) => x.getAttribute('data-kp-stage')), ['Före gjutning', 'Före inbyggnad'], 'by stage');
      /** @type {any} */ (list.querySelector(`[data-kp-point="${a.guid}"]`)).click();
      await waitFor(() => phone.querySelector(`[data-kp-head="${a.guid}"]`), 5000, 'the point over the row');
      assert.equal(/** @type {any} */ (phone.querySelector('[data-field="punkt"]')).value, a.guid, 'the point chosen');
      const set = (name, value) => { const el = /** @type {any} */ (phone.querySelector(`[data-field="${name}"]`)); el.value = value; el.dispatchEvent(new Event(el.tagName === 'DM-SELECT' ? 'change' : 'input', { bubbles: true })); };
      set('resultat', 'fail'); set('matvarde', '18'); set('enhet', 'mm'); set('anmarkning', 'Täckskiktet för tunt'); set('atgard', 'Komplettera distanser');
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 150; canvas.getContext('2d').fillRect(10, 10, 50, 50);
      const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      await app.field.addPhotos([new File([jpg], 'kontroll.jpg', { type: 'image/jpeg' })]);
      press(phone, t('common.save'));
      await waitFor(() => app.field.rows.length === 1, 8000, 'kept');
      await waitFor(() => phone.querySelector(`[data-kp-point="${a.guid}"]`), 5000, 'back on the list');
      assert.ok(phone.querySelector(`[data-kp-point="${a.guid}"]`).textContent.includes(t('controlplan.m.rows', { n: '1' })), 'the point counts its row');
      // Back to the computer, and Från telefonen.
      const items = await app.field.packages(app.field.rows);
      const opening = share.receiveFile(shell.ctx, new File([items[0].data], items[0].name, { type: 'application/zip' }));
      lastAction(await waitFor(() => document.querySelector('dialog[open]'), 8000, 'the rows'));
      await opening;
      shell.store.set({ selectedId: id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(desk, 'control-plan');
      const card2 = await waitFor(() => desk.querySelector('[data-card="control-plan"] [data-control-point]') && desk.querySelector('[data-card="control-plan"]'), 15000, 'the card again');
      /** @type {any} */ (card2.querySelector('[data-control-fromphone] button')).click();
      await waitFor(() => { const d = card2.querySelector('[data-control-done]'); return d && d.textContent.startsWith(t('controlplan.phone.taken', { n: '1', photos: '1', deviations: '1', unknown: '0' }).slice(0, 10)) ? d : null; }, 15000, 'taken');
      const rows = await plan.list(id);
      const point = rows.find((x) => x.guid === a.guid);
      assert.equal(point.verifications.length, 1);
      const v = point.verifications[0];
      assert.ok(v.result === 'fail' && v.value === '18' && v.unit === 'mm' && v.note === 'Täckskiktet för tunt', JSON.stringify(v));
      assert.ok(v.files.length === 1 && v.files[0].bytes.length > 500, 'the photo as an attachment');
      const dev = rows.find((x) => x.kind === 'deviation' && x.related === a.guid);
      assert.ok(dev && dev.action === 'Komplettera distanser', 'a deviation with the action');
      // Once only.
      // The card may have been drawn again since: its button is looked up anew (Firefox from Pages, L-548).
      const again = await waitFor(() => { const btn = /** @type {any} */ (desk.querySelector('[data-card="control-plan"] [data-control-fromphone] button')); return btn && !btn.disabled ? btn : null; }, 15000, 'the button again');
      /** @type {any} */ (again).click();
      await waitFor(() => { const d = desk.querySelector('[data-card="control-plan"] [data-control-done]'); return d && d.textContent === t('controlplan.phone.none') ? d : null; }, 8000, 'nothing new');
      assert.equal((await plan.get(id, a.guid)).verifications.length, 1);
      shell.ctx.services.files.download = real;
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (app) {
        if (form) { for (const r of await idb.getSetting('mobile.field.rows.' + form.id, []) || []) for (const ph of r.photos || []) await idb.deleteBlob('mfield:' + ph.name); await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
        app.destroy();
        for (const x of await mobile.listBundles()) await mobile.removeBundle(x.id);
      }
      if (tableId) { const m = await datasets.get(tableId).catch(() => null); if (m && m.field && m.field.imagesId) await datasets.remove(m.field.imagesId).catch(() => {}); await datasets.remove(tableId).catch(() => {}); }
      history.replaceState(null, '', location.pathname + location.search);
      phone.remove(); desk.remove();
    }
    return 'ok';
  }, 150000);

  test('control plan (KPL-11): the summary for the final consultation and the draft of the controlling official\'s statement', async (assert) => {
    const plan = D.require('data/control-plan');
    await D.ensure(['docgen']);
    const generate = D.require('docgen/generate');
    const docs = D.require('docgen/documents');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    await plan.setInfo(id, { project: { property: 'Kvarnen 1', caseNumber: 'BN 2026-77', action: 'Nybyggnad', applied: '2026-11-15' }, organisation: [{ role: 'ka', name: 'Kim Karlsson', initials: 'KK', certificate: 'SC 1234-56', company: 'KA-byrån' }] });
    const a = await plan.add(id, { title: 'Armering', properties: [1], method: 'measure', who: 'EE' });
    const b = await plan.add(id, { title: 'Fuktmätning', properties: [3], method: 'measure', who: 'EE' });
    const visit = await plan.add(id, { kind: 'visit', title: 'Besök vid stommen', stage: 'Stomme' });
    await plan.addVerification(id, a.guid, { result: 'fail', value: '18', unit: 'mm', note: 'För tunt', who: 'EE', date: '2026-12-01' });
    const dev = await plan.addDeviation(id, a.guid, { action: 'Komplettera distanser', who: 'EE' });
    await plan.addVerification(id, visit.guid, { result: 'held', note: 'Inga anmärkningar', who: 'Inspektören', date: '2026-12-02' });
    const md = async (docId) => (await (await generate.generate(await docs.get(docId), id, 'md', {})).blob.text());
    const summary = await md('builtin-kontrollplan-sammanstallning');
    for (const bit of ['Kvarnen 1', 'Armering', '18 mm', 'För tunt', 'Komplettera distanser', 'Fuktmätning', 'Besök vid stommen', 'Inga anmärkningar']) assert.ok(summary.includes(bit), bit + ' in the summary');
    assert.ok(/2\D+0\D+1/.test(summary.split('\n').find((l) => /Kontrollpunkter:|Control points:/.test(l)) || ''), 'two points, none approved, one not checked');
    assert.ok(/34 § PBL|PBL 10:34/.test(summary) && /inga punkter om avfall|no points on waste/.test(summary), 'the climate declaration, and no waste in the plan');
    const waste = await plan.add(id, { title: 'Sortering av trä', properties: [9], method: 'visual', who: 'EE', wasteRef: { fraction: 'tra', massKg: 1200 } });
    await plan.addVerification(id, waste.guid, { result: 'pass', value: '1100', unit: 'kg', who: 'EE', date: '2026-12-03' });
    const sorted = [await md('builtin-kontrollplan-sammanstallning'), await md('builtin-kontrollplan-utlatande')].map((text) => (text.split('\n').find((x) => x.includes('Sortering av trä') && /1\D?200 kg/.test(x)) || ''));
    assert.ok(sorted.every((x) => /1\D?100 kg/.test(x)), 'the waste as planned and as sorted: ' + JSON.stringify(sorted));
    await plan.remove(id, waste.guid);
    let statement = await md('builtin-kontrollplan-utlatande');
    assert.ok(/Klimatdeklaration|Climate declaration/.test(statement), 'the climate declaration in the statement');
    assert.ok(statement.includes('Kim Karlsson') && statement.includes('SC 1234-56'), 'the controlling official');
    assert.ok(statement.includes('Fuktmätning') && statement.includes('Komplettera distanser'), 'what is not done is named');
    assert.ok(!/Alla kontrollpunkter är kontrollerade|All control points are checked/.test(statement), 'not yet a clean statement');
    // Everything done: the statement says so.
    await plan.addVerification(id, dev.guid, { result: 'pass', who: 'EE' });
    await plan.addVerification(id, b.guid, { result: 'pass', value: '85', unit: '% RF', who: 'EE' });
    statement = await md('builtin-kontrollplan-utlatande');
    assert.ok(/Alla kontrollpunkter är kontrollerade|All control points are checked/.test(statement), 'all done: ' + statement.slice(0, 400));
    const pdf = await generate.generate(await docs.get('builtin-kontrollplan-sammanstallning'), id, 'pdf', {});
    assert.ok(pdf.blob.size > 1000, 'the summary as PDF');
    return 'ok';
  }, 60000);

  test('control plan: the agenda and the minutes of the technical consultation say what the plan holds for each question of 10 kap. 19 § PBL', async (assert) => {
    const plan = D.require('data/control-plan');
    await D.ensure(['docgen']);
    const generate = D.require('docgen/generate'); const docs = D.require('docgen/documents');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    const had = await plan.info(id);
    try {
      await plan.setInfo(id, { project: { property: 'Kvarnen 1', caseNumber: 'BN 2026-77', action: 'Nybyggnad', applied: '2026-11-15', start: '2027-02-01', consultation: '2027-01-20' }, organisation: [{ role: 'ka', name: 'Kim Karlsson', certificate: 'SC 1234-56' }] });
      const md = async (docId) => (await (await generate.generate(await docs.get(docId), id, 'md', {})).blob.text());
      const bare = await md('builtin-kontrollplan-dagordning');
      const none = { sv: ['Ingen byggbedömare är angiven', 'Ingen sakkunnig är angiven', 'inga punkter om avfall', 'Inget arbetsplatsbesök är planerat', 'ingen punkt om utstakning'], en: ['No building assessor is named', 'No expert is named', 'no points about waste', 'No site visit is planned', 'no point about setting out'] };
      for (const bit of none[D.require('ui/i18n').language() === 'en' ? 'en' : 'sv']) assert.ok(bare.includes(bit), bit + ' in ' + bare.slice(0, 1500));
      await plan.setInfo(id, { organisation: [{ role: 'ka', name: 'Kim Karlsson', certificate: 'SC 1234-56' }, { role: 'expert', name: 'Eva Expert', company: 'Brandbyrån' }, { role: 'assessor', name: 'Bo Bedömare', company: 'Bedömarna' }] });
      await plan.add(id, { title: 'Brandceller', properties: [2], requirement: 'BBR 5:5', method: 'visual', who: 'Eva Expert', role: 'expert' });
      await plan.add(id, { title: 'Trä till sortering', wasteRef: { fraction: 'tra', massKg: 1200 } });
      await plan.add(id, { title: 'Utstakning av huset', due: '2027-01-30' });
      const gone = await plan.add(id, { title: 'Struken punkt' }); await plan.setStatus(id, gone.guid, 'void');
      await plan.add(id, { kind: 'visit', title: 'Besök vid stommen', stage: 'Stomme' });
      const agenda = await md('builtin-kontrollplan-dagordning'); const minutes = await md('builtin-kontrollplan-protokoll');
      for (const [name, text] of [['the agenda', agenda], ['the minutes', minutes]]) {
        for (const bit of ['Kvarnen 1', 'BN 2026-77', '2027-01-20', '2027-02-01', 'Kim Karlsson', 'Eva Expert', 'Bo Bedömare', 'Brandceller', 'Trä till sortering', 'Utstakning av huset', 'Besök vid stommen']) assert.ok(text.includes(bit), `${bit} in ${name}`);
        assert.equal((text.match(/^## \d\\?\. /gm) || []).length, 9, `the nine questions in ${name}`);
        assert.ok(!text.includes('Struken punkt'), 'not what is crossed out'); assert.ok(!/\{\{|undefined/.test(text), 'no place left open by the template');
      }
      assert.ok(/10 kap\. 19 §|PBL 10:19/.test(agenda) && /10 kap\. 21 §|PBL 10:21/.test(minutes), 'the sections cited');
      const word = await generate.generate(await docs.get('builtin-kontrollplan-protokoll'), id, 'docx', {});
      assert.ok(word.blob.size > 1000, 'the minutes in Word');
    } finally { for (const p of await plan.list(id)) await plan.remove(id, p.guid); await plan.setInfo(id, { project: had.project, organisation: had.organisation }); }
    return 'ok';
  }, 60000);

  test('control plan (KPL-2): the risk assessment per property requirement with Boverket\'s questions and the model\'s elements, its moments as control points, and the plan checked against it', async (assert) => {
    const plan = D.require('data/control-plan');
    const risk = D.require('data/control-risk');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    await plan.setRisk(id, {});
    const survey = await risk.survey(id);
    assert.deepEqual(survey.map((g) => g.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'every property requirement');
    assert.ok(survey.every((g) => Number.isInteger(g.count) && Array.isArray(g.guids)), 'counted');
    let facts = await plan.info(id);
    assert.ok(plan.check(await plan.list(id), facts).some((f) => f.code === 'risk.none'), 'no assessment yet');
    await withApp(async (shell, root) => {
      shell.store.set({ selectedId: id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(root, 'control-plan');
      const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-risk]') && !root.querySelector('[data-card="control-plan"] dm-progress') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card');
      /** @type {any} */ (card.querySelector('[data-control-risk] button')).click();
      const dlg = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-risk="1"]') ? d : null; }, 8000, 'the guide');
      assert.equal(dlg.querySelectorAll('[data-risk]').length, 11);
      assert.ok(dlg.querySelector('[data-risk="2"]').textContent.includes(t('controlplan.risk.q.2')), 'Boverket\'s question');
      const sw = (sel) => /** @type {any} */ (dlg.querySelector(sel));
      for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) { sw(`[data-risk-critical="${n}"]`).checked = false; for (const m of Array.from(dlg.querySelectorAll(`[data-risk="${n}"] [data-risk-moment]`))) /** @type {any} */ (m).checked = false; }
      sw('[data-risk-critical="1"]').checked = true;
      sw('[data-risk="1"] [data-risk-moment="reinforcement"]').checked = true;
      sw('[data-risk-critical="2"]').checked = true;
      sw('[data-risk-reason="5"]').value = 'Inga bostäder i åtgärden';
      buttonIn(dlg, t('controlplan.risk.save')).click();
      await waitFor(() => { const d = card.querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.risk.saved', { n: '1' }) ? d : null; }, 8000, 'saved');
      // The assessment opened and saved once more makes no point twice, and a moment chosen turns its requirement to a critical one.
      await waitFor(() => !openDialog() && !card.querySelector('dm-progress') && card.querySelector('[data-control-risk] button'), 8000, 'the card again');
      /** @type {any} */ (card.querySelector('[data-control-risk] button')).click();
      const again = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-risk="1"]') ? d : null; }, 8000, 'the guide again');
      const sw2 = (sel) => /** @type {any} */ (again.querySelector(sel));
      const had = sw2('[data-risk="1"] [data-risk-moment="reinforcement"]');
      assert.ok(had.checked && had.hasAttribute('disabled'), 'the point is there already');
      assert.equal(Array.from(again.querySelectorAll('[data-risk-moment]')).filter((m) => /** @type {any} */ (m).checked).length, 1, 'and no other is proposed anew');
      const other = /** @type {any} */ (Array.from(again.querySelectorAll('[data-risk="3"] [data-risk-moment]'))[0]);
      if (other) {
        other.querySelector('input').click();
        assert.ok(sw2('[data-risk-critical="3"]').checked, 'the requirement has critical moments then');
        sw2('[data-risk-critical="3"]').querySelector('input').click();
        assert.ok(!other.checked, 'and none without them');
      }
      const before = card.querySelector('[data-control-done]');
      if (before) before.remove();
      buttonIn(again, t('controlplan.risk.save')).click();
      await waitFor(() => { const d = card.querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.risk.saved', { n: '0' }) ? d : null; }, 8000, 'saved again');
    });
    const points = await plan.list(id);
    assert.equal(points.length, 1);
    assert.ok(points[0].title === t('controlplan.risk.m.reinforcement') && points[0].properties.join() === '1' && points[0].method === 'visual' && points[0].stage === t('controlplan.risk.stage.castBefore'), JSON.stringify(points[0]));
    assert.deepEqual(points[0].elements, survey[0].guids, 'about the load-bearing elements');
    facts = await plan.info(id);
    assert.ok(facts.risk[1].critical && facts.risk[2].critical && !facts.risk[5].critical && facts.risk[5].reason === 'Inga bostäder i åtgärden', JSON.stringify(facts.risk));
    const codes = plan.check(points, facts).map((f) => f.code + (f.params && f.params.n ? ':' + f.params.n : ''));
    assert.ok(!codes.includes('risk.none') && codes.includes('risk.uncovered:2') && !codes.includes('risk.uncovered:1'), codes.join(' '));
    return 'ok';
  }, 60000);

  test('control plan (KPL-9): an IDS file\'s specifications as control points, and the latest IDS check of the model as their verifikat, once', async (assert) => {
    const plan = D.require('data/control-plan');
    const validation = D.require('data/ifc-validation');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    const text = await D.assets.loadText('presets/ids/SE-Dataspatium_Grund.ids');
    const idsMeta = await D.require('io/import').run(new File([text], 'Grund.ids', { type: 'application/xml' }), { format: 'ids' }, null, 'Grundkrav IDS');
    created.push(idsMeta.id);
    const engine = (await datasets.ensureOpen(idsMeta.id)).engine;
    const names = (await engine.exec('select namn from data order by nr'))[0].values.map((v) => String(v[0]));
    assert.ok(names.length >= 2, 'the file has specifications: ' + names.length);
    // The verdict per specification from the model tool's rows.
    const per = validation.perSpecification({ columns: ['specifikation', 'krav', 'status'], rows: [[names[0], 'a', 'godkänd'], [names[0], 'b', 'underkänd'], [names[1], 'a', 'godkänd'], [names[1], 'b', 'ej tillämpligt']] });
    assert.deepEqual(per, [{ name: names[0], pass: 1, fail: 1, na: 0 }, { name: names[1], pass: 1, fail: 0, na: 1 }]);
    // Through the card: Ur IDS.
    await withApp(async (shell, root) => {
      shell.store.set({ selectedId: id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(root, 'control-plan');
      const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-ids]') && !root.querySelector('[data-card="control-plan"] dm-progress') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card');
      /** @type {any} */ (card.querySelector('[data-control-ids] button')).click();
      const dlg = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-control-ids-file]') ? d : null; }, 5000, 'the file');
      /** @type {any} */ (dlg.querySelector('[data-control-ids-file]')).value = idsMeta.id;
      buttonIn(dlg, t('controlplan.ids.make')).click();
      await waitFor(() => { const d = card.querySelector('[data-control-done]'); return d && d.textContent === t('controlplan.ids.made', { n: String(names.length), file: 'Grundkrav IDS' }) ? d : null; }, 8000, 'made');
      assert.ok(card.querySelector('[data-control-ids-verify]'), 'Verifikat ur IDS offered');
      // What the card has just said stays in sight while its end is below the view (J141).
      const said = card.querySelector('[data-control-done]').closest('.dm-card-said'); assert.ok(said && getComputedStyle(said).position === 'sticky', 'in sight');
      const head = Array.from(card.querySelectorAll('.dm-control-table th')).find((x) => x.textContent === t('controlplan.mark.faults')); assert.ok(head && getComputedStyle(head).whiteSpace === 'normal', 'the heading wraps');
      const scroll = card.querySelector('.dm-control-scroll'); assert.ok(innerWidth < 1380 || scroll.scrollWidth <= scroll.clientWidth + 1, `the table fits its card: ${scroll.scrollWidth}/${scroll.clientWidth}`);
      // In a card as narrow as a phone's the words stay whole and the buttons in sight leave room for the text.
      scroll.style.width = '322px'; const cell = scroll.querySelector('[data-control-point] > tr > td:nth-child(3)'); cell.textContent = 'Kontrollansvarig'; const words = document.createRange(); words.selectNodeContents(cell); const acts = scroll.querySelector('[data-control-point] > tr > td:last-child');
      assert.ok(words.getClientRects().length === 1 && cell.scrollWidth <= cell.clientWidth + 1 && acts.getBoundingClientRect().width < 80 && acts.getBoundingClientRect().right <= scroll.getBoundingClientRect().right + 1, `the buttons are ${Math.round(acts.getBoundingClientRect().width)} px wide`); scroll.style.width = '';
    });
    let points = await plan.list(id);
    assert.deepEqual(points.map((x) => x.title), names, 'a point per specification');
    assert.ok(points.every((x) => x.method === 'ids' && x.idsRef && x.idsRef.idsId === idsMeta.id && x.requirement.startsWith('IDS: Grundkrav IDS')), JSON.stringify(points[0]));
    assert.equal(await plan.fromIds(id, idsMeta, names.map((n) => ({ name: n }))), 0, 'a specification gets its point once');
    // The latest check as verifikat.
    const check = (await validation.record(id, 'ids', { file: 'Grundkrav IDS', specs: 2, checks: 4, pass: 2, fail: 1, specifications: per })).ids;
    const r = await plan.verifyFromIds(id, check, '2026-12-01 10:00');
    assert.deepEqual(r, { made: 2, missing: names.length - 2 });
    points = await plan.list(id);
    const first = points.find((x) => x.title === names[0]); const second = points.find((x) => x.title === names[1]);
    assert.ok(first.status === 'deviation' && first.verifications[0].result === 'fail' && first.verifications[0].value === '1/2', 'a failed check: ' + JSON.stringify(first.verifications[0]));
    assert.ok(second.status === 'done' && second.verifications[0].value === '1/1' && second.verifications[0].note.includes('2026-12-01 10:00'), 'passed, with the model\'s version');
    assert.deepEqual(await plan.verifyFromIds(id, check, '2026-12-01 10:00'), { made: 0, missing: names.length - 2 }, 'once per check');
    await validation.record(id, 'ids', null).catch(() => {});
    return 'ok';
  }, 60000);

  test('control plan (KPL-10): the waste management plan from the material inventory, with waste codes and columns for the consignment note, a control point per fraction, and the sorted mass tried against the plan', async (assert) => {
    const plan = D.require('data/control-plan');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    let tableId = null;
    try {
      await withApp(async (shell, root) => {
        shell.store.set({ selectedId: id });
        shell.activate('kontrollera');
        await D.require('tests/open-check').open(root, 'control-plan');
        const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-waste]') && !root.querySelector('[data-card="control-plan"] dm-progress') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card');
        /** @type {any} */ (card.querySelector('[data-control-waste] button')).click();
        await waitFor(() => { const d = card.querySelector('[data-control-done]'); return d && d.textContent.includes(t('controlplan.waste.table', { name: model.name, date: '' }).trim().split(':')[0]) ? d : null; }, 30000, 'the plan made');
      });
      const plansOf = async () => (await datasets.list()).filter((d) => d.source && d.source.tool === 'waste-plan' && d.source.modelId === id);
      const table = (await plansOf())[0];
      assert.ok(table, 'the plan as a table');
      tableId = table.id;
      // Made again it takes the place of an untouched one, and stands beside one that has been worked in (G96).
      const remade = D.require('data/remade'); const mine = (d) => d.name.startsWith('Prov G96');
      const make = (name) => datasets.create({ name, columns: [{ name: 'a', type: 'integer' }], rows: [[1]] });
      const first = await remade.make(mine, 'Prov G96', make); const second = await remade.make(mine, 'Prov G96', make);
      try {
        assert.deepEqual((await datasets.list()).filter(mine).map((d) => [d.id, d.name]), [[second.id, 'Prov G96']], 'one, the new');
        assert.ok((await datasets.get(first.id)).trashed, 'the earlier in the trash');
        await D.require('data/recipes').apply(second.id, 'set_label', { column: 'a', label: 'Antal' });
        const third = await remade.make(mine, 'Prov G96', make);
        assert.deepEqual((await datasets.list()).filter(mine).map((d) => d.name).sort(), ['Prov G96', 'Prov G96 (2)'], 'both');
        await datasets.remove(third.id);
      } finally { for (const x of [first, second]) await datasets.remove(x.id).catch(() => {}); }
      const engine = (await datasets.ensureOpen(table.id)).engine;
      const cols = (await engine.exec('pragma table_info(data)'))[0].values.map((v) => v[1]);
      for (const c of ['slag', 'avfallskod', 'massa_kg', 'mottagare', 'transportor', 'foljesedel', 'datum']) assert.ok(cols.includes(c), 'column ' + c);
      const waste = (await engine.exec(`select avfallskod, element from data where slag = '${t('controlplan.waste.kind.fraction')}'`))[0];
      const rows = waste ? waste.values : [];
      assert.ok(rows.length >= 1 && rows.every((r) => D.require('data/waste-codes').get(r[0]) && r[1] > 0), 'waste with its codes: ' + JSON.stringify(rows));
      const points = (await plan.list(id)).filter((x) => x.wasteRef);
      assert.equal(points.length, rows.length, 'a control point per code');
      assert.ok(points.every((x) => x.properties.join() === '9' && x.basis.includes(x.wasteRef.code) && !x.requirement.includes(x.wasteRef.code)), 'the code is the app\'s proposal, no requirement: ' + JSON.stringify(points[0]));
      // The sorted mass against the plan's.
      const tried = await plan.add(id, { title: 'Sortering av trä', properties: [9], wasteRef: { fraction: 'tra', massKg: 1000 } });
      await plan.addVerification(id, tried.guid, { result: 'pass', value: '1100', unit: 'kg', who: 'E' });
      let facts = await plan.info(id);
      assert.ok(!plan.check(await plan.list(id), facts).some((f) => f.code === 'waste.mass' && f.guid === tried.guid), 'within a quarter');
      await plan.addVerification(id, tried.guid, { result: 'pass', value: '600', unit: 'kg', who: 'E' });
      const off = plan.check(await plan.list(id), facts).find((f) => f.code === 'waste.mass' && f.guid === tried.guid);
      assert.ok(off && off.params.kg === 1700 && off.params.share === 70, JSON.stringify(off));
      assert.deepEqual(await plan.fromWaste(id, [{ fraction: 'tra', label: 'Trä', mass: 5, elements: 1 }]), { made: 0, kept: 1 }, 'a fraction gets its point once');
    } finally { if (tableId) await datasets.remove(tableId).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('control plan (P-2043, P-2044): a saved plan keeps its waste codes until the person changes one, new points get the material\'s code, and the text follows the case\'s wording of the act', async (assert) => {
    const plan = D.require('data/control-plan'); const codes = D.require('data/waste-codes');
    const id = model.id;
    const had = await plan.info(id);
    const clear = async () => { for (const p of await plan.list(id)) await plan.remove(id, p.guid); };
    const find = async (guid) => (await plan.list(id)).find((p) => p.guid === guid);
    const groups = [{ fraction: 'mineral', label: 'Mineral', code: '17 01 01', mixed: false, hazards: 0, mass: 1000, elements: 2 }, { fraction: 'mineral', label: 'Mineral', code: '17 01 02', mixed: false, hazards: 1, mass: null, elements: 1 },
      { fraction: 'ovrigt', label: 'Övrigt', code: '17 09 04', mixed: true, hazards: 0, mass: 10, elements: 1 }];
    try {
      await clear();
      // As every plan before P-2043 has it: the fraction's one point, with the mixture's code, some without a code in the row.
      const old = await plan.add(id, { title: 'Sortering av mineral', properties: [9], wasteRef: { fraction: 'mineral', massKg: 900 } });
      assert.equal(old.wasteRef.code, '17 01 07');
      assert.deepEqual(await plan.fromWaste(id, groups), { made: 1, kept: 2 }, 'the old point covers its whole fraction');
      await plan.edit(id, old.guid, { title: 'Sortering av sten och betong' });
      assert.deepEqual((await find(old.guid)).wasteRef, { fraction: 'mineral', code: '17 01 07', massKg: 900 }, 'another change leaves the code');
      await plan.edit(id, old.guid, { wasteRef: { fraction: 'mineral', code: '17 01 01', massKg: 900 } });
      assert.equal((await find(old.guid)).wasteRef.code, '17 01 01', 'the person\'s own code is kept');
      assert.deepEqual(await plan.fromWaste(id, groups), { made: 1, kept: 2 }, 'and now the brick has a point of its own');
      await clear();
      assert.deepEqual(await plan.fromWaste(id, groups, 'new'), { made: 3, kept: 0 });
      const now = await plan.list(id);
      assert.deepEqual(now.map((p) => p.wasteRef.code).sort(), ['17 01 01', '17 01 02', '17 09 04']);
      const by = (code) => now.find((p) => p.wasteRef.code === code);
      assert.equal(by('17 01 02').title, t('controlplan.waste.point', { fraction: t('controlplan.waste.code.170102') }));
      assert.ok(by('17 09 04').basis.includes(t('controlplan.waste.basis.mixed')) && !by('17 01 01').basis.includes(t('controlplan.waste.basis.mixed')), 'the mixture is said, and only there');
      assert.ok(by('17 01 02').basis.includes(t('controlplan.waste.basis.hazard', { n: 1 })), 'what may be hazardous is to be examined');
      assert.ok(now.every((p) => /8 a/.test(p.requirement) && !/kg|17 0/.test(p.requirement)), 'neither mass nor code as a requirement');
      await clear();
      await plan.fromWaste(id, groups, 'old');
      assert.ok((await plan.list(id)).every((p) => !/8 a/.test(p.requirement) && /10 kap\. 6 § 6|10:6 point 6/.test(p.requirement)), 'an older case: the control plan\'s own point 6');
      // The reminder where the plan says nothing of waste, after the case's wording, never as a fault.
      const say = (applied) => plan.check([{ kind: 'point', status: 'open', guid: 'g', title: 'x', properties: [1], verifications: [] }], { project: { applied }, organisation: [] }).filter((f) => f.code.startsWith('waste')).map((f) => `${f.level}:${f.code}`);
      assert.deepEqual([say('2026-06-30'), say('2026-07-01'), say('')], [['info:waste.none.old'], ['info:waste.none'], ['info:waste.none']]);
      assert.deepEqual(['2026-06-30', '2026-07-01'].map(plan.wordingAt), ['old', 'new']);
      // The documents say where the waste belongs only for an older case.
      await D.ensure(['docgen']);
      const context = D.require('docgen/control-plan-doc').context;
      await plan.setInfo(id, { project: { applied: '2026-06-30' } });
      assert.equal((await context(id)).avfall_lydelse, t('controlplan.waste.where.old'));
      await plan.setInfo(id, { project: { applied: '2026-07-01' } });
      assert.equal((await context(id)).avfall_lydelse, '');
      assert.equal(codes.CODES.length, 38);
    } finally { await clear(); await plan.setInfo(id, { project: had.project }); }
    return 'ok';
  }, 60000);

  test('control plan (KPL-12): the committee receives kontrollplan.json, checked against its schema, and Kontrollera tries it against Boverket\'s checklist', async (assert) => {
    const plan = D.require('data/control-plan');
    await D.ensure(['docgen']);
    const cpdoc = D.require('docgen/control-plan-doc');
    const id = model.id;
    for (const p of await plan.list(id)) await plan.remove(id, p.guid);
    await plan.setInfo(id, { project: { property: 'Kvarnen 1', caseNumber: 'BN 2026-9', action: 'Nybyggnad', applied: '2026-11-15' }, organisation: [{ role: 'client', name: 'Byggherren AB' }] });
    await plan.setRisk(id, { 1: { critical: true } });
    await plan.add(id, { title: 'Armering', properties: [1], requirement: 'BFS 2024:6', method: 'measure', who: 'E', role: 'contractor', stage: 'Före gjutning', documentation: 'measure' });
    await plan.add(id, { title: 'Utan krav', properties: [], who: 'E' });
    await plan.add(id, { title: 'Snickerierna', properties: [], requirement: 'PBL 8 kap. 17 §', who: 'E' });
    await plan.add(id, { kind: 'visit', title: 'Besök', stage: 'Stomme' });
    const data = cpdoc.toJson(await datasets.get(id), await plan.list(id), await plan.info(id));
    const file = new File([JSON.stringify(data)], 'Kontrollplanshuset.kontrollplan.json', { type: 'application/json' });
    // As Inhämta does it: the preview names the importer, and the import asks for it by that name.
    const seen = await D.require('io/import').preview(file);
    assert.equal(seen.importer, 'kontrollplan', 'recognised in the preview');
    const received = await D.require('io/import').run(file, { format: seen.importer }, null, 'Mottagen plan');
    created.push(received.id);
    const meta = await datasets.get(received.id);
    assert.equal(meta.source.format, 'kontrollplan', 'read as a control plan');
    assert.ok(meta.source.plan.project.caseNumber === 'BN 2026-9' && meta.rowCount === 4, JSON.stringify(meta.source.plan.project));
    const broken = new File([JSON.stringify(Object.assign({}, data, { items: [{ id: 'x', kind: 'wish' }] }))], 'Fel.kontrollplan.json', { type: 'application/json' });
    const refused = await D.require('io/import').run(broken, {}, null, 'Fel').catch((e) => e);
    assert.ok(refused instanceof Error && refused.message.startsWith(t('controlplan.import.invalid', { errors: '' }).trim().split(':')[0]), 'an invalid file is refused: ' + (refused && refused.message));
    await withApp(async (shell, root) => {
      shell.store.set({ selectedId: received.id });
      shell.activate('kontrollera');
      const card = await waitFor(() => root.querySelector('[data-card="committee"] [data-committee-check]') && root.querySelector('[data-card="committee"]'), 15000, 'the committee\'s review');
      const state = (key) => card.querySelector(`[data-committee-check="${key}"]`).getAttribute('data-committee-ok');
      assert.equal(state('risk'), 'true', 'a documented risk assessment');
      assert.equal(state('properties'), 'false'); assert.ok(card.querySelector('[data-committee-check="properties"]').textContent.includes('Utan krav') && !card.querySelector('[data-committee-check="properties"]').textContent.includes('Snickerierna'), 'the point named, not the one on the duty of care');
      assert.equal(state('requirement'), 'false'); assert.equal(state('visits'), 'true'); assert.equal(state('notices'), 'false'); assert.equal(state('ka'), 'true'); assert.equal(state('kanamed'), 'false', 'nobody is the controlling official');
      assert.ok(card.querySelector('[data-committee-facts]').textContent.includes('Kvarnen 1'));
    });
    return 'ok';
  }, 60000);

  test('control plan (KPL-14): the certification bodies\' registers are linked from the organisation, opened by the person, nothing fetched', async (assert) => {
    await withApp(async (shell, root) => {
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      await D.require('tests/open-check').open(root, 'control-plan');
      const card = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-facts-edit]') && root.querySelector('[data-card="control-plan"]'), 15000, 'the card');
      /** @type {any} */ (card.querySelector('[data-control-facts-edit] button')).click();
      const dlg = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-control-certs]') ? d : null; }, 5000, 'the facts');
      const links = Array.from(dlg.querySelectorAll('[data-control-cert]'));
      assert.deepEqual(links.map((a) => a.getAttribute('href')), ['https://idun.kiwa.se/certificates', 'https://cert.ri.se/sv/persons']);
      assert.ok(links.every((a) => a.getAttribute('target') === '_blank' && a.getAttribute('rel').includes('noopener')), 'in a new tab, without the opener');

      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
    });
    return 'ok';
  }, 30000);

  test('control plan (T5, KPL-15, KPL-16): the whole plan written into a copy of the model on IFC\'s places, and read back from it into another model, row by row by guid', async (assert) => {
    const plan = D.require('data/control-plan');
    const exp = D.require('io/export');
    const m = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontrollplan i IFC');
    created.push(m.id);
    const cols = await datasets.columns(m.id);
    const g = cols.findIndex((c) => c.name === 'guid'); const typ = cols.findIndex((c) => c.name === 'typ');
    const wall = (await datasets.query(m.id, {})).filter((r) => /wall/i.test(String(r[typ])))[0][g];
    const meta = await datasets.get(m.id);
    assert.ok(exp.formatsFor(meta).some((f) => f.id === 'model-control-plan' && f.ext === 'ifc'), 'offered for an IFC model');
    const none = await exp.exportDataset(m.id, 'model-control-plan').catch((e) => e);
    assert.equal(none.message, t('controlplan.ifc.err.none'), 'nothing to write without a plan');
    // A plan with all it can hold (made-up people and places).
    await plan.setInfo(m.id, { project: { property: 'Exempel 1:1', caseNumber: 'BN 2026-000123', action: 'Nybyggnad av enbostadshus', applied: '2026-08-01', start: '2026-09-01', end: '2027-06-30', consultation: '2026-08-20' },
      organisation: [{ role: 'ka', name: 'Testperson Ett', initials: 'TE', company: 'Exempelbolaget AB', phone: '000-000 00 00', email: 'te@example.se', certificate: 'Exempelcert 0001', designed: '' },
        { role: 'client', name: 'Byggherre Två', initials: '', company: '', phone: '', email: '', certificate: '', designed: 'Huset' }] });
    await plan.setRisk(m.id, { 3: { critical: true, reason: 'Fukt i träregelväggar' }, 4: { critical: false } });
    const a = await plan.add(m.id, { title: 'Täthetsprovning', method: 'pressure', who: 'TE', role: 'ka', stage: 'Före inklädnad', due: '2026-12-15', elements: [String(wall)], properties: [3, 6], basis: 'A-40.1-101', documentation: 'protocol' });
    await plan.setRequirement(m.id, a.guid, { regulation: 'BFS 2024:12', abbreviation: 'TIL', id: '123', paragraph: '5_2', heading: 'Rullstol', text: 'Texten', inForce: '2025-07-01', updated: '2026-01-15', link: 'https://www.boverket.se/x', fetched: '2026-11-01' });
    await plan.add(m.id, { title: 'Platsbesök', kind: 'visit', due: '2027-01-10', role: 'client' });
    const w = await plan.add(m.id, { title: 'Trä till sortering', who: 'Entreprenören', wasteRef: { fraction: 'tra', massKg: 1200 }, idsRef: { idsId: 'x', file: 'avfall.ids', name: 'Trä', identifier: 'W-1' } });
    const gone = await plan.add(m.id, { title: 'Struken punkt' });
    await plan.setStatus(m.id, gone.guid, 'void');
    await plan.addVerification(m.id, a.guid, { result: 'fail', value: '0,8', unit: 'l/s m²', method: 'pressure', note: 'Läckage vid fönster', who: 'TE', date: '2026-12-14', files: [{ name: 'protokoll.pdf', type: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }] });
    const dev = await plan.addDeviation(m.id, a.guid, { title: 'Täta fönster', action: 'Fogas om', who: 'Entreprenören', due: '2026-12-20' });
    await plan.addVerification(m.id, dev.guid, { result: 'pass', value: '0.4', unit: 'l/s m²', method: 'pressure', who: 'TE', date: '2026-12-21' });
    await plan.addVerification(m.id, w.guid, { result: 'pass', value: '1180', unit: 'kg', method: 'measure', who: 'Entreprenören', date: '2027-01-05' });
    const mine = await plan.list(m.id);
    assert.equal(mine.find((p) => p.guid === a.guid).status, 'fixed', 'the point put right by its deviation');

    const out = await exp.exportDataset(m.id, 'model-control-plan');
    assert.ok(/\.ifc$/.test(out.filename), out.filename);
    const bytes = new Uint8Array(await out.blob.arrayBuffer());
    const text = new TextDecoder('latin1').decode(bytes);
    const original = new TextDecoder('latin1').decode((await D.require('data/model').original(m.id)).bytes);
    assert.ok(text.startsWith(original.slice(0, original.lastIndexOf('ENDSEC;'))), 'the file as it was, with the plan after it');
    const added = text.slice(original.lastIndexOf('ENDSEC;'));
    const count = (re) => (added.match(re) || []).length;
    assert.equal(count(/=IFCWORKPLAN\(/g), 1); assert.equal(count(/=IFCWORKSCHEDULE\(/g), 1);
    assert.ok(/=IFCWORKPLAN\([^;]*'ControlPlan',[^;]*'2026-09-01T00:00:00','2027-06-30T00:00:00',\.PLANNED\.\);/.test(added), 'planned, from the project\'s start to its end');
    assert.ok(/=IFCPERMIT\('[^']{22}',\$,'Nybyggnad av enbostadshus',\$,\$,'BN 2026-000123',\.BUILDING\.,\$,\$\);/.test(added), 'the permit with its case number');
    assert.equal(count(/=IFCTASK\(/g), 6, 'five rows, the cancelled one too, and the stage');
    assert.ok(/=IFCEVENTTIME\((\$,){6}'2026-08-20T00:00:00'\);/.test(added) && /=IFCEVENT\('[^']{22}',\$,'[^']+',\$,'TechnicalConsultation',\$,\$,\.INTERMEDIATEEVENT\.,\.EVENTTIME\.,\$,#\d+\);/.test(added), 'the day of the technical consultation as an event');
    assert.ok(/=IFCTASK\([^;]*'TESTING','1',[^;]*\.F\.,\$,#\d+,\.USERDEFINED\.\);/.test(added), 'a pressure test in IFC4: USERDEFINED with its word');
    assert.ok(/=IFCTASK\([^;]*'2',\$,'Open',\$,\.T\.,\$,#\d+,\.ATTENDANCE\.\);/.test(added), 'a site visit is a milestone');
    assert.ok(/'Cancelled'/.test(added) && /'Corrected','pressure'/.test(added), 'statuses and methods in fixed words');
    assert.ok(added.includes(`\\X2\\00E4\\X0\\`) && !/[^\x00-\x7f]/.test(added), 'written in STEP\'s own escapes');
    assert.ok(/=IFCTASKTIME\(\$,\$,\$,\$,\$,\$,'2026-12-15T00:00:00'(,\$){13}\);/.test(added), 'the due date as ScheduleFinish');
    const ids = new Map(Array.from(original.matchAll(/#(\d+)=IFC[A-Z]+\('([^']{22})'/g), (x) => [x[2], x[1]]));
    assert.ok(new RegExp(`=IFCRELASSIGNSTOPROCESS\\([^;]*\\(#${ids.get(String(wall))}\\),\\$,#\\d+,\\$\\);`).test(added), 'the wall is assigned to its task');
    const project = (/#(\d+)=IFCPROJECT\(/.exec(original) || [])[1];
    assert.ok(new RegExp(`=IFCRELDECLARES\\([^;]*,#${project},\\(#\\d+\\)\\);`).test(added), 'declared to the project');
    assert.ok(/=IFCPERSON\('TE','Ett','Testperson',\$,\$,\$,\$,\(#\d+\)\);/.test(added) && /=IFCTELECOMADDRESS\(\$,\$,\$,\('000-000 00 00'\),\$,\$,\('te@example.se'\),\$,\$\);/.test(added), 'the controlling official with initials, name and how to reach them');
    assert.ok(/=IFCACTORROLE\(\.USERDEFINED\.,'ControllingOfficial',\$\);/.test(added) && /=IFCACTORROLE\(\.CLIENT\.,\$,\$\);/.test(added), 'the roles');
    assert.equal(count(/=IFCCLASSIFICATION\(/g), 2, 'the property requirements and the list of waste');
    assert.ok(/=IFCCLASSIFICATIONREFERENCE\(\$,'3',/.test(added) && /=IFCCLASSIFICATIONREFERENCE\(\$,'17 02 01',/.test(added), 'a property requirement and a waste code');
    assert.ok(/=IFCDOCUMENTINFORMATION\('BFS 2024:12','TIL','123',[^;]*'2026-01-15T00:00:00',\$,'2025-07-01',/.test(added), 'the regulation, when it changed, in force from');
    assert.ok(/=IFCDOCUMENTREFERENCE\(\$,'[0-9a-f-]{36}',\$,'SHA-256 039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81',#\d+\);/.test(added), 'the attachment by guid and SHA-256');
    // P-2668: the regulation and the attachment are documents of the project, where other programs list them.
    const listed = Array.from(added.matchAll(new RegExp(`=IFCRELASSOCIATESDOCUMENT\\('[^']{22}',\\$,'ControlPlan',\\$,\\(#${project}\\),#(\\d+)\\);`, 'g')), (x) => x[1]);
    assert.deepEqual(listed.sort(), Array.from(added.matchAll(/#(\d+)=IFCDOCUMENTINFORMATION\(/g), (x) => x[1]).sort(), 'each document once with the project'); assert.equal(listed.length, 2);
    assert.equal(count(/=IFCMETRIC\(/g), 3); assert.equal(count(/=IFCCONTEXTDEPENDENTUNIT\(/g), 2);
    assert.ok(/IFCTEXT\('0,8'\)/.test(added) && /IFCREAL\(0\.4\)/.test(added) && /IFCREAL\(1180\.\)/.test(added), 'measured values: a number as a real, anything else as text');
    assert.ok(/=IFCQUANTITYWEIGHT\('Mass',\$,#\d+,1200\.,\$\);/.test(added), 'the planned mass of waste');
    assert.equal(count(/=IFCAPPROVAL\(/g), 3); assert.equal(count(/=IFCRELASSOCIATESAPPROVAL\(/g), 3);
    // P-377: on IFC's own places, and no property set of the app's own.
    assert.ok(!/SE-Dataspatium/.test(added) && count(/=IFCPROPERTYSET\(/g) === 1 && count(/=IFCELEMENTQUANTITY\(/g) === 0, 'one property set, the standard\'s');
    const site = (/#(\d+)=IFCSITE\(/.exec(original) || [])[1];
    assert.ok(/=IFCPROPERTYSINGLEVALUE\('LandID',\$,IFCIDENTIFIER\('Exempel 1:1'\),\$\);/.test(added) && new RegExp(`=IFCRELDEFINESBYPROPERTIES\\('[^']{22}',\\$,'ControlPlan',\\$,\\(#${site}\\),#\\d+\\);`).test(added), 'the property on the site');
    assert.ok(/=IFCEVENTTIME\(\$,\$,\$,'2026-08-01T00:00:00',\$,\$,\$\);/.test(added) && /'PermitApplication',\$,\$,\.STARTEVENT\.,\.EVENTMESSAGE\.,/.test(added), 'the day of the application as an event');
    assert.equal(count(/=IFCOBJECTIVE\(/g), 2, 'the two property requirements that were assessed');
    assert.ok(/=IFCOBJECTIVE\('PBL [^']* 3','Fukt i [^']*',\.USERDEFINED\.,'SFS 2010:900',\$,'\d{4}-\d\d-\d\dT00:00:00','Critical',\$,\$,\.CODECOMPLIANCE\.,\$\);/.test(added) && /=IFCOBJECTIVE\('PBL [^']* 4',\$,[^;]*'Not critical'/.test(added), 'the risk assessment');
    assert.ok(/=IFCACTORROLE\(\.USERDEFINED\.,'Designer','Huset'\);/.test(added) && /=IFCDOCUMENTREFERENCE\(\$,\$,'Exempelcert 0001',\$,\$\);/.test(added), 'what a person designed, and a certificate');
    assert.ok(/=IFCRELASSOCIATESDOCUMENT\('[^']{22}',\$,'Documentation',\$,\(#\d+\),#\d+\);/.test(added), 'the documentation to be made');
    assert.ok(/=IFCCONSTRUCTIONMATERIALRESOURCE\('[^']{22}',\$,'[^']+',\$,'Waste','17 02 01',\$,\$,\$,#\d+,\.USERDEFINED\.\);/.test(added), 'the waste as a resource of its task');
    const maxBefore = Math.max(...Array.from(original.matchAll(/^#(\d+)=/gm), (x) => Number(x[1])));
    const newIds = Array.from(added.matchAll(/^#(\d+)=/gm), (x) => Number(x[1]));
    assert.ok(newIds.every((n) => n > maxBefore) && new Set(newIds).size === newIds.length, 'new STEP ids after the highest');
    const step = D.require('data/ifc-step');
    const summary = await step.summary(bytes);
    assert.ok(summary.types.some((x) => /task/i.test(x.name)), 'the copy reads as IFC');
    // The same plan gives the same GlobalIds again (F526 a): the task's is its point's BCF guid, IFC's way of writing a UUID.
    const again = new TextDecoder('latin1').decode(new Uint8Array(await (await exp.exportDataset(m.id, 'model-control-plan')).blob.arrayBuffer()));
    const gids = (x) => Array.from(x.slice(original.lastIndexOf('ENDSEC;')).matchAll(/=IFC[A-Z]+\('([^']{22})'/g), (y) => y[1]).sort();
    assert.deepEqual(gids(again), gids(text), 'the same GlobalIds in both exports');
    assert.ok(gids(text).includes(step.globalIdOf(a.guid)) && new Set(gids(text)).size === gids(text).length, 'the task named by its point, no GlobalId twice');
    assert.equal(step.globalIdOf('00000000-0000-0000-0000-000000000000'), '0000000000000000000000');
    assert.equal(step.globalIdOf('ffffffff-ffff-ffff-ffff-ffffffffffff'), '3$$$$$$$$$$$$$$$$$$$$$');
    assert.equal(step.uuidOf(step.globalIdOf(a.guid)), a.guid, 'and back');

    // KPL-16: read into another model (as another party would, from a version through the CDE), every row by its guid.
    const cp = D.require('io/exporters/control-plan-ifc');
    const m2 = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontrollplan ur IFC');
    created.push(m2.id);
    const nothing = await cp.fromIfc(m2.id).catch((e) => e);
    assert.equal(nothing.message, t('controlplan.ifc.err.notfound'), 'a file without a plan says so');
    const r = await cp.fromIfc(m2.id, bytes);
    assert.deepEqual([r.added, r.updated, r.verifications, r.missingFiles], [5, 0, 3, 1], 'five rows and three verifications; the attachment comes as a document');
    const theirs = await plan.list(m2.id);
    const fields = ['kind', 'title', 'status', 'method', 'due', 'stage', 'related', 'requirement', 'action', 'requirementText', 'who', 'role', 'documentation', 'basis', 'properties', 'elements', 'wasteRef'];
    for (const p of mine) {
      const q = theirs.find((x) => x.guid === p.guid);
      assert.ok(q, 'the row ' + p.title);
      for (const k of fields) assert.deepEqual(q[k], p[k], `${p.title}: ${k}`);
      assert.deepEqual(q.requirementRef && Object.assign({}, q.requirementRef, { fetched: '' }), p.requirementRef && Object.assign({}, p.requirementRef, { fetched: '' }), p.title + ': the requirement');
      assert.deepEqual(q.idsRef && q.idsRef.identifier, p.idsRef && p.idsRef.identifier, p.title + ': the IDS specification');
      assert.deepEqual(q.verifications.map((v) => [v.guid, v.result, v.value, v.unit, v.method, v.note, v.who, v.date]), p.verifications.map((v) => [v.guid, v.result, v.value, v.unit, v.method, v.note, v.who, v.date]), p.title + ': the verifications');
    }
    const facts = await plan.info(m.id); const got = await plan.info(m2.id);
    assert.deepEqual(got.project, facts.project, 'the project'); assert.deepEqual(got.organisation, facts.organisation, 'the organisation');
    assert.deepEqual(got.risk, facts.risk, 'the risk assessment');
    // How long a certificate is valid is said in neither format: the day stays when the plan is read again, for the same person and certificate only.
    const people = facts.organisation.concat([{ role: 'ka', name: 'Certifikat Prov', certificate: 'C-1', certificateUntil: '2027-12-31' }]); const bare = people.map((x) => Object.assign({}, x, { certificateUntil: undefined }));
    await plan.setInfo(m2.id, { organisation: people });
    const until = async (organisation) => { await plan.merge(m2.id, { info: { organisation }, points: [] }); return (await plan.info(m2.id)).organisation.find((x) => x.name === 'Certifikat Prov' && x.role === 'ka').certificateUntil; };
    assert.equal(await until(bare), '2027-12-31', 'the certificate\'s day stays');
    assert.equal(await until(bare.map((x) => (x.certificate === 'C-1' ? Object.assign({}, x, { certificate: 'C-2' }) : x))), '', 'not for another certificate');
    await plan.setInfo(m2.id, { organisation: facts.organisation });
    // Read again into the model it came from: the same rows, brought up to date, nothing added, what IFC lacks kept.
    const realOriginal = D.require('data/model').original;
    D.require('data/model').original = async () => ({ name: 'x.ifc', bytes });
    try {
      const same = await cp.fromIfc(m.id);
      assert.deepEqual([same.added, same.updated, same.missingFiles], [0, 5, 0], 'found by guid, the attachment already here');
      const after = await plan.list(m.id);
      assert.equal(after.length, mine.length);
      assert.equal(after.find((p) => p.guid === a.guid).requirementRef.fetched, '2026-11-01', 'when the requirement was fetched is kept');
      assert.equal(after.find((p) => p.guid === w.guid).idsRef.idsId, 'x', 'the IDS dataset is kept');
      // KPL-17: a file that already holds the plan gets the new one in its place, its entities with the same STEP ids.
      await plan.setStatus(m.id, w.guid, 'void');
      const next = new TextDecoder('latin1').decode(new Uint8Array(await (await exp.exportDataset(m.id, 'model-control-plan')).blob.arrayBuffer()));
      assert.equal((next.match(/=IFCWORKPLAN\(/g) || []).length, 1, 'one plan, not two');
      const named = (x) => new Map(Array.from(x.matchAll(/^#(\d+)=IFC[A-Z0-9]+\('([0-9A-Za-z_$]{22})'/gm), (y) => [y[2], y[1]]));
      const was = named(text); const now = named(next);
      assert.equal(now.size, Array.from(next.matchAll(/^#\d+=IFC[A-Z0-9]+\('[0-9A-Za-z_$]{22}'/gm)).length, 'no GlobalId twice');
      assert.ok(Array.from(was).every(([gid, id]) => now.get(gid) === id), 'every entity named in the first version keeps its STEP id');
      assert.ok(new RegExp(`#${now.get(step.globalIdOf(w.guid))}=IFCTASK\\([^;]*'Cancelled'`).test(next), 'the change is there');
      const defined = new Set(Array.from(next.matchAll(/^#(\d+)=/gm), (y) => y[1]));
      const refs = Array.from(next.slice(next.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (y) => y[1]);
      assert.ok(refs.every((x) => defined.has(x)), 'no reference without its entity');
      assert.ok(original.split('\n').filter((l) => /^#\d+=/.test(l)).every((l) => next.includes(l)), 'the model itself as it was');
    } finally { D.require('data/model').original = realOriginal; }
    // IFC 4.3 has the words of its own; IFC2X3 is refused.
    const small = new TextEncoder().encode("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('0000000000000000000001',$,$,$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;\n");
    const x3 = new TextDecoder().decode(cp.build(small, { schema: 'IFC4X3_ADD2', maxId: 1, project: 1, found: {} }, [{ title: 'A', kind: 'point', method: 'visual', status: 'open', verifications: [] }, { title: 'B', kind: 'point', method: 'test', status: 'done', verifications: [] }]).bytes);
    assert.ok(/\.INSPECTION\.\);/.test(x3) && /\.TESTING\.\);/.test(x3) && /#2=IFCWORKPLAN/.test(x3), 'INSPECTION and TESTING in IFC 4.3, after #1');
    const old = (() => { try { cp.build(small, { schema: 'IFC2X3', maxId: 1, project: 1, found: {} }, []); return null; } catch (e) { return e; } })();
    assert.equal(old && old.message, t('controlplan.ifc.err.schema', { schema: 'IFC2X3' }));
    // KPL-17: the model with its plan to the CDE, through both reviews: the model's file (answered here) and the control plan's,
    // whose choices the copy carries; the plan keeps the GlobalId of every export.
    const cdeSend = await D.ensure(['dela'], () => D.require('ui/share/cde-send'));
    const rv = D.require('ui/share/review'); const realReview = rv.review;
    rv.review = async () => ({ transform: {} });
    try {
      const going = cdeSend.fileOf({}, await datasets.get(m.id), { what: 'dataset', format: 'model-control-plan' });
      const dlg = await waitFor(() => { const d = openDialog(); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 8000, 'the control plan\'s review');
      const org = /** @type {any} */ (dlg.querySelector('[data-review-points="organisation"]'));
      org.value = 'hash'; org.dispatchEvent(new Event('change'));
      buttonIn(dlg, t('review.continue')).click();
      const file = await going;
      assert.ok(file instanceof File && /\.ifc$/.test(file.name), 'an IFC file');
      const sent = new TextDecoder('latin1').decode(new Uint8Array(await file.arrayBuffer()));
      assert.equal((sent.match(/=IFCWORKPLAN\(/g) || []).length, 1, 'one plan');
      assert.ok(!sent.includes('Testperson Ett') && !sent.includes('te@example.se') && !sent.includes('Entreprenören'), 'the names pseudonymised, the e-mail left out');
      const planOf = (x) => (/=IFCWORKPLAN\('([0-9A-Za-z_$]{22})'/.exec(x) || [])[1];
      assert.equal(planOf(sent), planOf(text), 'the plan with the GlobalId of every export');
      // A GlobalId may hold '$', so it is looked for as text, never as a pattern.
      assert.ok(sent.includes(`=IFCTASK('${step.globalIdOf(a.guid)}'`), 'the rows with their own GlobalIds');
    } finally { rv.review = realReview; }
    return 'ok';
  }, 90000);

  test('control plan (KPL-20): an attachment goes by its address on the server and its SHA-256, and is fetched only when it matches', async (assert) => {
    const plan = D.require('data/control-plan');
    const cp = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc'));
    const make = async (name) => { const x = await D.require('io/import').run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, name); created.push(x.id); return x; };
    const m = await make('Bilagor ut');
    const p = await plan.add(m.id, { title: 'Fuktmätning', method: 'measure' });
    await plan.addVerification(m.id, p.guid, { result: 'pass', value: '12', unit: '%', who: 'TE', date: '2026-12-06', files: [{ name: 'matning.pdf', type: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }] });
    const file = (await plan.list(m.id))[0].verifications[0].files[0];
    // As the BCF API's upload left it (data/control-plan send): the document's address on the server.
    const where = 'https://cde.example.se/bcf/3.0/projects/p1/documents/d1';
    await plan.setFileLocation(m.id, file.guid, where);
    const sum = '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81';
    // The committee's adoption (KPL-18): an IfcApproval on the plan, read back into the other model's facts.
    await plan.setInfo(m.id, { project: { property: 'Exempel 1:1', caseNumber: 'BN 2026-000123', adopted: '2026-10-01', decision: 'BN 2026-000123:7', committee: 'Byggnadsnämnden i Exempelkommun' } });
    const text = new TextDecoder('latin1').decode(new Uint8Array(await (await cp.toIfc(m.id)).arrayBuffer()));
    assert.ok(text.includes(`=IFCDOCUMENTREFERENCE('${where}','${file.guid}',$,'SHA-256 ${sum}',`), 'the address and the SHA-256 in the model');
    // Read into another model: the attachment is known by its address, not here yet, and goes on in that model's export.
    const other = await make('Bilagor in');
    const r = await cp.fromIfc(other.id, new TextEncoder().encode(text));
    assert.equal(r.missingFiles, 1);
    assert.ok(/=IFCAPPROVAL\('BN 2026-000123:7',[^;]*'2026-10-01T00:00:00','Approved',\$,\$,\$,#\d+\);/.test(text), 'the adoption as an approval');
    assert.equal((text.match(/=IFCRELASSOCIATESAPPROVAL\(/g) || []).length, 2, 'the adoption on the plan and the verification on its task');
    const pr = (await plan.info(other.id)).project;
    assert.deepEqual([pr.adopted, pr.decision, pr.committee, pr.caseNumber], ['2026-10-01', 'BN 2026-000123:7', 'Byggnadsnämnden i Exempelkommun', 'BN 2026-000123']);
    const v = (await plan.list(other.id))[0].verifications[0];
    assert.deepEqual([v.files.length, v.remote.length, v.remote[0].location, v.remote[0].sha256, v.remote[0].name], [0, 1, where, sum, 'matning.pdf']);
    const again = new TextDecoder('latin1').decode(new Uint8Array(await (await cp.toIfc(other.id)).arrayBuffer()));
    assert.ok(again.includes(`=IFCDOCUMENTREFERENCE('${where}','${file.guid}',$,'SHA-256 ${sum}',`), 'still named by address and SHA-256');
    // Fetched: what does not match its SHA-256 is refused, what does is kept.
    const asked = [];
    const wrong = await plan.fetchFiles(other.id, { download: async (f) => { asked.push(f.location); return new Uint8Array([9]); } });
    assert.deepEqual([wrong, asked], [{ fetched: 0, refused: 1, unreachable: 0 }, [where]]);
    const right = await plan.fetchFiles(other.id, { download: async () => new Uint8Array([1, 2, 3]).buffer });
    assert.deepEqual(right, { fetched: 1, refused: 0, unreachable: 0 });
    const w = (await plan.list(other.id))[0].verifications[0];
    assert.deepEqual([w.files.length, w.remote.length, Array.from(w.files[0].bytes)], [1, 0, [1, 2, 3]]);
    // An address in a model never reaches a host the person has not signed in to, nor anything but a BCF document.
    for (const bad of ['http://cde.example.se/bcf/3.0/projects/p1/documents/d1', 'https://elsewhere.example/bcf/3.0/projects/p1/documents/d1', 'https://cde.example.se/other', 'javascript:alert(1)']) {
      assert.equal(await plan.serverOf(bad), null, bad);
    }
    return 'ok';
  }, 60000);

  test('control plan (P-377): a file with the app\'s older property sets is read as before and written again without them; the property is the model\'s when the model says it', async (assert) => {
    const cp = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc'));
    const step = D.require('data/ifc-step');
    const row = 'aaaaaaaa-0000-4000-8000-000000000001';
    const g = (n) => step.globalIdOf('old:' + n);
    const file = (lines) => new TextEncoder().encode(`ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`);
    const set = (n, to, name, props) => props.map((p, i) => `#${n + 2 + i}=IFCPROPERTYSINGLEVALUE(${p},$);`).concat(`#${n}=IFCPROPERTYSET('${g(n)}',$,'SE-Dataspatium-KPL_${name}',$,(${props.map((_p, i) => '#' + (n + 2 + i)).join(',')}));`, `#${n + 1}=IFCRELDEFINESBYPROPERTIES('${g(n + 1)}',$,$,$,(#${to}),#${n});`);
    const model = [`#1=IFCPROJECT('${g(1)}',$,$,$,$,$,$,$,$);`, `#2=IFCSITE('${g(2)}',$,'Tomt',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);`];
    const old = file(model.concat(
      `#10=IFCWORKPLAN('${g(10)}',$,'Plan',$,'ControlPlan',$,'2026-12-01T00:00:00',$,$,$,$,'2026-09-01T00:00:00',$,.PLANNED.);`, `#11=IFCWORKSCHEDULE('${g(11)}',$,'Plan',$,$,$,'2026-12-01T00:00:00',$,$,$,$,'2026-09-01T00:00:00',$,.PLANNED.);`,
      `#12=IFCRELAGGREGATES('${g(12)}',$,$,$,#10,(#11));`, `#13=IFCRELDECLARES('${g(13)}',$,$,$,#1,(#10));`,
      set(20, 10, 'Plan', ["'Property',$,IFCLABEL('Exempel 1:1')", "'Applied',$,IFCDATE('2026-08-01')"]), set(30, 10, 'Risk', ["'Critical3',$,IFCBOOLEAN(.T.)", "'Reason3',$,IFCTEXT('Fukt')", "'Critical4',$,IFCBOOLEAN(.F.)", "'AssessedOn',$,IFCDATE('2026-08-02')"]),
      "#40=IFCPERSON('TE','Ett','Testperson',$,$,$,$,$);", `#41=IFCACTOR('${g(41)}',$,'Testperson Ett',$,$,#40);`, "#42=IFCACTORROLE(.USERDEFINED.,'ControllingOfficial',$);", `#43=IFCRELASSIGNSTOACTOR('${g(43)}',$,$,$,(#10),$,#41,#42);`,
      set(50, 41, 'Actor', ["'Certificate',$,IFCLABEL('Exempelcert 0001')", "'Designed',$,IFCTEXT('Huset')"]),
      `#60=IFCTASK('${step.globalIdOf(row)}',$,'Avfall',$,$,'1',$,'Open',$,.F.,$,$,.INSPECTION.);`, `#61=IFCRELASSIGNSTOCONTROL('${g(61)}',$,$,$,(#60),$,#11);`, set(70, 60, 'Point', ["'Documentation',$,IFCTEXT('protocol')"]),
      "#80=IFCCLASSIFICATION('Sveriges riksdag','SFS 2020:614',$,'Avfallsf\\X2\\00F6\\X0\\rordningen bilaga 3',$,$,$);", "#81=IFCCLASSIFICATIONREFERENCE($,'17 02 01',$,#80,$,$);", `#82=IFCRELASSOCIATESCLASSIFICATION('${g(82)}',$,$,$,(#60),#81);`,
      "#83=IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.);", "#84=IFCQUANTITYWEIGHT('Mass',$,#83,1200.,$);", `#85=IFCELEMENTQUANTITY('${g(85)}',$,'SE-Dataspatium-KPL_Waste',$,$,(#84));`, `#86=IFCRELDEFINESBYPROPERTIES('${g(86)}',$,$,$,(#60),#85);`).flat());
    const facts = await step.controlPlan(old, '', { owned: true });
    const read = cp.fromFacts(facts);
    const check = (x, say) => {
      assert.deepEqual([x.info.project.property, x.info.project.applied], ['Exempel 1:1', '2026-08-01'], say + ': the property and the application');
      assert.deepEqual(x.info.risk, { 3: { critical: true, reason: 'Fukt', at: '2026-08-02' }, 4: { critical: false, reason: '', at: '2026-08-02' } }, say + ': the risk assessment');
      assert.deepEqual(x.info.organisation.map((o) => [o.role, o.name, o.certificate, o.designed]), [['ka', 'Testperson Ett', 'Exempelcert 0001', 'Huset']], say + ': the person');
      assert.deepEqual(x.points.map((p) => [p.guid, p.documentation, p.wasteRef, p.elements]), [[row, 'protocol', { fraction: 'tra', code: '17 02 01', massKg: 1200 }, []]], say + ': the point');
    };
    check(read, 'the older file');
    const again = async (bytes, was) => cp.build(bytes, await step.anchors(bytes, []), was.points.map((p) => Object.assign({}, p, { wasteRef: { fraction: 'tra', code: '17 02 01', massKg: 1200 } })), { key: 'p377', info: was.info, replace: (await step.controlPlan(bytes, '', { owned: true })).owned, planGuid: facts.guid }).bytes;
    const next = await again(old, read);
    const text = new TextDecoder().decode(next);
    assert.ok(!/SE-Dataspatium/.test(text) && !/=IFCELEMENTQUANTITY\(/.test(text) && (text.match(/=IFCPROPERTYSET\(/g) || []).length === 1, 'written again without the older sets');
    check(cp.fromFacts(await step.controlPlan(next, '')), 'the new file');
    // Without a start of one's own the plan is written with one, since IFC wants it, and read as without (G729); a start given is kept.
    const starts = async (/** @type {string} */ start, /** @type {string} */ due) => {
      const made = cp.build(old, await step.anchors(old, []), read.points.map((p) => Object.assign({}, p, { due })), { key: 'p2325', info: Object.assign({}, read.info, { project: Object.assign({}, read.info.project, { start, end: '' }) }), replace: facts.owned, planGuid: facts.guid }).bytes;
      const back = cp.fromFacts(await step.controlPlan(made, '')).info.project;
      return [back.start || '', back.end || ''];
    };
    assert.deepEqual(await starts('', '2026-11-02'), ['', ''], 'no start and no end invented');
    assert.deepEqual(await starts('2026-10-01', '2026-11-02'), ['2026-10-01', ''], 'the start given');
    // Again in its own place, with another property: one set on the site, the new value.
    read.info.project.property = 'Exempel 1:2';
    const third = await again(next, read);
    const texts = new TextDecoder().decode(third);
    assert.equal((texts.match(/=IFCPROPERTYSET\(/g) || []).length, 1, 'the set of the plan replaced, not doubled');
    assert.ok(texts.includes("IFCIDENTIFIER('Exempel 1:2')") && !texts.includes("IFCIDENTIFIER('Exempel 1:1')"));
    const defined = new Set(Array.from(texts.matchAll(/^#(\d+)=/gm), (y) => y[1]));
    assert.ok(Array.from(texts.slice(texts.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (y) => y[1]).every((x) => defined.has(x)), 'no reference without its entity');
    // A model that says its own property keeps it, and the plan gets no second set beside it.
    const said = file(model.concat("#3=IFCPROPERTYSINGLEVALUE('LandID',$,IFCIDENTIFIER('Exempel 2:9'),$);", `#4=IFCPROPERTYSET('${g(4)}',$,'Pset_LandRegistration',$,(#3));`, `#5=IFCRELDEFINESBYPROPERTIES('${g(5)}',$,$,$,(#2),#4);`));
    const anchors = await step.anchors(said, []);
    assert.equal(anchors.site, null);
    const theirs = cp.build(said, anchors, read.points, { key: 'p377', info: read.info }).bytes;
    assert.equal((new TextDecoder().decode(theirs).match(/'Pset_LandRegistration'/g) || []).length, 1, 'the model\'s own set only');
    assert.equal(cp.fromFacts(await step.controlPlan(theirs, '')).info.project.property, 'Exempel 2:9', 'the property the model says');
    return 'ok';
  }, 30000);

  test('control plan (KPL-15): a requirement the rule library has as a number is an IfcObjective with its limit as an IfcMetric on the tasks, read back and replaced with the plan', async (assert) => {
    const cp = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc'));
    const step = D.require('data/ifc-step');
    const rules = D.require('data/rule-library');
    const ref = (regulation, paragraph) => ({ regulation, abbreviation: '', id: regulation.replace(/[ :]/g, ''), paragraph, heading: '', inForce: '2025-07-01', updated: '', link: '', fetched: '' });
    assert.equal(rules.ruleFor(ref('BFS 2024:12', '1_6')).id, 'door-passage', 'the section as the statute book\'s service names it');
    assert.equal(rules.ruleFor(ref('BFS 2024:12', '1:6')).id, 'door-passage');
    assert.equal(rules.ruleFor(ref('BFS 2024:9', '1_6')), null, 'another regulation');
    assert.equal(rules.ruleFor(ref('BFS 2024:12', '5_2')), null, 'a section without a number');
    const g = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
    const points = [
      { guid: g(1), title: 'Dörr A', kind: 'point', method: 'measure', status: 'open', requirementRef: ref('BFS 2024:12', '1_6'), verifications: [] },
      { guid: g(2), title: 'Dörr B', kind: 'point', method: 'measure', status: 'open', requirementRef: ref('BFS 2024:12', '1-6'), verifications: [] },
      { guid: g(3), title: 'Ramp', kind: 'point', method: 'measure', status: 'open', requirementRef: ref('BFS 2024:12', '2_4'), verifications: [] },
      { guid: g(4), title: 'Fri höjd', kind: 'point', method: 'measure', status: 'open', requirementRef: ref('BFS 2024:9', '2_25'), verifications: [] },
      { guid: g(5), title: 'Ljus', kind: 'point', method: 'visual', status: 'open', requirementRef: ref('BFS 2024:12', '5_2'), verifications: [] },
      { guid: g(6), title: 'Smal dörr', kind: 'deviation', related: g(1), action: 'Byt dörren', status: 'open', requirementRef: ref('BFS 2024:12', '1_6'), verifications: [] },
    ];
    const small = new TextEncoder().encode("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('0000000000000000000001',$,$,$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;\n");
    const out = cp.build(small, { schema: 'IFC4', maxId: 1, project: 1, found: {} }, points, { key: 'objectives' });
    const text = new TextDecoder().decode(out.bytes);
    const count = (x, re) => (x.match(re) || []).length;
    assert.equal(out.objectives, 3, 'one objective per rule');
    assert.equal(count(text, /=IFCOBJECTIVE\(/g), 3);
    assert.equal(count(text, /=IFCRELASSOCIATESCONSTRAINT\(/g), 3);
    assert.equal(count(text, /=IFCSIUNIT\(\*,\.LENGTHUNIT\.,\$,\.METRE\.\)/g), 1, 'the metre once');
    assert.ok(/=IFCOBJECTIVE\('BFS 2024:12 1 kap\. 6 \\X2\\00A7\\X0\\','[^']*0,80 meter',\.HARD\.,'BFS 2024:12',\$,\$,\$,\(#\d+\),\$,\.CODECOMPLIANCE\.,\$\);/.test(text), 'the section, its words and its regulation');
    assert.ok(/=IFCMETRIC\('ramp-slope',\$,\.HARD\.,\$,\$,\$,\$,\.LESSTHANOREQUALTO\.,\$,IFCRATIOMEASURE\(0\.0833/.test(text), 'a maximum slope as a ratio');
    assert.ok(/=IFCMEASUREWITHUNIT\(IFCLENGTHMEASURE\(2\.\),#\d+\);/.test(text), 'a length in metres, a whole number with its point');
    const facts = await step.controlPlan(out.bytes, '');
    const of = (n) => facts.tasks.find((x) => x.guid === step.globalIdOf(g(n)));
    assert.deepEqual(of(1).objectives.map((o) => [o.name, o.qualifier, o.grade, o.source]), [['BFS 2024:12 1 kap. 6 §', 'CODECOMPLIANCE', 'HARD', 'BFS 2024:12']], 'read back');
    assert.deepEqual(of(1).objectives[0].metrics, [{ name: 'door-passage', benchmark: 'GREATERTHANOREQUALTO', value: 0.8, measure: 'IFCLENGTHMEASURE', unit: 'METRE' }]);
    assert.equal(of(2).objectives[0].name, of(1).objectives[0].name, 'the two doors share the objective');
    const slope = of(3).objectives[0].metrics[0];
    assert.deepEqual([slope.benchmark, slope.measure, slope.unit, Math.abs(slope.value - 1 / 12) < 1e-12], ['LESSTHANOREQUALTO', 'IFCRATIOMEASURE', '', true]);
    assert.equal(of(4).objectives[0].metrics[0].value, 2);
    assert.deepEqual([of(5).objectives.length, of(6).objectives.length], [0, 0], 'none for a section without a number, nor for a deviation');
    // Written again in the plan's place (KPL-17): the objectives once, nothing left of the old ones.
    const old = await step.controlPlan(out.bytes, '', { owned: true });
    const anchors = await step.anchors(out.bytes, []);
    const next = new TextDecoder().decode(cp.build(out.bytes, anchors, points.slice(0, 2), { key: 'objectives', replace: old.owned, planGuid: old.guid }).bytes);
    assert.deepEqual([count(next, /=IFCOBJECTIVE\(/g), count(next, /=IFCMETRIC\(/g), count(next, /=IFCRELASSOCIATESCONSTRAINT\(/g), count(next, /=IFCSIUNIT\(/g)], [1, 1, 1, 1], 'only the doors\' objective');
    const docs = (/** @type {string} */ x) => [count(x, /=IFCDOCUMENTINFORMATION\(/g), count(x, /'ControlPlan',\$,\(#1\),#\d+\);/g)]; assert.deepEqual([docs(text), docs(next)], [[2, 2], [1, 1]], 'the regulations with the project, and those the new plan lacks are gone with their relationships');
    const defined = new Set(Array.from(next.matchAll(/^#(\d+)=/gm), (y) => y[1]));
    const used = Array.from(next.slice(next.indexOf('DATA;')).replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g), (y) => y[1]);
    assert.ok(used.every((x) => defined.has(x)), 'no reference without its entity');
    return 'ok';
  }, 30000);

  test('control plan (F266 d): the server\'s signatures as JWS in BCF documents, checked here against its JWK set; the plan\'s own topic for the versions, and the signature named in the model\'s IFC for the other parties', async (assert) => {
    const plan = D.require('data/control-plan');
    const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
    const cp = await D.ensure(['export'], () => D.require('io/exporters/control-plan-ifc'));
    let pair = null;
    try { pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); } catch (_e) { pair = null; }
    if (!pair) return 'skipped: this browser has no Ed25519 in WebCrypto';
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const kid = 'k-2026';
    const text = (s) => b64url(new TextEncoder().encode(s));
    const sha = async (bytes) => hexOf(await crypto.subtle.digest('SHA-256', bytes));
    world.topics = []; world.comments = new Map(); world.references = []; world.documents = [];
    world.jws = { keys: [{ kty: 'OKP', crv: 'Ed25519', x: jwk.x, kid, use: 'sig', alg: 'EdDSA' }], bytes: new Map() };
    /** The server: a JWS document named `name`, referred to from the topic. */
    const signAs = async (topicGuid, name, payload) => {
      const input = text(jcs({ alg: 'EdDSA', cty: 'application/json', kid, typ: 'JOSE' })) + '.' + text(jcs(payload));
      const jws = input + '.' + b64url(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(input)));
      const doc = { guid: uuid(980 + world.documents.length), filename: name };
      world.documents.push(doc); world.jws.bytes.set(doc.guid, new TextEncoder().encode(jws));
      world.references.push({ topic: topicGuid, document_guid: doc.guid, description: 'Serverns signatur (JWS)' });
      return doc;
    };
    const make = async (name) => { const x = await D.require('io/import').run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, name); created.push(x.id); return x; };
    realRequest = http.request; http.request = spyRequest;
    try {
      await opencde.capabilities(connector, { force: true });
      assert.equal((await opencde.jwks(connector)).keys[0].kid, kid, 'the key set from jwks_url');
      const m = await make('Signerad plan');
      const p = await plan.add(m.id, { title: 'Fuktmätning', method: 'measure', who: 'TE' });
      await plan.addVerification(m.id, p.guid, { result: 'pass', value: '12', unit: '%', who: 'TE', date: '2026-12-06', files: [{ name: 'matning.pdf', type: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }] });
      const before = spy.requests.length;
      const sent = await plan.send(connector, PROJECT, m.id);
      assert.deepEqual([sent.created, sent.comments], [1, 1]);
      assert.equal(spy.requests.slice(before).filter((r) => /\/signature$/.test(String(r.url)) && r.method === 'POST').length, 0, 'a server with a JWK set signs by itself: not asked');
      const topic = world.topics[0];
      const comment = world.comments.get(topic.guid)[0];
      // As the server does when the comment comes in on a topic labelled Kontrollplan.
      const attached = world.references.filter((x) => x.topic === topic.guid).map((x) => x.document_guid).sort();
      const documents = [];
      for (const g of attached) documents.push({ guid: g, sha256: await sha(world.jws.bytes.get(g)) });
      const payload = { v: 1, kind: 'control_plan_verification', server: BASE, project_id: PROJECT, signed_at: '2026-12-06T10:00:00Z', topic_guid: topic.guid, comment_guid: comment.guid, author: 'KA', author_id: 'ka', date: '2026-12-06T09:59:00Z', comment_sha256: await sha(new TextEncoder().encode(comment.comment)), viewpoint_guid: null, documents, topic_status: topic.topic_status || 'Ny kommentar', labels: topic.labels || [] };
      const sigDoc = await signAs(topic.guid, `${comment.guid}.jws`, payload);
      const pulled = await plan.pull(connector, PROJECT, m.id);
      assert.equal(pulled.verified, 1, JSON.stringify(pulled));
      const v = (await plan.list(m.id))[0].verifications[0];
      assert.deepEqual([v.server.jws.state, v.server.jws.kid, v.server.jws.document, v.server.jws.author], ['valid', kid, sigDoc.guid, 'KA'], JSON.stringify(v.server.jws));
      // A signature over another text of the comment, or other bytes of the attachment, does not hold.
      world.references = world.references.filter((x) => x.document_guid !== sigDoc.guid);
      await signAs(topic.guid, `${comment.guid}.jws`, Object.assign({}, payload, { documents: documents.map((x) => ({ guid: x.guid, sha256: 'f'.repeat(64) })) }));
      assert.equal((await plan.pull(connector, PROJECT, m.id)).failed, 1, 'other bytes of the attachment');
      assert.equal((await plan.list(m.id))[0].verifications[0].server.jws.reason, 'documents');
      world.references = world.references.filter((x) => !/\.jws$/.test((world.documents.find((d) => d.guid === x.document_guid) || {}).filename || ''));
      await signAs(topic.guid, `${comment.guid}.jws`, Object.assign({}, payload, { comment_sha256: 'e'.repeat(64) }));
      await plan.pull(connector, PROJECT, m.id);
      assert.equal((await plan.list(m.id))[0].verifications[0].server.jws.reason, 'comment_sha256', 'another text of the comment');
      world.references = world.references.filter((x) => !/\.jws$/.test((world.documents.find((d) => d.guid === x.document_guid) || {}).filename || ''));
      world.references.push({ topic: topic.guid, document_guid: sigDoc.guid, description: 'Serverns signatur (JWS)' });
      assert.equal((await plan.pull(connector, PROJECT, m.id)).verified, 1, 'the right one again');
      // The plan's own topic (F268 a): its guid the IfcWorkPlan's GlobalId as a UUID, labelled Kontrollplan, made once.
      const ifc = new TextDecoder('latin1').decode(new Uint8Array(await (await cp.toIfc(m.id)).arrayBuffer()));
      const planGid = /=IFCWORKPLAN\('([0-9A-Za-z_$]{22})',[^;]*?'ControlPlan'/.exec(ifc)[1];
      const planGuid = D.require('data/ifc-step').uuidOf(planGid);
      const made = await plan.planTopic(connector, PROJECT, m.id, planGid);
      assert.deepEqual([made.guid, made.created], [planGuid, true]);
      const pt = world.topics.find((x) => x.guid === planGuid);
      assert.ok(pt && pt.labels.includes('Kontrollplan') && pt.title === t('controlplan.bcf.plan', { name: 'Signerad plan' }), JSON.stringify(pt));
      assert.equal((await plan.planTopic(connector, PROJECT, m.id, planGid)).created, false, 'made once');
      // Before a version goes: only a server that gives its keys as a JWK set gets the topic.
      const cdeSend = await D.ensure(['dela'], () => D.require('ui/share/cde-send'));
      const withPlan = new File(['x'], 'x.ifc'); Object.defineProperty(withPlan, 'planGlobalId', { value: planGid });
      assert.equal((await cdeSend.planTopicFor(connector, PROJECT, { id: m.id }, withPlan)).created, false, 'the topic there already');
      assert.equal(await cdeSend.planTopicFor(connector, PROJECT, { id: m.id }, new File(['x'], 'x.ifc')), null, 'a file without a plan');
      // As the server does when the version comes: its signature from the plan's topic, read here.
      const version = { v: 1, kind: 'container_version', server: BASE, project_id: PROJECT, signed_at: '2026-12-06T11:00:00Z', topic_guid: planGuid.toUpperCase(), document_id: 'doc-1', version_index: 2, file_sha256: 'a'.repeat(64), state: null, previous: null };
      await signAs(planGuid, 'doc-1-v2.jws', version);
      await signAs(planGuid, 'doc-1-v3.jws', { v: 1, kind: 'control_plan_verification', server: BASE, project_id: PROJECT, signed_at: '2026-12-06T11:00:00Z' });
      await signAs(planGuid, 'doc-1-v4.jws', Object.assign({}, version, { version_index: 4, topic_guid: topic.guid, previous: 'b'.repeat(64) }));
      const withVersions = await plan.pull(connector, PROJECT, m.id);
      assert.deepEqual([withVersions.versions, withVersions.versionsValid], [3, 1], 'a version\'s signature holds, a verifikat\'s under a version\'s name does not, nor one for another topic');
      const sigs = await plan.signatures(m.id);
      assert.deepEqual(sigs.versions.map((x) => [x.versionIndex, x.state, x.reason || '']), [[2, 'valid', ''], [3, 'invalid', 'kind'], [4, 'invalid', 'topic_guid']]);
      // In the model's IFC: the signature on the verifikat's IfcApproval, and read into another party's model.
      const where = opencde.bcfDocumentUrl(connector, PROJECT, sigDoc.guid);
      const out = new TextDecoder('latin1').decode(new Uint8Array(await (await cp.toIfc(m.id)).arrayBuffer()));
      assert.ok(out.includes(`=IFCDOCUMENTREFERENCE('${where}','${sigDoc.guid}','${comment.guid}.jws','JWS EdDSA kid=${kid}',$);`), 'the signature named in the IFC');
      const other = await make('Annan part');
      await cp.fromIfc(other.id, new TextEncoder().encode(out));
      const w = (await plan.list(other.id))[0].verifications[0];
      assert.deepEqual([w.files.length + w.remote.length, w.server.jws.location, w.server.jws.state], [1, where, ''], 'the signature is not an attachment, and is not checked yet');
      const asked = [];
      const checked = await plan.checkSignatures(other.id, { download: async (s) => { asked.push(s.location); return world.jws.bytes.get(s.document); }, keys: async () => ({ keys: world.jws.keys }) });
      assert.deepEqual([checked, asked], [{ verified: 1, failed: 0, unsupported: 0, unreachable: 0 }, [where]]);
      assert.equal((await plan.list(other.id))[0].verifications[0].server.jws.state, 'valid');
      const wrong = await plan.checkSignatures(other.id, { download: async () => world.jws.bytes.get(world.documents.find((d) => d.filename === 'doc-1-v2.jws').guid), keys: async () => ({ keys: world.jws.keys }) });
      assert.equal(wrong.failed, 1, 'a version\'s signature in its place does not hold');
      const again = new TextDecoder('latin1').decode(new Uint8Array(await (await cp.toIfc(other.id)).arrayBuffer()));
      assert.ok(!again.includes('JWS EdDSA kid='), 'a signature that failed its check is not named on');
    } finally { http.request = realRequest; world.jws = null; await opencde.capabilities(connector, { force: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('control plan (P-2572): a point whose elements have no geometry gets no view, and its GlobalIds stand in the description, in the BCF file and on the server', async (assert) => {
    const plan = D.require('data/control-plan'); const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
    // One wall without a shape, among walls that have theirs.
    let bare = ''; const text = fixtures.ifcText({ walls: 2 }).replace(/(IFCWALL\('([^']+)',[^\n]*?'Yttervägg',#\d+),#\d+,/, (_m, head, guid) => { bare = guid; return head + ',$,'; }); assert.ok(bare, 'a wall to take the shape from');
    const made = await D.require('io/import').run(new File([text], 'utan-form.ifc'), { format: 'model' }, null, 'Utan form'); created.push(made.id);
    const cols = (await datasets.columns(made.id)).map((c) => c.name); const rows = (await datasets.query(made.id, {})).filter((r) => /wall/i.test(String(r[cols.indexOf('typ')]))).map((r) => ({ id: Number(r[cols.indexOf('id')]), guid: String(r[cols.indexOf('guid')]) }));
    assert.ok(rows.some((r) => r.guid === bare), 'the wall is an element all the same'); const shaped = /** @type {any} */ (rows.find((r) => r.guid !== bare)).guid; const gone = '0GoneFromTheModel00001';
    const none = await plan.add(made.id, { title: 'Utan form', elements: [bare] }); const lost = await plan.add(made.id, { title: 'Inte i modellen', elements: [gone] }); const some = await plan.add(made.id, { title: 'Delvis', elements: [bare, shaped] });
    const read = await bcfXml.read(new Uint8Array(await (await plan.toBcf(await datasets.get(made.id), await plan.list(made.id), { author: 'Prov' })).arrayBuffer()));
    const inFile = (title) => { const tp = read.topics.find((x) => x.title === title); return { said: plan.readLine(tp.description).elements, chosen: read.components.filter((c) => c.topic_guid === tp.guid).map((c) => c.ifc_guid).sort() }; };
    assert.deepEqual(inFile('Utan form'), { said: [bare], chosen: [] }, 'said in words, for BCF has no view without a camera'); assert.deepEqual(inFile('Inte i modellen'), { said: [gone], chosen: [] });
    assert.deepEqual(inFile('Delvis'), { said: undefined, chosen: [bare, shaped].sort() }, 'one with a shape is enough for the camera, and both are chosen');
    world.topics = []; world.viewpoints = new Map(); realRequest = http.request; http.request = spyRequest;
    try {
      await opencde.capabilities(connector, { force: true }); const sent = await plan.send(connector, PROJECT, made.id); assert.equal(sent.created, 3);
      const there = (title) => { const tp = world.topics.find((x) => x.title === title); return { said: plan.readLine(tp.description).elements, views: (world.viewpoints.get(tp.guid) || []).map((v) => [!!v.perspective_camera, v.components.selection.map((c) => c.ifc_guid).sort()]) }; };
      assert.deepEqual(there('Utan form'), { said: [bare], views: [] }, 'the server takes no view without a camera, and gets none'); assert.deepEqual(there('Inte i modellen'), { said: [gone], views: [] });
      assert.deepEqual(there('Delvis'), { said: undefined, views: [[true, [bare, shaped].sort()]] });
      const again = await plan.send(connector, PROJECT, made.id); assert.deepEqual([again.created, world.topics.length], [0, 3], 'and nothing twice');
      assert.deepEqual((await plan.list(made.id)).map((p) => [p.guid, p.elements]).sort(), [[none.guid, [bare]], [lost.guid, [gone]], [some.guid, [bare, shaped]]].sort(), 'the points here are as they were');
    } finally { http.request = realRequest; world.topics = []; world.viewpoints = new Map(); }
    return 'ok';
  }, 60000);

  test('control plan: cleanup', async () => {
    if (connector) { const opencde = D.require('api/families/opencde'); await opencde.logout(connector).catch(() => {}); await D.require('api/connectors').remove(connector.id); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    D.require('viz/model-draw').clearCache();
    return 'ok';
  });
})();
