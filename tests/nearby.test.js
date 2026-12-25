// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Markera närliggande (ui/bearbeta/nearby, P-441): the elements within a distance of the marked, by their boxes. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const box = (x, y, z, size = 1) => ({ min: [x, y, z], max: [x + size, y + size, z + size] });

  test('nearby: the elements within the distance, the nearest first, among those that show and without the marked', async (assert) => {
    await D.ensure(['bearbeta']); const nearby = D.require('ui/bearbeta/nearby');
    assert.deepEqual([nearby.apart(box(0, 0, 0), box(1, 0, 0)), nearby.apart(box(0, 0, 0), box(4, 5, 0)), nearby.apart(box(0, 0, 0, 9), box(2, 2, 2))], [0, 5, 0], 'touching, across a corner and inside');
    const boxes = new Map([[1, box(0, 0, 0)], [2, box(3, 0, 0)], [3, box(1, 0, 0)], [4, box(30, 0, 0)], [5, box(1.5, 0, 0)]]); const all = Array.from(boxes.keys()).concat([99]);
    assert.deepEqual(await nearby.near(boxes, [1], 2, all), [3, 5, 2]);
    assert.deepEqual(await nearby.near(boxes, [1], 0, all), [3], 'only what touches');
    assert.deepEqual(await nearby.near(boxes, [1, 4], 2, [1, 2, 4]), [2], 'only what shows');
    assert.deepEqual(await nearby.near(boxes, [77], 2, all), [], 'a marked element without a shape is near nothing');
    const st = {}; let marked = [1]; const el = /** @type {any} */ (nearby.row(st, { marked: () => marked, boxes: () => boxes, shown: () => all, mark: (ids) => { marked = ids; } }));
    const field = el.querySelector('[data-model-nearby-within]'); const run = () => { const b = el.querySelector('[data-model-nearby-run]'); (b.querySelector('button') || b).click(); return new Promise((r) => setTimeout(r, 30)); };
    field.value = 'två'; await run(); assert.deepEqual(marked, [1], 'no number, nothing marked');
    field.value = '0,5'; await run(); assert.deepEqual([marked, st.distance], [[3, 5, 1], '0,5'], 'the one chosen stays last, and the distance is kept');
    // A thousand marked among tens of thousands: the page answers meanwhile, and an answer about another choice is dropped.
    const crowd = new Map(Array.from({ length: 24000 }, (_x, i) => [i + 1, box((i % 200) * 3, Math.floor(i / 200) * 3, 0)])); const ids = Array.from(crowd.keys());
    marked = ids.slice(0, 1000); let ticks = 0; const beat = setInterval(() => { ticks++; }, 0);
    try { assert.equal((await nearby.near(crowd, marked, 2, ids)).length, 200, 'the row beside those marked'); assert.ok(ticks > 0, 'in turns'); } finally { clearInterval(beat); }
    const row = /** @type {any} */ (nearby.row({}, { marked: () => marked, boxes: () => crowd, shown: () => ids, mark: () => { throw new Error('marked by an old answer'); } })); const go = row.querySelector('[data-model-nearby-run]');
    (go.querySelector('button') || go).click(); marked = [7]; await new Promise((r) => setTimeout(r, 1500));
    return 'ok';
  });
})();
