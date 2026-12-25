// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for linked files (data/linked): a dataset from a linked file is read again from disk with its recipe replayed; the handle is a test double. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const runner = D.require('api/runner');
  const linked = D.require('data/linked');
  const t = D.require('ui/i18n').t;

  test('linked: a dataset from a linked file is read again from disk with its recipe replayed', async (assert) => {
    let csv = 'kommun;antal\nUmeå;3\nLuleå;4\nKiruna;5\n';
    let stamp = Date.now() - 60000;
    const handle = { kind: 'file', name: 'lankad.csv', getFile: async () => new File([csv], 'lankad.csv', { type: 'text/csv', lastModified: stamp }), queryPermission: async () => 'granted', requestPermission: async () => 'granted' };
    const first = await handle.getFile();
    const meta = await importer.run(first, { linked: true }, null, 'Länkad');
    try {
      assert.ok(linked.isLinked(meta), 'marked as linked');
      assert.equal(meta.source.linked, true);
      assert.equal(meta.source.fileName, 'lankad.csv');
      await linked.link(meta.id, handle);
      assert.equal(await linked.handleFor(meta.id), handle);
      assert.equal(await linked.changed(meta.id), false, 'unchanged right after the import');
      await recipes.apply(meta.id, 'rename_column', { column: 'kommun', name: 'namn' });
      csv = 'kommun;antal\nUmeå;3\nLuleå;4\nKiruna;5\nPiteå;2\n';
      stamp = Date.now();
      assert.equal(await linked.changed(meta.id), true, 'the file on disk differs');
      const res = await runner.refreshDataset(meta.id);
      assert.equal(res.rows, 4);
      assert.equal(res.steps, 1, 'the rename step was replayed');
      const cols = await datasets.columns(meta.id);
      assert.deepEqual(cols.map((c) => c.name), ['namn', 'antal']);
      const after = await datasets.get(meta.id);
      assert.equal(after.rowCount, 4);
      assert.equal(after.source.size, new Blob([csv]).size, 'size follows the file');
      assert.ok(after.source.linked, 'still linked');
      // Without the handle (a new browser profile) the refresh explains what to do.
      await linked.unlink(meta.id);
      let err = null;
      try { await runner.refreshDataset(meta.id); } catch (e) { err = e; }
      assert.equal(err && err.message, t('linked.err.nohandle'));
      // A denied permission is reported too.
      await linked.link(meta.id, Object.assign({}, handle, { queryPermission: async () => 'prompt', requestPermission: async () => 'denied' }));
      err = null;
      try { await linked.file(meta.id); } catch (e) { err = e; }
      assert.equal(err && err.message, t('linked.err.denied'));
      return 'ok';
    } finally {
      await linked.unlink(meta.id).catch(() => {});
      await datasets.remove(meta.id);
    }
  }, 30000);

  test('linked: a file changed on disk between the choice and Importera is said in Swedish, not in the browser\'s words (J94)', async (assert) => {
    const wait = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 40)); } };
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const had = Object.getOwnPropertyDescriptor(globalThis, 'showOpenFilePicker'); const run = importer.run;
    try {
      const file = new File(['kommun;antal\nUmeå;3\nLuleå;4\n'], 'andrad.csv', { type: 'text/csv' });
      Object.defineProperty(globalThis, 'showOpenFilePicker', { configurable: true, writable: true, value: async () => [{ kind: 'file', name: 'andrad.csv', getFile: async () => file }] });
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await shell.activate('inhamta');
      const button = (key) => Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.getAttribute('label') === t(key));
      (await wait(() => button('linked.pick'), 15000, 'the way to a linked file')).querySelector('button').click();
      const go = await wait(() => { const b = button('common.import'); return b && !b.querySelector('button').disabled && b; }, 15000, 'Importera');
      importer.run = async () => { throw new DOMException('The requested file could not be read, typically due to permission problems', 'NotReadableError'); };
      go.querySelector('button').click();
      const said = await wait(() => root.querySelector('.dm-center .dm-error'), 8000, 'the reason');
      assert.equal(said.textContent, t('import.err.changed'));
    } finally {
      importer.run = run;
      if (had) Object.defineProperty(globalThis, 'showOpenFilePicker', had); else delete /** @type {any} */ (globalThis).showOpenFilePicker;
      root.remove();
    }
    return 'ok';
  }, 45000);
})();
