// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for statistics without code, time series and model steps: the forms' code with names that need quoting, results
 * from R checked against values worked out by hand, saved models as recipe steps (in SQL, without an engine), period
 * parsing, change, index, moving averages and seasonal adjustment, the chart types, and the tab. Python is only exercised
 * with the real runtime (?python=1). Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const stats = D.require('analysis/stats');
  const models = D.require('data/models');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const ops = D.require('data/operations');
  const builder = D.require('viz/vega-builder');
  const rb = D.require('data/r-bridge').bridge;
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  async function make(name, columns, rows) {
    const meta = await datasets.create({ name, columns: columns.map(([n, type]) => ({ name: n, type })), rows });
    created.push(meta.id);
    return meta;
  }
  const rowsOf = async (id) => datasets.query(id, {});
  const col = (r, name) => r.table.columns.findIndex((c) => c.name === name);

  test('stats: the forms write readable code in R and Python, with names that need care', async (assert) => {
    const ds = { name: 'Min tabell', shortName: 'min_tabell' };
    const code = stats.code('regression', { kind: 'linear', target: 'pris kr', predictors: ['yta m2', 'typ'] }, ds, 'r');
    assert.ok(code.includes('dm_read("min_tabell")'), code);
    assert.ok(code.includes('`pris kr` ~ `yta m2` + `typ`'), code);
    assert.ok(!code.includes('@@'), 'no plumbing in what the user reads');
    const py = stats.code('regression', { kind: 'logistic', target: 'utfall', predictors: ['a'] }, ds, 'python');
    assert.ok(py.includes('sm.Logit') && py.includes('dm_read("min_tabell")'), py);
    for (const tool of stats.TOOLS) {
      if (tool === 'trend') { assert.ok(stats.code(tool, { period: 'a', value: 'b', fn: 'mean' }, ds, 'r').length > 20); assert.ok(stats.code(tool, { period: 'a', value: 'b', fn: 'sum' }, ds, 'python').length > 20); continue; }
      const p = { columns: ['a', 'b'], row: 'a', column: 'b', value: 'a', group: 'b', test: 't_two', target: 'a', predictors: ['b'], k: 2 };
      assert.ok(stats.code(tool, p, ds, 'r').length > 20, tool);
      assert.ok(stats.code(tool, p, ds, 'python').length > 20, tool);
    }
    // More than two classes, and decision trees (the packages come on first use).
    const multi = stats.code('regression', { kind: 'multinomial', target: 'art', predictors: ['längd', 'bredd'] }, ds, 'r');
    assert.ok(multi.includes('library(nnet)') && multi.includes('multinom(`art` ~ `längd` + `bredd`') && multi.includes('traffsakerhet'), multi);
    assert.ok(stats.code('regression', { kind: 'multinomial', target: 'art', predictors: ['a'] }, ds, 'python').includes('sm.MNLogit'));
    const tree = stats.code('tree', { target: 'art', predictors: ['a', 'b'], depth: 3 }, ds, 'r');
    assert.ok(tree.includes('library(rpart)') && tree.includes('maxdepth = 3') && tree.includes('!is.numeric(df[["art"]])'), tree);
    assert.ok(stats.code('tree', { target: 'pris', predictors: ['a'], kind: 'number' }, ds, 'r').includes('klassa <- FALSE'), 'a number');
    const pyTree = stats.code('tree', { target: 'art', predictors: ['a'], depth: 99, kind: 'class' }, ds, 'python');
    assert.ok(pyTree.includes('DecisionTreeClassifier') && pyTree.includes('max_depth=10') && pyTree.includes('klassa = True'), pyTree);
    assert.deepEqual(D.require('engines/r/packages').referenced(multi + tree).sort(), ['ggplot2', 'nnet', 'rpart'], 'the packages are found in the code');
    for (const kind of stats.TESTS) assert.ok(stats.code('test', { test: kind, value: 'a', value2: 'b', group: 'c', mu: 5 }, ds, 'r').includes('test') || kind === 'anova', kind);
    let message = '';
    try { stats.code('crosstab', { row: '' }, ds, 'r'); } catch (err) { message = err.message; }
    assert.equal(message, t('stats.err.field'));
    assert.ok(stats.code('regression', { kind: 'linear', target: 'a', predictors: ['a', 'b'] }, ds, 'r').includes('`a` ~ `b`,'), 'the target is no predictor');
    message = '';
    try { stats.code('correlation', { columns: ['a'] }, ds, 'r'); } catch (err) { message = err.message; }
    assert.equal(message, t('stats.err.two.columns'));
    return 'ok';
  });

  test('stats: R gives the values one can work out by hand, for each tool', async (assert) => {
    const rows = [];
    for (let i = 1; i <= 10; i++) rows.push([i, 2 * i + 1, i % 2 ? 'udda' : 'jämn', i <= 5 ? 'låg' : 'hög']);
    const meta = await make('Statdata', [['x', 'integer'], ['y', 'integer'], ['paritet', 'text'], ['niva', 'text']], rows);
    await rb.start();
    // Descriptive: mean 5.5, median 5.5, min 1, max 10 and 0 missing.
    const d = await stats.run('describe', { columns: ['x'] }, meta);
    const r0 = d.table.rows[0];
    assert.equal(r0[col(d, 'medel')], 5.5); assert.equal(r0[col(d, 'median')], 5.5); assert.equal(r0[col(d, 'min')], 1); assert.equal(r0[col(d, 'max')], 10); assert.equal(r0[col(d, 'saknas')], 0);
    assert.ok(near(r0[col(d, 'sd')], 3.0276503541, 1e-6), 'sd: ' + r0[col(d, 'sd')]);
    assert.ok(d.plots.length === 1, 'a histogram for one column');
    assert.ok(!d.output.includes('@@'), 'no plumbing in the printout');
    const byGroup = await stats.run('describe', { columns: ['x', 'y'], group: 'niva' }, meta);
    // The app's own reckoning gives what R gives (A3): uneven figures, holes, a lone value, a column without values, and every kind of group.
    const odd = await make('Ojämna tal', [['a', 'number'], ['b', 'integer'], ['tom', 'number'], ['ort', 'text'], ['ja', 'boolean'], ['ar', 'integer'], ['dag', 'date']],
      Array.from({ length: 23 }, (_x, i) => [i % 7 === 3 ? null : Math.sin(i * 1.7) * 1000 + i / 3, (i * i * 37) % 101 - 40, null, i % 9 === 8 ? null : ['Öster', 'Norr', 'åsen', 'Väster'][i % 4], i % 3 ? 1 : 0, i === 22 ? 1999 : 2001 + (i % 5), `2024-0${1 + (i % 3)}-15`]));
    for (const p of [{ columns: ['a', 'b'] }, { columns: ['a'] }, ...['ort', 'ja', 'ar', 'dag'].map((group) => ({ columns: ['b', 'a'], group }))]) {
      const [r, own] = [await stats.run('describe', p, odd), await stats.describeHere(p, odd)]; const name = JSON.stringify(p); assert.equal(own.code, r.code, name); assert.deepEqual(own.table.columns.map((x) => x.name), r.table.columns.map((x) => x.name), name);
      const sorted = (/** @type {any[][]} */ rows) => rows.slice().sort((x, y) => (String(x.slice(0, 2)) < String(y.slice(0, 2)) ? -1 : 1)); const [want, got] = [sorted(r.table.rows), sorted(own.table.rows)]; assert.equal(got.length, want.length, name);
      got.forEach((row, n) => row.forEach((/** @type {any} */ v, /** @type {number} */ i) => { const w = want[n][i]; assert.ok(typeof v === 'number' && typeof w === 'number' ? near(v, w, 1e-9 * Math.max(1, Math.abs(w))) : String(v) === String(w), `${name} ${own.table.columns[i].name} in row ${n}: ${v}, and R has ${w}`); }));
    }
    const bare = (await stats.describeHere({ columns: ['tom'] }, odd)).table.rows[0]; assert.deepEqual(bare, ['tom', 0, 23, null, null, null, null, null, null, null], 'a column without values');
    assert.equal(byGroup.table.rows.length, 4, 'two columns in two groups');
    assert.equal(byGroup.table.rows.find((row) => row[0] === 'hög' && row[1] === 'x')[col(byGroup, 'medel')], 8);
    // Crosstab: five odd and five even in each direction; chi² on a table of counts.
    const c = await stats.run('crosstab', { row: 'paritet', column: 'niva', percent: 'none' }, meta);
    assert.equal(c.table.rows.length, 2);
    assert.equal(c.values.sma, 1, 'every cell is expected to hold fewer than five rows');
    const shares = await stats.run('crosstab', { row: 'paritet', column: 'niva', percent: 'row' }, meta);
    assert.ok(shares.table.rows.every((x) => near(x[1] + x[2], 100, 0.2)), 'shares in the table too: ' + JSON.stringify(shares.table.rows));
    assert.ok(typeof c.values.p === 'number' && c.values.frihetsgrader === 1, JSON.stringify(c.values));
    // Correlation: y is a straight line in x.
    const corr = await stats.run('correlation', { columns: ['x', 'y'], method: 'pearson' }, meta);
    assert.ok(near(corr.table.rows[0][col(corr, 'y')], 1, 1e-9), 'perfect correlation');
    // A t-test: the groups differ by 5 with a small spread; a p-value well under 0.01.
    const tt = await stats.run('test', { test: 't_two', value: 'x', group: 'niva' }, meta);
    assert.ok(tt.values.p < 0.01, 'p: ' + tt.values.p);
    assert.ok(near(Math.abs(tt.table.rows[0][col(tt, 'skattning')] - tt.table.rows[0][col(tt, 'skattning2')]), 5), 'estimates 3 and 8');
    const one = await stats.run('test', { test: 't_one', value: 'x', mu: 5.5 }, meta);
    assert.ok(near(one.values.p, 1, 1e-9), 'the mean equals the value: ' + one.values.p);
    const paired = await stats.run('test', { test: 't_paired', value: 'y', value2: 'x' }, meta);
    assert.ok(paired.values.p < 0.001, 'paired: ' + paired.values.p);
    const anova = await stats.run('test', { test: 'anova', value: 'x', group: 'niva' }, meta);
    assert.ok(near(anova.values.p, tt.values.p, 0.01), 'anova with two groups agrees with the t-test');
    assert.equal(anova.table.rows.length, 2);
    let message = '';
    try { await stats.run('test', { test: 't_two', value: 'x', group: 'y' }, meta); } catch (err) { message = err.message; }
    assert.equal(message, t('stats.err.two.groups'), 'too many groups gets advice');
    // Clustering: two groups far apart are found, whatever their numbers.
    const far = await make('Klusterdata', [['a', 'number'], ['b', 'number']], [[1, 1], [1.1, 1], [0.9, 1.1], [50, 50], [50.1, 50], [49.9, 50.1]]);
    const k = await stats.run('cluster', { columns: ['a', 'b'], k: 2, scale: true, save: true, saveName: 'Med kluster' }, far);
    assert.deepEqual(k.table.rows.map((row) => row[col(k, 'antal')]).sort(), [3, 3]);
    assert.ok(k.values.forklarad > 0.99, 'explained: ' + k.values.forklarad);
    assert.equal(k.datasets[0].name, 'Med kluster');
    created.push(k.datasets[0].id);
    assert.ok((await datasets.columns(k.datasets[0].id)).some((c2) => c2.name === 'kluster'), 'the dataset has the cluster');
    return 'ok';
  }, 180000);

  test('stats: a regression becomes a model, and Prediktion applies it in SQL on other data, with undo and the codebook', async (assert) => {
    const rows = [];
    for (let i = 1; i <= 12; i++) rows.push([i, i % 2 ? 'a' : 'b', 3 + 2 * i + (i % 2 ? 0 : 10)]);
    const meta = await make('Modelldata', [['x', 'integer'], ['grupp', 'text'], ['y', 'number']], rows);
    const res = await stats.run('regression', { kind: 'linear', target: 'y', predictors: ['x', 'grupp'] }, meta);
    assert.ok(near(res.values.r2, 1, 1e-9), 'an exact line: ' + res.values.r2);
    const model = models.fromResult({ name: 'Priset', kind: 'linear', target: 'y', predictors: ['x', 'grupp'], table: res.table, values: res.values });
    assert.ok(near(model.intercept, 3, 1e-6), 'intercept: ' + model.intercept);
    assert.ok(near(model.terms.find((x) => x.column === 'x').coefficient, 2, 1e-6));
    const dummy = model.terms.find((x) => x.column === 'grupp');
    assert.equal(dummy.level, 'b'); assert.ok(near(dummy.coefficient, 10, 1e-6));
    assert.ok(models.describe(model).startsWith('y = 3 + 2 × x + 10 × (grupp = b)'), models.describe(model));
    assert.deepEqual(models.missing(model, [{ name: 'x' }]), ['grupp']);
    // Kept in the dataset, and it follows the file.
    await models.save(meta.id, model);
    assert.ok((await models.list()).some((m) => m.id === model.id && m.datasetId === meta.id));
    await datasets.flushSaves();
    datasets.close(meta.id);
    assert.equal((await datasets.ensureOpen(meta.id)).meta.models[0].name, 'Priset');
    // On another dataset, a level it has not seen counts as the reference.
    const other = await make('Nya data', [['x', 'integer'], ['grupp', 'text']], [[100, 'a'], [100, 'b'], [100, 'c'], [null, 'a']]);
    await recipes.apply(other.id, 'predict_model', { model, name: 'pris' });
    const out = await rowsOf(other.id);
    assert.deepEqual(out.map((r) => r[2]), [203, 213, 203, null]);
    const column = (await datasets.columns(other.id)).find((c) => c.name === 'pris');
    assert.ok(column.description.includes('Priset') && column.description.includes('R²'), 'the codebook describes the model: ' + column.description);
    assert.ok((await recipes.toSQL(other.id)).includes('grupp'), 'readable in the SQL');
    assert.ok((await recipes.toR(other.id)).includes('df[["x"]]'), 'and in R');
    await recipes.undo(other.id);
    assert.ok(!(await datasets.columns(other.id)).some((c) => c.name === 'pris'), 'undo');
    // A recipe carries the model and replays without the dataset that fitted it.
    await recipes.apply(other.id, 'predict_model', { model, name: 'pris' });
    const steps = await recipes.steps(other.id);
    const third = await make('Tredje', [['x', 'integer'], ['grupp', 'text']], [[1, 'b']]);
    await recipes.replay(third.id, steps);
    assert.equal((await rowsOf(third.id))[0][2], 15);
    let message = '';
    const lacking = await make('Saknar', [['z', 'integer']], [[1]]);
    try { await recipes.apply(lacking.id, 'predict_model', { model, name: 'pris' }); } catch (err) { message = err.message; }
    assert.equal(message, t('predict.err.columns', { columns: 'x, grupp' }));
    // Logistic: predictions are probabilities.
    const logit = await make('Utfall', [['x', 'number'], ['ja', 'text']], [[1, 'nej'], [2, 'nej'], [3, 'ja'], [4, 'nej'], [5, 'ja'], [6, 'ja'], [2.5, 'ja'], [3.5, 'nej']]);
    const lr = await stats.run('regression', { kind: 'logistic', target: 'ja', predictors: ['x'] }, logit);
    assert.deepEqual(lr.values.nivaer, ['ja', 'nej']);
    const lm = models.fromResult({ name: 'Sannolikhet', kind: 'logistic', target: 'ja', predictors: ['x'], table: lr.table, values: lr.values });
    assert.equal(lm.positive, 'nej');
    await recipes.apply(logit.id, 'predict_model', { model: lm, name: 'p' });
    const ps = (await rowsOf(logit.id)).map((r) => r[2]);
    assert.ok(ps.every((v) => v > 0 && v < 1), JSON.stringify(ps));
    await models.remove(meta.id, model.id);
    assert.ok(!(await models.list()).some((m) => m.id === model.id));
    return 'ok';
  }, 120000);

  test('timeseries: periods are understood in the formats of SDMX, PxWeb and dates', async (assert) => {
    const meta = await make('Perioder', [['tid', 'text']], [['2024M03'], ['2024M3'], ['2024-03'], ['202403'], ['2024K1'], ['2024Q1'], ['2024-Q1'], ['Q1 2024'], ['2024'], ['2024-03-15'], ['nonsens'], ['2024M13']]);
    await recipes.apply(meta.id, 'ts_period', { column: 'tid', frequency: 'auto', name: 'period' });
    const rows = await rowsOf(meta.id);
    assert.deepEqual(rows.map((r) => r[1]), ['2024-03', '2024-03', '2024-03', '2024-03', '2024-Q1', '2024-Q1', '2024-Q1', '2024-Q1', '2024', '2024-03', null, null]);
    assert.deepEqual(rows.slice(0, 1).concat(rows.slice(4, 5), rows.slice(8, 9)).map((r) => r[2]), ['2024-03-01', '2024-01-01', '2024-01-01']);
    assert.equal((await datasets.columns(meta.id)).find((c) => c.name === 'period_datum').type, 'date');
    const engine = (await datasets.ensureOpen(meta.id)).engine;
    const one = async (sql) => (await engine.exec('select ' + sql))[0].values[0][0];
    assert.equal(await one("dm_period('2024M03', 'quarter')"), '2024-Q1');
    assert.equal(await one("dm_period('2024M11', 'year')"), '2024');
    assert.equal(await one("dm_period('2024', 'month')"), null);
    assert.equal(await one("dm_period_shift('2024-Q2', -1)"), '2023-Q2');
    assert.equal(await one("dm_period(2024, 'auto')"), '2024', 'years as numbers');
    assert.ok(near(await one('dm_logistic(0)'), 0.5));
    let message = '';
    try { await recipes.apply(meta.id, 'ts_period', { column: 'tid', frequency: 'auto', name: 'period' }); } catch (err) { message = err.message; }
    assert.equal(message, t('op.err.column.exists', { name: 'period' }));
    assert.ok((await recipes.toR(meta.id)).includes('dm_period('), 'R has the same helper');
    return 'ok';
  });

  test('timeseries: a period that occurs twice in a series is compared by its mean, and a name in another case is taken', async (assert) => {
    const meta = await make('Dubbla perioder', [['Period', 'text'], ['v', 'number']], [['2023-01', 10], ['2023-01', 30], ['2024-01', 40], ['2024-01', 60]]);
    await recipes.apply(meta.id, 'ts_change', { column: 'v', period: 'Period', groups: [], compare: 'year', mode: 'absolute', name: 'skillnad' });
    assert.deepEqual((await rowsOf(meta.id)).map((r) => r[2]), [null, null, 20, 40], 'against the mean of the two');
    let said = ''; try { await recipes.apply(meta.id, 'ts_period', { column: 'Period', frequency: 'auto', name: 'period' }); } catch (err) { said = String(err.message); }
    assert.equal(said, D.t('op.err.column.exists', { name: 'period' }));
    await recipes.apply(meta.id, 'rename_column', { column: 'Period', name: 'period' });
    assert.equal((await datasets.columns(meta.id))[0].name, 'period', 'its own name in another case is no clash');
    return 'ok';
  });

  test('timeseries: change, index, moving average and rolling up, per series and out of order', async (assert) => {
    // Two series, out of order: A grows 10 a month from 100, B doubles.
    const rows = [];
    for (let m = 1; m <= 14; m++) {
      const p = `${m <= 12 ? 2023 : 2024}M${String(m <= 12 ? m : m - 12).padStart(2, '0')}`;
      rows.push([p, 'A', 100 + (m - 1) * 10]); rows.push([p, 'B', 2 ** (m - 1)]);
    }
    rows.reverse();
    const meta = await make('Serier', [['tid', 'text'], ['serie', 'text'], ['varde', 'number']], rows);
    await recipes.apply(meta.id, 'ts_change', { column: 'varde', period: 'tid', groups: ['serie'], compare: 'previous', mode: 'absolute', name: 'skillnad' });
    await recipes.apply(meta.id, 'ts_change', { column: 'varde', period: 'tid', groups: ['serie'], compare: 'previous', mode: 'percent', name: 'procent' });
    await recipes.apply(meta.id, 'ts_change', { column: 'varde', period: 'tid', groups: ['serie'], compare: 'year', mode: 'percent', name: 'arstakt' });
    await recipes.apply(meta.id, 'ts_index', { column: 'varde', period: 'tid', groups: ['serie'], base: '2023-01', name: 'index' });
    await recipes.apply(meta.id, 'ts_moving', { column: 'varde', period: 'tid', groups: ['serie'], window: 3, name: 'glidande' });
    await recipes.apply(meta.id, 'ts_moving', { column: 'varde', period: 'tid', groups: ['serie'], window: 3, centered: true, name: 'centrerad' });
    const read = async (tid, serie) => { const cols = (await datasets.columns(meta.id)).map((c) => c.name); const r = (await rowsOf(meta.id)).find((x) => x[0] === tid && x[1] === serie); return Object.fromEntries(cols.map((c, i) => [c, r[i]])); };
    const first = await read('2023M01', 'A');
    assert.equal(first.skillnad, null, 'nothing before the first period');
    assert.equal(first.glidande, null, 'only full windows');
    assert.equal(first.index, 100);
    const third = await read('2023M03', 'A');
    assert.equal(third.skillnad, 10); assert.ok(near(third.procent, 100 * 10 / 110)); assert.equal(third.glidande, 110); assert.equal(third.index, 120);
    assert.equal((await read('2023M02', 'A')).centrerad, 110, 'centred on the month');
    assert.equal((await read('2023M01', 'A')).centrerad, null);
    assert.equal(third.arstakt, null, 'no year before');
    const year = await read('2024M01', 'A');
    assert.ok(near(year.arstakt, (220 - 100) / 100 * 100), 'a year on: ' + year.arstakt);
    const b = await read('2024M02', 'B');
    assert.ok(near(b.skillnad, 2 ** 13 - 2 ** 12), 'series do not mix: ' + b.skillnad);
    let message = '';
    try { await recipes.apply(meta.id, 'ts_index', { column: 'varde', period: 'tid', groups: ['serie'], base: '1999', name: 'x' }); } catch (err) { message = err.message; }
    assert.equal(message, t('op.ts.err.base.missing', { base: '1999' }));
    // A year as base takes the mean of its months.
    await recipes.apply(meta.id, 'ts_index', { column: 'varde', period: 'tid', groups: ['serie'], base: '2023', name: 'arsindex' });
    assert.ok(near((await read('2023M01', 'A')).arsindex, 100 / 155 * 100, 1e-6), 'mean of 100..210 is 155');
    // Rolling up replaces the table, and can be undone.
    const before = (await rowsOf(meta.id)).length;
    await recipes.apply(meta.id, 'ts_aggregate', { period: 'tid', to: 'quarter', columns: ['varde'], how: 'sum', groups: ['serie'] });
    const q = await rowsOf(meta.id);
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), ['tid', 'serie', 'varde']);
    assert.equal(q.length, 10, 'five quarters in two series');
    assert.equal(q.find((r) => r[0] === '2023-Q1' && r[1] === 'A')[2], 100 + 110 + 120);
    await recipes.undo(meta.id);
    assert.equal((await rowsOf(meta.id)).length, before, 'undo');
    await recipes.apply(meta.id, 'ts_aggregate', { period: 'tid', to: 'year', columns: ['varde'], how: 'last', groups: ['serie'] });
    assert.equal((await rowsOf(meta.id)).find((r) => r[0] === '2023' && r[1] === 'A')[2], 210, 'the last value of the year');
    await recipes.undo(meta.id);
    assert.ok((await recipes.toR(meta.id)).includes('dplyr::lag'));
    assert.ok((await recipes.toSQL(meta.id)).includes('dm_period'));
    return 'ok';
  }, 60000);

  test('timeseries: seasonal adjustment through R, and the chart types', async (assert) => {
    const rows = [];
    for (let y = 2020; y <= 2023; y++) for (let m = 1; m <= 12; m++) rows.push([`${y}-${String(m).padStart(2, '0')}`, 100 + (y - 2020) * 12 + m + (m === 7 ? 30 : 0)]);
    rows.push(['2024-01', 150]);
    const meta = await make('Säsong', [['tid', 'text'], ['varde', 'number']], rows);
    await recipes.apply(meta.id, 'ts_seasonal', { column: 'varde', period: 'tid', groups: [], frequency: '12', name: 'rensad' });
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    assert.ok(['rensad', 'rensad_trend', 'rensad_sasong'].every((c) => cols.includes(c)), cols.join());
    const out = await rowsOf(meta.id);
    const get = (tid, c) => out.find((r) => r[0] === tid)[cols.indexOf(c)];
    assert.ok(get('2021-07', 'rensad_sasong') > 15, 'July stands out: ' + get('2021-07', 'rensad_sasong'));
    assert.ok(Math.abs(get('2021-07', 'rensad') - get('2021-06', 'rensad')) < 8, 'and the adjusted series does not');
    await recipes.undo(meta.id);
    const sparse = await make('Kort', [['tid', 'text'], ['varde', 'number']], [['2024-01', 1], ['2024-02', 2]]);
    await recipes.apply(sparse.id, 'ts_seasonal', { column: 'varde', period: 'tid', groups: [], frequency: '12', name: 'rensad' });
    assert.equal((await rowsOf(sparse.id))[0][2], null, 'too short: empty, not wrong');
    const holed = await make('Lucka', [['tid', 'text'], ['varde', 'number']], rows.filter((r) => r[0] !== '2022-04'));
    const gone = await recipes.apply(holed.id, 'ts_seasonal', { column: 'varde', period: 'tid', groups: [], frequency: '12', name: 'rensad' });
    assert.equal(gone.lost, 48, 'a month missing: no season by the wrong months');
    assert.ok(builder.CHART_TYPES.some((c) => c.id === 'timeseries') && builder.CHART_TYPES.some((c) => c.id === 'smallmultiples'));
    const columns = [{ name: 'tid', type: 'date' }, { name: 'serie', type: 'text' }, { name: 'varde', type: 'number' }];
    const ts = builder.defaultState('timeseries', columns);
    assert.equal(ts.x.field, 'tid'); assert.equal(ts.y.field, 'varde'); assert.equal(ts.color.field, 'serie');
    const small = builder.defaultState('smallmultiples', columns);
    assert.equal(small.facet.field, 'serie');
    assert.equal(ops.get('ts_change').group, 'timeseries');
    return 'ok';
  }, 120000);

  test('ui: the Statistik tab writes the code, runs it and keeps a regression as a model', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const buttonByText = (text) => Array.from(root.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === text);
    const tabs = () => Array.from(root.querySelectorAll('.dm-center [role="tab"], .dm-center dm-tabs button'));
    const tabByText = (text) => tabs().find((b) => b.textContent.trim() === text);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const rows = [];
      for (let i = 1; i <= 8; i++) rows.push([i, 2 * i, i <= 4 ? 'a' : 'b']);
      const meta = await make('Fliktabell', [['x', 'integer'], ['y', 'integer'], ['g', 'text']], rows);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset');
      shell.store.set({ selectedId: meta.id });
      shell.activate('analysera');
      const way = D.require('tests/open-check'); const tool = (id) => way.analysis(root, 'stats', id); await way.analysis(root, 'stats');
      assert.ok(await waitFor(() => { const c = root.querySelector('.dm-stats-code'); return c && /dm_read/.test(c.value || c.textContent || ''); }, 5000, 'the code in the form'));
      // Beskrivande answers by itself, without R and without Kör (A3).
      await waitFor(() => root.querySelectorAll('.dm-tool-result dm-table .dm-tr').length >= 2, 10000, 'the result table'); assert.ok(!buttonByText(t('stats.run')) || !buttonByText(t('stats.run')).getClientRects().length, 'no Kör to press');
      assert.ok(root.querySelector('.dm-tool-result').textContent.includes(t('stats.col.medel')), 'translated headings');
      // A regression that can be saved as a model.
      await tool('regression');
      const offered = () => Array.from(root.querySelectorAll('dm-switch')).map((x) => x.getAttribute('label'));
      await waitFor(() => offered().includes('g'), 3000, 'the predictors');
      assert.deepEqual(offered(), ['y', 'g'], 'the target does not explain itself');
      const target = Array.from(root.querySelectorAll('dm-select')).find((e) => e.getAttribute('label') === t('stats.field.target'));
      /** @type {any} */ (target).value = 'y';
      target.dispatchEvent(new Event('change', { bubbles: true }));
      assert.deepEqual(offered(), ['x', 'g'], 'and the list follows the target');
      const sw = Array.from(root.querySelectorAll('dm-switch')).find((x) => x.getAttribute('label') === 'x');
      /** @type {any} */ (sw).checked = true;
      sw.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => { const c = root.querySelector('.dm-stats-code'); return c && /lm\(`y` ~ `x`/.test(c.value || ''); }, 3000, 'the formula in the code');
      buttonByText(t('stats.run')).click();
      await waitFor(() => {
        // What the form says went wrong ends the wait and stands in the answer: a machine whose browser gives no picture of the plot is told by it.
        const wrong = root.querySelector('.dm-tool-result .dm-error'); if (wrong && wrong.textContent.trim()) throw new Error('no model: ' + wrong.textContent.trim());
        return buttonByText(t('stats.model.save'));
      }, 60000, 'the model button');
      assert.ok(root.querySelector('.dm-stats-say').textContent.includes('100'), 'a perfect line is said in plain words: ' + root.querySelector('.dm-stats-say').textContent);
      // The code stands under the answer with its plots, not over them (P-2394).
      const last = root.querySelector('.dm-tool-result').lastElementChild.getBoundingClientRect(); const code = root.querySelector('[data-stats-code]').getBoundingClientRect();
      assert.ok(last.height > 0 && code.top >= last.bottom - 1, `the code at ${code.top}, the answer ends at ${last.bottom}`);
      // Another choice after the run: the result says that it belongs to the earlier ones.
      const stale = root.querySelector('[data-stats-stale]');
      assert.equal(stale.hidden, true);
      const more = Array.from(root.querySelectorAll('dm-switch')).find((x) => x.getAttribute('label') === 'g');
      /** @type {any} */ (more).checked = true; more.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(stale.hidden, false, 'said so');
      // Each tool keeps its latest result (G66).
      await tool('describe');
      await waitFor(() => root.querySelector('.dm-tool-result').textContent.includes(t('stats.col.medel')), 3000, 'the first result again');
      await tool('regression');
      await waitFor(() => buttonByText(t('stats.model.save')), 3000, 'and the regression again');
      // A test of two groups starts with a column that has two values, and the result names them.
      await tool('test');
      const group = await waitFor(() => Array.from(root.querySelectorAll('dm-select')).find((e) => e.getAttribute('label') === t('stats.field.group.required')), 3000, 'the group');
      assert.equal(/** @type {any} */ (group).value, 'g');
      buttonByText(t('stats.run')).click();
      const said = await waitFor(() => root.querySelector('.dm-stats-say'), 60000, 'the sentence');
      assert.ok(said.textContent.startsWith(t('stats.say.means', { column: 'x', a: '2,5', ga: 'a', b: '6,5', gb: 'b' })), said.textContent);
      assert.ok(!/p-värde\s*p /.test(root.querySelector('.dm-tool-result dm-kv').textContent), 'p is said once');
      // A dataset made of the result stands beside: the one analysed stays chosen and the result on the page.
      const chosen = shell.store.get().selectedId;
      const beside = await datasets.create({ name: 'Statistikens tabell', columns: [{ name: 'a', type: 'integer' }], rows: [[1]], source: { kind: 'derived' } });
      try {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === beside.id), 5000, 'the new one listed');
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(shell.store.get().selectedId, chosen);
        assert.ok(root.querySelector('.dm-stats-say'), 'the result stands');
      } finally { await datasets.remove(beside.id); }
      // Taking the code to the console.
      buttonByText(t('stats.code.open')).click();
      await waitFor(() => { const r = shell.store.get().pendingCode; return r === null || r === undefined; }, 3000, 'the code taken');
      return 'ok';
    } finally { root.remove(); }
  }, 180000);

  test('stats: Python gives the same results when the runtime is there', async (assert) => {
    const params = new URLSearchParams(location.search);
    const catalog = D.require('engines/python/catalog');
    if (params.get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached';
    const rows = [];
    for (let i = 1; i <= 10; i++) rows.push([i, 2 * i + 1, i <= 5 ? 'a' : 'b']);
    const meta = await make('Pystat', [['x', 'integer'], ['y', 'integer'], ['g', 'text']], rows);
    const d = await stats.run('describe', { columns: ['x'] }, meta, 'python'); const own = await stats.describeHere({ columns: ['x'] }, meta, 'python'); assert.equal(own.code, d.code); own.table.rows[0].forEach((/** @type {any} */ v, /** @type {number} */ i) => assert.ok(v === d.table.rows[0][i] || near(v, d.table.rows[0][i], 1e-9), `${own.table.columns[i].name}: ${v}, and Python has ${d.table.rows[0][i]}`));
    assert.equal(d.table.rows[0][col(d, 'medel')], 5.5);
    const r = await stats.run('regression', { kind: 'linear', target: 'y', predictors: ['x'] }, meta, 'python');
    assert.ok(near(r.values.r2, 1, 1e-9), JSON.stringify(r.values));
    const model = models.fromResult({ name: 'Py', kind: 'linear', target: 'y', predictors: ['x'], table: r.table, values: r.values, lang: 'python' });
    assert.ok(near(model.intercept, 1, 1e-6) && near(model.terms[0].coefficient, 2, 1e-6), JSON.stringify(model));
    const tt = await stats.run('test', { test: 't_two', value: 'x', group: 'g' }, meta, 'python');
    assert.ok(tt.values.p < 0.01);
    const dummy = await stats.run('regression', { kind: 'linear', target: 'y', predictors: ['g'] }, meta, 'python');
    const dm = models.fromResult({ name: 'Py2', kind: 'linear', target: 'y', predictors: ['g'], table: dummy.table, values: dummy.values, lang: 'python' });
    assert.equal(dm.terms[0].column, 'g'); assert.equal(dm.terms[0].level, 'b');
    return 'ok';
  }, 240000);

  test('stats: a plot from Python is shown as an image from a data: address, so its images, styles and links never enter the page', (assert) => {
    const { plotNode } = D.require('ui/analysis/stats-panel');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="80">'
      + '<style>rect { fill: url(https://example.invalid/fill.png) }</style><image href="https://example.invalid/x" width="10" height="10"/>'
      + '<a xlink:href="https://example.invalid/go"><rect width="5" height="5"/></a></svg>';
    const node = plotNode({ kind: 'plot', svg, width: 100, height: 80 });
    assert.equal(node.tagName, 'IMG');
    assert.ok(node.src.startsWith('data:image/svg+xml'), 'a data: address: ' + node.src.slice(0, 40));
    assert.equal(decodeURIComponent(node.src.slice(node.src.indexOf(',') + 1)), svg, 'the SVG travels whole inside the address');
    const holder = document.createElement('div');
    document.body.appendChild(holder);
    try {
      holder.appendChild(node);
      assert.equal(holder.querySelectorAll('image, style, a, svg').length, 0, 'nothing of the SVG is a node in the page');
    } finally { holder.remove(); }
    assert.ok(plotNode({ png: 'iVBORw0KGgo=' }).src.startsWith('data:image/png;base64,'), 'a PNG only');
    assert.equal(plotNode({}).tagName, 'P', 'no plot');
    return 'ok';
  });

  test('recipes: every operation reads as a sentence or its name, never as its id', async (assert) => {
    const ops = D.require('data/operations');
    const raw = ops.list().map((op) => op.id).filter((id) => {
      try { return recipes.describe(id, { columns: ['a'], column: 'a', name: 'b' }, { rows: 1 }) === id; } catch (_e) { return false; }
    });
    assert.equal(raw.join(', '), '', 'no raw ids');
    const text = recipes.describe('ts_change', { column: 'varde', period: 'tid', groups: ['serie', 'kon'], compare: 'year', mode: 'percent', name: 'arstakt' });
    assert.ok(text.includes('arstakt') && text.includes('varde') && text.includes('serie, kon') && !text.includes('{'), text);
    const roll = recipes.describe('ts_aggregate', { period: 'tid', to: 'quarter', how: 'sum', columns: ['varde'] }, { rows: 4 });
    assert.ok(roll.includes('varde') && roll.includes('4') && !roll.includes('{') && !roll.includes('op.'), roll);
    assert.ok(recipes.describe('predict_model', { model: { name: 'Modell A' }, name: 'p' }).includes('Modell A'));
    assert.equal(recipes.describe('graph_add_node', { id: 'n1' }), D.t('op.graph_add_node'));
    return 'ok';
  });
  test('op-dialog: every option and field of every operation has a text in the UI language', async (assert) => {
    const ops = D.require('data/operations');
    const dialog = D.require('ui/op-dialog');
    const raw = [];
    for (const op of ops.list()) {
      for (const p of op.params || []) {
        if (dialog.paramLabel(op.id, p) === p.name) raw.push(`${op.id}.${p.name}`);
        for (const v of Array.isArray(p.options) ? p.options : []) {
          if (/[a-z]/i.test(String(v)) && dialog.optionLabel(p, v, op.id) === String(v)) raw.push(`${op.id}.${p.name}=${v}`);
        }
      }
    }
    assert.equal(raw.join(', '), '', 'no raw names');
    const to = ops.get('ts_aggregate').params.find((p) => p.name === 'to');
    assert.equal(dialog.optionLabel(to, 'quarter', 'ts_aggregate'), D.t('op.ts_aggregate.to.quarter'));
    const mode = ops.get('ts_change').params.find((p) => p.name === 'mode');
    assert.equal(dialog.optionLabel(mode, 'absolute', 'ts_change'), D.t('op.ts_change.mode.absolute'));
    return 'ok';
  });
  test('op-dialog: only columns the step can use are offered, a value rather than a code is chosen, and the new name is free', async (assert) => {
    const meta = await make('Val i formuläret', [['Period', 'text'], ['Kod', 'integer'], ['Värde', 'number'], ['Ort', 'text']], [['2024-01', 1, 2.5, 'A']]);
    const columns = await datasets.columns(meta.id); const dialog = D.require('ui/op-dialog');
    const shown = async (opId, read) => { const done = dialog.open({ datasetId: meta.id, opId, columns }); await new Promise((r) => setTimeout(r, 200)); const el = Array.from(document.querySelectorAll('dialog')).filter((d) => d.open).pop(); try { return read(el); } finally { el.close(); await Promise.race([done, new Promise((r) => setTimeout(r, 500))]); } };
    const picks = await shown('ts_aggregate', (el) => Array.from(el.querySelectorAll('.dm-columns-pick')).map((p) => p.querySelectorAll('dm-switch').length));
    assert.deepEqual(picks, [2, 4], 'numbers under Värden, every column under Per serie');
    assert.equal(await shown('ts_index', (el) => el.querySelector('dm-select').value), 'Värde');
    assert.equal(await shown('ts_period', (el) => el.querySelector('dm-input').value), 'period_2');
    // P-1337: the columns the app makes are read by name, but for where the name is what is changed; a table keeps its own.
    const names = async (kind, opId) => { const columns2 = [{ name: 'vaning', label: 'vaning', type: 'text' }]; const done = dialog.open({ datasetId: meta.id, kind, opId, columns: columns2 }); await new Promise((r) => setTimeout(r, 200)); const el = Array.from(document.querySelectorAll('dialog')).filter((d) => d.open).pop(); try { const sel = el.querySelector('dm-select'); return opId === 'drop_columns' ? el.querySelector('.dm-columns-pick dm-switch').getAttribute('label') : sel.options.map((o) => o.label).join(); } finally { el.close(); await Promise.race([done, new Promise((r) => setTimeout(r, 500))]); } };
    const type = ` (${t('type.text')})`;
    assert.deepEqual([await names('model', 'drop_columns'), await names('model', 'rename_column'), await names('table', 'drop_columns')], [t('colname.vaning') + type, 'vaning' + type, 'vaning' + type]);
    return 'ok';
  });
  test('op-dialog: the step Prediction picks a saved model in the real dialog, and the options read as text', async (assert) => {
    const opDialog = D.require('ui/op-dialog');
    const meta = await make('Dialogmodell', [['x', 'integer'], ['grupp', 'text']], [[10, 'a'], [20, 'b']]);
    const model = { id: 'dialog-model', name: 'Dialogens modell', kind: 'linear', target: 'y', predictors: ['x'], intercept: 1, terms: [{ column: 'x', level: null, coefficient: 2 }], metrics: { n: 2, r2: 1, aic: null } };
    await models.save(meta.id, model);
    const opened = async () => {
      let dialog = null;
      for (let i = 0; i < 100 && !dialog; i++) { await wait(30); dialog = Array.from(document.querySelectorAll('dialog[open]')).pop() || null; }
      assert.ok(dialog, 'the dialog opened');
      return dialog;
    };
    const press = (dialog, last) => {
      const buttons = dialog.querySelectorAll('.dm-dialog-actions dm-button button');
      /** @type {HTMLElement} */ (buttons[last ? buttons.length - 1 : 0]).click();
    };
    const columns = await datasets.columns(meta.id);
    const done = opDialog.open({ datasetId: meta.id, opId: 'predict_model', columns });
    const dialog = await opened();
    const pick = /** @type {any} */ (dialog.querySelector('dm-select'));
    await waitFor(() => pick.options && pick.options.length > 1, 5000, 'the saved models');
    assert.ok(pick.options.some((o) => o.label.includes('Dialogens modell')), 'the model is listed');
    pick.value = model.id;
    pick.dispatchEvent(new Event('change', { bubbles: true }));
    press(dialog, true);
    assert.ok(await done, 'applied');
    assert.deepEqual((await rowsOf(meta.id)).map((r) => r[2]), [21, 41], 'calculated');
    const steps = await recipes.steps(meta.id);
    const step = steps[steps.length - 1];
    assert.equal(step.op, 'predict_model');
    assert.equal(step.params.model.name, 'Dialogens modell', 'the step carries a copy');
    assert.equal(step.params.model.datasetId, undefined, 'without the dataset that fitted it');
    assert.ok(step.description.includes('Dialogens modell') && step.description !== 'predict_model', step.description);
    const again = opDialog.open({ datasetId: meta.id, opId: 'ts_aggregate', columns });
    const roll = await opened();
    const labels = Array.from(roll.querySelectorAll('dm-select')).flatMap((sel) => (/** @type {any} */ (sel).options || []).map((o) => o.label));
    assert.ok(labels.includes(t('op.ts_aggregate.to.quarter')) && labels.includes(t('op.ts_aggregate.how.sum')), 'option texts: ' + labels.join(', '));
    assert.ok(!labels.includes('quarter') && !labels.includes('sum'), 'no raw values');
    press(roll, false);
    await again;
    const part = opDialog.open({ datasetId: meta.id, opId: 'round_numbers', columns, preset: { columns: [columns.find((c) => /^(integer|number)$/.test(c.type)).name], decimals: 1.5 } }); const round = await opened();
    press(round, true); await new Promise((r) => setTimeout(r, 100)); const wrong = round.querySelector('[data-op-error]').textContent;
    assert.equal(wrong, t('op.err.whole', { fields: t('op.round_numbers.decimals') }), 'a part of a decimal is said'); press(round, false); await part;
    return 'ok';
  });
  test('viz: the chart types Tidsserie and Små multipler really draw one line per series', async (assert) => {
    const render = D.require('viz/render');
    const rows = [];
    for (const serie of ['Alfa', 'Beta', 'Gamma']) for (let m = 1; m <= 6; m++) rows.push([`2024-0${m}-01`, serie, m * (serie === 'Alfa' ? 1 : serie === 'Beta' ? 2 : 3)]);
    const columns = [['tid', 'date'], ['serie', 'text'], ['varde', 'number']];
    const meta = await make('Diagramserier', columns, rows);
    const cols = columns.map(([name, type]) => ({ name, type }));
    const lines = (svg) => (svg.match(/mark-line role-mark/g) || []).length;
    const size = (svg) => Number((svg.match(/<svg[^>]*[ ]width="([0-9.]+)"/) || [])[1] || 0);
    const line = await (await render.toBlob({ kind: 'vega', datasetId: meta.id, vega: { state: builder.defaultState('timeseries', cols) } }, 'svg', { width: 600 })).text();
    assert.equal(lines(line), 3, 'one line per series');
    assert.ok(size(line) > 100, 'has a size: ' + size(line));
    assert.ok(['Alfa', 'Beta', 'Gamma'].every((name) => line.includes(name)), 'the legend names the series');
    const small = await (await render.toBlob({ kind: 'vega', datasetId: meta.id, vega: { state: builder.defaultState('smallmultiples', cols) } }, 'svg', { width: 800 })).text();
    assert.equal(lines(small), 3, 'one small chart per series');
    assert.ok(['Alfa', 'Beta', 'Gamma'].every((name) => small.includes(name)), 'each panel is named');
    assert.ok(size(small) > 100, 'has a size: ' + size(small));
    return 'ok';
  }, 60000);
  test('stats: a time series opens on Beskrivande like every table, and the button stands in the fields\' row (A2)', async (assert) => {
    const rows = Array.from({ length: 12 }, (_, i) => [`2024-${String(i + 1).padStart(2, '0')}-01`, i * 2]);
    const meta = await make('Serie för inspektören', [['tid', 'date'], ['varde', 'number']], rows);
    const { tools } = D.require('ui/last-used'); const was = localStorage.getItem(tools.KEY); localStorage.removeItem(tools.KEY);
    const store = { get: () => ({ datasets: [meta], selectedId: meta.id }), set() {} };
    const panel = D.require('ui/analysis/stats-panel').create({ ui: { button: D.require('ui/basic').button, icon: D.require('ui/icons').icon }, store, shell: { log() {} } });
    if (was !== null) localStorage.setItem(tools.KEY, was);
    const { body } = panel.center();
    for (let i = 0; i < 100 && !panel.state.columnsFor; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(panel.state.columnsFor, meta.id, 'the columns are read'); assert.equal(panel.state.tool, 'describe');
    for (let i = 0; i < 100 && !body[1].querySelector('.dm-row-end dm-button'); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(panel.inspector()[0].title, D.require('ui/i18n').t('stats.tool.describe'));
    assert.ok(body[1].querySelector('.dm-row-end dm-button'), 'Kör beside the fields');
    panel.destroy();
    return 'ok';
  });
  test('stats: the answer stands first with a sentence in plain words, and the code is folded under it and stays as it was left (P-2394)', async (assert) => {
    const meta = await make('Priser', [['ort', 'text'], ['pris', 'number'], ['yta', 'number']], [['A', 900, 1], ['A', 1000, 2], ['B', 1100, 3], ['B', 1824, 4]]);
    const store = { get: () => ({ datasets: [meta], selectedId: meta.id }), set() {} }; const real = stats.run; const realHere = stats.describeHere; const say = D.require('ui/i18n').formatNumber;
    const panel = D.require('ui/analysis/stats-panel').create({ ui: { button: D.require('ui/basic').button, icon: D.require('ui/icons').icon }, store, shell: { log() {} } });
    const host = document.createElement('div'); document.body.append(host);
    /** One run with this table for an answer. */
    const answer = async (names, rows, values = {}) => {
      stats.run = async () => ({ code: 'x', lang: 'r', table: { columns: names.map((name) => ({ name, type: typeof rows[0][names.indexOf(name)] === 'number' ? 'number' : 'text' })), rows }, values, plots: [], output: '', datasets: [] }); stats.describeHere = async () => stats.run();
      await panel.run(); const el = host.querySelector('.dm-stats-say'); return el ? el.textContent : '';
    };
    try {
      host.append(...panel.center().body);
      const fold = await waitFor(() => /** @type {any} */ (host.querySelector('[data-stats-code]')), 5000, 'the code');
      const result = host.querySelector('.dm-tool-result');
      assert.ok(result.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING, 'the answer above the code');
      assert.equal(fold.open, false, 'folded'); assert.equal(fold.querySelector('summary').textContent, t('stats.code', { lang: 'R' }));
      const cols = ['kolumn', 'n', 'saknas', 'medel', 'q1', 'median', 'q3'];
      assert.equal(await answer(cols, [['pris', 4, 0, 1206, 975, 1050, 1281]]), t('stats.say.describe', { column: 'pris', mean: say(1206), q1: say(975), q3: say(1281) }));
      assert.ok((await answer(cols, [['pris', 5, 0, 9000, 975, 1050, 1281]])).endsWith(t('stats.say.describe.skew', { median: say(1050) })), 'a few that pull the average are said');
      assert.equal(await answer(cols, [['pris', 2, 0, 950, 925, 950, 975]]), t('stats.say.mean', { column: 'pris', mean: say(950) }), 'two values have no usual range');
      assert.equal(await answer(cols, [['pris', 0, 4, null, null, null, null]]), '', 'nothing is said of a column without values');
      assert.equal(await answer(['grupp', ...cols], [['A', 'pris', 2, 0, 950, 925, 950, 975], ['B', 'pris', 2, 0, 1462, 1281, 1462, 1643]]), t('stats.say.groups', { column: 'pris', ga: 'B', a: say(1462), gb: 'A', b: say(950) }));
      assert.ok((await answer(cols, ['a', 'b', 'c', 'd'].map((x) => [x, 4, 0, 1, 1, 1, 1]))).endsWith(t('stats.say.rest')), 'three are spoken of');
      // Opened by the person it stays open when the form is changed.
      host.querySelector('[data-stats-code]').querySelector('summary').click(); await waitFor(() => panel.state.codeOpen, 3000, 'opened');
      panel.state.tool = 'correlation'; host.replaceChildren(...panel.center().body);
      await waitFor(() => host.querySelector('[data-stats-code]') && /** @type {any} */ (host.querySelector('[data-stats-code]')).open, 5000, 'still open');
      assert.ok((await answer(['kolumn', 'pris', 'yta'], [['pris', 1, 0.9], ['yta', 0.9, 1]])).startsWith(t('stats.say.pair.up', { a: 'pris', b: 'yta', r: say(0.9) })));
      assert.ok((await answer(['kolumn', 'pris', 'yta'], [['pris', 1, -0.8], ['yta', -0.8, 1]])).startsWith(t('stats.say.pair.down', { a: 'pris', b: 'yta', r: say(-0.8) })));
      assert.ok((await answer(['kolumn', 'pris', 'yta'], [['pris', 1, 0.1], ['yta', 0.1, 1]])).startsWith(t('stats.say.pair.weak', { a: 'pris', b: 'yta', r: say(0.1) })));
    } finally { stats.run = real; stats.describeHere = realHere; panel.destroy(); host.remove(); }
    return 'ok';
  });
  test('stats: Beskrivande answers at once without R, follows each choice, draws one column, and waits for Kör when the table is very large (A3)', async (assert) => {
    const n = 100000; const rows = Array.from({ length: n }, (_x, i) => [(i * 7919) % 10007, Math.sin(i) * 50, ['a', 'b', 'c'][i % 3]]); const meta = await make('Stor tabell', [['hel', 'integer'], ['tal', 'number'], ['grupp', 'text']], rows);
    let said = meta; const store = { get: () => ({ datasets: [said], selectedId: meta.id }), set() {} }; const real = stats.run; stats.run = async () => { throw new Error('R was asked'); };
    const panel = D.require('ui/analysis/stats-panel').create({ ui: { button: D.require('ui/basic').button, icon: D.require('ui/icons').icon }, store, shell: { log() {} } }); const host = document.createElement('div'); document.body.append(host);
    const row = () => host.querySelector('.dm-row-end'); const field = (/** @type {string} */ label) => /** @type {any} */ (Array.from(host.querySelectorAll('dm-select, dm-switch')).find((x) => x.getAttribute('label') === label)); const answer = () => panel.state.result;
    try {
      panel.state.tool = 'describe'; const at = performance.now(); host.append(...panel.center().body); await waitFor(answer, 20000, 'the answer'); const took = Math.round(performance.now() - at);
      assert.deepEqual([answer().table.rows.length, row().hidden, answer().table.rows[0][1]], [2, true, n]);
      field(t('stats.field.group')).value = 'grupp'; field(t('stats.field.group')).dispatchEvent(new Event('change')); await waitFor(() => answer() && answer().table.rows.length === 6, 20000, 'per group');
      field('hel').checked = false; field('hel').dispatchEvent(new Event('change')); await waitFor(() => answer() && answer().table.rows.length === 3 && host.querySelector('.dm-stats-result img'), 30000, 'one column, drawn'); assert.equal(host.querySelector('.dm-stats-result img').getAttribute('alt'), t('stats.describe.plot', { column: 'tal' }));
      field('tal').checked = false; field('tal').dispatchEvent(new Event('change')); await waitFor(() => !answer(), 5000, 'nothing chosen'); field('tal').checked = true;
      // Said to have very many rows: nothing is reckoned before Kör.
      said = Object.assign({}, meta, { rowCount: 90000000 }); field('tal').dispatchEvent(new Event('change')); await wait(300); assert.deepEqual([row().hidden, answer()], [false, null]); row().querySelector('button').click(); await waitFor(answer, 20000, 'when asked');
      return `two columns of ${n} rows in ${took} ms`;
    } finally { stats.run = real; panel.destroy(); host.remove(); }
  }, 120000);
  test('analysera: with no dataset Statistik is the tab that opens, and the tabs keep their order (P-2394)', async (assert) => {
    const person = D.require('tests/person'); const p = await person.start();
    try {
      p.shell.store.set({ selectedId: null }); await p.shell.activate('analysera');
      const tabs = await waitFor(() => { const all = Array.from(p.root.querySelectorAll('.dm-center dm-tabs')[0]?.querySelectorAll('[role="tab"]') || []); return all.length > 2 ? all : null; }, 8000, 'the tabs');
      assert.equal(tabs.find((x) => x.getAttribute('aria-selected') === 'true').textContent.trim(), t('analysera.tabs.tools')); assert.equal(D.require('tests/open-check').at(p.root), 'stats');
      assert.deepEqual(tabs.map((x) => x.textContent.trim()), ['tools', 'code', 'notebook'].map((id) => t('analysera.tabs.' + id)));
      assert.ok(p.root.querySelector('.dm-center').textContent.includes(t('stats.needs')), 'and it says what is needed');
    } finally { await p.leave(); }
    return 'ok';
  }, 60000);
  test('stats: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  });
})();
