// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the elements' status at the model's server (P-270) and the checklists per IFC class on site (P-336): the dialog and the card
 * against a mocked server under D.net.virtual that speaks Dataregium's element-status, and the way of a form to the phone and back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const http = D.require('api/http');
  const BASE = 'dataspatium-asset://elementstatus/one';
  const P = 'eeeeeeee-1111-4222-8333-555555555555';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const json = (data, extra) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {});
  const srv = { journal: /** @type {any[]} */ ([]), posts: /** @type {any[]} */ ([]), refuse: /** @type {any} */ (null), batches: /** @type {any[]} */ ([]), wrong: '' };
  const ctxOf = () => ({ shell: { log: () => {}, activate: () => {} }, store: { set: () => {}, get: () => ({}) }, ui: { toast: { show: () => {} } } });

  /** A signed-in connector to the mocked server, with the spy that lets the server read a request's body; `done` takes both away. */
  async function serve(many) {
    const seen = []; const last = () => seen[seen.length - 1] || {};
    const bodyOf = (req) => { try { return JSON.parse(String(req.body || '{}')); } catch (_e) { return {}; } };
    const ext = { enabled: true, parts: ['list', 'template', 'information_models', 'element_status'], states: ['wip'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', template_url: '/documents/1.0/projects/{project_id}/container-template', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}' };
    if (many) { ext.parts.push('element_status_batch'); ext.element_status_batch_url = '/documents/1.0/projects/{project_id}/information-models/{model_id}/element-status/batch'; }
    D.net.virtual('elementstatus/one/', (url) => {  // the name without the scheme
      const req = last(); const path = String(url).slice(BASE.length).split('?')[0]; const root = `/documents/1.0/projects/${P}/`;
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: ext } }));
      if (path === root + 'container-template') return Promise.resolve(json({ identifier: { fields: [] }, element_status_codes: [{ code: 'in_progress', title: 'Pågår' }, { code: 'installed', title: 'Monterad' }, { code: 'inspected', title: 'Inspected' }] }));
      if (path === root + 'information-models') return Promise.resolve(json([{ model_id: 'im0', name: 'Annan' }, { model_id: 'im1', name: 'Huset' }]));
      if (path === root + 'information-models/im0') return Promise.resolve(json({ model_id: 'im0', members: [{ document_id: 'other' }] }));
      if (path === root + 'information-models/im1') return Promise.resolve(json({ model_id: 'im1', members: [{ document_id: 'doc1' }] }));
      if (many && path === root + 'information-models/im1/element-status/batch') {
        const { items } = bodyOf(req); srv.batches.push(items);
        if (srv.refuse) return Promise.resolve(json(srv.refuse.body, { status: srv.refuse.status }));
        return Promise.resolve(json({ items: items.map((b) => {
          if (b.global_id === srv.wrong) return { client_id: b.client_id, result: 'refused', field: 'status', message: 'not in the template' };
          const had = srv.journal.find((x) => x.client === b.client_id);
          const entry = had || Object.assign({ recorded_at: '2026-12-23T08:00:00Z', by: 'snickare', team_name: 'Bygget', client: b.client_id }, b);
          if (!had) srv.journal.push(entry);
          return { client_id: b.client_id, result: had ? 'present' : 'recorded', entry };
        }) }));
      }
      if (path === root + 'information-models/im1/element-status') {
        if (String(req.method || 'GET') !== 'POST') return Promise.resolve(json({ items: srv.journal, next: String(srv.journal.length) }));
        const b = bodyOf(req); srv.posts.push(b);
        if (srv.refuse && srv.refuse.after <= srv.posts.length) return Promise.resolve(json(srv.refuse.body, { status: srv.refuse.status }));
        const had = srv.journal.find((x) => x.client === b.client_id);
        const entry = had || { global_id: b.global_id, status: b.status, at: b.at, recorded_at: '2026-12-23T08:00:00Z', by: 'snickare', team_id: 't1', team_name: 'Bygget', note: b.note || null, client: b.client_id };
        if (!had) srv.journal.push(entry);
        return Promise.resolve(json(entry, { status: had ? 200 : 201 }));
      }
      return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
    });
    const { opencde, families } = await D.ensure(['families'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const real = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE)) seen.push(req); return real(req); };
    const connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    // The servers of the tests share an address: what one could do is not kept for the next.
    await opencde.capabilities(connector, { force: true });
    await opencde.login(connector, { popup: (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
    return { connector, seen, done: async () => { http.request = real; D.net.unvirtual('elementstatus/one/'); await D.require('api/connectors').remove(connector.id).catch(() => {}); } };
  }
  /** A model as if fetched from the server. */
  async function house(name, connector) {
    const ds = await importer.run(fixtures.ifcFile({ walls: 3, spaces: true }), { format: 'model' }, null, name);
    if (connector) await datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source, { cde: { connectorId: connector.id, projectId: P, documentId: 'doc1', versionIndex: 1, kind: 'document' } }) });
    return datasets.get(ds.id);
  }

  test('element status: the marked elements\' status is read with who and when, nothing is sent before the press, and a refusal keeps the rest to send again with the same ids (P-270)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera']);
    const view = D.require('ui/bearbeta/element-status'); const status = D.require('data/element-status');
    Object.assign(srv, { journal: [], posts: [], refuse: null });
    const net = await serve(); let ds = null; let box = null;
    try {
      ds = await house('Statushuset', net.connector);
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const ids = (await engine.exec("select id from data where vaning = 'Plan 1' and typ like 'IfcWall%' order by id"))[0].values.map((r) => Number(r[0]));
      const rows = await view.rowsOf(ds.id, ids);
      assert.equal(rows.length, 3, 'the first storey\'s three walls, each with a GlobalId');
      srv.journal.push({ global_id: rows[0].guid, status: 'in_progress', at: '2026-12-20T08:00:00Z', recorded_at: '2026-12-20T08:00:01Z', by: 'murare', team_name: 'Bygget' });
      box = view.body(ctxOf(), ds, rows); document.body.appendChild(box.el);
      await box.load();
      assert.equal(box.state.error, '', 'connected');
      assert.deepEqual(box.state.link.models.map((m) => m.name), ['Huset'], 'the information model that holds the document');
      const text = box.el.querySelector(`[data-element-status-of="${rows[0].guid}"]`).textContent;
      assert.ok(text.includes('Pågår') && text.includes('murare') && text.includes('Bygget'), 'what, who: ' + text);
      assert.ok(srv.posts.length === 0 && /** @type {any} */ (box.el.querySelector('[data-element-status-set]')).hasAttribute('disabled'), 'nothing sent, and nothing to press before a status is chosen');
      const pick = /** @type {any} */ (box.el.querySelector('[data-element-status-code]')); pick.value = 'installed'; pick.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(srv.posts.length, 0, 'choosing sends nothing');
      srv.refuse = { after: 2, status: 423, body: { code: 'locked', held_by: 'arkitekten', until: '2026-12-23T12:00:00Z', message: 'locked' } };
      await box.set();
      assert.ok(srv.posts.length === 2 && box.state.left.length === 2 && box.state.error.includes('arkitekten'), box.state.error);
      srv.refuse = { after: 3, status: 403, body: { code: 'forbidden', message: 'A performer or a role above' } };
      await box.set();
      assert.equal(box.state.error, t('elstatus.err.role'), 'the role in plain words');
      srv.refuse = null;
      await box.set();
      assert.ok(box.state.left.length === 0 && box.state.error === '', box.state.error);
      assert.ok(srv.posts[1].client_id === srv.posts[2].client_id && srv.posts[2].client_id === srv.posts[3].client_id && srv.posts[1].at === srv.posts[3].at, 'the same entry each time');
      assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(srv.posts[0].client_id), 'a UUID of version 4\'s form: ' + srv.posts[0].client_id);
      const now = status.latest(srv.journal);
      assert.ok(rows.every((r) => now.get(r.guid).status === 'installed') && srv.journal.length === 4, 'one entry each');
      assert.ok(box.el.querySelector(`[data-element-status-of="${rows[2].guid}"]`).textContent.includes('snickare'), 'the server\'s answer is shown');
      assert.equal(status.refusal({ status: 404 }), t('elstatus.err.gone'));
      const local = await view.connected({ id: (ds = await (async () => { const old = ds; await datasets.remove(old.id); return house('Utan server', null); })()).id }).catch((e) => e);
      assert.equal(local.message, t('elstatus.err.noserver'), 'a model from a file says so');
    } finally { if (box) { box.destroy(); box.el.remove(); } if (ds) await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 60000);

  test('element status: a server that takes many gets them in one call, one refused does not stop the others, and what is sent again is not recorded twice (P-756)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera']);
    const view = D.require('ui/bearbeta/element-status'); const status = D.require('data/element-status');
    Object.assign(srv, { journal: [], posts: [], refuse: null, batches: [], wrong: '' });
    const net = await serve(true); let ds = null; let box = null;
    try {
      ds = await house('Många på en gång', net.connector);
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const ids = (await engine.exec("select id from data where vaning = 'Plan 1' and typ like 'IfcWall%' order by id"))[0].values.map((r) => Number(r[0]));
      const rows = await view.rowsOf(ds.id, ids);
      box = view.body(ctxOf(), ds, rows); document.body.appendChild(box.el);
      await box.load();
      const pick = /** @type {any} */ (box.el.querySelector('[data-element-status-code]')); pick.value = 'installed'; pick.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(srv.batches.length, 0, 'choosing sends nothing');
      srv.refuse = { status: 403, body: { code: 'forbidden', message: 'no' } };
      await box.set();
      assert.ok(srv.batches.length === 1 && box.state.left.length === 3 && box.state.error === t('elstatus.err.role'), 'a refusal of the whole call leaves them all: ' + box.state.error);
      srv.refuse = null; srv.wrong = rows[1].guid;
      await box.set();
      assert.ok(srv.batches.length === 2 && srv.posts.length === 0 && srv.batches[1].length === 3, 'one call for the three');
      assert.deepEqual(Object.keys(srv.batches[1][0]).sort(), ['at', 'client_id', 'global_id', 'status'], 'nothing else goes with them');
      assert.deepEqual(srv.batches[1], srv.batches[0], 'with the ids they had');
      assert.deepEqual(box.state.left.map((x) => x.global_id), [rows[1].guid], 'only the one refused is left');
      assert.equal(box.state.error, t('cde.field.status'), 'and why');
      srv.wrong = '';
      await box.set();
      assert.ok(srv.batches[2].length === 1 && srv.batches[2][0].client_id === srv.batches[0][1].client_id && srv.journal.length === 3 && box.state.left.length === 0 && !box.state.error, box.state.error);
      const { server } = box.state.link;
      const again = await status.send(server, 'im1', srv.batches[0]);
      assert.ok(again.done.length === 3 && again.left.length === 0 && srv.journal.length === 3, 'sent again: already there, not recorded twice');
      const mixed = await status.send(server, 'im1', [{ global_id: 'kort', status: 'installed', at: '2026-12-23T09:00:00Z' }, srv.batches[0][0]]);
      assert.ok(mixed.done.length === 1 && mixed.left[0].global_id === 'kort' && status.refusal(mixed.error) === t('cde.status.err.global_id') && srv.batches[4].length === 1, 'one with no GlobalId stays here and does not turn the others away');
      const said = [];
      const many = Array.from({ length: 501 }, (_, i) => ({ global_id: String(i).padStart(22, '0'), status: 'installed', at: '2026-12-23T09:00:00Z' }));
      const all = await status.send(server, 'im1', many, (i, n) => { said.push([i, n]); });
      assert.equal(all.done.length, 501, 'all of them'); assert.deepEqual(said, [[0, 500], [500, 1]], 'at most 500 a call');
    } finally { if (box) { box.destroy(); box.el.remove(); } if (ds) await datasets.remove(ds.id); await net.done(); }
    return 'ok';
  }, 60000);

  test('site checklists: walls of the same name are told apart by their side of the building and their length, one alone keeps its name, and a server\'s own statuses have the app\'s words (G735, G736)', async (assert) => {
    const lists = D.require('data/site-checklists'); const net = await serve(); let ds = null;
    try {
      ds = await house('Likahuset', net.connector);
      const read = async () => (await lists.elementsOf(ds.id, ['IfcWall'], 'Plan 1'));
      assert.equal((await lists.placesOf(ds.id, await read())).size, 0, 'names of their own need nothing more');
      await (await datasets.ensureOpen(ds.id)).engine.exec("update data set namn = 'Yttervägg' where typ = 'IfcWall'");
      const walls = await read(); const said = Array.from((await lists.placesOf(ds.id, walls)).values());
      assert.ok(walls.length === 3 && new Set(said).size === 3, 'three texts: ' + said.join(' | '));
      const side = (x) => said.some((s) => s.startsWith(t('sitecheck.place.' + x)));
      assert.ok(side('w') && side('e') && said.every((s) => /\d/.test(s)), 'west and east, with their length: ' + said.join(' | '));
      const { codes } = await D.require('data/element-status').connect(await D.require('data/element-status').serverOf(ds));
      assert.deepEqual(codes.map((c) => c.title), ['Pågår', 'Monterad', 'Inspected'].map((x, i) => t('elstatus.code.' + ['in_progress', 'installed', 'inspected'][i])), 'the app\'s words');
    } finally { await net.done(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('site checklists: the lists are the person\'s to change, a form goes to the phone and is answered there, and the answers come back as a table, issues and statuses, each once (P-336)', async (assert) => {
    await D.ensure(['mobile', 'field', 'families']);
    const lists = D.require('data/site-checklists'); const cardMod = D.require('ui/kinds/site-checklist');
    const mobile = D.require('mobile/app'); const collect = D.require('data/field-collect'); const fieldForm = D.require('data/field-form');
    const { elementOfCode } = D.require('mobile/checklist');
    const before = await idb.getSetting('site.checklists', null);
    Object.assign(srv, { journal: [], posts: [], refuse: null });
    const phone = document.createElement('div'); phone.style.cssText = 'position:absolute; left:-10000px; top:0; width:360px; height:800px;'; document.body.appendChild(phone);
    const net = await serve(); let app = null; let form = null; let ds = null; const made = [];
    try {
      await lists.reset();
      const own = await lists.lists();
      assert.ok(own.IfcDoor.length >= 3 && own.IfcDoor.every((x) => x.length > 5), 'lists from the start: ' + JSON.stringify(own.IfcDoor));
      await lists.setList('IfcWall', 'I lod?\n\n I lod? \nTätad?');
      assert.deepEqual((await lists.lists()).IfcWall, ['I lod?', 'Tätad?'], 'one a line, once');
      assert.equal((await lists.setList('dörr', 'x').catch((e) => e)).message, t('sitecheck.err.class'));
      ds = await house('Checkhuset', net.connector);
      const elements = (await lists.elementsOf(ds.id, (await lists.classesOf(ds.id)).map((x) => x.typ), 'Plan 1')).filter((e) => /^IfcWall/.test(e.typ));
      assert.equal(elements.length, 3, 'the first storey\'s walls');
      // One element has a mark of its own on its label.
      await (await datasets.ensureOpen(ds.id)).engine.exec(`update data set tagg = case when guid = '${elements[1].guid}' then 'V-17' end`);
      const out = await lists.formOf(ds, elements, [{ code: 'installed', title: 'Monterad' }]); made.push(out.tableId);
      form = out.form;
      assert.ok(form.position === 'off' && form.checklist.elements.length === 3 && Object.keys(form.checklist.elements[0]).join() === 'guid,typ,name,storey', 'what leaves: names, classes, storeys and GlobalIds');
      assert.deepEqual(form.checklist.elements.map((e) => e.marks || null), [null, ['V-17'], null], 'and the marks of those that have any');

      // On the phone.
      app = await mobile.start(phone, { hash: '' });
      const kept = await mobile.keep(out.pack.blob, out.pack.name, 'Datorn');
      app.state.bundles = await mobile.listBundles();
      await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((x) => x.kind === 'form' && x.form.id === form.id));
      const first = elements[0]; const code = D.require('data/deep-link').linkOf(ds, { element: first.guid });
      assert.ok(elementOfCode(code) === first.guid && elementOfCode(first.guid) === first.guid && elementOfCode('https://x/?element=kort') === null && elementOfCode('dataspatium-kp:x') === null, 'the QR label\'s element, by link or GlobalId');
      const site = app.field.site; assert.ok(site.find('v-17').guid === elements[1].guid && site.find(code).guid === first.guid && site.find('V-1') === null && site.find('https://exempel.se/V-17') === null, 'or by its own mark');
      await waitFor(() => phone.querySelector(`[data-site-element="${first.guid}"]`), 8000, 'the elements'); const waits = phone.querySelector(`[data-site-element="${first.guid}"] svg`).innerHTML; const drawn = (/** @type {string} */ name) => { const x = D.require('ui/icons').icon(name, 20); return (x.matches('svg') ? x : x.querySelector('svg')).innerHTML; };
      assert.ok(waits === drawn('square') && waits !== drawn('square-check'), 'nothing answered is not ticked (G810)');
      /** @type {any} */ (phone.querySelector(`[data-site-element="${first.guid}"]`)).click();
      const question = (name) => waitFor(() => Array.from(phone.querySelectorAll('[data-site-question]')).find((x) => x.getAttribute('data-site-question') === name), 5000, name);
      const press = async (name, result) => /** @type {any} */ ((await question(name)).querySelector(`[data-site-result="${result}"] button`)).click();
      await press('I lod?', 'ok');
      await waitFor(async () => (await question('I lod?')).getAttribute('data-site-answer') === 'ok', 5000, 'the answer kept');
      await press('Tätad?', 'avvikelse');
      await waitFor(() => phone.querySelector('[data-site-head]'), 5000, 'the row of a deviation opens');
      assert.ok(phone.querySelector('[data-field="anmarkning"]') && !phone.querySelector('[data-field="globalid"]') && !phone.querySelector('[data-field="status"]'), 'only what concerns the answer');
      const note = /** @type {any} */ (phone.querySelector('[data-field="anmarkning"]')); note.value = 'Glipa vid golvet'; note.dispatchEvent(new Event('input', { bubbles: true }));
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 150; canvas.getContext('2d').fillRect(10, 10, 50, 50);
      await app.field.addPhotos([new File([await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))], 'glipa.jpg', { type: 'image/jpeg' })]);
      await app.field.saveRow(false);
      assert.ok(phone.querySelector('[data-site-open]') && app.field.rows.length === 2, 'back at the element, a row an answer');
      await app.field.site.answer(first, '', 'installed');
      assert.equal(app.field.rows.filter((r) => r.values.status === 'installed').length, 1, 'the status is a row of its own');
      app.field.back();
      assert.ok(phone.querySelector(`[data-site-element="${first.guid}"]`).textContent.includes(t('sitecheck.m.done', { done: '2', n: '2' })), 'the list counts the answers');

      // Back on the computer.
      const take = async (rows) => { const items = await app.field.packages(rows); const res = await collect.apply(await collect.plan(await fieldForm.readPackage(new Blob([items[0].data])))); if (res.imagesId && !made.includes(res.imagesId)) made.push(res.imagesId); return res; };
      await take(app.field.rows);
      const rows = await lists.results(ds.id);
      assert.deepEqual(rows.map((r) => r.resultat || r.status).sort(), ['avvikelse', 'installed', 'ok'], 'the inspections');
      // Changed after it was sent: the same row, not one more.
      await app.field.markSent(form.id, app.field.rows.map((r) => r.id));
      await app.field.site.answer(first, 'I lod?', 'ej_aktuellt');
      await take(app.field.rows.filter((r) => !r.sentAt));
      const again = await lists.results(ds.id);
      assert.ok(again.length === 3 && again.some((r) => r.resultat === 'ej_aktuellt') && !again.some((r) => r.resultat === 'ok'), JSON.stringify(again.map((r) => r.resultat)));

      const chosen = []; const ctx = ctxOf(); ctx.store.set = (/** @type {any} */ x) => { if ('selectedId' in x) chosen.push(x.selectedId); };
      const card = cardMod.create(ctx, ds); await card.refresh();
      assert.ok(card.el.querySelector('[data-site-issues]') && card.el.querySelector('[data-site-status-send]'), 'the card offers both');
      assert.equal(card.el.querySelector('[data-site-issues]').getAttribute('label') || card.el.querySelector('[data-site-issues]').textContent.trim(), t('sitecheck.issues', { n: 1 })); if (['sv', 'en'].includes(D.require('ui/i18n').language())) assert.ok(/ (avvikelse|deviation)$/.test(t('sitecheck.issues', { n: 1 })) && /(avvikelser|deviations)$/.test(t('sitecheck.issues', { n: 2 })), 'one is one (G810)');
      const had = new Set((await datasets.list()).map((d) => d.id));
      await card.issues();
      assert.equal(card.state.error, ''); assert.deepEqual(chosen, [ds.id], 'the checklist stays the one that is open (P-2609)');
      const fresh = (await datasets.list()).filter((d) => !had.has(d.id)); made.push(...fresh.map((d) => d.id));
      assert.ok(fresh.some((d) => d.rowCount === 1) && !card.el.querySelector('[data-site-issues]'), 'one issue, offered once');
      const read = await D.require('data/bcf-xml').read(new Uint8Array(await (await lists.issuesFile(ds, again.filter((r) => r.resultat === 'avvikelse'))).arrayBuffer()));
      assert.ok(read.topics[0].title.includes('Tätad?') && read.topics[0].description.includes('Glipa vid golvet') && read.components.some((c) => c.ifc_guid === first.guid) && read.snapshots.length === 1, 'the element, the note and the photo');

      assert.equal(srv.posts.length, 0, 'no status sent before the press');
      await card.sendStatuses();
      assert.ok(card.state.error === '' && srv.posts.length === 1 && srv.posts[0].global_id === first.guid && srv.posts[0].status === 'installed' && Math.abs(Date.parse(srv.posts[0].at) - Date.now()) < 120000, card.state.error + JSON.stringify(srv.posts));
      await card.sendStatuses();
      assert.ok(srv.posts.length === 1 && card.state.said === t('sitecheck.status.none'), 'what the journal has is not sent again');
    } finally {
      if (app) {
        if (form) { for (const r of await idb.getSetting('mobile.field.rows.' + form.id, []) || []) for (const ph of r.photos || []) await idb.deleteBlob('mfield:' + ph.name); await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
        app.destroy();
        for (const x of await mobile.listBundles()) await mobile.removeBundle(x.id);
      }
      phone.remove();
      for (const id of made) { await idb.deleteSetting('site.checklists.issued:' + id).catch(() => {}); await datasets.remove(id).catch(() => {}); }
      if (ds) await datasets.remove(ds.id);
      if (before) await idb.setSetting('site.checklists', before); else await lists.reset();
      await net.done();
    }
    return 'ok';
  }, 120000);
})();
