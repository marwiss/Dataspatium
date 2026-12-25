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

  /** The made-up file with volumes said of the wall that stands twice and its parts: 2.17 = 0.13 + 1.95 + 0.09. */
  const SAID = [[383, 2.17], [405, 0.13], [415, 1.95], [425, 0.09]];
  const said = () => parts.text().replace(/ENDSEC;\s*END-ISO/, (end) => SAID.map(([id, v], i) => `#${9000 + i * 3}=IFCQUANTITYVOLUME('NetVolume',$,$,${v},$);\n#${9001 + i * 3}=IFCELEMENTQUANTITY('0Prov000000000000090${i}0',$,'Qto_${i ? 'BodyGeometryValidation' : 'WallBaseQuantities'}',$,$,(#${9000 + i * 3}));\n#${9002 + i * 3}=IFCRELDEFINESBYPROPERTIES('0Prov000000000000090${i}1',$,$,$,(#${id}),#${9001 + i * 3});\n`).join('') + end);

  test('object parts: a quantity list has each cubic metre once, whichever way it is measured (P-2650)', async (assert) => {
    const ql = await D.ensure(['draw', 'recipes'], () => D.require('analysis/quantity-list')); const ds = await D.require('io/import').run(new File([said()], 'delar.ifc'), { format: 'model' }, null, 'Delar');
    const total = async (settings) => { const got = await ql.compute(ds.id, Object.assign({ category: 'byggdel', groups: [] }, settings)); const at = (n) => got.columns.findIndex((c) => c.name === n); return { rows: got.rows, volume: (r) => r[at('volym_m3')], count: (r) => r[at('antal')], words: D.require('analysis/quantity-coverage').lines(got.coverage) }; };
    try {
      const file = await total({ source: 'file' }); assert.equal(file.volume(file.rows[0]), 2.17, 'the file\'s: the wall in its parts');
      const kinds = await total({ source: 'file', groups: ['typ'] }); assert.deepEqual(kinds.rows.filter((r) => kinds.volume(r) !== null).map((r) => [r[0], kinds.volume(r)]), [['IfcBuildingElementPart', 2.17], ['IfcWall', 2.17]], 'a group of its own keeps what it has');
      const all = 0.0192 + 0.0036 + 1.953 * 2 + 2.17 * 2 + 0.20735;
      for (const source of ['mixed', 'geometry']) { const got = await total({ source }); assert.ok(Math.abs(got.volume(got.rows[0]) - all) < 0.002, source + ': ' + got.volume(got.rows[0]) + ' of ' + all); assert.ok(got.count(got.rows[0]) > 20, 'every element is counted by number'); assert.ok(got.words.some((x) => /en gång i varje summa/.test(x)), got.words.join()); }
      const walls = await total({ source: 'geometry', groups: ['typ'] }); assert.ok(Math.abs(walls.volume(walls.rows.find((r) => r[0] === 'IfcWall')) - (1.953 + 2.17 * 2)) < 0.002, 'the walls by themselves are all of them');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok';
  }, 60000);

  test('object parts: a schedule shows the wall and its boards, and sums them once (P-2650)', async (assert) => {
    const schedule = await D.ensure(['draw', 'recipes'], () => D.require('analysis/schedule')); const ds = await D.require('io/import').run(new File([said()], 'delar.ifc'), { format: 'model' }, null, 'Delar');
    const run = (names, more) => schedule.run(ds.id, Object.assign({ format: 'dataspatium-schedule/1', name: 'Delar', applicability: [{ entity: { name: { enumeration: names } } }], columns: [{ Identifier: 'namn', Name: 'Namn', path: 'Name' }, { Identifier: 'klass', Name: 'Klass', path: 'class' }, { Identifier: 'volym', Name: 'Volym', path: 'layer.Volume' }], totals: { volym: 'sum' }, grandTotal: true }, more));
    const last = (got) => got.rows[got.rows.length - 1][2];
    try {
      const both = await run(['IFCWALL', 'IFCBUILDINGELEMENTPART']); const shown = both.rows.map((r) => r[0]); assert.ok(['Vagg dubbel', 'Dubbel Gips', 'Dubbel Mineralull', 'Dubbel Vindskiva'].every((n) => shown.includes(n)), 'each has its row: ' + shown.join());
      const rowsum = both.rows.slice(0, -1).reduce((s, r) => s + (r[2] || 0), 0); assert.ok(rowsum - last(both) > 2.16 && rowsum - last(both) < 2.18, `the wall that is its parts is left out of the total: ${rowsum} and ${last(both)}`);
      const walls = await run(['IFCWALL']); assert.ok(Math.abs(last(walls) - walls.rows.slice(0, -1).reduce((s, r) => s + (r[2] || 0), 0)) < 0.001, 'walls alone are summed as they are');
      const grouped = await run(['IFCWALL', 'IFCBUILDINGELEMENTPART'], { groupBy: ['klass'] }); assert.ok(Math.abs(last(grouped) - last(both)) < 0.001, 'grouped, the same total');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok';
  }, 60000);

  test('object parts: what is marked, and what a cost item covers, has the quantity once (P-2650)', async (assert) => {
    const once = await D.ensure(['ai'], () => D.require('data/counted-once')); const { sums } = D.require('ui/bearbeta/marked-sum'); const covers = new Map([[1, [2, 3]]]);
    assert.deepEqual([[1, 2, 3], [1, 2], [2, 3], [1]].map((ids) => Array.from(once.leftOut(ids, covers))), [[1], [2], [], []], 'the whole where all its parts are there, else the parts');
    const nested = new Map([[1, [2]], [2, [3, 4]]]); assert.deepEqual([[1, 3, 4], [1, 2, 3, 4], [1, 3]].map((ids) => Array.from(once.leftOut(ids, nested)).sort()), [[1], [1, 2], [3]], 'at any depth');
    const row = (id, volym, delar) => ({ id, typ: 'IfcWall', file: { langd: null, area: null, volym, vikt: null, brutto: null }, hal: false, delar });
    assert.equal(Math.round(sums([row(1, 2, [2, 3]), row(2, 1.5), row(3, 0.5)], () => null).volym.sum * 1000), 2000); assert.equal(sums([row(1, 2, [2, 3])], () => null).volym.sum, 2);
    assert.equal(once.argument("('a,(b''',$,'V (1), x',#3,(#4,#5),#6,#7)", 6), '#7');
    return 'ok';
  });

  test('object parts: which wholes are counted in their parts, by the rule alone (P-2644)', async (assert) => {
    const once = await D.ensure(['model'], () => D.require('data/counted-once')); const e = (id, cls, parent, hasParts, volume) => ({ id, cls, parent, hasParts, body: volume !== undefined, volume: volume === undefined ? null : volume });
    const of = (list, options) => { const r = once.countedElsewhere(list, options); return [Array.from(r.inParts), Array.from(r.inWhole)]; };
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
