// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/*
 * Dela's word on a new document that no team owns (Dataregium's F235 a): told when the project has teams and the server gave the
 * document none, and not when it has a team, when the project has no teams or when the server has no team visibility.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;

  test('cde team (G746): the project chosen in Till CDE goes to the server\'s page, which one it opens on is said beside the field, and a file saved in another is told', async (assert) => {
    const { opencde, cdeSend, connectors } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), cdeSend: D.require('ui/share/cde-send'), connectors: D.require('api/connectors') }));
    const datasets = D.require('data/datasets'); const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html'; const cleanUp = /** @type {Array<() => any>} */ ([]);
    const json = (/** @type {any} */ data) => Promise.resolve({ kind: 'text', data: JSON.stringify(data) }); const missing = () => Promise.resolve({ kind: 'text', data: '{"message":"Not Found"}', status: 404 });
    /** The project named last in the list is chosen; `saved` is the one the person saves in on the server's page. @param {string} name @param {{dataregium: boolean, saved: string}} is */
    async function sendTo(name, is) {
      const BASE = 'dataspatium-asset://tests/cde-page-' + name; const session = BASE + '/documents/1.0/upload-sessions/s1'; let started = /** @type {any} */ (null);
      D.net.virtual(`tests/cde-page-${name}/`, (/** @type {string} */ url, /** @type {any} */ req) => {
        const path = url.slice(BASE.length).split('?')[0]; const files = /^\/bcf\/3\.0\/projects\/(p\d)\/files_information$/.exec(path);
        if (files) return json(started && files[1] === is.saved ? [{ display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }, { field_display_name: 'Document id', field_value: 'd9' }], file: { filename: 'rum.csv', reference: BASE + '/documents/1.0/documents/d9/versions/1/download' } }] : []);
        switch (path) {
          case '/foundation/versions': return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
          case '/foundation/1.0/auth': return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', oauth2_pkce_required: true });
          case '/foundation/oauth2/token': return json({ access_token: 'token-for-the-test', expires_in: 3600 });
          case '/foundation/1.0/current-user': return json({ id: 'sender', name: 'Avs\u00e4ndaren' });
          case '/.well-known/dataregium': return is.dataregium ? json({ server: { name: 'Dataregium' }, apis: {}, extensions: {} }) : missing();
          case '/bcf/3.0/projects': return json([{ project_id: 'p1', name: 'Kvarnen' }, { project_id: 'p2', name: 'Kurshuset' }]);
          case '/documents/1.0/upload-documents': started = JSON.parse(String(req.body)); return json({ upload_ui_url: BASE + '/documents/1.0/upload-ui/u1', max_size_in_bytes: 1000000 });
          case '/documents/1.0/upload-sessions/s1/instructions': return json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: session + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: 999999 }], upload_completion: { url: session + '/complete' } }] });
          case '/documents/1.0/upload-sessions/s1/part': return Promise.resolve({ kind: 'text', data: '' });
          case '/documents/1.0/upload-sessions/s1/complete': return json({ title: 'Rum', version_number: '1', version_index: 1, document_id: 'd9' });
          default: return missing();
        }
      });
      cleanUp.push(() => D.net.unvirtual(`tests/cde-page-${name}/`));
      const connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: 'cde-page', clientSecret: '' })).connector;
      cleanUp.push(() => connectors.remove(connector.id), () => opencde.logout(connector));
      await opencde.login(connector, { popup: (/** @type {string} */ url) => Promise.resolve(`${REDIRECT}?code=c1&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const table = await datasets.create({ name: 'Rum ' + name, columns: [{ name: 'rum', type: 'text' }], rows: [['A']] });
      cleanUp.push(() => datasets.remove(table.id));
      const ctx = { store: { get: () => ({ datasets: [] }), set() {} }, shell: { log() {} }, services: { exporter: D.require('io/export') }, ui: Object.assign({ h: D.require('ui/base').h, t, button: D.require('ui/basic').button }, D.require('ui/overlays')) };
      const panel = cdeSend.create(ctx, { dataset: () => table }); document.body.appendChild(panel.el);
      cleanUp.push(() => { panel.destroy(); panel.el.remove(); });
      const list = connectors.list; connectors.list = async () => [connector];
      try { await panel.start(); } finally { connectors.list = list; }
      const field = /** @type {any} */ (Array.from(panel.el.querySelectorAll('dm-select')).find((/** @type {any} */ x) => (x.options || []).some((/** @type {any} */ o) => o.value === 'p2')));
      field.value = 'p2'; field.dispatchEvent(new Event('change'));
      const beside = String((panel.el.querySelector('[data-cde-page-project]') || {}).textContent || '');
      cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(session + '/instructions')}`), REDIRECT);
      await panel.send();
      assert.equal(panel.state.error, '', name);
      return { beside, started, done: String(panel.state.done) };
    }
    const elsewhere = t('cde.send.elsewhere', { project: 'Kvarnen', chosen: 'Kurshuset' });
    try {
      const right = await sendTo('right', { dataregium: true, saved: 'p2' });
      assert.equal(right.beside, t('cde.send.page.project', { project: 'Kurshuset' }), 'the page opens on the chosen one');
      assert.equal(right.started.server_context, 'p2', 'the chosen project goes with the call'); assert.equal(right.started.project_id, undefined, 'not the field that skips the page');
      assert.ok(!right.done.includes(elsewhere), right.done);
      const other = await sendTo('other', { dataregium: true, saved: 'p1' });
      assert.ok(other.done.includes(elsewhere), 'another project chosen on the page is told: ' + other.done);
      const foreign = await sendTo('foreign', { dataregium: false, saved: 'p2' });
      assert.equal(foreign.beside, t('cde.send.page.choose', { project: 'Kurshuset' }), 'a server that says nothing of itself asks on its own page');
      assert.ok(!('server_context' in foreign.started), 'and is sent no value it has not given');
    } finally {
      cdeSend.setPopup(null);
      await datasets.flushSaves().catch(() => {});
      for (const undo of cleanUp.reverse()) { try { await undo(); } catch (_e) { /* gone already */ } }
    }
    return 'ok';
  }, 60000);

  test('cde team: a new document without a team in a project with teams is told, and nothing is said when it has one or when there are none', async (assert) => {
    const { opencde, cdeSend, connectors } = await D.ensure(['cde', 'dela'], () => ({ opencde: D.require('api/families/opencde'), cdeSend: D.require('ui/share/cde-send'), connectors: D.require('api/connectors') }));
    const datasets = D.require('data/datasets'); const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data) => Promise.resolve({ kind: 'text', data: JSON.stringify(data) });
    const asked = /** @type {string[]} */ ([]); const cleanUp = /** @type {Array<() => any>} */ ([]);
    const TEAMS = [{ team_id: 't1', name: 'Arkitekt', mine: true }, { team_id: 't2', name: 'Konstruktion', mine: true }];
    /** Sends a table to a server of its own and gives what Dela says. @param {string} name @param {{visible: boolean, teams: any[], team: any}} is */
    async function sendTo(name, is) {
      const BASE = 'dataspatium-asset://tests/cde-team-' + name; const session = BASE + '/documents/1.0/upload-sessions/s1'; const own = '/documents/1.0/projects/{project_id}/containers';
      const ext = { enabled: true, parts: ['list', 'template', 'teams'], states: ['wip', 'shared', 'published'], team_visibility: is.visible, list_url: own, container_url: own + '/{document_id}', template_url: '/documents/1.0/projects/{project_id}/container-template', teams_url: '/documents/1.0/projects/{project_id}/teams' };
      D.net.virtual(`tests/cde-team-${name}/`, (url) => {
        const path = url.slice(BASE.length).split('?')[0]; asked.push(name + path);
        switch (path) {
          case '/foundation/versions': return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
          case '/foundation/1.0/auth': return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', oauth2_pkce_required: true });
          case '/foundation/oauth2/token': return json({ access_token: 'token-for-the-test', expires_in: 3600 });
          case '/foundation/1.0/current-user': return json({ id: 'sender', name: 'Avsändaren' });
          case '/.well-known/dataregium': return json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: ext } });
          case '/bcf/3.0/projects': return json([{ project_id: 'p1', name: 'Kvarnen' }]);
          case '/bcf/3.0/projects/p1': return json({ project_id: 'p1', name: 'Kvarnen', authorization: { project_actions: [] } });
          case '/bcf/3.0/projects/p1/files_information': return json([{ display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }, { field_display_name: 'Document id', field_value: 'd9' }], file: { filename: 'rum.csv', reference: BASE + '/documents/1.0/documents/d9/versions/1/download' } }]);
          case '/documents/1.0/projects/p1/containers/d9': return json({ document_id: 'd9', title: 'Rum', team: is.team });
          case '/documents/1.0/projects/p1/teams': return json(is.teams);
          case '/documents/1.0/upload-documents': return json({ upload_ui_url: BASE + '/documents/1.0/upload-ui/u1', max_size_in_bytes: 1000000 });
          case '/documents/1.0/upload-sessions/s1/instructions': return json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: session + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: 999999 }], upload_completion: { url: session + '/complete' } }] });
          case '/documents/1.0/upload-sessions/s1/part': return Promise.resolve({ kind: 'text', data: '' });
          case '/documents/1.0/upload-sessions/s1/complete': return json({ title: 'Rum', version_number: '1', version_index: 1, document_id: 'd9' });
          default: return Promise.resolve({ kind: 'text', data: '{"message":"Not Found"}', status: 404 });
        }
      });
      cleanUp.push(() => D.net.unvirtual(`tests/cde-team-${name}/`));
      const connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: 'cde-team', clientSecret: '' })).connector;
      cleanUp.push(() => connectors.remove(connector.id), () => opencde.logout(connector));
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${REDIRECT}?code=c1&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const table = await datasets.create({ name: 'Rum ' + name, columns: [{ name: 'rum', type: 'text' }], rows: [['A']] });
      cleanUp.push(() => datasets.remove(table.id));
      const ctx = { store: { get: () => ({ datasets: [] }), set() {} }, shell: { log() {} }, services: { exporter: D.require('io/export') }, ui: Object.assign({ h: D.require('ui/base').h, t, button: D.require('ui/basic').button }, D.require('ui/overlays')) };
      const panel = cdeSend.create(ctx, { dataset: () => table }); document.body.appendChild(panel.el);
      cleanUp.push(() => { panel.destroy(); panel.el.remove(); });
      const list = connectors.list; connectors.list = async () => [connector];
      try { await panel.start(); } finally { connectors.list = list; }
      panel.state.how = 'documents';
      cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(session + '/instructions')}`), REDIRECT);
      await panel.send();
      assert.equal(panel.state.error, '', name);
      assert.ok(panel.state.done.startsWith(t('cde.send.done.document', { name: 'Rum', version: '1' })), name + ': sent: ' + panel.state.done);
      const said = panel.el.querySelector('[data-cde-done]');
      return said ? said.textContent : '';
    }
    const word = t('cde.send.noteam', { menu: t('cde.container.edit') });
    try {
      const told = await sendTo('several', { visible: true, teams: TEAMS, team: null });
      assert.ok(told.includes(word), 'one in two teams is told that the whole project sees it: ' + told);
      assert.ok(!(await sendTo('one', { visible: true, teams: TEAMS, team: { team_id: 't1', name: 'Arkitekt' } })).includes(word), 'the document has a team');
      assert.ok(!(await sendTo('none', { visible: true, teams: [], team: null })).includes(word), 'a project without teams has none to choose');
      assert.ok(!(await sendTo('open', { visible: false, teams: TEAMS, team: null })).includes(word), 'a server that shows every document to all');
      assert.ok(!asked.includes('open/documents/1.0/projects/p1/teams'), 'and its teams are not asked for');
    } finally {
      cdeSend.setPopup(null);
      await datasets.flushSaves().catch(() => {});
      for (const undo of cleanUp.reverse()) { try { await undo(); } catch (_e) { /* gone already */ } }
    }
    return 'ok';
  }, 60000);
})();
