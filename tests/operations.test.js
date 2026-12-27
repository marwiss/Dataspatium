// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for cleaning operations, recipes with undo, versions, derived datasets and the profile. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const recipes = D.require('data/recipes');
  const derive = D.require('data/derive');
  const profile = D.require('data/profile');
  const created = [];
  let id = null;

  const CSV = 'kommun;kod;befolkning;andel;datum;text\n Stockholm ;0180;984 748;9,37;31/12/2024;Göteborg\nGöteborg;1480;596 841;5,68;31/12/2024;Ã–rebro\ngöteborg;1480;596 841;5,68;31/12/2024;\nMalmö;1280;362 133;3,45;2024-12-31;malmö\n';

  test('operations: rows laid under one another keep every column, and a join says what found no match', async (assert) => {
    const derive = D.require('data/derive'); const make = (name, columns, rows) => datasets.create({ name, columns, rows });
    const a = await make('Under A', [{ name: 'Ort', type: 'text' }, { name: 'n', type: 'integer' }], [['Umeå', 1], [' Luleå', 2]]);
    const b = await make('Under B', [{ name: 'ort', type: 'text' }, { name: 'n', type: 'number' }, { name: 'län', type: 'text' }], [['Umeå', 1.5, 'AC'], ['Luleå', 2.5, 'BD']]);
    const both = await derive.append([a.id, b.id], 'Båda');
    assert.deepEqual((await datasets.columns(both.id)).map((c) => [c.name, c.type]), [['Ort', 'text'], ['n', 'number'], ['län', 'text']]);
    assert.deepEqual(await datasets.query(both.id), [['Umeå', 1, null], [' Luleå', 2, null], ['Umeå', 1.5, 'AC'], ['Luleå', 2.5, 'BD']]);
    const joined = await derive.join(a.id, b.id, { keys: [['Ort', 'ort']], type: 'left', name: 'Kopplad' });
    assert.equal(joined.unmatched, 1, 'the blank before Luleå');
    assert.deepEqual((await datasets.columns(joined.id)).map((c) => c.name), ['Ort', 'n', 'n_2', 'län']);
    for (const x of [a, b, both, joined]) await datasets.remove(x.id);
  });

  test('recipes: what could be undone is there when the page has been read in again, but not what was pseudonymised', async (assert) => {
    const idb = D.require('platform/storage/idb');
    const made = await datasets.create({ name: 'Ångra sedan', columns: [{ name: 'namn', type: 'text' }, { name: 'n', type: 'integer' }], rows: [['a', 1], ['b', 2]] });
    created.push(made.id); // taken away at the end also when a line below fails: the start page is another when something is left
    const kept = async (want) => { for (let i = 0; i < 200; i++) { const x = await idb.getUndo(made.id); if (want(x)) return x; await new Promise((r) => setTimeout(r, 25)); } throw new Error('the list was not kept'); };
    // Another page: the module anew, with nothing in memory.
    const again = () => { datasets.close(made.id); datasets.notify('remote', { id: made.id, action: 'saved' }); assert.equal(recipes.canUndo(made.id), false, 'nothing in memory'); return recipes.recall(made.id); };
    await recipes.apply(made.id, 'edit_cell', { rowid: 1, column: 'n', value: 10 });
    await recipes.apply(made.id, 'change_case', { columns: ['namn'], mode: 'upper' });
    await datasets.flushSaves();
    await kept((x) => x && x.undo.length === 2);
    await again();
    assert.ok(recipes.canUndo(made.id), 'the steps are back');
    await recipes.undo(made.id);
    assert.deepEqual(await datasets.query(made.id), [['a', 10], ['b', 2]], 'a step by a copy of the file');
    await recipes.undo(made.id);
    assert.deepEqual(await datasets.query(made.id), [['a', 1], ['b', 2]], 'and one by its inverse');
    await datasets.flushSaves(); await kept((x) => x && !x.undo.length && x.redo.length === 2);
    await datasets.updateMeta(made.id, { description: 'x' });
    await again();
    // The writing that the reading in cut short leaves what was kept as it was.
    await new Promise((r) => setTimeout(r, 100)); assert.equal(((await idb.getUndo(made.id)) || { redo: [] }).redo.length, 2, 'still kept');
    await recipes.redo(made.id); await recipes.redo(made.id);
    assert.deepEqual(await datasets.query(made.id), [['A', 10], ['B', 2]], 'done again after a reading in of its own');
    await recipes.apply(made.id, 'pseudonymize', { columns: ['namn'], method: 'sequence' });
    assert.ok(recipes.canUndo(made.id), 'taken back while the page is open');
    await datasets.flushSaves(); await kept((x) => !x);
    await again();
    assert.equal(recipes.canUndo(made.id), false, 'the names are nowhere left in the browser');
    await recipes.apply(made.id, 'edit_cell', { rowid: 1, column: 'n', value: 7 });
    await datasets.flushSaves(); await kept((x) => x && x.undo.length === 1);
    // The content changed by something else than a step: the list no longer fits.
    const step = (await idb.getUndo(made.id)).undo; const handle = await datasets.ensureOpen(made.id);
    await datasets.appendLog(handle, 'comment', {}); await datasets.save(made.id); assert.ok(recipes.canUndo(made.id), 'a comment changes no rows');
    await datasets.appendLog(handle, 'refresh', {}); await datasets.save(made.id); await kept((x) => !x);
    assert.equal(recipes.canUndo(made.id), false, 'nor while the page is open');
    await idb.putUndo(made.id, { mark: { n: 1, ts: 'x', action: 'op' }, undo: step, redo: [] }, new Map());
    await again();
    assert.equal(recipes.canUndo(made.id), false, 'a list for another content is not used');
    await datasets.remove(made.id);
    assert.equal(await idb.getUndo(made.id), null);
  });

  test('recipes: an undo pressed while a step is still being written waits for it, so that done again it is in the recipe too (P-2362)', async (assert) => {
    const made = await datasets.create({ name: 'Bråttom', columns: [{ name: 'ort', type: 'text' }], rows: [['Umeå'], ['umeå']] }); created.push(made.id);
    // The rows are changed before the step is in the log: held there, as a slow computer does, the press comes in between.
    const engine = (await datasets.ensureOpen(made.id)).engine; const own = engine.insertRows; let go = () => {}; const at = new Promise((there) => {
      engine.insertRows = async function (table, ...rest) { if (table === '_log') { engine.insertRows = own; const wait = new Promise((r) => { go = () => r(undefined); }); there(undefined); await wait; } return own.call(this, table, ...rest); };
    });
    const step = recipes.apply(made.id, 'replace_value', { column: 'ort', from: 'umeå', to: 'Umeå' }); await at;
    assert.ok(recipes.canUndo(made.id)); const back = recipes.undo(made.id); await new Promise((r) => setTimeout(r, 150)); go();
    await step; await back; assert.deepEqual(await datasets.query(made.id), [['Umeå'], ['umeå']]); assert.equal((await recipes.steps(made.id)).length, 0);
    await recipes.redo(made.id); assert.deepEqual(await datasets.query(made.id), [['Umeå'], ['Umeå']]);
    assert.deepEqual((await recipes.steps(made.id)).map((x) => x.op), ['replace_value'], 'the step is in the recipe');
    // One that fails under way is no hindrance to the undo of the one before it.
    const wrong = recipes.apply(made.id, 'replace_value', { column: 'finns inte', from: 'a', to: 'b' }).then(() => '', () => 'refused'); await recipes.undo(made.id);
    assert.equal(await wrong, 'refused'); assert.deepEqual(await datasets.query(made.id), [['Umeå'], ['umeå']]);
  });

  test('recipes: an undo keeps the comments written since, and does not bring back those removed', async (assert) => {
    const comments = D.require('data/comments'); const made = await datasets.create({ name: 'Kommenterad', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] });
    const old = await comments.add(made.id, { text: 'gammal', author: 'A' }); const gone = await comments.add(made.id, { text: 'bort', author: 'A' });
    await recipes.apply(made.id, 'change_case', { columns: ['namn'], mode: 'upper' });
    await comments.add(made.id, { text: 'ny', author: 'A' }); await comments.setResolved(made.id, old.id, true); await comments.remove(made.id, gone.id);
    await recipes.undo(made.id);
    assert.deepEqual(await datasets.query(made.id), [['a']]);
    assert.deepEqual((await comments.list(made.id)).map((c) => [c.text, c.resolved]), [['gammal', true], ['ny', false]]);
    await datasets.remove(made.id);
  });

  test('operations: trim, case, replace, type change, add/rename/drop columns with undo', async (assert) => {
    const meta = await importer.run(new File([CSV], 'ops.csv'), { decimal: 'comma' }, [
      { name: 'kommun', type: 'text', include: true }, { name: 'kod', type: 'text', include: true }, { name: 'befolkning', type: 'text', include: true },
      { name: 'andel', type: 'text', include: true }, { name: 'datum', type: 'text', include: true }, { name: 'text', type: 'text', include: true },
    ], 'Operationstest');
    id = meta.id; created.push(id);
    const prev = await recipes.preview(id, 'trim', { columns: ['kommun'], squish: true });
    assert.equal(prev.rows, 1, 'trim preview');
    await recipes.apply(id, 'trim', { columns: ['kommun'], squish: true });
    assert.deepEqual((await datasets.query(id, { limit: 1 }))[0][0], 'Stockholm');
    await recipes.apply(id, 'change_case', { columns: ['kommun'], mode: 'title' });
    assert.deepEqual((await datasets.query(id)).map((r) => r[0]), ['Stockholm', 'Göteborg', 'Göteborg', 'Malmö'], 'Swedish title case');
    const rp = await recipes.preview(id, 'replace_text', { columns: ['kommun'], find: 'borg', replace: 'BORG', regex: false, caseInsensitive: false });
    assert.equal(rp.rows, 2); assert.equal(rp.samples[0].after, 'GöteBORG');
    await recipes.apply(id, 'replace_text', { columns: ['kommun'], find: '^G(.*)$', replace: 'g$1', regex: true });
    assert.equal((await datasets.query(id))[1][0], 'göteborg');
    assert.ok(recipes.canUndo(id));
    await recipes.undo(id);
    assert.equal((await datasets.query(id))[1][0], 'Göteborg', 'undo restores');
    const typed = await recipes.apply(id, 'set_type', { column: 'befolkning', type: 'integer', decimal: 'comma' });
    assert.equal(typed.rows, 4); assert.equal(typed.lost, 0);
    await recipes.apply(id, 'set_type', { column: 'andel', type: 'number', decimal: 'comma' });
    await recipes.apply(id, 'set_type', { column: 'datum', type: 'date' });
    const cols = await datasets.columns(id);
    assert.deepEqual(cols.map((c) => c.type), ['text', 'text', 'integer', 'number', 'date', 'text']);
    const row = (await datasets.query(id, { limit: 1 }))[0];
    assert.deepEqual(row.slice(2, 5), [984748, 9.37, '2024-12-31']);
    const stats = await datasets.columnStats(id, 'befolkning');
    assert.equal(stats.sum, 984748 + 596841 * 2 + 362133);
    await recipes.apply(id, 'add_column', { name: 'tusental', type: 'number', expression: 'round(befolkning / 1000.0, 1)' });
    assert.equal((await datasets.query(id, { limit: 1 }))[0][6], 984.7);
    await recipes.apply(id, 'rename_column', { column: 'tusental', name: 'tusen' });
    await recipes.apply(id, 'fix_encoding', { columns: ['text'] });
    assert.equal((await datasets.query(id))[1][5], 'Örebro', 'mojibake repaired');
    await recipes.apply(id, 'replace_value', { column: 'text', fromEmpty: true, toEmpty: false, to: 'okänd' });
    assert.equal((await datasets.query(id))[2][5], 'okänd');
    await recipes.apply(id, 'drop_columns', { columns: ['text'] });
    assert.deepEqual((await datasets.columns(id)).map((c) => c.name), ['kommun', 'kod', 'befolkning', 'andel', 'datum', 'tusen']);
    const steps = await recipes.steps(id);
    assert.ok(steps.length >= 9, 'steps logged: ' + steps.length);
    const r = await recipes.toR(id);
    assert.ok(r.includes('stringr::str_squish(') && r.includes('dm_as(') && r.includes('dm_write'), r.slice(0, 200));
    const sql = await recipes.toSQL(id);
    assert.ok(sql.includes('UPDATE data SET') && sql.includes('ALTER TABLE'), sql.slice(0, 200));
    return steps.length + ' steps';
  }, 60000);

  test('operations: rows with an empty cell in the compared column are no doubles of each other, and an old step does what it did (P-2384)', async (assert) => {
    const D2 = globalThis.Dataspatium; const query = D2.require('data/query');
    const rows = [[201, 'Eva', 'eva@exempel.se'], [202, 'Olle', null], [203, 'Eva', 'eva@exempel.se'], [205, 'Nils', null], [206, 'Karin', ' '], [202, 'Olle', null]];
    const make = () => datasets.create({ name: 'Medlemmar', columns: [{ name: 'nr', type: 'integer' }, { name: 'namn', type: 'text' }, { name: 'epost', type: 'text' }], rows });
    const names = async (ds) => (await query.select(ds.id, 'select nr from data order by rowid', { limit: 20 })).values.map((r) => r[0]);
    const ds = await make(); const old = await make(); const all = await make();
    try {
      const params = { columns: ['epost'], leaveBlank: true };
      const seen = await recipes.preview(ds.id, 'remove_duplicates', params);
      assert.deepEqual([seen.rows, seen.left], [1, 4]); assert.ok(/4/.test(seen.note), seen.note);
      const result = await recipes.apply(ds.id, 'remove_duplicates', params);
      assert.deepEqual([result.rows, result.left], [1, 4]); assert.deepEqual(await names(ds), [201, 202, 205, 206, 202], 'nobody without an address is gone');
      assert.ok(/1.*4/.test(recipes.describe('remove_duplicates', params, result)), recipes.describe('remove_duplicates', params, result));
      assert.ok((await recipes.toSQL(ds.id)).includes('NOT ("epost" is null') && (await recipes.toR(ds.id)).includes('dm_blank'));
      assert.equal((await recipes.apply(old.id, 'remove_duplicates', { columns: ['epost'] })).rows, 3); assert.deepEqual(await names(old), [201, 202, 206], 'a step kept from before');
      await recipes.apply(all.id, 'remove_duplicates', { columns: [], leaveBlank: true }); assert.deepEqual(await names(all), [201, 202, 203, 205, 206], 'whole rows that are the same are doubles, empty cells or not');
      return 'ok';
    } finally { for (const x of [ds, old, all]) await datasets.remove(x.id); }
  });

  test('operations: duplicates, delete rows, combine/split, pivot and edit cell', async (assert) => {
    const dupAll = await recipes.preview(id, 'remove_duplicates', {});
    assert.ok(typeof dupAll.rows === 'number', 'preview over all columns counts distinct rows: ' + JSON.stringify(dupAll));
    const dup = await recipes.preview(id, 'remove_duplicates', { columns: ['kod'] });
    assert.equal(dup.rows, 1);
    await recipes.apply(id, 'remove_duplicates', { columns: ['kod'] });
    assert.equal(await datasets.count(id), 3);
    await recipes.apply(id, 'combine_columns', { columns: ['kod', 'kommun'], separator: ' ', name: 'kodnamn' });
    const combined = await datasets.query(id, { limit: 1 });
    assert.equal(combined[0][combined[0].length - 1], '0180 Stockholm', 'columns: ' + (await datasets.columns(id)).map((c) => c.name).join(','));
    await recipes.apply(id, 'split_column', { column: 'kodnamn', delimiter: ' ', parts: 2 });
    const names = (await datasets.columns(id)).map((c) => c.name);
    assert.ok(names.includes('kodnamn_1') && names.includes('kodnamn_2'), names.join(','));
    await recipes.apply(id, 'drop_columns', { columns: ['kodnamn', 'kodnamn_1', 'kodnamn_2'] });
    const rows = await datasets.query(id, { withRowId: true, limit: 1 });
    await recipes.apply(id, 'edit_cell', { rowid: rows[0][0], column: 'kommun', value: 'Stockholms stad' });
    assert.equal((await datasets.query(id, { limit: 1 }))[0][0], 'Stockholms stad');
    await recipes.apply(id, 'delete_rows', { where: "kommun = 'Malmö'" });
    assert.equal(await datasets.count(id), 2);
    await recipes.apply(id, 'pivot_longer', { columns: ['befolkning', 'tusen'], namesTo: 'matt', valuesTo: 'varde' });
    assert.equal(await datasets.count(id), 4);
    assert.deepEqual((await datasets.columns(id)).map((c) => c.name), ['kommun', 'kod', 'andel', 'datum', 'matt', 'varde']);
    await recipes.apply(id, 'pivot_wider', { names: 'matt', values: 'varde' });
    assert.equal(await datasets.count(id), 2);
    assert.ok((await datasets.columns(id)).some((c) => c.name === 'befolkning'), 'wide again');
    await recipes.apply(id, 'sql', { statement: "update data set kommun = upper(kommun) where kod = '1480'" });
    assert.ok((await datasets.query(id)).some((r) => r[0] === 'GöTEBORG' || r[0] === 'GÖTEBORG'));
  }, 60000);

  test('versions, derived datasets (aggregate, join, append), clusters and profile', async (assert) => {
    const v = await datasets.snapshot(id, 'Före test');
    assert.equal(v.n, 1);
    await recipes.apply(id, 'delete_rows', { where: '1 = 1' });
    assert.equal(await datasets.count(id), 0);
    const cmp = await datasets.compareVersion(id, 1);
    assert.equal(cmp.rowsThen, 2); assert.equal(cmp.rowsNow, 0);
    await datasets.restoreVersion(id, 1);
    assert.equal(await datasets.count(id), 2, 'restored');
    const agg = await derive.aggregate(id, { groupBy: ['datum'], aggregations: [{ column: 'befolkning', fn: 'sum', as: 'summa' }, { fn: 'count', as: 'antal' }], name: 'Agg' });
    created.push(agg.id);
    const aggRows = await datasets.query(agg.id);
    assert.equal(aggRows.length, 1); assert.equal(aggRows[0][2], 2);
    const spread = await importer.runText('ort\ttal\nA\t1\nA\t2\nA\t9\nB\t4\nB\t\nB\t6\n', {}, null, 'Spridning'); created.push(spread.id);
    const middle = await derive.aggregate(spread.id, { groupBy: ['ort'], aggregations: [{ column: 'tal', fn: 'median', as: 'm' }], name: 'Median' }); created.push(middle.id);
    assert.deepEqual(await datasets.query(middle.id, { orderBy: 'ort' }), [['A', 2], ['B', 5]], 'the median of each group, a missing value left out');
    const whole = await derive.aggregate(spread.id, { groupBy: [], aggregations: [{ column: 'tal', fn: 'median', as: 'm' }], name: 'Median' }); created.push(whole.id);
    assert.deepEqual(await datasets.query(whole.id), [[4]], 'and of all rows, once');
    const refused = await derive.aggregate(spread.id, { groupBy: ['ort'], aggregations: [{ fn: 'sum' }], name: 'Fel' }).then(() => '', (err) => err.message); assert.equal(refused, D.t('derive.err.agg.column', { fn: D.t('agg.sum') }), 'a sum of all rows is nothing');
    const lookup = await importer.runText('kod\tlan\n0180\tStockholm\n1480\tVästra Götaland\n', {}, null, 'Lan');
    created.push(lookup.id);
    const joined = await derive.join(id, lookup.id, { keys: [['kod', 'kod']], type: 'left', name: 'Kopplad' });
    created.push(joined.id);
    const jcols = (await datasets.columns(joined.id)).map((c) => c.name);
    assert.ok(jcols.includes('lan'), jcols.join(','));
    assert.deepEqual((await datasets.query(joined.id, { orderBy: 'kod' })).map((r) => r[r.length - 1]), ['Stockholm', 'Västra Götaland']);
    const appended = await derive.append([id, id], 'Dubbel');
    created.push(appended.id);
    assert.equal(await datasets.count(appended.id), 4);
    const cl = await importer.runText('ort\nUmeå\numeå\nUMEÅ \nLuleå\nLuleå\n', {}, null, 'Kluster');
    created.push(cl.id);
    const clusters = await derive.clusters(cl.id, 'ort');
    assert.equal(clusters.length, 1); assert.equal(clusters[0].values.length, 3); assert.equal(clusters[0].total, 3);
    const prof = await profile.profile(cl.id);
    assert.equal(prof.rows, 5); assert.equal(prof.duplicates, 1);
    const ort = prof.columns[0];
    assert.ok(ort.warnings.some((w) => w.kind === 'whitespace') && ort.warnings.some((w) => w.kind === 'case_variants'), JSON.stringify(ort.warnings));
  }, 60000);

  test('recipes: columns put in order on a table with only one of them is no step done', async (assert) => {
    const from = await datasets.create({ name: 'Ordnad', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'integer' }, { name: 'c', type: 'integer' }], rows: [['x', 1, 2]] });
    const other = await datasets.create({ name: 'Annan', columns: [{ name: 'q', type: 'text' }, { name: 'b', type: 'integer' }], rows: [['x', 1]] });
    const like = await datasets.create({ name: 'Liknande', columns: [{ name: 'a', type: 'text' }, { name: 'c', type: 'integer' }], rows: [['x', 1]] });
    created.push(from.id, other.id, like.id);
    await recipes.apply(from.id, 'reorder_columns', { order: ['c', 'b', 'a'] });
    const steps = await recipes.steps(from.id);
    const [no] = await recipes.replay(other.id, steps);
    assert.ok(!no.ok && no.error.includes('c, a'), 'the columns it lacks are named: ' + no.error);
    assert.ok((await recipes.replay(like.id, steps))[0].ok, 'two of them can be put in order');
    assert.deepEqual((await datasets.columns(like.id)).map((x) => x.name), ['c', 'a']);
  });

  test('forms: a button beside a field with its label over it stands level with the field', async (assert) => {
    const { h } = D.require('ui/base');
    const row = (kind, attrs) => h('div', { class: kind }, h('dm-input', attrs), h('dm-button', { label: 'Sök', size: 'sm' }));
    const box = h('div', { style: 'position:absolute; left:-9000px; width:500px;' }, row('dm-row', { label: 'Sök nod' }), row('dm-row-wrap', { label: 'Sök nod' }), row('dm-row', { label: 'Sök nod', inline: '' }));
    document.body.append(box);
    try {
      const [plain, wrap, inline] = Array.from(box.children).map((r) => { const f = r.querySelector('input').getBoundingClientRect(); const b = r.querySelector('button').getBoundingClientRect(); return { within: b.top >= f.top - 4 && b.bottom <= f.bottom + 4, text: [f.top, f.bottom, b.top, b.bottom].map(Math.round).join(' ') }; });
      assert.ok(plain.within && wrap.within && inline.within, [plain, wrap, inline].map((x) => x.text).join(' | '));
    } finally { box.remove(); }
  });

  test('operations: cleanup', async (assert) => {
    for (const x of created) await datasets.remove(x);
    assert.ok(true);
  });
})();
