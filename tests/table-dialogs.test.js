// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialogs that make a table of others (join, group, append): several keys, and a dialog that stays with what was chosen when
 * something is wrong. And a recipe run on a dataset, taken back and done again as one step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const recipes = D.require('data/recipes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, label, ms = 8000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const dialog = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog.dm-dialog[open]')).pop() || null);
  const read = (text, name) => importer.run(new File([text], name + '.csv', { type: 'text/csv' }), {}, null, name);
  const make = () => dialog().querySelector('.dm-dialog-actions dm-button[variant="primary"] button').click();
  const problem = () => { const e = dialog() && dialog().querySelector('[data-derive-error]'); return e && !e.hidden ? e.textContent : ''; };
  const field = (label) => Array.from(dialog().querySelectorAll('dm-select, dm-input')).find((x) => x.getAttribute('label') === label);
  const pick = (el, value) => { el.control.value = value; el.control.dispatchEvent(new Event('change', { bubbles: true })); };
  /** Opens one of the dialogs on a dataset; the answer comes when it closes. */
  async function show(name, id) {
    const derived = [];
    const done = D.require('ui/dialogs')[name]({ datasetId: id, columns: await datasets.columns(id), onDerived: (m) => derived.push(m.id) });
    await until(() => dialog() && dialog().querySelector('[data-derive-error]'), 'the dialog');
    return { done, derived };
  }
  const values = async (id, sql) => { const r = await (await datasets.ensureOpen(id)).engine.exec(sql); return r[0] ? r[0].values : []; };

  test('dialogs: join takes several keys, proposes the next of the same name, and lets one be taken away', async (assert) => {
    const made = [];
    try {
      const left = await read('ort;ar;antal\nBoden;2025;1\nBoden;2026;2\nKiruna;2026;3\n', 'Antal'); made.push(left.id);
      const right = await read('ar;ort;pris\n2025;Boden;10\n2026;Boden;20\n2026;Kiruna;30\n', 'Priser'); made.push(right.id);
      const { done, derived } = await show('joinDialog', left.id);
      pick(field(t('join.other')), right.id);
      await until(() => field(t('join.right.key')).value === 'ort', 'the key of the same name');
      const add = dialog().querySelector('[data-join-add] button');
      add.click(); add.click();
      const pairs = () => Array.from(dialog().querySelectorAll('[data-join-pair]'));
      assert.equal(pairs().length, 2);
      assert.deepEqual(Array.from(pairs()[0].querySelectorAll('dm-select')).map((x) => /** @type {any} */ (x).value), ['ar', 'ar'], 'the next column that both have');
      assert.ok(pairs().every((p) => Array.from(p.querySelectorAll('dm-select')).every((x) => x.getAttribute('aria-label'))), 'every choice has a name');
      /** @type {any} */ (pairs()[1].querySelector('dm-button button')).click();
      assert.equal(pairs().length, 1, 'one taken away');
      make();
      const meta = await done; made.push(meta.id);
      assert.deepEqual(await values(meta.id, 'select ort, ar, antal, pris from data order by antal'), [['Boden', 2025, 1, 10], ['Boden', 2026, 2, 20], ['Kiruna', 2026, 3, 30]], 'a row a pair of place and year');
      assert.deepEqual(derived, [meta.id]);
    } finally { if (dialog()) dialog().close(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('dialogs: join, group and append stay open with what was chosen and say what is wrong', async (assert) => {
    const made = [];
    try {
      const a = await read('ort;antal\nBoden;1\nBoden;2\n', 'Ett'); made.push(a.id);
      const b = await read('ort;antal\nKiruna;3\n', 'Två'); made.push(b.id);
      // Grouped without a calculation.
      let open = await show('aggregateDialog', a.id);
      const group = /** @type {any} */ (Array.from(dialog().querySelectorAll('dm-switch')).find((x) => x.getAttribute('label') === 'ort')); group.querySelector('input').click();
      const rowsIn = () => Array.from(dialog().querySelectorAll('.dm-row')).filter((x) => x.querySelector('dm-select'));
      /** @type {any} */ (rowsIn()[0].querySelector('dm-button button')).click();
      make();
      assert.equal(await until(problem, 'what is wrong'), t('derive.err.aggs'));
      assert.ok(group.checked && open.derived.length === 0, 'what was chosen is left, and nothing was made');
      /** @type {any} */ (Array.from(dialog().querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === t('aggregate.add'))).querySelector('button').click();
      const [fn, column] = /** @type {any[]} */ (Array.from(rowsIn()[0].querySelectorAll('dm-select'))); assert.deepEqual([fn.value, column.value], ['count', ''], 'the number of rows, which all rows have');
      pick(fn, 'sum'); make(); assert.equal(await until(problem, 'what is missing'), t('derive.err.agg.column', { fn: t('agg.sum') }), 'a sum asks for its column'); pick(column, 'antal');
      make();
      const sum = await open.done; made.push(sum.id);
      assert.deepEqual(await values(sum.id, 'select * from data'), [['Boden', 3]]);
      open = await show('aggregateDialog', a.id); assert.equal(field(t('derive.name')).value, t('aggregate.default.name') + ' (2)', 'a name of its own'); dialog().close(); await open.done;
      // Appended with nothing chosen.
      open = await show('appendDialog', a.id);
      make();
      assert.equal(await until(problem, 'what is missing'), t('append.none'));
      /** @type {any} */ (Array.from(dialog().querySelectorAll('dm-switch')).find((x) => String(x.getAttribute('label')).startsWith('Två ('))).querySelector('input').click();
      make();
      const both = await open.done; made.push(both.id);
      assert.equal(both.rowCount, 3);
      // Joined with a dataset that went away meanwhile.
      const gone = await read('ort;x\nBoden;9\n', 'Borta'); made.push(gone.id);
      open = await show('joinDialog', a.id);
      pick(field(t('join.other')), gone.id);
      await until(() => Array.from(field(t('join.right.key')).control.options).some((o) => /** @type {any} */ (o).value === 'x'), 'its columns');
      await datasets.remove(gone.id);
      make();
      assert.ok(await until(problem, 'what is wrong'), 'the reason is in the dialog');
      dialog().close();
      assert.equal(await open.done, null, 'closed without a table');
    } finally { if (dialog()) dialog().close(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('recipes: several steps run together are taken back and done again as one; a run that stops keeps the steps before it, also as one', async (assert) => {
    const meta = await read('ort;antal\nBoden;1\nBoden;1\nKiruna;3\n', 'Körning');
    try {
      const bad = { op: 'finns_inte', params: {} };
      const steps = [{ op: 'replace_value', params: { column: 'ort', from: 'Boden', to: 'Luleå' } }, { op: 'remove_duplicates', params: {} }, { op: 'rename_column', params: { column: 'antal', name: 'n' } }];
      const raw = await values(meta.id, 'select ort, antal from data');
      const done = await recipes.replay(meta.id, steps);
      assert.ok(done.length === 3 && done.every((x) => x.ok), JSON.stringify(done));
      assert.deepEqual(await values(meta.id, 'select ort, n from data'), [['Luleå', 1], ['Kiruna', 3]]);
      assert.equal(recipes.undoLabel(meta.id), t('recipe.run.label', { n: 3 }));
      await recipes.undo(meta.id);
      assert.deepEqual(await values(meta.id, 'select ort, antal from data'), raw, 'all of it back with one press');
      assert.ok(!recipes.canUndo(meta.id) && (await recipes.steps(meta.id)).length === 0, 'and nothing left of it');
      await recipes.redo(meta.id);
      assert.deepEqual((await recipes.steps(meta.id)).map((s) => s.op), steps.map((s) => s.op), 'done again, with its steps');
      await recipes.undo(meta.id);
      const some = await recipes.replay(meta.id, [steps[0], bad, steps[1]]);
      assert.deepEqual(some.map((x) => x.ok), [true, false], 'it stops at the step that fails');
      assert.equal(recipes.undoLabel(meta.id), t('recipe.run.label', { n: 1 }));
      await recipes.undo(meta.id);
      await recipes.replay(meta.id, [bad, steps[0]]);
      assert.ok(!recipes.canUndo(meta.id), 'nothing done, nothing to take back');
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  });

  test('recipes: quick presses of Ångra and Gör om are done one after the other, none lost and none half done', async (assert) => {
    const meta = await read('ort;antal\nBoden;1\nKiruna;3\n', 'Snabb');
    try {
      const towns = async () => (await values(meta.id, 'select ort from data')).map((r) => r[0]).join();
      await recipes.apply(meta.id, 'replace_value', { column: 'ort', from: 'Boden', to: 'Luleå' });
      // Nobody waits between them: the second finds what the first left.
      const labels = await Promise.all([recipes.undo(meta.id), recipes.redo(meta.id), recipes.undo(meta.id), recipes.redo(meta.id)]);
      assert.ok(labels.every((x) => x && x === labels[0]), JSON.stringify(labels));
      assert.equal(await towns(), 'Luleå,Kiruna'); assert.ok(recipes.canUndo(meta.id) && !recipes.canRedo(meta.id), 'the last one was done again');
      const [one, two] = await Promise.allSettled([recipes.undo(meta.id), recipes.undo(meta.id)]);
      assert.ok(one.status === 'fulfilled' && two.status === 'rejected' && two.reason.message === t('recipe.err.nothing.undo'), 'one too many is told');
      await recipes.redo(meta.id); assert.equal(await towns(), 'Luleå,Kiruna', 'and one that failed stops nobody');
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  });
})();
