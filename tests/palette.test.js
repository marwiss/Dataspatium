// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the command palette: scoring, built-in and mode commands, filtering and running from the shell. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const paletteMod = D.require('ui/command-palette');
  function waitFor(fn, ms, what) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      (function tick() { let v; try { v = fn(); } catch (_e) { v = null; } if (v) return resolve(v); if (performance.now() - t0 > ms) return reject(new Error('timeout: ' + what)); setTimeout(tick, 50); })();
    });
  }

  test('palette: scoring prefers prefixes, then word starts, then substrings and keywords', (assert) => {
    const s = paletteMod.score;
    assert.ok(s({ label: 'Hantera' }, 'han') > s({ label: 'Gå till Hantera' }, 'han'), 'prefix beats word start');
    assert.ok(s({ label: 'Gå till Hantera' }, 'han') > s({ label: 'Behandla' }, 'han'), 'word start beats substring');
    assert.ok(s({ label: 'Behandla' }, 'han') > s({ label: 'Diagram', keywords: ['hantering'] }, 'han'), 'substring beats keyword');
    assert.equal(s({ label: 'Exportera' }, 'xyz'), 0);
    assert.ok(s({ label: 'Gå till Visualisera' }, 'gå vis') > 0, 'several words all have to match');
    assert.equal(s({ label: 'Gå till Visualisera' }, 'gå xyz'), 0);
    assert.equal(s({ label: 'Allt' }, ''), 1, 'empty query matches everything');
  });

  test('palette: says how many more there are, keeps the chosen one when commands come in, and opens once', async (assert) => {
    let list = Array.from({ length: 45 }, (_x, i) => ({ id: 'c' + i, label: 'Kommando ' + i, run: () => {} }));
    const p = D.require('ui/command-palette').create({ log: () => {} });
    p.register(() => list);
    try {
      await Promise.all([p.open(), p.open()]);
      assert.equal(document.querySelectorAll('dialog.dm-palette').length, 1, 'two quick presses open one');
      const dlg = /** @type {HTMLElement} */ (document.querySelector('dialog.dm-palette'));
      const rest = p.current().length;
      assert.equal(/** @type {HTMLElement} */ (dlg.querySelector('[data-palette-more]')).dataset.paletteMore, String(45 - rest));
      const input = /** @type {HTMLInputElement} */ (dlg.querySelector('input'));
      for (let i = 0; i < 3; i++) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      const at = () => (/** @type {HTMLElement} */ (dlg.querySelector('[aria-selected="true"]')).textContent || '').trim();
      const was = at();
      list = [{ id: 'new', label: 'Nytt', run: () => {} }].concat(list);
      await p.refresh();
      assert.equal(at(), was, 'the same command is chosen'); assert.ok(p.current().some((c) => c.id === 'new'), 'the new one is listed');
      input.value = 'Kommando 44'; input.dispatchEvent(new Event('input'));
      assert.ok(!dlg.querySelector('[data-palette-more]'), 'nothing more when all are shown');
      return 'ok';
    } finally { p.close(); }
  });

  test('palette: lists modes, datasets, operations, charts and dashboards; filters and runs commands', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      assert.ok(shell.palette && typeof shell.palette.open === 'function', 'palette on the shell');
      const file = new File(['kommun;befolkning\nStockholm;984748\nGöteborg;596841\n'], 'palette.csv', { type: 'text/csv' });
      meta = await shell.ctx.services.importer.run(file, {}, null, 'Palettest');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      const cmds = await shell.palette.collect();
      const ids = cmds.map((c) => c.id);
      assert.ok(ids.includes('mode:hantera') && ids.includes('dataset:' + meta.id), 'modes and datasets: ' + ids.slice(0, 12).join(','));
      assert.ok(ids.includes('op:pseudonymize') && ids.includes('op:trim'), 'operations for the selected dataset');
      assert.ok(ids.includes('viz:new') && ids.includes('dash:new') && ids.includes('export:data') && ids.includes('workspace'), 'mode commands');

      await shell.palette.open();
      await waitFor(() => document.querySelector('dialog.dm-palette'), 2000, 'palette dialog');
      const input = /** @type {HTMLInputElement} */ (document.querySelector('dialog.dm-palette .dm-palette-input'));
      input.value = 'gå till hantera';
      input.dispatchEvent(new Event('input'));
      await waitFor(() => shell.palette.current()[0] && shell.palette.current()[0].id === 'mode:hantera', 2000, 'filtered to Hantera');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await waitFor(() => shell.store.get().mode === 'hantera', 3000, 'mode switched');
      assert.ok(!shell.palette.isOpen(), 'closed after running');

      shell.onKey(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
      await waitFor(() => shell.palette.isOpen(), 2000, 'opened with Ctrl+K');
      const first = shell.palette.current()[0];
      assert.equal(first && first.id, 'mode:hantera', 'the last command comes first: ' + (first && first.id));
      shell.palette.close();
      assert.ok(!document.querySelector('dialog.dm-palette'), 'dialog removed');

      shell.store.set({ selectedId: null });
      const dsCmd = (await shell.palette.collect()).find((c) => c.id === 'dataset:' + meta.id);
      await dsCmd.run();
      assert.equal(shell.store.get().selectedId, meta.id, 'dataset command selects the dataset');

      // The log from the palette: the newest line in view, and emptied from its head.
      await cmds.find((c) => c.id === 'log').run();
      assert.equal(shell.el.getAttribute('data-drawer'), 'open');
      for (let i = 0; i < 40; i++) shell.log('rad ' + i);
      assert.ok(shell.logList.scrollTop + shell.logList.clientHeight >= shell.logList.scrollHeight - 2, 'at the newest');
      shell.logList.scrollTop = 0; shell.log('en till');
      assert.equal(shell.logList.scrollTop, 0, 'who reads further up stays there');
      root.querySelector('[data-log-clear] button').click();
      assert.equal(shell.logList.children.length, 0); shell.toggle('drawer');

      // A console asked for by name opens, also from another mode where the dataset's own tool would open.
      await cmds.find((c) => c.id === 'analysera:sql').run();
      await waitFor(() => root.querySelector('dm-code[language="sql"]'), 5000, 'the SQL console');
      shell.activate('hantera');

      // What cannot be used now is listed with the reason, after what can, and does not run (P-915).
      const t = D.require('ui/i18n').t; let ran = 0;
      const wall = cmds.find((c) => c.id === 'model-tool:wall');
      assert.equal(wall && wall.off, t('palette.off.model'), 'a table has no walls to draw');
      shell.store.set({ selectedId: null });
      const none = await shell.palette.collect(); const offOf = (id) => (none.find((c) => c.id === id) || {}).off;
      assert.deepEqual(['op:trim', 'export:data', 'viz:new', 'model-tool:wall'].map(offOf), [t('palette.off.dataset'), t('palette.off.dataset'), t('palette.off.dataset'), t('palette.off.model')]);
      const first2 = none.findIndex((c) => c.off); assert.ok(first2 > 0 && none.slice(first2).every((c) => c.off), 'the usable first');
      assert.equal(new Set(none.map((c) => c.id)).size, none.length, 'each once');
      const drop = shell.palette.register(() => [{ id: 'prov:av', label: 'Zebraprov av', off: 'Saknar en zebra.', run: () => { ran++; } }, { id: 'prov:pa', label: 'Zebraprov på', run: () => {} }]);
      try {
        await shell.palette.open();
        const box = /** @type {HTMLInputElement} */ (await waitFor(() => document.querySelector('dialog.dm-palette .dm-palette-input'), 2000, 'the palette'));
        box.value = 'zebraprov'; box.dispatchEvent(new Event('input'));
        assert.deepEqual(shell.palette.current().map((c) => c.id), ['prov:pa', 'prov:av']);
        const row = /** @type {HTMLElement} */ (document.querySelector('dialog.dm-palette [data-palette-off="prov:av"]'));
        assert.ok(row.getAttribute('aria-disabled') === 'true' && row.textContent.includes('Saknar en zebra.'), row.outerHTML);
        row.click();
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        assert.ok(ran === 0 && shell.palette.isOpen(), 'neither pressed nor with Enter');
      } finally { drop(); shell.palette.close(); }
      // A command that fails says so on the page, not only in the log.
      await shell.palette.run({ id: 'prov:fel', label: 'Zebraprov fel', run: () => { throw new Error('Zebran sprang iväg.'); } });
      await waitFor(() => Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes('Zebran sprang iväg.')), 3000, 'the error on the page');
      return ids.length + ' commands';
    } finally {
      if (meta) await D.require('data/datasets').remove(meta.id);
      root.remove();
    }
  }, 60000);
})();
