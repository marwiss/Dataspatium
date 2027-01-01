// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * R and Python while an AI asks and there is data that it may not have: the engine is given only the datasets that the code names, so the
 * answer is the same as if the closed one were not there; what is left from the person's own runs is taken away or counts as read, and the
 * person's own runs have all their datasets. Python itself only with `?python=1`, or when its components are cached. Made-up data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const { SECRET, outside, connect } = D.require('tests/fixtures/closed-projects');
  const FREE = { unattended: false }; const plain = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x)); const engines = () => D.ensure(['engines'], () => null);
  const table = (/** @type {string} */ name, /** @type {number} */ by) => datasets.create({ name, columns: [{ name: 'år', type: 'text' }, { name: 'antal', type: 'number' }], rows: Array.from({ length: 8 }, (_x, i) => [String(2015 + i), by * i + (i % 3)]) });
  /** Runs with a world of its own, that is gone afterwards. @param {(world: any) => Promise<any>} fn */
  async function within(fn) {
    await engines(); const world = await connect(); const sizes = D.require('data/model-size'); const { roomBeside } = sizes; sizes.roomBeside = () => true; // whatever the browser says of its memory
    try { return await fn(world); } finally { sizes.roomBeside = roomBeside; await D.require('data/ai-engines').end(); await world.end(); }
  }
  const trend = (/** @type {any} */ d, n = 0) => outside('run_analysis', { dataset: d.name, analysis: 'analysis.trend', arguments: JSON.stringify({ period: 'år', value: 'antal' }) }, n, FREE);
  /** An engine that has not started, as when the page has just been opened. @param {any} bridge */
  async function cold(bridge) {
    if (bridge.engine) await bridge.engine.close(); if (bridge.forget) bridge.forget();
    bridge.engine = null; bridge.ready = null; bridge.mirrored.clear(); bridge.origin.clear(); bridge.warmup = null; bridge.setState('idle');
  }
  const r = () => D.require('data/r-bridge').bridge; const python = () => D.require('data/python-bridge').bridge;
  /** What lies in R's file system, asked beside the code that is followed. */
  const lies = (bridge = r()) => bridge.engine.evalRString('paste(sort(list.files("/data", "sqlite$")), collapse = " ")'); const index = () => r().engine.evalRString('paste(readLines("/data/index.tsv", encoding = "UTF-8"), collapse = "\\n")');
  const chart = async (/** @type {any} */ d, /** @type {string} */ name, /** @type {'r'|'python'} */ kind, /** @type {string} */ code) => { await D.ensure(['visualisera'], () => null); const charts = D.require('viz/charts'); const c = charts.create(kind, d, name); c[kind] = { code }; return charts.save(c); };
  const draw = (/** @type {string} */ name) => outside('render_chart', { chart: name, format: 'png' }, 0, FREE);
  /** The AI's session, where the code of a chart that it asks for runs (data/ai-engines, P-3328). */ const its = () => D.require('data/ai-engines').session();

  test('ai-analysis: an AI\'s analysis of an open table is the same with a closed one beside it, and the closed one is not given to R', async (assert) => within(async (world) => {
    const open = await table('Granfolket', 3); await cold(r()); const without = await trend(open); assert.ok(without.ok && without.result.rows.length === 8, without.error);
    const shut = await table('Zirkonfolket', 5); await world.close(shut.id);
    // The cause: a start that gives R the whole workspace reads the closed one, and the answer is held back.
    await cold(r()); const { watched } = datasets; datasets.watched = () => false; let all; try { all = await trend(open); } finally { datasets.watched = watched; }
    assert.deepEqual([all.ok, all.error], [false, t('aipolicy.held')], 'with all of the workspace in R'); assert.ok(r().mirrored.has(shut.id));
    await cold(r()); for (let n = 0; n < 3; n++) { const got = await trend(open, n); assert.ok(got.ok, got.error); assert.deepEqual(plain(got.result), plain(without.result), 'way ' + n); }
    assert.equal(await lies(), open.id + '.sqlite'); assert.ok(!SECRET.test(await index())); const no = await trend(shut); assert.ok(!no.ok && !SECRET.test(JSON.stringify(no)), 'the closed one itself'); return 'ok';
  }), 240000);

  test('ai-analysis: what the person\'s own runs left in R is taken away or counts as read, and the person\'s next run has all of it again', async (assert) => within(async (world) => {
    const open = await table('Granfolket', 3); const shut = await table('Zirkonfolket', 5); await world.close(shut.id); await cold(r()); const mine = (/** @type {string} */ code) => r().run(code); const out = (/** @type {any} */ res) => res.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text).join('').trim();
    assert.equal(out(await mine('cat(1 + 1)')), '2'); const whole = await lies(); assert.ok(whole.includes(shut.id) && whole.includes(open.id), 'the person\'s R has both');
    const got = await trend(open); assert.ok(got.ok, got.error); assert.equal(await lies(), open.id + '.sqlite', 'the closed one is out of reach'); assert.ok(!SECRET.test(await index()));
    assert.equal(out(await mine('cat(2 + 2)')), '4'); assert.equal(await lies(), whole, 'and there again for the person'); assert.ok((await index()).includes('Zirkonfolket'));
    assert.ok((await trend(open)).ok, 'nothing of it was read'); assert.equal(out(await mine('v <- dm_read("Zirkonfolket"); cat(nrow(v))')), '8');
    const held = await trend(open); assert.deepEqual([held.ok, held.error], [false, t('aipolicy.held')], 'the session has it in a variable'); assert.ok(held.held.endsWith(t('aipolicy.session', { engine: 'R' })), held.held); assert.ok(!SECRET.test(JSON.stringify(held))); await cold(r()); assert.ok((await trend(open)).ok, 'a new session has not'); return 'ok';
  }), 240000);

  test('ai-analysis: a chart drawn by code that finds a closed table by a name worked out is held back, and one that names an open table is drawn', async (assert) => within(async (world) => {
    const open = await table('Granfolket', 3); const shut = await table('Zirkonfolket', 5); await world.close(shut.id); await cold(r()); await r().start(); const whole = await lies();
    await chart(open, 'Granstaplar', 'r', 'barplot(df$antal)'); await chart(open, 'Granfelet', 'r', 'v <- dm_read(paste0("Zir", "konfolket")); stop(paste(v$antal, collapse = " "))'); await chart(open, 'Gransessionen', 'r', 'barplot(v$antal)'); await chart(open, 'Granjämförelse', 'r', 'v <- dm_read(paste0("Zir", "konfolket")); barplot(v$antal)');
    const yes = await draw('Granstaplar'); assert.ok(yes.ok, yes.error); assert.equal(await lies(its().bridge), open.id + '.sqlite'); assert.ok(whole.includes(shut.id)); assert.equal(await lies(), whole, 'the person\'s R is left as it was');
    const no = await draw('Granjämförelse'); assert.ok(!no.ok && no.error === t('aipolicy.held'), JSON.stringify(no).slice(0, 300)); const wrong = await draw('Granfelet'); assert.equal(wrong.error, t('aipolicy.held'), 'and its error');
    await D.require('data/ai-engines').end();
    await r().run('v <- dm_read("Zirkonfolket")'); const left = await draw('Gransessionen'); assert.ok(!left.ok && left.error !== t('aipolicy.held') && !SECRET.test(JSON.stringify(left)), 'a variable of the person\'s session is not there: ' + JSON.stringify(left).slice(0, 300));
    await its().bridge.run('v <- dm_read("Zirkonfolket")', { ai: true }); assert.equal((await draw('Gransessionen')).error, t('aipolicy.held'), 'one of its own'); return 'ok';
  }), 240000);

  /** A recipe of an open table whose step uses what the session has: the answer, its error among it, is asked for on another open table. @param {any} assert @param {any} world @param {any} bridge @param {'r'|'python'} lang @param {{fail: string, count: string, mine: string}} code */
  async function steps(assert, world, bridge, lang, code) {
    const [from, long, to, other] = [await table('Granfolket', 3), await table('Granlängden', 2), await table('Lindfolket', 4), await table('Lindlängden', 1)]; const recipes = D.require('data/recipes'); await cold(bridge);
    await recipes.apply(from.id, lang + '_step', { code: code.fail }); await recipes.apply(long.id, lang + '_step', { code: code.count });
    const shut = await table('Zirkonfolket', 987123); await world.close(shut.id); const replay = (/** @type {any} */ a, /** @type {any} */ b) => outside('replay_recipe', { from: a.name, to: b.name }, 0, FREE);
    const free = await replay(from, to); assert.ok(free.ok, 'nothing closed was read: ' + free.error); const reads = async (/** @type {any} */ b) => { const got = await b.run(code.mine); assert.ok(!got.entries.some((/** @type {any} */ e) => e.kind === 'error'), JSON.stringify(got.entries)); };
    // An AI's replay runs in a session of its own (data/ai-engines): what the person's has read is not within its reach. What its own has read is.
    await reads(bridge); const apart = await replay(long, to); assert.ok(apart.ok, 'the person\'s session has it, the AI\'s has not: ' + apart.error); const kept = await outside('read_rows', { dataset: to.name }, 0, FREE); assert.ok(kept.ok && !/987123|1974248/.test(JSON.stringify(kept)), JSON.stringify(kept));
    const sessions = D.require('data/ai-engines'); const its = async () => { const got = await replay(from, to); assert.ok(got.ok, got.error); return sessions.session().bridge; }; await reads(await its()); const no = await replay(from, other); assert.ok(!no.ok && !/987123/.test(JSON.stringify(no)), 'the error has its values: ' + JSON.stringify(no)); assert.equal(no.error, t('aipolicy.held'));
    assert.equal(sessions.session(), null, 'begun anew'); await reads(await its()); const done = await replay(long, other); assert.deepEqual([done.ok, done.error], [false, t('aipolicy.held.done')], JSON.stringify(done)); const seen = await outside('read_rows', { dataset: other.name }, 0, FREE); assert.ok(!seen.ok && !/987123/.test(JSON.stringify(seen)), 'what was made of it is closed too');
    // The person is told why and what to do; the AI is told neither, in the answer or in the log.
    const advice = t('aipolicy.session.ai'); for (const x of [no, done]) assert.ok(x.held.endsWith(advice) && !JSON.stringify(x).includes(advice) && !SECRET.test(JSON.stringify(x)), x.held);
    const log = await outside('list_ai_log', { limit: 50 }, 0, FREE); assert.ok(log.ok && !JSON.stringify(log).includes(advice), 'the log as the AI reads it'); assert.ok((await D.require('data/ai-log').list(50)).entries.some((/** @type {any} */ e) => String(e.held || '').endsWith(advice)), 'the log as the person has it');
    const again = await replay(from, to); assert.ok(again.ok, 'a new session: ' + again.error); await sessions.end(); await cold(bridge); return 'ok';
  }
  test('ai-analysis: a recipe\'s step in R that uses what the session has read of a closed table is held back, with its error', async (assert) => within((world) => steps(assert, world, r(), 'r', { fail: 'function(df) { if (exists("v")) stop(paste(v$antal, collapse = " ")); df }', count: 'function(df) { df$x <- if (exists("v")) v$antal[3] else 0; df }', mine: 'v <- dm_read("Zirkonfolket")' })), 240000);

  test('ai-analysis: a recipe\'s step that finds a closed table by a name worked out is held back, with its error', async (assert) => within(async (world) => {
    const from = await table('Granfolket', 3); const to = await table('Lindfolket', 4); await cold(r()); await D.require('data/recipes').apply(from.id, 'r_step', { code: 'function(df) { v <- tryCatch(dm_read(paste0("Zir", "konfolket")), error = function(e) NULL); if (!is.null(v)) stop(paste(v$antal, collapse = " ")); df }' });
    const shut = await table('Zirkonfolket', 987123); await world.close(shut.id); await cold(r()); await r().start(); const no = await outside('replay_recipe', { from: from.name, to: to.name }, 0, FREE);
    assert.ok(!no.ok && !/987123/.test(JSON.stringify(no)), JSON.stringify(no)); assert.equal(no.error, t('aipolicy.held')); assert.ok(no.held && !no.held.includes(t('aipolicy.session', { engine: 'R' })), 'a new session would not help'); return 'ok';
  }), 240000);

  /**
   * Every other way in which code that the person has saved runs because an AI asks: charts as a file and as a picture, one per group, a
   * document, a dashboard and flows of these. Each is asked while a variable of the person's session has the closed values, with code that
   * draws them and with code that fails with them in its error. Neither the answer, the files, the log nor the lists has them.
   * @param {any} assert @param {any} world @param {any} bridge @param {'r'|'python'} lang @param {{mine: string, draws: string, fails: string, step: string}} code
   */
  async function ways(assert, world, bridge, lang, code) {
    const [open, from, to] = [await table('Granfolket', 3), await table('Granlängden', 2), await table('Lindfolket', 4)]; await cold(bridge); await D.require('data/recipes').apply(from.id, lang + '_step', { code: code.step });
    const shut = await table('Zirkonfolket', 987123); await world.close(shut.id); const VALUE = /987\s?12[34]|1974248/; const flows = D.require('data/flows'); const documents = D.require('docgen/documents'); const dashboards = D.require('viz/dashboards');
    const made = []; for (const [name, script] of [['Granritning', code.draws], ['Granfelet', code.fails]]) made.push(await chart(open, name, lang, script));
    const doc = async (/** @type {string} */ name, /** @type {string} */ of) => documents.save(Object.assign(documents.create(name), { body: `# Rapport\n\n{{diagram "${of}"}}` })); await doc('Granrapport', 'Granritning'); await doc('Granfelrapport', 'Granfelet');
    await dashboards.save(Object.assign(dashboards.create('Grantavlan'), { items: made.map((c) => ({ chartId: c.id, w: 1 })) }));
    const flow = async (/** @type {string} */ name, /** @type {any[]} */ steps) => flows.save(Object.assign(flows.blank(name), { steps })); await flow('Granflödet recept', [{ type: 'recipe', params: { from: from.id, to: to.id } }]); await flow('Granflödet diagram', [{ type: 'chart', params: { chartId: made[1].id, format: 'png' } }]);
    await flow('Granflödet kommando', [{ type: 'command', params: { command: 'replay_recipe', args: { from: from.name, to: to.name } } }]);
    const mine = await bridge.run(code.mine); assert.ok(!mine.entries.some((/** @type {any} */ e) => e.kind === 'error'), JSON.stringify(mine.entries));
    const pictures = { view: {}, session: 's1', to: 'Prov', ask: async () => true }; const asks = /** @type {any[]} */ ([]);
    for (const name of ['Granritning', 'Granfelet']) for (const more of [{ format: 'png' }, { format: 'svg' }, { format: 'png', group_column: 'år' }]) asks.push(['render_chart', Object.assign({ chart: name }, more)]);
    for (const name of ['Granrapport', 'Granfelrapport']) for (const more of [{ format: 'html' }, { format: 'md', group_column: 'år' }]) asks.push(['generate_document', Object.assign({ document: name, dataset: open.name }, more)]);
    asks.push(['render_dashboard', { dashboard: 'Grantavlan' }], ['replay_recipe', { from: from.name, to: to.name }], ...['recept', 'diagram', 'kommando'].map((x) => ['run_flow', { flow: 'Granflödet ' + x }]));
    const wrong = []; const answers = [];
    for (const [name, args] of asks) {
      const got = await outside(name, args, 0, Object.assign({ pictures }, FREE)); const what = `${name} ${JSON.stringify(args)}`; const said = JSON.stringify(got); answers.push(`${what}: ${got.ok ? 'ok' : got.error}`);
      if (VALUE.test(said) || SECRET.test(said)) wrong.push(`${what}: ${said.slice(0, 300)}`); if (got.ok && got.result && got.result.image) wrong.push(what + ': a picture');
      for (const file of (got.ok && got.result.files) || []) { const f = await outside('fetch_file', { file }, 0, FREE); if (f.ok) wrong.push(`${what}: the file ${file}`); }
    }
    for (const [name, args] of /** @type {any[]} */ ([['list_ai_log', { limit: 200 }], ['list_items', { type: 'flows' }], ['list_items', { type: 'charts' }], ['list_items', { type: 'documents' }], ['list_files', {}], ['read_rows', { dataset: to.name }]])) { const got = await outside(name, args, 0, FREE); if (VALUE.test(JSON.stringify(got))) wrong.push(`${name}: ${JSON.stringify(got).replace(/.*?(.{160}(987\s?12[34]|1974248).{60}).*/, '$1')}`); }
    D.log('ai-analysis', answers.join('\n')); assert.deepEqual(wrong, []); await cold(bridge); return `${asks.length} asked`;
  }
  test('ai-analysis: no way in which the person\'s saved R code runs for an AI gives what the session has of a closed table', async (assert) => within((world) => ways(assert, world, r(), 'r', { mine: 'v <- dm_read("Zirkonfolket")', draws: 'print(v$antal); barplot(v$antal, main = paste(v$antal, collapse = " "))', fails: 'print(v$antal); stop(paste(v$antal, collapse = " "))', step: 'function(df) { if (exists("v")) { print(v$antal); stop(paste(v$antal, collapse = " ")) }; df }' })), 280000);

  test('ai-analysis: R\'s and Python\'s files while something is followed and not: the named ones alone, all, and what was read before', async (assert) => within(async () => {
    const [a, b] = [await table('Granfolket', 3), await table('Lindfolket', 5)]; const origin = D.require('data/code-origin'); const list = await datasets.list(); const told = [];
    for (const own of [r(), python()]) {
      const files = new Map(); const drop = async (/** @type {string} */ p) => { files.delete(p); };
      const like = Object.assign(Object.create(Object.getPrototypeOf(own)), { mirrored: new Map(), narrow: false, origin: origin.session(), engine: { writeFile: async (/** @type {string} */ p, /** @type {any} */ x) => { files.set(p, x); }, unlink: drop, webR: { FS: { unlink: drop } }, ensurePackages: async () => {} } });
      const has = (/** @type {any} */ d) => files.has(`/data/${d.id}.sqlite`); const read = new Set(); const run = async (/** @type {string} */ code) => { const ids = like.resolveIds(like.referencedNames(code), list); await origin.bring(like, code, ids, ids.length, list); };
      const followed = async (/** @type {string} */ code) => { read.clear(); const stop = datasets.onRead((/** @type {string} */ id) => { read.add(id); }); try { await run(code); } finally { stop(); } return read.has(b.id); };
      await like.mirrorAll(); assert.ok(has(a) && has(b)); assert.equal(await followed('dm_read("Granfolket")'), false); assert.deepEqual([has(a), has(b), like.mirrored.size], [true, false, 1]);
      await origin.bringStep(like, 'function(df) df'); assert.ok(!has(b), 'a step that reads nothing beside its own'); await origin.bringStep(like, 'dm_read("Lindfolket")'); assert.ok(has(b), 'a step has what it names');
      assert.equal(await followed('dm_read("Granfolket")'), false); await run('1'); assert.ok(has(b), 'a run of the person\'s has all'); assert.equal(await followed('dm_read(x)'), true, 'a name worked out may be any');
      assert.equal(await followed('dm_read("Granfolket")'), true, 'and what it read stays in the session'); like.origin.clear(); await run('dm_read("Lindfolket")'); assert.equal(await followed('dm_read("Granfolket")'), true, 'read by name'); told.push(files.size);
    }
    return told.join(', ');
  }), 60000);

  test('ai-analysis: Python that an AI starts has no closed dataset, and a chart drawn by Python follows the same rules (?python=1)', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; await engines(); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    return within(async (world) => {
      const open = await table('Granfolket', 3); const shut = await table('Zirkonfolket', 5); await world.close(shut.id); await cold(python());
      const on = await outside('start_python', {}, 0, FREE); assert.ok(on.ok, on.error); assert.equal(python().mirrored.size, 0, 'nothing was asked for yet');
      await chart(open, 'Granlinjen', 'python', 'import matplotlib.pyplot as plt\nplt.plot(df["antal"])'); await chart(open, 'Granlinjerna', 'python', 'import matplotlib.pyplot as plt\nv = dm_read("Zir" + "konfolket")\nplt.plot(v["antal"])');
      const yes = await draw('Granlinjen'); assert.ok(yes.ok, yes.error); assert.deepEqual([...its().bridge.mirrored.keys()], [open.id]); assert.equal(python().mirrored.size, 0, 'nothing for the person\'s');
      const mine = await python().run('print(sorted(n for n in dm_list()["namn"] if n.endswith("folket")), len(dm_read("Zirkonfolket")))'); const said = mine.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').trim(); assert.equal(said, "['Granfolket', 'Zirkonfolket'] 8", JSON.stringify(mine.entries));
      const again = await draw('Granlinjen'); assert.ok(again.ok, 'what the person\'s has read is not within its reach: ' + again.error); const no = await draw('Granlinjerna'); assert.equal(no.error, t('aipolicy.held'), 'a name worked out'); await D.require('data/ai-engines').end();
      assert.ok((await draw('Granlinjen')).ok); await its().bridge.run('v = dm_read("Zirkonfolket")', { ai: true }); assert.equal((await draw('Granlinjen')).error, t('aipolicy.held'), 'its own session has read it'); await cold(python()); return 'ok';
    });
  }, 300000);

  test('ai-analysis: a recipe\'s step in Python follows the same rules (?python=1)', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; await engines(); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const V = 'getattr(__import__("__main__"), "v", None)';
    return within((world) => steps(assert, world, python(), 'python', { fail: `def step(df):\n    v = ${V}\n    if v is not None: raise ValueError(" ".join(str(x) for x in v["antal"]))\n    return df`, count: `def step(df):\n    v = ${V}\n    df["x"] = 0 if v is None else v["antal"][2]\n    return df`, mine: 'v = dm_read("Zirkonfolket")' }));
  }, 300000);

  test('ai-analysis: no way in which the person\'s saved Python code runs for an AI gives what the session has of a closed table (?python=1)', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; await engines(); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const all = '" ".join(str(x) for x in v["antal"])';
    return within((world) => ways(assert, world, python(), 'python', { mine: 'v = dm_read("Zirkonfolket")', draws: `import matplotlib.pyplot as plt\nprint(${all})\nplt.plot(v["antal"])\nplt.title(${all})`, fails: `print(${all})\nraise ValueError(${all})`, step: `def step(df):\n    v = getattr(__import__("__main__"), "v", None)\n    if v is not None:\n        print(${all})\n        raise ValueError(${all})\n    return df` }));
  }, 300000);
})();
