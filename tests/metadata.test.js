// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for column metadata: description and unit per column, migration of older files, codebook and exports. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const recipes = D.require('data/recipes');
  const exporter = D.require('io/export');
  const template = D.require('docgen/template');
  const created = [];
  const META = { column: 'folkmangd', label: 'Folkmängd', description: 'Folkmängd den 31 december', unit: 'personer' };

  test('metadata: description and unit are stored per column, survive reopening and migrate older files', async (assert) => {
    const meta = await importer.run(new File(['kommun;folkmangd\nStockholm;984748\nMalmö;362133\n'], 'meta.csv'), {}, null, 'Metadata');
    created.push(meta.id);
    await recipes.apply(meta.id, 'set_label', META);
    let cols = await datasets.columns(meta.id);
    assert.equal(cols[1].label, 'Folkmängd'); assert.equal(cols[1].description, 'Folkmängd den 31 december'); assert.equal(cols[1].unit, 'personer');
    assert.equal(cols[0].description, null);
    await datasets.save(meta.id); datasets.close(meta.id);
    cols = await datasets.columns(meta.id);
    assert.equal(cols[1].unit, 'personer', 'kept after reopening from IndexedDB');
    await recipes.apply(meta.id, 'set_label', { column: 'folkmangd', label: 'Antal' });
    cols = await datasets.columns(meta.id);
    assert.equal(cols[1].label, 'Antal'); assert.equal(cols[1].description, 'Folkmängd den 31 december', 'a label-only change keeps the rest');
    await recipes.apply(meta.id, 'set_label', { column: 'folkmangd', label: 'Antal', description: '', unit: '' });
    cols = await datasets.columns(meta.id);
    assert.equal(cols[1].description, null, 'empty text clears'); assert.equal(cols[1].unit, null);
    // A file from an older version (or written by dm_write in R) lacks the columns and is migrated when opened.
    const handle = await datasets.ensureOpen(meta.id);
    await handle.engine.run('alter table _columns drop column description');
    await handle.engine.run('alter table _columns drop column unit');
    await datasets.save(meta.id); datasets.close(meta.id);
    cols = await datasets.columns(meta.id);
    assert.equal(cols[1].label, 'Antal'); assert.equal(cols[1].description, null, 'migrated with empty metadata');
    await recipes.apply(meta.id, 'set_label', META);
    const r = await recipes.toR(meta.id);
    assert.ok(/attr\(df\$"folkmangd", "unit"\) <- "personer"/.test(r) && /"description"\) <- "Folkmängd den 31 december"/.test(r), r);
    const log = await datasets.log(meta.id);
    assert.ok(log.some((e) => /enhet: personer/.test(typeof e.details === 'string' ? e.details : JSON.stringify(e.details))), 'the log describes the step');
    return cols.length + ' columns';
  }, 30000);

  test('metadata: the codebook, the column table and the XML export carry description and unit', async (assert) => {
    const id = created[0];
    assert.ok(id, 'dataset from the previous test');
    const ctx = await template.codebookContext(id);
    const k = ctx.kolumner.find((c) => c.namn === 'folkmangd');
    assert.equal(k.beskrivning, 'Folkmängd den 31 december'); assert.equal(k.enhet, 'personer');
    assert.equal(ctx.kolumner[0].beskrivning, '', 'empty for columns without metadata');
    const md = (await template.renderTemplate('{{#kolumner}}{{namn}}|{{beskrivning}}|{{enhet}};{{/kolumner}}', ctx)).text;
    assert.ok(/folkmangd\|Folkmängd den 31 december\|personer;/.test(md) && /kommun\|\|;/.test(md), md);
    const docs = D.require('docgen/documents');
    const all = docs.BUILTINS;
    const codebook = (all || []).find((d) => d.codebook);
    assert.ok(codebook, 'built-in codebook template found');
    const text = (await template.renderTemplate(codebook.body, ctx)).text;
    assert.ok(/Enhet: personer/.test(text) && /Beskrivning: Folkmängd den 31 december/.test(text), 'codebook lists the metadata: ' + text.slice(0, 400));
    const tbl = await template.resolveTable({ kalla: 'kolumner', rubrik: 'Kolumner', kolumner: [] }, ctx);
    assert.deepEqual(tbl.columns, ['Namn', 'Typ', 'Etikett', 'Beskrivning', 'Enhet']);
    const xml = await (await exporter.toXml(id)).text();
    assert.ok(/enhet="personer"/.test(xml) && /beskrivning="Folkmängd den 31 december"/.test(xml), 'XML attributes');
    return 'ok';
  }, 30000);

  test('metadata: in Hantera the label, the unit and the description are written where they stand, one press and Enter from row to row (H2)', async (assert) => {
    const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > 15000) throw new Error('timeout waiting for ' + what); await wait(30); } };
    const meta = await datasets.create({ name: 'Kolumnernas uppgifter', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'number' }, { name: 'hojd', type: 'number' }], rows: [['Kök', 12, 2.5]] }); created.push(meta.id);
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === meta.id), 'the dataset');
      shell.store.set({ selectedId: meta.id, datasetTab: 'columns' }); shell.activate('hantera');
      const table = await until(() => { const x = root.querySelector('[data-dataset-page] [data-column-facts]'); return x && x.querySelector('.dm-tr') ? x : null; }, 'the columns'); await wait(300);
      const keys = table.columns.map((/** @type {any} */ c) => c.key); const cell = (/** @type {number} */ row, /** @type {string} */ key) => Array.from(root.querySelectorAll('[data-column-facts] .dm-tr')).sort((a, b) => parseFloat(/** @type {any} */ (a).style.top) - parseFloat(/** @type {any} */ (b).style.top))[row].querySelectorAll('.dm-td')[keys.indexOf(key)];
      const field = () => /** @type {HTMLInputElement} */ (root.querySelector('[data-column-facts] .dm-cell-editor')); const key = (/** @type {string} */ k) => field().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      cell(0, 'type').click(); cell(0, 'name').click(); await wait(50); assert.ok(!field(), 'the name and the type are not written here');
      cell(0, 'unit').click(); assert.ok(field() && cell(0, 'unit').contains(field()), 'one press makes the cell a field'); key('Enter');
      assert.ok(cell(1, 'unit').contains(field()), 'Enter goes to the next row'); field().value = 'm²'; key('Enter'); assert.ok(cell(2, 'unit').contains(field()), 'and the next, though the first is being kept'); field().value = 'm';
      await until(async () => (await datasets.columns(meta.id))[1].unit === 'm²', 'the unit kept'); await shell.reloadDatasets(); await wait(400);
      assert.ok(field() && field().value === 'm', 'what is being written stays though the page has a change to show'); key('Enter'); assert.ok(!field(), 'after the last row nothing is written in');
      await until(async () => (await datasets.columns(meta.id))[2].unit === 'm', 'the last unit'); await until(() => cell(2, 'unit').textContent === 'm' && cell(1, 'unit').textContent === 'm²', 'the cells');
      cell(1, 'label').click(); field().value = 'Yta'; key('Escape'); await wait(200); assert.equal((await datasets.columns(meta.id))[1].label, 'area', 'Escape leaves it');
      cell(1, 'description').click(); field().value = 'Mätt på ritning'; key('Enter'); key('Escape'); cell(1, 'label').click(); field().value = 'Yta'; key('Enter'); key('Escape');
      const now = await until(async () => { const c = (await datasets.columns(meta.id))[1]; return c.label === 'Yta' && c.description ? c : null; }, 'the label and the description'); assert.equal(now.unit, 'm²', 'the unit is left as it was');
      // Taken back one by one, by what the column said before.
      assert.ok(recipes.canUndo(meta.id)); await recipes.undo(meta.id); let c = (await datasets.columns(meta.id))[1]; assert.equal(c.label, 'area'); assert.equal(c.description, 'Mätt på ritning');
      await recipes.redo(meta.id); c = (await datasets.columns(meta.id))[1]; assert.equal(c.label, 'Yta'); assert.equal(c.unit, 'm²');
      // What is written is in sight on a computer: the name to the description without scrolling sideways.
      const grid = table.scroller; if (innerWidth >= 1390) { const last = table.querySelectorAll('.dm-th')[keys.indexOf('description')].getBoundingClientRect(); assert.ok(last.right <= grid.getBoundingClientRect().right + 1, `the description in sight: ${last.right} of ${grid.getBoundingClientRect().right}`); }
      return 'ok';
    } finally { root.remove(); }
  }, 60000);

  test('metadata: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });
})();
