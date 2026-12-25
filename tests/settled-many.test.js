// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Thousands of settled elements in a large model (P-2534): what they add to the dataset's record and to its file, how long a choice takes
 * to keep, and to read. The model is made up (tests/fixtures/wall-grid). The times are told, and only what no machine should need is a fault.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const WALLS = 20000;

  test(`settled elements: ${WALLS} of a large model, kept and read (P-2534)`, async (assert) => {
    await D.ensure(['analysera']); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const kept = D.require('analysis/climate-kept'); const model = D.require('data/model'); const said = /** @type {string[]} */ ([]);
    const timed = async (/** @type {string} */ what, /** @type {() => Promise<any>} */ fn) => { const t0 = performance.now(); const out = await fn(); const ms = performance.now() - t0; said.push(`${what} ${ms.toFixed(ms < 20 ? 1 : 0)} ms`); return { ms, out }; };
    const recordOf = async (/** @type {string} */ id) => JSON.stringify(await idb.getDataset(id)).length;
    const file = new File([D.require('tests/fixtures/wall-grid').ifcText({ walls: WALLS, storeys: 10 })], 'stor.ifc', { type: 'application/octet-stream' }); const ds = await D.require('io/import').run(file, { format: 'model' }, null, 'Många val');
    try {
      await datasets.flushSaves(); const guids = (await model.rowsOf(ds.id, "select guid from data where typ = 'IfcWall'")).map((/** @type {any} */ r) => r.guid); assert.equal(guids.length, WALLS);
      let views = 0; const off = datasets.subscribe((/** @type {string} */ type) => { if (type === 'updated') views++; }); const changed = (await idb.getDataset(ds.id)).updatedAt;
      const before = { record: await recordOf(ds.id), file: Number((await idb.getDataset(ds.id)).byteSize) || 0 }; const list0 = await timed('datamängdslistan före', () => datasets.list());
      const one = await timed('en byggdel, inga före', () => kept.settle(ds.id, { [guids[0]]: 'grund' }));
      const all = await timed(`${WALLS} på en gång`, () => kept.settle(ds.id, Object.fromEntries(guids.map((/** @type {string} */ g) => [g, 'skarm'])))); const next = await timed('en till ovanpå dem', () => kept.settle(ds.id, { [guids[1]]: 'grund' })); await timed('en resurs ovanpå dem', () => kept.choose(ds.id, { 'm:gips': '1' }));
      const read = await timed('läsa dem', () => kept.settled(ds.id)); assert.deepEqual([Object.keys(read.out).length, read.out[guids[1]], read.out[guids[2]]], [WALLS, 'grund', 'skarm']);
      assert.ok(datasets.hasPendingSaves(ds.id), 'the page asks before it is left'); const wrote = await timed('skriva det som väntar', () => datasets.flushSaves()); off(); assert.deepEqual([views, (await idb.getDataset(ds.id)).updatedAt === changed, datasets.hasPendingSaves(ds.id)], [0, true, false], 'the content is as it was, and no view is drawn anew');
      // A choice waits for no writing of the whole file: that is the work of the size of the model, not of the choice.
      assert.ok(one.ms < Math.max(150, wrote.ms / 2), `one choice takes ${Math.round(one.ms)} ms, the file ${Math.round(wrote.ms)} ms`); const after = await recordOf(ds.id); const list1 = await timed('datamängdslistan efter', () => datasets.list());
      said.push(`posten ${(before.record / 1000).toFixed(1)} kB blev ${(after / 1000).toFixed(1)} kB, ${((after - before.record) / WALLS).toFixed(1)} byte per byggdel; filen ${(before.file / 1e6).toFixed(1)} MB`);
      // As the person meets it again: closed and opened from what was written.
      await datasets.close(ds.id); const again = await timed('öppna och läsa', () => kept.settled(ds.id)); assert.equal(Object.keys(again.out).length, WALLS, 'all of them written'); void all; void next; void list0; void list1;
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    console.log('DATASPATIUM-LOG: settled-many: ' + said.join('; ')); return said.join('; ');
  }, 400000);
})();
