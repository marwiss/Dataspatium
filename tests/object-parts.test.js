// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objects made of objects are counted once (P-2644, P-2645, P-2634): a whole with a body of its own and its parts, an opening of a whole in its
 * parts, the same amounts for a wall by layers and by parts, and a type's placeholders, which are no elements.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const parts = D.require('tests/fixtures/object-parts');
  async function opened(fn) { const ds = await D.require('io/import').run(new File([parts.text()], 'delar.ifc'), { format: 'model' }, null, 'Delar'); try { return await fn(ds); } finally { await datasets.remove(ds.id, { quiet: true }); } }
  const rows = async (id, sql) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
  const round = (v) => (v === null ? null : Math.round(v * 1e4) / 1e4);
  /** The volumes by material of the posts whose element answers. */
  function amounts(posts, of) { const out = {}; for (const p of posts.filter((x) => of(String(x.namn)))) out[p.label] = round((out[p.label] || 0) + p.volume); return out; }
  const SPLIT = (n) => /^(Regel|Ull|Gipsskiva|Vindskiva)/.test(n);

  test('object parts: a type\'s placeholders are no elements of the model (P-2634)', (assert) => opened(async (ds) => {
    const names = (await rows(ds.id, "select namn from data where kategori = 'byggdel'")).map((r) => String(r[0]));
    assert.deepEqual(names.filter((n) => /^Platshallare/.test(n)), []); assert.ok(['Skylt', 'Stolpe', 'Tavla'].every((n) => names.includes(n)), names.join());
    const climate = await D.ensure(['analysera'], () => D.require('analysis/climate')); const { posts } = await climate.gather(ds.id);
    assert.deepEqual(posts.filter((p) => /^(Platshallare|Skylt|Stolpe|Tavla)/.test(p.namn)).map((p) => p.namn).sort(), ['Stolpe', 'Tavla'], 'the sign once, by its parts'); return 'ok';
  }));

  test('object parts: a wall is counted once at every depth, with its openings (P-2644, P-2645)', (assert) => opened(async (ds) => {
    const climate = await D.ensure(['analysera'], () => D.require('analysis/climate')); const inventory = D.require('analysis/inventory');
    for (const [what, { posts, elements }] of [['climate', await climate.gather(ds.id)], ['inventory', await inventory.gather(ds.id)]]) {
      const simple = amounts(posts, (n) => n === 'Vagg skikt'); const split = amounts(posts, SPLIT);
      assert.deepEqual(simple, { Gips: 0.117, Mineralull: 1.755, Vindskiva: 0.081 }, what + ': by layers');
      assert.deepEqual([split.Gips, split.Vindskiva], [0.117, 0.081], what + ': the boards are the same by parts, the opening taken out of them');
      assert.ok(split.C24 > 0.15 && Math.abs(split.Mineralull + split.C24 - simple.Mineralull) < 0.001, what + ': the studs take their place in the insulation: ' + JSON.stringify(split));
      assert.deepEqual(amounts(posts, (n) => /^(Vagg skikt med panel|Panel|Bradrad)$/.test(n)), { Gips: 0.13, Mineralull: 1.95, Vindskiva: 0.09, Furu: 0.2074 }, what + ': a cladding is added to the wall\'s own layers');
      assert.deepEqual(amounts(posts, (n) => /dubbel/i.test(n)), { Gips: 0.13, Mineralull: 1.95, Vindskiva: 0.09 }, what + ': parts that fill the body are that body told once more');
      const inParts = (/** @type {string} */ n) => elements.find((/** @type {any} */ e) => e.namn === n).hasParts;
      assert.deepEqual(['Vagg skikt', 'Vagg delar', 'Vagg skikt med panel', 'Panel', 'Vagg dubbel', 'Skylt'].map(inParts), [false, true, false, true, true, true], what);
    }
    return 'ok';
  }));

  test('object parts: the material passport and the material flows sum what is counted (P-2644)', (assert) => opened(async (ds) => {
    await D.ensure(['analysera'], () => D.require('analysis/climate')); const passport = await D.ensure(['analysera', 'dela'], () => D.require('analysis/material-passport')); const got = passport.build(await passport.gather(ds.id));
    const wall = got.parts.find((/** @type {any} */ p) => p.name === 'Vagg skikt med panel'); assert.deepEqual([wall.whole, round(wall.volume)], [false, 2.17], 'the clad wall has its own layers there');
    const all = got.materials.reduce((/** @type {number} */ s, /** @type {any} */ m) => s + (m.volume || 0), 0); assert.ok(Math.abs(all - (0.0192 + 0.0036 + 1.953 * 2 + 2.17 * 2 + 0.20735)) < 0.0005, 'each cubic metre once: ' + all);
    return 'ok';
  }));

  test('object parts: which wholes are counted in their parts, by the rule alone (P-2644)', async (assert) => {
    const climate = await D.ensure(['analysera'], () => D.require('analysis/climate')); const e = (id, cls, parent, hasParts, volume) => ({ id, cls, parent, hasParts, body: volume !== undefined, volume: volume === undefined ? null : volume });
    const of = (list, options) => { const r = climate.countedElsewhere(list, options); return [Array.from(r.inParts), Array.from(r.inWhole)]; };
    assert.deepEqual(of([e(1, 'IfcBeam', null, true, 1), e(2, 'IfcReinforcingBar', 1, false, 0.01)]), [[], []], 'reinforcement is added to the concrete');
    assert.deepEqual(of([e(1, 'IfcWall', null, true, 2), e(2, 'IfcElementAssembly', 1, true), e(3, 'IfcMember', 2, false, 0.3)]), [[2], []], 'a frame that does not fill the wall leaves the wall its layers');
    assert.deepEqual(of([e(1, 'IfcWall', null, true, 2), e(2, 'IfcElementAssembly', 1, true), e(3, 'IfcSlab', 2, false, 1.9)]), [[1, 2], []], 'and one that fills it is the wall, at any depth');
    assert.deepEqual(of([e(1, 'IfcCurtainWall', null, true, null), e(2, 'IfcPlate', 1, false, 1)]), [[1], []], 'without a volume to tell by: in the parts');
    assert.deepEqual(of([e(1, 'IfcWall', null, true, 2), e(2, 'IfcPlate', 1, false)]), [[], []], 'parts without a body are no body');
    const door = [e(1, 'IfcDoor', null, true), e(2, 'IfcDiscreteAccessory', 1, false, 0.1)];
    assert.deepEqual([of(door, { products: true }), of(door)], [[[], [2]], [[1], []]], 'a door is a product with its fittings in the climate, and its materials in the inventory');
    return 'ok';
  });
})();
