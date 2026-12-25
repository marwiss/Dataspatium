// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for signing in at the press that needs it (P-1388, ui/sign-in). tools/check_signin.py finds the buttons that do not use it. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const connectors = D.require('api/connectors');
  const ID = 'prov-signin';

  /** The source and the calls of its family stood in for: which windows open, and what each sign-in is given. */
  async function stubbed(work) {
    const { opencde, answers } = await D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), answers: D.require('api/families/opencde-answers') }));
    const own = { get: connectors.get, recall: answers.recall }; const names = ['login', 'redirectUri', 'openLoginWindow', 'signedIn', 'popupPending', 'isOpenCde'];
    const real = Object.fromEntries(names.map((n) => [n, opencde[n]]));
    const seen = { opened: /** @type {any[]} */ ([]), logins: /** @type {any[]} */ ([]), signed: false, fail: '' };
    const idOf = (c) => (typeof c === 'string' ? c : c && c.id);
    connectors.get = async (id) => (id === ID ? /** @type {any} */ ({ id: ID, name: 'Provserver', family: 'opencde', baseUrl: 'https://signin.example', auth: {} }) : own.get(id));
    answers.recall = async (c) => (idOf(c) === ID ? undefined : own.recall(c));
    Object.assign(opencde, {
      redirectUri: () => 'http://127.0.0.1:8080/oauth-callback.html', popupPending: () => false, isOpenCde: (c) => idOf(c) === ID || real.isOpenCde(c), signedIn: (c) => (idOf(c) === ID ? seen.signed : real.signedIn(c)),
      openLoginWindow: () => { const w = { closed: false, close() { this.closed = true; } }; seen.opened.push(w); return w; },
      login: async (_c, o) => { seen.logins.push(o && o.window); if (seen.fail) throw new Error(seen.fail); seen.signed = true; },
    });
    try { return await work(D.require('ui/sign-in'), seen); } finally { connectors.get = own.get; answers.recall = own.recall; Object.assign(opencde, real); }
  }

  test('sign in: the window opens in the press itself and goes to the sign-in, and one the work did not need is closed (P-1388)', (assert) => stubbed(async (signIn, seen) => {
    const work = async () => { await Promise.resolve(); const c = await signIn.ensure(ID); return c.id; };
    const press = signIn.onPress(ID, work); await signIn.prepare(ID);
    const going = press(); assert.equal(seen.opened.length, 1, 'open before anything is awaited');
    assert.equal(await going, ID); assert.ok(seen.logins.length === 1 && seen.logins[0] === seen.opened[0] && !seen.opened[0].closed, 'and handed to the sign-in');
    await press(); assert.deepEqual([seen.opened.length, seen.logins.length], [1, 1], 'signed in: no window, no sign-in');
    seen.signed = false;
    await signIn.press(ID, async () => 'nothing asked'); assert.ok(seen.opened.length === 2 && seen.opened[1].closed && seen.logins.length === 1, 'closed when the work did not sign in');
    seen.fail = 'declined'; let said = ''; await press().catch((err) => { said = err.message; });
    assert.ok(said === 'declined' && seen.opened[2].closed, 'closed when the sign-in fails, and the work is told');
    seen.fail = ''; await signIn.onPress(() => '', async () => 1)(); assert.equal(seen.opened.length, 3, 'work that asks no server opens none');
    return 'ok';
  }), 20000);

  test('sign in: the button of the elements\' status opens the window in its press (P-1388)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera']);
    return stubbed(async (signIn, seen) => {
      const ds = { id: 'prov-signin-ds', name: 'Hus', source: { cde: { connectorId: ID, projectId: 'p1', documentId: 'd1', versionIndex: 1 } } };
      const ctx = /** @type {any} */ ({ shell: { log: () => {}, activate: () => {} }, store: { set: () => {}, get: () => ({}) }, ui: { toast: { show: () => {} } } });
      seen.fail = 'stopped here'; const datasets = D.require('data/datasets'); const get = datasets.get; datasets.get = async (id) => (id === ds.id ? /** @type {any} */ (ds) : get(id));
      const box = D.require('ui/bearbeta/element-status').body(ctx, ds, [{ id: 1, guid: '0Prov00000000000000001', name: 'Vägg', typ: 'IfcWall', storey: '' }]); document.body.append(box.el);
      try {
        await signIn.prepare(ID); const button = /** @type {any} */ (box.el.querySelector('[data-element-status-load]')); assert.ok(button, 'the button is there');
        (button.querySelector('button') || button).click(); assert.equal(seen.opened.length, 1, 'in the press');
        const t0 = performance.now(); while (!box.el.querySelector('[data-element-status-error]')) { if (performance.now() - t0 > 10000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); }
        assert.ok(seen.logins[0] === seen.opened[0] && seen.opened[0].closed && box.el.textContent.includes('stopped here'), 'the sign-in had it, and it is closed after the failure');
      } finally { box.el.remove(); datasets.get = get; }
      return 'ok';
    });
  }, 20000);
})();
