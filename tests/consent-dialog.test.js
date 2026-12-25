// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the question about reaching the internet (ui/consent-dialog, F692 a, P-2404): plain words, with who gets what in sight. Nothing is fetched. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const consent = D.require('platform/consent');
  const dialog = D.require('ui/consent-dialog');
  const { t, has } = D.require('ui/i18n');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { for (const until = performance.now() + 5000; ;) { const v = fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + label); await wait(30); } }

  /** Ask, look at the open question with `look`, and answer with the button at `answer` (0 no, 1 yes, null: Escape). */
  async function asked(purpose, info, look, answer = 0) {
    /** @type {string[]} */ const log = [];
    const done = dialog.ask({ log: (/** @type {string} */ m) => log.push(m) }, purpose, info);
    const body = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-consent-question]'), 'the question'));
    const dlg = /** @type {HTMLDialogElement} */ (body.closest('dialog'));
    try { await look(body, dlg); } finally {
      if (answer === null) dlg.dispatchEvent(new Event('cancel', { cancelable: true }));
      else { const label = t(answer ? 'consent.allow' : 'consent.deny'); const b = Array.from(dlg.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label); /** @type {HTMLElement} */ (/** @type {Element} */ (b).querySelector('button')).click(); }
    }
    return { answer: await done, log };
  }
  /** The text in sight: without what is folded under Detaljer. */
  const inSight = (/** @type {HTMLElement} */ body) => { const copy = /** @type {HTMLElement} */ (body.cloneNode(true)); for (const el of Array.from(copy.querySelectorAll('.dm-collapsible-body'))) el.remove(); return copy.textContent || ''; };

  test('the internet question: every purpose says in plain words what is wanted, who gets it and what is sent, and what a kept yes covers', async (assert) => {
    for (const p of consent.PURPOSES) {
      assert.ok(has('consent.lead.' + p) && has('consent.sends.' + p), p + ': its own words');
      const w = dialog.words(p, { host: 'tjanst.example.invalid' });
      assert.equal(w.service, 'tjanst.example.invalid', p + ': a host that is not known stands as it is');
      assert.ok(w.scope.includes(t('consent.purpose.' + p)) && w.scope.includes(t('consent.change.hint')), p + ': what the answer covers, and where it is changed');
      assert.ok(w.details.some((d) => d.value === 'tjanst.example.invalid') && w.details.some((d) => d.value.includes(t('consent.purpose.' + p + '.body'))), p + ': the address and the purpose under Detaljer');
      const one = dialog.words(p, { host: 'tjanst.example.invalid', perHost: true });
      assert.equal(one.scope, t('consent.perhost', { host: 'tjanst.example.invalid' }), p + ': per host, only that host');
    }
    assert.equal(dialog.words('api', { host: 'x.example.invalid', perHost: true, sends: 'plan' }).sends, t('consent.sends.api.plan'), 'a plan that is sent is said to be');
    return consent.PURPOSES.length + ' purposes';
  });

  test('the internet question: only a host the app knows has a name; no label, look-alike or port borrows one', async (assert) => {
    assert.equal(dialog.serviceOf('cdn.jsdelivr.net'), 'jsDelivr');
    assert.equal(dialog.serviceOf('API.Boverket.se'), 'Boverket');
    for (const host of ['cdn.jsdelivr.net.example.invalid', 'boverket.se.example.invalid', 'xboverket.se', 'tile.openstreetmap.org:8443', 'notapi.github.com']) assert.equal(dialog.serviceOf(host), host, host);
    assert.equal(dialog.serviceOf('127.0.0.1:8765'), t('consent.service.local'));
    const w = dialog.words('components', { host: 'evil.example.invalid', label: 'Python från jsDelivr', size: 20e6 });
    assert.ok(w.service === 'evil.example.invalid' && !w.lead.includes('jsDelivr'), 'a label never names the service');
    const many = dialog.words('basemaps', { host: 'a.example.invalid, tile.openstreetmap.org', hosts: ['a.example.invalid', 'tile.openstreetmap.org'], perHost: true });
    assert.equal(many.service, 'a.example.invalid, tile.openstreetmap.org', 'asked per host, the hosts themselves are in sight');
    return 'ok';
  });

  test('the internet question: a component is an add-on with its size, the service and what is sent in sight, and the address folded under Detaljer', async (assert) => {
    const info = { host: 'cdn.jsdelivr.net', label: 'Python (Pyodide 0.0.0)', size: 20 * 1000 * 1000 };
    const yes = await asked('components', info, async (body) => {
      const seen = inSight(body);
      assert.ok(seen.includes(t('consent.sends.components')) && seen.includes('jsDelivr') && seen.includes(D.require('ui/i18n').formatBytes(info.size)), 'in sight: ' + seen);
      assert.ok(!seen.includes('cdn.jsdelivr.net') && !seen.includes('Pyodide'), 'no address and no technical name in sight');
      const more = /** @type {any} */ (body.querySelector('[data-consent-details]'));
      assert.ok(more && !more.open, 'Detaljer is folded');
      more.querySelector('summary').click(); await wait(30);
      assert.ok(more.open && more.textContent.includes('cdn.jsdelivr.net') && more.textContent.includes('Pyodide'), 'and has them');
    }, 1);
    assert.deepEqual(yes.answer, { allow: true, remember: true });
    assert.ok(yes.log.length === 1 && yes.log[0].includes('cdn.jsdelivr.net'), 'the log has the address');
    const no = await asked('python', { host: 'data.example.invalid', perHost: true, label: 'https://data.example.invalid/x' }, (body) => {
      const seen = inSight(body);
      assert.ok(seen.includes('data.example.invalid') && seen.includes(t('consent.sends.python')) && body.querySelector('[data-consent-perhost]'), 'per host: ' + seen);
    }, 0);
    assert.deepEqual(no.answer, { allow: false, remember: true });
    const shut = await asked('api', { host: '<b>x</b>.example.invalid' }, (body) => assert.ok(!body.querySelector('b') && body.textContent.includes('<b>x</b>'), 'a host is text'), null);
    assert.deepEqual(shut.answer, { allow: false, remember: false }, 'closed without an answer: refused, and nothing kept');
    return 'ok';
  });
})();
