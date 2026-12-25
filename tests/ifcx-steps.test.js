// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for how a change of an IFC5 model is kept (P-900): as a small step beside the dataset's file, taken in once more when the dataset
 * is opened, and the graph followed only where it changed. The truth is the graph worked out whole. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const FIRE = 'bsi::ifc::prop::FireRating'; const NAME = 'bsi::ifc::prop::Name'; const CLASS = 'bsi::ifc::class'; const MESH = 'usd::usdgeom::mesh';
  const created = [];
  const parts = () => D.ensure(['ifcx'], () => ({ s: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit') }));
  /** A model of layers written here, weakest first. @param {string} name @param {Array<{id: string, data: any[]}>} layers */
  async function model(name, layers) {
    const importer = await D.ensure(['ifcx'], () => D.require('io/importers/ifcx-graph'));
    const files = layers.map((l) => new File([JSON.stringify({ header: { id: l.id, ifcxVersion: 'ifcx_alpha' }, data: l.data })], l.id + '.ifcx'));
    const meta = await importer.importFile((await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'))).join(files), {}, name);
    created.push(meta.id);
    return meta.id;
  }
  const house = (name) => model(name, [{ id: 'hus', data: [{ path: 'projekt', attributes: { [CLASS]: { code: 'IfcProject' } }, children: { Plan: 'plan' } }, { path: 'plan', attributes: { [NAME]: 'Plan 1' }, children: { A: 'vagg-a', B: 'vagg-b' } }, { path: 'vagg-a', attributes: { [FIRE]: 'EI30' } }, { path: 'vagg-b', attributes: { [FIRE]: 'EI30', mot: { ref: 'vagg-a' } } }] }, { id: 'brand', data: [{ path: 'vagg-b', attributes: { [FIRE]: 'EI60' } }] }]);
  const rows = async (id, sql) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  /** The graph and what is known of it, whatever the order of the rows and of the names in a node. */
  async function state(id) {
    const { meta } = await datasets.ensureOpen(id);
    const nodes = (await rows(id, 'select id, etikett, namn, egenskaper from data order by id')).map((r) => [r[0], r[1], r[2], sorted(JSON.parse(String(r[3] || '{}')))]);
    return JSON.stringify([nodes, await rows(id, 'select id, kalla, mal, typ, egenskaper from _edges order by id'), sorted(meta.graph), sorted(meta.ifcx), meta.rowCount]);
  }
  /** The layers and the history as they are kept, too. */
  async function whole(id) {
    const kept = [];
    for (const table of ['_layers', '_changes', '_opinions', '_large']) kept.push(await rows(id, `select * from ${table} order by rowid`));
    return (await state(id)) + JSON.stringify(kept) + String(await rows(id, 'select name, size, hex(bytes) from _files order by name'));
  }
  const steps = async (id) => (await idb.steps(id)).length;
  const bytesOf = (buffer) => { let h = 0; for (const b of new Uint8Array(buffer)) h = (h * 31 + b) | 0; return buffer.byteLength + ':' + h; };

  test('ifcx steps: a change is kept beside the file, and the model is the same when it is opened again', async (assert) => {
    const { s, edit } = await parts(); const id = await house('Steg'); const start = await state(id);
    const file = bytesOf(await idb.loadBlob('ds:' + id));
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Ny klass' });
    const made = await edit.add(id, 'hus', 'plan', { class: 'IfcDoor', name: 'Dörr' }); await edit.move(id, 'hus', 'vagg-b', 'projekt');
    await edit.undo(id, 3);
    assert.deepEqual([await steps(id), bytesOf(await idb.loadBlob('ds:' + id)) === file], [4, true], 'four steps, and the file is not written');
    assert.ok((await idb.steps(id)).every((x) => x.data.bytes.byteLength < 1000), 'small ones');
    const now = await whole(id); const record = await idb.getDataset(id);
    assert.deepEqual([record.ifcx.changes, record.rowCount], [6, 5], 'the list knows');
    // The tab goes away before the file is written.
    datasets.close(id);
    assert.equal(await whole(id), now, 'opened again: the graph, the history with its times and messages, and the files');
    assert.ok((await rows(id, `select 1 from data where id = '${made.path}'`)).length, 'the door is there');
    // Exported and copied while the steps lie beside the file, open or not.
    datasets.close(id);
    const copy = await datasets.duplicate(id, { name: 'Kopia' }); created.push(copy.id);
    assert.deepEqual([await state(copy.id), await steps(copy.id)], [await state(id), 0]);
    for (const n of [5, 4]) await edit.undo(id, n);
    await s.goBack(id, 2, { author: 'u-1' }).catch((err) => assert.equal(err.code, 'invalid_change'));
    datasets.close(id);
    const back = (x) => JSON.parse(x).slice(0, 2);
    assert.equal(JSON.stringify(back(await state(id)).map((x) => x.filter((r) => r[0] !== made.path))), JSON.stringify(back(start)), 'undone across a reload: as it was, but the door hangs nowhere');
    await datasets.settle(id);
    assert.equal(await steps(id), 0, 'the file has them');
    const after = await whole(id); datasets.close(id);
    assert.equal(await whole(id), after);
    return 'ok';
  }, 60000);

  test('ifcx steps: a save that is cut off gives the model before or after it, and never half of one', async (assert) => {
    const { edit } = await parts(); const id = await house('Avbrott');
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90'); const one = await whole(id);
    // The step and the record are one write: refused halfway, neither is there.
    const record = await idb.getDataset(id); let stopped = null;
    try { await idb.addSteps(id, idb.stampOf(record), Object.assign({}, record, { name: 'Halv' }), [{ bytes: new Uint8Array([1]) }, /** @type {any} */ (() => 0)]); } catch (err) { stopped = err; }
    assert.deepEqual([!!stopped, await steps(id), (await idb.getDataset(id)).name], [true, 1, 'Avbrott'], 'neither the first step nor the record');
    // The file was written but the steps were not taken away: they are not done twice.
    const kept = await idb.steps(id); await datasets.settle(id);
    const rec = await idb.getDataset(id); await idb.addSteps(id, idb.stampOf(rec), rec, kept.map((x) => x.data)); datasets.close(id);
    assert.deepEqual([await steps(id), await whole(id) === one], [1, true]);
    // A step that does not fit the file is left, and the model opens.
    await datasets.settle(id); await idb.addSteps(id, idb.stampOf(rec), rec, [{ bytes: new TextEncoder().encode('{"form":'), message: null, received: '' }]); datasets.close(id);
    assert.ok(await whole(id) === one, 'as the file has it'); await datasets.settle(id);
    // Another tab has saved meanwhile: this one's change goes on top of that tab's.
    const handle = await datasets.ensureOpen(id); const there = await idb.getDataset(id);
    const other = await datasets.duplicate(id, { name: 'Andra fliken' }); created.push(other.id);
    await edit.set(other.id, 'hus', 'vagg-b', 'ljud', 35);
    const theirs = (await idb.steps(other.id)).map((x) => x.data);
    await idb.addSteps(id, idb.stampOf(there), Object.assign({}, there, { updatedAt: new Date(Date.now() + 5).toISOString() }), theirs);
    const got = await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI120');
    assert.deepEqual([got.version, got.merged, await steps(id), (await datasets.ensureOpen(id)) !== handle], [5, true, 2, true]);
    assert.deepEqual((await rows(id, "select json_extract(egenskaper, '$.ljud') from data where id = 'vagg-b'"))[0], [35], 'both are there');
    // And has it saved without this one hearing of it, this one's older file is not written over it.
    const newer = await idb.getDataset(id); await idb.putDataset(Object.assign({}, newer, { updatedAt: new Date(Date.now() + 9).toISOString() }));
    const file = bytesOf(await idb.loadBlob('ds:' + id)); await datasets.settle(id); assert.deepEqual([bytesOf(await idb.loadBlob('ds:' + id)) === file, await steps(id)], [true, 2]);
    await datasets.remove(id);
    assert.equal(await steps(id), 0, 'removed with the dataset');
    return 'ok';
  }, 60000);

  test('ifcx steps: a change is not held up while the file is written, and the file never holds less than was kept (P-1240)', async (assert) => {
    const { edit } = await parts(); const id = await house('Långsam disk'); const d = await idb.open(); const store = /** @type {any} */ (idb); const real = store.saveParts;
    const kept = () => d.blobs.where('parent').startsWith('ds:' + id).toArray(); const names = async () => Array.from(new Set((await kept()).map((/** @type {any} */ x) => x.parent.replace(/:g.*$/, ':g')))).sort().map((x) => x.slice(('ds:' + id).length));
    const soon = (/** @type {Promise<any>} */ p, /** @type {string} */ what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('held up: ' + what)), 10000))]);
    /** The writing of the file stops before its last step until `go` is called. */
    const slow = () => {
      let go = () => {}; const gate = new Promise((ok) => { go = () => ok(true); }); let at = () => {}; const there = new Promise((ok) => { at = () => ok(true); }); let asked = 0;
      store.saveParts = (/** @type {string} */ of, /** @type {any} */ bytes, /** @type {any} */ o) => real(of, bytes, Object.assign({}, o, { going: async () => { asked++; if (asked === 2) { at(); await gate; } return o.going(); } }));
      return { go, there };
    };
    try {
      await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90'); let w = slow(); let writing = datasets.settle(id); await soon(w.there, 'the writing begins');
      const got = await soon(edit.set(id, 'hus', 'vagg-b', 'ljud', 35), 'a change while the file is written');
      assert.deepEqual([got.version, await steps(id)], [4, 2], 'both lie beside the old file');
      w.go(); await writing;
      assert.deepEqual([await steps(id), await names()], [1, [':at', ':g', ':steps']], 'the new file has the first, and the second lies beside it');
      let now = await whole(id); datasets.close(id); assert.equal(await whole(id), now, 'opened again');
      await datasets.settle(id); assert.deepEqual([await steps(id), await names()], [0, [':at', ':g']]); datasets.close(id); assert.equal(await whole(id), now);
      // The whole file is written by a save meanwhile: the older one does not take its place.
      await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI120'); w = slow(); writing = datasets.settle(id); await soon(w.there, 'the second');
      await soon(edit.set(id, 'hus', 'vagg-a', 'ljud', 40), 'one more'); await soon(datasets.save(id), 'a save of the whole file'); w.go(); await writing;
      assert.deepEqual([await steps(id), await names()], [0, ['']], 'one file, the saved one');
      now = await whole(id); datasets.close(id); assert.equal(await whole(id), now);
      // Removed while it is written: nothing comes back.
      await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI30'); w = slow(); writing = datasets.settle(id); await soon(w.there, 'the third');
      await soon(datasets.remove(id), 'the removal'); w.go(); await writing;
      assert.deepEqual([(await kept()).length, await idb.getDataset(id)], [0, undefined], 'nothing left');
    } finally { store.saveParts = real; }
    return 'ok';
  }, 60000);

  test('ifcx steps: the graph followed where it changed is the graph worked out whole, whatever is said', async (assert) => {
    const { s } = await parts(); let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const names = Array.from({ length: 7 }, (_, i) => 'n' + i); const any = () => (rnd(4) ? names[rnd(7)] : ['q0', 'q1', 'ny0', 'ny1'][rnd(4)]);
    const value = (a) => (a === CLASS ? { code: ['IfcWall', 'IfcDoor', 'inte en klass'][rnd(3)] } : a === NAME ? ['Vägg', '', 'N'.repeat(5000)][rnd(3)] : a === MESH ? { points: [[0, 0, 0]] } : [1, 'x', { ref: 'n1' }, { djup: [{ ref: 'n3' }, { ref: 'ny1' }] }, { ref: 'q1' }, { stor: 'z'.repeat(5000), r: { ref: 'n4' } }][rnd(6)]);
    const about = [CLASS, NAME, MESH, 'a', 'b']; const some = () => Object.fromEntries(about.filter(() => rnd(2)).map((a) => [a, value(a)]));
    let taken = 0; let refused = 0;
    for (let round = 0; round < 4; round++) {
      const under = names.map((path, i) => ({ path, attributes: some(), children: Object.assign(Object.fromEntries(names.filter((_, j) => j > i && Math.floor((j - 1) / 2) === i).map((c) => ['c' + c, c])), rnd(3) ? {} : { extra: 'n' + Math.min(6, i + 2) }, rnd(3) ? {} : { s: 'q' + rnd(2) }), inherits: i < 6 && !rnd(4) ? { t: rnd(2) ? 'n6' : 'q0' } : {} }));
      const id = await model('Slump ' + round, [{ id: 'A', data: under }, { id: 'B', data: names.filter(() => rnd(2)).map((path) => ({ path, attributes: some() })) }]);
      const layers = async () => (await s.layers(id)).map((l) => ({ nr: l.nr, off: l.off }));
      await s.arrange(id, await layers());
      for (let i = 0; i < 12; i++) {
        const words = new Map(); const say = (...x) => words.set(x.slice(0, 3).join('|'), x);
        for (let k = 0; k <= rnd(3); k++) {
          const what = rnd(5);
          if (what < 3) { const a = about[rnd(5)]; const kind = ['value', 'value', 'delete', 'none'][rnd(4)]; say(any(), 'attributes', a, kind, kind === 'value' ? value(a) : null); } else if (what === 3) {
            const hangs = await rows(id, "select kalla, json_extract(egenskaper, '$.name'), mal, typ from _edges where typ <> 'REF'"); const x = hangs[rnd(hangs.length)];
            if (x) { say(x[0], x[3] === 'CHILD' ? 'children' : 'inherits', x[1], ['delete', 'none', 'value'][rnd(3)], x[2]); if (x[3] === 'CHILD' && rnd(2)) say(any(), 'children', 'm' + rnd(3), 'value', x[2]); }
          } else say(any(), rnd(2) ? 'children' : 'inherits', 'k' + rnd(3), 'value', any());
        }
        const base = (await s.receipts(id)).pop();
        if (!words.size) continue;
        try { await s.addChange(id, s.write({ layer: 'AB'[rnd(2)], base, author: 'u-1', words: Array.from(words.values()) })); taken += 1; } catch (err) { if (!err.code) throw err; refused += 1; continue; }
        const copy = await datasets.duplicate(id, { name: 'Facit' }); await s.arrange(copy.id, await layers());
        const [mine, truth] = [await state(id), await state(copy.id)]; await datasets.remove(copy.id);
        assert.equal(mine, truth, `round ${round}, change ${i}`);
      }
      const now = await whole(id); datasets.close(id);
      assert.equal(await whole(id), now, 'and so it is when it is opened again, round ' + round);
    }
    assert.ok(taken > 12, `${taken} taken`);
    return `${taken} changes taken, ${refused} refused`;
  }, 120000);

  test('ifcx steps: a change in a model of 10 000 objects is taken in well under a second', async (assert) => {
    const { edit } = await parts(); const N = 10000; const hus = [];
    for (let i = 0; i < N; i++) { const attributes = { [FIRE]: 'EI30' }; for (let k = 0; k < 8; k++) attributes['p' + k] = i * k; hus.push({ path: 'n' + i, attributes, children: i * 2 + 2 < N ? { a: 'n' + (i * 2 + 1), b: 'n' + (i * 2 + 2) } : {} }); }
    const id = await model('Stor', [{ id: 'hus', data: hus }, { id: 'brand', data: hus.filter((_, i) => i % 10 === 0).map((x) => ({ path: x.path, attributes: { [FIRE]: 'EI60' } })) }]);
    // The files of the models above are written first: their own timers would write them in the middle of what is measured here.
    for (const other of created) if (other !== id) await datasets.settle(other);
    // The browser's own writing is timed apart (P-1178): a change once took 1.5 s of which the app could account for 0.03, when writing
    // the 10 MB file on that disk took 1.6 s. What the app does itself has the limit; what the disk takes is told in the line.
    const names = ['getDataset', 'putDataset', 'getSetting', 'setSetting', 'addSteps', 'steps', 'saveBlob', 'loadBlob']; const real = names.map((k) => /** @type {any} */ (idb)[k]);
    let disk = 0; const files = [];
    names.forEach((k, i) => { /** @type {any} */ (idb)[k] = async (/** @type {any[]} */ ...args) => { const t = performance.now(); if (k === 'saveBlob' || k === 'loadBlob') files.push(k + ' ' + args[0]); try { return await real[i](...args); } finally { disk += performance.now() - t; } }; });
    const took = []; const time = async (what, fn) => { const t = performance.now(); disk = 0; await fn(); const all = performance.now() - t; took.push([what, Math.round(all - disk), Math.round(disk)]); };
    const { engine } = await datasets.ensureOpen(id);
    try {
      await time('first', () => edit.set(id, 'hus', 'n3', FIRE, 'EI90')); await time('value', () => edit.set(id, 'brand', 'n4', FIRE, 'EI90'));
      await time('name', () => edit.set(id, 'hus', 'n5', NAME, 'Vägg')); await time('move', () => edit.move(id, 'hus', 'n9', 'n11')); await time('undo', () => edit.undo(id, 6));
      assert.deepEqual(files.filter((x) => x.includes(id)), [], 'no change writes or reads the model\'s file');
      assert.ok((await datasets.ensureOpen(id)).engine === engine, 'nor opens it again');
      await time('file', () => datasets.settle(id));
    } finally { names.forEach((k, i) => { /** @type {any} */ (idb)[k] = real[i]; }); }
    // The goal is 200 ms; a runner shared with others gets some room.
    assert.ok(took.slice(1, 5).every((x) => x[1] < 1000), JSON.stringify(took));
    return took.map((x) => `${x[0]} ${x[1]} + ${x[2]}`).join(', ') + ' ms, the app\'s own + the browser\'s storage';
  }, 120000);

  test('ifcx steps: cleanup', async () => { for (const id of created) if (await datasets.get(id)) await datasets.remove(id); });
})();
