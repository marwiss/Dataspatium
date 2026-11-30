// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for storage places beyond the browser (platform/storage/places and data/datasets, F169 c): a folder picked in Chromium,
 * stood in for by an in-memory directory handle, and the bridge's folder, stood in for by a stubbed call. A dataset moved there is
 * written and read there and no longer kept in the browser; its trash is the folder's own Papperskorg; it goes back to the
 * browser; the folder opened as a new place (another computer) gives the same dataset back; access asked again after a reload;
 * names that are paths are refused; and the tree and the status line show the place. Nothing touches the disk or the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** An in-memory directory handle with the methods of File System Access that the app uses. */
  class MemDir {
    constructor(name) { this.kind = 'directory'; this.name = name; this.files = new Map(); this.dirs = new Map(); this.permission = 'granted'; }
    async getDirectoryHandle(name, o = {}) { if (!this.dirs.has(name)) { if (!o.create) throw Object.assign(new Error('not found'), { name: 'NotFoundError' }); const d = new MemDir(name); d.permission = this.permission; this.dirs.set(name, d); } return this.dirs.get(name); }
    async getFileHandle(name, o = {}) {
      if (!this.files.has(name) && !o.create) throw Object.assign(new Error('not found'), { name: 'NotFoundError' });
      const dir = this;
      return {
        kind: 'file', name,
        async getFile() { const b = dir.files.get(name) || new Uint8Array(0); return new File([b], name); },
        async createWritable() { const parts = []; return { async write(d) { parts.push(d instanceof Uint8Array ? d.slice() : new Uint8Array(await new Blob([d]).arrayBuffer())); }, async close() { const n = parts.reduce((s, p) => s + p.length, 0); const out = new Uint8Array(n); let o2 = 0; for (const p of parts) { out.set(p, o2); o2 += p.length; } dir.files.set(name, out); } }; },
      };
    }
    async removeEntry(name) { if (!this.files.delete(name) && !this.dirs.delete(name)) throw new Error('not found'); }
    async *entries() { for (const [n] of this.files) yield [n, await this.getFileHandle(n)]; for (const [n, d] of this.dirs) yield [n, d]; }
    async queryPermission() { return this.permission; }
    async requestPermission() { this.permission = 'granted'; return 'granted'; }
  }
  const places = () => D.require('platform/storage/places');
  const datasets = () => D.require('data/datasets');
  const idb = () => D.require('platform/storage/idb');
  const made = [];
  async function table(name) {
    const meta = await datasets().create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['a', 1], ['b', 2], ['c', 3]] });
    made.push(meta.id);
    return meta;
  }
  async function cleanup() {
    for (const id of made.splice(0)) await datasets().remove(id).catch(() => {});
    for (const p of places().known()) await places().forget(p.id);
    places().setStubs(null);
  }

  test('places: a dataset moved to a folder is written and read there, its trash is the folder\'s own, and it goes back to the browser', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const dir = new MemDir('Projektmapp');
    try {
      const place = await pl.addWithHandle(dir);
      assert.deepEqual([place.kind, place.name], ['fsa', 'Projektmapp']);
      const meta = await table('Inventering å');
      await ds.moveToPlace(meta.id, place.id);
      const rec = await ds.get(meta.id);
      assert.ok(rec.place === place.id && rec.placeFile.startsWith('Inventering') && rec.placeFile.endsWith('__' + meta.id + '.dataspatium.sqlite'), 'named by its name and id: ' + rec.placeFile);
      assert.ok(dir.files.has(rec.placeFile), 'the file in the folder');
      assert.equal(new TextDecoder().decode(dir.files.get(rec.placeFile).subarray(0, 15)), 'SQLite format 3', 'a SQLite file');
      assert.equal(await idb().loadBlob('ds:' + meta.id), null, 'no longer in the browser');
      // Read there and written there.
      ds.close(meta.id);
      const rows = await ds.allRows(meta.id);
      assert.equal(rows.length, 3, 'read from the folder');
      const h = await ds.ensureOpen(meta.id);
      await h.engine.run("insert into data (namn, antal) values ('d', 4)");
      await ds.save(meta.id);
      ds.close(meta.id);
      assert.equal((await ds.allRows(meta.id)).length, 4, 'the edit written to the folder');
      // The folder's own trash, and back.
      await ds.trash([meta.id]);
      assert.ok(!dir.files.has(rec.placeFile) && dir.dirs.get('Papperskorg').files.has(rec.placeFile), 'in the folder\'s Papperskorg');
      assert.equal(await idb().loadBlob('ds:' + meta.id), null, 'never in the browser\'s store');
      await ds.restore([meta.id]);
      assert.ok(dir.files.has(rec.placeFile) && !dir.dirs.get('Papperskorg').files.has(rec.placeFile), 'back in the folder');
      // A copy into the place, and the original back into the browser (the folder's copy into its trash).
      const copy = await ds.copyToPlace(meta.id, place.id);
      made.push(copy.id);
      assert.ok(copy.place === place.id && copy.id !== meta.id && dir.files.has(copy.placeFile), 'a copy in the folder');
      await ds.moveToPlace(meta.id, null);
      assert.ok(!(await ds.get(meta.id)).place && (await idb().loadBlob('ds:' + meta.id)), 'back in the browser');
      assert.ok(!dir.files.has(rec.placeFile) && dir.dirs.get('Papperskorg').files.has(rec.placeFile), 'the folder\'s copy in its trash');
      ds.close(meta.id);
      assert.equal((await ds.allRows(meta.id)).length, 4, 'the same rows');
      // Removed for good: only from the folder's trash.
      await ds.remove(copy.id);
      made.splice(made.indexOf(copy.id), 1);
      assert.ok(!dir.files.has(copy.placeFile) && !dir.dirs.get('Papperskorg').files.has(copy.placeFile), 'gone from the trash');
      // Names are never paths.
      let refused = 0;
      for (const bad of ['../x.sqlite', 'a/b.sqlite', '.dold']) { try { await pl.write(place.id, bad, new Uint8Array(1)); } catch (_e) { refused++; } }
      assert.equal(refused, 3, 'paths refused');
    } finally { await cleanup(); }
    return 'ok';
  }, 60000);

  test('places: the folder opened again as a new place (another computer) gives its datasets back; access is asked again after a reload', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const dir = new MemDir('Delad mapp');
    try {
      const place = await pl.addWithHandle(dir);
      const meta = await table('Följer med');
      await ds.moveToPlace(meta.id, place.id);
      const file = (await ds.get(meta.id)).placeFile;
      // Another computer: the place and its datasets are forgotten here, the files stay.
      await ds.forgetPlace(place.id);
      await pl.forget(place.id);
      made.splice(made.indexOf(meta.id), 1);
      assert.ok(!(await ds.get(meta.id)) && dir.files.has(file), 'gone from the list, the file still there');
      const again = await pl.addWithHandle(dir);
      const added = await ds.adoptPlace(again.id);
      assert.deepEqual(added.map((m) => m.id), [meta.id], 'the same dataset, by its id');
      made.push(meta.id);
      ds.close(meta.id);
      assert.equal((await ds.allRows(meta.id)).length, 3, 'its rows read where they lie');
      assert.equal((await ds.adoptPlace(again.id)).length, 0, 'read in once');
      // After a reload Chromium asks again: reading fails with words to act on until access is given on the person's press.
      dir.permission = 'prompt';
      ds.close(meta.id);
      assert.equal(await pl.state(again.id), 'prompt');
      let message = '';
      try { await ds.ensureOpen(meta.id); } catch (err) { message = String(err.message); }
      assert.ok(/Ge åtkomst|Give access/.test(message), 'what to do: ' + message);
      assert.equal(await pl.ask(again.id), 'granted');
      assert.equal((await ds.allRows(meta.id)).length, 3, 'read again');
    } finally { await cleanup(); }
    return 'ok';
  }, 60000);

  test('places: the bridge\'s folder (started with --folder) as a place, through its calls only, with file names and never paths', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const files = new Map(); const bin = new Map(); const calls = [];
    pl.setStubs({ bridgeCall: async (path, body) => {
      calls.push([path, body && body.name]);
      const b64 = (u8) => btoa(String.fromCharCode.apply(null, Array.from(u8)));
      if (path === '/') return { folder: { name: 'Bryggmapp', trash: 'Papperskorg', maxMb: 512 } };
      if (/[/\\]/.test(String((body && body.name) || ''))) throw new Error('400');
      if (path === '/folder/list') return { files: Array.from((body.trash ? bin : files).keys()).map((name) => ({ name, size: 1 })) };
      if (path === '/folder/write') { files.set(body.name, Uint8Array.from(atob(body.bytes), (c) => c.charCodeAt(0))); return { name: body.name }; }
      if (path === '/folder/read') return { name: body.name, bytes: b64(files.get(body.name)) };
      if (path === '/folder/trash') { bin.set(body.name, files.get(body.name)); files.delete(body.name); return {}; }
      if (path === '/folder/restore') { files.set(body.name, bin.get(body.name)); bin.delete(body.name); return {}; }
      if (path === '/folder/purge') { bin.delete(body.name); return {}; }
      throw new Error('unknown ' + path);
    } });
    try {
      const offers = await pl.offers();
      assert.ok(offers.bridge && offers.bridge.name === 'Bryggmapp', 'offered');
      const place = await pl.addBridge();
      assert.deepEqual([place.kind, place.name], ['bridge', 'Bryggmapp']);
      const meta = await table('Via bryggan');
      await ds.moveToPlace(meta.id, place.id);
      const file = (await ds.get(meta.id)).placeFile;
      assert.ok(files.has(file), 'written through the bridge');
      ds.close(meta.id);
      assert.equal((await ds.allRows(meta.id)).length, 3, 'read through the bridge');
      await ds.trash([meta.id]);
      assert.ok(bin.has(file) && !files.has(file), 'into the folder\'s trash');
      await ds.remove(meta.id);
      made.splice(made.indexOf(meta.id), 1);
      assert.ok(!bin.has(file), 'purged from the trash only');
      assert.ok(calls.every(([, name]) => !name || !/[/\\]/.test(name)), 'never a path: ' + JSON.stringify(calls.map((c) => c[1]).filter(Boolean)));
    } finally { await cleanup(); }
    return 'ok';
  }, 60000);

  test('places: the tree shows the place with its own Arbetsyta and Papperskorg, and the status line where the dataset lives', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const dir = new MemDir('Trädmapp');
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const place = await pl.addWithHandle(dir);
      const meta = await table('I mappen');
      await ds.moveToPlace(meta.id, place.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id && d.place === place.id), 5000, 'the store knows the place');
      shell.store.set({ selectedId: meta.id });
      shell.activate('hantera');
      const node = await waitFor(() => root.querySelector(`[data-node="place"][data-place-id="${place.id}"]`), 8000, 'the place in the tree');
      assert.ok(node, 'a place node');
      await waitFor(() => root.querySelector(`[data-node="place-workspace"][data-place-id="${place.id}"]`) && root.querySelector(`[data-node="place-trash"][data-place-id="${place.id}"]`), 5000, 'its Arbetsyta and Papperskorg');
      const rows = Array.from(root.querySelectorAll('.dm-left [data-id]')).map((el) => el.getAttribute('data-id'));
      assert.ok(rows.includes(meta.id), 'the dataset listed');
      const browserWorkspace = root.querySelector('.dm-left [data-node="workspace"]');
      assert.ok(browserWorkspace, 'Webbläsaren\'s Arbetsyta still there');
      await waitFor(() => shell.datasetEl && shell.datasetEl.getAttribute('data-status-place') === place.id && shell.datasetEl.textContent.includes('Trädmapp'), 5000, 'the status line says where');
      assert.ok(root.querySelector('[data-place-add]'), 'Lägg till plats at Webbläsaren');
    } finally { root.remove(); await cleanup(); }
    return 'ok';
  }, 60000);
})();
