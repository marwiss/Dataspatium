// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium searching a project's containers and locking one on a real Dataregium (its ADR 0035, SA-324, FU-3435): the parts in
 * the capabilities, a search by text and by state answered by the server, the tree in Hantera under a search, a lock taken, renewed
 * and released with the row and the journal saying so, and a lock bound to its holder. It changes only the lock of one container, and
 * releases it, so it runs when the page is served over http and given ?cde=<server>&cdehelper=<helper>&cdeclient=<client id>&cdelock=
 * <name of a project with at least one container>; otherwise it is skipped. The helper (tools/cde-helper.py) plays the person at the
 * server's own pages, as in tests/opencde-live.test.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const places = D.require('platform/storage/places');
  const params = new URLSearchParams(location.search);
  const BASE = (params.get('cde') || '').replace(/\/+$/, '');
  const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, '');
  const CLIENT = params.get('cdeclient') || '';
  const PROJECT_NAME = params.get('cdelock') || '';
  const REDIRECT = location.origin + '/oauth-callback.html';
  const log = (text) => console.log('DATASPATIUM-LOG: cdelock ' + text);
  const shared = { connector: null, caps: null, projectId: '', containers: [], target: null, locked: false };
  async function helper(path, query) {
    const res = await fetch(`${HELPER}${path}?${new URLSearchParams(query).toString()}`);
    const j = await res.json();
    if (j.error) throw new Error('helper: ' + j.error);
    return j;
  }
  const popup = async (url) => (await helper('/authorize', { url })).callback;
  /** The project's containers, all pages, with a search when one is given. */
  async function containersOf(query) {
    const ext = shared.caps.extensions.containers;
    const url = ext.list_url.replace('{project_id}', encodeURIComponent(shared.projectId));
    const extra = query ? opencde.searchParams(query) : '';
    const out = [];
    for (let skip = 0; skip < 5000; skip += 200) {
      const page = await opencde.api(shared.connector, `${url}?$top=200&$skip=${skip}${extra ? '&' + extra : ''}`, { page: true });
      const list = Array.isArray(page.data) ? page.data : (page.data && Array.isArray(page.data.containers) ? page.data.containers : []);
      out.push(...list);
      if (!page.more || list.length < 200) break;
    }
    return out;
  }
  if (!BASE || !HELPER || !CLIENT || !PROJECT_NAME || !/^https?:$/.test(location.protocol)) {
    test('opencde lock live: skipped', async () => 'skipped: give ?cde=<server>&cdehelper=<helper>&cdeclient=<client id>&cdelock=<project with a container>');
    return;
  }

  test('opencde lock live: sign-in, search and lock in the capabilities, and a container the person may lock', async (assert) => {
    const disc = await opencde.discover(BASE);
    const res = await families.createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' });
    shared.connector = res.connector;
    if (!shared.connector.auth.authUrl) Object.assign(shared.connector.auth, { authUrl: disc.authUrl, tokenUrl: disc.tokenUrl, revocationUrl: disc.revocationUrl });
    shared.connector = await connectors.save(shared.connector);
    const creds = await opencde.login(shared.connector, { popup, redirectUri: REDIRECT });
    assert.ok(creds.token, 'a token');
    shared.caps = await opencde.capabilities(shared.connector, { force: true });
    const ext = shared.caps.extensions && shared.caps.extensions.containers;
    assert.ok(ext && ext.parts.includes('search') && ext.parts.includes('lock') && ext.lock_url, 'search and lock with its address: ' + JSON.stringify(ext && ext.parts));
    const mine = (await opencde.projects(shared.connector)).find((p) => p.name === PROJECT_NAME);
    assert.ok(mine, 'project ' + PROJECT_NAME);
    shared.projectId = mine.project_id;
    shared.containers = await containersOf(null);
    shared.target = shared.containers.find((c) => Array.isArray(c.actions) && c.actions.includes('lock') && !opencde.lockOf(c));
    assert.ok(shared.target, 'a container without a lock that the person may lock: ' + shared.containers.map((c) => `${c.title} ${JSON.stringify(c.actions)}`).join('; '));
    log(`project ${PROJECT_NAME}: ${shared.containers.length} containers, locking ${shared.target.title}`);
    return shared.target.title;
  }, 90000);

  test('opencde lock live: the server searches by text and by state, and the tree in Hantera shows only what matches', async (assert) => {
    const word = String(shared.target.title || '').split(/\s+/).find((w) => w.length >= 3) || String(shared.target.title || '');
    const byText = await containersOf({ q: word });
    assert.ok(byText.some((c) => c.document_id === shared.target.document_id), `"${word}" finds the container`);
    assert.ok(byText.length <= shared.containers.length, 'and no more than there are');
    const state = (shared.target.revision && shared.target.revision.state) || 'wip';
    const byState = await containersOf({ state });
    assert.ok(byState.length && byState.every((c) => ((c.revision && c.revision.state) || 'wip') === state), `state ${state}: ` + byState.map((c) => c.revision && c.revision.state).join(', '));
    const none = await containersOf({ q: 'dataspatium-finns-inte-' + Date.now() });
    assert.equal(none.length, 0, 'a word nothing has finds nothing');
    const serverPlace = D.require('ui/datasets/server-place');
    const pl = await places.pinServer(shared.connector);
    try {
      const top = await serverPlace.loadChildren({ id: serverPlace.PREFIX + pl.id });
      const project = top.find((r) => r.id.endsWith('|p|' + shared.projectId));
      assert.ok(project, 'the project in the tree');
      serverPlace.setQuery(project.id, { q: word });
      const rows = await serverPlace.loadChildren(project);
      assert.ok(rows.some((r) => r.rowAttrs && r.rowAttrs['data-server-info'] === 'search'), 'the line that says what is searched for');
      serverPlace.setQuery(project.id, null);
    } finally { await places.forget(pl.id).catch(() => null); }
    log(`"${word}": ${byText.length}, state ${state}: ${byState.length}`);
    return `${byText.length}/${shared.containers.length}`;
  }, 90000);

  test('opencde lock live: the lock is taken, renewed and released, the container and the journal say so', async (assert) => {
    const id = shared.target.document_id;
    const took = await opencde.lockContainer(shared.connector, shared.projectId, id, { minutes: 30, note: 'Dataspatiums liveprov av låset' });
    shared.locked = true;
    const first = opencde.lockOf(took.data);
    assert.ok(first && first.mine && first.note === 'Dataspatiums liveprov av låset', 'the person\'s own lock with its note: ' + JSON.stringify(took.data && took.data.lock));
    const span = Date.parse(first.until) - Date.now();
    assert.ok(span > 25 * 60000 && span <= 31 * 60000, 'for about 30 minutes: ' + first.until);
    assert.ok((took.data.actions || []).includes('unlock'), 'and it may be released');
    const renewed = await opencde.lockContainer(shared.connector, shared.projectId, id, { minutes: 60 });
    const second = opencde.lockOf(renewed.data);
    assert.ok(second && second.mine && Date.parse(second.until) > Date.parse(first.until), 'renewed for longer: ' + (second && second.until));
    const read = await opencde.container(shared.connector, shared.projectId, id);
    assert.ok(opencde.lockOf(read.data) && opencde.lockOf(read.data).mine, 'the container read again carries the lock');
    await opencde.unlockContainer(shared.connector, shared.projectId, id);
    shared.locked = false;
    const after = await opencde.container(shared.connector, shared.projectId, id);
    assert.equal(opencde.lockOf(after.data), null, 'released');
    const journal = await opencde.containerList(shared.connector, shared.projectId, id, 'journal').catch(() => null);
    if (journal) {
      const actions = journal.map((e) => e.action);
      assert.ok(actions.includes('locked') && actions.includes('unlocked'), 'the journal has locked and unlocked: ' + actions.slice(-6).join(', '));
    }
    log(`locked until ${first.until}, renewed until ${second.until}, released`);
    return 'released';
  }, 90000);

  test('opencde lock live: clean up', async () => {
    if (shared.locked && shared.target) await opencde.unlockContainer(shared.connector, shared.projectId, shared.target.document_id).catch(() => null);
    if (shared.connector) await opencde.logout(shared.connector).catch(() => null);
    return 'ok';
  }, 30000);
})();
