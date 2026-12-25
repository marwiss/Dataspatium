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
  /** A table that names nobody, nor could: a column called namn is asked about before it leaves the browser (K33). @param {string} name */
  async function table(name) {
    const meta = await datasets().create({ name, columns: [{ name: 'vara', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['a', 1], ['b', 2], ['c', 3]] });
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
      await h.engine.run("insert into data (vara, antal) values ('d', 4)");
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

  test('places: a dataset\'s versions follow it to a folder, to another computer and back; a cut-off move or a lost list loses none', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const dir = new MemDir('Med versioner');
    const put = async (id, name) => { const h = await ds.ensureOpen(id); await h.engine.run('insert into data (vara, antal) values (?, 9)', [name]); };
    const top = () => Array.from(dir.files.keys());
    const count = async (id, n) => { const e = new (D.require('engines/sqlite').SqliteEngine)(); await e.start(); await e.open(await ds.versionBytes(id, n)); const r = await e.exec('select count(*) from data'); e.terminate(); return Number(r[0].values[0][0]); };
    try {
      const place = await pl.addWithHandle(dir);
      const meta = await table('Versionerad'); const id = meta.id;
      await ds.snapshot(id, 'Första');
      await put(id, 'd');
      await ds.snapshot(id, 'Andra');
      // The third file cannot be written: nothing has moved, and nothing is left in the folder.
      const plain = dir.getFileHandle.bind(dir);
      dir.getFileHandle = async (name, o) => { const fh = await plain(name, o); if (!name.includes('.version-2.')) return fh; return Object.assign({}, fh, { createWritable: async () => { dir.files.set(name, new Uint8Array(3)); return { write: async () => { throw new Error('disk full'); }, close: async () => {}, abort: async () => { dir.files.delete(name); } }; } }); };
      let failed = '';
      try { await ds.moveToPlace(id, place.id); } catch (err) { failed = String(err.message); }
      assert.equal(failed, 'disk full');
      assert.deepEqual([top(), (await ds.get(id)).place, (await ds.listVersions(id)).map((v) => [v.n, v.file])], [[], undefined, [[1, undefined], [2, undefined]]]);
      ds.close(id);
      assert.deepEqual([(await ds.allRows(id)).length, await count(id, 1), await count(id, 2)], [4, 3, 4], 'all of it still in the browser');
      dir.getFileHandle = plain;
      // Moved: the versions are files beside the dataset's, and no longer in the browser.
      await ds.moveToPlace(id, place.id);
      const stem = (await ds.get(id)).placeFile.replace('.dataspatium.sqlite', '');
      assert.deepEqual(top().sort(), [stem + '.dataspatium.sqlite', stem + '.version-1.dataspatium.sqlite', stem + '.version-2.dataspatium.sqlite', stem + '.versions.json'].sort());
      assert.equal(await idb().loadBlob(`ds:${id}:v1`), null);
      await put(id, 'e');
      await ds.snapshot(id, 'Tredje');
      assert.ok(top().includes(stem + '.version-3.dataspatium.sqlite'), 'a new version is saved there');
      assert.equal((await ds.compareVersion(id, 1)).rowsThen, 3);
      // Into the folder's trash with the dataset, and back.
      await ds.trash([id]);
      assert.deepEqual([top().length, dir.dirs.get('Papperskorg').files.size], [0, 5]);
      await ds.restore([id]);
      assert.equal(top().length, 5);
      // Another computer: the folder opened there gives the dataset with its versions, by name.
      await ds.forgetPlace(place.id); await pl.forget(place.id);
      const there = await pl.addWithHandle(dir);
      assert.equal((await ds.adoptPlace(there.id)).length, 1, 'the versions are not datasets of their own');
      assert.deepEqual((await ds.listVersions(id)).map((v) => [v.n, v.label]), [[1, 'Första'], [2, 'Andra'], [3, 'Tredje']]);
      // The list lost or cut off: the files are still found.
      dir.files.set(stem + '.versions.json', new TextEncoder().encode('{"versions": [{"n": 1, "lab'));
      assert.deepEqual((await ds.lookVersions(id)).map((v) => [v.n, v.label]), [[1, 'Första'], [2, 'Andra'], [3, 'Tredje']]);
      await ds.deleteVersion(id, 2);
      assert.ok(!top().includes(stem + '.version-2.dataspatium.sqlite'));
      await ds.restoreVersion(id, 1);
      assert.equal((await ds.allRows(id)).length, 3, 'restored from the folder');
      // Back in the browser with its versions, and the folder's files in its trash.
      await ds.moveToPlace(id, null);
      assert.deepEqual([top(), (await ds.listVersions(id)).map((v) => [v.n, v.file])], [[], [[1, undefined], [3, undefined]]]);
      assert.deepEqual([await count(id, 1), await count(id, 3)], [3, 5]);
    } finally { await cleanup(); }
    return 'ok';
  }, 60000);

  test('places: versions left in the browser by an earlier app are read, held when the place is forgotten, and give way to a number taken in the folder', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const dir = new MemDir('Gamla versioner');
    try {
      const place = await pl.addWithHandle(dir);
      const meta = await table('Äldre'); const id = meta.id;
      await ds.snapshot(id, 'I webbläsaren');
      // As the app did before P-391: the dataset in the folder, its versions in the browser.
      await ds.moveToPlace(id, place.id, { versions: false });
      const file = (await ds.get(id)).placeFile;
      assert.deepEqual([dir.files.size, (await ds.listVersions(id)).length, !!(await ds.versionBytes(id, 1))], [1, 1, true]);
      await ds.forgetPlace(place.id); await pl.forget(place.id);
      assert.ok(!(await ds.get(id)) && (await idb().loadBlob(`ds:${id}:v1`)), 'the version is held');
      // Meanwhile another computer has saved its own version 1 in the folder.
      dir.files.set(file.replace('.dataspatium.sqlite', '.version-1.dataspatium.sqlite'), dir.files.get(file));
      const again = await pl.addWithHandle(dir);
      await ds.adoptPlace(again.id);
      assert.deepEqual((await ds.listVersions(id)).map((v) => [v.n, !!v.file, v.file ? '' : v.label]), [[1, true, ''], [2, false, 'I webbläsaren']]);
      assert.ok((await ds.versionBytes(id, 1)) && (await ds.versionBytes(id, 2)), 'both are read');
      assert.equal((await idb().heldVersions(id)).length, 0);
      // The next one gets a number neither has.
      assert.equal((await ds.snapshot(id, 'Ny')).n, 3);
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
      assert.ok(root.querySelector('[data-place-add]'), 'Lägg till plats at Webbläsaren');
    } finally { root.remove(); await cleanup(); }
    return 'ok';
  }, 60000);

  test('places: a dataset with personal data goes to a folder only through the review: cancelled it stays, pseudonymised a cleaned copy goes and the original stays, kept it moves whole', async (assert) => {
    const pl = places(); const ds = datasets(); const overlays = D.require('ui/overlays');
    await pl.load();
    const send = D.require('ui/datasets/place-send').send;
    const open = overlays.dialog.open;
    const dir = new MemDir('Granskad mapp'); const shown = []; let answer = /** @type {any} */ (false); let choose = '';
    overlays.dialog.open = /** @type {any} */ (async (o) => {
      shown.push(o.title);
      // Names replaced for this folder before and now to be kept: the review asks once more (P-879).
      if (o.body.matches('[data-review-back]')) return 'send';
      document.body.appendChild(o.body);
      try { if (choose) for (const sel of o.body.querySelectorAll('dm-select')) { sel.value = choose; sel.dispatchEvent(new Event('change')); } } finally { o.body.remove(); }
      return answer;
    });
    try {
      const place = await pl.addWithHandle(dir);
      const meta = await ds.create({ name: 'Personer', columns: [{ name: 'fotograf', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Exempel Ett', 1], ['Exempel Två', 2]] });
      made.push(meta.id);
      const plain = await table('Utan personer');
      const holds = (file, text) => new TextDecoder('latin1').decode(dir.files.get(file)).includes(text);
      // Stopped: neither dataset moves, though only one of them holds personal data.
      assert.equal(await send([meta.id, plain.id], place.id), null);
      assert.deepEqual([shown, dir.files.size, (await ds.get(meta.id)).place, (await ds.get(plain.id)).place], [[D.t('review.title')], 0, undefined, undefined]);
      // Pseudonymised, as the review proposes: a cleaned copy in the folder, the original as it was in the browser.
      answer = true;
      const sent = await send([meta.id, plain.id], place.id);
      made.push(sent.ids[0]);
      assert.deepEqual([sent.cleaned, sent.ids[0] !== meta.id, sent.ids[1]], [1, true, plain.id]);
      const copy = await ds.get(sent.ids[0]);
      assert.ok(copy.place === place.id && copy.name === 'Personer' && !holds(copy.placeFile, 'Exempel Ett'), 'no name in the file');
      assert.ok(!(await ds.get(meta.id)).place && (await ds.allRows(meta.id))[0][0] === 'Exempel Ett', 'the original is not changed');
      assert.equal((await ds.get(plain.id)).place, place.id, 'the other moved whole');
      // A copy goes the same way; a copy beside itself in the folder, and the way back, ask nothing.
      const twin = await send([meta.id], place.id, { copy: true });
      made.push(twin.ids[0]);
      assert.deepEqual([twin.cleaned, holds((await ds.get(twin.ids[0])).placeFile, 'Exempel Ett')], [1, false]);
      const asked = shown.length;
      made.push((await send([copy.id], place.id, { copy: true })).ids[0]);
      await send([plain.id], null);
      assert.deepEqual([shown.length, (await ds.get(plain.id)).place], [asked, undefined]);
      // Saved versions are not looked through: the dialog says so, and they may stay.
      await ds.snapshot(plain.id, 'Förr');
      choose = 'stay';
      await send([plain.id], place.id);
      assert.deepEqual([shown.length, (await ds.listVersions(plain.id)).map((v) => v.file)], [asked + 1, [undefined]]);
      await send([plain.id], null);
      shown.pop();
      // Kept: the dataset itself moves.
      choose = 'keep';
      const whole = await send([meta.id], place.id);
      assert.deepEqual([whole.ids, whole.cleaned, shown.length], [[meta.id], 0, asked + 2]);
      assert.equal(shown[shown.length - 1], D.t('review.memory.back.title'), 'asked before the names go where they were replaced');
      assert.ok(holds((await ds.get(meta.id)).placeFile, 'Exempel Ett'), 'as it is');
    } finally { overlays.dialog.open = open; await cleanup(); }
    return 'ok';
  }, 60000);

  test('places: datasets are dragged between the browser and a folder, and moved and copied there with the keys', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const dir = new MemDir('Dragmapp');
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const place = await pl.addWithHandle(dir);
      const one = await table('Dras'); const inFolder = await table('I samma mapp'); const placed = await table('Placerad namne');
      await ds.updateMeta(inFolder.id, { folder: 'Gemensam' });
      await ds.updateMeta(placed.id, { folder: 'Gemensam' });
      await ds.moveToPlace(placed.id, place.id);
      await shell.activate('hantera');
      const row = (key) => root.querySelector(`.dm-left [data-key="${CSS.escape(key)}"] [data-part="main"]`);
      const shown = (key) => waitFor(() => row(key), 8000, 'the row ' + key);
      const dropOn = async (key, ids, folders = []) => {
        const dt = new DataTransfer();
        dt.setData('text/plain', JSON.stringify({ dataspatium: 'datasets', ids, folders }));
        (await shown(key)).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      };
      const press = async (key, letter) => (await shown(key)).dispatchEvent(new KeyboardEvent('keydown', { key: letter, ctrlKey: true, bubbles: true, cancelable: true }));
      const placeOf = async (id) => (await ds.get(id)).place || null;
      await shown('d:' + one.id);
      // The place's own trash refuses what does not lie in it.
      await dropOn('pt:' + place.id, [one.id]);
      await wait(200);
      assert.ok(!(await ds.get(one.id)).trashed && (await placeOf(one.id)) === null, 'another place\'s trash takes nothing');
      // Onto the place, and back onto a folder of the browser.
      await dropOn('p:' + place.id, [one.id]);
      await waitFor(async () => (await placeOf(one.id)) === place.id, 8000, 'moved to the folder');
      assert.ok(Array.from(dir.files.keys()).some((n) => n.includes(one.id)), 'its file is in the folder');
      await waitFor(() => root.querySelector(`.dm-left [data-node="place-workspace"][data-place-id="${place.id}"]`).textContent.includes('2'), 8000, 'the tree counts two there');
      await dropOn('f:Gemensam', [one.id]);
      await waitFor(async () => { const d = await ds.get(one.id); return !d.place && d.folder === 'Gemensam'; }, 8000, 'back in the browser, in the folder it was dropped on');
      assert.equal((await ds.allRows(one.id)).length, 3, 'with its rows');
      // The browser's folder renamed or removed never touches what lies in the place under the same folder name.
      const batch = D.require('ui/batch-actions');
      const ctx = { store: shell.store, services: { datasets: ds }, ui: { toast: { show: () => {} } }, shell: { log: () => {} } };
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === one.id && d.folder === 'Gemensam' && !d.place), 5000, 'the store follows');
      await batch.treeActions(ctx).rename({ ids: [], folders: ['Gemensam'] }, 'Omdöpt');
      assert.equal((await ds.get(placed.id)).folder, 'Gemensam', 'the placed dataset keeps its folder');
      // With the keys: cut and paste onto the place, then copy and paste beside itself there.
      await waitFor(() => shell.store.get().datasets.filter((d) => d.folder === 'Omdöpt').length === 2, 5000, 'the folder renamed');
      await press('d:' + one.id, 'x');
      await wait(200);
      await press('p:' + place.id, 'v');
      await waitFor(async () => (await placeOf(one.id)) === place.id, 8000, 'Ctrl+X and Ctrl+V moved it');
      await waitFor(() => (shell.store.get().datasets.find((d) => d.id === one.id) || {}).place === place.id, 5000, 'the store knows');
      await wait(300);
      await press('d:' + one.id, 'c');
      await wait(200);
      await press('d:' + one.id, 'v');
      const copy = await waitFor(async () => (await ds.list()).find((d) => d.id !== one.id && d.place === place.id && d.name === D.t('datasets.tree.copy.name', { name: 'Dras' })), 8000, 'a copy beside it, in the folder');
      made.push(copy.id);
      // A folder dropped on the place takes its datasets with it.
      await wait(300);
      await dropOn('pw:' + place.id, [], ['Omdöpt']);
      await waitFor(async () => (await placeOf(inFolder.id)) === place.id, 8000, 'the folder\'s dataset moved');
    } finally { root.remove(); await wait(200); D.require('ui/dataset-list').clip.set(null); await cleanup(); }
    return 'ok';
  }, 60000);

  /** A file on the computer with the methods of File System Access that the app uses; `fail` breaks off the next write. */
  class MemFile {
    constructor(name, bytes) { this.kind = 'file'; this.name = name; this.bytes = bytes || new Uint8Array(0); this.at = 1000; this.fail = ''; this.permission = 'granted'; }
    set(bytes) { this.bytes = bytes; this.at += 1000; }
    async getFile() { return new File([this.bytes], this.name, { lastModified: this.at }); }
    async createWritable() {
      const self = this; let next = null;
      return {
        async write(d) { if (self.fail === 'write') { self.fail = ''; throw new Error('the disk is full'); } next = d.slice(); },
        async abort() { next = null; },
        async close() { if (self.fail === 'close') { self.fail = ''; throw new Error('the file is locked'); } self.set(next); },
      };
    }
    async isSameEntry(other) { return other === this; }
    async queryPermission() { return this.permission; }
    async requestPermission() { this.permission = 'granted'; return 'granted'; }
  }
  /** Run something on a file's database, as the program that wrote it would. */
  async function inFile(bytes, fn) {
    const engine = new (D.require('engines/sqlite').SqliteEngine)();
    await engine.start();
    try { await engine.open(bytes && bytes.byteLength ? bytes.slice().buffer : undefined); const out = await fn(engine); return out === undefined ? new Uint8Array(await engine.export()) : out; } finally { engine.terminate(); }
  }
  const namesIn = (file) => inFile(file.bytes, async (e) => { const r = await e.exec('select name from sqlar order by name'); return r[0] ? r[0].values.map((v) => v[0]) : []; });

  test('places: one SQLite file as a place holds its datasets in the open archive form, with versions and a trash, and another computer reads them back (P-325)', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const file = new MemFile('Inventeringar.sqlite');
    try {
      const place = await pl.addFileHandle(file);
      assert.deepEqual([place.kind, place.name], ['file', 'Inventeringar']);
      assert.equal(file.bytes.byteLength, 0, 'nothing written before there is something to write');
      assert.deepEqual(await pl.list(place.id), []);
      assert.equal((await pl.addFileHandle(file)).id, place.id, 'the same file is the same place');
      const one = await table('Fil ett'); const two = await table('Fil två');
      await ds.snapshot(one.id, 'före');
      await ds.moveToPlace(one.id, place.id); await ds.moveToPlace(two.id, place.id);
      const rec = await ds.get(one.id);
      const names = await namesIn(file);
      assert.ok(names.includes(rec.placeFile) && names.some((n) => n.includes('.version-1.')) && names.some((n) => n.includes(two.id)), 'the datasets and the version in the one file: ' + names.join(', '));
      assert.equal(await idb().loadBlob('ds:' + one.id), null, 'no longer in the browser');
      // Read and written there.
      ds.close(one.id);
      const h = await ds.ensureOpen(one.id);
      await h.engine.run("insert into data (vara, antal) values ('d', 4)");
      await ds.save(one.id); ds.close(one.id);
      assert.equal((await ds.allRows(one.id)).length, 4, 'the edit in the file');
      // Its own trash, and gone for good: nothing of it stays in the file.
      await ds.trash([two.id]);
      assert.ok((await namesIn(file)).some((n) => n.startsWith('Papperskorg/') && n.includes(two.id)), 'in the file\'s trash');
      assert.equal((await pl.list(place.id, true)).length, 1);
      await ds.restore([two.id]);
      assert.equal((await ds.allRows(two.id)).length, 3, 'and back');
      await ds.trash([two.id]); await ds.remove(two.id);
      assert.ok(!(await namesIn(file)).some((n) => n.includes(two.id)), 'gone for good');
      assert.ok(!new TextDecoder('latin1').decode(file.bytes).includes(two.id), 'and out of the file\'s free pages');
      // Another computer: the list forgotten, the file opened again.
      await ds.forgetPlace(place.id); await pl.forget(place.id);
      assert.ok(!(await ds.get(one.id).catch(() => null)), 'left the list');
      const again = await pl.addFileHandle(file);
      const back = await ds.adoptPlace(again.id);
      assert.deepEqual(back.map((d) => d.id), [one.id]);
      assert.equal((await ds.allRows(one.id)).length, 4);
      assert.equal((await ds.listVersions(one.id)).length, 1, 'its version too');
      return 'ok';
    } finally { await cleanup(); }
  }, 60000);

  test('places: a write to the SQLite file that is broken off leaves file and dataset as they were, a file changed elsewhere is read again, and another database is never written in (P-325)', async (assert) => {
    const pl = places(); const ds = datasets();
    await pl.load();
    const file = new MemFile('Gemensam.sqlite');
    const refused = async (fn, what) => { let err = null; try { await fn(); } catch (e) { err = e; } assert.ok(err, what); return err; };
    try {
      const place = await pl.addFileHandle(file);
      const a = await table('Bruten a'); const b = await table('Bruten b');
      await ds.moveToPlace(a.id, place.id);
      const before = file.bytes;
      for (const how of ['write', 'close']) {
        file.fail = how;
        await refused(() => ds.moveToPlace(b.id, place.id), 'the move said that it failed');
        assert.ok(file.bytes === before, 'the file is untouched');
        const rec = await ds.get(b.id);
        assert.ok(!rec.place, 'the dataset where it was'); ds.close(b.id);
        assert.equal((await ds.allRows(b.id)).length, 3);
        assert.equal((await pl.list(place.id)).length, 1, 'what the app holds is the file again');
      }
      // Written by another tab or program meanwhile: neither its rows nor ours are lost.
      const other = 'Annan__ds_annan.dataspatium.sqlite';
      file.set(await inFile(file.bytes, async (e) => { await e.run('insert into sqlar (name, mode, mtime, sz, data) values (?, 33188, 0, 3, ?)', [other, new Uint8Array([1, 2, 3])]); }));
      await ds.moveToPlace(b.id, place.id);
      const names = await namesIn(file);
      assert.ok(names.includes(other) && names.some((n) => n.includes(a.id)) && names.some((n) => n.includes(b.id)), names.join(', '));
      assert.deepEqual(Array.from(await pl.read(place.id, other)), [1, 2, 3]);
      // An entry the sqlite3 program packed (its archives are deflated).
      const text = new TextEncoder().encode('x'.repeat(5000));
      const packed = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      file.set(await inFile(file.bytes, async (e) => { await e.run('insert into sqlar values (?, 33188, 0, 5000, ?)', ['packad.txt', packed]); }));
      assert.equal(new TextDecoder().decode(await pl.read(place.id, 'packad.txt')).length, 5000, 'unpacked');
      // Emptied by another program: said, and never written over.
      const full = file.bytes; file.set(new Uint8Array(0));
      const err = await refused(() => pl.write(place.id, 'ny.txt', new Uint8Array([1])), 'refused');
      assert.equal(err.message, D.t('places.file.err.emptied', { name: 'Gemensam.sqlite' }));
      assert.equal(file.bytes.byteLength, 0); file.set(full);
      assert.equal((await ds.allRows(b.id)).length, 3);
      // A database of another program, and a file that is none.
      const theirs = new MemFile('deras.sqlite', await inFile(null, async (e) => { await e.run('create table kunder (id integer)'); }));
      const was = theirs.bytes;
      assert.equal((await refused(() => pl.addFileHandle(theirs), 'another database')).message, D.t('places.file.err.foreign', { name: 'deras.sqlite' }));
      await refused(() => pl.addFileHandle(new MemFile('text.sqlite', text)), 'no database');
      assert.ok(theirs.bytes === was && pl.known().length === 1, 'neither written nor a place');
      return 'ok';
    } finally { await cleanup(); }
  }, 60000);
})();
