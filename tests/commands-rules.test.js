// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for a table's own rules (P-3325): added, listed with the app's suggestions, tried, taken away and undone, and the
 * rows that break one made a table, with the counts and the table the dialog Regler gives. A field the type does not take is refused with
 * those it takes, a condition in SQL only reads, and a rule that names a closed dataset is not told to an AI. Made-up tables. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; const FIELDS = D.require('data/commands-rules').FIELDS;
  commands.setStrict(true); const yes = { approve: async () => true };
  const run = async (/** @type {string} */ name, /** @type {any} */ args) => { const got = await commands.run(name, args, yes); if (!got.ok) throw new Error(name + ': ' + got.error); return got.result; };
  const make = (/** @type {string} */ name, /** @type {string[][]} */ columns, /** @type {any[][]} */ rows) => datasets.create({ name, columns: columns.map(([n, type]) => ({ name: n, type })), rows });
  const rulesOf = async () => D.ensure(['recipes'], () => D.require('data/rules'));
  /** With the datasets made meanwhile taken away afterwards. @param {() => Promise<any>} fn */
  async function within(fn) { const before = new Set((await datasets.list('all')).map((/** @type {any} */ d) => d.id)); try { await fn(); } finally { for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); } return 'ok'; }
  const house = () => make('Rumslista', [['rum', 'text'], ['plan', 'text'], ['yta', 'number'], ['mått', 'number']], [['Kök', '1', 12, 14], ['Hall', '1', 6, 5], ['', '2', null, null], ['  ', '2', 30, 31], ['Kök', '2', 9, 10], ['Sal, stor', '3', 60, 61]]);

  test('commands-rules: a rule of each type is added, listed in the form it was given and tried, and the change is undone', (assert) => within(async () => {
    const d = await house(); const other = await make('Planer', [['plan', 'text']], [['1'], ['2']]); const given = [
      { type: 'notnull', column: 'rum' }, { type: 'unique', columns: ['rum', 'plan'] }, { type: 'range', column: 'yta', min: 7, max: 40 }, { type: 'inset', column: 'rum', values: ['Kök', 'Hall', 'Sal, stor'] }, { type: 'not_in', column: 'rum', values: ['Hall'] },
      { type: 'regex', column: 'plan', pattern: '^\\d$' }, { type: 'format', column: 'rum', format: 'email' }, { type: 'length', column: 'rum', max: 5 }, { type: 'whitespace', column: 'rum' }, { type: 'parsable', column: 'plan', target: 'integer' }, { type: 'identifier', column: 'rum', kind: 'se_pnr' },
      { type: 'compare', column: 'yta', operator: 'lt', column2: 'mått' }, { type: 'reference', column: 'plan', dataset: other.id, ref_column: 'plan' }, { type: 'completeness', column: 'yta', min_share: 80 }, { type: 'outliers', column: 'yta', method: 'iqr', factor: 1.5 }, { type: 'sql', expression: 'yta < 50 or yta is null' }];
    assert.deepEqual(given.map((r) => r.type).sort(), Object.keys(FIELDS).sort(), 'every type');
    const no = await commands.run('add_table_rule', { dataset: d.id, rule: given[0] }); assert.ok(!no.ok && no.refused, 'never without the person'); assert.deepEqual((await run('list_table_rules', { dataset: d.id, suggested: null })).rules, []);
    const ids = []; for (const rule of given) { const made = await run('add_table_rule', { dataset: 'Rumslista', rule }); assert.ok(made.id && made.text, rule.type); ids.push(made.id); }
    // The fields of the other types may be given as null, as a program that fills in the whole form does.
    const whole = await run('add_table_rule', { dataset: d.id, rule: { type: 'notnull', column: 'yta', columns: null, min: null, max: null, values: null, expression: null } }); ids.push(whole.id);
    const listed = await run('list_table_rules', { dataset: d.id, suggested: null }); assert.deepEqual(listed.rules.map((/** @type {any} */ x) => x.rule), [...given, { type: 'notnull', column: 'yta' }]); assert.deepEqual(listed.rules.map((/** @type {any} */ x) => x.id), ids); assert.equal(listed.suggested, null); assert.equal(listed.withheld, null);

    // The counts are those of the button Kör, blanks among them (K2), and nothing is written in the history.
    const logged = async () => Number((await (await datasets.ensureOpen(d.id)).engine.exec("select count(*) from _log where action = 'validate'"))[0].values[0][0]); const was = await logged(); const got = await run('check_table_rules', { dataset: d.id, rules: null, limit: 1 });
    assert.equal(await logged(), was, 'nothing in the history'); const button = await (await rulesOf()).run(d.id); assert.equal(await logged(), was + 1, 'the button writes');
    assert.deepEqual(got.results.map((/** @type {any} */ r) => [r.id, r.ok, r.failures, r.share, r.error]), button.results.map((/** @type {any} */ r) => [r.rule.id, r.ok, r.failures, r.share, r.error || null])); assert.deepEqual([got.rows, got.passed, got.failed], [button.total, button.summary.passed, button.summary.failed]);
    const of = (/** @type {string} */ type) => got.results[given.findIndex((r) => r.type === type)]; assert.equal(of('notnull').failures, 2, 'the empty one and the one of blanks'); assert.deepEqual([of('completeness').failures, of('completeness').ok], [1, true]); assert.deepEqual([of('reference').failures, of('reference').examples], [1, [['3']]]); assert.equal(of('compare').failures, 1); assert.ok(got.results.every((/** @type {any} */ r) => r.examples.length <= 1));
    const two = await run('check_table_rules', { dataset: d.id, rules: [ids[2], ids[0]], limit: 0 }); assert.deepEqual(two.results.map((/** @type {any} */ r) => [r.id, r.examples.length]), [[ids[2], 0], [ids[0], 0]]);

    // Taken away, and back again with undo; the rule added last likewise.
    const gone = await run('delete_table_rule', { dataset: d.id, rule: ids[1] }); assert.deepEqual([gone.deleted.id, gone.left], [ids[1], given.length]); const left = async () => (await run('list_table_rules', { dataset: d.id, suggested: false })).rules.map((/** @type {any} */ x) => x.id); assert.ok(!(await left()).includes(ids[1]));
    const again = await commands.run('delete_table_rule', { dataset: d.id, rule: ids[1] }, yes); assert.deepEqual([again.ok, again.error], [false, t('commands.err.missing', { what: t('commands.what.rule'), ref: ids[1] })]);
    await run('undo', { dataset: d.id }); assert.deepEqual(await left(), ids); await run('undo', { dataset: d.id }); assert.deepEqual(await left(), ids.slice(0, -1)); assert.equal((await datasets.allRows(d.id)).length, 6, 'the rows are as they were');
  }), 90000);

  test('commands-rules: a rule that cannot be is refused with what its type takes, before the person is asked', (assert) => within(async () => {
    const d = await house(); const other = await make('Planer', [['plan', 'text']], [['1']]); let asked = 0; const add = async (/** @type {any} */ rule) => { const r = await commands.run('add_table_rule', { dataset: d.id, rule }, { approve: async () => { asked += 1; return true; } }); assert.ok(!r.ok, JSON.stringify(rule)); return r.error; };
    const has = (/** @type {string} */ said, /** @type {string} */ want) => assert.ok(said.includes(want), JSON.stringify([said, want])); const noColumn = (/** @type {string} */ c) => D.require('data/check-answer').noColumn(c, ['rum', 'plan', 'yta', 'mått'], 'Rumslista');
    has(await add({ type: 'notnull', column: 'rum', min: 3 }), t('commands.rule.odd', { type: 'notnull', odd: 'min', fields: 'column' })); has(await add({ type: 'reference', column: 'plan', dataset: other.id, refColumn: 'plan' }), t('commands.rule.odd', { type: 'reference', odd: 'refColumn', fields: 'column, dataset, ref_column' }));
    has(await add({ type: 'range', column: 'yta' }), t('commands.rule.lacks', { type: 'range', lacks: 'min / max', fields: 'column, min, max' })); has(await add({ type: 'inset', column: 'rum', values: [] }), t('commands.rule.lacks', { type: 'inset', lacks: 'values', fields: 'column, values' })); has(await add({ type: 'hittepå', column: 'rum' }), 'notnull');
    has(await add({ type: 'notnull', column: 'våning' }), noColumn('våning')); has(await add({ type: 'compare', column: 'yta', operator: 'lt', column2: 'höjd' }), noColumn('höjd')); has(await add({ type: 'reference', column: 'plan', dataset: 'Planer', ref_column: 'nivå' }), D.require('data/check-answer').noColumn('nivå', ['plan'], 'Planer'));
    has(await add({ type: 'inset', column: 'rum', values: ['a;b'] }), t('commands.rule.value', { value: 'a;b' })); has(await add({ type: 'range', column: 'yta', min: 9, max: 2 }), t('rules.err.order')); await add({ type: 'regex', column: 'rum', pattern: '(' }); await add({ type: 'sql', expression: 'yta <' });
    for (const expression of ['1); delete from data; select (1', '1) union select 1; drop table data; --', '(delete from data)']) await add({ type: 'sql', expression });
    assert.equal(asked, 0, 'nobody was asked'); assert.deepEqual((await run('list_table_rules', { dataset: d.id, suggested: null })).rules, []); assert.equal((await datasets.allRows(d.id)).length, 6);
  }), 60000);

  test('commands-rules: a rule kept by an older version is told in the commands\' form, and the suggestions are without those there are', (assert) => within(async () => {
    const d = await house(); const other = await make('Planer', [['plan', 'text']], [['1'], ['2'], ['3']]); const rules = await rulesOf();
    await rules.save(d.id, [{ id: 'gammal_1', type: 'completeness', column: 'yta', minShare: '80' }, { id: 'gammal_2', type: 'reference', column: 'plan', dataset: other.id, datasetName: 'Planer', refColumn: 'plan' }, { id: 'gammal_3', type: 'inset', column: 'rum', values: 'Kök, Hall' }, { type: 'unique', column: 'rum' }, { id: 'gammal_5', type: 'outliers', column: 'yta', method: 'sd', factor: '3' }]);
    const all = await run('list_table_rules', { dataset: d.id, suggested: true });
    assert.deepEqual(all.rules.map((/** @type {any} */ x) => x.rule), [{ type: 'completeness', column: 'yta', min_share: 80 }, { type: 'reference', column: 'plan', dataset: other.id, ref_column: 'plan' }, { type: 'inset', column: 'rum', values: ['Kök', 'Hall'] }, { type: 'unique', columns: ['rum'] }, { type: 'outliers', column: 'yta', method: 'sd', factor: 3 }]);
    const notnull = all.suggested.find((/** @type {any} */ x) => x.rule.type === 'notnull' && x.rule.column === 'plan'); assert.ok(notnull, JSON.stringify(all.suggested)); await run('add_table_rule', { dataset: d.id, rule: notnull.rule });
    assert.ok(!(await run('list_table_rules', { dataset: d.id, suggested: true })).suggested.some((/** @type {any} */ x) => x.rule.type === 'notnull' && x.rule.column === 'plan'));
    // One without an id of its own has one to be taken away with.
    const id = all.rules[3].id; assert.ok(id); await run('delete_table_rule', { dataset: d.id, rule: id }); assert.ok(!(await run('list_table_rules', { dataset: d.id, suggested: null })).rules.some((/** @type {any} */ x) => x.rule.type === 'unique'));
  }), 60000);

  test('commands-rules: the rows that break a rule are the same table as the button gives', (assert) => within(async () => {
    const d = await house(); const rules = await rulesOf(); const rule = await rules.add(d.id, { type: 'notnull', column: 'rum' }); const whole = await rules.add(d.id, { type: 'sql', expression: 'plan is not null' });
    const own = await rules.failingRows(d.id, rule); const made = await run('create_failing_rows_table', { dataset: d.id, rule: rule.id, name: null }); assert.deepEqual([made.name, made.rows, made.columns.map((/** @type {any} */ c) => c.name)], [own.name, 2, ['rum', 'plan', 'yta', 'mått']]);
    const plain = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x)); const [a, b] = [await datasets.get(own.id), await datasets.get(made.id)]; assert.deepEqual(plain(b.source), plain(a.source)); assert.equal(b.description, a.description); assert.deepEqual(plain(await datasets.allRows(made.id)), plain(await datasets.allRows(own.id)));
    assert.equal((await run('create_failing_rows_table', { dataset: d.id, rule: rule.id, name: 'Utan namn' })).name, 'Utan namn');
    const n = (await datasets.list('all')).length; const no = await commands.run('create_failing_rows_table', { dataset: d.id, rule: whole.id, name: null }, yes); assert.ok(!no.ok && no.error.includes(rules.describe(whole)), no.error); assert.equal((await datasets.list('all')).length, n, 'no empty table');
  }), 60000);

  test('commands-rules: a rule that names a closed dataset is not told to an AI, in a list, a try or an error', async (assert) => {
    await D.ensure(['flows', 'recipes', 'families'], () => null); const { SECRET, outside, connect } = D.require('tests/fixtures/closed-projects'); const world = await connect(); const rules = await rulesOf();
    try {
      const open = await make('Granrum', [['kod', 'text']], [['a'], ['zirkonkod']]); const shut = await make('Zirkonlista', [['obsidian', 'text']], [['a'], ['kryptonit']]); await world.close(shut.id);
      const own = await rules.add(open.id, { type: 'notnull', column: 'kod' }); const ref = await rules.add(open.id, { type: 'reference', column: 'kod', dataset: shut.id, datasetName: 'Zirkonlista', refColumn: 'obsidian' }); const sql = await rules.add(open.id, { type: 'sql', expression: "kod <> 'Zirkonlista'" }); const gone = await rules.add(open.id, { type: 'reference', column: 'kod', dataset: 'ds_finnsinte01', datasetName: 'Zirkonlistan förr', refColumn: 'obsidian' });
      // The person's own check has all of them, and what the reference took from the closed one lies beside the open one.
      assert.equal((await commands.run('check_table_rules', { dataset: open.id, rules: null, limit: null })).result.results.length, 4);
      // A table that is held to a closed one is closed with it, until the person takes that rule away.
      const whole = await outside('list_table_rules', { dataset: open.id, suggested: null }); assert.deepEqual([whole.ok, whole.error], [false, t('aipolicy.hidden')]); await rules.remove(open.id, ref.id);
      for (const n of [0, 1, 2]) {
        const list = await outside('list_table_rules', { dataset: open.id, suggested: true }, n); assert.ok(list.ok, list.error); assert.deepEqual(list.result.rules.map((/** @type {any} */ x) => x.id), [own.id]); assert.equal(list.result.withheld, t('aipolicy.withheld', { n: 2 })); assert.ok(!SECRET.test(JSON.stringify(list)), JSON.stringify(list));
        const got = await outside('check_table_rules', { dataset: open.id, rules: null, limit: null }, n); assert.ok(got.ok, got.error); assert.deepEqual([got.result.results.map((/** @type {any} */ x) => x.id), got.result.withheld], [[own.id], t('aipolicy.withheld', { n: 2 })]); assert.ok(!SECRET.test(JSON.stringify(got)), JSON.stringify(got));
      }
      for (const [name, args] of /** @type {Array<[string, (id: string) => any]>} */ ([['check_table_rules', (id) => ({ dataset: open.id, rules: [id], limit: null })], ['delete_table_rule', (id) => ({ dataset: open.id, rule: id })], ['create_failing_rows_table', (id) => ({ dataset: open.id, rule: id, name: null })]])) {
        const miss = await outside(name, args('rule_finnsinte')); for (const id of [gone.id, sql.id]) { const no = await outside(name, args(id)); assert.deepEqual([no.ok, String(no.error).replace(id, '')], [false, String(miss.error).replace('rule_finnsinte', '')], name); }
      }
      for (const dataset of [open.id, shut.id]) { const no = await outside('add_table_rule', { dataset, rule: { type: 'reference', column: dataset === open.id ? 'kod' : 'obsidian', dataset: dataset === open.id ? shut.id : open.id, ref_column: 'obsidian' } }); assert.ok(!no.ok && !SECRET.test(JSON.stringify(no)), JSON.stringify(no)); }
      // The values the reference rule took are out of reach for a question and for a condition.
      const table = '__dm_ref_' + String(ref.id).replace(/[^A-Za-z0-9_]/g, ''); for (const [name, args] of /** @type {Array<[string, any]>} */ ([['run_sql', { dataset: open.id, sql: `select * from temp."${table}"` }], ['add_table_rule', { dataset: open.id, rule: { type: 'sql', expression: `kod in (select v from ${table})` } }]])) { const no = await outside(name, args); assert.ok(!no.ok && no.error === t('aipolicy.hidden'), name + ': ' + JSON.stringify(no)); }
      assert.equal((await rules.list(open.id)).length, 3, 'and the ones left are all there for the person'); return 'ok';
    } finally { await world.end(); }
  }, 90000);
})();
