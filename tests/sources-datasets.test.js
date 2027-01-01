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
    assert.deepEqual(newDataset.ITEMS.map((i) => i.id), ['newmodel', 'newsite', 'newplan', 'newdetailplan', 'newgermanplan', 'newlayer', 'newtable']);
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

  test('sources and datasets: Inhämta shows the way to the forms of Ny datamängd, whose button in Hantera has its name written out (P-897)', async (assert) => {
    await withApp(async (shell, root) => {
      await shell.activate('inhamta');
      const row = await waitFor(() => root.querySelector('.dm-left [data-new-form="newmodel"]'), 5000, 'Ny byggnadsmodell in the tree');
      assert.ok(row.textContent.includes(t('import.sources.newmodel')) && !root.querySelector('.dm-left [data-source="newmodel"]'), 'named, and no source');
      click(row);
      const form = await waitFor(() => root.querySelector('.dm-center [data-newmodel-form]'), 10000, 'the same form, at once');
      assert.equal(shell.store.get().mode, 'hantera'); assert.ok(form);
      const btn = await waitFor(() => root.querySelector('.dm-left [data-new-dataset]'), 5000, 'Ny datamängd');
      // In a narrow window the panel is a sheet, shut until its button is pressed.
      if (!btn.getBoundingClientRect().width) click(root.querySelector('[data-panel-toggle="left"] button'));
      await waitFor(() => { const b = root.querySelector('.dm-left [data-new-dataset]'); return !!b && b.getBoundingClientRect().width > 0; }, 3000, 'laid out'); await wait(100);
      const now = /** @type {HTMLElement} */ (root.querySelector('.dm-left [data-new-dataset]'));
      assert.ok(!now.hasAttribute('icon-only') && now.textContent.includes(t('newdataset.button')) && now.getBoundingClientRect().width > 60, 'its name is written out: ' + Math.round(now.getBoundingClientRect().width));
      const bar = /** @type {HTMLElement} */ (now.closest('.dm-tree-toolbar'));
      assert.ok(bar.scrollWidth <= bar.clientWidth + 1, 'and the toolbar keeps to its line');
      // The palette, by the words a person has for it.
      const cmds = await waitFor(async () => { const list = await shell.palette.collect(); return list.some((c) => c.id === 'newdataset:newmodel') ? list : null; }, 8000, 'the command');
      for (const q of ['ny byggnadsmodell', 'ny modell', 'rita hus']) {
        const best = cmds.map((c) => ({ id: c.id, s: shell.palette.score(c, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.id);
        if (D.require('ui/i18n').locale().startsWith('sv')) assert.ok(best.includes('newdataset:newmodel'), q + ': ' + best.join(', '));
      }
    });
    return 'ok';
  }, 60000);

  test('menu: a toolbar\'s button marked data-compact="last" keeps its name until not even the first tool fits beside it (P-897)', async (assert) => {
    const menuMod = D.require('ui/menu'); const { h } = D.require('ui/base'); const basic = D.require('ui/basic');
    const lead = /** @type {any} */ (h('dm-menu-button', { label: t('newdataset.button'), icon: 'plus', size: 'sm', 'data-compact': 'last' })); lead.items = [];
    const more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': true, size: 'sm', hidden: true }));
    const tools = ['pencil', 'copy', 'trash-2'].map((icon) => basic.button({ label: icon, icon, size: 'sm' }));
    const bar = h('div', { class: 'dm-tree-toolbar' }, lead, ...tools, more); bar.style.cssText = 'position:fixed; left:8px; top:8px; width:600px;';
    document.body.appendChild(bar);
    const over = menuMod.overflow(bar, more); const hidden = () => tools.filter((b) => b.hidden).length;
    try {
      over.update(); assert.deepEqual([lead.hasAttribute('icon-only'), hidden(), more.hidden], [false, 0, true], 'room for all');
      const width = (el) => el.getBoundingClientRect().width; const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
      bar.style.width = Math.ceil(width(lead) + width(tools[0]) * 2 + gap * 3) + 'px'; over.update();
      assert.deepEqual([lead.hasAttribute('icon-only'), hidden(), more.hidden], [false, 2, false], 'the tools go into Fler alternativ first');
      bar.style.width = Math.ceil(width(tools[0]) * 3 + gap * 3) + 'px'; over.update();
      assert.ok(lead.hasAttribute('icon-only') && !tools[0].hidden, 'the name goes when nothing else can');
      bar.style.width = '600px'; over.update(); assert.ok(!lead.hasAttribute('icon-only'), 'and comes back');
    } finally { over.disconnect(); bar.remove(); }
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

  test('sources and datasets: the pages below the tree stand folded until they have something in them, and all are in the palette (H4)', async (assert) => {
    const idb = D.require('platform/storage/idb'); const key = 'flow:h4-prov';
    await withApp(async (shell, root) => {
      await shell.activate('hantera'); const at = (/** @type {string} */ id) => /** @type {any} */ (root.querySelector(`.dm-left .dm-list-item[data-id="${id}"]`)); const folded = (/** @type {string} */ id) => !!at(id).closest('[data-more-pages]');
      const pages = ['__saved', '__flows', '__library', '__servers']; await waitFor(() => at('__flows'), 5000, 'the pages'); await wait(300); const kept = await D.require('ui/datasets/kept-pages').filled(); const fetched = D.require('ui/datasets/saved-fetches').datasetsOf(shell.store.get().datasets).length > 0;
      assert.deepEqual(pages.map(folded), [!fetched, !kept.flows, !kept.library, !kept.servers], JSON.stringify(kept)); assert.equal(root.querySelectorAll('.dm-left [data-more-pages]').length, pages.some(folded) ? 1 : 0);
      if (!kept.flows) {
        const fold = () => /** @type {any} */ (root.querySelector('.dm-left [data-more-pages]')); assert.ok(!fold().open && !at('__flows').getClientRects().length, 'closed to begin with'); fold().querySelector('summary').click(); await waitFor(() => fold().open && at('__flows').getClientRects().length, 2000, 'unfolded'); fold().querySelector('summary').click();
        shell.store.set({ selectedId: '__flows' }); await waitFor(() => fold() && fold().open && at('__flows').getAttribute('aria-current') === 'true', 5000, 'open while its page is shown');
        await idb.setSetting(key, { id: 'h4-prov', name: 'Prov', steps: [], history: [] }); shell.store.set({ selectedId: null }); await waitFor(() => at('__flows') && !folded('__flows'), 5000, 'with a flow it stands in front');
      }
      const ids = (await shell.palette.collect()).map((/** @type {any} */ c) => c.id); assert.deepEqual(['saved', 'flows', 'library', 'servers'].filter((x) => !ids.includes('hantera:' + x)), [], 'all within reach of Ctrl+K');
    }).finally(() => idb.deleteSetting(key));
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
      const said = savedFetches.resultText([{ name: 'A', ok: true }, { name: 'B', ok: false, error: 'nyckeln saknas' }]); assert.ok(said.includes('B: nyckeln saknas') && !said.includes('A:'), 'what failed and why (J99): ' + said);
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
