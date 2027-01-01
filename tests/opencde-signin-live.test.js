// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Signing in at a real Dataregium's own pages from a page on another site (P-2458, P-2451): a window the app opens comes without the
 * session's cookie, so the server first answers with a page that asks once more from itself, then with its sign-in, and leads on to the
 * page that was asked for, with the project chosen in the app. The next window needs no new sign-in. No stand-in: the windows are the
 * browser's own, and tools/check_dataregium.py (part signin) writes in them as a person would and counts the sign-ins. Runs only with
 * ?cdesignin=1, a server on 127.0.0.1 and the page on localhost, which to a browser is another site.
 */
(function () {
  'use strict';
  const D = /** @type {any} */ (globalThis).Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const BASE = (params.get('cde') || '').replace(/\/+$/, ''); const CLIENT = params.get('cdeclient') || ''; const PROJECT = params.get('cdeproject') || '';
  if (params.get('cdesignin') !== '1' || !/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(BASE) || location.hostname !== 'localhost' || !CLIENT || !PROJECT) {
    test('opencde signin live: skipped', async () => 'skipped: give ?cdesignin=1&cde=http://127.0.0.1:<port>&cdeclient=<client id>&cdeproject=<name> on localhost');
    return;
  }
  const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const REDIRECT = location.origin + '/oauth-callback.html'; const at = { c: /** @type {any} */ (null), pid: '' };
  const short = (/** @type {any} */ x) => String(JSON.stringify(x)).slice(0, 900);

  test('opencde signin live: the app signs in, and the server\'s upload page comes after its own sign-in page with the chosen project (P-2458, P-2451)', async (assert) => {
    at.c = await connectors.save((await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' })).connector);
    await opencde.login(at.c, { redirectUri: REDIRECT }); const projects = await opencde.projects(at.c); const p = projects.find((/** @type {any} */ x) => x.name === PROJECT); assert.ok(p, short(projects)); at.pid = String(p.project_id);
    assert.ok(projects.length > 1, 'another project that could have been chosen: ' + short(projects));
    for (const name of ['forsta.csv', 'andra.csv']) {
      const v = await opencde.uploadDocument(at.c, new File(['rum,yta\nA,12\n'], name, { type: 'text/csv' }), { projectId: at.pid, redirectUri: REDIRECT }); assert.ok(v && v.document_id, name + ': ' + short(v));
      assert.ok((await opencde.filesList(at.c, at.pid)).some((/** @type {any} */ f) => f.documentId === String(v.document_id)), name + ' lies in the project that was chosen in the app');
    }
    // The project's own page at the server, as a link to it is followed: no new sign-in either.
    const w = window.open(BASE + '/projects/' + encodeURIComponent(at.pid)); assert.ok(w, 'a window'); await new Promise((ok) => setTimeout(ok, 8000)); /** @type {any} */ (w).close();
    return 'two files and the project\'s page';
  }, 180000);

  test('opencde signin live: cleanup', async () => { if (at.c) { await opencde.logout(at.c).catch(() => null); await connectors.remove(at.c.id).catch(() => null); } return 'signed out'; }, 60000);
})();
