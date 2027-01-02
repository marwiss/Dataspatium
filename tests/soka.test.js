// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Söka: the search module (words, case, facets), saved lists, and the mode's search flow. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const search = D.require('analysis/search');
  const lists = D.require('data/lists');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('search: every word must occur somewhere in the row, letters match regardless of case, facets narrow the hits', async (assert) => {
    const a = await importer.run(new File(['kommun;lan;typ\nStockholm;Stockholms län;stad\nGÖTEBORG;Västra Götalands län;stad\nÅre;Jämtlands län;ort\n'], 'sok-a.csv', { type: 'text/csv' }), {}, null, 'Sök A');
    const b = await importer.run(new File(['namn;ort\nAnna;Göteborg\nBo;Malmö\n'], 'sok-b.csv', { type: 'text/csv' }), {}, null, 'Sök B');
    try {
      const res = await search.search([a.id, b.id], 'göteborg');
      assert.equal(res.length, 2);
      assert.equal(res[0].count, 1); assert.equal(res[0].rows[0][1], 'GÖTEBORG', 'upper-case Ö matches');
      assert.equal(res[1].count, 1); assert.equal(res[1].rows[0][2], 'Göteborg');
      assert.equal((await search.searchDataset(a.id, 'åre')).count, 1, 'Å matches å');
      assert.equal((await search.searchDataset(a.id, 'län stad')).count, 2, 'both words must occur');
      assert.deepEqual([(await search.searchDataset(a.id, 'götalands västra')).count, (await search.searchDataset(a.id, '"götalands västra"')).count, (await search.searchDataset(a.id, '"västra götalands" stad')).count], [1, 0, 1], 'within quotation marks the words stand as written (G60)');
      const three = await search.searchDataset(a.id, 'län');
      assert.equal(three.count, 3);
      const typ = three.facets.find((f) => f.column === 'typ');
      assert.ok(typ && typ.values[0].value === 'stad' && typ.values[0].n === 2, 'facet typ: ' + JSON.stringify(three.facets));
      assert.ok(!three.facets.some((f) => f.column === 'kommun'), 'a column with only distinct values is no facet');
      const narrowed = await search.searchDataset(a.id, '', [{ column: 'typ', value: 'ort' }]);
      assert.equal(narrowed.count, 1); assert.equal(narrowed.rows[0][1], 'Åre');
      assert.equal((await search.searchDataset(a.id, 'a.c')).count, 0, 'regex characters are literal');
      return 'ok';
    } finally { await datasets.remove(a.id); await datasets.remove(b.id); }
  });

  test('lists: a saved selection runs again, becomes a dataset with the same columns, and is removed', async (assert) => {
    const a = await importer.run(new File(['kommun;typ\nStockholm;stad\nGöteborg;stad\nÅre;ort\n'], 'sok-c.csv', { type: 'text/csv' }), {}, null, 'Sök C');
    let created = null;
    try {
      const rec = await lists.save({ name: 'Städer', datasetId: a.id, text: 'stad', filters: [], hits: 2 });
      assert.ok((await lists.list()).some((l) => l.id === rec.id), 'listed');
      assert.equal(lists.describe(rec), '"stad"');
      const run = await lists.run(rec);
      assert.equal(run.count, 2); assert.ok(rec.lastRunAt, 'run time recorded');
      created = await lists.toDataset(rec, 'Städer som datamängd');
      assert.equal(created.rowCount, 2);
      assert.deepEqual((await datasets.columns(created.id)).map((c) => c.name), ['kommun', 'typ']);
      await lists.remove(rec.id);
      assert.ok(!(await lists.list()).some((l) => l.id === rec.id), 'removed');
      return 'ok';
    } finally { await datasets.remove(a.id); if (created) await datasets.remove(created.id); }
  });

  test('lists: a search by place keeps its place, alone and with words, when it runs again, becomes a dataset, narrows a table and goes through a file', async (assert) => {
    const a = await importer.run(new File(['namn;lat;lon\nPark ett;63,8258;20,2630\nPark två;63,8300;20,2700\nHamn;63,8290;20,2650\nPark fjärran;57,7089;11,9746\n'], 'sok-d.csv', { type: 'text/csv' }), {}, null, 'Sök D');
    let created = null; const made = [];
    try {
      const place = { type: 'near', lat: '63,8258', lon: '20,2630', km: '5' };
      const rec = await lists.save({ name: 'Parker nära', datasetId: a.id, text: 'park', filters: [], place }); made.push(rec.id);
      assert.deepEqual(rec.place, { type: 'near', lat: 63.8258, lon: 20.263, km: 5 });
      assert.ok(lists.describe(rec).includes(t('lists.place.near', { km: '5', lat: D.require('ui/i18n').formatNumber(63.8258, { maximumFractionDigits: 6 }), lon: D.require('ui/i18n').formatNumber(20.263, { maximumFractionDigits: 6 }) })), 'says where: ' + lists.describe(rec));
      assert.equal((await lists.run(rec)).count, 2, 'the park far away is not a hit');
      created = await lists.toDataset(rec, 'Nära');
      assert.equal(created.rowCount, 2);
      const cond = await lists.conditionOf(rec, await datasets.columns(a.id));
      assert.ok(/rowid in \(1,2,3\)/.test(cond.sql), cond.sql);
      assert.equal((await D.require('viz/data').fetchRows(a.id, { fields: ['namn'], listId: rec.id })).total, 2, 'a chart of the list');
      const back = await lists.importJson(lists.exportJson(rec)); made.push(back.id);
      assert.deepEqual(back.place, rec.place, 'through a file');
      const alone = await lists.save({ name: 'Allt nära', datasetId: a.id, place }); made.push(alone.id);
      assert.equal((await lists.run(alone)).count, 3);
      return 'ok';
    } finally { for (const id of made) await lists.remove(id); await datasets.remove(a.id); if (created) await datasets.remove(created.id); }
  });

  test('soka: sorting a table of hits asks for them in that order, and a hit found by an edge comes after the node itself', async (assert) => {
    const rows = Array.from({ length: 130 }, (_x, i) => `rad ${i + 1};${(i * 37) % 130}`).join('\n');
    const a = await importer.run(new File(['namn;tal\n' + rows + '\n'], 'sok-e.csv', { type: 'text/csv' }), {}, null, 'Sök E');
    const graph = D.require('data/graph');
    const net = await graph.createGraphDataset({ name: 'Sök nät', graph: { directed: true, nodes: [{ id: 's1', label: 'Station', name: 'Ett' }, { id: 's2', label: 'Station', name: 'Två' }], edges: [{ id: 'e1', source: 's1', target: 's2', type: 'till', properties: { till: 'Två' } }] }, source: { kind: 'test' } });
    try {
      const top = await search.searchDataset(a.id, 'rad', [], { sort: { key: 'tal', dir: 'desc' } });
      assert.equal(top.rows[0][2], 129, 'the largest of all 130, not of the first hundred');
      assert.equal(top.rows.length, 100);
      const hits = await search.searchDataset(net.id, 'Två');
      assert.equal(hits.rows[0][hits.columns.findIndex((c) => c.name === 'namn') + 1], 'Två', 'the node named so first');
      return 'ok';
    } finally { await datasets.remove(a.id); await datasets.remove(net.id); }
  });

  test('soka: the columns the app makes have names to read, and a table of the person\'s own keeps its (P-1208)', async (assert) => {
    const names = D.require('data/column-names'); const model = D.require('data/model'); const plan = await D.ensure(['plan'], () => D.require('data/plan')); const has = D.require('ui/i18n').has;
    const pictures = await D.ensure(['import'], () => D.require('io/importers/images'));
    const missing = [].concat(model.IFC_COLUMNS, model.DXF_COLUMNS, plan.DP_COLUMNS, plan.OP_COLUMNS, pictures.COLUMNS).map((c) => c.name).filter((n) => !has('colname.' + n));
    assert.deepEqual(missing, []);
    assert.equal(names.labelOf({ name: 'vaning', label: 'vaning' }, { kind: 'model' }), t('colname.vaning')); assert.equal(names.labelOf({ name: 'vaning', label: 'Plan' }, { kind: 'model' }), 'Plan', 'a label given goes first');
    assert.equal(names.labelOf({ name: 'hojd', label: 'hojd' }, { kind: 'table' }), 'hojd'); assert.equal(names.labelOf({ name: 'egen', label: 'egen' }, { kind: 'model' }), 'egen');
    assert.ok(names.aboutOf({ name: 'vaning' }, { kind: 'model' }).includes('vaning'), 'the name code uses is told'); assert.equal(names.aboutOf({ name: 'id', description: 'Nr' }, { kind: 'model' }), 'Nr');
    return 'ok';
  });

  test('soka: the mode searches, shows facets, narrows by a click and shows the record in the inspector', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const meta = await shell.ctx.services.importer.run(new File(['kommun;lan;typ\nStockholm;Stockholms län;stad\nGöteborg;Västra Götalands län;stad\nÅre;Jämtlands län;ort\n'], 'sok-ui.csv', { type: 'text/csv' }), {}, null, 'Sök UI');
    try {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'dataset in store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('soka');
      const field = () => /** @type {any} */ (root.querySelector('.dm-center dm-input')); await waitFor(field, 3000, 'search field');
      const ask = (/** @type {string} */ words) => { field().value = words; field().dispatchEvent(new Event('input')); /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.getAttribute('label') === t('soka.run'))).querySelector('button').click(); };
      // How the words are read is the field's tip, and is said where nothing is found (S7).
      const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center')); assert.ok(!center.textContent.includes(t('soka.help')), 'not under the field'); assert.equal(field().getAttribute('title') || field().getAttribute('data-tip'), t('soka.help'));
      ask('finnsinte'); const none = await waitFor(() => root.querySelector('[data-soka-nohits]'), 8000, 'nothing found'); assert.ok(none.textContent.includes(t('soka.nohits')) && none.textContent.includes(t('soka.help')), none.textContent);
      ask('län');
      const card = await waitFor(() => root.querySelector(`.dm-search-result[data-dataset="${meta.id}"]`), 8000, 'result card');
      assert.ok(card.querySelector('dm-badge').textContent.includes('3'), 'three hits: ' + card.querySelector('dm-badge').textContent);
      const chip = /** @type {HTMLElement} */ (Array.from(card.querySelectorAll('.dm-chip')).find((c) => c.textContent.startsWith('ort')));
      assert.ok(chip, 'facet chip for typ = ort');
      chip.click();
      await waitFor(() => { const c = root.querySelector(`.dm-search-result[data-dataset="${meta.id}"] dm-badge`); return c && c.textContent.includes('1'); }, 8000, 'narrowed to one hit');
      const row = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-search-result dm-table .dm-tr'), 5000, 'hit row'));
      row.click();
      await waitFor(() => root.querySelector('.dm-right dm-kv'), 3000, 'record in the inspector');
      assert.ok(root.querySelector('.dm-right').textContent.includes('Åre'), 'the record shows Åre');
      // A column's head sorts the hits, and the row pressed is then the one shown.
      const head = (name) => /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-search-result .dm-th')).find((x) => x.textContent.trim() === name));
      const names = () => Array.from(root.querySelectorAll('.dm-search-result dm-table .dm-tr')).map((x) => x.textContent);
      // The active filter can be removed again.
      /** @type {HTMLElement} */ (root.querySelector('.dm-search-result .dm-chip[aria-pressed="true"]')).click();
      await waitFor(() => { const c = root.querySelector(`.dm-search-result[data-dataset="${meta.id}"] dm-badge`); return c && c.textContent.includes('3'); }, 8000, 'back to three hits');
      await waitFor(() => names().length === 3, 3000, 'three rows');
      head('kommun').click();
      await waitFor(() => names().length === 3 && names()[0].includes('Göteborg'), 5000, 'sorted by name');
      /** @type {HTMLElement} */ (root.querySelector('.dm-search-result dm-table .dm-tr')).click();
      await waitFor(() => root.querySelector('.dm-right dm-kv') && root.querySelector('.dm-right').textContent.includes('Göteborg'), 3000, 'the row pressed');
      // The question is asked of a dataset that then goes to the trash: both tabs say so, and nothing is asked of it.
      const tab = (id) => { const tabs = /** @type {any} */ (root.querySelector('.dm-center dm-tabs')); tabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id } })); };
      tab('fraga'); await waitFor(() => root.querySelector('.dm-center .dm-fraga-sql, .dm-center [data-fraga-lacks]'), 5000, 'the question');
      await shell.ctx.services.datasets.trash([meta.id]); await waitFor(() => !shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'in the trash');
      const said = await waitFor(() => root.querySelector('[data-fraga-trashed]'), 5000, 'said in Fråga'); assert.equal(said.textContent, t('fraga.err.trashed', { names: 'Sök UI' }));
      tab('sok'); assert.ok(await waitFor(() => root.querySelector('[data-soka-gone="1"]'), 5000, 'said in Sök')); assert.ok(!root.querySelector('.dm-search-result') && !root.querySelector('.dm-right dm-kv'), 'and nothing of it is left to press');
      return 'ok';
    } finally { await shell.ctx.services.datasets.remove(meta.id); root.remove(); }
  });
})();
