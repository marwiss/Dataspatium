// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tabs R and Python in Analysera with a table: every button of the tab and the side panels pressed once, with the engine started
 * and code that draws a plot in the editor (P-872; tests/walk.js says what a fault is). Python only with ?python=1, which fetches it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { waitFor } = D.require('tests/person');
  const { V, begin, walk, end } = D.require('tests/walk');
  const { t } = D.require('ui/i18n');
  const real = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
  /** Left alone: what prints or takes the whole screen; to start the engine anew is pressed here. */
  const LEAVE = /ege[nt] fönster|helskärm|skriv ut|exempel/i;
  const CODE = { r: 'plot(1:3)', python: 'print(1 + 1)' };
  for (const lang of ['r', 'python']) {
    test(`every button: analysera, ${lang}`, async (assert) => {
      if (lang === 'python' && !real) return 'skipped: needs ?python=1';
      await begin();
      if (lang === 'python') V.allow.add('components');
      const bridge = D.require(lang === 'r' ? 'data/r-bridge' : 'data/python-bridge').bridge;
      const prepare = async () => {
        if (!bridge.ready || bridge.state === 'idle') bridge.start().catch(() => {});
        await waitFor(() => bridge.state === 'ready' || bridge.state === 'error', 120000, 'the engine ready');
        const editor = V.p.root.querySelector('.dm-center dm-code');
        if (editor && !String(editor.value || '').trim()) editor.value = CODE[lang];
      };
      const got = await walk('analysera', 'table', { only: t('analysera.tabs.' + lang), prepare, leave: LEAVE });
      assert.deepEqual(got.faults, [], 'faults');
      assert.equal(bridge.state, 'ready', 'the engine is there after the walk');
      return `${got.pressed} presses`;
    }, 400000);
  }
  test('every button in R and Python: cleanup', end, 60000);
})();
