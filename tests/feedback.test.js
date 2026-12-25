// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const see = (/** @type {string} */ sel) => /** @type {any} */ (document.querySelector('dialog[open] ' + sel));
  async function waitFor(/** @type {() => any} */ fn, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('feedback: the address of the form holds the kind, the version, the browser and what was written, and nothing else (P-2724)', (assert) => {
    const f = D.require('ui/help/feedback');
    const agents = {
      'Edge 143': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
      'Chrome 143': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
      'Firefox 146': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
      'Safari 26': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
      '': 'something else',
    };
    for (const [name, agent] of Object.entries(agents)) assert.equal(f.browserOf(agent), name);
    const said = { kind: 'wish', description: 'Å & ö?\nTvå rader #1', version: '0.2.0, Firefox 146' };
    const { url, whole } = f.linkOf(said); const u = new URL(url);
    assert.ok(whole && u.origin + u.pathname === 'https://github.com/marwiss/Dataspatium/issues/new' && !u.hash, url);
    assert.deepEqual(Object.fromEntries(u.searchParams), { template: 'feedback.yml', kind: 'Wish / Önskemål', version: said.version, description: said.description });
    assert.equal(f.textOf(said), 'Wish / Önskemål\n0.2.0, Firefox 146\n\nÅ & ö?\nTvå rader #1');
    const long = f.linkOf(Object.assign({}, said, { description: 'å'.repeat(3000) }));
    assert.ok(!long.whole && long.url.length < f.LONGEST && !new URL(long.url).searchParams.has('description'), 'too long for an address: left out');
  });

  test('feedback: the whole text is shown before the person opens the form, and nothing opens or is fetched before that (P-2724)', async (assert) => {
    const f = D.require('ui/help/feedback'); const files = D.require('platform/files');
    const real = { to: f.browse.to, copy: files.copyText }; const went = /** @type {string[]} */ ([]); const copied = /** @type {string[]} */ ([]);
    f.browse.to = (/** @type {string} */ url) => { went.push(url); }; files.copyText = async (/** @type {string} */ text) => { copied.push(text); };
    const press = (/** @type {string} */ sel) => /** @type {any} */ (see(sel).querySelector('button') || see(sel)).click();
    const write = (/** @type {string} */ sel, /** @type {string} */ text) => { const el = see(sel); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
    let done;
    try {
      done = f.open();
      await waitFor(() => see('[data-feedback-all]'), 'the dialog');
      press('[data-feedback-open]'); press('[data-feedback-copy]');
      assert.ok(!went.length && !copied.length && see('[data-feedback-error]').textContent, 'nothing written, nothing opened');
      write('[data-feedback-description]', 'Kartan blev tom');
      const text = `Fault / Fel\n${f.versionLine()}\n\nKartan blev tom`;
      assert.equal(see('[data-feedback-all]').textContent, text, 'what goes along, all of it');
      assert.ok(!see('[data-feedback-error]').textContent && !went.length, 'still nothing opened');
      write('[data-feedback-description]', 'Ring mig på 070-123 45 67 eller namn@exempel.se');
      await waitFor(() => see('[data-feedback-personal]').textContent, 'the warning of personal data');
      write('[data-feedback-description]', 'Kartan blev tom');
      await waitFor(() => !see('[data-feedback-personal]').textContent, 'the warning gone');
      press('[data-feedback-copy]'); await waitFor(() => copied.length, 'the copy');
      assert.deepEqual([copied, went], [[text], []], 'copied without opening anything');
      press('[data-feedback-open]');
      assert.deepEqual(went, [f.linkOf({ kind: 'fault', description: 'Kartan blev tom', version: f.versionLine() }).url]);
      write('[data-feedback-description]', 'x'.repeat(8000)); press('[data-feedback-open]');
      await waitFor(() => copied.length === 2, 'the long text copied');
      assert.ok(copied[1].endsWith('x'.repeat(8000)) && !went[1].includes('xxx'), 'a long text goes by the clipboard');
      // The tab that opens learns nothing of this one.
      const anchor = Object.getPrototypeOf(document.createElement('a')); const links = /** @type {any[]} */ ([]);
      anchor.click = function () { links.push([this.target, this.rel, this.href]); };
      try { real.to('https://example.invalid/'); } finally { delete anchor.click; }
      assert.deepEqual(links, [['_blank', 'noopener noreferrer', 'https://example.invalid/']]);
    } finally {
      f.browse.to = real.to; files.copyText = real.copy;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (done) await done;
    }
  }, 20000);
})();
