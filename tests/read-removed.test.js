// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A dataset removed while a view reads it (P-2522): the fields of the clash check are read again when the check has shown its result, and
 * nobody waits for them. Cut off by the removal, that reading ends without a word; every other fault still comes out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const until = async (fn, what, ms = 30000) => { for (const t0 = performance.now(); performance.now() - t0 < ms;) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
  const model = (name) => D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, name);
  /** Hold the first reading that `which` picks out: it waits for an answer that never comes, as one under way does. */
  async function hold(id, which) {
    const { engine } = await datasets.ensureOpen(id); const call = engine.call; const state = { held: '' };
    engine.call = function (op, args, transfer) { if (!state.held && op === 'exec' && which(args.sql)) { state.held = args.sql; return new Promise((resolve, reject) => { this.pending.set(-1, { resolve, reject }); }); } return call.call(this, op, args, transfer); };
    return state;
  }

  test('removed while read: the fields of the clash check, read again under its result, leave no fault behind (P-2522)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); const at = (sel) => /** @type {any} */ (root.querySelector(sel));
    // A page opened from a file is not told of a fault that nobody caught, so what became of each reading is followed too.
    const real = datasets.unlessRemoved; const readings = /** @type {Array<{cut: boolean, quiet: boolean}>} */ ([]);
    datasets.unlessRemoved = (/** @type {Promise<any>} */ reading) => { const one = { cut: false, quiet: false }; readings.push(one); reading.catch((err) => { one.cut = !!err && err.code === 'ended'; }); return real(reading).then((v) => { one.quiet = true; return v; }); };
    const faults = []; const heard = (/** @type {any} */ ev) => { faults.push(String((ev.reason && ev.reason.message) || ev.reason)); }; globalThis.addEventListener('unhandledrejection', heard); let ds = /** @type {any} */ (null);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); ds = await model('Borttaget under läsningen'); await until(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); shell.activate('kontrollera'); await until(() => at('[data-clash-run]'), 'the tool');
      const state = await hold(ds.id, (sql) => !!at('[data-clash-result]') && /distinct vaning/.test(sql)); (at('[data-clash-run]').querySelector('button') || at('[data-clash-run]')).click();
      await until(() => state.held, 'the fields read again under the result', 60000); root.remove(); await datasets.remove(ds.id); await new Promise((r) => setTimeout(r, 300));
      assert.deepEqual(faults, [], 'nothing uncaught'); assert.deepEqual(readings.filter((x) => x.cut), [{ cut: true, quiet: true }], 'the fields\' own reading was cut off, and ended without a word'); assert.ok(!(await datasets.get(ds.id)), 'removed');
    } finally { datasets.unlessRemoved = real; globalThis.removeEventListener('unhandledrejection', heard); root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('removed while read: only the end of a reading of a removed dataset is quiet (P-2522)', async (assert) => {
    const said = async (reading) => { try { return ['quiet', await datasets.unlessRemoved(reading)]; } catch (err) { return [/** @type {any} */ (err).message]; } }; const sql = 'select count(*) from data'; const made = [];
    try {
      const [gone, closed] = [await model('Borttaget'), await model('Stängt')]; made.push(gone.id, closed.id);
      const held = async (id, end) => { await hold(id, (x) => x === sql); const { engine } = await datasets.ensureOpen(id); const reading = said(engine.exec(sql)); await end(); return { engine, said: await reading }; };
      const one = await held(gone.id, () => datasets.remove(gone.id)); assert.deepEqual(one.said, ['quiet', undefined], 'cut off by the removal');
      assert.deepEqual(await said((async () => one.engine.exec(sql))()), ['quiet', undefined], 'asked of an engine that was shut meanwhile'); assert.deepEqual(await said(datasets.ensureOpen(gone.id)), ['quiet', undefined], 'or opened after it went');
      assert.deepEqual(await said(Promise.reject(new Error('no such column'))), ['no such column'], 'another fault'); assert.deepEqual(await said(Promise.reject(Object.assign(new Error('busy'), { code: 'busy', dataset: gone.id }))), ['busy'], 'another fault of a removed dataset');
      const two = await held(closed.id, async () => datasets.close(closed.id)); assert.deepEqual(two.said, ['SqliteEngine terminated'], 'one that was only closed is there still'); assert.deepEqual(await said(Promise.resolve(3)), ['quiet', 3], 'and an answer is given on');
    } finally { for (const id of made) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
