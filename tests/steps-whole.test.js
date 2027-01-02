// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Nobody meets a dataset between the steps of an update, or some of the rows on their way in (P-2624), and a viewing aid outlives another tab's save (P-2584). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** What `look` finds, over and over, while the work goes on. @param {() => Promise<any>} look @param {() => Promise<any>} work */
  async function during(look, work) {
    let going = true; const met = new Set(); const eyes = (async () => { while (going) { met.add(await look()); await wait(2); } })();
    eyes.catch(() => {}); try { await work(); } finally { going = false; } await eyes; return Array.from(met);
  }
  /** Rows and columns in one question. */
  const face = async (/** @type {string} */ id) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec("select (select count(*) from data), (select group_concat(name, ' ') from pragma_table_info('data'))"); return r[0].values[0].join(': '); };
  const source = { kind: 'api', connectorId: 'test-hel', connectorName: 'Testkälla', endpointId: 'x', endpointName: 'Data', params: {} };
  const text = (/** @type {string} */ name) => ({ name, type: 'text', label: name });
  const gone = async (/** @type {string[]} */ made) => { for (const id of made) await datasets.remove(id, { permanent: true }).catch(() => {}); };

  test('steps whole: an update with a recipe is met before it or after its last step, and one that fails is never met', async (assert) => {
    await D.ensure(['recipes', 'api', 'families']); const recipes = D.require('data/recipes'); const runner = D.require('api/runner'); const made = [];
    try {
      const { id } = await datasets.create({ name: 'Hela steg', columns: [text('ort'), { name: 'folk', type: 'integer', label: 'folk' }], rows: [['Lund', 1], ['Umeå', 2]], source, importOptions: { decimal: 'point' } }); made.push(id);
      await recipes.apply(id, 'rename_column', { column: 'ort', name: 'plats' }); await recipes.apply(id, 'add_column', { name: 'dubbel', type: 'integer', expression: 'folk * 2' }); await datasets.flushSaves(); const count = (await datasets.list()).length;
      const real = recipes.apply; const fetch = async () => ({ columns: ['ort', 'folk'], rows: [['Kiruna', '3'], ['Visby', '4'], ['Falun', '5']] });
      const seen = await during(() => face(id), () => runner.refreshDataset(id, { fetch })); assert.ok(seen.every((x) => x === '2: plats folk dubbel' || x === '3: plats folk dubbel'), JSON.stringify(seen)); assert.equal(recipes.apply, real);
      assert.deepEqual(await datasets.query(id), [['Kiruna', 3, 6], ['Visby', 4, 8], ['Falun', 5, 10]]); assert.equal((await datasets.list()).length, count, 'the copy is not listed'); assert.equal((await datasets.get(id)).source.rows, 3);
      const bad = []; const left = await during(() => face(id), () => runner.refreshDataset(id, { fetch: async () => ({ columns: ['by', 'folk'], rows: [['Lund', '1']] }) }).catch((/** @type {any} */ err) => { bad.push(err.message); })); assert.equal(bad.length, 1); assert.deepEqual(left, ['3: plats folk dubbel']);
      // Changed by somebody while it is worked on: worked on again, and that change is there.
      let turns = 0; await datasets.aside(id, async (/** @type {string} */ copy) => { if (++turns === 1) await (await datasets.ensureOpen(id)).engine.run("update data set plats = 'Åre' where rowid = 1"); await (await datasets.ensureOpen(copy)).engine.run('update data set folk = folk + 1'); });
      assert.deepEqual([turns, (await datasets.query(id))[0]], [2, ['Åre', 4, 6]]);
      const err = await datasets.aside(id, async () => { await (await datasets.ensureOpen(id)).engine.run('update data set folk = folk'); }).catch((/** @type {any} */ e) => e); assert.equal(err && err.message, D.t('datasets.err.restless')); assert.equal((await datasets.query(id))[0][1], 4);
    } finally { await gone(made); }
    return 'ok';
  }, 60000);

  test('steps whole: a save that falls in the middle of an update does not have the steps done twice, a change does (P-3363)', async (assert) => {
    await D.ensure(['recipes', 'api', 'families']); const recipes = D.require('data/recipes'); const runner = D.require('api/runner'); const made = []; const real = recipes.apply;
    try {
      const { id } = await datasets.create({ name: 'Sparat under hämtning', columns: [text('ort'), { name: 'folk', type: 'integer', label: 'folk' }], rows: [['Lund', 1], ['Umeå', 2]], source, importOptions: { decimal: 'point' } }); made.push(id);
      await recipes.apply(id, 'rename_column', { column: 'ort', name: 'plats' }); await recipes.apply(id, 'add_column', { name: 'dubbel', type: 'integer', expression: 'folk * 2' }); assert.ok(datasets.hasPendingSaves(id), 'the steps just made wait to be saved');
      // The save comes while the first step is done again, as it does when a step of code takes its time.
      const done = /** @type {string[]} */ ([]); recipes.apply = async (/** @type {any[]} */ ...given) => { done.push(given[1]); await datasets.flushSaves(); return real(...given); };
      await runner.refreshDataset(id, { fetch: async () => ({ columns: ['ort', 'folk'], rows: [['Kiruna', '3']] }) }); recipes.apply = real;
      assert.deepEqual(done, ['rename_column', 'add_column'], 'each step once'); assert.deepEqual(await datasets.query(id), [['Kiruna', 3, 6]]);
      // Saved over and over is no change either; a change that is saved at once is one.
      let turns = 0; const save = async () => { datasets.scheduleSave(id); await datasets.flushSaves(); };
      await datasets.aside(id, async () => { turns++; await save(); await save(); }); assert.equal(turns, 1);
      turns = 0; await datasets.aside(id, async (/** @type {string} */ copy) => { if (++turns === 1) { await (await datasets.ensureOpen(id)).engine.run("update data set plats = 'Åre'"); await save(); } await (await datasets.ensureOpen(copy)).engine.run('update data set folk = folk + 1'); });
      assert.deepEqual([turns, await datasets.query(id)], [2, [['Åre', 4, 6]]]);
    } finally { recipes.apply = real; await gone(made); }
    return 'ok';
  }, 60000);

  test('steps whole: 45 000 rows added are met all or none', async (assert) => {
    const { id } = await datasets.create({ name: 'Stort tillägg', columns: [{ name: 'n', type: 'integer', label: 'n' }], rows: [[1], [2]] });
    try {
      const seen = await during(() => face(id), () => datasets.appendRows(id, { columns: ['n'], rows: Array.from({ length: 45000 }, (_, i) => [i + 3]) }));
      assert.ok(seen.every((x) => x === '2: n' || x === '45002: n'), JSON.stringify(seen)); const { engine } = await datasets.ensureOpen(id);
      assert.deepEqual((await engine.exec('select min(n), max(n), count(distinct n), (select n from data order by rowid desc limit 1) from data'))[0].values[0], [1, 45002, 45002, 45002]); assert.equal((await engine.exec("select count(*) from temp.sqlite_master"))[0].values[0][0], 0, 'nothing left beside');
    } finally { await gone([id]); }
    return 'ok';
  }, 60000);

  test('steps whole: a view choice that waits goes on top of what another tab has saved, unless that tab changed the same choice', async (assert) => {
    const { SqliteEngine } = D.require('engines/sqlite'); const made = []; const said = []; const off = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (x && made.includes(x.id) && ['clash', 'remote'].includes(type)) said.push(type); });
    /** Another tab: the file and the record written, and nobody told. */
    const other = async (/** @type {string} */ id, /** @type {string} */ value, more = {}) => {
      const engine = new SqliteEngine(); await engine.start(); await engine.open(await idb.loadBlob('ds:' + id));
      try { await engine.run('update data set a = ?', [value]); await idb.saveBlob('ds:' + id, await engine.export()); await idb.putDataset(Object.assign({}, await idb.getDataset(id), { updatedAt: new Date(Date.now() + 50).toISOString(), rev: idb.stamp() }, more)); } finally { engine.terminate(); }
    };
    const make = async (/** @type {string} */ name) => { const { id } = await datasets.create({ name, columns: [text('a')], rows: [['först']] }); made.push(id); await datasets.flushSaves(); await datasets.ensureOpen(id); return id; };
    const choose = (/** @type {string} */ id, /** @type {any} */ savedViews) => datasets.updateMeta(id, { savedViews }, { quiet: true, later: true }); const kept = async (/** @type {string} */ id) => { const r = await idb.getDataset(id); return [(await datasets.query(id))[0][0], r.savedViews]; };
    try {
      const a = await make('Val ovanpå'); await choose(a, [{ name: 'Min' }]); await other(a, 'andras'); await datasets.flushSaves(); assert.deepEqual([await kept(a), said.splice(0), datasets.inClash(a), datasets.hasPendingSaves(a)], [['andras', [{ name: 'Min' }]], ['remote'], false, false]);
      datasets.close(a); assert.deepEqual([await kept(a), (await datasets.ensureOpen(a)).meta.savedViews], [['andras', [{ name: 'Min' }]], [{ name: 'Min' }]], 'and in the file');
      // A change on its way as a step meets the other's save with only the choice waiting: it is to be done once more, and the choice stays.
      await choose(a, [{ name: 'Min' }, { name: 'Två' }]); await other(a, 'andras igen'); assert.equal(await datasets.saveSteps(a, []), false); datasets.close(a); await datasets.flushSaves(); assert.deepEqual([await kept(a), said.splice(0)], [['andras igen', [{ name: 'Min' }, { name: 'Två' }]], []]);
      const b = await make('Samma val'); await choose(b, [{ name: 'Min' }]); await other(b, 'andras', { savedViews: [{ name: 'Andras' }] }); await datasets.flushSaves(); assert.deepEqual([said.splice(0), datasets.inClash(b)], [['clash'], true], 'the person chooses');
      await datasets.resolveClash(b, 'theirs'); assert.deepEqual([await kept(b), said.splice(0)], [['andras', [{ name: 'Andras' }]], ['remote']]);
      const c = await make('Innehåll med'); await choose(c, [{ name: 'Min' }]); await (await datasets.ensureOpen(c)).engine.run("update data set a = 'mitt'"); datasets.scheduleSave(c); await other(c, 'andras'); await datasets.flushSaves(); assert.deepEqual([said.splice(0), datasets.inClash(c)], [['clash'], true], 'changed content is never let go of'); await datasets.resolveClash(c, 'mine'); assert.deepEqual(await kept(c), ['mitt', [{ name: 'Min' }]]);
    } finally { off(); await gone(made); }
    return 'ok';
  }, 60000);
})();
