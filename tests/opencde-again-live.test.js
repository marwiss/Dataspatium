// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Logga in igen in the administration against a real Dataregium (P-1432): the sign-in is more than ten minutes old, a user is removed,
 * the server wants a fresh sign-in, and the window opens in the press on the question's own button, in a browser that blocks every window
 * that nobody pressed for. tools/check_dataregium.py plays the person from outside the page (WebDriver BiDi, so that the press is a real
 * one): it reads `dmLive.wants` here (`old` makes the sign-in old in the run's own database, `press` presses at x and y), answers in
 * `dmLive.done`, and writes the name and the password in the server's window. Runs only with ?cdeagain=1 and a server on this computer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  const BASE = (params.get('cde') || '').replace(/\/+$/, ''); const HELPER = (params.get('cdehelper') || '').replace(/\/+$/, ''); const CLIENT = params.get('cdeclient') || '';
  if (params.get('cdeagain') !== '1' || !LOCAL.test(BASE) || !LOCAL.test(HELPER) || !CLIENT || !/^https?:$/.test(location.protocol)) {
    test('opencde again live: skipped', async () => 'skipped: give ?cdeagain=1&cde=<server on this computer>&cdehelper=<helper>&cdeclient=<client id>');
    return;
  }
  const t = D.require('ui/i18n').t; const opencde = D.require('api/families/opencde'); const admin = D.require('api/families/opencde-admin'); const connectors = D.require('api/connectors');
  const log = (/** @type {string} */ text) => console.log('DATASPATIUM-LOG: cdeagain ' + text);
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 100)); } }
  /** Something asked of the person outside the page, and waited for. @param {any} wants */
  async function person(wants) {
    const live = /** @type {any} */ (globalThis).dmLive = { wants: Object.assign({ id: Date.now() }, wants), done: null };
    const done = await waitFor(() => live.done, 60000, 'the person to do: ' + wants.what); if (done !== 'ok') throw new Error('the person could not: ' + done);
  }

  test('opencde again live: an old sign-in is asked for anew as a user is removed, the window opens in the press, and the user is gone (P-1432)', async (assert) => {
    const made = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: CLIENT, clientSecret: '' })).connector; made.auth = Object.assign({}, made.auth, { scope: 'profile bcf documents admin' });
    const connector = await connectors.save(made); const redirectUri = location.origin + '/oauth-callback.html'; let ui = /** @type {any} */ (null);
    try {
      await opencde.login(connector, { popup: async (/** @type {string} */ url) => { const j = await (await fetch(`${HELPER}/authorize?${new URLSearchParams({ url, user: 'admin' })}`)).json(); if (j.error) throw new Error('helper: ' + j.error); return j.callback; }, redirectUri });
      const name = 'prov-' + Date.now().toString(36); const user = await admin.createUser(connector, { username: name, name: 'Provperson', email: '', is_admin: false }); const there = async () => (await admin.users(connector, { q: name })).items.some((/** @type {any} */ u) => u.username === name);
      assert.ok(user && await there(), 'the user to remove'); await person({ what: 'old' });
      assert.equal(window.open('about:blank', 'dm-unpressed'), null, 'this browser blocks a window that nobody pressed for');
      ui = D.require('ui/api/admin-panel').create({ connector, ctx: {}, log() {}, onDataset() {} }); Object.assign(ui.el.style, { position: 'fixed', inset: '0', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' }); document.body.appendChild(ui.el);
      const button = (/** @type {any} */ dialog, /** @type {string} */ label) => /** @type {any} */ (Array.from(dialog.querySelectorAll('.dm-dialog-actions dm-button')).find((/** @type {any} */ b) => b.textContent.trim() === label)).querySelector('button');
      await ui.start(); ui.state.tab = 'users'; ui.state.q.users = name; await ui.load('users');
      /** @type {any} */ (await waitFor(() => !ui.state.busy && ui.el.querySelector(`[data-admin-user="${name}"] dm-button:last-child button`), 15000, 'the user: ' + ui.state.error)).click();
      button(await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the confirm'), t('common.delete')).click();
      const asked = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-admin-again]'), 30000, 'the question: ' + ui.state.error)).closest('dialog'); log('asked: ' + asked.textContent.replace(/\s+/g, ' ').slice(0, 300)); assert.ok(await there(), 'nothing removed yet');
      const at = button(asked, t('admin.again.go')).getBoundingClientRect(); await new Promise((r) => setTimeout(r, 300)); await person({ what: 'press', x: Math.round(at.x + at.width / 2), y: Math.round(at.y + at.height / 2) });
      await waitFor(async () => (ui.state.error ? true : !ui.state.busy && !(await there())), 90000, 'the user gone'); assert.equal(ui.state.error || '', '', 'signed in again and removed'); assert.ok(!(await there()), 'gone at the server'); assert.ok(!document.querySelector('dialog[open]'), 'and no question left');
      return navigator.userAgent.replace(/.* /, '');
    } finally { if (ui) ui.el.remove(); document.querySelectorAll('dialog[open]').forEach((x) => /** @type {any} */ (x).close()); await connectors.remove(connector.id).catch(() => null); }
  }, 300000);
})();
