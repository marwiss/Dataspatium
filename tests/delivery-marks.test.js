// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a delivery plan that is ticked off (P-3336): the marks and their days (data/delivery-marks), the commands
 * (data/commands-deliveries), that no step for an AI approves or takes an approval away, and the card in Kontrollera. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets');
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 30000) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } return v; };
  /** A plan of three deliveries and an empty row. */
  async function plan(/** @type {string} */ name) {
    await D.ensure(['recipes', 'issues', 'flows']); const columns = D.require('data/delivery-plan').tableOf([]).columns; const at = (/** @type {Record<string, string>} */ x) => columns.map((/** @type {any} */ c) => x[c.name] || null);
    return datasets.create({ name, columns, rows: [at({ leverans: 'A-modell', datum: '2027-03-01', format: 'IFC4' }), at({}), at({ leverans: 'Ritningar', format: 'PDF/A' }), at({ leverans: 'K-modell', datum: '2027-04-01', format: 'IFC4' })] });
  }
  const short = (/** @type {any[]} */ list) => list.map((x) => [x.leverans, x.state, x.day]);

  test('deliveries: each is received, approved or missing with its day, as steps that undo takes back (P-3336)', async (assert) => {
    const d = await plan('Leveranser avprickade'); const marks = D.require('data/delivery-marks'); const recipes = D.require('data/recipes');
    try {
      assert.equal(JSON.stringify(marks.NEEDED), JSON.stringify(D.require('data/delivery-plan').NEEDED), 'the same plan in both modules');
      let list = await marks.read(d.id); assert.deepEqual(short(list), [['A-modell', '', ''], ['Ritningar', '', ''], ['K-modell', '', '']], 'nothing said and nothing concluded; the empty row is no delivery'); const columns = (await datasets.columns(d.id)).length;
      const put = async (/** @type {number} */ i, /** @type {string} */ mark, /** @type {string} */ day) => { await marks.mark(d.id, list[i], mark, day); list = await marks.read(d.id); return short(list)[i]; };
      assert.deepEqual(await put(0, 'mottagen', '2027-03-02'), ['A-modell', 'mottagen', '2027-03-02']); assert.equal((await datasets.columns(d.id)).length, columns + 3, 'the three days are columns of the table');
      assert.deepEqual(await put(0, 'godkand', '2027-03-05'), ['A-modell', 'godkand', '2027-03-05']); assert.equal(list[0].marks.mottagen, '2027-03-02', 'the day it came stays');
      assert.deepEqual(await put(2, 'saknas', '2027-04-02'), ['K-modell', 'saknas', '2027-04-02']); assert.deepEqual(await put(2, 'mottagen', '2027-04-09'), ['K-modell', 'mottagen', '2027-04-09'], 'it came late'); assert.deepEqual(await put(2, 'saknas', '2027-04-10'), ['K-modell', 'saknas', '2027-04-10'], 'missing after all');
      assert.equal(list[2].marks.mottagen, ''); assert.deepEqual(await put(2, 'saknas', ''), ['K-modell', '', ''], 'taken away'); assert.deepEqual(short(list)[1], ['Ritningar', '', ''], 'the others are left alone');
      await assert.throws(() => marks.mark(d.id, list[1], 'mottagen', '2027-02-30'), /./); await assert.throws(() => marks.mark(d.id, list[1], 'klar', '2027-02-01'), /./);
      const undone = await recipes.undo(d.id); assert.ok(undone); assert.deepEqual(short(await marks.read(d.id))[2], ['K-modell', 'saknas', '2027-04-10'], 'undo');
      const other = await datasets.create({ name: 'Ingen plan', columns: [{ name: 'a', type: 'text' }], rows: [['1']] }); try { await assert.throws(() => marks.read(other.id), /leverans, datum, format/); } finally { await datasets.remove(other.id); }
    } finally { await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('deliveries: an AI marks received and missing, and no way of its approves a delivery or takes an approval away (P-3336)', async (assert) => {
    const d = await plan('Leveranser för AI'); const marks = D.require('data/delivery-marks'); const commands = D.require('data/commands'); const ai = { ai: true, approve: async () => true }; const person = t('commands.err.person');
    const change = (/** @type {any} */ a, /** @type {any} */ ctx = ai) => commands.run('change_delivery', Object.assign({ dataset: d.id, number: 1, state: 'received', day: '2027-03-02' }, a), ctx); const now = async () => short(await marks.read(d.id));
    try {
      const got = await change({}); assert.ok(got.ok, got.error); assert.deepEqual([got.result.state, got.result.received, got.result.approved], ['received', '2027-03-02', null]);
      const today = await change({ number: 3, state: 'missing', day: null }); assert.ok(today.ok && /^\d{4}-\d\d-\d\d$/.test(today.result.missing), today.error); const open = await change({ number: 3, state: 'open', day: null }); assert.equal(open.result.state, 'open');
      assert.ok(!(await change({ state: 'approved' })).ok, 'no such state'); assert.ok(!(await change({ number: 9 })).ok); assert.ok(!(await change({ day: '2027-13-01' })).ok);
      // The person approves the first; from then on it is the person's.
      await marks.mark(d.id, (await marks.read(d.id))[0], 'godkand', '2027-03-05'); const stood = JSON.stringify(await now());
      const listed = await commands.run('list_deliveries', { dataset: d.id }, ai); assert.deepEqual(listed.result.deliveries.map((/** @type {any} */ x) => [x.number, x.state, x.approved]), [[1, 'approved', '2027-03-05'], [2, 'open', null], [3, 'open', null]]);
      for (const state of ['received', 'missing', 'open']) { const no = await change({ state }); assert.ok(!no.ok && /A-modell/.test(no.error), no.error); }
      const step = (/** @type {string} */ operation, /** @type {any} */ params) => commands.run('apply_operation', { dataset: d.id, operation, params: JSON.stringify(params) }, ai);
      for (const [op, params] of /** @type {Array<[string, any]>} */ ([['edit_cell', { rowid: 3, column: 'godkand', value: '2027-03-06' }], ['edit_cell', { rowid: 1, column: 'godkand', value: '' }], ['edit_cell', { rowid: 1, column: 'leverans', value: 'B-modell' }], ['delete_rows', { where: 'rowid = 1' }], ['drop_columns', { columns: ['godkand'] }]])) { const no = await step(op, params); assert.ok(!no.ok && no.error === person, `${op}: ${JSON.stringify(no)}`); assert.equal(JSON.stringify(await now()), stood, op); }
      const undo = await commands.run('undo', { dataset: d.id }, ai); assert.ok(!undo.ok && undo.error === person, JSON.stringify(undo)); assert.equal(JSON.stringify(await now()), stood, 'the approval is not undone for an AI');
      const fine = await step('edit_cell', { rowid: 3, column: 'format', value: 'PDF/A-3' }); assert.ok(fine.ok, 'the rest of the plan is as open as before: ' + fine.error); const back = await commands.run('undo', { dataset: d.id }, ai); assert.ok(back.ok, back.error);
      await assert.throws(() => marks.mark(d.id, { rowid: 3, leverans: 'Ritningar' }, 'godkand', '2027-03-06', { ai: true }), /./); assert.equal(JSON.stringify(await now()), stood);
    } finally { await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('deliveries: the card in Kontrollera marks them with a press and takes the mark away with another (P-3336)', async (assert) => {
    await D.ensure(['kontrollera']); const d = await plan('Leveransplan Kvarnen'); const logged = /** @type {string[]} */ ([]);
    const card = D.require('ui/kinds/delivery-card').create({ ui: { button: D.require('ui/basic').button }, shell: { log: (/** @type {string} */ x) => logged.push(x) } }, d); document.body.append(card.el); const $ = (/** @type {string} */ sel) => /** @type {any} */ (card.el.querySelector(sel));
    try {
      const row = (/** @type {number} */ n) => $(`[data-delivery="${n}"]`); await until(() => row(3), 'the deliveries'); assert.equal(card.el.querySelectorAll('[data-delivery]').length, 3);
      const day = $('[data-delivery-day]'); assert.ok(/^\d{4}-\d\d-\d\d$/.test(day.value), 'today to begin with'); day.value = '2027-03-02'; day.dispatchEvent(new Event('change'));
      const press = async (/** @type {number} */ n, /** @type {string} */ mark, /** @type {string} */ state) => { row(n).querySelector(`[data-delivery-mark="${mark}"] button`).click(); await until(() => row(n).getAttribute('data-delivery-state') === state, `${n} ${state}`); };
      await press(1, 'mottagen', 'mottagen'); await press(1, 'godkand', 'godkand'); await press(3, 'saknas', 'saknas'); assert.ok(row(1).textContent.includes(t('delivery.mark.godkand')) && row(1).textContent.includes('2027-03-02'), row(1).textContent);
      assert.ok($('[data-delivery-counts]').textContent.includes(t('delivery.open') + ': 1'), $('[data-delivery-counts]').textContent); assert.equal(row(1).querySelector('[data-delivery-mark="godkand"] button').getAttribute('aria-pressed'), 'true');
      await press(1, 'godkand', 'mottagen'); await press(3, 'saknas', ''); assert.equal(logged.length, 0, logged.join());
      const input = $('[data-delivery-day]'); input.value = ''; input.dispatchEvent(new Event('change')); row(2).querySelector('[data-delivery-mark="mottagen"] button').click(); await until(() => $('.dm-error'), 'a day is asked for'); assert.equal(row(2).getAttribute('data-delivery-state'), '');
    } finally { card.el.remove(); await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('deliveries: no delivery plan is made for an AI with approvals in it, whichever way, but for a whole copy of one (P-3336)', async (assert) => {
    await D.ensure(['recipes', 'issues', 'flows', 'families', 'draw', 'engines']); const marks = D.require('data/delivery-marks'); const commands = D.require('data/commands'); const flows = D.require('data/flows'); const lists = D.require('data/lists'); const person = t('commands.err.person'); const personal = new RegExp(person.slice(0, 20)); const ai = { ai: true, approve: async () => true };
    const before = new Set((await datasets.list('all')).map((/** @type {any} */ x) => x.id)); const lately = async () => (await datasets.list('all')).filter((/** @type {any} */ x) => !before.has(x.id)).map((/** @type {any} */ x) => x.id).sort();
    const d = await plan('Planen'); const open = await plan('Öppen plan'); const kept = /** @type {string[]} */ ([]); let list = /** @type {any} */ (null); let flow = /** @type {any} */ (null);
    try {
      await marks.mark(d.id, (await marks.read(d.id))[0], 'godkand', '2027-03-05'); const stood = await marks.approvals(d.id); assert.ok(stood.includes('A-modell')); const there = await lately();
      /** Refused with the same words, and nothing is left. */
      const no = async (/** @type {string} */ what, /** @type {any} */ got) => { assert.ok(!got.ok && got.error === person, `${what}: ${JSON.stringify(got)}`); assert.deepEqual(await lately(), there, what + ' leaves nothing'); };
      const run = (/** @type {string} */ name, /** @type {any} */ args, /** @type {any} */ ctx = ai) => commands.run(name, args, ctx);
      const csv = 'leverans,datum,format,godkand\nA-modell,2027-03-01,IFC4,2027-03-05\n'; const file = (/** @type {string} */ text) => ({ name: 'plan.csv', address: null, text, content_base64: null }); const sql = (/** @type {string} */ q) => ({ kind: 'sql', name: 'Ur en fråga', values: JSON.stringify({ dataset: open.id, sql: q }) });
      await no('a file', await run('import_file', file(csv))); await no('a query', await run('create_dataset', sql("select leverans, datum, format, '2027-03-05' as godkand from data where leverans is not null")));
      await no('tables after one another', await run('create_combined_table', { datasets: [open.id, d.id], name: 'Hop', source_column: null }));
      await no('a flow', await run('run_plan', { name: 'Planen', steps: JSON.stringify([{ type: 'command', params: { command: 'import_file', args: file(csv) } }]) }).then((r) => (r.ok ? { ok: false, error: JSON.stringify(r.result).includes(person.slice(0, 40)) ? person : JSON.stringify(r.result) } : r.error.includes(person) ? { ok: false, error: person } : r)));
      // A list's rows as a table of their own, and into the table that an earlier run made.
      list = await lists.save({ name: 'Alla', datasetId: d.id, kind: 'rows', rowids: [1] }); const step = flows.STEPS.list; const ctx = { ai: true, step: /** @type {any} */ ({}) }; await assert.throws(() => step.run({ listId: list.id, name: 'Ur listan' }, ctx), personal); assert.deepEqual(await lately(), there);
      await assert.throws(() => step.run({ listId: list.id, name: 'Ur listan' }, { ai: true, step: { targetId: open.id } }), personal); assert.deepEqual([await marks.approvals(open.id), await lately()], ['', there], 'the table it goes into is as it was');
      // What code leaves, in R and in Python: a dataset's own file.
      const bytes = new Uint8Array(await datasets.exportBytes(d.id)); const plain = new Uint8Array(await datasets.exportBytes(open.id)); const r = D.require('data/r-bridge'); const python = D.require('data/python-bridge');
      const left = async (/** @type {string} */ language, /** @type {Uint8Array} */ content, /** @type {boolean} */ byAi) => {
        const b = language === 'r' ? new r.RBridge() : new python.PythonBridge(); b.ai = byAi; b.refused = []; const readFile = async () => content.slice();
        b.engine = language === 'r' ? { readFile, webR: { FS: { lookupPath: async () => ({ contents: { 'a.sqlite': {} } }), unlink: async () => {} } } } : { readFile, listdir: async () => ['a.sqlite'], unlink: async () => {} };
        const made = await b.collectOutputs(); for (const m of made) await datasets.remove(m.id); return [made.length, b.refused.join()];
      };
      for (const language of ['r', 'python']) assert.deepEqual([await left(language, bytes, true), await left(language, plain, true), await left(language, bytes, false)], [[0, t('python.table.person', { name: 'Planen' })], [1, ''], [1, '']], language); assert.deepEqual(await lately(), there);
      // A source fetched again: neither new approvals nor the person's gone.
      const runner = D.require('api/runner'); const from = async (/** @type {string} */ id, /** @type {any[][]} */ rows, /** @type {boolean} */ byAi) => { await datasets.updateMeta(id, { source: { kind: 'api', connectorId: 'x', endpointId: 'y' } }); return runner.refreshDataset(id, { ai: byAi, fetch: async () => ({ columns: ['leverans', 'datum', 'format', 'godkand'], rows }) }); };
      await assert.throws(() => from(open.id, [['A-modell', '2027-03-01', 'IFC4', '2027-03-05']], true), personal); assert.equal((await marks.read(open.id)).length, 3, 'as it was');
      // A version from when it was approved, once the person has taken the approval away.
      const v = await datasets.snapshot(d.id, 'Godkänd'); await marks.mark(d.id, (await marks.read(d.id))[0], 'godkand', ''); const versions = (await datasets.listVersions(d.id)).length; const back = await run('restore_version', { dataset: d.id, version: v.n }); assert.ok(!back.ok && back.error === person, JSON.stringify(back)); assert.deepEqual([await marks.approvals(d.id), (await datasets.listVersions(d.id)).length], ['', versions]);
      await marks.mark(d.id, (await marks.read(d.id))[0], 'godkand', '2027-03-05');
      // A whole copy says what the plan says, also out of a flow; and a plan without approvals is made as before.
      const copy = await run('copy_dataset', { dataset: d.id, name: 'Kopian' }); assert.ok(copy.ok, copy.error); kept.push(copy.result.id); assert.equal(await marks.approvals(copy.result.id), stood);
      flow = await run('run_plan', { name: 'Planen', steps: JSON.stringify([{ type: 'command', params: { command: 'copy_dataset', args: { dataset: d.id, name: 'Kopian i en plan' } } }]) }); assert.ok(flow.ok, flow.error); const second = (await datasets.list('all')).find((/** @type {any} */ x) => x.name === 'Kopian i en plan'); assert.ok(second, JSON.stringify(flow)); assert.equal(await marks.approvals(second.id), stood);
      const fine = await run('import_file', file('leverans,datum,format\nA-modell,2027-03-01,IFC4\n')); assert.ok(fine.ok, fine.error); const late = await run('apply_operation', { dataset: fine.result.datasets[0].id, operation: 'add_column', params: JSON.stringify({ name: 'godkand', type: 'text', expression: "'2027-03-05'" }) }); assert.ok(!late.ok, 'nor afterwards: ' + JSON.stringify(late)); assert.equal(await marks.approvals(fine.result.datasets[0].id), '');
      // The person's own way is as open as before.
      const own = await run('import_file', file(csv), { trusted: true }); assert.ok(own.ok, own.error); assert.ok(await marks.approvals(own.result.datasets[0].id));
    } finally { if (list) await lists.remove(list.id).catch(() => {}); await datasets.flushSaves(); for (const x of await datasets.list('all')) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('deliveries: one that is not ticked off is no empty cell in Kontrollera (P-3336)', async (assert) => {
    await D.ensure(['kontrollera']); const { checkTable } = D.require('ui/modes/kontrollera'); const marks = D.require('data/delivery-marks'); const d = await plan('Tomma rutor'); const empty = async () => (await checkTable(datasets, d.id)).columns.reduce((/** @type {number} */ n, /** @type {any} */ c) => n + c.empty, 0);
    const other = await datasets.create({ name: 'Ingen plan', columns: [{ name: 'godkand', type: 'text' }], rows: [[''], ['x']] });
    try { const was = await empty(); assert.ok(was > 0); await marks.mark(d.id, (await marks.read(d.id))[0], 'mottagen', '2027-03-02'); assert.equal(await empty(), was, 'the three days are not counted'); assert.equal((await checkTable(datasets, other.id)).columns[0].empty, 1, 'in any other table they are'); } finally { await datasets.remove(d.id); await datasets.remove(other.id); }
    return 'ok';
  }, 60000);

  /**
   * Code in the real R or Python: a plan with approvals that an AI's code writes is not taken, whether it is made anew, read and written again, written before a command, or put in
   * by a command; the same code without approvals, and the person's own code, leave their tables as before.
   */
  async function realCode(/** @type {any} */ assert, /** @type {string} */ name, /** @type {{anew: (day: boolean, name: string) => string, again: (from: string, name: string) => string, list: string, put: string}} */ code) {
    await D.ensure(['recipes', 'issues', 'flows', 'engines', 'draw']); const commands = D.require('data/commands'); const marks = D.require('data/delivery-marks'); const engines = D.require('data/ai-engines');
    const sizes = D.require('data/model-size'); const beside = sizes.roomBeside; sizes.roomBeside = () => true; const calls = D.require('data/code-commands');
    const before = new Set((await datasets.list('all')).map((/** @type {any} */ x) => x.id)); const made = async () => (await datasets.list('all')).filter((/** @type {any} */ x) => !before.has(x.id)).map((/** @type {any} */ x) => x.name).sort(); const ai = { ai: true, approve: async () => true };
    try {
      const d = await plan('Förlagan'); await marks.mark(d.id, (await marks.read(d.id))[0], 'godkand', '2027-03-05'); assert.ok(await marks.approvals(d.id));
      const run = (/** @type {string} */ text, /** @type {any} */ ctx = ai) => commands.run(name, { code: text }, ctx); const refused = (/** @type {string} */ what) => t('python.table.person', { name: what });
      for (const [what, text] of [['Ny', code.anew(true, 'Ny')], ['Avskrift', code.again('Förlagan', 'Avskrift')], ['Före', code.anew(true, 'Före') + '\n' + code.list]]) {
        const got = await run(text); assert.ok(got.ok ? String(got.result.output).includes(refused(what)) && !got.result.datasets.length : String(got.error).includes(refused(what)) || got.error === t('commands.err.person'), what + ': ' + JSON.stringify(got)); assert.deepEqual(await made(), ['Förlagan'], what + ' is not there');
      }
      // Approved by the person too, the command in the code makes none.
      let asked = 0; calls.setAsker({ approve: async () => { asked++; return true; } }); const put = await run(code.put); assert.equal(asked, 1, 'the person was asked'); assert.ok(put.ok && String(put.result.output).includes('NEJ') && String(put.result.output).includes(t('commands.err.person').slice(0, 30)), 'a command of the code: ' + JSON.stringify(put)); assert.deepEqual(await made(), ['Förlagan']);
      const open = await run(code.anew(false, 'Utan')); assert.ok(open.ok && open.result.datasets.length === 1, JSON.stringify(open)); assert.deepEqual(await made(), ['Förlagan', 'Utan']); assert.ok(await marks.approvals(d.id), 'the plan it read is as it was');
      await engines.end(); const own = await run(code.anew(true, 'Personens'), { trusted: true }); assert.ok(own.ok && own.result.datasets.length === 1, JSON.stringify(own)); assert.ok(await marks.approvals(own.result.datasets[0].id), 'the person\'s own code leaves what it says');
    } finally { calls.setAsker({ approve: (/** @type {any[]} */ ...a) => D.require('ui/approve').approve(...a) }); sizes.roomBeside = beside; await engines.end(); await datasets.flushSaves(); for (const x of await datasets.list('all')) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {}); }
    return 'ok';
  }

  test('deliveries: in R, code that an AI runs leaves no delivery plan with approvals (P-3336)', async (assert) => realCode(assert, 'run_r', {
    anew: (day, name) => `dm_write(data.frame(leverans = "A-modell", datum = "2027-03-01", format = "IFC4"${day ? ', godkand = "2027-03-05"' : ''}), "${name}")`,
    again: (from, name) => `x <- dm_read("${from}"); dm_write(x, "${name}")`, list: 'n <- length(dm_run("list_datasets")$datasets)',
    put: 'cat(tryCatch({ dm_run("import_file", name = "plan.csv", text = "leverans,datum,format,godkand\\nA-modell,2027-03-01,IFC4,2027-03-05\\n"); "JA" }, error = function(e) paste("NEJ", conditionMessage(e))))',
  }), 240000);

  test('deliveries: in Python, code that an AI runs leaves no delivery plan with approvals (P-3336)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.ensure(['engines'], () => D.require('engines/python/catalog').cachedRuntime()))) return 'skipped: Python components not cached (open the page with ?python=1)';
    return realCode(assert, 'run_python', {
      anew: (day, name) => `import pandas as pd\ndm_write(pd.DataFrame({"leverans": ["A-modell"], "datum": ["2027-03-01"], "format": ["IFC4"]${day ? ', "godkand": ["2027-03-05"]' : ''}}), "${name}")`,
      again: (from, name) => `dm_write(dm_read("${from}"), "${name}")`, list: 'n = len((await dm_run("list_datasets"))["datasets"])',
      put: 'try:\n    await dm_run("import_file", name="plan.csv", text="leverans,datum,format,godkand\\nA-modell,2027-03-01,IFC4,2027-03-05\\n")\n    print("JA")\nexcept DataspatiumError as err:\n    print("NEJ", err)',
    });
  }, 420000);
})();
