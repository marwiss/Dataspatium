// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The same dataset changed in two tabs (P-2337): the one who saves last chooses, and nothing is written over before that. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const sqlite = D.require('engines/sqlite');
  const sync = D.require('platform/sync'); const recipes = D.require('data/recipes'); const comments = D.require('data/comments');
  const { t } = D.require('ui/i18n');
  const created = [];
  const until = async (/** @type {() => any} */ fn, what = '') => { for (let n = 0; n < 200; n++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timeout: ' + what); };
  const make = async (/** @type {string} */ name) => { const meta = await datasets.create({ name, columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] }); created.push(meta.id); await datasets.flushSaves(); return meta.id; };
  /** Another tab, as its own handle at the stored file: it writes the file and the record, and says nothing to anybody. */
  async function otherTab(/** @type {string} */ id, /** @type {string} */ value, /** @type {Record<string, any>} */ more = {}, statement = '') {
    const engine = new sqlite.SqliteEngine(); await engine.start(); await engine.open(/** @type {any} */ (await idb.loadBlob('ds:' + id)));
    try {
      if (statement) await engine.run(statement); else await engine.run('update data set a = ?', [value]);
      await idb.saveBlob('ds:' + id, await engine.export());
      await idb.putDataset(Object.assign({}, await idb.getDataset(id), { updatedAt: new Date(Date.now() + 50).toISOString(), rev: idb.stamp() }, more));
    } finally { engine.terminate(); }
  }
  /** What the file in the browser's database holds, whatever is open here. */
  async function stored(/** @type {string} */ id) {
    const engine = new sqlite.SqliteEngine(); await engine.start(); await engine.open(/** @type {any} */ (await idb.loadBlob('ds:' + id)));
    try { return (await engine.exec('select a from data'))[0].values[0][0]; } finally { engine.terminate(); }
  }
  /** What is shown here. A reading under way when the other tab's word closes the dataset is cut off (code 'ended'), and read again, as the views do. */
  const here = async (/** @type {string} */ id) => { const read = async () => (await datasets.query(id))[0][0]; try { return await read(); } catch (err) { if (/** @type {any} */ (err).code !== 'ended') throw err; return read(); } };
  const change = async (/** @type {string} */ id, /** @type {string} */ value) => { const { engine } = await datasets.ensureOpen(id); await engine.run('update data set a = ?', [value]); };
  /** Both have changed it, and this tab has tried to save. */
  async function clash(/** @type {string} */ name) {
    const id = await make(name); await datasets.ensureOpen(id); await change(id, 'min'); await otherTab(id, 'andras');
    await datasets.save(id); return id;
  }

  test('two tabs: the one who saves last is asked, and until then both are left as they are', async (assert) => {
    const id = await make('Två flikar väljer'); const said = [];
    const off = datasets.subscribe((type, x) => { if (x && x.id === id && ['clash', 'saved', 'unsaved'].includes(type)) said.push(type); });
    try {
      await change(id, 'min'); await otherTab(id, 'andras');
      datasets.scheduleSave(id, 0); await until(() => said.length, 'the clash');
      assert.deepEqual([said, await stored(id), await here(id), datasets.inClash(id), datasets.holds(id), datasets.hasPendingSaves(id)], [['clash'], 'andras', 'min', true, true, true]);
      // What waits, what is tried again and what the other tab says change nothing.
      await change(id, 'min igen'); datasets.scheduleSave(id, 0); await datasets.flushSaves(); await datasets.save(id); await datasets.updateMeta(id, { description: 'Mitt' }); await datasets.updateMeta(id, {}, { quiet: true });
      assert.deepEqual(await datasets.lookAgain(), []);
      assert.deepEqual([said.includes('saved'), said.includes('unsaved'), await stored(id), await here(id)], [false, false, 'andras', 'min igen']);
      assert.deepEqual([(await datasets.get(id)).description, (await datasets.list()).find((d) => d.id === id).description, (await idb.getDataset(id)).description], ['Mitt', 'Mitt', ''], 'the lists show what is here');
      await datasets.moveToPlace(id, 'none').then(() => assert.ok(false, 'moved'), (err) => assert.equal(err.message, t('datasets.clash.first')));
    } finally { off(); await datasets.resolveClash(id, 'theirs'); }
    assert.ok(!datasets.hasPendingSaves(id), 'nothing waits when it is chosen');
    return 'ok';
  }, 30000);

  /** The other tab has saved, and its word reaches this one in this very moment. */
  const heardOf = async (/** @type {string} */ id, /** @type {string} */ statement, value = '') => {
    await otherTab(id, value, {}, statement); const { updatedAt } = await idb.getDataset(id);
    window.dispatchEvent(new StorageEvent('storage', { key: sync.NAME, newValue: JSON.stringify({ tab: 'another', kind: 'datasets', action: 'saved', payload: { id, name: '', updatedAt } }) }));
  };
  const heard = (/** @type {string} */ id, /** @type {string} */ value) => heardOf(id, '', value);
  /** Does `then` once, when the open dataset has done the first statement with the word in it. */
  const after = async (/** @type {string} */ id, /** @type {string} */ word, /** @type {() => Promise<any>} */ then) => {
    const { engine } = await datasets.ensureOpen(id); const run = engine.run; let done = false;
    engine.run = async function (/** @type {string} */ sql, /** @type {any[]} */ ...rest) { const got = await run.call(this, sql, ...rest); if (!done && sql.includes(word)) { done = true; await then(); } return got; };
    return () => { delete engine.run; if (!done) throw new Error('never run: ' + word); };
  };
  const cell = (/** @type {string} */ id, value = 'min') => recipes.apply(id, 'edit_cell', { rowid: 1, column: 'a', value });

  test('two tabs: a change on its way when the other tab saves is not lost: a cell, a long step, a comment, a statement and one that is saved at the end', async (assert) => {
    /** @type {Record<string, [string, (id: string) => Promise<any>, (id: string) => Promise<any>]>} */
    const ways = {
      cell: ['release dm_op', cell, here],
      'long step': ['savepoint dm_op', cell, here],
      comment: ['insert into _comments', (id) => comments.add(id, { text: 'min', author: 'A' }), async (id) => (await comments.list(id)).map((/** @type {any} */ c) => c.text).join()],
      statement: ['update data', async (id) => { await change(id, 'min'); datasets.scheduleSave(id, 0); }, here],
      'saved at the end': ['update data', async (id) => { await change(id, 'min'); await datasets.save(id); }, here],
    };
    const got = [];
    for (const [name, [word, act, read]] of Object.entries(ways)) {
      const id = await make('På väg: ' + name); const met = await after(id, word, async () => { await heard(id, 'andras'); if (name === 'long step') await new Promise((r) => setTimeout(r, 3500)); });
      let said = ''; try { await act(id); } catch (_err) { said = 'refused'; } met();
      await datasets.flushSaves(); got.push([name, said, datasets.inClash(id), await read(id), await stored(id)]);
      if (datasets.inClash(id)) await datasets.resolveClash(id, 'theirs');
    }
    assert.deepEqual(got, Object.keys(ways).map((name) => [name, '', true, 'min', 'andras']));
    return 'ok';
  }, 60000);

  test('two tabs: a change that nobody asks to have saved is asked about too, and goes along when the dataset is put in the trash', async (assert) => {
    const id = await make('Ingen sparar'); await change(id, 'min'); await heard(id, 'andras');
    await until(() => datasets.inClash(id), 'the question'); assert.deepEqual([await here(id), await stored(id)], ['min', 'andras']); await datasets.resolveClash(id, 'theirs');
    await change(id, 'med'); await datasets.trash([id]); assert.equal(await stored(id), 'med'); await datasets.restore([id]);
    await datasets.borrow(id, async () => {}); datasets.close(id); await datasets.borrow(id, () => change(id, 'lånad')); assert.equal(await here(id), 'lånad', 'not closed with it'); await datasets.save(id);
    return 'ok';
  }, 60000);

  test('two tabs: nothing left to save holds nothing: the other tab\'s is read when a change failed, was taken back or met no row, and after what is no change', async (assert) => {
    const id = await make('Inget kvar'); const e = async () => (await datasets.ensureOpen(id)).engine; const bad = (/** @type {Promise<any>} */ p) => p.then(() => { throw new Error('it went through'); }, () => {});
    /** @type {Record<string, () => Promise<any>>} */
    const ways = {
      read: async () => { await here(id); await datasets.columnStats(id, 'a'); await comments.list(id); },
      index: async () => (await e()).run('create index if not exists i_a on data(a)'),
      'for the moment': async () => { await (await e()).run('create temp table t_a (x)'); },
      'no row': async () => (await e()).run('update data set a = ? where a = ?', ['x', 'finns inte']),
      failed: async () => bad((await e()).run('update data set b = 1')),
      'failed rows': async () => bad((await e()).insertRows('data', ['b'], [[1]])),
      'taken back': async () => { const x = await e(); await x.run('savepoint p'); await x.run("update data set a = 'halv'"); await x.run('rollback to p'); await x.run('release p'); },
      'failed step': async () => bad(recipes.apply(id, 'sql', { statement: 'update data set finns_inte = 1' })),
      aid: async () => { await datasets.updateMeta(id, { savedViews: [] }, { quiet: true }); },
      saved: async () => { await change(id, 'sparad'); await datasets.save(id); },
    };
    for (const [name, act] of Object.entries(ways)) {
      await act(); assert.equal(datasets.changing(id), false, name); await heard(id, name);
      assert.deepEqual([await here(id), datasets.inClash(id), datasets.hasPendingSaves(id)], [name, false, false], name);
    }
    // A step that is taken back after the word came: then it is read.
    const x = await e(); await x.run('savepoint p'); await x.run("update data set a = 'halv'"); await heard(id, 'sist'); assert.equal(await here(id), 'halv', 'not taken away in the middle');
    await x.run('rollback to p'); await x.run('release p'); await until(async () => (await here(id)) === 'sist', 'the other tab\'s'); assert.ok(!datasets.inClash(id), 'without a question');
    // The same with a step of the app that writes and then fails: the word came in between.
    const met = await after(id, 'savepoint dm_op', () => heard(id, 'efter steget')); await bad(recipes.apply(id, 'sql', { statement: "update data set a = 'halv'; update data set finns_inte = 1" })); met();
    await until(async () => (await here(id)) === 'efter steget', 'the other tab\'s after the step'); assert.deepEqual([datasets.changing(id), datasets.inClash(id), datasets.hasPendingSaves(id)], [false, false, false]);
    return 'ok';
  }, 60000);

  test('two tabs: a reading that the other tab\'s save cuts off is done again and gives what it saved, one of a dataset closed here or removed is not (P-2960)', async (assert) => {
    const query = D.require('data/query'); const first = async (/** @type {string} */ id) => (await comments.list(id)).length;
    /** The next question to the open dataset waits for an answer that never comes; `end` is done when it is asked. */
    const cut = async (/** @type {string} */ id, /** @type {(id: string) => Promise<any>} */ read, /** @type {() => any} */ end) => {
      const { engine } = await datasets.ensureOpen(id); const call = engine.call; let asked = /** @type {any} */ (null); const under = new Promise((r) => { asked = r; });
      engine.call = function (/** @type {string} */ op, /** @type {any} */ args, /** @type {any[]} */ ...rest) { if (!asked) return call.call(this, op, args, ...rest); const tell = asked; asked = null; return new Promise((resolve, reject) => { this.pending.set(-1, { resolve, reject }); tell(null); }); };
      const got = read(id).then((v) => v, (err) => err.code || err.message); await under; await end(); return got;
    };
    /** @type {Record<string, [(id: string) => Promise<any>, any]>} */
    const ways = { query: [here, 'ny'], count: [(id) => datasets.count(id, { search: 'ny' }), 1], columnStats: [async (id) => (await datasets.columnStats(id, 'a')).max, 'ny'], log: [async (id) => (await datasets.log(id)).length > 0, true], comments: [first, 0], select: [async (id) => (await query.select(id, 'select a from data')).values[0][0], 'ny'] };
    for (const [name, [read, want]] of Object.entries(ways)) { const id = await make('Avbruten: ' + name); await comments.list(id); assert.equal(await cut(id, read, () => heard(id, 'ny')), want, name); }
    const shut = await make('Stängd här'); assert.equal(await cut(shut, here, () => datasets.close(shut)), 'ended', 'closed by whoever had it open'); assert.equal(await here(shut), 'först');
    const gone = await make('Borttagen'); assert.equal(await cut(gone, here, () => datasets.remove(gone)), 'ended', 'removed');
    return 'ok';
  }, 60000);

  test('two tabs: a table, a model and a graph that are only read and asked are never held, and what the other tab saves is read', async (assert) => {
    const table = await make('Bara läst'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const model = (await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'last.ifc' })], 'last.ifc'), { format: 'model' }, null, 'Bara läst modell')).id; created.push(model);
    const graph = D.require('data/graph'); const net = (await graph.createGraphDataset({ name: 'Bara läst graf', graph: { directed: true, nodes: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], edges: [{ source: 'a', target: 'b', type: 'TILL' }] }, source: { kind: 'test' } })).id; created.push(net);
    await datasets.flushSaves(); const all = [table, model, net]; for (const id of all) datasets.close(id);
    const held = new Set(); const look = setInterval(() => { for (const id of all) if (datasets.changing(id)) held.add(id); }, 5);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await shell.reloadDatasets();
      for (const id of all) for (const mode of ['hantera', 'soka', 'bearbeta', 'kontrollera', 'analysera', 'visualisera']) { shell.store.set({ selectedId: id }); await shell.activate(mode); await new Promise((r) => setTimeout(r, 400)); }
      await shell.activate('hantera');
      for (const id of all) { await datasets.query(id, { limit: 5 }); await comments.list(id); await D.require('data/query').select(id, 'select count(*) from data'); const column = id === table ? 'a' : 'namn'; await D.require('data/rules').run(id, [{ id: 'r1', type: 'notnull', column }, { id: 'r2', type: 'reference', column, dataset: table, refColumn: 'a' }]); await datasets.exportBytes(id); }
      await graph.whole(net); await D.require('data/model').original(model);
      await datasets.flushSaves(); assert.deepEqual([Array.from(held, (id) => all.indexOf(id)), all.map((id) => datasets.isOpen(id)), all.map((id) => datasets.changing(id))], [[], [true, true, true], [false, false, false]], 'never held');
      const rows = await Promise.all(all.map((id) => datasets.count(id)));
      for (const id of all) await heardOf(id, 'delete from data where rowid = (select max(rowid) from data)');
      for (const [i, id] of all.entries()) await until(async () => (await datasets.count(id)) === rows[i] - 1, 'read again: ' + i);
      assert.deepEqual(all.map((id) => datasets.inClash(id)), [false, false, false]);
    } finally { clearInterval(look); root.remove(); for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove(); }
    return 'ok';
  }, 120000);

  test('two tabs: keep mine writes it over the other\'s, with the versions of both, and a third save asks again', async (assert) => {
    const id = await clash('Behåll min');
    const mine = await datasets.snapshot(id, 'Min version');
    assert.deepEqual([(await datasets.listVersions(id)).map((v) => v.label), await stored(id)], [['Min version'], 'andras'], 'a version kept meanwhile is in the list');
    await otherTab(id, 'andras två');
    await datasets.resolveClash(id, 'mine');
    assert.deepEqual([datasets.inClash(id), await stored(id)], [true, 'andras två'], 'saved there once more: asked once more');
    await idb.putDataset(Object.assign({}, await idb.getDataset(id), { versions: (await datasets.listVersions(id)).concat([{ n: mine.n + 1, label: 'Deras version' }]) }));
    await datasets.resolveClash(id, 'mine');
    assert.deepEqual([datasets.inClash(id), datasets.hasPendingSaves(id), await stored(id), await here(id)], [false, false, 'min', 'min']);
    assert.deepEqual((await datasets.listVersions(id)).map((v) => v.label), ['Min version', 'Deras version']);
    await change(id, 'vidare'); await datasets.save(id); assert.deepEqual([datasets.inClash(id), await stored(id)], [false, 'vidare'], 'and goes on as before');
    return 'ok';
  }, 30000);

  test('two tabs: take the other\'s lets go of mine, and save mine as new keeps both', async (assert) => {
    const id = await clash('Ta den andras'); const heard = []; const off = datasets.subscribe((type, x) => { if (type === 'remote') heard.push([x.id, x.action, datasets.isOpen(id)]); });
    try {
      datasets.scheduleSave(id, 60000); await datasets.resolveClash(id, 'theirs');
      assert.deepEqual([heard, await here(id), await stored(id), datasets.holds(id), datasets.inClash(id)], [[[id, 'saved', false]], 'andras', 'andras', false, false]);
    } finally { off(); }
    const two = await clash('Spara som ny'); const own = idb.saveBlob;
    idb.saveBlob = async () => { throw new Error('QuotaExceededError'); };
    try { await datasets.resolveClash(two, 'copy', { name: 'Kopian' }).then(() => assert.ok(false, 'saved'), () => {}); } finally { idb.saveBlob = own; }
    assert.deepEqual([datasets.inClash(two), await here(two)], [true, 'min'], 'no room for it: nothing is let go of');
    const copy = await datasets.resolveClash(two, 'copy', { name: 'Kopian' }); created.push(copy.id);
    assert.deepEqual([copy.id !== two, copy.name, await here(copy.id), await stored(copy.id), await here(two), datasets.inClash(two)], [true, 'Kopian', 'min', 'min', 'andras', false]);
    return 'ok';
  }, 30000);

  test('two tabs: a save that comes between the check and the write is seen too, in a large file and a small', async (assert) => {
    for (const size of [0, 9]) {
      const id = await make('Emellan ' + size); await change(id, 'min');
      if (size) await (await datasets.ensureOpen(id)).engine.run('create table fyll as select randomblob(?) as x', [size * 1048576]);
      const own = idb.saveBlob; let once = true;
      idb.saveBlob = async (...a) => { if (once && a[0] === 'ds:' + id) { once = false; await idb.putDataset(Object.assign({}, await idb.getDataset(id), { rev: idb.stamp(), description: 'emellan' })); } return own.apply(idb, /** @type {any} */ (a)); };
      try { await datasets.save(id); } finally { idb.saveBlob = own; }
      assert.deepEqual([datasets.inClash(id), await stored(id), (await idb.getDataset(id)).description], [true, 'först', 'emellan'], 'size ' + size);
      await datasets.resolveClash(id, 'theirs');
    }
    return 'ok';
  }, 60000);

  test('two tabs: a viewing aid written in another tab is read when this one is taken up again, without a word and with the undo kept', async (assert) => {
    const id = await make('Hjälpmedel'); await D.ensure(['recipes'], () => null); const recipes = D.require('data/recipes');
    await datasets.ensureOpen(id); await recipes.apply(id, 'edit_cell', { rowid: 1, column: 'a', value: 'steget' }); await datasets.flushSaves();
    const heard = []; const off = datasets.subscribe((type, x) => { if (type === 'remote' && x.id === id) heard.push(x); });
    try {
      await idb.putDataset(Object.assign({}, await idb.getDataset(id), { rev: idb.stamp() }));
      assert.deepEqual(await datasets.lookAgain(), [id]); assert.ok(heard[0].quiet, 'quiet');
      assert.ok(recipes.canUndo(id), 'the undo stays'); assert.deepEqual(await datasets.lookAgain(), []);
      await datasets.ensureOpen(id);
      await idb.putDataset(Object.assign({}, await idb.getDataset(id), { rev: idb.stamp(), updatedAt: new Date(Date.now() + 50).toISOString() }));
      assert.deepEqual(await datasets.lookAgain(), [id]); assert.ok(!heard[1].quiet && !recipes.canUndo(id), 'a change takes it');
    } finally { off(); }
    // A step that meets another tab's save: taken back as ever when mine is kept, forgotten with the other's.
    for (const choice of /** @type {const} */ (['mine', 'theirs'])) {
      await datasets.ensureOpen(id); await otherTab(id, 'andras'); await recipes.apply(id, 'edit_cell', { rowid: 1, column: 'a', value: 'mitt steg' }); await datasets.flushSaves();
      assert.deepEqual([datasets.inClash(id), recipes.canUndo(id), await stored(id)], [true, true, 'andras'], choice);
      await datasets.resolveClash(id, choice); assert.equal(recipes.canUndo(id), choice === 'mine', choice);
      if (choice === 'mine') { await recipes.undo(id); await datasets.flushSaves(); assert.deepEqual([await stored(id), datasets.inClash(id)], ['steget', false]); } else assert.equal(await here(id), 'andras');
    }
    return 'ok';
  }, 30000);

  test('two tabs: the shell says it where the person works, asks when told to, and the start asks nothing', async (assert) => {
    const id = await make('Skalet frågar'); const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const toast = () => Array.from(document.querySelectorAll('.dm-toast')).find((x) => (x.textContent || '').includes('Skalet frågar') && x.querySelector('dm-button[label="' + t('datasets.clash.choose') + '"]'));
    const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click();
    const dialog = () => { const b = document.querySelector(`[data-clash="${id}"]`); return b && b.closest('dialog'); };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await shell.reloadDatasets(); shell.store.set({ selectedId: id });
      assert.ok(!toast() && !dialog(), 'nothing at the start');
      await change(id, 'min'); await otherTab(id, 'andras'); await datasets.save(id);
      const el = await until(toast, 'the message'); assert.ok(!dialog(), 'no dialog of its own'); assert.equal(shell.store.get().status, 'unsaved');
      await datasets.save(id); assert.equal(Array.from(document.querySelectorAll('.dm-toast')).filter((x) => (x.textContent || '').includes('Skalet frågar')).length, 1, 'said once');
      press(/** @type {any} */ (el).querySelector('dm-button[label="' + t('datasets.clash.choose') + '"]')); await until(dialog, 'the dialog');
      press(/** @type {any} */ (dialog()).querySelector('.dm-dialog-actions dm-button')); await until(() => !dialog() && toast(), 'later brings the message back');
      assert.ok(datasets.inClash(id));
      press(/** @type {any} */ (toast()).querySelector('dm-button[label="' + t('datasets.clash.choose') + '"]')); await until(dialog, 'the dialog again');
      press(/** @type {any} */ (dialog()).querySelector('[data-clash-choice="copy"]')); await until(() => !datasets.inClash(id) && shell.store.get().selectedId !== id, 'the copy chosen');
      const copy = shell.store.get().selectedId; created.push(copy);
      assert.deepEqual([(await datasets.get(copy)).name, await here(copy), await here(id)], [t('datasets.clash.copy.name', { name: 'Skalet frågar' }), 'min', 'andras']);
      await until(() => shell.store.get().status === 'saved', 'saved');
      assert.ok(!toast() && !dialog(), 'and the message is gone');
    } finally { root.remove(); for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove(); }
    return 'ok';
  }, 60000);

  test('two tabs: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });
})();
