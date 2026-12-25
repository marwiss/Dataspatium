// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a container's description and moves on a pinned OpenCDE server (ui/datasets/server-fields, server-revisions and
 * server-views, lent to ui/datasets/server-send): the type and the classification from the project's template when a container is
 * created and changed, the status when it is shared, a revision refused with a reason, a whole information model published container by
 * container or in one call, each under the ETag that was read, a model's team changed by a manager, and the views beside the folders. Against a
 * mocked server under D.net.virtual. Nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const places = D.require('platform/storage/places');
  const datasets = D.require('data/datasets');
  const http = D.require('api/http');
  const BASE = 'dataspatium-asset://serverrevisions/one';
  const P = 'eeeeeeee-1111-4222-8333-777777777777';
  const NAMES = { a: 'Arkitektur', k: 'Konstruktion' };
  const VIEW_KEY = 'dataspatium.cde.view';
  const seen = [];
  const w = { n: 0, check: /** @type {any} */ (null), locked: new Set(), refuse: '', manager: false, swedish: false, own: /** @type {any} */ (null), containers: new Map(), model: /** @type {any} */ (null), stays: '', trash: /** @type {any[]} */ ([]) };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const json = (data, extra) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {});
  const bodyOf = (req) => { try { return JSON.parse(String(req.body || '{}')); } catch (_e) { return {}; } };
  const teamOf = (id) => (id ? { team_id: id, name: NAMES[id] } : null);
  const etagOf = (c) => `"e${c.etag}"`;
  const ACTIONS = { wip: ['update', 'upload', 'share'], shared: ['revise', 'publish'], published: ['revise'] };
  /** The status codes of the template the project has now. */
  const statusCodes = () => (w.own ? w.own.status_codes : w.swedish ? [{ code: 'BL', title: 'Bygglovshandling' }] : template.status_codes);
  const template = { name: 'neutral', presets: ['neutral', 'sv-exempel'], identifier: { delimiter: '-', fields: [] }, container_types: ['model', 'drawing', 'pm'], classification: { system: 'Projektets', codes: [{ code: 'A1', title: 'Hus' }, { code: 'B2', title: 'Mark' }] }, status_codes: [{ code: 'S1', title: 'Samordning' }, { code: 'A', title: 'Godkänd' }] };
  function seed(id, over) {
    const state = over.state || 'wip';
    w.containers.set(id, { document_id: id, title: over.title || id, information_id: null, fields: {}, description: '', path: over.path || '/', container_type: over.type || null, classification: over.cls || null, team: teamOf(over.team), latest_version: { version_index: 1, files: [{ file_name: id + '.csv' }] }, revision: { revision_id: 'r' + id, number: 1, code: state === 'wip' ? '' : 'P01', status: over.status || '', state }, actions: over.actions || ACTIONS[state], etag: 1 });
  }
  const ext = { enabled: true, team_visibility: true, parts: ['list', 'template', 'update', 'create', 'transitions', 'revisions', 'journal', 'information_models', 'trash'], trash_url: '/documents/1.0/projects/{project_id}/trash', states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', template_url: '/documents/1.0/projects/{project_id}/container-template', information_models_url: '/documents/1.0/projects/{project_id}/information-models', information_model_url: '/documents/1.0/projects/{project_id}/information-models/{model_id}' };

  D.net.virtual('serverrevisions/one/', (url) => {
    const req = seen[seen.length - 1] || { method: 'GET', headers: {} };
    const path = (url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname).split('?')[0];
    const method = String(req.method || 'GET').toUpperCase();
    const ifMatch = (req.headers || {})['If-Match'];
    const root = `/documents/1.0/projects/${P}/`;
    const reply = (data, extra) => Promise.resolve(json(data, extra));
    const refuse = (etag) => (!ifMatch ? reply({ code: 'precondition_required', message: 'If-Match' }, { status: 428 }) : ifMatch !== etag ? reply({ code: 'precondition_failed', message: 'stale' }, { status: 412 }) : null);
    if (path === '/foundation/versions') return reply({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
    if (path === '/foundation/1.0/auth') return reply({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', supported_oauth2_flows: ['authorization_code_grant'] });
    if (path === '/foundation/oauth2/token') return reply({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600, scope: 'profile bcf documents project' });
    if (path === '/.well-known/dataregium') return reply({ server: { name: 'Dataregium' }, apis: {}, extensions: { project_administration: { enabled: true, url: '/manage/1.0/projects', teams_url: '/manage/1.0/projects/{project_id}/teams', scope: 'project' }, containers: ext } });
    if ((method === 'POST' || method === 'PATCH') && path.startsWith(root) && w.refuse) { const name = w.refuse; w.refuse = ''; return reply({ code: 'validation_error', field: name, message: 'the template' }, { status: 400 }); }
    if (path === '/bcf/3.0/projects') return reply([{ project_id: P, name: 'Revisionsprojektet' }]);
    if (path === '/bcf/3.0/projects/' + P) return reply({ project_id: P, name: 'Revisionsprojektet', authorization: { project_actions: ['update', 'createTopic', 'createDocument'] } });
    if (path === '/foundation/1.0/current-user') return reply({ id: 'anna', name: 'Anna' });
    if (path === `/bcf/3.0/projects/${P}/files_information`) return reply(Array.from(w.containers.values(), (x) => ({ display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }, { field_display_name: 'Document id', field_value: x.document_id }, { field_display_name: 'Version index', field_value: '1' }], file: { filename: x.latest_version.files[0].file_name, reference: `${BASE}/documents/1.0/documents/${x.document_id}/versions/1/download` } })));
    if (path === `/manage/1.0/projects/${P}/teams`) return reply({ items: Object.keys(NAMES).map(teamOf), total: 2 });
    if (path === root + 'container-template' && method === 'PUT') { if (!w.manager) return reply({ code: 'forbidden', message: 'manager' }, { status: 403 }); const no = refuse(w.own ? '"t3"' : w.swedish ? '"t2"' : '"t1"'); if (no) return no; w.swedish = bodyOf(req).preset === 'sv-exempel'; w.own = bodyOf(req).template || null; }
    if (path === root + 'container-template' && w.own) return reply(Object.assign({}, w.own, { presets: ['neutral', 'sv-exempel'] }), { headers: { ETag: '"t3"' } });
    if (path === root + 'container-template' && w.swedish) return reply(Object.assign({}, template, { name: 'sv-exempel', presets: ['neutral', 'sv-exempel'], identifier: { delimiter: '-', fields: [{ name: 'projekt', title: 'Projekt', codes: [] }] }, status_codes: statusCodes() }), { headers: { ETag: '"t2"' } });
    if (path === root + 'container-template') return reply(template, { headers: { ETag: '"t1"' } });
    if (path === root + 'containers' && method === 'POST') {
      const b = bodyOf(req);
      const id = 'n' + (++w.n);
      seed(id, { title: b.title, path: b.path, type: b.container_type, cls: b.classification });
      return reply({ container: w.containers.get(id) }, { status: 201 });
    }
    if (path === root + 'containers') return reply(Array.from(w.containers.values()));
    if (path === root + 'information-models') return reply(w.model ? [{ model_id: 'm1', name: w.model.name, team: w.model.team, member_count: w.model.members.length, actions: w.model.actions }] : []);
    if (path === root + 'information-models/m1') {
      const m = w.model;
      if (method === 'PATCH') {
        const no = refuse(`"m${m.etag}"`); if (no) return no;
        const b = bodyOf(req);
        if ('team_id' in b) m.team = teamOf(b.team_id);
        if (b.name) m.name = b.name;
        m.etag++;
      }
      return reply(Object.assign({}, m, { members: m.members.map((id) => w.containers.get(id)) }), { headers: { ETag: `"m${m.etag}"` } });
    }
    if (path === root + 'information-models/m1/publication' && method === 'POST') {
      const b = bodyOf(req);
      if (w.check && w.check.left > 0) { w.check.left--; for (const x of b.containers) w.containers.get(x.document_id).etag++; return reply({ code: 'conflict', reason: 'checking', message: 'The version is still being checked' }, { status: 409, headers: { 'Retry-After': '1' } }); }
      if (b.reason === 'fel') return reply({ code: 'validation_error', field: 'reason', message: 'reason' }, { status: 400 });
      if (b.containers.some((x) => x.status && !statusCodes().some((y) => y.code === x.status))) return reply({ code: 'validation_error', field: 'containers', message: 'status' }, { status: 400 });
      const why = (x) => { const c = w.containers.get(x.document_id); return !w.model.members.includes(x.document_id) ? 'not_in_model' : w.locked.has(x.document_id) ? 'locked' : etagOf(c) !== x.etag ? 'changed' : c.revision.state !== 'shared' ? 'not_shared' : ''; };
      const stop = b.containers.map((x) => ({ document_id: x.document_id, code: why(x), message: '<img src=x>' })).filter((x) => x.code);
      if (stop.length) return reply({ code: 'conflict', field: 'containers', message: 'none is', containers: stop }, { status: 409 });
      const all = new Set(b.containers.map((x) => x.document_id));
      if (!b.dry_run) for (const x of b.containers) { const c = w.containers.get(x.document_id); c.revision = Object.assign({}, c.revision, { state: 'published', code: 'C01', status: x.status || c.revision.status }); c.actions = ACTIONS.published; c.etag++; }
      return reply({ dry_run: b.dry_run, published: Array.from(all, (id) => ({ document_id: id, revision: { code: 'C01', state: 'published' }, etag: '"of-the-trial"' })),
        left_out: w.model.members.filter((id) => !all.has(id)).map((id) => { const c = w.containers.get(id); const state = c.revision.state; return { document_id: id, title: c.title, state, code: state === 'published' ? 'already_published' : state === 'shared' ? 'not_named' : 'not_shared' }; }) });
    }
    // The trash (Dataregium's ADR 0045): a manager's, and a document there is in no list.
    if (path === root + 'trash') return w.manager ? reply(w.trash.map((x) => x.row)) : reply({ code: 'forbidden', message: 'manager' }, { status: 403 });
    const back = path.match(/\/trash\/([^/]+)\/restore$/);
    if (back) {
      const x = w.trash.find((y) => y.row.document_id === back[1]); if (!x) return reply({ message: 'no such' }, { status: 404 });
      if (x.taken) { x.taken = false; return reply({ code: 'conflict', field: 'information_id', message: 'taken' }, { status: 409 }); }
      w.trash.splice(w.trash.indexOf(x), 1); w.containers.set(back[1], x.held); return reply(x.held, { headers: { ETag: etagOf(x.held) } });
    }
    const gone = path.match(/\/containers\/([^/]+)\/trash$/);
    if (gone && method === 'POST') {
      const held = w.containers.get(gone[1]); if (!w.manager) return reply({ code: 'forbidden', message: 'manager' }, { status: 403 }); const no = refuse(etagOf(held)); if (no) return no;
      if (w.stays) { const reason = w.stays; w.stays = ''; return reply({ code: 'conflict', reason, message: '<img src=x>' }, { status: 409 }); }
      w.containers.delete(gone[1]); w.trash.unshift({ held, taken: false, row: { document_id: gone[1], title: held.title, information_id: null, file_name: 'plan.pdf', versions: 2, size_in_bytes: 2048, trashed_at: '2026-12-25T10:00:00Z', trashed_by: 'anna', reason: bodyOf(req).reason || null } });
      return reply(null, { status: 204 });
    }
    const one = path.match(/\/containers\/([^/]+)(\/transitions)?$/);
    const c = one && w.containers.get(one[1]);
    if (!c) return reply({ message: 'Not Found' }, { status: 404 });
    if (method !== 'GET') { const no = refuse(etagOf(c)); if (no) return no; }
    const b = bodyOf(req);
    if (one[2] && w.check && w.check.left > 0) {
      const now = w.check; now.left--;
      // The check counts the requirements anew, and with them the container's ETag.
      if (now.reason !== 'issues') { c.requirements_summary = now.summary; c.etag++; if (now.rename) c.title = now.rename; }
      return reply({ code: 'conflict', reason: now.reason || 'checking', checks: now.checks, message: 'Servern prövar just nu' }, { status: 409, headers: now.reason ? {} : { 'Retry-After': now.wait } });
    }
    if (one[2]) {
      if (b.outcome === 'rejected') { if (!b.reason) return reply({ code: 'validation_error', field: 'reason', message: 'reason' }, { status: 400 }); c.etag++; return reply(c, { headers: { ETag: etagOf(c) } }); }
      if (b.status && !statusCodes().some((x) => x.code === b.status)) return reply({ code: 'validation_error', field: 'status', message: 'status' }, { status: 400 });
      c.revision = Object.assign({}, c.revision, { state: b.to, code: 'P01', status: b.status || c.revision.status });
      c.actions = ACTIONS[b.to]; c.etag++;
    } else if (method === 'PATCH') { Object.assign(c, b); c.etag++; }
    // The number behind the ETag is the mock's own and is in no body, as on the server.
    return reply(Object.assign({}, c, { etag: undefined }), { headers: { ETag: etagOf(c) } });
  });

  /** Answer the dialog of `kind`: `fill` sets its fields, then the button with `label` is pressed. */
  async function answer(kind, label, fill) {
    const body = await waitFor(() => document.querySelector(`dialog[open] [data-server-dialog="${kind}"]`), 8000, 'the dialog ' + kind);
    if (fill) await fill(body);
    const dlg = /** @type {HTMLElement} */ (body.closest('dialog'));
    const btn = await waitFor(() => Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label), 3000, label);
    /** @type {HTMLElement} */ (btn.querySelector('button')).click();
  }
  const field = (body, sel) => /** @type {any} */ (body.querySelector(sel));
  const errorOf = (el) => el.getAttribute('error') || '';
  const values = (el) => el.options.map((o) => o.value);
  const sent = (re, method = 'POST') => seen.filter((r) => String(r.method).toUpperCase() === method && re.test(r.url));
  const toasts = () => Array.from(document.querySelectorAll('.dm-toast')).map((x) => x.textContent).join('|');

  /** The app, a signed-in and pinned server, and the writer; each made once and taken away by `cleanup`. */
  let kit = /** @type {any} */ (null);
  const real = { request: /** @type {any} */ (null), view: localStorage.getItem(VIEW_KEY) };
  async function ready() {
    if (kit) return kit;
    localStorage.removeItem(VIEW_KEY);
    const { opencde, families } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    // Taken now, not as the file loads: the files after this one have put their own spies on it since.
    real.request = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE)) seen.push(req); return real.request(req); };
    const connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.login(connector, { popup: (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
    const pl = await places.pinServer(connector);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const shell = await D.require('app').start(root);
    const serverPlace = D.require('ui/datasets/server-place');
    kit = { opencde, connector, pl, root, shell, ctx: shell.ctx, serverPlace, writer: D.require('ui/datasets/server-send').create(shell.ctx), projectRow: 's:' + pl.id + '|p|' + P, made: [] };
    return kit;
  }
  const rowOf = (k, id, label) => ({ id: k.projectRow + '|d|' + id, label, data: { container: true } });

  test('server revisions: a container is created and changed with the type and classification of the project\'s template, and gets its status when it is shared (P-361)', async (assert) => {
    const k = await ready();
    const table = await k.ctx.services.importer.run(new File(['rum,yta\nA,12\n'], 'typer.csv', { type: 'text/csv' }), {}, null, 'Typtabell');
    k.made.push(table.id);
    await waitFor(() => k.ctx.store.get().datasets.some((d) => d.id === table.id), 5000, 'the dataset in the store');
    const sending = k.writer.send({ id: k.projectRow }, [table.id]);
    await answer('create', t('cde.container.new.send'), (body) => {
      assert.deepEqual(values(field(body, '[data-server-type]')), ['', 'model', 'drawing', 'pm'], 'the template\'s types');
      assert.equal(field(body, '[data-server-type]').options[1].label, t('cde.type.model'), 'in words where the app has them');
      assert.equal(field(body, '[data-server-type]').options[3].label, 'pm');
      assert.deepEqual(values(field(body, '[data-server-classification]')), ['', 'A1', 'B2']);
      field(body, '[data-server-type]').value = 'model'; field(body, '[data-server-classification]').value = 'A1';
    });
    await sending;
    const made = bodyOf(sent(/\/containers$/)[0]);
    assert.ok(made.container_type === 'model' && made.classification === 'A1', JSON.stringify(made));
    assert.ok(!('status' in made), 'the status belongs to a move');

    const row = rowOf(k, 'n1', 'Typtabell');
    const editing = k.writer.edit(row);
    await answer('edit', t('common.save'), (body) => {
      assert.equal(field(body, '[data-server-type]').value, 'model', 'what the container has');
      field(body, '[data-server-type]').value = ''; field(body, '[data-server-classification]').value = 'B2';
    });
    await editing;
    const patch = sent(/\/containers\/n1$/, 'PATCH').pop();
    assert.deepEqual(bodyOf(patch), { container_type: null, classification: 'B2' }, 'only what changed, and null clears');
    assert.equal(patch.headers['If-Match'], '"e1"');

    // What the server's checks say of the requirements is told before the revision is shared (K11).
    w.containers.get('n1').requirements_summary = { passed: 2, failed: 1, not_checked: 0, not_applicable: 3, removed: 0 };
    const sharing = k.writer.move(row, 'shared');
    await answer('move', t('cde.container.move.go.shared'), (body) => {
      const note = field(body, '[data-server-move-requirements]');
      assert.ok(note && note.getAttribute('data-server-move-requirements') === 'failed' && note.textContent.includes(t('places.server.requirements.met', { n: 2, of: 3 })) && note.textContent.includes(t('cde.container.move.req.failed', { n: 1 })), 'the requirement that is not met: ' + (note && note.textContent));
      assert.deepEqual(values(field(body, '[data-server-status]')), ['', 'S1', 'A']);
      field(body, '[data-server-status]').value = 'S1';
    });
    await sharing;
    const moved = sent(/\/n1\/transitions$/).pop();
    assert.deepEqual(bodyOf(moved), { to: 'shared', status: 'S1' });
    assert.equal(moved.headers['If-Match'], '"e2"', 'under the ETag read with the status');
    assert.equal(w.containers.get('n1').revision.status, 'S1');

    // What the template no longer has is told by its field, and the form is kept (P-665).
    const refused = async (kind, go, name, sel) => {
      await answer(kind, go, (body) => { if (kind === 'edit') field(body, '[data-server-description]').value = 'Ny text'; w.refuse = name; });
      await waitFor(() => { const el = document.querySelector(`dialog[open] [data-server-dialog="${kind}"] ${sel}`); return el && errorOf(el) === t('cde.field.' + name); }, 8000, name + ' refused');
    };
    const again = k.writer.edit(row);
    await refused('edit', t('common.save'), 'container_type', '[data-server-type]');
    await refused('edit', t('common.save'), 'classification', '[data-server-classification]');
    await answer('edit', t('common.save'));
    await again;
    assert.ok(w.containers.get('n1').description === 'Ny text' && w.containers.get('n1').classification === 'B2');
    w.containers.get('n1').requirements_summary = { passed: 3, failed: 0, not_checked: 0, not_applicable: 0, removed: 0 };
    const publishing = k.writer.move(row, 'published');
    await refused('move', t('cde.container.move.go.published'), 'status', '[data-server-status]');
    await answer('move', t('common.cancel'), (body) => assert.equal(field(body, '[data-server-move-requirements]').getAttribute('data-server-move-requirements'), 'met', 'all of them'));
    await publishing;

    // A template with a system and no codes takes any code of the right form, told at the field; one without anything asks for nothing.
    const fields = D.require('ui/datasets/server-fields');
    const free = fields.details({ classification: { system: 'Eget', codes: [] } }, { classification: 'X9' });
    free.map.classification.value = 'inte en kod!';
    assert.ok(free.check() === false && errorOf(free.map.classification) === t('cde.container.classification.err'));
    free.map.classification.value = 'X10';
    assert.ok(free.check() && free.changes().classification === 'X10');
    assert.ok(!fields.details(null).els.length && fields.status(null, '') === null, 'no template, no questions');
    const old = fields.details({ container_types: ['model'] }, { container_type: 'borttagen' });
    assert.ok(old.map.container_type.value === 'borttagen' && !Object.keys(old.changes()).length, 'a type the template no longer has stays');
    return 'ok';
  }, 60000);

  test('server revisions: a project that is there gets the Swedish template from its manager, and a revision its status BL (P-170)', async (assert) => {
    const k = await ready(); const node = { id: k.projectRow, label: 'Revisionsprojektet', data: { connectorId: k.connector.id, project: true, parts: ext.parts } };
    seed('b1', { title: 'Situationsplan', state: 'shared' }); w.containers.get('b1').fields = { project: 'PRJ' };
    const item = k.writer.menu(node).find((i) => i.id === 'server-template'); assert.equal(item.label, t('cde.template'));
    try {
      const choosing = item.onSelect(); const part = (sel) => document.querySelector(`dialog[open] [data-server-dialog="template"] ${sel}`);
      await answer('template', t('cde.template.go'), (body) => { assert.ok(body.textContent.includes(t('admin.project.containers.none'))); assert.equal(body.querySelectorAll('[data-server-template-codes] li').length, 2); assert.deepEqual(values(field(body, '[data-server-template]')), ['', 'sv-exempel']); });
      await waitFor(() => part('[data-server-template]') && errorOf(part('[data-server-template]')) === t('cde.template.pick'), 8000, 'a template to choose');
      await answer('template', t('cde.template.go'), (body) => { field(body, '[data-server-template]').value = 'sv-exempel'; });
      await waitFor(() => part('[data-server-template-refused]') && !part('[data-server-template-refused]').hidden, 8000, 'only a manager');
      w.manager = true;
      await answer('template', t('cde.template.go')); await choosing;
      const put = sent(/\/container-template$/, 'PUT').pop(); assert.deepEqual(bodyOf(put), { preset: 'sv-exempel' }); assert.equal(put.headers['If-Match'], '"t1"');
      const moving = k.writer.move(rowOf(k, 'b1', 'Situationsplan'), 'published');
      await answer('move', t('cde.container.move.go.published'), (body) => { assert.deepEqual(values(field(body, '[data-server-status]')), ['', 'BL']); field(body, '[data-server-status]').value = 'BL'; });
      await moving; assert.equal(w.containers.get('b1').revision.status, 'BL');
      // The container's fields are another template's: they stay when something else is changed.
      const editing = k.writer.edit(rowOf(k, 'b1', 'Situationsplan'));
      await answer('edit', t('common.save'), (body) => { field(body, '[data-server-title]').value = 'Situationsplan, ny'; }); await editing;
      assert.deepEqual(bodyOf(sent(/\/containers\/b1$/, 'PATCH').pop()), { title: 'Situationsplan, ny' });
    } finally { w.manager = false; w.swedish = false; w.containers.delete('b1'); }
  }, 60000);

  test('server revisions: a code list is read as it is written or pasted, and a container is held against the template (K1–K5)', async (assert) => {
    const tpl = await D.ensure(['dela', 'cde'], () => D.require('data/container-template'));
    const codes = [{ code: 'A', title: 'Arkitekt' }, { code: 'K1', title: 'Konstruktör, stål' }, { code: 'V', title: '' }];
    assert.deepEqual(tpl.parse('A – Arkitekt\n\nK1\tKonstruktör, stål\r\nV').codes, codes);
    assert.deepEqual([tpl.parse(tpl.format(codes)), tpl.parse('A;Arkitekt').codes], [{ codes, error: null }, codes.slice(0, 1)], 'the same back again');
    assert.deepEqual([tpl.parse('A\nÅ Mark'), tpl.parse('A\nB\nA'), tpl.parse('A\nB', 1), tpl.parse('A ' + 'x'.repeat(201))].map((x) => x.error), [{ line: 2, why: 'code', code: 'Å' }, { line: 3, why: 'twice', code: 'A' }, { line: 2, why: 'many', code: 'B' }, { line: 1, why: 'long', code: 'A' }]);
    assert.deepEqual([tpl.keyOf('Område och våning', []), tpl.keyOf('Typ', ['typ']), tpl.keyOf('1', [])], ['omrade_och_vaning', 'typ_2', 'field']);
    const mall = { identifier: { delimiter: '-', fields: [{ name: 'upphov', title: 'Upphov', codes }, { name: 'nummer', title: 'Nummer', digits: 4 }] }, status_codes: [{ code: 'S1' }], classification: { system: 'CoClass', codes: [{ code: 'B', title: '' }] }, container_types: ['model'] };
    const whole = { document_id: '1', information_id: 'A-0001', fields: { upphov: 'A', nummer: '0001' }, revision: { state: 'shared', status: 'S1' }, classification: 'B', container_type: 'model', team: { team_id: 'a', name: 'Arkitektur' } };
    const ids = (c, o) => tpl.gaps(mall, Object.assign({}, whole, c), o).map((x) => x.id + (x.detail ? ':' + x.detail : ''));
    assert.deepEqual([ids({}, { teams: true }), ids({ information_id: null, classification: null, container_type: null, team: null, revision: { state: 'shared' } }, { teams: true })], [[], ['identifier', 'status', 'classification:CoClass', 'type', 'team']]);
    assert.deepEqual(ids({ fields: { upphov: 'X', nummer: '1' }, classification: 'Z', container_type: 'pm', revision: { state: 'wip', status: 'BH' } }), ['fields:Upphov: X, Nummer: 1', 'status.unknown:BH', 'classification.unknown:Z', 'type.unknown:pm']);
    assert.deepEqual([ids({ revision: { state: 'wip' }, team: null }), tpl.gaps(null, whole)], [[], []], 'no status is asked of work in progress, no team where none has one, and nothing without a template');
    const { rows, lacking } = tpl.checkRows(mall, [whole, Object.assign({}, whole, { document_id: '2', team: null })], (g) => t('cde.gap.' + g.id, { detail: g.detail }));
    assert.deepEqual([lacking, rows.map((x) => [x[11], x[9], x[10]]), rows[0].length], [1, [['2', 1, t('cde.gap.team')], ['1', 0, '']], tpl.CHECK.length]);
    return 'ok';
  });

  test('server revisions: a manager writes the project\'s own code lists, a new container gets its identifier, and those there are held against the template (K1, K2)', async (assert) => {
    const k = await ready(); const node = { id: k.projectRow, label: 'Revisionsprojektet', data: { connectorId: k.connector.id, project: true, parts: ext.parts } };
    seed('o1', { title: 'Gammal fil', state: 'shared' });
    const item = (id) => k.writer.menu(node).find((i) => i.id === id);
    const part = (sel) => document.querySelector(`dialog[open] [data-server-dialog="lists"] ${sel}`);
    try {
      const writing = item('server-template-lists').onSelect(); w.manager = false;
      await answer('lists', t('common.save'));
      await waitFor(() => part('[data-lists-note]') && part('[data-lists-note]').textContent === t('cde.lists.err.fields'), 8000, 'a field is needed');
      await answer('lists', t('common.save'), async (body) => {
        assert.equal(field(body, '[data-lists-status]').value, 'S1 – Samordning\nA – Godkänd', 'what the template has');
        const press = (sel, i = 0) => { const b = body.querySelectorAll(sel)[i]; (b.querySelector('button') || b).click(); };
        press('[data-lists-add]'); press('[data-lists-add]');
        const [number, from] = body.querySelectorAll('[data-lists-field]');
        field(number, '[data-lists-title]').value = 'Nummer'; field(number, '[data-lists-kind]').value = 'digits'; field(number, '[data-lists-kind]').dispatchEvent(new Event('change')); field(number, '[data-lists-digits]').value = '3';
        assert.ok(field(number, '[data-lists-codes]').hidden && !field(number, '[data-lists-digits]').hidden);
        field(from, '[data-lists-title]').value = 'Upphov'; field(from, '[data-lists-codes]').value = 'A Arkitekt\nA Annan';
        const ups = () => Array.from(body.querySelectorAll('[data-lists-up]')).map((b) => b.hasAttribute('disabled')); assert.deepEqual(ups(), [true, false], 'the first cannot go further up');
        press('[data-lists-up]', 1);
        assert.deepEqual(ups(), [true, false]);
        assert.equal(field(body, '[data-lists-title]').value, 'Upphov', 'moved up');
        field(body, '[data-lists-types]').value = 'Modell';
      });
      await waitFor(() => part('[data-lists-codes]') && errorOf(part('[data-lists-codes]')) === t('cde.lists.err.twice', { line: 2, code: 'A' }), 8000, 'a code twice');
      assert.ok(errorOf(part('[data-lists-types]')) && /** @type {any} */ (part('[data-lists-part="part.types"]')).open, 'the folded part with an error is open');
      // The keyboard stands in the first field that is wrong, and the fields of a row stay on one line with the error under one of them (J112).
      const wrong = await waitFor(() => { const e = part('dm-input[error], dm-select[error]'); return e && e.contains(document.activeElement) ? e : null; }, 3000, 'the focus in the first wrong field');
      assert.ok(wrong);
      const first = /** @type {any} */ (part('[data-lists-field]')); const head = /** @type {HTMLElement} */ (first.querySelector('.dm-lists-head'));
      const title = field(first, '[data-lists-title]'); title.error = 'x';
      const tops = Array.from(head.querySelectorAll('input, select')).map((x) => Math.round(x.getBoundingClientRect().top));
      assert.ok(tops.length === 2 && Math.abs(tops[0] - tops[1]) <= 1, 'the fields of the row on one line: ' + tops.join(', '));
      title.error = '';
      await answer('lists', t('common.save'), (body) => { field(body, '[data-lists-codes]').value = 'A Arkitekt\nK Konstruktör'; field(body, '[data-lists-types]').value = 'model\ndrawing'; });
      await waitFor(() => part('[data-lists-note]') && part('[data-lists-note]').textContent === t('cde.lists.manager'), 8000, 'only a manager');
      w.manager = true;
      await answer('lists', t('common.save')); await writing;
      const put = sent(/\/container-template$/, 'PUT').pop(); const made = bodyOf(put).template;
      assert.equal(put.headers['If-Match'], '"t1"');
      assert.deepEqual(made, { name: 'Revisionsprojektet', identifier: { delimiter: '-', fields: [{ name: 'upphov', title: 'Upphov', codes: [{ code: 'A', title: 'Arkitekt' }, { code: 'K', title: 'Konstruktör' }] }, { name: 'nummer', title: 'Nummer', digits: 3 }] },
        container_types: ['model', 'drawing'], classification: template.classification, status_codes: template.status_codes }, 'the whole template, without the server\'s own list of templates');

      // What it lacks is said before it is published, and the project's containers become a table.
      const moving = k.writer.move(rowOf(k, 'o1', 'Gammal fil'), 'published');
      await answer('move', t('common.cancel'), (body) => { const note = field(body, '[data-server-move-template]'); assert.ok(note && note.textContent.includes(t('cde.gap.identifier')) && note.textContent.includes(t('cde.gap.type')) && !note.textContent.includes(t('cde.gap.status')), note && note.textContent); });
      await moving;
      Object.assign(w.containers.get('n1'), { information_id: 'A-001', fields: { upphov: 'A', nummer: '001' }, container_type: 'model' });
      await item('server-template-check').onSelect();
      const id = k.ctx.store.get().selectedId; k.made.push(id);
      const ds = await datasets.ensureOpen(id);
      assert.equal(ds.meta.name, t('cde.against.name', { project: 'Revisionsprojektet' }));
      const rows = (await ds.engine.query('select * from data', []))[0].values;
      assert.equal(rows.length, w.containers.size);
      assert.ok(JSON.stringify(rows[0]).includes(t('cde.gap.identifier')), JSON.stringify(rows));
      assert.ok(toasts().includes('Revisionsprojektet') && !/cde\.(gap|lists|against)/.test(toasts()));
    } finally { w.manager = false; w.own = null; w.containers.delete('o1'); }
    return 'ok';
  }, 90000);

  test('server revisions: a revision is refused with a reason under If-Match and stays where it is (P-171)', async (assert) => {
    const k = await ready();
    seed('x1', { title: 'Planritningen', state: 'shared' });
    const row = rowOf(k, 'x1', 'Planritningen');
    const refusing = k.writer.reject(row);
    await answer('reject', t('cde.container.reject.go'), (body) => assert.ok(body.textContent.includes(t('cde.container.reject.hint.shared'))));
    await waitFor(() => { const el = document.querySelector('dialog[open] [data-server-dialog="reject"] [data-server-reason]'); return el && errorOf(el) === t('cde.container.reject.empty'); }, 5000, 'the reason asked for');
    assert.equal(sent(/\/x1\/transitions$/).length, 0, 'nothing goes without a reason');
    await answer('reject', t('cde.container.reject.go'), (body) => { field(body, '[data-server-reason]').value = 'Måtten saknas'; });
    await refusing;
    const req = sent(/\/x1\/transitions$/).pop();
    assert.deepEqual(bodyOf(req), { to: 'published', outcome: 'rejected', reason: 'Måtten saknas' });
    assert.equal(req.headers['If-Match'], '"e1"');
    assert.equal(w.containers.get('x1').revision.state, 'shared', 'the revision stays');
    // One changed after the dialog was opened: 412, and nothing is refused unseen.
    const late = k.writer.reject(row);
    await answer('reject', t('cde.container.reject.go'), (body) => { field(body, '[data-server-reason]').value = 'För sent'; w.containers.get('x1').etag++; });
    await late;
    assert.equal(sent(/\/x1\/transitions$/).pop().headers['If-Match'], '"e2"', 'the ETag that was read, not a new one');
    assert.ok(toasts().includes(t('cde.container.stale')), toasts());
    return 'ok';
  }, 60000);

  test('server revisions: a whole information model is published container by container, and one that changed is named (P-171)', async (assert) => {
    const k = await ready();
    seed('p1', { title: 'Hus A', state: 'shared' }); seed('p2', { title: 'Hus B', state: 'shared' }); seed('p3', { title: 'Hus C', state: 'wip' }); seed('p4', { title: 'Hus D', state: 'published' }); seed('p5', { title: 'Hus E', state: 'shared', actions: [] });
    w.model = { model_id: 'm1', name: 'Kvarteret', description: '', team: null, actions: ['update', 'add', 'remove', 'delete'], members: ['p1', 'p2', 'p3', 'p4', 'p5'], etag: 1 };
    const node = { id: k.projectRow + '|m|m1', label: 'Kvarteret' };
    Object.assign(w.containers.get('p1'), { requirements_summary: { passed: 1, failed: 1, not_checked: 0 } }); Object.assign(w.containers.get('p2'), { requirements_summary: { passed: 2, failed: 0, not_checked: 0 } });
    const publishing = k.writer.publishModel(node);
    await answer('model-publish', t('cde.model.publish.go', { n: 2 }), (body) => {
      assert.equal(field(body, '[data-server-publish-ready]').textContent, 'Hus AHus B');
      assert.equal(field(body, '[data-server-publish-unmet]').textContent, 'Hus A: ' + t('places.server.requirements.met', { n: 1, of: 2 }), 'the one whose requirements are not all met (K12)');
      const held = field(body, '[data-server-publish-held]').textContent;
      assert.ok(held.includes('Hus C: ' + t('cde.model.publish.why.wip')) && held.includes('Hus E: ' + t('cde.model.publish.why.forbidden')) && !held.includes('Hus D'), held);
      field(body, '[data-server-status]').value = 'A'; field(body, '[data-server-reason]').value = 'Godkänd på mötet';
      w.containers.get('p2').etag++;
    });
    await publishing;
    const first = sent(/\/p1\/transitions$/).pop();
    assert.deepEqual(bodyOf(first), { to: 'published', reason: 'Godkänd på mötet', status: 'A' });
    assert.equal(first.headers['If-Match'], '"e1"');
    assert.ok(w.containers.get('p1').revision.state === 'published' && w.containers.get('p2').revision.state === 'shared', 'the changed one is not published unseen');
    assert.ok(toasts().includes(t('cde.model.publish.failed', { n: 1, of: 2, names: 'Hus B' })), toasts());
    assert.ok(['p3', 'p4', 'p5'].every((id) => !sent(new RegExp('/' + id + '/transitions$')).length), 'the others are left alone');
    return 'ok';
  }, 60000);

  test('server revisions: a whole information model is published in one call after a trial, and nothing is when one container stops it (P-664)', async (assert) => {
    const k = await ready();
    const parts = ext.parts.slice();
    const node = { id: k.projectRow + '|m|m1', label: 'Kvarteret' };
    const posts = () => sent(/\/information-models\/m1\/publication$/).map(bodyOf);
    const text = (body, sel) => { const el = body.querySelector(sel); return el ? el.textContent : ''; };
    const refresh = () => k.opencde.capabilities(k.connector, { force: true });
    try {
      ext.parts.push('model_publication');
      await refresh();
      w.containers.clear(); w.locked.clear();
      seed('q1', { title: 'Hus A', state: 'shared' }); seed('q2', { title: 'Hus B', state: 'shared' }); seed('q3', { title: 'Hus C', state: 'wip' }); seed('q4', { title: 'Hus D', state: 'published' }); seed('q5', { title: 'Hus E', state: 'shared', actions: [] }); seed('q6', { title: 'Hus F', state: 'shared' });
      w.model = { model_id: 'm1', name: 'Kvarteret', description: '', team: null, actions: ['update', 'add', 'remove', 'delete'], members: ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'], etag: 1 };
      w.locked.add('q6');
      const moves = sent(/\/transitions$/).length;
      const publishing = k.writer.publishModel(node);
      await answer('model-publish', t('cde.model.publish.go', { n: 2 }), (body) => {
        assert.deepEqual(posts().map((b) => [b.dry_run, b.containers.map((x) => x.document_id).join()]), [[true, 'q1,q2,q6'], [true, 'q1,q2']], 'tried first, and again without the one that stopped it');
        assert.equal(text(body, '[data-server-publish-ready]'), 'Hus A (C01)Hus B (C01)', 'with the codes they get');
        const held = text(body, '[data-server-publish-held]');
        assert.ok(['Hus C: ' + t('cde.model.publish.why.wip'), 'Hus E: ' + t('cde.model.publish.why.forbidden'), 'Hus F: ' + t('cde.model.publish.why.locked.other')].every((x) => held.includes(x)) && !held.includes('Hus D'), held);
        assert.ok(body.textContent.includes(t('cde.model.publish.already', { n: 1 })) && body.textContent.includes(t('cde.model.publish.hint.together')));
        assert.equal(w.containers.get('q1').revision.state, 'shared', 'the trial published nothing');
        field(body, '[data-server-status]').value = 'A'; field(body, '[data-server-reason]').value = 'Godkänd på mötet';
        w.containers.get('q2').etag++;
      });
      // One changed after the list was shown: nothing is published, it is named with why, and what was written is kept.
      await waitFor(() => document.querySelector('dialog[open] [data-server-publish-stopped]'), 8000, 'the list again');
      assert.ok(['q1', 'q2'].every((id) => w.containers.get(id).revision.state === 'shared'), 'all or none');
      assert.deepEqual(posts()[2], { containers: [{ document_id: 'q1', etag: '"e1"', status: 'A' }, { document_id: 'q2', etag: '"e1"', status: 'A' }], dry_run: false, reason: 'Godkänd på mötet' }, 'the ETags that were read, never the trial\'s');
      await answer('model-publish', t('cde.model.publish.go', { n: 2 }), (body) => {
        assert.equal(text(body, '[data-server-publish-stopped]'), 'Hus B: ' + t('cde.model.publish.why.changed'));
        assert.ok(text(body, '[data-server-publish-stopped-note]') === t('cde.model.publish.stopped.note') && !body.querySelector('img') && !body.textContent.includes('<img'), 'in the app\'s words');
        assert.equal(field(body, '[data-server-status]').value, 'A');
        field(body, '[data-server-reason]').value = 'fel';
      });
      // A field refused is told by it, and the same list goes again.
      await waitFor(() => { const el = document.querySelector('dialog[open] [data-server-dialog="model-publish"] [data-server-reason]'); return el && errorOf(el) === t('cde.field.text'); }, 8000, 'the reason refused');
      await answer('model-publish', t('cde.model.publish.go', { n: 2 }), (body) => { field(body, '[data-server-reason]').value = ''; });
      await publishing;
      const last = posts().pop();
      assert.deepEqual(last, { containers: [{ document_id: 'q1', etag: '"e1"', status: 'A' }, { document_id: 'q2', etag: '"e2"', status: 'A' }], dry_run: false }, 'read anew');
      assert.ok(['q1', 'q2'].every((id) => w.containers.get(id).revision.state === 'published') && w.containers.get('q5').revision.state === 'shared');
      assert.ok(toasts().includes(t('cde.model.publish.done', { n: 2, name: 'Kvarteret' })), toasts());
      assert.equal(sent(/\/transitions$/).length, moves, 'no container by itself');

      // More than one call takes: one by one, as with a server that has no such call.
      const many = k.opencde.PUBLISH_MAX + 1; const before = posts().length;
      w.containers.clear(); w.locked.clear(); w.model.members = [];
      for (let i = 0; i < many; i++) { seed('r' + i, { title: 'Del ' + i, state: 'shared' }); w.model.members.push('r' + i); }
      const all = k.writer.publishModel(node);
      await answer('model-publish', t('common.cancel'), (body) => assert.ok(body.textContent.includes(t('cde.model.publish.hint')) && !body.textContent.includes(t('cde.model.publish.hint.together'))));
      await all;
      assert.equal(posts().length, before, 'no trial for more than one call takes');

      // The address is a path on the source's own server, or nothing goes.
      for (const bad of ['https://evil.example/x', '//evil.example/x']) {
        ext.model_publication_url = bad; await refresh();
        const c = await k.opencde.containersOf(k.connector);
        let err = /** @type {any} */ (null); try { c.url('modelPublication', P, '', 'm1'); } catch (e) { err = e; }
        assert.ok(err && err.message === t('cde.container.badurl'), bad);
      }
    } finally { ext.parts = parts; delete ext.model_publication_url; await refresh().catch(() => {}); }
    return 'ok';
  }, 90000);

  test('server revisions: a manager changes an information model\'s team under If-Match (P-555)', async (assert) => {
    const k = await ready();
    w.model = { model_id: 'm1', name: 'Kvarteret', description: '', team: teamOf('a'), actions: ['update', 'add', 'remove', 'delete'], members: [], etag: 4 };
    const node = { id: k.projectRow + '|m|m1', label: 'Kvarteret' };
    const editing = k.writer.editModel(node);
    await answer('model-edit', t('common.save'), (body) => { assert.equal(field(body, '[data-server-team]').value, 'a'); field(body, '[data-server-team]').value = 'k'; });
    await editing;
    const patch = sent(/\/information-models\/m1$/, 'PATCH').pop();
    assert.deepEqual(bodyOf(patch), { team_id: 'k' });
    assert.equal(patch.headers['If-Match'], '"m4"');
    assert.equal(w.model.team.name, 'Konstruktion');
    return 'ok';
  }, 60000);

  test('server revisions: the containers are shown by state, status, classification, type or team, and by their folders again (P-340)', async (assert) => {
    const k = await ready();
    w.model = null; w.containers.clear();
    seed('v1', { title: 'Plan', path: '/A', state: 'shared', status: 'S1', cls: 'A1', type: 'drawing', team: 'a' });
    seed('v2', { title: 'Modell', path: '/B', state: 'wip', cls: 'A1', type: 'model', team: 'k' });
    seed('v3', { title: 'Lista', path: '/', state: 'published', status: 'A' });
    const load = () => k.serverPlace.loadChildren({ id: k.projectRow, label: 'Revisionsprojektet' });
    const node = (await k.serverPlace.loadChildren({ id: 's:' + k.pl.id })).find((r) => r.id === k.projectRow);
    const groups = async () => (await load()).filter((r) => r.rowAttrs && 'data-server-group' in r.rowAttrs).map((r) => r.label + ': ' + r.children.map((c) => c.label).join(', '));
    const choose = (view) => k.writer.menu(node).find((i) => i.id === 'server-view-' + view).onSelect();
    assert.deepEqual(await groups(), [], 'the folders to begin with');
    assert.ok(k.writer.menu(node).find((i) => i.id === 'server-view-path').checked);
    choose('state');
    assert.deepEqual(await groups(), [t('places.server.view.state.wip') + ': Modell', t('places.server.view.state.shared') + ': Plan', t('places.server.view.state.published') + ': Lista']);
    assert.ok(k.writer.menu(node).find((i) => i.id === 'server-view-state').checked);
    choose('status');
    assert.deepEqual(await groups(), ['A – Godkänd: Lista', 'S1 – Samordning: Plan', t('places.server.view.none.status') + ': Modell']);
    choose('classification');
    assert.deepEqual(await groups(), ['A1 – Hus: Modell, Plan', t('places.server.view.none.classification') + ': Lista']);
    choose('type');
    assert.deepEqual((await groups()).sort(), [t('cde.type.drawing') + ': Plan', t('cde.type.model') + ': Modell', t('places.server.view.none.type') + ': Lista'].sort());
    choose('team');
    assert.deepEqual(await groups(), ['Arkitektur: Plan', 'Konstruktion: Modell', t('places.server.view.none.team') + ': Lista']);
    const inGroup = (await load()).find((r) => r.rowAttrs && r.rowAttrs['data-server-group'] === 'a').children[0];
    assert.ok(inGroup.id === k.projectRow + '|d|v1' && k.writer.menu(inGroup).some((i) => i.id === 'server-reject'), 'the same row, with its menu');
    const line = (await load()).find((r) => r.rowAttrs && r.rowAttrs['data-server-info'] === 'view');
    assert.deepEqual(line && [line.label, line.sub], [t('places.server.view.team'), t('places.server.view.line')], 'a line that says which view');
    choose('path');
    assert.deepEqual(await groups(), []);
    assert.ok(!localStorage.getItem(VIEW_KEY) || localStorage.getItem(VIEW_KEY) === '{}', 'nothing kept for the folders');
    return 'ok';
  }, 60000);

  /** What the server's own check says while it goes on (P-2427): `left` refusals, then `then` once. */
  const busyCheck = (left, over) => { w.check = Object.assign({ left, wait: '1', checks: ['ids'], summary: { passed: 2, failed: 0, not_checked: 0 } }, over || {}); };
  const waitingNote = () => document.querySelector('.dm-toast[data-server-check]');

  test('server revisions: a move waits while the server checks the file, under the ETag the check gave, and says so in its own words (P-2427)', async (assert) => {
    const k = await ready(); const moves = () => sent(/\/w1\/transitions$/);
    try {
      seed('w1', { title: 'Hus A', state: 'wip' });
      busyCheck(2);
      const sharing = k.writer.move(rowOf(k, 'w1', 'Hus A'), 'shared');
      await answer('move', t('cde.container.move.go.shared'));
      const note = await waitFor(waitingNote, 8000, 'that it waits');
      assert.ok(note.textContent.includes(t('cde.check.waiting.ids', { name: 'Hus A' })) && !note.textContent.includes('Servern prövar just nu'), 'the app\'s words, not the server\'s: ' + note.textContent);
      await sharing;
      assert.deepEqual(moves().map((r) => r.headers['If-Match']), ['"e1"', '"e2"', '"e3"'], 'the check\'s new ETag each time');
      assert.ok(w.containers.get('w1').revision.state === 'shared' && !waitingNote(), 'shared, and the note is gone');

      // Something else changed meanwhile: the old ETag stays, and the server refuses.
      seed('w2', { title: 'Hus B', state: 'wip' }); busyCheck(1, { rename: 'Hus B, ändrat' });
      const other = k.writer.move(rowOf(k, 'w2', 'Hus B'), 'shared'); await answer('move', t('cde.container.move.go.shared')); await other;
      assert.ok(w.containers.get('w2').revision.state === 'wip' && sent(/\/w2\/transitions$/).every((r) => r.headers['If-Match'] === '"e1"'), 'not shared as something the person has not seen');

      // The check found a requirement that is not met: nothing is shared, and the person is told how many.
      seed('w3', { title: 'Hus C', state: 'wip' }); busyCheck(1, { summary: { passed: 1, failed: 1, not_checked: 0 } });
      const failed = k.writer.move(rowOf(k, 'w3', 'Hus C'), 'shared'); await answer('move', t('cde.container.move.go.shared')); await failed;
      assert.ok(w.containers.get('w3').revision.state === 'wip' && sent(/\/w3\/transitions$/).length === 1, 'stopped before it was asked again');
      assert.ok(toasts().includes(t('cde.check.unmet', { list: t('cde.check.unmet.item', { name: 'Hus C', n: 1 }) })), toasts());

      // The person stops waiting: nothing more is asked.
      seed('w4', { title: 'Hus D', state: 'wip' }); busyCheck(99, { wait: '30', checks: ['schema'] });
      const stopped = k.writer.move(rowOf(k, 'w4', 'Hus D'), 'shared'); await answer('move', t('cde.container.move.go.shared'));
      const held = await waitFor(waitingNote, 8000, 'that it waits'); assert.ok(held.textContent.includes(t('cde.check.waiting', { name: 'Hus D' })));
      Array.from(held.querySelectorAll('button')).find((b) => b.textContent.trim() === t('cde.check.stop')).click(); await stopped;
      assert.ok(w.containers.get('w4').revision.state === 'wip' && sent(/\/w4\/transitions$/).length === 1 && toasts().includes(t('cde.check.stopped', { name: 'Hus D' })), toasts());

      // Errors the check found are final, with the checks they came from.
      seed('w5', { title: 'Hus E', state: 'shared' }); busyCheck(1, { reason: 'issues', checks: ['schema', 'ids', 'nytt'] });
      const wrong = k.writer.move(rowOf(k, 'w5', 'Hus E'), 'published'); await answer('move', t('cde.container.move.go.published')); await wrong;
      const list = [t('cde.check.of.schema'), t('cde.check.of.ids'), 'nytt'].join(', ');
      assert.ok(toasts().includes(t('cde.publication.err.issues')) && toasts().includes(t('cde.check.failed', { list })), toasts());
      assert.equal(sent(/\/w5\/transitions$/).length, 1, 'asked once');
    } finally { w.check = null; for (const id of ['w1', 'w2', 'w3', 'w4', 'w5']) w.containers.delete(id); }
    return 'ok';
  }, 90000);

  test('server revisions: a whole model\'s trial waits for the server\'s check too, and the containers are then read anew (P-2503)', async (assert) => {
    const k = await ready(); const parts = ext.parts.slice(); const posts = () => sent(/\/information-models\/m1\/publication$/).map(bodyOf); const node = { id: k.projectRow + '|m|m1', label: 'Kvarteret' };
    try {
      if (!ext.parts.includes('model_publication')) ext.parts.push('model_publication'); await k.opencde.capabilities(k.connector, { force: true }); w.containers.clear(); w.locked.clear(); seed('v1', { title: 'Hus A', state: 'shared' });
      w.model = { model_id: 'm1', name: 'Kvarteret', description: '', team: null, actions: ['update', 'add', 'remove', 'delete'], members: ['v1'], etag: 1 }; const from = posts().length; busyCheck(1);
      const going = k.writer.publishModel(node); const note = await waitFor(waitingNote, 8000, 'that it waits'); assert.ok(note.textContent.includes(t('cde.check.waiting', { name: 'Kvarteret' })), note.textContent);
      await answer('model-publish', t('cde.model.publish.go', { n: 1 }), (body) => assert.equal(field(body, '[data-server-publish-ready]').textContent, 'Hus A (C01)')); await going;
      assert.deepEqual(posts().slice(from).map((b) => [b.dry_run, b.containers[0].etag]), [[true, '"e1"'], [true, '"e1"'], [true, '"e2"'], [false, '"e2"']], 'tried anew under the ETag after the check'); assert.ok(w.containers.get('v1').revision.state === 'published' && !waitingNote());
      // Stopped while it waits: nothing is published.
      seed('v1', { title: 'Hus A', state: 'shared' }); busyCheck(99); const stopped = k.writer.publishModel(node); const held = await waitFor(waitingNote, 8000, 'that it waits'); Array.from(held.querySelectorAll('button')).find((b) => b.textContent.trim() === t('cde.check.stop')).click(); await stopped;
      assert.ok(w.containers.get('v1').revision.state === 'shared' && toasts().includes(t('cde.check.stopped', { name: 'Kvarteret' })), toasts());
    } finally { w.check = null; ext.parts.splice(0, ext.parts.length, ...parts); await k.opencde.capabilities(k.connector, { force: true }); w.containers.clear(); }
    return 'ok';
  }, 60000);

  test('server revisions: Dela and Publicera are buttons at one press on a container, and are reached without pinning and with Ctrl+K (P-2435)', async (assert) => {
    const k = await ready(); const actions = () => /** @type {HTMLElement|null} */ (document.querySelector('dialog[open] [data-server-dialog="actions"]'));
    const ids = (el) => Array.from(el.querySelectorAll('[data-server-action]')).map((b) => b.getAttribute('data-server-action'));
    const close = async () => { const x = /** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-close')); if (x) (x.querySelector('button') || x).click(); await waitFor(() => !document.querySelector('dialog[open]'), 3000, 'the dialog closed'); };
    try {
      w.containers.clear(); seed('q1', { title: 'Brokontroll', state: 'wip' }); seed('q2', { title: 'Vägplan', state: 'published' });
      const from = D.require('ui/datasets/server-actions');
      // By its ids, as from a dataset or from the project's files.
      const one = from.openFor(k.ctx, { connectorId: k.connector.id, projectId: P, documentId: 'q1' });
      const body = await waitFor(actions, 8000, 'the choices');
      assert.ok(ids(body)[0] === 'server-share' && !ids(body).includes('server-publish') && ids(body).includes('server-edit'), ids(body).join(', '));
      /** @type {HTMLElement} */ (body.querySelector('[data-server-action="server-share"] button')).click();
      await answer('move', t('cde.container.move.go.shared')); await one;
      assert.equal(w.containers.get('q1').revision.state, 'shared', 'shared from the button');
      // A published one says why there is nothing to share.
      const two = from.openFor(k.ctx, { connectorId: k.connector.id, projectId: P, documentId: 'q2' });
      const none = await waitFor(() => { const el = actions(); return el && el.getAttribute('data-server-state') === 'published' ? el : null; }, 8000, 'the published one');
      assert.equal(none.querySelector('[data-server-action-none]').textContent, t('cde.actions.published')); await close(); await two;

      // One press on the row in Hantera, which did nothing before.
      await k.shell.activate('hantera');
      const part = (id, what) => /** @type {HTMLElement|null} */ (k.root.querySelector(`.dm-left [data-key="${CSS.escape(id)}"] [data-part="${what}"]`));
      for (const id of ['s:' + k.pl.id, k.projectRow]) { const fold = await waitFor(() => part(id, 'toggle'), 10000, id); if (fold.getAttribute('aria-expanded') !== 'true') fold.click(); }
      (await waitFor(() => part(k.projectRow + '|d|q1', 'main'), 10000, 'the container\'s row')).click();
      const there = await waitFor(actions, 8000, 'the row\'s choices'); assert.equal(ids(there)[0], 'server-publish'); await close();

      // Found by the words people use, with the reason when it cannot be used.
      await k.shell.palette.open();
      const box = /** @type {HTMLInputElement} */ (await waitFor(() => document.querySelector('dialog.dm-palette .dm-palette-input'), 3000, 'the palette'));
      const hits = (word) => { box.value = word; box.dispatchEvent(new Event('input')); return k.shell.palette.current().map((c) => c.id); };
      try {
        const expected = [['publicera', 'server-container'], ['container', 'server-container'], ['leverans', 'server-container'], ['ändringsförslag', 'server-proposals'], ['informationskrav', 'server-requirements'], ['kontrollplan', 'control-plan']];
        for (const [word, id] of expected) assert.ok(hits(word).includes(id), word + ': ' + hits(word).join(', '));
      } finally { k.shell.palette.close(); }
      const list = await D.require('ui/datasets/server-commands').list(Object.assign({}, k.ctx, { store: { get: () => ({ datasets: [], selectedId: null }) } }));
      assert.deepEqual(list.filter((c) => c.off).map((c) => [c.id, c.off]), [['server-proposals', t('cmd.server.proposals.off')], ['control-plan', t('palette.off.model')]]);

      // The document chosen among the project's.
      const choosing = list.find((c) => c.id === 'server-container').run();
      const row = /** @type {HTMLElement} */ (await waitFor(() => { const sel = /** @type {any} */ (document.querySelector('dialog[open] [data-server-pick-server]')); if (sel && sel.value !== k.connector.id) { sel.value = k.connector.id; sel.dispatchEvent(new Event('change')); } return document.querySelector('dialog[open] [data-server-pick-doc="q1"] button'); }, 10000, 'the documents'));
      row.click(); const at = await waitFor(actions, 8000, 'its choices'); assert.equal(ids(at)[0], 'server-publish'); await close(); await choosing;
    } finally { for (const id of ['q1', 'q2']) w.containers.delete(id); }
    return 'ok';
  }, 90000);

  test('server revisions: the project\'s files show each document\'s title, and are read again after an upload (P-2429)', async (assert) => {
    const k = await ready(); const view = await D.ensure(['sources'], () => D.require('ui/api/opencde-view'));
    w.containers.clear(); seed('f1', { title: 'Plan 1' }); seed('f2', { title: 'Plan 2' });
    for (const id of ['f1', 'f2']) w.containers.get(id).latest_version.files[0].file_name = 'plan.pdf';
    const ui = view.create({ connector: k.connector, ctx: k.ctx, log: () => {} }); document.body.appendChild(ui.el);
    try {
      ui.start(); await waitFor(() => ui.state.projectId === P && !ui.state.busy, 10000, 'the project');
      const lines = () => Array.from(ui.el.querySelectorAll('[data-opencde-file]')).map((x) => x.querySelector('.dm-grow span').textContent);
      k.serverPlace.changed(k.connector.id, P); await wait(100); assert.ok(!ui.state.files, 'nothing is read that was not asked for');
      await ui.loadFiles(); assert.deepEqual(lines().filter((x) => /^Plan/.test(x)), ['Plan 1', 'Plan 2'], 'told apart by their titles');
      assert.ok(ui.el.querySelector('[data-opencde-file]').textContent.includes('plan.pdf') && ui.el.querySelector('[data-opencde-actions="f1"]'), 'the file\'s name beside, and Dela och publicera');
      seed('f3', { title: 'Plan 3' }); k.serverPlace.changed(k.connector.id, 'ett-annat-projekt'); await wait(100); assert.ok(!lines().includes('Plan 3'));
      k.serverPlace.changed(k.connector.id, P); await waitFor(() => lines().includes('Plan 3'), 8000, 'the new file');
    } finally { ui.destroy(); ui.el.remove(); for (const id of ['f1', 'f2', 'f3']) w.containers.delete(id); }
    return 'ok';
  }, 60000);

  test('server revisions: a document that ended up wrong goes to the project\'s trash under If-Match, is listed there and comes back (P-2741)', async (assert) => {
    const k = await ready(); const was = w.manager; seed('t1', { title: 'Fel <b>plan</b>' }); w.containers.get('t1').etag = 7;
    const row = Object.assign(rowOf(k, 't1', 'Fel plan'), { data: { container: true, connectorId: k.connector.id, actions: ['update', 'trash'], parts: ext.parts, state: 'wip', datasetId: '' } });
    const project = { id: k.projectRow, label: 'Revisionsprojektet', data: { connectorId: k.connector.id, project: true, parts: ext.parts } };
    const has = (/** @type {any} */ node, /** @type {string} */ id) => k.writer.menu(node).find((/** @type {any} */ i) => i.id === id);
    const other = (/** @type {any} */ over) => Object.assign({}, row, { data: Object.assign({}, row.data, over) });
    assert.ok(has(row, 'server-trash') && has(project, 'server-trash-list'));
    assert.deepEqual([other({ actions: ['update', 'upload', 'lock'] }), other({ actions: null }), other({ parts: ['list'] })].map((x) => !!has(x, 'server-trash')), [false, false, false], 'only where the server names the action: not for a writer who is no manager, for what stays, or on a server without a trash');
    assert.ok(!has(Object.assign({}, project, { data: Object.assign({}, project.data, { parts: ['list'] }) }), 'server-trash-list'));
    const refused = () => { const el = /** @type {any} */ (document.querySelector('dialog[open] [data-server-trash-refused]')); return el && !el.hidden ? el.textContent : ''; };
    try {
      w.manager = false; const putting = has(row, 'server-trash').onSelect();
      await answer('trash', t('cde.trash.put.go'), (body) => { field(body, '[data-server-trash-reason]').value = 'Hör till ett annat projekt'; }); await waitFor(() => refused() === t('cde.trash.manager'), 8000, 'only a manager');
      w.manager = true;
      for (const stays of ['published', 'decided', 'handed_over', 'in_use']) { w.stays = stays; await answer('trash', t('cde.trash.put.go')); await waitFor(() => refused() === t('cde.trash.stays.' + stays), 8000, stays); }
      assert.ok(w.containers.has('t1'), 'still there'); await answer('trash', t('cde.trash.put.go'), (body) => assert.equal(field(body, '[data-server-trash-reason]').value, 'Hör till ett annat projekt', 'what was written is kept')); await putting;
      const put = sent(/\/containers\/t1\/trash$/).pop(); assert.deepEqual([bodyOf(put), put.headers['If-Match']], [{ reason: 'Hör till ett annat projekt' }, '"e7"']); assert.ok(!w.containers.has('t1'));
      // The list, a name that is taken by now, and the way back.
      w.trash[0].taken = true; const listing = has(project, 'server-trash-list').onSelect(); const line = await waitFor(() => document.querySelector('dialog[open] [data-server-trash-doc="t1"]'), 8000, 'the document in the trash');
      assert.ok(line.textContent.includes('Fel <b>plan</b>') && !line.querySelector('b') && line.textContent.includes('plan.pdf') && line.textContent.includes('anna') && line.textContent.includes('Hör till ett annat projekt'), line.textContent);
      const press = () => /** @type {any} */ (document.querySelector('dialog[open] [data-server-trash-back="t1"] button')).click(); const body = () => /** @type {any} */ (document.querySelector('dialog[open] [data-server-dialog="trash-list"]'));
      press(); await waitFor(() => body().textContent.includes(t('cde.trash.taken')), 8000, 'the identifier is taken'); await waitFor(() => !document.querySelector('dialog[open] [data-server-trash-back="t1"] button').hasAttribute('disabled'), 8000, 'ready again');
      press(); await waitFor(() => body().textContent.includes(t('cde.trash.empty')), 8000, 'empty again'); assert.ok(w.containers.has('t1'), 'back on the server');
      await answer('trash-list', t('common.close')); await listing;
      // Someone who is no manager is told so, and no empty list is shown.
      w.manager = false; await has(project, 'server-trash-list').onSelect(); assert.ok(toasts().includes(t('cde.trash.manager'))); assert.ok(!document.querySelector('dialog[open]'));
    } finally { w.manager = was; w.stays = ''; w.trash.length = 0; w.containers.delete('t1'); }
    return 'ok';
  }, 90000);

  test('server revisions: cleanup', async (assert) => {
    for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
    if (real.request) http.request = real.request;
    D.net.unvirtual('serverrevisions/one/');
    if (real.view === null) localStorage.removeItem(VIEW_KEY); else localStorage.setItem(VIEW_KEY, real.view);
    if (kit) {
      await places.forget(kit.pl.id).catch(() => {});
      await datasets.flushSaves();
      for (const id of kit.made) await datasets.remove(id).catch(() => {});
      await D.require('api/secrets').forget(kit.connector.id); await D.require('api/connectors').remove(kit.connector.id).catch(() => {});
      kit.root.remove(); history.replaceState(null, '', location.pathname + location.search);
    }
    assert.ok(true);
    return 'ok';
  }, 30000);
})();
