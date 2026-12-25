// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Tabell for a federated model (B-199, PLAN 17 h): no Fil without links; with a link Fil offers both files, the linked
 * model's rows are shown read-only, a row of it marked chooses its element in the 3D view, and the floating table follows to that file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const tab = (root, label) => /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => x.textContent.trim() === label));

  test('federation in Tabell: Fil with the model and its link, the link\'s rows read-only, a row of it marks its element (B-199)', async (assert) => {
    const datasets = D.require('data/datasets');
    const fixtures = D.require('tests/fixtures/ifc');
    const imports = D.require('io/import');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      // The host with two walls a storey, the one linked with three (Vägg 1.3 only there).
      const host = await imports.run(new File([fixtures.ifcText({ walls: 2, name: 'ark.ifc' })], 'ark.ifc'), { format: 'model' }, null, 'Fedtab A');
      made.push(host.id);
      const link = await imports.run(new File([fixtures.ifcText({ walls: 3, name: 'k.ifc' })], 'k.ifc'), { format: 'model' }, null, 'Fedtab K');
      made.push(link.id);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: host.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      // Without links: the table as before, no Fil.
      tab(root, t('bearbeta.tab.table')).click();
      const own = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center dm-table'), 10000, 'the table'));
      assert.ok(!root.querySelector('[data-table-file]'), 'no Fil without links');
      assert.ok(own.editable, 'the model\'s own table is editable');
      // Linked: the 3D view draws both, and Tabell offers both files.
      await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [link.id]));
      tab(root, t('bearbeta.tab.model')).click();
      await waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas'); return c && c.getAttribute('data-model-links') === '1'; }, 60000, 'the model drawn with its link');
      tab(root, t('bearbeta.tab.table')).click();
      const sel = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-right [data-table-file]'), 10000, 'Fil'));
      assert.deepEqual(sel.options.map((o) => o.value), [host.id, link.id], 'the model first, then its link');
      assert.equal(sel.value, host.id, 'the model\'s own rows first');
      const count = async (id) => { const r = await (await datasets.ensureOpen(id)).engine.exec('select count(*) from data'); return Number(r[0].values[0][0]); };
      const [hostRows, linkRows] = [await count(host.id), await count(link.id)];
      assert.ok(linkRows > hostRows, 'the link has more rows');
      sel.value = link.id;
      sel.dispatchEvent(new Event('change'));
      const linked = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center dm-table[data-table-linked]'), 10000, 'the link\'s rows'));
      assert.ok(!linked.editable, 'a linked model\'s rows are only read');
      const badge = /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-head dm-badge'));
      await waitFor(() => badge.textContent === t('common.rows', { n: D.require('ui/i18n').formatNumber(linkRows) }), 5000, 'the link\'s row count');
      assert.ok(!root.querySelector('.dm-center [data-course="actions"]'), 'no Åtgärder for the link\'s rows');
      // A row of the link marked: its element chosen in the 3D view, read-only in the inspector.
      const row = /** @type {HTMLElement} */ (await waitFor(() => Array.from(linked.querySelectorAll('[role="row"]')).find((r) => /Vägg 1\.3/.test(r.textContent || '')), 8000, 'the row of Vägg 1.3'));
      row.click();
      tab(root, t('bearbeta.tab.model')).click();
      const note = await waitFor(() => root.querySelector('.dm-right [data-model-linked-element="1"]'), 15000, 'the linked element in the inspector');
      assert.ok(/Fedtab K/.test(note.textContent || ''), 'named by its file');
      assert.ok(/Vägg 1\.3/.test(root.querySelector('.dm-right').textContent || ''), 'the wall of the row');
      // The table over the view (Lossa) follows to the file of the element chosen.
      const lossa = /** @type {any} */ (await waitFor(() => root.querySelector('[data-table-loose]'), 8000, 'Lossa'));
      lossa.querySelector('button').click();
      const panel = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-table-floating]'), 5000, 'the floating table'));
      const looseSel = /** @type {any} */ (await waitFor(() => panel.querySelector('[data-table-file]'), 5000, 'Fil over the view'));
      assert.equal(looseSel.value, link.id, 'Fil on the element\'s file');
      assert.ok(panel.querySelector('dm-table[data-table-linked]'), 'the link\'s rows');
      // The model chosen again: its own rows, editable.
      looseSel.value = host.id;
      looseSel.dispatchEvent(new Event('change'));
      const back = /** @type {any} */ (await waitFor(() => { const x = panel.querySelector('dm-table'); return x && !x.hasAttribute('data-table-linked') ? x : null; }, 5000, 'the model\'s rows'));
      assert.ok(back.editable, 'editable again');
      /** @type {any} */ (Array.from(panel.querySelectorAll('.dm-floating-head dm-button')).pop()).querySelector('button').click();
      return 'ok';
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 180000);
})();
