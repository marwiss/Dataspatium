// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Analysera: the statistics in R, a question in SQL and one that changes, a pattern in Regex, the maps' and the
 * documents' tools, a notebook and R's console left and come back to. Then what the walk found, held to it. Own test data; nothing is
 * fetched. The graph, the model and Python have walks of their own (gang-graph, gang-model, gang-energy, gang-python).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'analysera'); const { step, end } = w;
  const datasets = D.require('data/datasets');
  const ROOMS = 'rum;typ;area;hojd\nA1;våt;12,5;2,4\nA2;våt;6,25;2,4\nA3;torr;11;2,7\nA4;torr;18;2,7\nA5;torr;21;2,6\nA6;våt;5;2,4\n';
  const LAYER = JSON.stringify({ type: 'FeatureCollection', features: [1, 2, 3].map((n) => ({ type: 'Feature', properties: { namn: 'Brunn ' + n }, geometry: { type: 'Point', coordinates: [13.1 + n / 100, 55.7] } })) });
  /** Taken in and seen in the list. */
  async function has(/** @type {any} */ g, /** @type {any} */ made, /** @type {string} */ bytes, /** @type {string} */ file, /** @type {string} */ title, options = {}) {
    const d = await take(bytes, file, options, title); made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d;
  }
  const named = (/** @type {any} */ g, /** @type {string} */ name) => g.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === name);
  const tab = async (/** @type {any} */ g, /** @type {string} */ id) => { await g.press(t('analysera.tabs.' + id), { inside: '.dm-center dm-tabs' }); await wait(400); };
  /** Code in the editor, as pasted. */
  const code = async (/** @type {any} */ g, /** @type {string} */ text) => { const ed = await waitFor(() => { const x = g.seen('.dm-center dm-code').find((/** @type {any} */ e) => !e.hasAttribute('readonly')); return x && x.cm ? x : null; }, 15000, 'the editor'); ed.value = text; return ed; };
  const answer = (/** @type {any} */ g) => g.read('.dm-sql-result');
  const ask = async (/** @type {any} */ g, /** @type {string} */ sql, /** @type {string|RegExp} */ says) => { await code(g, sql); await g.press(t('sql.run'), { inside: '.dm-center .dm-page-head dm-button' }); await waitFor(() => (says instanceof RegExp ? says.test(answer(g)) : answer(g).includes(says)), 15000, `"${says}"; ` + answer(g)); return answer(g); };

  step('Statistik: beskriv, jämför två grupper, välj annat', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum.csv', 'Rumsdata'); await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-columns-pick').length, 15000, 'the form; ' + g.read()); g.say('met by: ' + g.read() + ' || right: ' + g.read('.dm-right'));
    await g.press(t('stats.run'), { inside: '.dm-center' }); await waitFor(() => g.seen('.dm-stats-say').length || g.seen('.dm-stats-result .dm-error').length, 120000, 'the answer of R; ' + g.read()); g.say('says: ' + g.read('.dm-stats-result')); assert.ok(g.seen('.dm-stats-say').length, g.read('.dm-stats-result'));
    await g.press(t('stats.tool.test'), { inside: '.dm-center' }); await wait(300); g.say('test: ' + g.read()); await g.press(t('stats.run'), { inside: '.dm-center' }); await waitFor(() => g.seen('.dm-stats-say').length, 60000, 'the test; ' + g.read()); return g.read('.dm-stats-say');
  }, 240000);
  step('SQL: fråga med kommentar, ändra, ångra, spara', async (assert, g) => {
    await g.show(named(g, 'Rumsdata'), 'analysera'); await tab(g, 'sql'); g.say('met by: ' + g.read() + ' || right: ' + g.read('.dm-right')); g.say(await ask(g, "-- de torra\nselect rum, area from data where typ = 'torr'", /A3/)); g.say(await ask(g, 'selct 1', /./));
    g.say(await ask(g, "update data set typ = 'fuktig' where rum = 'A1'", t('sql.changed', { n: '1' }))); await g.press(t('common.undo'), { inside: '.dm-sql-result' }); await waitFor(() => answer(g).includes(t('sql.undone')), 10000, answer(g));
    const n = g.shell.store.get().datasets.length; await ask(g, 'select typ, count(*) as antal from data group by typ', /antal/); await g.press(t('sql.save.dataset'), { inside: '.dm-center' }); await waitFor(() => g.top(), 5000, 'the name'); await g.write(g.seen('dialog[open] input')[0], 'Per typ'); await g.press(/^(OK|Spara|Skapa)/, { inside: 'dialog[open]' });
    await waitFor(() => g.shell.store.get().datasets.length > n, 10000, 'it'); w.at.made.push(named(g, 'Per typ').id); return 'ok';
  });
  step('Regex, karta, dokument', async (assert, g) => {
    await g.show(named(g, 'Rumsdata'), 'analysera'); await tab(g, 'regex'); await g.write(t('regex.pattern'), '([A-Z])(\\d)'); await wait(900); g.say('regex: ' + g.read()); await g.choose(t('regex.action'), t('regex.action.extract')); await wait(600); g.say('to be: ' + g.read()); await g.press(t('regex.apply'), { inside: '.dm-center' });
    await waitFor(async () => (await datasets.columns(named(g, 'Rumsdata').id)).length > 4, 10000, 'the new columns; ' + g.read('.dm-toast')); const l = await has(g, w.at.made, LAYER, 'brunnar.geojson', 'Brunnarna'); await g.show(l, 'analysera'); await wait(900); g.say('layer: ' + g.read() + ' || ' + g.names('.dm-center').join(' | '));
    if (!g.seen('.dm-center dm-tabs').some((/** @type {any} */ x) => x.textContent.includes(t('geo.tool.buffer')))) await tab(g, 'geo'); await g.press(t('geo.tool.buffer'), { inside: '.dm-center' }); await wait(400); await g.press(t('geo.run'), { inside: '.dm-center' }); await waitFor(() => g.seen('.dm-tool-result dm-table').length, 20000, 'the buffer; ' + g.read()); g.say('buffer: ' + g.read());
    const d = await has(g, w.at.made, 'Kontroll av taket.\n\nTaket läcker vid skorstenen.\n', 'besiktning.txt', 'Besiktningen', { format: 'documents' }); await g.show(d, 'analysera'); await waitFor(() => g.seen('.dm-tool-result dm-table').length, 20000, 'the words; ' + g.read()); g.say('document: ' + g.read()); return 'ok';
  }, 180000);
  end();

  // What the walk found, held to it.
  const own = async (/** @type {(g: any, made: string[]) => Promise<void>} */ fn) => { const g = await D.require('tests/gang').start(); const made = /** @type {string[]} */ ([]); try { await fn(g, made); } finally { await g.leave(); for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); } return 'ok'; };
  const steps = (/** @type {string} */ id) => D.require('data/recipes').undoMark(id);

  test('analysera: a question in SQL that begins with a comment is answered with its rows and is no change, in the console and in a notebook', (assert) => own(async (g, made) => {
    const query = D.require('data/query'); assert.deepEqual(['-- a\nselect 1', '/* a */ -- b\n with x as (select 1) select * from x', '-- a\ndelete from data', '/* select */ update data set a = 1', 'with x as (select 1) delete from data'].map(query.reads), [true, true, false, false, false]);
    const a = await has(g, made, ROOMS, 'a.csv', 'Frågad'); const before = steps(a.id); await g.show(a, 'analysera'); await tab(g, 'sql'); await ask(g, '-- alla\nselect rum from data', /A6/); assert.equal(steps(a.id), before, 'nothing in the recipe');
    const notebooks = D.require('analysis/notebooks'); const cell = notebooks.cell('sql', '-- alla\nselect rum from data'); await notebooks.runCell({ datasetId: a.id, cells: [cell] }, cell); assert.equal(cell.outputs[0].kind, 'table', JSON.stringify(cell.outputs));
  }), 60000);
  test('analysera: a slow question does not lay its answer over a later one', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Långsam'); await g.show(a, 'analysera'); await tab(g, 'sql'); const query = D.require('data/query'); const real = query.select; let go = /** @type {any} */ (null); const waits = new Promise((r) => { go = r; });
    query.select = async (/** @type {any[]} */ ...x) => { const got = await real(...x); if (String(x[1]).includes('slow')) await waits; return got; };
    try { await code(g, "select 'slow' as svar"); await g.press(t('sql.run'), { inside: '.dm-center .dm-page-head dm-button' }); await wait(300); await ask(g, "select 'later' as svar", /later/); go(); await wait(400); assert.ok(/later/.test(answer(g)) && !/slow/.test(answer(g)), answer(g)); } finally { query.select = real; go(); }
  }), 60000);
  test('analysera: columns made in another mode are there to choose in the statistics, and an answer about the rows as they were is gone', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Ändras'); const stats = D.require('analysis/stats'); const real = stats.run; stats.run = async (/** @type {any} */ _tool, /** @type {any} */ params) => ({ code: '', lang: 'r', table: { columns: [{ name: 'kolumn', type: 'text' }, { name: 'n', type: 'integer' }, { name: 'medel', type: 'number' }], rows: params.columns.map((/** @type {string} */ c) => [c, 6, 7]) }, values: {}, plots: [], output: '', datasets: [] });
    try {
      await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-columns-pick').length, 15000, 'the form'); await g.press(t('stats.run'), { inside: '.dm-center' }); await waitFor(() => g.seen('.dm-stats-say').length, 10000, 'the answer; ' + g.read()); await g.mode('bearbeta'); await wait(300); await g.mode('analysera'); await wait(500); assert.ok(g.seen('.dm-stats-say').length, 'kept while nothing was changed');
      await g.mode('bearbeta'); await D.require('data/recipes').apply(a.id, 'add_column', { name: 'volym', type: 'number', expression: 'area * hojd' }); await g.mode('analysera'); await waitFor(() => g.read('.dm-columns-pick').includes('volym'), 10000, 'the new column'); assert.equal(g.seen('.dm-stats-say').length, 0, 'the answer of before');
    } finally { stats.run = real; }
  }), 60000);
  test('analysera: what is typed in a notebook is saved when it is left at once, and what R said is there when one comes back', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Bokens'); const notebooks = D.require('analysis/notebooks'); const book = await notebooks.save(notebooks.create('Lämnad bok', a)); const bridge = D.require('data/r-bridge').bridge; const real = [bridge.run, bridge.start];
    bridge.start = async () => {}; bridge.run = async () => ({ ms: 1, entries: [{ kind: 'stdout', text: 'svar 42\n' }] });
    try {
      g.shell.store.set({ openNotebookId: book.id }); await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-nb').length, 10000, 'the notebook; ' + g.read()); await g.press(t('nb.add.sql'), { inside: '.dm-center .dm-page-head dm-button' }); await wait(900);
      const ed = await waitFor(() => { const x = g.seen('.dm-nb-cell[data-type="sql"] dm-code').pop(); return x && x.cm ? x : null; }, 10000, 'the cell'); ed.cm.replaceSelection('select 7'); await g.mode('bearbeta'); await waitFor(async () => ((await notebooks.get(book.id)).cells.slice(-1)[0] || {}).source === 'select 7', 5000, 'what was typed, saved');
      await g.mode('analysera'); await tab(g, 'r'); await code(g, 'x'); await g.press(t('analysera.run'), { inside: '.dm-center .dm-page-head dm-button' }); await waitFor(() => g.read('.dm-console').includes('svar 42'), 10000, g.read('.dm-console')); await g.mode('bearbeta'); await wait(300); await g.mode('analysera'); await wait(500); assert.ok(g.read('.dm-console').includes('svar 42'), g.read('.dm-center').slice(0, 300));
    } finally { [bridge.run, bridge.start] = real; await notebooks.remove(book.id); }
  }), 60000);
  test('analysera: Python compares two groups only when there are two, and puts periods in their order', async (assert) => {
    const stats = D.require('analysis/stats'); const ds = { name: 'a', shortName: 'a' }; const py = (/** @type {string} */ x) => stats.code('test', { test: x, value: 'v', group: 'g' }, ds, 'python');
    assert.deepEqual(['t_two', 'wilcox', 'anova', 'kruskal'].map((x) => /exactly 2 levels/.test(py(x))), [true, true, false, false]); const trend = stats.code('trend', { period: 'm', value: 'v' }, ds, 'python'); assert.ok(/dm_period/.test(trend), trend);
    if (new URLSearchParams(location.search).get('python') !== '1') return 'the code alone';
    const a = await datasets.create({ name: 'Månader', columns: [{ name: 'm', type: 'text' }, { name: 'v', type: 'integer' }, { name: 'g', type: 'text' }], rows: [['2024-10', 4, 'a'], ['2024M2', 2, 'b'], ['Q1 2025', 5, 'c'], ['2024-2', 4, 'a'], ['2024-1', 1, 'b']] });
    try {
      const got = await stats.run('trend', { period: 'm', value: 'v', fn: 'mean' }, a, 'python'); assert.deepEqual(got.table.rows.map((/** @type {any} */ r) => [r[0], r[1]]), [['2024-01', 1], ['2024-02', 3], ['2024-10', 4], ['2025-Q1', 5]]);
      const said = async (/** @type {string} */ tool, /** @type {any} */ p) => stats.run(tool, p, a, 'python').then(() => '', (/** @type {any} */ e) => e.message); assert.equal(await said('test', { test: 't_two', value: 'v', group: 'g' }), t('stats.err.two.groups')); assert.equal(await said('trend', { period: 'g', value: 'v' }), t('stats.err.period'));
    } finally { await datasets.remove(a.id); }
    return 'run';
  }, 300000);
  test('analysera: a graph chosen while another is being measured does not get its answer', (assert) => own(async (g, made) => {
    const graph = D.require('data/graph'); const make = async (/** @type {string} */ name) => { const m = await graph.createGraphDataset({ name, graph: { nodes: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Bo' }], edges: [{ source: 'a', target: 'b' }] } }); made.push(m.id); return m; };
    const one = await make('Första nätet'); const two = await make('Andra nätet'); await waitFor(() => named(g, 'Andra nätet'), 10000, 'both'); await g.show(one, 'analysera'); await tab(g, 'graph'); const tables = D.require('analysis/tool-tables'); const real = tables.graphTable; let go = /** @type {any} */ (null); const waits = new Promise((r) => { go = r; });
    tables.graphTable = async (/** @type {any[]} */ ...x) => { const got = await real(...x); await waits; return got; };
    try { await g.press(t('graph.tool.degrees'), { inside: '.dm-center' }); await wait(200); await g.press(t('common.run'), { inside: '.dm-center' }); await wait(300); g.shell.store.set({ selectedId: two.id }); await wait(500); go(); await wait(600); assert.equal(g.seen('.dm-tool-result dm-table').length, 0, g.read('.dm-tool-result')); } finally { tables.graphTable = real; go(); }
  }), 60000);
})();
