// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for comments on datasets and columns (kept in the SQLite file), the readable history, and shared bundles
 * with a message, the sender's name and a change log; opening a bundle can replace datasets that already exist.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const comments = D.require('data/comments');
  const changelog = D.require('data/changelog');
  const workspace = D.require('data/workspace');
  const zip = D.require('platform/storage/zip');
  const t = D.require('ui/i18n').t;
  const created = [];
  let savedAuthor = '';
  const make = async (name) => {
    const meta = await datasets.create({ name, columns: [{ name: 'kommun', type: 'text', label: 'kommun' }, { name: 'folk', type: 'integer', label: 'folk' }], rows: [['Uppsala', 242140], ['Lund', 128487]] });
    created.push(meta.id);
    return meta.id;
  };

  test('comments: one the browser refuses to save is said to be unsaved, and is saved by the next try (P-1928)', async (assert) => {
    const id = await make('Full lagring'); await datasets.flushSaves(); const idb = D.require('platform/storage/idb'); const own = idb.saveBlob; const said = [];
    const off = datasets.subscribe((type, x) => { if (x && x.id === id && (type === 'unsaved' || type === 'saved')) said.push(type); });
    try {
      idb.saveBlob = async () => { throw new Error('QuotaExceededError'); };
      await comments.add(id, { text: 'Får inte plats', column: null });
      for (let i = 0; i < 100 && !said.length; i++) await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual([said, datasets.hasPendingSaves(id)], [['unsaved'], true], 'not said to be saved');
      idb.saveBlob = own; await datasets.flushSaves(); assert.deepEqual([said, datasets.hasPendingSaves(id)], [['unsaved', 'saved'], false], 'saved when there is room');
    } finally { idb.saveBlob = own; off(); }
  });

  test('comments: a dataset removed while it is written is not said to be unsaved, and the page does not ask for it', async (assert) => {
    const id = await make('Borttagen'); await datasets.flushSaves(); const idb = D.require('platform/storage/idb'); const own = idb.deleteDataset; const said = [];
    const off = datasets.subscribe((type, x) => { if (x && x.id === id && type === 'unsaved') said.push(type); });
    const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    try {
      const handle = await datasets.ensureOpen(id); let fail = /** @type {any} */ (null);
      handle.engine.export = () => new Promise((_ok, no) => { fail = no; });
      datasets.scheduleSave(id, 0);
      for (let i = 0; i < 100 && !fail; i++) await wait(20);
      assert.ok(fail, 'it is being written');
      // The record is there still when the write is refused.
      idb.deleteDataset = async (...a) => { await wait(300); return own.apply(idb, /** @type {any} */ (a)); };
      const gone = datasets.remove(id); await wait(20); fail(new Error('SqliteEngine terminated')); await gone;
      assert.deepEqual([said, datasets.hasPendingSaves(id)], [[], false]);
    } finally { idb.deleteDataset = own; off(); }
  });

  test('comments: the page asks before it is left while something is not written, the last second and a half too, and writes it at once (P-1928)', async (assert) => {
    const id = await make('Osparat'); await datasets.flushSaves(); const idb = D.require('platform/storage/idb'); const own = idb.saveBlob;
    const leaving = () => { const e = new Event('beforeunload', { cancelable: true }); globalThis.dispatchEvent(e); return e.defaultPrevented; };
    const until = async (/** @type {() => boolean} */ fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 50)); return fn(); };
    try {
      assert.ok(await until(() => !leaving()), 'nothing waits: no question');
      let written = 0; idb.saveBlob = async (...a) => { written++; return own.apply(idb, /** @type {any} */ (a)); };
      await comments.add(id, { text: 'Nyss skriven', column: null });
      assert.ok(leaving(), 'asked at once, before the save is due'); await until(() => written > 0); assert.ok(written > 0 && !datasets.hasPendingSaves(id), 'and written while it asks');
      assert.ok(await until(() => !leaving()), 'written: no question');
      written = 0; await comments.add(id, { text: 'En till', column: null }); globalThis.dispatchEvent(new Event('pagehide')); await until(() => written > 0); assert.ok(written > 0, 'written when the page is left');
      idb.saveBlob = async () => { throw new Error('QuotaExceededError'); };
      await comments.add(id, { text: 'Får inte plats', column: null }); await datasets.flushSaves().then(() => assert.ok(false, 'refused'), () => {});
      assert.ok(leaving(), 'one refused is asked about'); idb.saveBlob = own; await until(() => !datasets.hasPendingSaves(id));
      await datasets.remove(id); assert.ok(await until(() => !leaving()), 'a dataset taken away holds nobody');
    } finally { idb.saveBlob = own; }
  });

  test('comments: on the dataset and its columns, resolved and removed, kept in the file and in the history', async (assert) => {
    savedAuthor = await comments.author();
    await comments.setAuthor('Testare');
    const id = await make('Kommentarer');
    const first = await comments.add(id, { text: 'Kontrollera källan', column: null });
    const second = await comments.add(id, { text: 'Lund ser lågt ut', column: 'folk' });
    assert.equal(first.author, 'Testare', 'the saved name is used');
    let list = await comments.list(id);
    assert.deepEqual(list.map((c) => [c.text, c.column, c.resolved]), [['Kontrollera källan', null, false], ['Lund ser lågt ut', 'folk', false]]);
    await comments.setResolved(id, second.id, true);
    await datasets.save(id); datasets.close(id);
    list = await comments.list(id);
    assert.ok(list[1].resolved, 'kept after reopening from IndexedDB');
    await comments.remove(id, first.id);
    assert.equal((await comments.list(id)).length, 1);
    let error = '';
    try { await comments.add(id, { text: '   ' }); } catch (err) { error = err.message; }
    assert.equal(error, t('comments.err.empty'));
    try { await comments.add(id, { text: 'x', column: 'saknas' }); } catch (err) { error = err.message; }
    assert.equal(error, t('op.err.unknown.column', { name: 'saknas' }));
    // The history reads as text: the import and the two comments.
    const log = await datasets.log(id);
    const texts = log.map((e) => changelog.describe(e));
    assert.ok(texts.includes(t('log.comment', { author: 'Testare', text: 'Lund ser lågt ut' })), texts.join(' | '));
    assert.equal(changelog.describe({ ts: '', action: 'meta', details: { name: 'x', by: 'Testare' } }), t('log.meta', { fields: t('log.meta.name') }), 'who did it is no changed fact');
    assert.equal(changelog.describe({ ts: '', action: 'import', details: { rows: 8 } }, { madeOf: 'orter' }), t('log.import.made', { name: 'orter' }));
    assert.equal(changelog.actionLabel('comment'), t('log.action.comment'));
    // Rows from the field are said in words, never by the action's own name (K39).
    const field = (/** @type {any} */ details) => changelog.describe(/** @type {any} */ ({ action: 'field', details }));
    assert.equal(field({ device: 'Telefon', rows: 2, photos: 1, flagged: 0 }), t('log.field.from', { what: [t('log.field.rows', { n: 2 }), t('log.field.photos', { n: 1 })].join(', '), device: 'Telefon' }));
    assert.deepEqual([field({ device: '', updated: 1 }), field({ device: '', rows: 0 }), field({ ids: 3 }), field({ conflict: 'x', taken: true })], [t('log.field.updated', { n: 1 }), t('log.field.none'), t('log.field.ids', { n: 3 }), t('log.field.taken')]);
    assert.equal(changelog.describe(/** @type {any} */ ({ action: 'snapshot-x', details: {} })), 'snapshot-x');
    assert.equal(changelog.actionLabel('ny-sort'), 'ny-sort', 'unknown kinds stay as they are');
    return list.length + ' comments';
  }, 30000);

  test('bundles: a message, the sender and the change log travel along; opening one can replace an existing dataset', async (assert) => {
    const id = await make('Paketdata');
    await recipes.apply(id, 'set_label', { column: 'folk', label: 'Folkmängd' });
    await comments.add(id, { text: 'Uppgifterna gäller 2024', column: 'folk' });
    const { blob } = await workspace.bundle({ name: 'Veckans paket', datasetIds: [id], include: { charts: false, dashboards: false, documents: false, notebooks: false, scripts: false }, message: 'Jag har satt etiketter.', author: 'Testare' });
    const opened = await workspace.inspect(blob);
    assert.equal(opened.manifest.kind, 'bundle');
    assert.equal(opened.manifest.author, 'Testare');
    assert.equal(opened.manifest.message, 'Jag har satt etiketter.');
    const steps = opened.manifest.changes.find((c) => c.id === id).entries.map((e) => e.text);
    assert.ok(steps.some((s) => s.includes('Folkmängd')), 'the label step is listed: ' + steps.join(' | '));
    assert.ok(steps.some((s) => s.includes('Uppgifterna gäller 2024')), 'the comment is listed');
    const md = zip.text(opened.entries['CHANGELOG.md']);
    assert.ok(md.startsWith('# Veckans paket') && md.includes('Jag har satt etiketter.') && md.includes('Uppgifterna gäller 2024'), md);
    assert.deepEqual(opened.existing.map((d) => d.id), [id], 'the dataset is already here');
    // Sharing is noted, so the next change log starts after it.
    let log = await datasets.log(id);
    assert.equal(log[log.length - 1].action, 'shared');
    assert.deepEqual((await changelog.forDatasets([id]))[0].entries, [], 'nothing new since sharing');
    // A local change after sharing; opening the bundle without replacing keeps it, with replacing restores the bundle's version.
    await recipes.apply(id, 'set_label', { column: 'folk', label: 'Ändrad här' });
    let res = await workspace.restore(opened);
    assert.equal(res.existing, 1, 'skipped by default');
    assert.equal((await datasets.columns(id))[1].label, 'Ändrad här');
    res = await workspace.restore(opened, { replaceIds: [id] });
    assert.equal(res.replaced.length, 1, 'replaced; skipped: ' + JSON.stringify(res.skipped));
    assert.equal((await datasets.columns(id))[1].label, 'Folkmängd', 'the version in the bundle');
    assert.equal((await comments.list(id))[0].text, 'Uppgifterna gäller 2024', 'comments come with it');
    const versions = await datasets.listVersions(id);
    assert.ok(versions.some((v) => v.label === t('bundle.replaced.version', { name: 'Veckans paket' })), 'the local version is kept: ' + versions.map((v) => v.label).join(', '));
    log = await datasets.log(id);
    const last = log[log.length - 1];
    assert.equal(last.action, 'received');
    assert.equal(changelog.describe(last), t('log.received', { name: 'Veckans paket', author: 'Testare' }));
    return steps.length + ' steps';
  }, 30000);

  test('history: the person\'s own name at the steps only when they gave it and said yes, kept in the dataset and not in copies that leave', async (assert) => {
    const before = { name: await comments.author(), on: await comments.nameInHistory() };
    try {
      await comments.setAuthor('Testare');
      await comments.setNameInHistory(false);
      const id = await make('Historik med namn');
      await recipes.apply(id, 'set_label', { column: 'folk', label: 'Folk' });
      let log = await datasets.log(id);
      assert.ok(log.every((e) => !(e.details && e.details.by)), 'no name without the yes');
      await comments.setNameInHistory(true);
      await recipes.apply(id, 'set_label', { column: 'folk', label: 'Folkmängd' });
      log = await datasets.log(id);
      assert.equal(log[log.length - 1].details.by, 'Testare', 'the name at the step: ' + JSON.stringify(log[log.length - 1]));
      // A bundle's copy keeps the steps but not the names.
      const res = await workspace.bundle({ name: 'Namnlöst', datasetIds: [id], include: {} });
      const entries = await zip.readZip(res.blob);
      const sqlite = D.require('engines/sqlite');
      const engine = new sqlite.SqliteEngine();
      await engine.start();
      try {
        await engine.open(entries[`datasets/${id}.sqlite`].slice().buffer);
        const r = await engine.exec("select count(*) from _log where details like '%Testare%'");
        assert.equal(r[0].values[0][0], 0, 'no name in the copy');
      } finally { engine.terminate(); }
    } finally {
      await comments.setAuthor(before.name); await comments.setNameInHistory(before.on);
    }
    return 'ok';
  });

  test('comments: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    await comments.setAuthor(savedAuthor);
    assert.ok(true);
  });
})();
