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
  const { t } = D.require('ui/i18n');
  const created = [];
  const until = async (/** @type {() => any} */ fn, what = '') => { for (let n = 0; n < 200; n++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timeout: ' + what); };
  const make = async (/** @type {string} */ name) => { const meta = await datasets.create({ name, columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] }); created.push(meta.id); await datasets.flushSaves(); return meta.id; };
  /** Another tab, as its own handle at the stored file: it writes the file and the record, and says nothing to anybody. */
  async function otherTab(/** @type {string} */ id, /** @type {string} */ value, /** @type {Record<string, any>} */ more = {}) {
    const engine = new sqlite.SqliteEngine(); await engine.start(); await engine.open(/** @type {any} */ (await idb.loadBlob('ds:' + id)));
    try {
      await engine.run('update data set a = ?', [value]);
      await idb.saveBlob('ds:' + id, await engine.export());
      await idb.putDataset(Object.assign({}, await idb.getDataset(id), { updatedAt: new Date(Date.now() + 50).toISOString(), rev: idb.stamp() }, more));
    } finally { engine.terminate(); }
  }
  /** What the file in the browser's database holds, whatever is open here. */
  async function stored(/** @type {string} */ id) {
    const engine = new sqlite.SqliteEngine(); await engine.start(); await engine.open(/** @type {any} */ (await idb.loadBlob('ds:' + id)));
    try { return (await engine.exec('select a from data'))[0].values[0][0]; } finally { engine.terminate(); }
  }
  const here = async (/** @type {string} */ id) => (await datasets.query(id))[0][0];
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
