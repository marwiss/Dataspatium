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
  async function within(fn) { await engines(); const world = await connect(); try { return await fn(world); } finally { await world.end(); } }
  const trend = (/** @type {any} */ d, n = 0) => outside('run_analysis', { dataset: d.name, analysis: 'analysis.trend', arguments: JSON.stringify({ period: 'år', value: 'antal' }) }, n, FREE);
  /** An engine that has not started, as when the page has just been opened. @param {any} bridge */
  async function cold(bridge) {
    if (bridge.engine) await bridge.engine.close(); if (bridge.forget) bridge.forget();
    bridge.engine = null; bridge.ready = null; bridge.mirrored.clear(); bridge.origin.clear(); bridge.warmup = null; bridge.setState('idle');
  }
  const r = () => D.require('data/r-bridge').bridge; const python = () => D.require('data/python-bridge').bridge;
  /** What lies in R's file system, asked beside the code that is followed. */
  const lies = () => r().engine.evalRString('paste(sort(list.files("/data", "sqlite$")), collapse = " ")'); const index = () => r().engine.evalRString('paste(readLines("/data/index.tsv", encoding = "UTF-8"), collapse = "\\n")');
  const chart = async (/** @type {any} */ d, /** @type {string} */ name, /** @type {'r'|'python'} */ kind, /** @type {string} */ code) => { await D.ensure(['visualisera'], () => null); const charts = D.require('viz/charts'); const c = charts.create(kind, d, name); c[kind] = { code }; return charts.save(c); };
  const draw = (/** @type {string} */ name) => outside('render_chart', { chart: name, format: 'png' }, 0, FREE);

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
    const held = await trend(open); assert.deepEqual([held.ok, held.error], [false, t('aipolicy.held')], 'the session has it in a variable'); await cold(r()); assert.ok((await trend(open)).ok, 'a new session has not'); return 'ok';
  }), 240000);

  test('ai-analysis: a chart drawn by code that finds a closed table by a name worked out is held back, and one that names an open table is drawn', async (assert) => within(async (world) => {
    const open = await table('Granfolket', 3); const shut = await table('Zirkonfolket', 5); await world.close(shut.id); await cold(r()); await r().start();
    await chart(open, 'Granstaplar', 'r', 'barplot(df$antal)'); await chart(open, 'Granjämförelse', 'r', 'v <- dm_read(paste0("Zir", "konfolket")); barplot(v$antal)');
    const yes = await draw('Granstaplar'); assert.ok(yes.ok, yes.error); assert.equal(await lies(), open.id + '.sqlite');
    const no = await draw('Granjämförelse'); assert.ok(!no.ok && no.error === t('aipolicy.held'), JSON.stringify(no).slice(0, 300)); return 'ok';
  }), 240000);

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
      const yes = await draw('Granlinjen'); assert.ok(yes.ok, yes.error); assert.deepEqual([...python().mirrored.keys()], [open.id]);
      const mine = await python().run('print(sorted(n for n in dm_list()["namn"] if n.endswith("folket")), len(dm_read("Zirkonfolket")))'); const said = mine.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').trim(); assert.equal(said, "['Granfolket', 'Zirkonfolket'] 8", JSON.stringify(mine.entries));
      const held = await draw('Granlinjen'); assert.equal(held.error, t('aipolicy.held'), 'the session has read it'); await cold(python()); const no = await draw('Granlinjerna'); assert.equal(no.error, t('aipolicy.held'), 'a name worked out'); await cold(python()); return 'ok';
    });
  }, 300000);
})();
