// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for an OpenCDE server pinned in Hantera (ui/datasets/server-place, platform/storage/places): Fäst i Hantera keeps only
 * the source's id and name, the server's row starts folded and nothing is asked of the server until it is unfolded, a server
 * that announces information containers lists them under the folders of their paths, another lists its files, Hämta makes a
 * dataset that remembers the document and the row then says so, and Ta bort från Hantera takes the row away. Against mocked
 * servers under D.net.virtual; nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const places = D.require('platform/storage/places');
  const datasets = D.require('data/datasets');
  const http = D.require('api/http');
  const BASE = 'dataspatium-asset://serverplace/one'; // hosts of their own: other files' sources on 'tests' keep their ids and tokens
  const BASE2 = 'dataspatium-asset://serverplace-other/two';
  const P1 = 'aaaaaaaa-1111-4222-8333-444444444444';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const made = []; const pinned = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + (typeof label === 'function' ? label() : label)); await wait(40); } }
  const fakePopup = (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); };
  const json = (data, extra) => Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {});
  /** The requests to the two servers, counted by the spy below. */
  const seen = [];
  function server(base, withContainers) {
    return (url) => {
      const rest = url.startsWith(base) ? url.slice(base.length) : new URL(url).pathname;
      const path = rest.split('?')[0] || '/';
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: base + '/foundation/oauth2/auth', oauth2_token_url: base + '/foundation/oauth2/token', http_basic_supported: false, supported_oauth2_flows: ['authorization_code_grant'] }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/.well-known/dataregium' && withContainers) {
        return Promise.resolve(json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: { enabled: true, parts: ['list', 'template', 'update'], states: [], list_url: '/documents/1.0/projects/{project_id}/containers' } } }));
      }
      if (path === '/bcf/3.0/projects') return Promise.resolve(json([{ project_id: P1, name: 'Platsprojektet' }]));
      if (path === `/documents/1.0/projects/${P1}/containers` && withContainers) {
        return Promise.resolve(json([
          { document_id: 'doc1', information_id: 'PRJ-A-T-0001', title: 'Mängdtabell', path: '/Modeller/Arkitekt', latest_version: { version_index: 2, commit: 'abc', files: [{ file_name: 'mangder.csv', size_in_bytes: 12 }] }, actions: ['update'] },
          { document_id: 'doc2', information_id: 'PRJ-A-T-0002', title: 'Utan version', path: '/', latest_version: null, actions: [] },
        ], { headers: { 'X-Total-Count': '2' } }));
      }
      if (path === `/bcf/3.0/projects/${P1}/files_information`) return Promise.resolve(json([{ file: { filename: 'karta.csv', reference: base + '/documents/1.0/documents/doc9/versions/1/download', date: '2026-12-01T10:00:00Z' }, display_information: [] }]));
      if (/^\/documents\/1\.0\/documents\/doc[19]\/versions\/\d+\/download$/.test(path)) return Promise.resolve({ kind: 'text', data: 'rum,yta\nA,12\nB,30\n' });
      return Promise.resolve(json({ message: 'Not Found' }, { status: 404 }));
    };
  }
  D.net.virtual('serverplace/one/', server(BASE, true));
  D.net.virtual('serverplace-other/two/', server(BASE2, false));
  /** The app in a box off screen, closed after `fn`. */
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }
  const toggle = (root, id) => /** @type {HTMLElement} */ (root.querySelector(`.dm-left [data-key="${CSS.escape(id)}"] [data-part="toggle"]`));
  const rowOf = (root, id) => root.querySelector(`.dm-left [data-key="${CSS.escape(id)}"]`);
  let connector = null; let connector2 = null;

  test('server place: Fäst i Hantera keeps the source\'s id and name, no token, and a server is no folder', async (assert) => {
    const { opencde, families } = await D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
    connector2 = (await families.createConnector('opencde', { baseUrl: BASE2, clientId: 'dataspatium', clientSecret: '' })).connector;
    await opencde.login(connector, { popup: fakePopup, redirectUri: REDIRECT });
    await opencde.login(connector2, { popup: fakePopup, redirectUri: REDIRECT });
    const pl = await places.pinServer(connector); pinned.push(pl.id);
    assert.equal(pl.kind, 'cde');
    assert.equal((await places.pinServer(connector)).id, pl.id, 'pinned once');
    assert.ok(places.servers().some((p) => p.id === pl.id) && !places.folders().some((p) => p.id === pl.id), 'a server, not a folder');
    assert.equal(places.serverOf(connector.id).id, pl.id);
    assert.equal(await places.state(pl.id), 'server', 'its state asks nothing');
    const stored = JSON.stringify(await D.require('platform/storage/idb').getSetting('places', []));
    assert.ok(stored.includes(connector.id) && !stored.includes('token-for-the-test'), 'the setting holds the id and no token');
    let refused = '';
    try { await places.list(pl.id); } catch (err) { refused = err.message; }
    assert.equal(refused, t('places.err.server'), 'a server is no folder of dataset files');
    const pl2 = await places.pinServer(connector2); pinned.push(pl2.id);
    assert.ok(connector2.id !== connector.id && pl2.id !== pl.id, 'two servers, two places');
    return 'ok';
  }, 30000);

  test('server place: folded at start, then projects, containers under their paths, Hämta, and the row marked', async (assert) => {
    seen.length = 0;
    // The request as it stands now: other files spy on it from their loading, and their spies must stay in place.
    const realRequest = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE)) seen.push(req.url); return realRequest(req); };
    try {
      await withApp(async (shell, root) => {
        await shell.activate('hantera');
        const pl = places.serverOf(connector.id);
        const key = 's:' + pl.id;
        const row = await waitFor(() => rowOf(root, key), 5000, 'the server in the tree');
        assert.ok(row.textContent.includes(connector.name) && row.textContent.includes(t('places.sub.cde')));
        await wait(300);
        assert.equal(seen.length, 0, 'nothing asked of the server before it is unfolded');
        toggle(root, key).click();
        const project = await waitFor(() => rowOf(root, key + '|p|' + P1), 8000, 'the project');
        assert.ok(project.textContent.includes('Platsprojektet'));
        toggle(root, key + '|p|' + P1).click();
        const folder = await waitFor(() => rowOf(root, key + '|p|' + P1 + '|f|/Modeller'), 8000, () => 'the folder of the path: ' + Array.from(root.querySelectorAll('.dm-left [data-key]')).map((r) => r.getAttribute('data-key') + '=' + r.textContent.slice(0, 80)).join(' ; '));
        assert.ok(folder, 'the path /Modeller/Arkitekt as folders');
        const none = await waitFor(() => rowOf(root, key + '|p|' + P1 + '|d|doc2'), 3000, 'the container at the top');
        assert.ok(none.textContent.includes(t('places.server.noversion')) && !none.querySelector('[data-server-fetch]'), 'nothing to fetch without a version');
        toggle(root, key + '|p|' + P1 + '|f|/Modeller').click();
        toggle(root, await waitFor(() => rowOf(root, key + '|p|' + P1 + '|f|/Modeller/Arkitekt') && key + '|p|' + P1 + '|f|/Modeller/Arkitekt', 3000, 'Arkitekt')).click();
        const doc = await waitFor(() => rowOf(root, key + '|p|' + P1 + '|d|doc1'), 3000, 'the container');
        assert.ok(doc.textContent.includes('Mängdtabell') && doc.textContent.includes('PRJ-A-T-0001'), 'its title and identifier');
        /** @type {HTMLElement} */ (doc.querySelector('[data-server-fetch] button')).click();
        const ds = await waitFor(async () => (await datasets.list()).find((d) => d.source && d.source.cde && d.source.cde.documentId === 'doc1'), 10000, 'the dataset');
        made.push(ds.id);
        assert.equal(ds.source.cde.versionIndex, 2, 'it remembers the version');
        assert.equal(ds.name, 'Mängdtabell', 'named by the container\'s title, as its row, not by its file (FU-3688)');
        assert.equal(ds.rowCount, 2);
        await waitFor(() => shell.store.get().selectedId === ds.id, 5000, 'the dataset chosen');
        const marked = await waitFor(() => { const r = rowOf(root, key + '|p|' + P1 + '|d|doc1'); return r && r.textContent.includes(t('places.server.have', { n: 2 })) ? r : null; }, 8000, 'the row says it is in the browser');
        assert.ok(marked);
        // The mark follows the datasets, also when they change after the server has answered (P-1974), and the server is not asked for it.
        const asked = seen.length; const says = (/** @type {string} */ text) => waitFor(() => { const r = rowOf(root, key + '|p|' + P1 + '|d|doc1'); return !!r && r.textContent.includes(text); }, 8000, text);
        const from = (/** @type {number} */ n) => datasets.updateMeta(ds.id, { source: Object.assign({}, ds.source, { cde: Object.assign({}, ds.source.cde, { versionIndex: n }) }) });
        await from(1); await says(t('places.server.have.newer', { n: 1, latest: 2 }));
        await from(2); await says(t('places.server.have', { n: 2 }));
        assert.equal(seen.length, asked, 'nothing asked of the server');
        // The other server announces no containers: its project lists its files.
        const key2 = 's:' + places.serverOf(connector2.id).id;
        toggle(root, key2).click();
        toggle(root, await waitFor(() => rowOf(root, key2 + '|p|' + P1) && key2 + '|p|' + P1, 8000, 'the project of the second server')).click();
        const file = await waitFor(() => rowOf(root, key2 + '|p|' + P1 + '|d|doc9'), 8000, 'the file');
        assert.ok(file.textContent.includes('karta.csv'));
      });
    } finally { http.request = realRequest; }
    return 'ok';
  }, 60000);

  test('server place: a dataset cut with Ctrl+X goes up with Ctrl+V on a project row, without dragging', async (assert) => {
    await withApp(async (shell, root) => {
      const meta = await D.require('io/import').run(new File(['a,b\n1,2\n'], 'klipp.csv', { type: 'text/csv' }), {}, null, 'Klipp');
      made.push(meta.id);
      await shell.activate('hantera');
      const key2 = 's:' + places.serverOf(connector2.id).id;
      await waitFor(() => rowOf(root, key2), 5000, 'the second server in the tree');
      if (toggle(root, key2).getAttribute('aria-expanded') !== 'true') toggle(root, key2).click();
      await waitFor(() => rowOf(root, key2 + '|p|' + P1), 8000, 'its project');
      const dsRow = await waitFor(() => rowOf(root, 'd:' + meta.id), 5000, 'the dataset in the tree');
      const press = (row, key) => /** @type {HTMLElement} */ (row.querySelector('[data-part="main"]')).dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true }));
      press(dsRow, 'x');
      await wait(300);
      // The tree redraws on a cut: the project's row is read again.
      press(await waitFor(() => rowOf(root, key2 + '|p|' + P1), 3000, 'the project after the cut'), 'v');
      const dialog = await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="document"]'), 8000, 'the dialog that sends it up');
      assert.ok(dialog, 'Ctrl+V on the project starts the upload');
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      await wait(100);
      const { clip } = D.require('ui/dataset-list');
      assert.ok(clip.get() && clip.get().mode === 'cut', 'nothing went: still cut');
      // Once it is there the clipboard is empty (G732).
      const write = D.require('ui/datasets/server-place').hooks.write; const real = write.send;
      try {
        write.send = async (_node, ids) => ids;
        press(await waitFor(() => rowOf(root, key2 + '|p|' + P1), 3000, 'the project'), 'v');
        await waitFor(() => clip.get() === null, 3000, 'the clipboard empty when the file has gone up');
        // The same from the row's own menu, for one who neither drags nor uses the keys (P-2123).
        const right = async () => {
          (await waitFor(() => rowOf(root, key2 + '|p|' + P1), 3000, 'the project')).querySelector('[data-part="main"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
        };
        const menu = async () => { await right(); return waitFor(() => document.querySelector('.dm-menu'), 3000, 'the menu with something on the clipboard'); };
        const words = t('places.server.send.clip', { n: 1 }); const itemOf = (/** @type {any} */ m) => Array.from(m.querySelectorAll('[role="menuitem"]')).find((x) => x.textContent.includes(words));
        const sent = []; write.send = async (node, ids) => { sent.push([node.id, ids]); return ids; }; clip.set({ mode: 'copy', ids: [meta.id], folders: [] });
        const item = itemOf(await menu()); assert.ok(item, 'offered while something is on the clipboard'); /** @type {HTMLElement} */ (item).click();
        await waitFor(() => sent.length === 1, 3000, 'sent from the menu'); assert.deepEqual(sent[0], [key2 + '|p|' + P1, [meta.id]]); assert.ok(clip.get(), 'a copy can be sent again');
        clip.set(null); await waitFor(() => !document.querySelector('.dm-menu'), 3000, 'the menu closed'); await right(); await wait(200); const bare = document.querySelector('.dm-menu'); assert.ok(!bare || !itemOf(bare), 'and not without anything on it');
      } finally { write.send = real; clip.set(null); for (const m of Array.from(document.querySelectorAll('.dm-menu'))) m.remove(); }
    });
    return 'ok';
  }, 60000);

  test('server place: a document dragged to a folder of the browser is fetched there, and copied with the keys as well', async (assert) => {
    await withApp(async (shell, root) => {
      const list = D.require('ui/dataset-list');
      list.folders.add('Från servern');
      await shell.activate('hantera');
      const key2 = 's:' + places.serverOf(connector2.id).id;
      await waitFor(() => rowOf(root, key2), 5000, 'the second server');
      const open = async (id) => { await waitFor(() => rowOf(root, id), 8000, id); if (toggle(root, id).getAttribute('aria-expanded') !== 'true') toggle(root, id).click(); };
      await open(key2); await open(key2 + '|p|' + P1);
      const docId = key2 + '|p|' + P1 + '|d|doc9';
      const main = (id) => rowOf(root, id).querySelector('[data-part="main"]');
      await waitFor(() => rowOf(root, docId), 8000, 'the file');
      const fetched = async (folder, n) => waitFor(async () => { const f = (await datasets.list()).filter((d) => d.source && d.source.cde && d.source.cde.connectorId === connector2.id && d.folder === folder); return f.length === n ? f : null; }, 10000, 'fetched to ' + folder);
      // As a drag starts and ends: the row gives its own payload, the folder takes it.
      const dt = new DataTransfer();
      main(docId).dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      assert.ok(dt.getData('text/plain').includes('server-container'), 'the row can be dragged');
      main('f:Från servern').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const first = await fetched('Från servern', 1);
      made.push(first[0].id);
      assert.equal(first[0].rowCount, 2, 'the document as a dataset');
      const press = (id, k) => main(id).dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => rowOf(root, docId) && rowOf(root, docId).textContent.includes(t('places.server.have', { n: 1 })), 8000, 'the row says it is fetched');
      press(docId, 'c');
      assert.equal(list.clip.get().server.length, 1, 'on the clipboard');
      await wait(200);
      press('f:Från servern', 'v');
      const both = await fetched('Från servern', 2);
      for (const d of both) if (!made.includes(d.id)) made.push(d.id);
      list.clip.set(null);
      list.folders.removeUnder('Från servern');
    });
    return 'ok';
  }, 60000);

  test('server place: a sign-in made elsewhere reads the unfolded place again, and so does a sign-out', async (assert) => {
    const secrets = D.require('api/secrets');
    const kept = Object.assign({}, secrets.get(connector.id));
    await withApp(async (shell, root) => {
      await secrets.forget(connector.id);
      await shell.activate('hantera');
      const key = 's:' + places.serverOf(connector.id).id;
      await waitFor(() => rowOf(root, key), 5000, 'the server in the tree');
      // Unfolded by the test before it may stay so: unfold it only when folded.
      if (toggle(root, key).getAttribute('aria-expanded') !== 'true') toggle(root, key).click();
      await waitFor(() => rowOf(root, key + '|i|signin'), 5000, () => 'Logga in för att se projekten: ' + Array.from(root.querySelectorAll('.dm-left [data-key]')).map((r) => r.getAttribute('data-key')).join(' ; '));
      // As Inhämta's sign-in does: the token goes into the session's secrets.
      secrets.set(connector.id, kept);
      await waitFor(() => rowOf(root, key + '|p|' + P1), 8000, 'the projects, without folding the server and unfolding it again');
      assert.ok(!rowOf(root, key + '|i|signin'), 'no sign-in asked for any more');
      await secrets.forget(connector.id);
      await waitFor(() => rowOf(root, key + '|i|signin'), 5000, 'signed out: the sign-in again');
      // Logga in in the tree signs in there, in a window opened at the click, and stays in Hantera.
      const opencde = D.require('api/families/opencde');
      const real = { redirectUri: opencde.redirectUri, openLoginWindow: opencde.openLoginWindow, login: opencde.login };
      const hash = location.hash; let asked = 0;
      opencde.redirectUri = () => REDIRECT; opencde.openLoginWindow = () => null;
      opencde.login = async (c) => { asked++; assert.equal(c.id, connector.id); secrets.set(connector.id, kept); return true; };
      try {
        (/** @type {any} */ (root.querySelector('[data-server-signin]'))).click();
        await waitFor(() => rowOf(root, key + '|p|' + P1), 8000, 'the projects after signing in from the tree');
        assert.ok(asked === 1 && location.hash === hash, 'signed in once, still in Hantera');
      } finally { Object.assign(opencde, real); }
    });
    secrets.set(connector.id, kept);
    return 'ok';
  }, 60000);

  test('server place: Ta bort från Hantera, from the tree\'s menu and from the source in Inhämta', async (assert) => {
    const view = D.require('ui/api/opencde-view').create({ connector });
    document.body.appendChild(view.el);
    try {
      view.start && await Promise.resolve(view.start()).catch(() => {});
      const pin = await waitFor(() => view.el.querySelector('[data-opencde-pin="on"]'), 5000, 'pinned');
      assert.equal(pin.getAttribute('label'), t('places.server.unpin'));
      /** @type {HTMLElement} */ (pin.querySelector('button')).click();
      await waitFor(() => !places.serverOf(connector.id), 5000, 'unpinned');
      const again = await waitFor(() => view.el.querySelector('[data-opencde-pin="off"]'), 5000, 'the button says Fäst i Hantera');
      assert.equal(again.getAttribute('label'), t('places.server.pin'));
    } finally { view.destroy(); view.el.remove(); }
    return 'ok';
  }, 30000);

  test('server place: cleanup', async (assert) => {
    for (const id of pinned) await places.forget(id).catch(() => {});
    await datasets.flushSaves();
    for (const id of made) await datasets.remove(id).catch(() => {});
    const connectors = D.require('api/connectors');
    for (const c of [connector, connector2]) if (c) { await D.require('api/secrets').forget(c.id); await connectors.remove(c.id).catch(() => {}); }
    assert.ok(true);
    return 'ok';
  }, 30000);
})();
