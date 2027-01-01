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
  const tab = async (/** @type {any} */ g, /** @type {string} */ id) => { const code = ['r', 'python', 'sql', 'cypher', 'regex'].includes(id); await g.press(t('analysera.tabs.' + (id === 'notebook' ? id : code ? 'code' : 'tools')), { inside: '.dm-center [data-areas]' }); if (code) await g.press(t('analysera.tabs.' + id), { inside: '.dm-center [data-code-tabs]' }); await wait(400); };
  /** A tool in the list to the left, or in the select where the list is put away. */
  const TOOLS = { inside: '[data-tool-list], .dm-tool-pick' };
  /** Code in the editor, as pasted. */
  const code = async (/** @type {any} */ g, /** @type {string} */ text) => { const ed = await waitFor(() => { const x = g.seen('.dm-center dm-code').find((/** @type {any} */ e) => !e.hasAttribute('readonly')); return x && x.cm ? x : null; }, 15000, 'the editor'); ed.value = text; return ed; };
  const answer = (/** @type {any} */ g) => g.read('.dm-sql-result');
  const ask = async (/** @type {any} */ g, /** @type {string} */ sql, /** @type {string|RegExp} */ says) => { await code(g, sql); await g.press(t('sql.run'), { inside: '.dm-center .dm-page-head dm-button' }); await waitFor(() => (says instanceof RegExp ? says.test(answer(g)) : answer(g).includes(says)), 15000, `"${says}"; ` + answer(g)); return answer(g); };

  step('Statistik: beskriv, jämför två grupper, välj annat', async (assert, g) => {
    const a = await has(g, w.at.made, ROOMS, 'rum.csv', 'Rumsdata'); await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-columns-pick').length, 15000, 'the form; ' + g.read()); g.say('met by: ' + g.read() + ' || right: ' + g.read('.dm-right'));
    await waitFor(() => g.seen('.dm-stats-say').length || g.seen('.dm-stats-result .dm-error').length, 10000, 'the answer by itself; ' + g.read()); g.say('says: ' + g.read('.dm-stats-result')); assert.ok(g.seen('.dm-stats-say').length, g.read('.dm-stats-result'));
    await g.press(t('stats.tool.test'), TOOLS); await wait(300); g.say('test: ' + g.read()); await g.press(t('stats.run'), { inside: '.dm-center' }); await waitFor(() => g.seen('.dm-stats-say').length || g.seen('.dm-stats-result .dm-error').length, 60000, 'the test; ' + g.read()); assert.ok(g.seen('.dm-stats-say').length, g.read('.dm-stats-result')); return g.read('.dm-stats-say');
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
    await g.press(t('analysera.tabs.tools'), { inside: '.dm-center [data-areas]' }); await g.press(t('geo.tool.buffer'), TOOLS); await wait(400); await g.press(t('geo.run'), { inside: '.dm-center' }); await waitFor(() => g.seen('.dm-tool-result dm-table').length, 20000, 'the buffer; ' + g.read()); g.say('buffer: ' + g.read());
    const d = await has(g, w.at.made, 'Kontroll av taket.\n\nTaket läcker vid skorstenen.\n', 'besiktning.txt', 'Besiktningen', { format: 'documents' }); await g.show(d, 'analysera'); await g.press(t('analysera.tabs.tools'), { inside: '.dm-center [data-areas]' }); await waitFor(() => g.seen('.dm-tool-result dm-table').length, 20000, 'the words; ' + g.read()); g.say('document: ' + g.read()); return 'ok';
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
    const a = await has(g, made, ROOMS, 'a.csv', 'Ändras'); const stats = D.require('analysis/stats'); const real = stats.describeHere; stats.describeHere = async (/** @type {any} */ params) => ({ code: '', lang: 'r', table: { columns: [{ name: 'kolumn', type: 'text' }, { name: 'n', type: 'integer' }, { name: 'medel', type: 'number' }], rows: params.columns.map((/** @type {string} */ c) => [c, 6, 7]) }, values: {}, plots: [], output: '', datasets: [] });
    try {
      await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-columns-pick').length, 15000, 'the form'); await waitFor(() => g.seen('.dm-stats-say').length, 10000, 'the answer; ' + g.read()); await g.mode('bearbeta'); await wait(300); await g.mode('analysera'); await wait(500); assert.ok(g.seen('.dm-stats-say').length, 'kept while nothing was changed');
      await g.mode('bearbeta'); await D.require('data/recipes').apply(a.id, 'add_column', { name: 'volym', type: 'number', expression: 'area * hojd' }); await g.mode('analysera'); await waitFor(() => g.read('.dm-columns-pick').includes('volym'), 10000, 'the new column'); await waitFor(() => g.read('.dm-stats-result').includes('volym'), 10000, 'an answer about the rows as they are');
    } finally { stats.describeHere = real; }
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
  test('analysera: a run that was held back after an AI\'s code says so, with a button that starts R anew', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Efter en AI'); const bridge = D.require('data/r-bridge').bridge; const real = [bridge.run, bridge.start, bridge.restart]; let anew = 0;
    bridge.start = async () => {}; bridge.restart = async () => { anew++; }; bridge.run = async () => ({ ms: 1, entries: [{ kind: 'stdout', text: 'före\n' }, D.require('data/code-commands').restarts('r', 'code.session.person')] });
    try {
      await g.show(a, 'analysera'); await tab(g, 'r'); await code(g, 'x'); await g.press(t('analysera.run'), { inside: '.dm-center .dm-page-head dm-button' }); await waitFor(() => g.seen('[data-console-restart="r"]').length, 10000, g.read('.dm-console'));
      assert.ok(g.read('.dm-console').includes(t('code.session.person', { language: 'R' })), g.read('.dm-console')); await g.press(t('analysera.restart'), { inside: '[data-console-restart] dm-button' }); await waitFor(() => anew === 1, 5000, 'R started anew');
    } finally { [bridge.run, bridge.start, bridge.restart] = real; }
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
    try { await g.press(t('graph.tool.degrees'), TOOLS); await wait(200); await g.press(t('common.run'), { inside: '.dm-center' }); await wait(300); g.shell.store.set({ selectedId: two.id }); await wait(500); go(); await wait(600); assert.equal(g.seen('.dm-tool-result dm-table').length, 0, g.read('.dm-tool-result')); } finally { tables.graphTable = real; go(); }
  }), 60000);
  test('analysera: the statistics say how many of the columns are chosen while not all are, and how many the answer covers, with the numbers of its table', (assert) => own(async (g, made) => {
    const names = Array.from({ length: 8 }, (_x, i) => 'm' + (i + 1)); const a = await has(g, made, names.join(';') + '\n1;2;3;4;5;6;7;8\n2;3;4;5;6;7;8;9\n', 'm.csv', 'Åtta mått');
    const stats = D.require('analysis/stats'); const real = stats.describeHere; const f = D.require('ui/i18n').formatNumber; const cols = ['kolumn', 'n', 'saknas', 'medel', 'q1', 'median', 'q3'].map((name, i) => ({ name, type: i ? 'number' : 'text' }));
    stats.describeHere = async (/** @type {any} */ params) => ({ code: '', lang: 'r', table: { columns: cols, rows: params.columns.map((/** @type {string} */ c) => (c === 'm1' ? [c, 64, 0, 21.140625, 13.5, 20, 28.75] : [c, 64, 0, 3.9375, 2, 4, 6])) }, values: {}, plots: [], output: '', datasets: [] });
    try {
      await g.show(a, 'analysera'); await waitFor(() => g.seen('[data-stats-change]').length, 15000, 'the form'); const picked = () => g.read('[data-stats-picked]').trim(); assert.equal(picked(), t('stats.picked', { n: 6, all: 8 }));
      const run = async () => { await wait(400); await waitFor(() => g.seen('.dm-stats-say').length, 10000, 'the answer; ' + g.read()); }; await run(); assert.equal(g.read('[data-stats-covers]').trim(), t('stats.covers', { n: 6, all: 8 }));
      const says = g.read('.dm-stats-say'); assert.ok(says.includes(t('stats.say.describe', { column: 'm1', mean: f(21.1406), q1: f(13.5), q3: f(28.75) })) && says.includes(t('stats.say.describe', { column: 'm2', mean: f(3.9375), q1: '2', q3: '6' })), says);
      // Eight columns are more than a few: told in one line, and the list opens with a field to find one, all and none (A5).
      const names8 = () => g.read('[data-stats-columns]').trim(); assert.deepEqual([names8(), g.seen('.dm-columns-pick').length], ['m1, m2 +4', 0], 'the list is closed'); await g.press(t('common.edit'), { inside: '[data-stats-change]' }); assert.equal(g.seen('.dm-columns-pick dm-switch').length, 8);
      await g.press(t('api.picker.none'), { inside: '[data-stats-every]' }); assert.deepEqual([names8(), picked()], ['', t('stats.picked', { n: 0, all: 8 })]); await g.write(t('stats.columns.find'), 'm7'); await wait(200); assert.equal(g.seen('.dm-columns-pick dm-switch').length, 1, 'the one sought'); await g.press(t('api.picker.all'), { inside: '[data-stats-every]' }); assert.deepEqual([names8(), picked()], ['m7', t('stats.picked', { n: 1, all: 8 })], 'only those in sight');
      await g.write(t('stats.columns.find'), ''); await wait(200); await g.press(t('api.picker.all'), { inside: '[data-stats-every]' }); assert.equal(picked(), t('stats.picked', { n: 8, all: 8 }), 'all are chosen'); await run(); assert.equal(g.seen('[data-stats-covers]').length, 0, 'the answer covers all');
    } finally { stats.describeHere = real; }
  }), 60000);
  test('analysera: the columns are chosen and told by the table\'s headings, the code has their own names (A4)', (assert) => own(async (g, made) => {
    const reader = D.require('data/column-names').readerOf([{ name: 'a_1', label: 'Area' }, { name: 'a_2', label: 'Area' }, { name: 'hojd', label: 'Höjd' }, { name: 'kod' }], null); assert.deepEqual(['a_1', 'a_2', 'hojd', 'kod', 'okänd'].map(reader), ['Area (a_1)', 'Area (a_2)', 'Höjd', 'kod', 'okänd'], 'two with the same heading are told apart');
    const a = await datasets.create({ name: 'Rummen', columns: [{ name: 'rum', type: 'text', label: 'Rum' }, { name: 'area_m2', type: 'number', label: 'Area m²' }, { name: 'hojd', type: 'number', label: 'Höjd (m)' }], rows: [['Kök', 12.5, 2.4], ['Hall', 7.1, 2.5], ['Sal', 30.2, 3.1], ['Bad', 5.5, 2.3]] }); made.push(a.id); await waitFor(() => named(g, 'Rummen'), 10000, 'Rummen'); const cols = await datasets.columns(a.id); const area = cols[1]; assert.ok(area.name !== 'Area m²' && area.label === 'Area m²', JSON.stringify(area));
    const stats = D.require('analysis/stats'); const real = stats.describeHere; stats.describeHere = async (/** @type {any} */ params) => ({ code: '', lang: 'r', table: { columns: ['kolumn', 'n', 'medel', 'q1', 'median', 'q3'].map((name, i) => ({ name, type: i ? 'number' : 'text' })), rows: params.columns.map((/** @type {string} */ c) => [c, 4, 13.8, 6.7, 9.8, 16.9]) }, values: {}, plots: [], output: '', datasets: [] });
    try {
      await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-columns-pick dm-switch').length === 2, 15000, 'the form'); assert.deepEqual(g.seen('.dm-columns-pick dm-switch').map((/** @type {any} */ x) => x.getAttribute('label')), ['Area m²', cols[2].label]);
      await waitFor(() => g.seen('.dm-stats-say').length, 10000, 'the answer'); await wait(500); assert.ok(g.read('.dm-stats-say').includes('Area m²') && !g.read('.dm-stats-say').includes(area.name), g.read('.dm-stats-say')); assert.ok(g.read('.dm-stats-table').includes('Area m²') && !g.read('.dm-stats-table').includes(area.name), g.read('.dm-stats-table'));
      assert.ok(stats.code('describe', { columns: [area.name] }, a, 'r').includes(area.name), 'the code has its own name');
    } finally { stats.describeHere = real; }
    await tab(g, 'regex'); const list = await waitFor(() => g.seen('dm-select').find((/** @type {any} */ x) => x.getAttribute('label') === t('regex.column')), 10000, 'the column'); await waitFor(() => list.options.length === 3, 10000, 'the columns'); assert.equal(list.options[1].value, area.name); assert.ok(list.options[1].label.startsWith('Area m² ('), list.options[1].label);
  }), 60000);
  test('analysera: the language of the code is asked for with the code, in every tool of Statistik, and is the one chosen last the next time (A6)', async (assert) => {
    const { code } = D.require('ui/last-used'); const was = localStorage.getItem(code.KEY); localStorage.removeItem(code.KEY); const way = D.require('tests/open-check'); const stats = D.require('analysis/stats'); const real = stats.run; const asked = /** @type {string[]} */ ([]);
    stats.run = async (/** @type {any} */ _tool, /** @type {any} */ _params, /** @type {any} */ _ds, /** @type {string} */ lang) => { asked.push(lang); throw new Error('no engine in the test'); };
    const fold = (/** @type {any} */ g) => g.root.querySelector('.dm-center [data-stats-code]'); const said = (/** @type {any} */ g) => (fold(g) ? fold(g).querySelector('summary').textContent : ''); const names = { r: t('stats.code', { lang: 'R' }), python: t('stats.code', { lang: 'Python' }) };
    // The code is there when the form is filled in: what explains the answer is chosen by the person.
    const filled = async (/** @type {any} */ g) => { const first = await waitFor(() => g.seen('.dm-columns-pick dm-switch')[0], 10000, 'the columns'); if (!g.seen('.dm-columns-pick dm-switch').some((/** @type {any} */ x) => x.checked)) { first.querySelector('input, button').click(); await wait(200); } };
    try {
      await own(async (g, made) => {
        const a = await has(g, made, 'rum;area;hojd\nKök;12;2\nHall;7;3\nSal;30;4\nBad;5;2\n', 'a.csv', 'Språket'); await g.show(a, 'analysera');
        for (const tool of ['describe', 'regression', 'tree', 'cluster']) { await way.analysis(g.root, 'stats', tool); await filled(g); await waitFor(() => said(g) === names.r, 10000, `${tool}: ${said(g)}`); const all = Array.from(g.root.querySelectorAll('.dm-center [data-stats-lang]')); assert.deepEqual([all.length, all.every((x) => fold(g).contains(x)), fold(g).open], [1, true, false], tool + ': one choice, folded with the code'); }
        fold(g).open = true; await wait(100); const el = /** @type {any} */ (fold(g).querySelector('[data-stats-lang]')); el.value = 'python'; el.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => said(g) === names.python, 5000, 'Python'); assert.ok(fold(g).open, 'still open');
        await g.press(t('stats.run'), { inside: '.dm-center' }); await waitFor(() => asked.length, 5000, 'run'); assert.deepEqual(asked, ['python']);
      });
      await own(async (g, made) => { const a = await has(g, made, 'rum;area\nKök;12\nHall;7\n', 'b.csv', 'Språket igen'); await g.show(a, 'analysera'); await way.analysis(g.root, 'stats', 'regression'); await filled(g); await waitFor(() => said(g) === names.python, 10000, 'the one chosen last: ' + said(g)); });
    } finally { stats.run = real; if (was === null) localStorage.removeItem(code.KEY); else localStorage.setItem(code.KEY, was); }
  }, 120000);
  test('analysera: a table with dates opens on Beskrivande and a model on Mängder, and then on what was chosen last for the kind (A2)', async (assert) => {
    const { tools } = D.require('ui/last-used'); const was = localStorage.getItem(tools.KEY); localStorage.removeItem(tools.KEY); const way = D.require('tests/open-check');
    const tool = (/** @type {any} */ g) => { const at = way.at(g.root); const id = way.toolNow(g.root); return ['stats', 'model'].includes(at) && id ? t(`${at}.tool.${id}`) : at; }; const opens = async (/** @type {any} */ g, /** @type {any} */ d, /** @type {string} */ name) => { await g.show(d, 'analysera'); await waitFor(() => tool(g) === name, 15000, `${d.name} on ${name}: ${tool(g)}`); };
    const dated = async (/** @type {any} */ g, /** @type {any} */ made) => has(g, made, 'dag;tal\n2024-01-01;1\n2024-02-01;3\n2024-03-01;4\n', 'd.csv', 'Med datum'); const house = async (/** @type {any} */ g, /** @type {any} */ made) => has(g, made, D.require('tests/house-fixture').house().text, 'a.ifc', 'Mängdhuset', { format: 'model' });
    try {
      await own(async (g, made) => {
        const d = await dated(g, made); const m = await house(g, made); await opens(g, d, t('stats.tool.describe')); await way.analysis(g.root, 'stats', 'trend'); await waitFor(() => tool(g) === t('stats.tool.trend'), 5000, 'Trend');
        await opens(g, m, t('model.tool.quantities')); await D.require('tests/open-check').tool(g.root, 'areas'); await waitFor(() => tool(g) === t('model.tool.areas'), 5000, 'Areor');
        // What another part of the app opens is not a choice of one's own.
        g.shell.store.set({ openModelTool: { datasetId: m.id, tool: 'entities' } }); await g.mode('bearbeta'); await g.mode('analysera'); await wait(500); assert.equal(tools.get('model'), 'areas');
      });
      await own(async (g, made) => { const d = await dated(g, made); const m = await house(g, made); await opens(g, d, t('stats.tool.trend')); await opens(g, m, t('model.tool.areas')); });
      tools.set('table', 'no such tool'); tools.set('model', 'no such tool'); await own(async (g, made) => { const d = await dated(g, made); const m = await house(g, made); await opens(g, d, t('stats.tool.describe')); await opens(g, m, t('model.tool.quantities')); });
    } finally { if (was === null) localStorage.removeItem(tools.KEY); else localStorage.setItem(tools.KEY, was); }
  }, 120000);
  test('analysera: the heading of the tools for a model, a layer, documents, pictures and a plan names what they work on', (assert) => own(async (g, made) => {
    const c = document.createElement('canvas'); c.width = 80; c.height = 60; /** @type {any} */ (c.getContext('2d')).fillRect(0, 0, 40, 30); const png = /** @type {Blob} */ (await new Promise((r) => c.toBlob(r, 'image/png')));
    const all = /** @type {Array<[string, string, any]>} */ ([
      ['model', 'model.tool.title', await has(g, made, D.require('tests/house-fixture').house().text, 'a.ifc', 'Namngivet hus', { format: 'model' })],
      ['geo', 'geo.title', await has(g, made, LAYER, 'b.geojson', 'Namngivet lager')],
      ['text', 'text.title', await has(g, made, 'Kontroll av taket.\n', 'c.txt', 'Namngivet dokument', { format: 'documents' })],
      ['images', 'images.title', await D.require('io/import').runFiles([new File([png], 'd.png', { type: 'image/png' })], { format: 'images' }, 'Namngiven bild')],
      ['plan', 'plan.tool.title', await datasets.create({ name: 'Namngiven plan', kind: 'plan', columns: [{ name: 'typ', type: 'text' }, { name: 'beteckning', type: 'text' }], rows: [['EB', 'B']] })]]);
    made.push(...all.map((x) => x[2].id).filter((id) => !made.includes(id))); await waitFor(() => all.every((x) => named(g, x[2].name)), 10000, 'them in the list'); const wrong = [];
    for (const [id, , ds] of all) {
      await g.show(ds, 'analysera'); const way = D.require('tests/open-check'); const head = () => g.read('.dm-center .dm-page-head h1'); const there = () => way.at(g.shell.el) === id && head().includes(t(`${id === 'images' || id === 'plan' || id === 'text' || id === 'geo' ? id : 'model'}.tool.${way.toolNow(g.shell.el)}`));
      await waitFor(there, 5000, id).catch(() => tab(g, id)); await waitFor(there, 15000, `the tools of ${id}; ` + head()); const badge = g.seen('.dm-center .dm-page-head h1 dm-badge')[0]; if (!badge || badge.textContent.trim() !== ds.name) wrong.push(`${id}: ${head()}`);
    }
    assert.deepEqual(wrong, []);
  }), 120000);
  test('analysera: a notebook\'s bin and arrows stay on their row however narrow it is', (assert) => own(async (g, made) => {
    const a = await has(g, made, ROOMS, 'a.csv', 'Smal bok'); const notebooks = D.require('analysis/notebooks'); const book = await notebooks.save(notebooks.create('Smal', a));
    try {
      g.shell.store.set({ openNotebookId: book.id }); await g.show(a, 'analysera'); await waitFor(() => g.seen('.dm-nb-cell').length === 3, 10000, 'the notebook'); const head = g.seen('.dm-center .dm-page-head')[0]; const heads = g.seen('.dm-nb-cell-head'); const middle = (/** @type {any} */ x) => { const r = x.getBoundingClientRect(); return Math.round(r.top + r.height / 2); };
      const wrong = /** @type {string[]} */ ([]);
      for (let width = 460; width >= 300; width -= 4) {
        head.style.width = width + 'px'; const own = Array.from(head.querySelectorAll('dm-button')).slice(-2); if (Math.abs(middle(own[0]) - middle(own[1])) > 2) wrong.push(`the notebook's bin at ${width}`);
        for (const x of heads) { x.style.width = width - 26 + 'px'; const at = Array.from(x.querySelectorAll('dm-badge, dm-select, dm-button')).map(middle); if (Math.max(...at) - Math.min(...at) > 2) wrong.push(`cell ${heads.indexOf(x) + 1} at ${width}`); if (width >= 356 && (x.scrollWidth > x.clientWidth + 1 || x.querySelector('dm-select').getBoundingClientRect().width < 60)) wrong.push(`no room in cell ${heads.indexOf(x) + 1} at ${width}`); }
      }
      assert.deepEqual(wrong, []);
    } finally { await notebooks.remove(book.id); }
  }), 60000);
})();
