// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
// An approval given to the parts of a whole, before their clashes were made one, stands for the whole or is told (P-2720).
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const parts = D.require('tests/fixtures/object-parts');

  test('clash-earlier: what was approved for the parts stands for the whole only when it was all of it', async (assert) => {
    await D.ensure(['kontrollera']); const review = D.require('analysis/clash-review'); const earlier = D.require('analysis/clash-earlier'); const clash = D.require('analysis/clash');
    const wall = (/** @type {string[]|undefined} */ hits, depth = 0.05) => ({ a: { guid: 'vagg', datasetId: 'x', file: 'X', id: 1, ...(hits ? { hits } : {}) }, b: { guid: 'kanal', datasetId: 'x', file: 'X', id: 9 }, kind: 'intersection', depth, distance: null, point: [0, 0, 0] });
    const row = (/** @type {any} */ c) => [{ key: clash.keyOf(c), clash: c }]; const word = (/** @type {string} */ value, at = '1', why = 'Hålet är ritat') => ({ at, who: 'Provaren', why, value });
    const stands = (/** @type {any} */ c, /** @type {Record<string, any>} */ given) => { const r = review.standing(new Map(Object.entries(given)), row(c), false); return [r.approved.has('clash/hard/kanal/vagg'), r.changed.has('clash/hard/kanal/vagg')]; };
    assert.deepEqual(earlier.keysOf(wall(['regel', 'skiva'])).map((/** @type {any} */ x) => x.key), ['clash/hard/kanal/regel', 'clash/hard/kanal/skiva'], 'the keys the parts had');
    assert.deepEqual(earlier.keysOf(wall(undefined)), [], 'none where nothing was made one');
    const both = { 'clash/hard/kanal/regel': word('@here2 20mm'), 'clash/hard/kanal/skiva': word('@here2 50mm', '2', 'Skivan byts') };
    assert.deepEqual(stands(wall(['regel', 'skiva']), both), [true, false], 'both parts approved, and the deepest is as deep');
    assert.equal(review.standing(new Map(Object.entries(both)), row(wall(['regel', 'skiva'])), false).approved.get('clash/hard/kanal/vagg').why, 'Skivan byts', 'with the latest word');
    assert.deepEqual(stands(wall(['regel', 'skiva', 'ny']), both), [false, true], 'a part nobody approved leaves it open, and the earlier word is told');
    assert.deepEqual(stands(wall(['regel', 'skiva'], 0.08), both), [false, true], 'and so does a deeper clash');
    assert.deepEqual(stands(wall(undefined), both), [false, false], 'a clash that nothing was made one in has nothing to do with them');
    assert.deepEqual(stands(wall(['regel', 'skiva']), { ...both, 'clash/hard/kanal/vagg': word('@here2 90mm') }), [false, true], 'what is said of the whole goes first');
    // The state against the last run: what was told on the parts is there still, and nothing is said to be solved.
    const old = (/** @type {string} */ guid) => Object.assign(wall(undefined), { a: { guid, datasetId: 'x', file: 'X', id: 2 } });
    const before = { pairs: ['X | X'], clashes: new Map([['clash/hard/kanal/regel', old('regel')], ['clash/hard/kanal/borta', old('borta')]]) }; const c = wall(['regel', 'skiva']);
    const got = review.compare(before, ['X | X'], [c], [clash.keyOf(c)], (/** @type {any} */ x) => earlier.keysOf(x).map((/** @type {any} */ y) => y.key));
    assert.deepEqual([got.states, got.resolved.map((/** @type {any} */ x) => x.a.guid), Array.from(got.kept.clashes.keys())], [['remaining'], ['borta'], ['clash/hard/kanal/vagg']]);
    return 'ok';
  });

  test('clash-earlier: in a model, the parts\' approvals stand for the wall and are taken back with it', async (assert) => {
    await D.ensure(['analysera', 'draw', 'recipes', 'kontrollera', 'dela']); const clash = D.require('analysis/clash'); const review = D.require('analysis/clash-review'); const store = D.require('data/clash-store');
    const ds = await D.require('io/import').run(new File([parts.more()], 'delar.ifc'), { format: 'model' }, null, 'Delar'); const id = ds.id;
    try {
      const run = await clash.run({ mode: 'intersection', a: { datasetId: id }, b: { datasetId: id } }); const c = run.clashes.find((/** @type {any} */ x) => [x.a.namn, x.b.namn].includes('Vagg delar'));
      const side = c.a.namn === 'Vagg delar' ? c.a : c.b; const duct = side === c.a ? c.b : c.a; assert.ok(side.hits.length > 1 && side.hits.length < side.guids.length && side.hits.every((/** @type {string} */ x) => side.guids.includes(x)), 'the wall says which of its parts were hit');
      const key = (/** @type {string} */ guid) => 'clash/hard/' + [guid, duct.guid].sort().join('/'); const value = store.valueOf(c, false); const rows = [{ key: clash.keyOf(c), clash: c }];
      await store.approve(id, side.hits.slice(1).map((/** @type {string} */ x) => ({ key: key(x), value })), true, { who: 'Provaren', why: 'Hålet är ritat' });
      let work = await review.record(id, run); assert.deepEqual([work.approved.has(rows[0].key), work.changed.get(rows[0].key).parts], [false, side.hits.length - 1], 'one part is not approved');
      await store.approve(id, [{ key: key(side.hits[0]), value }], true, { who: 'Provaren', why: 'Hålet är ritat' });
      work = await review.record(id, run); assert.equal(work.approved.get(rows[0].key).parts, side.hits.length, 'and now all of them are');
      const left = review.standing(await review.approve(id, rows, false), rows, false); assert.deepEqual([left.approved.size, left.changed.size, (await store.approvals(id)).size], [0, 0, 0], 'taken back for the wall, nothing of the parts comes back');
    } finally { await datasets.remove(id); }
    return 'ok';
  });
})();
