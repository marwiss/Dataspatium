// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Another computer writes the same file in a shared folder (P-2347): of a dataset that lies in a folder, in one SQLite file or behind the
 * bridge, and of the whole workspace in the portable folder. Nothing is written over before the person has chosen, a file that was only
 * touched asks nothing, and what the other computer has added is never taken away. In-memory folders; nothing touches the disk or the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const workspace = D.require('data/workspace'); const places = D.require('platform/storage/places');
  const folder = D.require('platform/storage/folder'); const idb = D.require('platform/storage/idb'); const sqlite = D.require('engines/sqlite');
  const { t } = D.require('ui/i18n');
  const until = async (/** @type {() => any} */ fn, what = '') => { for (let n = 0; n < 300; n++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timeout: ' + what); };
  const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click();
  const missing = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });
  let clock = 1700000000000;
  /** A folder as the browser gives it, with the time each file was written. `closing` runs when a new file is written and is to take its place. */
  class Dir {
    constructor(/** @type {string} */ name) { this.kind = 'directory'; this.name = name; this.files = new Map(); this.dirs = new Map(); this.writes = /** @type {string[]} */ ([]); this.closing = /** @type {any} */ (null); }
    put(/** @type {string} */ name, /** @type {Uint8Array} */ bytes) { this.files.set(name, { bytes, at: clock += 1000 }); }
    async getDirectoryHandle(/** @type {string} */ name, /** @type {any} */ o = {}) { if (!this.dirs.has(name)) { if (!o.create) throw missing(); this.dirs.set(name, new Dir(name)); } return this.dirs.get(name); }
    async getFileHandle(/** @type {string} */ name, /** @type {any} */ o = {}) {
      if (!this.files.has(name)) { if (!o.create) throw missing(); this.put(name, new Uint8Array(0)); }
      const dir = this;
      return { kind: 'file', name,
        async getFile() { const f = dir.files.get(name); if (!f) throw missing(); return new File([f.bytes], name, { lastModified: f.at }); },
        async createWritable() {
          let next = new Uint8Array(0);
          return { async write(/** @type {any} */ d) { next = d instanceof Uint8Array ? d.slice() : new Uint8Array(await new Blob([d]).arrayBuffer()); const run = dir.closing; if (run && name !== 'manifest.json') { dir.closing = null; await run(name); } }, async abort() { next = new Uint8Array(0); }, async close() { dir.put(name, next); dir.writes.push(name); } };
        } };
    }
    async removeEntry(/** @type {string} */ name) { if (!this.files.delete(name) && !this.dirs.delete(name)) throw missing(); }
    async *entries() { for (const n of Array.from(this.files.keys())) yield [n, await this.getFileHandle(n)]; for (const [n, d] of this.dirs) yield [n, d]; }
    async isSameEntry(/** @type {any} */ o) { return o === this; }
    async queryPermission() { return 'granted'; }
  }
  const made = /** @type {string[]} */ ([]);
  const make = async (/** @type {string} */ name) => { const meta = await datasets.create({ name, columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] }); made.push(meta.id); await datasets.flushSaves(); return meta.id; };
  const inFile = async (/** @type {Uint8Array} */ bytes, /** @type {(e: any) => Promise<any>} */ fn) => { const e = new sqlite.SqliteEngine(); await e.start(); await e.open(/** @type {any} */ (bytes.slice().buffer)); try { const got = await fn(e); return got === undefined ? new Uint8Array(await e.export()) : got; } finally { e.terminate(); } };
  /** The file as another computer leaves it. */
  const byOther = (/** @type {Uint8Array} */ bytes, /** @type {string} */ value, name = '') => inFile(bytes, async (e) => { await e.run('update data set a = ?', [value]); if (name) await e.run("insert or replace into _meta (key, value) values ('name', ?)", [name]); });
  const valueIn = (/** @type {Uint8Array} */ bytes) => inFile(bytes, async (e) => (await e.exec('select a from data'))[0].values[0][0]);
  const here = async (/** @type {string} */ id) => (await datasets.query(id))[0][0];
  const change = async (/** @type {string} */ id, /** @type {string} */ value) => { const { engine } = await datasets.ensureOpen(id); await engine.run('update data set a = ?', [value]); };
  async function cleanup() {
    for (const id of made.splice(0)) await datasets.remove(id).catch(() => {});
    for (const p of places.known()) await places.forget(p.id);
    places.setStubs(null);
  }

  /** The three kinds of place, each with the way another computer writes a file in it. */
  const KINDS = {
    folder: async () => { const dir = new Dir('Delad mapp'); const place = await places.addWithHandle(dir); return { place, read: async (/** @type {string} */ n) => dir.files.get(n).bytes, write: async (/** @type {string} */ n, /** @type {Uint8Array} */ b) => dir.put(n, b), dir }; },
    file: async () => {
      const f = { kind: 'file', name: 'Delad.sqlite', bytes: new Uint8Array(0), at: clock, closing: /** @type {any} */ (null), async getFile() { return new File([f.bytes], f.name, { lastModified: f.at }); }, async isSameEntry(/** @type {any} */ o) { return o === f; }, async queryPermission() { return 'granted'; },
        async createWritable() { let next = new Uint8Array(0); return { async write(/** @type {Uint8Array} */ d) { next = d.slice(); const run = f.closing; if (run) { f.closing = null; await run(); } }, async abort() {}, async close() { f.bytes = next; f.at = clock += 1000; } }; } };
      const place = await places.addFileHandle(f);
      const read = (/** @type {string} */ n) => inFile(f.bytes, async (e) => (await e.exec('select data from sqlar where name = ?', [n]))[0].values[0][0]);
      return { place, read, write: async (/** @type {string} */ n, /** @type {Uint8Array} */ b) => { f.bytes = await inFile(f.bytes, async (e) => { await e.run('update sqlar set data = ?, sz = ? where name = ?', [b, b.byteLength, n]); }); f.at = clock += 1000; }, f };
    },
    bridge: async () => {
      const files = new Map(); const b64 = D.require('platform/text').base64Of;
      places.setStubs({ bridgeCall: async (/** @type {string} */ path, /** @type {any} */ body) => {
        if (path === '/') return { folder: { name: 'Bryggmapp', trash: 'Papperskorg', maxMb: 512 } };
        if (path === '/folder/list') return { files: body.trash ? [] : Array.from(files, ([name, f]) => ({ name, size: f.bytes.byteLength, mtime: f.at })) };
        if (path === '/folder/read') return { name: body.name, bytes: b64(files.get(body.name).bytes) };
        if (path === '/folder/write') { files.set(body.name, { bytes: Uint8Array.from(atob(body.bytes), (c) => c.charCodeAt(0)), at: clock += 1000 }); return {}; }
        files.delete(body.name); return {};
      } });
      const place = await places.addBridge();
      return { place, read: async (/** @type {string} */ n) => files.get(n).bytes, write: async (/** @type {string} */ n, /** @type {Uint8Array} */ b) => { files.set(n, { bytes: b, at: clock += 1000 }); } };
    },
  };

  for (const kind of /** @type {Array<keyof typeof KINDS>} */ (Object.keys(KINDS))) test(`shared folder: a dataset that another computer has written in its ${kind} is not written over; the person chooses`, async (assert) => {
    await places.load();
    try {
      const w = /** @type {any} */ (await KINDS[kind]()); const id = await make('Delad ' + kind); await datasets.moveToPlace(id, w.place.id);
      const file = (await datasets.get(id)).placeFile; const heard = /** @type {any[]} */ ([]); const off = datasets.subscribe((type, x) => { if (x && x.id === id && (type === 'clash' || type === 'remote')) heard.push([type, x.place]); });
      try {
        // Nothing has happened, and a file written anew as it was: saved without a word.
        await change(id, 'ett'); await datasets.save(id); await w.write(file, await w.read(file)); await change(id, 'två'); await datasets.save(id);
        assert.deepEqual([heard, await valueIn(await w.read(file)), datasets.inClash(id)], [[], 'två', false]);
        // Another computer comes before.
        await w.write(file, await byOther(await w.read(file), 'andras')); await change(id, 'min'); await datasets.save(id);
        assert.deepEqual([heard, await valueIn(await w.read(file)), await here(id), datasets.inClash(id), datasets.holds(id)], [[['clash', w.place.name]], 'andras', 'min', true, true]);
        assert.ok(/** @type {any} */ (datasets.clashOf(id)).modified > 0, 'when it was written');
        await datasets.save(id); assert.equal(await valueIn(await w.read(file)), 'andras', 'nor on another try');
        // Keep mine writes over the one asked about only.
        await w.write(file, await byOther(await w.read(file), 'andras igen')); await datasets.resolveClash(id, 'mine');
        assert.deepEqual([datasets.inClash(id), await valueIn(await w.read(file))], [true, 'andras igen'], 'written there once more: asked once more');
        await datasets.resolveClash(id, 'mine'); assert.deepEqual([datasets.inClash(id), await valueIn(await w.read(file)), datasets.holds(id)], [false, 'min', false]);
        await change(id, 'vidare'); await datasets.save(id); assert.deepEqual([datasets.inClash(id), await valueIn(await w.read(file))], [false, 'vidare'], 'and goes on as before');
        // Mine as a new one, in the browser, and the other's with the name it was given there.
        await w.write(file, await byOther(await w.read(file), 'tredje', 'Deras namn')); await change(id, 'min två'); await datasets.save(id);
        const copy = await datasets.resolveClash(id, 'copy', { name: 'Kopian' }); made.push(copy.id);
        assert.deepEqual([await here(copy.id), !!copy.place, await here(id), (await datasets.get(id)).name, await valueIn(await w.read(file))], ['min två', false, 'tredje', 'Deras namn', 'tredje']);
        // Nothing of one's own waiting: read again when the app is taken up, and opened as it now is.
        await w.write(file, await byOther(await w.read(file), 'fjärde', 'Nytt namn')); heard.length = 0;
        assert.deepEqual([await datasets.lookAgain(), await here(id), (await datasets.get(id)).name, heard], [[id], 'fjärde', 'Nytt namn', [['remote', w.place.name]]]);
        assert.deepEqual(await datasets.lookAgain(), []);
        datasets.close(id); await w.write(file, await byOther(await w.read(file), 'femte', 'Senaste namnet'));
        await change(id, 'sjätte'); await datasets.save(id);
        assert.deepEqual([datasets.inClash(id), await valueIn(await w.read(file)), (await datasets.get(id)).name], [false, 'sjätte', 'Senaste namnet'], 'a closed one is opened as the other left it');
      } finally { off(); }
    } finally { await cleanup(); }
    return 'ok';
  }, 90000);

  test('shared folder: a write that comes while the new file is written is seen, the other datasets of a SQLite file are as the other computer left them, and nothing there is written over on the way in or back', async (assert) => {
    await places.load();
    try {
      const w = /** @type {any} */ (await KINDS.folder()); const id = await make('Emellan'); await datasets.moveToPlace(id, w.place.id); const file = (await datasets.get(id)).placeFile;
      await change(id, 'min'); const theirs = await byOther(w.dir.files.get(file).bytes, 'andras'); w.dir.closing = async () => { w.dir.put(file, theirs); };
      await datasets.save(id); assert.deepEqual([datasets.inClash(id), await valueIn(await w.read(file))], [true, 'andras'], 'between the check and the taking of its place');
      await datasets.resolveClash(id, 'theirs'); assert.equal(await here(id), 'andras');
      // One of the same name lies there already: the move is given up, and it stays.
      await datasets.moveToPlace(id, null); w.dir.put(file, theirs); await change(id, 'min'); await datasets.save(id);
      const refused = await datasets.moveToPlace(id, w.place.id).catch((err) => err); const said = t('places.err.there', { place: w.place.name, name: file });
      assert.deepEqual([refused.message, (await datasets.get(id)).place, await valueIn(await w.read(file)), await here(id)], [said, undefined, 'andras', 'min']);
      w.dir.files.delete(file); await datasets.moveToPlace(id, w.place.id); await datasets.trash([id]); w.dir.put(file, theirs);
      const back = await datasets.restore([id]).catch((err) => err); assert.deepEqual([back.message, await valueIn(await w.read(file))], [said, 'andras'], 'nor is it written over out of the trash');
      w.dir.files.delete(file); await datasets.restore([id]); assert.equal(await here(id), 'min');
      const f = /** @type {any} */ (await KINDS.file()); const one = await make('I filen ett'); const two = await make('I filen två');
      for (const x of [one, two]) await datasets.moveToPlace(x, f.place.id);
      const other = (await datasets.get(two)).placeFile; const bytes = await byOther(await f.read(other), 'andras två');
      await change(one, 'min ett'); f.f.closing = () => f.write(other, bytes); await datasets.save(one);
      assert.deepEqual([datasets.inClash(one), await valueIn(await f.read((await datasets.get(one)).placeFile)), await valueIn(await f.read(other))], [false, 'min ett', 'andras två'], 'both are in the file');
      // One that writes without end: given up, and nothing is lost here.
      const always = async () => { await f.write(other, bytes); f.f.closing = always; }; f.f.closing = always; await change(one, 'min två'); const failed = await datasets.save(one).catch((err) => err); f.f.closing = null;
      assert.deepEqual([failed.message, await here(one)], [t('places.file.err.busy', { name: 'Delad.sqlite' }), 'min två']);
    } finally { await cleanup(); }
    return 'ok';
  }, 90000);

  test('shared folder: of the portable folder nothing that another computer has written is written over or taken away; keep both, take the folder\'s or keep mine', async (assert) => {
    const root = new Dir('Portabel'); await idb.deleteSetting(folder.KNOWN); const before = new Set((await datasets.list('all')).map((d) => d.id));
    const data = () => root.dirs.get('datasets'); const bytesOf = (/** @type {string} */ id) => data().files.get(id + '.sqlite').bytes;
    const manifest = () => JSON.parse(new TextDecoder().decode(root.files.get('manifest.json').bytes));
    const lists = D.require('data/lists');
    try {
      const ids = []; for (const name of ['Ett', 'Två', 'Tre']) ids.push(await make('Portabel ' + name)); const [a, b, c] = ids;
      const list = await lists.save({ name: 'Provlistan', datasetId: a, kind: 'rows', rowids: [1] });
      const first = await workspace.saveToFolder(root); assert.deepEqual([first.clashes, first.others], [[], 0]);
      data().writes.length = 0; const again = await workspace.saveToFolder(root); assert.deepEqual([again.written, data().writes, root.dirs.get('lists').writes.length], [0, [], 1], 'what is there already is not written again');
      // Touched without another content: no question.
      data().put(a + '.sqlite', bytesOf(a)); await change(a, 'min a'); await datasets.save(a); const touched = await workspace.saveToFolder(root); assert.deepEqual([touched.clashes, await valueIn(bytesOf(a))], [[], 'min a']);
      // The other computer: changes three datasets and the list, and adds one of its own with its line in the manifest.
      for (const id of ids) data().put(id + '.sqlite', await byOther(bytesOf(id), 'andras'));
      const listPath = `lists/${list.id}.list.json`; const lf = root.dirs.get('lists'); const own = JSON.parse(new TextDecoder().decode(lf.files.get(list.id + '.list.json').bytes)); lf.put(list.id + '.list.json', new TextEncoder().encode(JSON.stringify(Object.assign(own, { name: 'Andras lista' }))));
      data().put('ds_annan.sqlite', await inFile(bytesOf(c), async (e) => { await e.run("update _meta set value = 'ds_annan' where key = 'id'"); })); const m = manifest(); m.datasets.push({ id: 'ds_annan', name: 'Andras egen', file: 'datasets/ds_annan.sqlite' }); m.datasets.find((/** @type {any} */ e) => e.id === a).updatedAt = '2031-01-01T00:00:00.000Z'; root.put('manifest.json', new TextEncoder().encode(JSON.stringify(m)));
      for (const id of ids) { await change(id, 'min'); await datasets.save(id); }
      const got = await workspace.saveToFolder(root, { force: true });
      assert.deepEqual(got.clashes.map((/** @type {any} */ x) => x.path).filter((/** @type {string} */ p) => ids.some((id) => p.includes(id)) || p === listPath).sort(), ids.map((id) => `datasets/${id}.sqlite`).concat([listPath]).sort());
      assert.equal(got.clashes.length, 4); assert.deepEqual([await valueIn(bytesOf(a)), await valueIn(bytesOf(b)), await valueIn(bytesOf(c)), got.others, data().files.has('ds_annan.sqlite')], ['andras', 'andras', 'andras', 1, true]);
      const said = manifest().datasets; assert.deepEqual([said.find((/** @type {any} */ e) => e.id === 'ds_annan').name, said.find((/** @type {any} */ e) => e.id === a).updatedAt, said.filter((/** @type {any} */ e) => e.id === a).length], ['Andras egen', '2031-01-01T00:00:00.000Z', 1], 'the list tells what lies there');
      assert.equal(workspace.folderStatus().clashes.length, 4);
      // A dataset removed here whose file the other has changed stays in the folder.
      const paths = Object.fromEntries(ids.map((id) => [id, `datasets/${id}.sqlite`]));
      data().put(a + '.sqlite', await byOther(bytesOf(a), 'andras två'));
      const settled = await workspace.settleFolder(root, { [paths[a]]: 'mine', [paths[b]]: 'theirs', [paths[c]]: 'both', [listPath]: 'both' });
      assert.deepEqual([settled.clashes.map((/** @type {any} */ x) => x.path), await valueIn(bytesOf(a))], [[paths[a]], 'andras två'], 'written once more since it was asked about: asked again');
      assert.deepEqual([await here(b), (await datasets.listVersions(b)).length, await valueIn(bytesOf(b))], ['andras', 1, 'andras'], 'the folder\'s, with mine as a version');
      const fresh = (await datasets.list('all')).filter((d) => !before.has(d.id) && !ids.includes(d.id)); for (const d of fresh) made.push(d.id);
      assert.deepEqual([fresh.map((d) => d.name), await here(fresh[0].id), await here(c), await valueIn(bytesOf(c)), await valueIn(bytesOf(fresh[0].id))], [[t('folder.clash.name', { name: 'Portabel Tre', folder: 'Portabel' })], 'andras', 'min', 'min', 'andras'], 'both, and both in the folder');
      assert.deepEqual((await lists.list()).filter((x) => /lista/i.test(x.name)).map((x) => x.name).sort(), ['Provlistan', t('folder.clash.name', { name: 'Andras lista', folder: t('folder.title') })].sort());
      const last = await workspace.settleFolder(root, { [paths[a]]: 'mine' }); assert.deepEqual([last.clashes, await valueIn(bytesOf(a)), workspace.folderStatus().clashes], [[], 'min', []]);
      // Removed here: the file goes when it is the one written, and stays when another computer has changed it.
      data().put(b + '.sqlite', await byOther(bytesOf(b), 'andras efter')); await datasets.remove(a); await datasets.remove(b); const pruned = await workspace.saveToFolder(root);
      assert.deepEqual([data().files.has(a + '.sqlite'), data().files.has(b + '.sqlite'), pruned.others], [false, true, 2]);
      // Read in, and then known: the next change is written.
      const loaded = await workspace.loadFromFolder(root); for (const x of loaded.imported) made.push(x.id); assert.ok(loaded.imported.some((/** @type {any} */ x) => x.id === b) && loaded.imported.length === 2, JSON.stringify(loaded.skipped));
      await change(b, 'min efter'); await datasets.save(b); const after = await workspace.saveToFolder(root); assert.deepEqual([after.clashes, await valueIn(bytesOf(b)), after.others], [[], 'min efter', 0]);
      // One here before the folder was read, with other content there, is not known from the reading.
      data().put(c + '.sqlite', await byOther(bytesOf(c), 'andras sist')); await workspace.loadFromFolder(root); await change(c, 'min sist'); await datasets.save(c);
      assert.deepEqual([(await workspace.saveToFolder(root)).clashes.map((/** @type {any} */ x) => x.path), await valueIn(bytesOf(c))], [[paths[c]], 'andras sist']);
    } finally {
      for (const x of await lists.list()) if (/lista/i.test(x.name)) await lists.remove(x.id);
      await cleanup(); for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {});
      await workspace.saveToFolder(new Dir('Tom')); await idb.deleteSetting(folder.KNOWN);
    }
    return 'ok';
  }, 120000);

  test('shared folder: the shell says which computer came before and lets the person choose, for a dataset in a folder and for the portable folder', async (assert) => {
    await places.load(); const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(el);
    const root = new Dir('Skalets mapp'); await idb.deleteSetting(folder.KNOWN); await folder.setHandle(null);
    const toast = (/** @type {string} */ text) => /** @type {any} */ (Array.from(document.querySelectorAll('.dm-toast')).find((x) => (x.textContent || '').includes(text)));
    const choose = (/** @type {string} */ text) => press(toast(text).querySelector('dm-button[label="' + t('datasets.clash.choose') + '"]'));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(el); const w = /** @type {any} */ (await KINDS.folder()); const id = await make('Skalets datamängd'); await datasets.moveToPlace(id, w.place.id); const file = (await datasets.get(id)).placeFile; await shell.reloadDatasets(); shell.store.set({ selectedId: id });
      await change(id, 'min'); await w.write(file, await byOther(await w.read(file), 'andras')); await datasets.save(id);
      const text = t('datasets.clash.place', { name: 'Skalets datamängd', place: w.place.name }); await until(() => toast(text), 'the message'); choose(text);
      const dialog = await until(() => document.querySelector(`[data-clash="${id}"]`), 'the dialog'); assert.ok(dialog.textContent.includes(w.place.name) && !dialog.textContent.includes('flik') && dialog.textContent.includes(t('datasets.clash.place.mine.what', { place: w.place.name })), dialog.textContent);
      press(dialog.closest('dialog').querySelector('[data-clash-choice="mine"]')); await until(async () => !datasets.inClash(id) && (await valueIn(await w.read(file))) === 'min', 'mine written over the other\'s');
      // The portable folder.
      await folder.setHandle(root); const two = await make('Portabel i skalet'); await workspace.saveToFolder(root); const name = two + '.sqlite'; const dir = root.dirs.get('datasets');
      dir.put(name, await byOther(dir.files.get(name).bytes, 'andras')); await change(two, 'min'); await datasets.save(two); await workspace.saveToFolder(root);
      const said = t('folder.clash', { n: 1, names: 'Portabel i skalet' }); await until(() => toast(said), 'the message of the folder'); choose(said);
      const body = await until(() => document.querySelector('[data-folder-clashes="1"]'), 'the dialog of the folder'); const sel = /** @type {any} */ (body.querySelector('[data-folder-clash]')); assert.equal(sel.value, 'both', 'nothing is lost unless it is asked for'); assert.ok(!/folder\.clash/.test(body.textContent), body.textContent);
      sel.value = 'mine'; press(body.closest('dialog').querySelector('[data-folder-clash-go]')); await until(() => !workspace.folderStatus().clashes.length && !workspace.folderStatus().busy, 'settled');
      assert.equal(await valueIn(dir.files.get(name).bytes), 'min'); await until(() => !toast(said), 'the message gone');
    } finally {
      el.remove(); for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove(); await folder.setHandle(null); await cleanup();
      await workspace.saveToFolder(new Dir('Tom')); await idb.deleteSetting(folder.KNOWN);
    }
    return 'ok';
  }, 90000);
})();
