// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands that make a table out of others (P-2872): grouped with sums and a total, joined with the rows that found nothing
 * told, put together with a column only one has, and the spellings of one value. A column that is not there is said and nothing is made.
 * Made-up tables. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  commands.setStrict(true); const yes = { approve: async () => true };

  test('commands-tables: a table grouped, joined and put together, and the spellings of one value', async (assert) => {
    const before = new Set((await datasets.list('all')).map((d) => d.id));
    const run = async (name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
    const refused = async (name, args, text) => { const n = (await datasets.list('all')).length; const bad = await commands.run(name, args, yes); assert.ok(!bad.ok && bad.error === text, JSON.stringify([bad, text])); assert.equal((await datasets.list('all')).length, n, 'nothing made'); };
    const { noColumn } = D.require('data/check-answer');
    const rowsOf = async (id) => (await datasets.allRows(id)).map((r) => Array.from(r));
    const make = (name, columns, rows) => datasets.create({ name, columns: columns.map(([n, type]) => ({ name: n, type })), rows });
    try {
      const a = await make('Mätning A', [['ort', 'text'], ['antal', 'integer']], [['Ale', 10], ['ale ', 5], ['Borås', 20], ['Ale', 2], ['Umeå', null]]);
      const b = await make('Orter', [['namn', 'text'], ['län', 'text'], ['antal', 'integer']], [['Ale', 'Västra Götaland', 1], ['Borås', 'Västra Götaland', 2]]);

      const no = await commands.run('create_grouped_table', { dataset: a.id, measures: [{ function: 'count' }] }); assert.ok(!no.ok && no.refused, 'never without the person');
      const by = await run('create_grouped_table', { dataset: 'Mätning A', group_by: ['ort'], measures: [{ function: 'sum', column: 'antal', name: 'summa' }, { function: 'count' }], name: 'Per ort' });
      assert.deepEqual([by.name, by.rows, by.columns.map((c) => c.name).slice(0, 2)], ['Per ort', 4, ['ort', 'summa']]);
      assert.deepEqual((await rowsOf(by.id)).map((r) => r.slice(0, 3)).filter((r) => r[0] === 'Ale' || r[0] === 'Umeå'), [['Ale', 12, 2], ['Umeå', null, 1]]);
      const total = await run('create_grouped_table', { dataset: a.id, group_by: null, measures: [{ function: 'avg', column: 'antal', name: 'medel' }, { function: 'median', column: 'antal', name: 'median' }], name: null });
      assert.deepEqual([total.rows, (await rowsOf(total.id))[0].slice(0, 2)], [1, [9.25, 7.5]]);
      await refused('create_grouped_table', { dataset: a.id, group_by: ['kommun'], measures: [{ function: 'count' }] }, noColumn('kommun', ['ort', 'antal'], 'Mätning A'));
      await refused('create_grouped_table', { dataset: a.id, measures: [{ function: 'sum' }] }, t('derive.err.agg.column', { fn: t('agg.sum') }));

      const left = await run('create_joined_table', { left: a.id, right: 'Orter', keys: [{ left: 'ort', right: 'namn' }], type: null, columns: ['län'], name: null });
      assert.deepEqual([left.rows, left.unmatched, left.columns.map((c) => c.name)], [5, 2, ['ort', 'antal', 'län']]);
      const inner = await run('create_joined_table', { left: a.id, right: b.id, keys: [{ left: 'ort', right: 'namn' }], type: 'inner', name: 'Bara träffar' });
      assert.deepEqual([inner.name, inner.rows, inner.columns.map((c) => c.name)], ['Bara träffar', 3, ['ort', 'antal', 'län', 'antal_2']]);
      await refused('create_joined_table', { left: a.id, right: b.id, keys: [{ left: 'ort', right: 'ort' }] }, noColumn('ort', ['namn', 'län', 'antal'], 'Orter'));

      const both = await run('create_combined_table', { datasets: [a.id, b.id], name: 'Båda' });
      assert.deepEqual([both.rows, both.columns.map((c) => c.name)], [7, ['ort', 'antal', 'namn', 'län']]); assert.deepEqual((await rowsOf(both.id))[5], [null, 1, 'Ale', 'Västra Götaland']);

      const said = await run('create_combined_table', { datasets: [a.id, b.id], name: 'Båda med källa', source_column: 'från' }); assert.deepEqual([said.columns.map((c) => c.name), (await rowsOf(said.id)).map((r) => r[0])], [['från', 'ort', 'antal', 'namn', 'län'], Array(5).fill('Mätning A').concat(['Orter', 'Orter'])]);
      await refused('create_combined_table', { datasets: [a.id, b.id], source_column: 'Ort' }, t('op.err.column.exists', { name: 'ort' }));
      const same = await run('find_similar_values', { dataset: a.id, column: 'ort', limit: null });
      assert.deepEqual([same.truncated, same.groups], [false, [{ suggested: 'Ale', rows: 3, values: [{ value: 'Ale', rows: 2 }, { value: 'ale ', rows: 1 }] }]]);
      assert.equal((await rowsOf(a.id)).length, 5, 'what they were made of is as it was');
    } finally { for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
