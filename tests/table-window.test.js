// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the loosened table in a browser window of its own (ui/bearbeta/table-window, P-243); a frame stands for the window. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('table window: the loosened table moves to a window of its own in step with the view, follows the dataset, and a blocked window leaves it in the panel (P-243)', async (assert) => {
    await D.ensure(['bearbeta'], () => null);
    const tableWindow = D.require('ui/bearbeta/table-window');
    const places = (name, dx) => datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [[name + ' 1', 17.1 + dx, 60.1], [name + ' 2', 17.4 + dx, 60.0]] });
    const a = await places('Fönster A', 0); const b = await places('Fönster B', 1);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(frame);
    const openWindow = tableWindow.tuning.open;
    const page = () => frame.contentDocument;
    const rowOf = (text) => Array.from(page().querySelectorAll('dm-table .dm-table-body [role="row"]')).find((r) => r.textContent.includes(text));
    const lossa = async () => { const el = await waitFor(() => root.querySelector('[data-table-loose]'), 20000, 'Lossa'); /** @type {any} */ (el).querySelector('button').click(); return waitFor(() => document.querySelector('[data-table-floating] [data-table-window-open] button'), 5000, 'Eget fönster in the panel'); };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === b.id), 5000, 'the datasets in the store');
      shell.store.set({ selectedId: a.id });
      await shell.activate('bearbeta');
      // A browser that lets no window through: said, and the table stays.
      tableWindow.tuning.open = () => null;
      let own = /** @type {any} */ (await lossa());
      own.click();
      await waitFor(() => Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes(t('bearbeta.loose.window.blocked'))), 3000, 'the reason');
      assert.ok(document.querySelector('[data-table-floating] dm-table'), 'the table still in the panel');
      // Let through: the panel gives way to the window, in the page's own look.
      tableWindow.tuning.open = () => frame.contentWindow;
      own.click();
      await waitFor(() => page().querySelector('[data-table-window]') && rowOf('Fönster A 1'), 8000, 'the rows in the window');
      assert.ok(!document.querySelector('[data-table-floating]'), 'the panel is gone');
      assert.equal(page().title, t('bearbeta.loose.title', { name: 'Fönster A' }));
      assert.equal(page().documentElement.lang, document.documentElement.lang);
      assert.ok(page().querySelectorAll('link[rel="stylesheet"]').length >= 3, 'the style sheets');
      const themed = document.documentElement.getAttribute('data-theme');
      document.documentElement.setAttribute('data-theme', 'dark');
      await waitFor(() => page().documentElement.getAttribute('data-theme') === 'dark', 2000, 'the theme follows');
      if (themed === null) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', themed);
      // The filter in the window narrows its rows.
      const search = /** @type {any} */ (page().querySelector('[data-table-search]'));
      search.value = '"A 2"'; search.control.dispatchEvent(new Event('input', { bubbles: true }));
      await waitFor(() => rowOf('Fönster A 2') && !rowOf('Fönster A 1'), 5000, 'the row found');
      // An edit there is the dataset's own.
      const table = /** @type {any} */ (page().querySelector('dm-table'));
      table.dispatchEvent(new CustomEvent('dm-cell-commit', { detail: { rowIndex: 0, colIndex: 0, column: table.columns[0], value: 'Fönster A 2 ny', original: 'Fönster A 2' } }));
      await waitFor(async () => (await datasets.query(a.id)).some((r) => r[0] === 'Fönster A 2 ny'), 5000, 'the edit in the dataset');
      // Drawn again when its page is loaded anew.
      page().body.replaceChildren(); frame.contentWindow.dispatchEvent(new Event('pagehide'));
      await waitFor(() => page().querySelector('[data-table-window] dm-table'), 3000, 'drawn again');
      // The next dataset: the window follows.
      shell.store.set({ selectedId: b.id });
      await waitFor(() => rowOf('Fönster B 1') && !rowOf('Fönster A'), 20000, 'the next dataset in the window');
      assert.equal(page().title, t('bearbeta.loose.title', { name: 'Fönster B' }));
      // Closed: Lossa again, and the table as a tab.
      const drawn = page().querySelector('[data-table-window]');
      frame.remove();
      // (Lossa stands in the view's menu all the time, so the window's going is what is waited for.)
      await waitFor(() => !drawn.isConnected, 5000, 'the window known to be closed');
      // Leaving Bearbeta takes the panel away.
      await lossa();
      await shell.activate('hantera');
      await waitFor(() => !document.querySelector('[data-table-floating]'), 5000, 'gone with Bearbeta');
      return 'ok';
    } finally {
      tableWindow.tuning.open = openWindow;
      for (const el of Array.from(document.querySelectorAll('[data-table-floating]'))) el.remove();
      frame.remove(); root.remove();
      history.replaceState(null, '', location.pathname + location.search);
      await datasets.remove(a.id); await datasets.remove(b.id);
    }
  }, 90000);
})();
