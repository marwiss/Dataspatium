// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for how a large file is kept in the browser (P-1424): in parts, so that another model's change gets its turn between them, and
 * so that a writing cut off anywhere leaves the file that was there. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const MB = 1024 * 1024;
  /** Bytes of a size, each file with a number of its own all through. @param {number} size @param {number} n @returns {ArrayBuffer} */
  const file = (size, n) => new Uint8Array(size).fill(n).buffer;
  /** Size and the numbers a file has in it: a half one has another size, a mixed one has two. */
  const told = (/** @type {ArrayBuffer|null} */ buffer) => { if (!buffer) return null; const u8 = new Uint8Array(buffer); const found = new Set(); for (let i = 0; i < u8.length; i += 1021) found.add(u8[i]); found.add(u8[u8.length - 1]); return [u8.length, ...found]; };
  const of = async (/** @type {string} */ parent) => told(await idb.loadBlob(parent));
  /** The names a file's rows lie under, without what is drawn for each writing. @param {string} parent @returns {Promise<string[]>} */
  async function names(parent) {
    const d = await idb.open();
    return (await d.blobs.where('parent').startsWith(parent).uniqueKeys()).map((/** @type {string} */ x) => x.slice(parent.length).replace(/:g[0-9a-z]{9,}$/, ':g')).sort();
  }
  /** Runs `fn` with the chunks' writing changed: `each` is asked before every chunk of a file in parts. @param {(n: number) => any} each @param {() => Promise<any>} fn */
  async function writing(each, fn) {
    const d = await idb.open(); const real = d.blobs.put; let n = 0;
    d.blobs.put = async function (/** @type {any} */ row, /** @type {any[]} */ ...rest) { if (row.of) await each(++n); return real.call(d.blobs, row, ...rest); };
    try { return await fn(); } finally { delete d.blobs.put; if (d.blobs.put !== real) d.blobs.put = real; }
  }
  const gate = () => { let open = () => {}; const shut = new Promise((ok) => { open = () => ok(true); }); return { open, shut }; };
  const soon = (/** @type {Promise<any>} */ p, /** @type {string} */ what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('held up: ' + what)), 10000))]);
  const drop = async (/** @type {string[]} */ ...parents) => { for (const p of parents) await idb.deleteBlob(p); };

  test('storage parts: a large file lies in parts, a small one and one from before are read as they were, and a removal takes all', async (assert) => {
    const a = 'prov:parts-a'; const d = await idb.open();
    try {
      // As a file was kept before: every chunk under the binary's own name.
      await d.blobs.bulkPut([0, 1].map((n) => ({ key: `${a}:${n}`, parent: a, index: n, data: file(MB, 7) })));
      assert.deepEqual([await of(a), await names(a)], [[2 * MB, 7], ['']], 'one from before');
      assert.equal(await idb.saveBlob(a, file(2.5 * MB, 1)), 2.5 * MB);
      assert.deepEqual([await of(a), await names(a)], [[2.5 * MB, 1], [':at', ':g']], 'in parts, and nothing of the old');
      await idb.saveBlob(a, file(3 * MB, 2)); assert.deepEqual([await of(a), await names(a)], [[3 * MB, 2], [':at', ':g']], 'once more');
      await idb.saveBlob(a, file(1000, 3)); assert.deepEqual([await of(a), await names(a)], [[1000, 3], ['']], 'a small one after it');
      await idb.saveBlob(a, file(2 * MB, 4)); await idb.deleteBlob(a); assert.deepEqual([await of(a), await names(a)], [null, []], 'gone');
    } finally { await drop(a); }
    return 'ok';
  }, 60000);

  test('storage parts: a large copy kept for undo stays when the list is written again, is not written twice, and goes when no longer named', async (assert) => {
    const id = 'prov-undo'; const under = 'ds:' + id + ':undo'; const files = new Map([['big1', file(2.5 * MB, 5)], ['small1', file(1000, 6)]]);
    try {
      await idb.putUndo(id, { n: 1 }, files);
      assert.deepEqual(await names(under), ['', ':big1:at', ':big1:g', ':small1']);
      let chunks = 0;
      await writing(() => { chunks++; }, () => idb.putUndo(id, { n: 2 }, files));
      assert.equal(chunks, 0, 'what is there is not written again');
      assert.deepEqual([told(await idb.undoFile(id, 'big1')), told(await idb.undoFile(id, 'small1'))], [[2.5 * MB, 5], [1000, 6]], 'both are left');
      await idb.putUndo(id, { n: 3 }, new Map([['small1', null]]));
      assert.deepEqual([await names(under), await idb.undoFile(id, 'big1'), told(await idb.undoFile(id, 'small1'))], [['', ':small1'], null, [1000, 6]], 'the large one is gone, whole');
    } finally { await idb.dropUndo(id); }
    assert.deepEqual(await names(under), []);
    return 'ok';
  }, 60000);

  test('storage parts: a writing that is cut off, stopped or removed leaves the file that was there, whole', async (assert) => {
    const a = 'prov:parts-b'; const d = await idb.open();
    try {
      await idb.saveBlob(a, file(2 * MB, 1));
      for (const at of [1, 2, 3]) {
        let stopped = null; const full = new Error('no room');
        await writing((n) => { if (n === at) throw full; }, async () => { try { await idb.saveBlob(a, file(3 * MB, 2)); } catch (err) { stopped = err; } });
        assert.deepEqual([stopped === full, await of(a), await names(a)], [true, [2 * MB, 1], [':at', ':g']], 'cut off at chunk ' + at);
      }
      let asked = 0; assert.equal(await idb.saveBlob(a, file(3 * MB, 2), null, () => ++asked < 3), 0, 'stopped');
      assert.deepEqual([await of(a), await names(a)], [[2 * MB, 1], [':at', ':g']]);
      // A tab that went away in the middle leaves its chunks: they are never read, and taken away; one that is still at it keeps its own.
      const left = `${a}:g${Date.now().toString(36)}aaaaaaaa`; const busy = `${a}:g${Date.now().toString(36)}bbbbbbbb`; const none = `prov:parts-new:g${Date.now().toString(36)}cccccccc`; const odd = 'prov:parts-odd:gdalwheelwheel';
      const row = (/** @type {string} */ name, /** @type {any} */ more) => Object.assign({ key: name + ':0', parent: name, index: 0, data: file(10, 9) }, more);
      await d.blobs.bulkPut([row(left, { of: a }), row(busy, { of: a }), row(none, { of: 'prov:parts-new' }), row(odd, {})]);
      assert.deepEqual(await of(a), [2 * MB, 1], 'not read');
      const there = async () => (await Promise.all([left, busy, none, odd].map((x) => d.blobs.get(x + ':0')))).map((x) => !!x);
      if (navigator.locks) {
        await navigator.locks.request('dataspatium:part:' + busy, async () => { await idb.tidy(); assert.deepEqual(await there(), [false, true, false, true], 'the one that is written stays, and a name that only looks like one'); });
        await idb.tidy(); assert.deepEqual(await there(), [false, false, false, true], 'and goes when its tab has');
      }
      assert.deepEqual(await of(a), [2 * MB, 1], 'the file that holds is left');
      await drop(odd);
    } finally { await drop(a, 'prov:parts-new', 'prov:parts-odd:gdalwheelwheel'); }
    return 'ok';
  }, 60000);

  test('storage parts: others read and write while a large file is written, and of two writers the last one\'s file holds, whole', async (assert) => {
    const [a, b] = ['prov:parts-c', 'prov:parts-d'];
    try {
      await idb.saveBlob(a, file(2 * MB, 1)); let g = gate(); let at = gate();
      await writing(async (n) => { if (n === 2) { at.open(); await g.shut; } }, async () => {
        const slow = idb.saveBlob(a, file(3 * MB, 2)); await soon(at.shut, 'the writing begins');
        try {
          await soon(idb.saveBlob(b, file(100, 5)), 'another file while it is written');
          assert.deepEqual([await soon(of(b), 'reading it'), await soon(of(a), 'reading the old one')], [[100, 5], [2 * MB, 1]]);
        } finally { g.open(); }
        await slow;
      });
      assert.deepEqual([await of(a), await names(a)], [[3 * MB, 2], [':at', ':g']]);
      // Another tab writes the same file meanwhile, and is done first: this one was last, and takes its place.
      g = gate(); at = gate();
      await writing(async (n) => { if (n === 2) { at.open(); await g.shut; } }, async () => {
        const slow = idb.saveBlob(a, file(3 * MB, 3)); await soon(at.shut, 'the first');
        try { await soon(idb.saveBlob(a, file(2 * MB, 4)), 'the second'); assert.deepEqual(await of(a), [2 * MB, 4]); } finally { g.open(); }
        assert.equal(await slow, 3 * MB);
      });
      assert.deepEqual([await of(a), await names(a)], [[3 * MB, 3], [':at', ':g']], 'one file, with nothing beside it');
      const sizes = [2, 3, 4, 5]; await Promise.all(sizes.map((n) => idb.saveBlob(a, file(n * MB, n))));
      const end = /** @type {number[]} */ (await of(a)); assert.ok(end.length === 2 && end[0] === end[1] * MB && sizes.includes(end[1]), 'four at once: ' + end);
      // One that was disturbed each time writes it all in one go at last.
      assert.ok(['', ':at,:g'].includes((await names(a)).join()), 'and nothing beside it');
    } finally { await drop(a, b); }
    return 'ok';
  }, 60000);

  test('storage parts: a large dataset is the same when it is opened again, after a change, an undo, a cut-off save and a removal in the middle', async (assert) => {
    const made = []; const pad = 'x'.repeat(900);
    const rows = async (/** @type {string} */ id) => { const { engine } = await datasets.ensureOpen(id); return (await engine.exec('select count(*), sum(n), min(length(s)) from data'))[0].values[0]; };
    try {
      const { id } = await datasets.create({ name: 'Stor i delar', columns: [{ name: 'n', type: 'integer' }, { name: 's', type: 'text' }], rows: Array.from({ length: 3000 }, (_, i) => [i, pad]) }); made.push(id);
      const parent = 'ds:' + id; const start = [3000, 4498500, 900]; const kept = async () => (await names(parent)).filter((x) => x === '' || x === ':g' || x === ':at');
      assert.deepEqual(await kept(), [':at', ':g']); datasets.close(id); assert.deepEqual(await rows(id), start, 'opened again');
      const before = await datasets.exportBytes(id); const change = async (/** @type {number} */ n) => (await datasets.ensureOpen(id)).engine.run('update data set n = n + ?', [n]);
      const version = await datasets.snapshot(id, 'Före');
      await change(1); await datasets.save(id); datasets.close(id); assert.deepEqual(await rows(id), [3000, 4501500, 900], 'changed');
      await datasets.replaceBytes(id, before, { action: 'undo' }); await datasets.flushSaves(); datasets.close(id); assert.deepEqual(await rows(id), start, 'undone');
      // The save is cut off: what was saved last is there.
      await change(2); let stopped = null;
      await writing((n) => { if (n === 2) throw new Error('cut off'); }, async () => { try { await datasets.save(id); } catch (err) { stopped = err; } });
      datasets.close(id); assert.deepEqual([!!stopped, await rows(id), await kept()], [true, start, [':at', ':g']], 'the file before it');
      await change(3); await datasets.save(id); await datasets.restoreVersion(id, version.n); await datasets.flushSaves(); datasets.close(id); assert.deepEqual(await rows(id), start, 'the version brought back');
      // Removed for good while it is saved: nothing of it comes back.
      await change(4); const g = gate(); const at = gate();
      await writing(async (n) => { if (n === 2) { at.open(); await g.shut; } }, async () => {
        const save = datasets.save(id).catch(() => null); await soon(at.shut, 'the save begins'); const gone = datasets.remove(id);
        g.open(); await soon(Promise.all([save, gone]), 'the removal');
      });
      assert.deepEqual([await names(parent), await idb.getDataset(id)], [[], undefined], 'nothing left');
    } finally { for (const id of made) if (await datasets.get(id)) await datasets.remove(id); }
    return 'ok';
  }, 60000);
})();
