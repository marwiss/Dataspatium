// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ta bort raden (P-2393): the row marked in Bearbeta's table goes with the button, the Delete key and the row's own menu, as a step
 * in the recipe, and the message puts it back; and Ta bort dubbletter shows which rows go.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 300; i++) { const got = await fn(); if (got) return got; await wait(30); } throw new Error('never: ' + what); };

  test('row delete: the row marked goes by the button, by Delete and by its menu, a step each, and Ångra in the message puts back that row alone (P-2393)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:0; top:0; width:1300px; height:800px;'; document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const ds = await datasets.create({ name: 'Raderprov', columns: [{ name: 'vad', type: 'text' }, { name: 'kr', type: 'integer' }], rows: [['Mat', 1], ['Hyra', 2], ['Fel', 3], ['Resa', 4], ['Bok', 5]] });
    const names = async () => (await datasets.query(ds.id, { limit: 20 })).map((r) => r[0]);
    try {
      const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the dataset in the list'); shell.store.set({ selectedId: ds.id }); await shell.activate('bearbeta');
      const table = /** @type {any} */ (await until(() => { const x = /** @type {any} */ (root.querySelector('dm-table')); return x && x.rows && x.rows.size === 5 ? x : null; }, 'the table'));
      const button = () => /** @type {any} */ (root.querySelector('[data-row-delete]')); assert.ok(button().disabled, 'no row is marked yet');
      const row = (/** @type {string} */ name) => /** @type {HTMLElement} */ (Array.from(table.querySelectorAll('.dm-tr')).find((x) => x.textContent.includes(name)));
      row('Fel').querySelector('.dm-td').click(); assert.ok(!button().disabled, 'marked');
      button().querySelector('button').click();
      await until(async () => (await names()).length === 4, 'the row gone'); assert.deepEqual(await names(), ['Mat', 'Hyra', 'Resa', 'Bok']);
      // The step is written a moment after the row is gone, before anything is saved.
      await until(async () => (await recipes.steps(ds.id)).some((s) => s.op === 'delete_row'), 'a step');
      const undo = await until(() => Array.from(document.querySelectorAll('.dm-toast')).filter((x) => x.textContent.includes(t('bearbeta.row.deleted'))).map((x) => x.querySelector('dm-button button')).find(Boolean), 'the message');
      undo.click(); await until(async () => (await names()).length === 5, 'back'); assert.deepEqual(await names(), ['Mat', 'Hyra', 'Fel', 'Resa', 'Bok'], 'in its place');
      // The Delete key, twice in a row: the one marked and then the one after it, never another.
      await until(() => row('Fel') && table.rows.size === 5, 'shown again'); row('Fel').querySelector('.dm-td').click();
      const key = () => table.scroller.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
      key(); await until(async () => !row('Fel') && row('Resa') && row('Resa').getAttribute('aria-selected') === 'true', 'the next one marked');
      assert.deepEqual(await names(), ['Mat', 'Hyra', 'Resa', 'Bok']); await until(() => !button().disabled, 'ready');
      await wait(100); key(); await until(async () => (await names()).length === 3, 'the next gone'); assert.deepEqual(await names(), ['Mat', 'Hyra', 'Bok']);
      // The row's own menu, from a right click or a long press.
      await until(() => row('Hyra') && table.rows.size === 3, 'three shown'); const cell = row('Hyra').querySelector('.dm-td'); const r = cell.getBoundingClientRect();
      cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
      const item = await until(() => document.querySelector('[data-menu-item="row-delete"]'), 'the menu'); assert.equal(row('Hyra').getAttribute('aria-selected'), 'true');
      /** @type {HTMLElement} */ (item).click(); await until(async () => (await names()).length === 2, 'gone by the menu'); assert.deepEqual(await names(), ['Mat', 'Bok']);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search); root.remove(); await datasets.remove(ds.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('row delete: a cell\'s menu shows only the rows with its value, hides them, copies it and opens Ersätt värde with it (B3)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:0; top:0; width:1300px; height:800px;'; document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const ds = await datasets.create({ name: 'Cellprov', columns: [{ name: 'rum', type: 'text', label: 'Rum' }, { name: 'area', type: 'number', label: 'Area' }], rows: [['Kök', 12.5], ['Hall', 7], ['Kök', 7], ['kök ', 9], [null, 7], ['', 3]] });
    try {
      const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the dataset in the list'); shell.store.set({ selectedId: ds.id }); await shell.activate('bearbeta');
      const table = () => /** @type {any} */ (root.querySelector('.dm-center dm-table')); const rows = () => Array.from(table() ? table().querySelectorAll('.dm-tr') : []); const shown = () => rows().map((r) => Array.from(r.querySelectorAll('[role="gridcell"]'), (c) => c.textContent)).sort((a, b) => String(a).localeCompare(String(b)));
      const count = (/** @type {number} */ n) => until(() => rows().length === n, n + ' rows, not ' + rows().length); const list = () => /** @type {any} */ (root.querySelector('.dm-right [data-table-list]'));
      const menu = async (/** @type {string} */ text, /** @type {number} */ column, /** @type {string} */ item) => {
        const cell = rows().map((r) => r.querySelectorAll('[role="gridcell"]')[column]).find((c) => c.textContent === text); const r = cell.getBoundingClientRect(); cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
        const el = /** @type {HTMLElement} */ (await until(() => document.querySelector(`[data-menu-item="${item}"]`), item)); const all = Array.from(document.querySelectorAll('[data-menu-item]'), (x) => x.getAttribute('data-menu-item')); const label = el.textContent; el.click(); return { all, label };
      };
      await count(6); const first = await menu('Kök', 0, 'cell-only'); assert.deepEqual(first.all, ['cell-only', 'cell-hide', 'cell-copy', 'cell-replace', 'row-delete'], 'Ta bort raden last'); assert.ok(first.label.includes(t('bearbeta.cell.only', { value: 'Kök' })), first.label);
      await count(2); assert.deepEqual(shown().map((r) => r[0]), ['Kök', 'Kök'], 'the value itself, not a part of it'); assert.equal(list().value, '__cell'); const said = t('bearbeta.cell.is', { column: 'Rum', value: '”Kök”' }); assert.ok(list().options.some((/** @type {any} */ o) => o.value === '__cell' && o.label === said), 'the list says what is shown');
      // On top of what is shown already, a number as the file has it.
      await menu(D.require('ui/i18n').formatNumber(12.5), 1, 'cell-hide'); await count(1); assert.equal(shown()[0][0], 'Kök'); assert.ok(list().options.find((/** @type {any} */ o) => o.value === '__cell').label.startsWith(said + ', '), 'both are said');
      const s = list(); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); await count(6); assert.ok(!list().options.some((/** @type {any} */ o) => o.value === '__cell'), 'what is no longer shown cannot be chosen');
      // Empty: null and a text without a letter.
      await menu('', 0, 'cell-hide'); await count(4); const back = await until(() => Array.from(document.querySelectorAll('.dm-toast button')).filter((b) => b.textContent.trim() === t('bearbeta.list.none')).pop(), 'the way back'); /** @type {HTMLElement} */ (back).click(); await count(6); assert.equal(list(), null, 'without lists and narrowing there is nothing to choose');
      await menu('Kök', 0, 'cell-replace'); const dialog = await until(() => document.querySelector('dialog[open]'), 'Ersätt värde'); const typed = Array.from(dialog.querySelectorAll('dm-input, input'), (x) => /** @type {any} */ (x).value); assert.ok(typed.includes('Kök'), 'the value is in the field: ' + typed.join('|')); assert.equal(await datasets.count(ds.id), 6, 'nothing is changed yet');
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search); root.remove(); await datasets.remove(ds.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('row delete: Ta bort dubbletter shows the rows that go before they do (P-2393)', async (assert) => {
    const ds = await datasets.create({ name: 'Dubbla', columns: [{ name: 'namn', type: 'text' }, { name: 'epost', type: 'text' }], rows: [['Eva', 'eva@exempel.se'], ['Olle', null], ['Eva B', 'eva@exempel.se'], ['Nils', null]] });
    try {
      const params = { columns: ['epost'], leaveBlank: true }; const seen = await recipes.preview(ds.id, 'remove_duplicates', params);
      assert.deepEqual(seen.gone, { columns: ['namn', 'epost'], rows: [['Eva B', 'eva@exempel.se']] });
      const done = D.require('ui/op-dialog').open({ datasetId: ds.id, kind: 'table', opId: 'remove_duplicates', preset: params, columns: await datasets.columns(ds.id) });
      const list = await until(() => document.querySelector('dialog[open] [data-op-gone]'), 'the rows'); assert.ok(list.textContent.includes('Eva B') && !list.textContent.includes('Nils'), list.textContent);
      /** @type {any} */ (list.closest('dialog')).close(); await Promise.race([done, wait(500)]);
      assert.equal(await datasets.count(ds.id), 4, 'nothing is gone yet');
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); await datasets.remove(ds.id); }
    return 'ok';
  });
})();
