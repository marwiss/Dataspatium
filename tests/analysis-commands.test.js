// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The analyses of Analysera as commands (P-2783, F819 a; data/analysis-runs, analysis/tool-tables): every post has what runs it, the
 * figures are the tabs' own, and what they leave out (rows without values, pages without text, areas that cross themselves) is told.
 * The statistics run in the R that comes with the app. Made-up data only, no network; every answer is compared with the register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const datasets = D.require('data/datasets'); const register = D.require('data/check-register');
  const text = (/** @type {string[]} */ ...names) => names.map((name) => ({ name, type: 'text' }));
  /** Runs an analysis and holds the answer to what it says of itself. */
  async function ask(assert, address, ds, args = {}, options = {}) {
    const got = await commands.run(address, Object.assign({ dataset: ds.id }, args), options); assert.ok(got.ok, `${address}: ${got.error}`); const r = got.result;
    assert.equal(r.status, !r.columns.length && !r.facts.length ? 'untried' : r.untried.length ? 'partly' : 'done', address);
    for (const s of [r.summary, ...r.notes, ...r.untried.map((u) => u.reason)]) assert.ok(!/^[a-z]\w*(\.\w+)+$|undefined|\{\w+\}/.test(s), `${address}: ${s}`);
    for (const row of r.rows) assert.equal(row.length, r.columns.length, address);
    return r;
  }
  const refused = async (assert, address, ds, args, word) => { const no = await commands.run(address, Object.assign({ dataset: ds.id }, args)); assert.ok(!no.ok && word.test(no.error), `${address} ${JSON.stringify(args)}: ${no.error || 'taken'}`); };
  async function made(fn) { const ids = /** @type {string[]} */ ([]); const keep = async (/** @type {any} */ p) => { const m = await p; ids.push(m.id); return datasets.get(m.id); }; try { return await fn(keep); } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); } }

  test('analysis commands: every post has what runs it, and list_analyses keeps to the dataset\'s kind (P-2783)', async (assert) => made(async (keep) => {
    const { RUNS } = await D.ensure(['analysera'], () => D.require('data/model-analysis-runs')); const posts = register.of('analysis');
    assert.deepEqual(posts.map((e) => e.address.slice(9)).sort(), Object.keys(RUNS).sort(), 'the register and the runners');
    for (const e of posts) { assert.equal(commands.check(e.parameters, e.example).join(), '', e.address + ': the example fits'); assert.ok(!Object.keys(e.parameters.properties).some((k) => ['from', 'with', 'in', 'is', 'as', 'for', 'if', 'function'].includes(k)), e.address + ': no argument is a word of Python or R'); }
    const kinds = (/** @type {string} */ name, /** @type {string} */ arg) => register.entry('analysis.' + name).parameters.properties[arg].enum; const stats = D.require('analysis/stats');
    assert.deepEqual([kinds('test', 'kind'), kinds('regression', 'kind'), kinds('words', 'language').slice().sort()], [stats.TESTS, stats.KINDS, D.require('analysis/text').LANGS.slice().sort()], 'the choices are the modules\' own');
    const docs = await keep(D.require('data/dataset-files').createDataset({ name: 'Provtext', kind: 'document', columns: text('dokument'), rows: [['a']] }));
    const own = await commands.run('list_analyses', { dataset: docs.id }); assert.ok(own.ok && own.result.analyses.length === 4 && own.result.analyses.every((a) => a.for.includes('document')), JSON.stringify(own).slice(0, 300)); return `${posts.length} analyses`;
  }));

  test('analysis commands: words, phrases and pairs of a text, and pages without text are told (P-2783)', async (assert) => made(async (keep) => {
    const columns = text('dokument').concat([{ name: 'sida', type: 'integer' }, { name: 'stycke', type: 'integer' }], text('typ', 'text')); const ds = await keep(D.require('data/dataset-files').createDataset({ name: 'Provtext', kind: 'document', columns, rows: [['a.pdf', 1, 1, 'text', 'Brandcell och brandcell'], ['a.pdf', 1, 2, 'text', 'Dörren i brandcellen'], ['b.pdf', 1, 1, 'text', 'Fönster']], meta: { documents: [{ name: 'a.pdf', pages: 2 }, { name: 'b.pdf', pages: 1 }] } }));
    const words = await ask(assert, 'analysis.words', ds, { language: 'sv' }); assert.deepEqual([words.rows[0].slice(0, 2), words.rows.some((r) => r[0] === 'och'), words.status, words.untried[0].why], [['brandcell', 2], false, 'partly', 'text'], 'the small words are left out, and page 2 has no text');
    assert.ok((await ask(assert, 'analysis.words', ds, { language: 'sv', keep_small: true })).rows.some((r) => r[0] === 'och')); assert.equal((await ask(assert, 'analysis.words', ds, { document: 'b.pdf' })).status, 'done');
    assert.deepEqual([(await ask(assert, 'analysis.keyword_in_context', ds, { word: 'brandcell' })).total, (await ask(assert, 'analysis.keyword_in_context', ds, { word: 'brandcell', whole: true })).total], [3, 2]);
    assert.ok((await ask(assert, 'analysis.word_pairs', ds, { language: 'sv' })).rows.length > 0); assert.equal((await ask(assert, 'analysis.text_summary', ds)).rows.length, 2);
    await refused(assert, 'analysis.words', ds, { document: 'c.pdf' }, /c\.pdf/); await refused(assert, 'analysis.keyword_in_context', ds, { word: '(', regex: true }, /\S/); await refused(assert, 'analysis.degrees', ds, {}, /graph/); return `${words.total} words`;
  }));

  test('analysis commands: a graph is measured, searched and read, and its layout is not saved (P-2783)', async (assert) => made(async (keep) => {
    const graph = D.require('data/graph'); const nodes = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, label: i < 3 ? 'Rum' : 'Dörr', name: 'N' + id, properties: { name: 'N' + id } })); const edge = (/** @type {string} */ id, /** @type {string} */ source, /** @type {string} */ target) => ({ id, source, target, type: 'LEDER_TILL', properties: {} });
    const ds = await keep(graph.createGraphDataset({ name: 'Provgraf', graph: { nodes, edges: [edge('1', 'a', 'b'), edge('2', 'b', 'c')], directed: true }, source: { kind: 'manual' } })); const before = JSON.stringify((await graph.nodes(ds.id)).concat([(await datasets.get(ds.id)).updatedAt]));
    for (const name of ['graph_summary', 'degrees', 'components', 'pagerank', 'communities', 'centrality', 'graph_layout']) assert.ok((await ask(assert, 'analysis.' + name, ds)).rows.length >= 4, name);
    const way = await ask(assert, 'analysis.shortest_path', ds, { start: 'a', end: 'Nc' }); assert.deepEqual(way.rows.map((r) => r[1]), ['a', 'b', 'c']); assert.equal((await ask(assert, 'analysis.shortest_path', ds, { start: 'c', end: 'a', both_ways: false })).rows.length, 0, 'against the edges there is no way');
    assert.equal((await ask(assert, 'analysis.graph_pattern', ds, { first: 'Rum', relation: 'LEDER_TILL' })).rows.length, 2); const part = await ask(assert, 'analysis.subgraph', ds, { labels: ['Rum'] }); assert.deepEqual(part.facts.map((f) => f.value), [3, 2]);
    assert.deepEqual([(await ask(assert, 'analysis.graph_table', ds)).total, (await ask(assert, 'analysis.graph_table', ds, { part: 'edges' })).total], [4, 2]); await refused(assert, 'analysis.shortest_path', ds, { start: 'a', end: 'zz' }, /zz/);
    assert.equal(JSON.stringify((await graph.nodes(ds.id)).concat([(await datasets.get(ds.id)).updatedAt])), before, 'the graph is as it was'); return `${way.rows.length} steps`;
  }));

  test('analysis commands: areas, points and pictures are reckoned with, and what could not be is told (P-2783)', async (assert) => made(async (keep) => {
    const sq = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] }); const columns = text('namn', 'geometry');
    const areas = await keep(datasets.create({ name: 'Provytor', columns, rows: [['A', sq(15, 59, 0.02)], ['B', sq(15.01, 59, 0.02)]] })); const points = await keep(datasets.create({ name: 'Provpunkter', columns: text('punkt').concat([{ name: 'lat', type: 'number' }, { name: 'lon', type: 'number' }]), rows: [['p', 59.005, 15.005], ['q', 60, 16]] }));
    const size = await ask(assert, 'analysis.measure', areas); assert.ok(size.rows.length === 2 && !size.columns.includes('geometry') && size.rows[0][size.columns.indexOf('area_km2')] > 1, JSON.stringify(size)); const geo = D.require('analysis/geo'); const own = await geo.measure(await geo.featuresOfDataset(areas.id)); assert.equal(size.rows[0][size.columns.indexOf('area_km2')], own.rows[0][own.columns.findIndex((c) => c.name === 'area_km2')], 'the tab\'s own figure');
    const inside = await ask(assert, 'analysis.points_in_areas', points, { areas: 'Provytor' }); assert.deepEqual(inside.rows.map((r) => r[inside.columns.indexOf('antal_punkter')]), [1, 0]); assert.equal((await ask(assert, 'analysis.points_in_areas', points, { areas: 'boundary:lan', each_point: true })).rows.length, 2, 'the app\'s own boundaries');
    assert.equal((await ask(assert, 'analysis.nearest', points, { to: 'Provytor' })).rows.length, 2); assert.equal((await ask(assert, 'analysis.buffer', points, { radius: 100 })).rows.length, 2); assert.equal((await ask(assert, 'analysis.dissolve', areas)).rows.length, 1); assert.equal((await ask(assert, 'analysis.simplify', areas, { tolerance: 10 })).rows.length, 2);
    const same = await ask(assert, 'analysis.overlay', areas, { other: (await keep(datasets.create({ name: 'Provytor 2', columns, rows: [['C', sq(15, 59, 0.01)]] }))).name }); assert.equal(same.rows.length, 1);
    await refused(assert, 'analysis.dissolve', areas, { by: 'län' }, /län/); await refused(assert, 'analysis.points_in_areas', points, { areas: 'boundary:marken' }, /marken/); const plain = await keep(datasets.create({ name: 'Provtabell', columns: text('a'), rows: [['x']] })); assert.deepEqual([(await ask(assert, 'analysis.measure', plain)).status], ['untried'], 'a table without places');
    const pics = await keep(D.require('data/dataset-files').createDataset({ name: 'Provbilder', kind: 'images', columns: text('fil', 'typ', 'datum'), rows: [['a.jpg', 'image/jpeg', '2026-01-02'], ['b.png', 'image/png', '']] }));
    const years = await ask(assert, 'analysis.image_overview', pics, { by: 'year' }); assert.deepEqual([years.rows[0].slice(0, 2), years.status], [['2026', 1], 'partly'], 'a picture without a day is told'); assert.equal((await ask(assert, 'analysis.image_duplicates', pics)).status, 'untried', 'pictures without thumbnails are not said to be unlike'); return `${size.total} areas`;
  }));

  test('analysis commands: the statistics run in the app\'s R with the rows left out told (P-2783)', async (assert) => made(async (keep) => {
    const number = (/** @type {string} */ name) => ({ name, type: 'number' }); const ds = await keep(datasets.create({ name: 'Provtal åäö', columns: text('år', 'grupp').concat([number('x'), number('y')]), rows: Array.from({ length: 12 }, (_v, i) => [String(2010 + i), i % 2 ? 'a' : 'b', i, i === 11 ? null : 2 * i + (i % 3)]) }));
    const trend = await ask(assert, 'analysis.trend', ds, { period: 'år', value: 'x' }, { unattended: true }); assert.deepEqual([trend.status, trend.rows.length, Math.round(trend.facts.find((f) => f.name === 'lutning').value * 1000) / 1000], ['done', 12, 1]);
    const line = await ask(assert, 'analysis.regression', ds, { target: 'y', predictors: ['x'] }); assert.ok(line.status === 'partly' && line.untried[0].why === 'rows' && line.facts.find((f) => f.name === 'n').value === 11 && line.rows.length === 2, JSON.stringify(line));
    for (const [name, args] of /** @type {any[]} */ ([['crosstab', { row: 'grupp', column: 'år' }], ['correlation', { columns: ['x', 'y'] }], ['test', { value: 'x', group: 'grupp' }], ['cluster', { columns: ['x', 'y'], groups: 2 }]])) assert.ok((await ask(assert, 'analysis.' + name, ds, args)).rows.length > 0, name);
    await refused(assert, 'analysis.trend', ds, { period: 'månad', value: 'x' }, /månad/); await refused(assert, 'analysis.test', ds, { value: 'x', kind: 't_paired' }, /second/); return `slope ${trend.facts.find((f) => f.name === 'lutning').value}`;
  }), 180000);
})();
