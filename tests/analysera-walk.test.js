// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the walk through Analysera and Kontrollera by hand found (P-1880), tried where a person sees it. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const person = D.require('tests/person');
  const t = D.t; const { waitFor } = person;
  const made = []; const books = [];
  const make = async (name, columns, rows) => { const ds = await datasets.create({ name, columns: columns.map(([n, type]) => ({ name: n, type })), rows }); made.push(ds.id); return ds; };
  const tabOf = (root, text) => Array.from(root.querySelectorAll('.dm-center dm-tabs button')).find((b) => b.textContent.trim() === text);

  test('analysera: a yes/no column is said in words in a notebook, and only where every dataset asked says it is yes/no (L48)', async (assert) => {
    const notebooks = D.require('analysis/notebooks'); const query = D.require('data/query');
    const ds = await make('Ja och nej', [['namn', 'text'], ['aktiv', 'boolean'], ['antal', 'integer']], [['a', 1, 1], ['b', 0, 0], ['c', null, 1]]);
    const cell = notebooks.cell('sql', 'select namn, aktiv, antal from data order by namn');
    await notebooks.runCell({ datasetId: ds.id, cells: [cell] }, cell);
    assert.deepEqual(cell.outputs[0].rows, [['a', t('common.yes'), 1], ['b', t('common.no'), 0], ['c', null, 1]], JSON.stringify(cell.outputs[0]));
    assert.deepEqual((await query.select(ds.id, 'select antal as aktiv from data where antal = 1')).booleans, [0], 'by its name');
    assert.deepEqual((await query.select(ds.id, 'select sum(antal) + 5 as aktiv from data')).booleans, [], 'not a figure that got the name');
    const other = await make('Aktiva', [['aktiv', 'integer']], [[1]]); const short = (await datasets.get(other.id)).shortName;
    assert.deepEqual((await query.select(ds.id, `select d.aktiv from data d, ${short} x where x.aktiv = 1`)).booleans, [], 'nor where another dataset has figures under it');
    return 'ok';
  }, 60000);

  test('analysera: the tabs stand still, the statistics name the dataset, no text tab for a table, one block of output, and a second notebook gets a number (L45–L47, L49, L53)', async (assert) => {
    const long = 'En lång text om något som behöver sägas med många ord, så att den blir längre än en vanlig cell. ';
    const ds = await make('Prosatabell', [['anteckning', 'text'], ['tal', 'integer']], [[long, 1], [long + long, 2], [long, 3]]);
    const p = await person.start(); const bridge = D.require('data/python-bridge').bridge; const realRun = bridge.run; const files = D.require('platform/files'); const realPick = files.pick;
    try {
      await waitFor(() => p.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      p.shell.store.set({ selectedId: ds.id }); p.shell.activate('analysera');
      const head = await waitFor(() => { const el = p.root.querySelector('.dm-center .dm-page-head'); return el && el.textContent.includes(t('stats.title')) ? el : null; }, 8000, 'the statistics');
      assert.ok(head.querySelector('dm-badge') && head.querySelector('dm-badge').textContent === 'Prosatabell', head.textContent);
      await new Promise((r) => setTimeout(r, 300));
      assert.ok(!tabOf(p.root, t('analysera.tabs.text')), 'a table is no collection of documents');
      const top = () => Math.round(p.root.querySelector('.dm-center dm-tabs').getBoundingClientRect().top); const tops = [top()];
      for (const id of ['regex', 'sql', 'notebook', 'python']) { tabOf(p.root, t('analysera.tabs.' + id)).click(); await waitFor(() => p.root.querySelector('.dm-center dm-tabs [aria-selected="true"]').textContent.trim() === t('analysera.tabs.' + id), 5000, id); tops.push(top()); }
      assert.deepEqual(new Set(tops).size, 1, 'the row of tabs at one height: ' + tops.join(', '));
      // Python's console, with what a run answers put in its place: lines after each other are one block, a chart or an error parts them.
      bridge.run = async () => ({ ms: 1, entries: [{ kind: 'stdout', text: 'rad 1' }, { kind: 'stdout', text: 'rad 2\n' }, { kind: 'stdout', text: 'rad 3' }, { kind: 'stderr', text: 'varning' }, { kind: 'stdout', text: 'rad 4' }] });
      const editor = p.root.querySelector('.dm-center dm-code'); editor.value = 'x'; editor.dispatchEvent(new CustomEvent('dm-run', { detail: { code: 'x' } }));
      const said = await waitFor(() => { const out = Array.from(p.root.querySelectorAll('.dm-center .dm-console > pre')); return out.length >= 3 ? out : null; }, 5000, 'the output');
      assert.deepEqual(said.map((el) => el.textContent), ['rad 1\nrad 2\nrad 3', 'varning', 'rad 4']);
      const notebooks = D.require('analysis/notebooks'); const book = await notebooks.save(notebooks.create('Gångboken', ds)); books.push(book.id);
      files.pick = async () => [new File([notebooks.exportJson(book)], 'gang.nb.json')];
      tabOf(p.root, t('analysera.tabs.notebook')).click();
      const open = await waitFor(() => Array.from(p.root.querySelectorAll('.dm-left dm-button')).find((b) => b.textContent.trim() === t('nb.import')), 5000, 'the import button'); open.click();
      const second = await waitFor(async () => (await notebooks.list()).find((n) => n.name === 'Gångboken (2)'), 8000, 'the second book under a name of its own'); books.push(second.id);
      assert.equal((await notebooks.list()).filter((n) => n.name === 'Gångboken').length, 1);
    } finally { bridge.run = realRun; files.pick = realPick; await p.leave(); }
    return 'ok';
  }, 90000);

  test('kontrollera: IDS opened from an earlier result has its file chosen, a file that is no IDS is refused once, and no requirement ends in a colon (L55, L56)', async (assert) => {
    const { house } = D.require('tests/house-fixture');
    const model = await D.require('io/import').run(new File([house({}).text], 'gang.ifc'), { format: 'model' }, null, 'Gångmodell'); made.push(model.id);
    const p = await person.start();
    try {
      await waitFor(() => p.shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'the model');
      p.shell.store.set({ selectedId: model.id, openModelTool: { datasetId: model.id, tool: 'ids', file: 'SE-Dataspatium_Grund.ids' } }); p.shell.activate('kontrollera');
      const table = await waitFor(() => { const el = p.root.querySelector('.dm-center [data-model-result="ids"] dm-table'); return el && el.rowCount ? el : null; }, 60000, 'the check of the file of the earlier result');
      assert.ok(p.root.querySelector('.dm-center').textContent.includes('SE-Dataspatium_Grund.ids'), 'the file is said');
      const text = table.textContent; assert.ok(!/\w:\s*(underkänd|godkänd)/.test(text), text.slice(0, 400));
      const input = p.root.querySelector('.dm-center [data-ifc-ids-pick]').parentElement.querySelector('input[type="file"]');
      const box = new DataTransfer(); box.items.add(new File(['{"a": 1}'], 'trasig.ids')); input.files = box.files; input.dispatchEvent(new Event('change'));
      await waitFor(() => p.root.querySelector('.dm-center [data-ids-lint-rule="IDS-L00"]'), 15000, 'the lint says that it is no IDS');
      await waitFor(() => !p.root.querySelector('.dm-center .dm-tool-result dm-progress') && !p.root.querySelector('.dm-center [data-model-result]'), 15000, 'the check has ended');
      assert.ok(!Array.from(p.root.querySelectorAll('.dm-center .dm-error')).some((el) => el.textContent === t('import.err.ids')), 'and the check does not say it again');
    } finally { await p.leave(); }
    return 'ok';
  }, 120000);

  test('analysera: the Plan tab asks for a plan while nothing is chosen, gives way to another kind and is back with the plan (P-1878)', async (assert) => {
    const plan = await datasets.create({ name: 'Gångplan', kind: 'plan', columns: [{ name: 'typ', type: 'text' }, { name: 'beteckning', type: 'text' }], rows: [['EB', 'B']] }); made.push(plan.id);
    const table = await make('Gångtabell', [['a', 'integer']], [[1]]);
    const p = await person.start();
    try {
      await waitFor(() => [plan, table].every((m) => p.shell.store.get().datasets.some((d) => d.id === m.id)), 5000, 'the datasets');
      const open = () => { const el = p.root.querySelector('.dm-center dm-tabs [aria-selected="true"]'); return el ? el.textContent.trim() : ''; };
      p.shell.store.set({ selectedId: plan.id }); p.shell.activate('analysera');
      await waitFor(() => open() === t('analysera.tabs.plan'), 8000, 'the plan tools');
      p.shell.store.set({ selectedId: null });
      await waitFor(() => { const el = p.root.querySelector('.dm-center dm-empty-state'); return el && (el.getAttribute('heading') === t('plan.tool.empty') || el.textContent.includes(t('plan.tool.empty'))); }, 5000, 'the question for a plan');
      assert.equal(open(), t('analysera.tabs.plan'));
      p.shell.store.set({ selectedId: table.id }); await waitFor(() => open() === t('analysera.tabs.stats'), 5000, 'the table\'s own tool');
      p.shell.store.set({ selectedId: plan.id }); await waitFor(() => open() === t('analysera.tabs.plan'), 5000, 'the plan tools again');
    } finally { await p.leave(); }
    return 'ok';
  }, 60000);

  test('analysera walk: cleanup', async () => {
    for (const id of books) await D.require('analysis/notebooks').remove(id).catch(() => {});
    for (const id of made) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
