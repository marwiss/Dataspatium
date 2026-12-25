// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the card Projektets medlemmar (Dataregium's project administration, its OB-41) against a mocked server: the scope project
 * asked for at sign-in, the projects the user manages and their members, adding by user name, a user who does not exist, changing a
 * role, removing a member, the refusal to leave a project without a manager, renaming through the BCF API, and a server without it.
 * Teams (Dataregium 3.0.0): listed, added in the server's form with the IDS document picked among the project's files, refused with the
 * server's words, and removed. Every role the server announces has a name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const opencde = D.require('api/families/opencde');
  const http = D.require('api/http');
  const manage = D.require('api/families/opencde-manage');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const BASE = 'dataspatium-asset://tests/manage';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
  const world = { on: true, teamsOn: false, teams: [], scopeAsked: '', requests: [], project: { project_id: 'p1', name: 'Bygglovet' },
    members: [{ user_id: 'u1', username: 'anna', name: 'Anna', role: 'manager' }, { user_id: 'u2', username: 'bo', name: 'Bo', role: 'editor' }],
    users: { anna: 'u1', bo: 'u2', cecilia: 'u3' } };
  const fakePopup = (url) => { const u = new URL(url); world.scopeAsked = u.searchParams.get('scope') || ''; return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const managers = () => world.members.filter((m) => m.role === 'manager').length;
  D.net.virtual('tests/manage/', (url) => {
    const rest = url.startsWith(BASE) ? url.slice(BASE.length) : new URL(url).pathname;
    const path = rest.split('?')[0];
    const req = world.requests[world.requests.length - 1] || {};
    const method = String(req.method || 'GET').toUpperCase();
    let body = {}; try { body = typeof req.body === 'string' ? JSON.parse(req.body) : {}; } catch (_e) { body = {}; }
    if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, scopes: ['profile', 'bcf', 'documents', 'project'],
      extensions: world.on ? { project_administration: { enabled: true, url: '/manage/1.0/projects', scope: 'project', roles: ['viewer', 'contributor', 'editor', 'manager'], for: 'manager', teams_url: world.teamsOn ? '/manage/1.0/projects/{project_id}/teams' : undefined } } : {} }));
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token' }));
    if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600, scope: world.scopeAsked }));
    if (path === '/manage/1.0/projects') return Promise.resolve(json({ items: [world.project], total: 1 }));
    if (path === '/manage/1.0/projects/p1/members') {
      if (method === 'POST') {
        const id = world.users[body.username];
        if (!id) return Promise.resolve(json({ message: 'No such user', code: 'not_found' }, 404));
        const m = world.members.find((x) => x.user_id === id);
        if (m) { m.role = body.role; return Promise.resolve(json(m, 200)); }
        const added = { user_id: id, username: body.username, name: body.username, role: body.role };
        world.members.push(added);
        return Promise.resolve(json(added, 201));
      }
      return Promise.resolve(json({ items: world.members, total: world.members.length }));
    }
    if (path === '/manage/1.0/projects/p1/teams') {
      if (method === 'POST') {
        const r = world.members.find((m) => m.username === body.responsible);
        if (!r || (r.role !== 'editor' && r.role !== 'manager')) return Promise.resolve(json({ message: 'The responsible must be a member of the project with the role editor or manager', field: 'responsible' }, 400));
        const missing = (body.members || []).filter((u) => !world.members.some((m) => m.username === u));
        if (missing.length) return Promise.resolve(json({ message: 'Not members of the project: ' + missing.join(', '), field: 'members' }, 400));
        if (body.ids_document_id !== 'doc-ids') return Promise.resolve(json({ message: 'ids_document_id names no IDS document of the project', field: 'ids_document_id' }, 400));
        const team = { team_id: 't' + (world.teams.length + 1), name: body.name, responsible: body.responsible, responsible_user_id: r.user_id, members: (body.members || []).slice().sort(), ids_document_id: body.ids_document_id };
        world.teams.push(team);
        return Promise.resolve(json(team, 201));
      }
      return Promise.resolve(json({ items: world.teams, total: world.teams.length }));
    }
    const team = /^\/manage\/1\.0\/projects\/p1\/teams\/(.+)$/.exec(path);
    if (team && method === 'PUT') {
      const at = world.teams.find((x) => x.team_id === team[1]); if (!at) return Promise.resolve(json({ message: 'No such team' }, 404));
      if ((body.members || []).some((u) => !world.members.some((m) => m.username === u))) return Promise.resolve(json({ message: 'Not members of the project', field: 'members' }, 400));
      return Promise.resolve(json(Object.assign(at, { name: body.name, responsible: body.responsible, members: body.members, ids_document_id: body.ids_document_id })));
    }
    if (team && method === 'DELETE') { world.teams = world.teams.filter((x) => x.team_id !== team[1]); return Promise.resolve({ kind: 'text', data: '' }); }
    if (path === '/bcf/3.0/projects/p1/files_information') return Promise.resolve(json([
      { display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }, { field_display_name: 'Document id', field_value: 'doc-ids' }], file: { filename: 'stomme.ids', reference: BASE + '/documents/1.0/documents/doc-ids/versions/1/download' } },
      { display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }, { field_display_name: 'Document id', field_value: 'doc-1' }], file: { filename: 'hus.ifc', reference: BASE + '/documents/1.0/documents/doc-1/versions/1/download' } }]));
    const member = /^\/manage\/1\.0\/projects\/p1\/members\/(.+)$/.exec(path);
    if (member) {
      const m = world.members.find((x) => x.user_id === member[1]);
      if (!m) return Promise.resolve(json({ message: 'Not Found' }, 404));
      const lastManager = m.role === 'manager' && managers() === 1;
      if (method === 'PUT') { if (lastManager && body.role !== 'manager') return Promise.resolve(json({ message: 'A project needs a manager', code: 'conflict' }, 409)); m.role = body.role; return Promise.resolve(json({ user_id: m.user_id, role: m.role })); }
      // The server answers 204; the virtual network cannot build a 204 with a body, so the mock answers 200 with nothing in it.
      if (method === 'DELETE') { if (lastManager) return Promise.resolve(json({ message: 'A project needs a manager', code: 'conflict' }, 409)); world.members = world.members.filter((x) => x !== m); return Promise.resolve({ kind: 'text', data: '' }); }
    }
    if (path === '/bcf/3.0/projects/p1' && method === 'PUT') { world.project.name = body.name; return Promise.resolve(json({ project_id: 'p1', name: body.name })); }
    return Promise.resolve(json({ message: 'Not Found' }, 404));
  });

  test('manage: a project\'s manager signs in with the scope project, lists the members, adds, changes roles, removes and renames, and cannot leave the project without a manager', async (assert) => {
    const realRequest = http.request;
    http.request = (req) => { world.requests.push(req); return realRequest(req); };
    const { connector } = await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' });
    const panel = D.require('ui/api/manage-panel').create({ connector, log: () => {} });
    document.body.appendChild(panel.el);
    try {
      await panel.start();
      assert.ok(!panel.el.hidden && panel.el.querySelector('[data-manage-signin]'), 'the card and its sign-in when the server has the extension');
      const ext = await manage.extension(connector);
      assert.deepEqual([ext.url, ext.scope, ext.roles.length], ['/manage/1.0/projects', 'project', 4], 'the extension as announced');
      await manage.signIn(connector, ext.scope, { popup: fakePopup, redirectUri: REDIRECT });
      assert.ok(world.scopeAsked.split(' ').includes('project') && world.scopeAsked.split(' ').includes('bcf'), 'the scope project asked for beside the others: ' + world.scopeAsked);
      assert.ok(manage.hasScope(connector, 'project'), 'the session holds it');
      await panel.loadProjects();
      assert.equal(panel.state.projectId, 'p1');
      assert.equal(panel.el.querySelector('[data-manage-members]').getAttribute('data-manage-members'), '2', 'two members listed');
      assert.ok(panel.el.querySelector('[data-manage-member="u2"]').textContent.includes('Bo'), 'by name');
      // Add by exact user name.
      assert.ok(await panel.add('cecilia', 'contributor'), 'added');
      const post = world.requests.filter((r) => String(r.method).toUpperCase() === 'POST' && String(r.url).endsWith('/members')).pop();
      assert.deepEqual(JSON.parse(post.body), { username: 'cecilia', role: 'contributor' }, 'the body the server wants');
      assert.equal(panel.el.querySelector('[data-manage-members]').getAttribute('data-manage-members'), '3');
      // A user who does not exist.
      assert.ok(!(await panel.add('nobody', 'viewer')), 'refused');
      // Said at the field with the keyboard in it, beside the button, and not at the foot of the card (J124).
      const who = /** @type {any} */ (panel.el.querySelector('[data-manage-username]'));
      assert.equal(who.getAttribute('error'), t('manage.err.noUser', { username: 'nobody' }), 'told in the user\'s words');
      assert.ok(panel.state.error === '' && !panel.el.querySelector('[data-manage-error]') && who.contains(document.activeElement), 'at the field alone, with the focus');
      // Change a role, then remove a member.
      assert.ok(await panel.setRole('u2', 'manager', { confirmed: true }), 'Bo is a manager');
      assert.equal(world.members.find((m) => m.user_id === 'u2').role, 'manager');
      assert.ok(await panel.remove('u2', { confirmed: true }), 'Bo removed');
      assert.ok(!world.members.some((m) => m.user_id === 'u2'));
      // Anna is the last manager: neither removed nor demoted.
      assert.ok(!(await panel.remove('u1', { confirmed: true })), 'the last manager stays');
      assert.equal(panel.state.error, t('manage.err.lastManager'));
      assert.ok(!(await panel.setRole('u1', 'viewer', { confirmed: true })), 'nor demoted');
      assert.equal(panel.state.error, t('manage.err.lastManager'));
      // Rename through the BCF API.
      assert.ok(await panel.rename('Bygglovet, etapp 2'), 'renamed');
      const put = world.requests.filter((r) => String(r.method).toUpperCase() === 'PUT' && /\/bcf\/3\.0\/projects\/p1$/.test(String(r.url))).pop();
      assert.deepEqual(JSON.parse(put.body), { name: 'Bygglovet, etapp 2' });
      assert.ok(panel.el.querySelector('[data-manage-project]') && panel.state.projects[0].name === 'Bygglovet, etapp 2', 'the new name read back');
      // A server without the extension shows no card.
      world.on = false;
      const { connector: other } = await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' });
      await opencde.capabilities(other, { force: true });
      const none = D.require('ui/api/manage-panel').create({ connector: other });
      await none.start();
      assert.ok(none.el.hidden, 'hidden without the extension');
      await connectors.remove(other.id);
    } finally {
      http.request = realRequest; world.on = true;
      panel.el.remove();
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('manage: a project\'s teams are listed with their responsible, members and IDS document, added in the server\'s form, refused at the field that was wrong and removed', async (assert) => {
    world.teamsOn = true; world.teams = []; world.requests = [];
    world.members = [{ user_id: 'u1', username: 'anna', name: 'Anna', role: 'manager' }, { user_id: 'u2', username: 'bo', name: 'Bo', role: 'editor' }, { user_id: 'u3', username: 'cecilia', name: 'Cecilia', role: 'contributor' }];
    const realRequest = http.request;
    http.request = (req) => { world.requests.push(req); return realRequest(req); };
    const { connector } = await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' });
    const panel = D.require('ui/api/manage-panel').create({ connector, log: () => {} });
    document.body.appendChild(panel.el);
    try {
      // The capabilities are cached per server address, and the test before left them without the extension.
      await opencde.capabilities(connector, { force: true });
      await panel.start();
      await manage.signIn(connector, 'project', { popup: fakePopup, redirectUri: REDIRECT });
      await panel.loadProjects();
      assert.equal(panel.state.ext.teamsUrl, '/manage/1.0/projects/{project_id}/teams', 'the teams announced');
      assert.ok(panel.el.querySelector('[data-manage-teams="0"]'), 'no teams yet');
      assert.deepEqual(panel.state.idsDocs, [{ id: 'doc-ids', name: 'stomme.ids' }], 'the IDS document among the project\'s files');
      const responsible = panel.el.querySelector('[data-manage-team-responsible]');
      assert.deepEqual(/** @type {any} */ (responsible).options.map((o) => o.value), ['', 'anna', 'bo'], 'editors and managers can be responsible');
      assert.ok(!(await panel.addTeam({ name: 'Stomme', responsible: 'bo', members: 'anna\nnobody', ids: 'doc-ids' })), 'a member outside the project is refused');
      const errorAt = (what) => panel.el.querySelector('[data-manage-team-' + what + ']').getAttribute('error') || '';
      assert.ok(errorAt('members') === t('manage.team.err.members', { names: 'nobody' }) && !panel.state.error, 'by the members, with who (P-665): ' + errorAt('members'));
      assert.ok(!(await panel.addTeam({ name: 'Stomme', responsible: 'cecilia', members: '', ids: 'doc-ids' })));
      assert.ok(errorAt('responsible') === t('manage.team.err.responsible') && errorAt('members') === '', 'by the responsible, and the old error is gone');
      assert.ok(!(await panel.addTeam({ name: 'Stomme', responsible: 'bo', members: '', ids: 'annan' })));
      assert.equal(errorAt('ids'), t('manage.team.err.ids'));
      assert.ok(!(await panel.addTeam({ name: '', responsible: 'bo', members: '', ids: 'doc-ids' })), 'a team needs a name');
      assert.ok(!panel.state.error && panel.el.querySelector('[data-manage-team-error]').textContent === t('manage.team.err.form') && panel.el.querySelector('[data-manage-team-error]').previousElementSibling.querySelector('[data-manage-team-add]'), 'said by the button (G741)');
      assert.ok(await panel.addTeam({ name: 'Stomme', responsible: 'bo', members: 'anna, bo', ids: 'doc-ids' }), 'added');
      const post = world.requests.filter((r) => String(r.method).toUpperCase() === 'POST' && String(r.url).endsWith('/teams')).pop();
      assert.deepEqual(JSON.parse(post.body), { name: 'Stomme', responsible: 'bo', members: ['anna', 'bo'], ids_document_id: 'doc-ids' }, 'the body the server wants: user names and the document id');
      assert.equal(panel.el.querySelector('[data-manage-teams]').getAttribute('data-manage-teams'), '1');
      const row = panel.el.querySelector('[data-manage-team="t1"]');
      assert.ok(row && row.textContent.includes('Stomme') && row.textContent.includes('bo') && row.textContent.includes('stomme.ids'), 'name, responsible and the IDS document by name: ' + (row && row.textContent));
      // The same team changed (P-1655): the row's button puts it in the form, and all of it goes to the server.
      const q = (/** @type {string} */ what) => /** @type {any} */ (panel.el.querySelector('[data-manage-team-' + what + ']')); const typed = (/** @type {string} */ what, /** @type {string} */ value) => { q(what).value = value; q(what).dispatchEvent(new Event('input', { bubbles: true })); };
      q('edit="t1"').click();
      assert.ok(q('on') && q('on').textContent.includes('Stomme') && !q('add') && q('name').value === 'Stomme' && q('members').value === 'anna\nbo' && panel.state.team.ids === 'doc-ids' && panel.state.team.responsible === 'bo', 'the team in the form');
      q('cancel').click(); assert.ok(!q('on') && q('add') && q('name').value === '', 'and out of it');
      q('edit="t1"').click(); typed('name', 'Stomme och grund'); typed('members', 'anna\nnobody'); q('save').click();
      for (let i = 0; i < 200 && !errorAt('members'); i++) await new Promise((r) => { setTimeout(r, 10); });
      assert.ok(errorAt('members') === t('manage.team.err.members', { names: 'nobody' }) && q('on') && q('name').value === 'Stomme och grund', 'refused at its field, with what was typed kept');
      typed('members', 'anna, cecilia'); q('save').click();
      for (let i = 0; i < 200 && q('on'); i++) await new Promise((r) => { setTimeout(r, 10); });
      const put = world.requests.filter((r) => String(r.method).toUpperCase() === 'PUT' && /\/teams\/t1$/.test(String(r.url))).pop();
      assert.deepEqual(JSON.parse(put.body), { name: 'Stomme och grund', responsible: 'bo', members: ['anna', 'cecilia'], ids_document_id: 'doc-ids' });
      assert.ok(!q('on') && q('add') && world.teams.length === 1 && panel.el.querySelector('[data-manage-team="t1"]').textContent.includes('Stomme och grund'), 'changed, not one more');
      assert.ok(await panel.removeTeam('t1', { confirmed: true }), 'removed');
      assert.equal(world.teams.length, 0);
      assert.ok(panel.el.querySelector('[data-manage-teams="0"]'), 'none left');
    } finally {
      http.request = realRequest; world.teamsOn = false;
      panel.el.remove();
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);
  test('servers: Hantera lists the OpenCDE servers with what was fetched from each, and Öppna på servern opens the server\'s page of the version', async (assert) => {
    const datasets = D.require('data/datasets');
    const connector = { format: 'dataspatium-api/1', id: 'servrar-prov', name: 'Provservern', baseUrl: 'https://cde.example.org', auth: { type: 'none' }, family: { type: 'opencde' }, endpoints: [] };
    assert.equal(opencde.serverPage(connector, 'doc 1', 3), 'https://cde.example.org/documents/1.0/documents/doc%201/versions/3/details', 'the details page of the version');
    assert.equal(opencde.serverPage(Object.assign({}, connector, { baseUrl: 'dataspatium-asset://x' }), 'd', 1), null, 'only http(s)');
    assert.equal(opencde.serverPage(connector, 'd', null), null, 'only a version');
    await connectors.save(connector);
    const meta = await datasets.create({ name: 'Från servern', columns: [{ name: 'a', type: 'integer' }], rows: [[1]], source: { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'cde.example.org', projectId: 'p1', documentId: 'doc 1', versionIndex: 3, kind: 'document' } } });
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const opened = []; const realOpen = window.open;
    window.open = (url) => { opened.push(String(url)); return null; };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.activate('hantera');
      shell.store.set({ selectedId: '__servers' });
      const card = await new Promise((resolve, reject) => { const t0 = performance.now(); (function tick() { const el = root.querySelector('[data-server="servrar-prov"]'); if (el) return resolve(el); if (performance.now() - t0 > 8000) return reject(new Error('no server card')); setTimeout(tick, 50); })(); });
      assert.ok(card.textContent.includes('Provservern') && card.textContent.includes('cde.example.org') && card.querySelector(`[data-server-dataset="${meta.id}"]`), 'the server and its dataset');
      /** @type {HTMLElement} */ (card.querySelector(`[data-server-page="${meta.id}"] button`)).click();
      await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(opened, ['https://cde.example.org/documents/1.0/documents/doc%201/versions/3/details'], 'the page in a tab of its own');
    } finally {
      window.open = realOpen;
      root.remove();
      await datasets.remove(meta.id).catch(() => {});
      await connectors.remove(connector.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('manage: every role Dataregium announces for a project has its own name, the control plan\'s performer and commenter too', async (assert) => {
    const i18n = D.require('ui/i18n');
    for (const role of ['viewer', 'commenter', 'performer', 'contributor', 'editor', 'manager']) assert.equal(i18n.has('manage.role.' + role), true, role);
    assert.ok(t('manage.role.performer') !== 'performer', 'not the bare word');
    return 'ok';
  });

})();
