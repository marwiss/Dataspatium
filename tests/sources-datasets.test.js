// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the line between sources and datasets: Inhämta's left column holds sources only, and what
 * is no source is Hantera's: Ny datamängd (ui/datasets/new-dataset), a menu beside Ny mapp whose forms make the dataset in the
 * folder chosen, also with an empty workspace, and Sparade hämtningar (ui/datasets/saved-fetches), a page beside Flöden and
 * Bibliotek. Inhämta's old links and the palette's commands open them there. Nothing is fetched and nothing is asked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const newDataset = D.require('ui/datasets/new-dataset');
  const savedFetches = D.require('ui/datasets/saved-fetches');
  const made = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const click = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
  /** The app in a box off screen, closed after `fn`. */
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      const menu = D.require('ui/menu').current(); if (menu) menu.close(false);
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }

  test('sources and datasets: the forms of Ny datamängd, their pages and the tier', async (assert) => {
    assert.deepEqual(newDataset.ITEMS.map((i) => i.id), ['newmodel', 'newplan', 'newdetailplan', 'newlayer', 'newtable']);
    assert.equal(newDataset.pageOf('newtable'), '__new:newtable');
    assert.equal(newDataset.idOfPage('__new:newtable'), 'newtable');
    assert.equal(newDataset.idOfPage('__new:nothing'), '', 'no such form');
    assert.equal(newDataset.idOfPage('__flows'), '');
    assert.equal(newDataset.idOfPage(null), '');
    const picked = [];
    const items = newDataset.menuItems((id) => picked.push(id));
    assert.deepEqual(items.map((i) => i.id), newDataset.shownItems().map((i) => i.id), 'the menu holds what the tier shows');
    items[items.length - 1].onSelect();
    assert.deepEqual(picked, ['newtable']);
    assert.ok(items.every((i) => i.label && i.icon), 'each with a name and a mark');
    return 'ok';
  });

  test('sources and datasets: a new table made under Ny datamängd lands in the folder of the dataset open', async (assert) => {
    const collect = await D.ensure(['field'], () => D.require('data/field-collect'));
    const holder = await collect.createEmpty('Mapphållare', 'a', { source: { kind: 'new', format: 'tabell', createdAt: new Date().toISOString() } });
    made.push(holder.id);
    await datasets.updateMeta(holder.id, { folder: 'Projekt/Ritningar' });
    await withApp(async (shell, root) => {
      await shell.activate('hantera');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === holder.id && d.folder === 'Projekt/Ritningar'), 5000, 'the holder in its folder');
      shell.store.set({ selectedId: holder.id, selectedIds: [] });
      await wait(50);
      const menu = await waitFor(() => root.querySelector('.dm-left [data-new-dataset]'), 5000, 'Ny datamängd');
      assert.equal(menu.getAttribute('label'), t('newdataset.button'));
      const bar = menu.closest('.dm-tree-toolbar');
      assert.ok(bar && bar.firstElementChild === menu && bar.querySelector('[data-tool="newfolder"]'), 'first in the toolbar, before Ny mapp');
      click(menu);
      click(await waitFor(() => document.querySelector('.dm-menu [data-menu-item="newtable"]'), 3000, 'the menu'));
      const center = root.querySelector('.dm-center');
      const form = await waitFor(() => center.querySelector('[data-newtable-form]'), 8000, 'the form in the workspace');
      const where = /** @type {HTMLElement} */ (form.querySelector('[data-new-folder]'));
      assert.equal(where.getAttribute('data-new-folder'), 'Projekt/Ritningar', 'it says where it lands');
      const field = (sel) => /** @type {any} */ (center.querySelector(sel));
      field('[data-newtable="name"]').value = 'Tabell i mappen'; field('[data-newtable="name"]').dispatchEvent(new Event('input'));
      field('[data-newtable="columns"]').value = 'plats'; field('[data-newtable="columns"]').dispatchEvent(new Event('input'));
      click(center.querySelector('[data-newtable-create]'));
      await waitFor(() => center.querySelector('[data-newtable-done]'), 8000, 'made');
      const meta = (await datasets.list()).find((m) => m.name === 'Tabell i mappen');
      made.push(meta.id);
      assert.equal(meta.folder, 'Projekt/Ritningar', 'in the folder');
      assert.equal(newDataset.idOfPage(shell.store.get().selectedId), 'newtable', 'the page is Hantera\'s');
    });
    return 'ok';
  }, 60000);

  test('sources and datasets: Sparade hämtningar is a page of Hantera, and the old links and commands open both there', async (assert) => {
    await withApp(async (shell, root) => {
      await shell.activate('hantera');
      const item = await waitFor(() => root.querySelector('.dm-left .dm-list-item[data-id="__saved"]'), 5000, 'Sparade hämtningar beside Flöden');
      assert.ok(item.textContent.includes(t('api.saved.title')));
      click(item);
      const center = root.querySelector('.dm-center');
      await waitFor(() => center.querySelector('[data-saved-table], [data-saved-empty]'), 5000, 'the page');
      assert.equal(center.querySelectorAll('[data-saved]').length, savedFetches.datasetsOf(shell.store.get().datasets).length, 'a row per dataset from an API or the bridge');
      // Inhämta's old link to the saved fetches.
      await shell.activate('inhamta');
      await shell.openRoute({ mode: 'inhamta', object: 'saved' });
      await waitFor(() => shell.store.get().mode === 'hantera' && shell.store.get().selectedId === '__saved', 5000, 'the link lands in Hantera');
      assert.equal(location.hash, '#/hantera', 'the address says Hantera');
      // The palette: a form keeps its command, now Hantera's.
      await shell.activate('inhamta');
      const cmds = await shell.palette.collect();
      const cmd = cmds.find((c) => c.id === 'newdataset:newlayer');
      assert.ok(cmd && cmd.label === t('import.sources.newlayer'), 'the command of a form');
      assert.ok(cmds.some((c) => c.id === 'hantera:saved'), 'and of the saved fetches');
      cmd.run();
      await waitFor(() => root.querySelector('.dm-center [data-newlayer-form]'), 8000, 'the form from the palette');
      assert.equal(shell.store.get().mode, 'hantera');
      // Inhämta's own open hands a form over to Hantera too.
      await shell.activate('inhamta');
      assert.ok(shell.modes.get('inhamta').openSource('newdetailplan'), 'Inhämta hands it on');
      await waitFor(() => root.querySelector('.dm-center [data-newdetailplan-form]'), 8000, 'Ny detaljplan in Hantera');
    });
    return 'ok';
  }, 60000);

  test('sources and datasets: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of made) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  }, 30000);
})();
