// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the shared glossary (2.34): presets/i18n-shared.json is embedded, lists the app's languages, and every value is what the app's own
 * translation says, so Dataregium can compare its files against it. Also the deep link that hands a server to Inhämta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');

  test('glossary: the shared glossary is embedded, complete in every language, and equal to the translations', async (assert) => {
    const data = JSON.parse(await D.assets.loadText('presets/i18n-shared.json'));
    assert.deepEqual(data.languages, ['sv', 'en', 'de']);
    // The dictionaries are loaded on demand; the comparison needs them all, whatever ran before this test.
    for (const code of data.languages) assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
    const keys = Object.keys(data.keys);
    assert.ok(keys.length >= 40, 'keys: ' + keys.length);
    assert.ok(keys.includes('issues.title') && keys.includes('opencde.signin') && keys.includes('cdelog.title'));
    let checked = 0;
    for (const key of keys) {
      for (const lang of data.languages) {
        const expected = i18n.tIn(lang, key);
        assert.equal(data.keys[key][lang], expected, `${lang}:${key}`);
        checked++;
      }
    }
    return `${checked} values`;
  });

  test('glossary: the deep link #/inhamta/opencde?server=… lands in the store for Inhämta to open the form with the server', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search + '#/inhamta/' + encodeURIComponent('opencde?server=https://cde.example.org'));
      const shell = await D.require('app').start(root);
      // The route is consumed on start: the source's form opens in the workspace (F126 a) with the server filled in.
      const t0 = performance.now();
      let input = null;
      while (performance.now() - t0 < 8000) {
        input = Array.from(root.querySelectorAll('.dm-center [data-source-form="opencde"] dm-input')).find((x) => String(/** @type {any} */ (x).value || '').includes('cde.example.org'));
        if (input) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(input, 'the OpenCDE form with the server address filled in');
      assert.ok(!document.querySelector('dialog[open]'), 'in the workspace, not a dialog');
      assert.equal(shell.store.get().pendingSource, null, 'consumed once');
      // Project, document and version travel with the link; with Inhämta inactive nothing consumes them, so they can be read.
      shell.activate('hantera');
      await shell.openRoute({ mode: 'inhamta', object: 'opencde?server=https://cde.example.org/&project=p1&document=d1&version=2' });
      const p = shell.store.get().pendingSource;
      assert.ok(p && p.projectId === 'p1' && p.documentId === 'd1' && p.versionIndex === 2 && p.baseUrl === 'https://cde.example.org/', 'project, document and version travel: ' + JSON.stringify(p));
      // The address as the server writes it, each value encoded by itself, and the same encoded once more as a whole (P-3237).
      const given = { server: 'https://cde.example.org/a%26b', project: 'p&1 + 2', document: 'd/1', version: '2' }; const written = 'opencde?' + new URLSearchParams(given);
      for (const hash of [written, encodeURIComponent(written)]) {
        history.replaceState(null, '', location.pathname + location.search + '#/inhamta/' + hash); await shell.openRoute(shell.parseRoute()); const q = shell.store.get().pendingSource;
        assert.deepEqual([q && q.baseUrl, q && q.projectId, q && q.documentId, q && q.versionIndex], [given.server, given.project, given.document, 2], hash);
      }
      await shell.openRoute({ mode: 'inhamta', object: 'opencde?server=https://cde.example.org/&project=p1&document=d1&version=x2' }); assert.equal(shell.store.get().pendingSource.versionIndex, 'x2', 'a version that is no number is not taken for none');
      shell.store.set({ pendingSource: null });
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
    return 'ok';
  }, 30000);
})();
