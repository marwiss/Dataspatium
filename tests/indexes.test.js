// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for sort indexes on demand: created on the first sorted page of a large table, dropped before column rebuilds. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const recipes = D.require('data/recipes');
  const created = [];
  async function indexNames(id) {
    const handle = await datasets.ensureOpen(id);
    const res = await handle.engine.exec("select name from sqlite_master where type = 'index' and name like '_idx_%'");
    return (res[0] ? res[0].values : []).map((r) => String(r[0]));
  }

  test('indexes: a sorted page of a large table creates an index that column rebuilds drop again', async (assert) => {
    const original = datasets.indexing.threshold;
    datasets.indexing.threshold = 2;
    try {
      const meta = await importer.run(new File(['kommun;befolkning\nStockholm;984748\nGöteborg;596841\nMalmö;362133\n'], 'idx.csv'), {}, null, 'Indextest');
      created.push(meta.id);
      assert.deepEqual(await indexNames(meta.id), [], 'no index before sorting');
      const rows = await datasets.query(meta.id, { orderBy: 'befolkning', dir: 'desc', limit: 2, offset: 0 });
      assert.equal(rows[0][0], 'Stockholm');
      assert.deepEqual(await indexNames(meta.id), ['_idx_befolkning'], 'index created on the sort column');
      await datasets.query(meta.id, { orderBy: 'befolkning', limit: 2 });
      assert.deepEqual(await indexNames(meta.id), ['_idx_befolkning'], 'created only once');
      // A type change rebuilds the column (ALTER TABLE DROP COLUMN), which an index would block.
      await recipes.apply(meta.id, 'set_type', { column: 'befolkning', type: 'text' });
      assert.equal((await datasets.columns(meta.id)).find((c) => c.name === 'befolkning').type, 'text');
      assert.deepEqual(await indexNames(meta.id), [], 'indexes dropped before the operation');
      const again = await datasets.query(meta.id, { orderBy: 'kommun', limit: 3 });
      assert.equal(again.length, 3);
      assert.deepEqual(await indexNames(meta.id), ['_idx_kommun'], 'recreated on the next sort');
      // Small tables never get indexes.
      datasets.indexing.threshold = 200000;
      const small = await importer.run(new File(['a;b\n1;2\n'], 'small.csv'), {}, null, 'Indextest liten');
      created.push(small.id);
      await datasets.query(small.id, { orderBy: 'a' });
      assert.deepEqual(await indexNames(small.id), []);
      return 'ok';
    } finally { datasets.indexing.threshold = original; }
  });

  test('indexes: a sorted page is the same with and without the index, with ties, empty cells, a filter and row ids', async (assert) => {
    const original = Object.assign({}, datasets.indexing);
    const rows = Array.from({ length: 60 }, (_, i) => [i % 7 === 0 ? null : (i * 13) % 10, 'Rad ' + i]);
    const meta = await datasets.create({ name: 'Indextest sidor', columns: [{ name: 'tal', type: 'integer', label: 'tal' }, { name: 'namn', type: 'text', label: 'namn' }], rows });
    created.push(meta.id);
    const wanted = (dir, search) => rows.map((r, i) => [i + 1, r[0], r[1]]).filter((r) => !search || r[2].includes(search) || String(r[1]).includes(search))
      .sort((a, b) => (a[1] === null ? 1 : 0) - (b[1] === null ? 1 : 0) || (dir === 'desc' ? b[1] - a[1] : a[1] - b[1]) || a[0] - b[0]);
    try {
      for (const [threshold, top] of [[200000, 1000], [2, 1000], [2, 0]]) {
        Object.assign(datasets.indexing, { threshold, top });
        for (const dir of /** @type {Array<'asc'|'desc'>} */ (['asc', 'desc'])) for (const search of ['', 'Rad 1', '3']) for (const offset of [0, 7, 48]) {
          const page = await datasets.query(meta.id, { orderBy: 'tal', dir, search, offset, limit: 10, withRowId: true });
          assert.deepEqual(page, wanted(dir, search).slice(offset, offset + 10), `${threshold}/${top} ${dir} "${search}" ${offset}`);
        }
        assert.deepEqual((await datasets.query(meta.id, { orderBy: 'tal' })).map((r) => r[1]), wanted('asc', '').map((r) => r[2]), 'all rows, without a page');
      }
    } finally { Object.assign(datasets.indexing, original); }
    return 'ok';
  });

  test('indexes: the text filter finds a text kept in a column of numbers, a number by its digits, and LIKE\'s signs as themselves', async (assert) => {
    const meta = await datasets.create({ name: 'Indextest filter', columns: [{ name: 'tal', type: 'number', label: 'tal' }, { name: 'namn', type: 'text', label: 'namn' }],
      rows: [[12.5, 'Ett'], [7, 'Två'], ['okänt', 'Tre'], [null, 'Fyra 12'], [1e21, 'Fem']] });
    created.push(meta.id);
    const handle = await datasets.ensureOpen(meta.id);
    await handle.engine.run("update data set tal = 'okänt' where namn = 'Tre'");
    const names = async (search) => (await datasets.query(meta.id, { search })).map((r) => r[1]);
    assert.deepEqual(await names('okänt'), ['Tre']);
    assert.deepEqual(await names('12'), ['Ett', 'Fyra 12']);
    assert.deepEqual(await names('12.5'), ['Ett']);
    assert.deepEqual(await names('E+21'), ['Fem']);
    assert.deepEqual(await names('12,5'), ['Ett'], 'as the table shows it');
    assert.deepEqual([await names('1_.5'), await names('%')], [[], []], 'the signs are what is looked for');
    assert.deepEqual(await names('t'), ['Ett', 'Två', 'Tre']);
    assert.equal(await datasets.count(meta.id, { search: 'fyra' }), 1, 'letters in either case');
    return 'ok';
  });

  test('indexes: a filter counted in rounds gives the same rows and count, page by page, and can be stopped', async (assert) => {
    const hits = D.require('data/row-hits');
    const was = Object.assign({}, hits.tuning);
    const meta = await datasets.create({ name: 'Indextest omgångar', columns: [{ name: 'tal', type: 'integer', label: 'tal' }, { name: 'namn', type: 'text', label: 'namn' }], rows: Array.from({ length: 500 }, (_, i) => [i, i % 3 ? 'Annan' : 'Träff ' + i]) });
    created.push(meta.id);
    const handle = await datasets.ensureOpen(meta.id);
    await handle.engine.run('delete from data where tal between 100 and 220');
    await handle.engine.run('update data set rowid = 900 where tal = 499');
    try {
      Object.assign(hits.tuning, { first: 20, least: 20, most: 20 });
      for (const filter of [{ search: 'träff' }, { search: 'TRÄFF 3' }, { search: '4' }, { search: 'saknas' }, { search: '1', where: { sql: 'tal > ? or tal < ?', params: [300, 50] } }]) {
        const totals = [];
        const found = await hits.start(meta.id, filter, (f) => totals.push(f.total)).finished;
        const all = await datasets.query(meta.id, Object.assign({ withRowId: true }, filter));
        assert.equal(found.total, all.length, JSON.stringify(filter));
        assert.ok(totals.length > 3, 'in rounds');
        for (const start of [0, 5, 37]) assert.deepEqual(await found.page(start, 10, true), all.slice(start, start + 10), `${JSON.stringify(filter)} from ${start}`);
      }
      const stopped = hits.start(meta.id, { search: 'träff' }, (f) => { if (f.total) f.stop(); });
      await stopped.finished;
      assert.ok(stopped.done && stopped.stopped && stopped.total > 0 && stopped.total < 100, String(stopped.total));
      assert.equal((await stopped.page(0, 500)).length, stopped.total);
    } finally { Object.assign(hits.tuning, was); }
    return 'ok';
  });

  test('indexes: Bearbeta shows the hits of a filter counted in rounds, keeps them after an edit, and all rows without it', async (assert) => {
    const hits = D.require('data/row-hits');
    const was = Object.assign({}, hits.tuning);
    const meta = await datasets.create({ name: 'Indextest Bearbeta', columns: [{ name: 'tal', type: 'integer', label: 'tal' }, { name: 'namn', type: 'text', label: 'namn' }], rows: Array.from({ length: 600 }, (_, i) => [i, i % 2 ? 'Annan' : 'Träff ' + i]) });
    created.push(meta.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:0; top:0; width:1200px; height:800px;';
    document.body.appendChild(root);
    const until = async (ok, what) => { for (let i = 0; i < 250; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 40)); } throw new Error(what); };
    try {
      Object.assign(hits.tuning, { from: 100, first: 30, least: 30, most: 30 });
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      const table = () => /** @type {any} */ (root.querySelector('.dm-center dm-table'));
      await until(() => table() && table().rowCount === 600 && table().querySelector('.dm-tr'), 'all rows');
      const write = (text) => { const field = /** @type {any} */ (root.querySelector('[data-table-search]')); field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); };
      write('träff');
      await until(() => table().rowCount === 300 && !table().querySelector('[data-table-stop]'), 'every hit counted');
      assert.ok(/300.*600/.test(table().countBadge.textContent), table().countBadge.textContent);
      assert.equal((await table().rowProvider(299, 1, null))[0][1], 'Träff 598');
      await D.require('data/recipes').apply(meta.id, 'edit_cell', { rowid: 1, column: 'namn', value: 'Bort' });
      await datasets.flushSaves();
      await until(() => table().rowCount === 299, 'counted again after the edit');
      write('');
      await until(() => table().rowCount === 600, 'all rows again');
      shell.activate('hantera');
    } finally { Object.assign(hits.tuning, was); root.remove(); }
    return 'ok';
  });

  test('indexes: the table grows under the rows shown, and its note ends the count', async (assert) => {
    const table = /** @type {any} */ (document.createElement('dm-table'));
    table.style.cssText = 'display:flex; height:400px; width:600px;';
    document.body.appendChild(table);
    const until = async (ok, what) => { for (let i = 0; i < 100; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); } throw new Error(what); };
    try {
      const asked = [];
      table.setData({ columns: [{ key: 'a', label: 'a', type: 'text' }], rowCount: 3, rowProvider: async (start, count) => { asked.push([start, count]); return Array.from({ length: count }, (_, i) => ['r' + (start + i)]); } });
      await until(() => table.body.querySelectorAll('.dm-tr').length === 3, 'the first rows');
      table.selectRow(1, false);
      const row = table.body.querySelector('.dm-tr');
      table.growTo(1000);
      await until(() => table.body.querySelectorAll('.dm-tr').length > 8, 'the rows after them');
      assert.equal(table.body.querySelector('.dm-tr'), row, 'the rows shown stay');
      assert.equal(table.selectedIndex, 1);
      assert.deepEqual(asked[1], [0, 200]);
      let stopped = 0;
      table.setNote({ text: 'ett', stop: () => { stopped = 1; } });
      const button = table.querySelector('[data-table-stop]');
      table.setNote({ text: 'två', stop: () => { stopped = 2; } });
      assert.equal(table.querySelector('[data-table-stop]'), button);
      button.click();
      assert.equal(stopped, 2);
      table.setNote(null);
      assert.equal(table.querySelector('[data-table-stop]'), null);
    } finally { table.remove(); }
    return 'ok';
  });

  test('indexes: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });
})();
