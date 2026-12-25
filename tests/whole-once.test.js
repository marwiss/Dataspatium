// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
// A whole and its parts are one thing for every reader of the model (P-2637): the clashes, the hole, the requirements and the drawings.
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const parts = D.require('tests/fixtures/object-parts');
  const importOf = (/** @type {string} */ text) => D.require('io/import').run(new File([text], 'delar.ifc'), { format: 'model' }, null, 'Delar');

  const IDS = '<ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>x</title></info><specifications><specification name="s" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCMEMBER</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification></specifications></ids>';
  test('whole-once: the rule for clashes, on numbers', async (assert) => {
    await D.ensure(['kontrollera']); const w = D.require('analysis/clash-wholes');
    // 1 a wall without a body of 2 and 3; 4 a wall with a body and the cladding 5; 6 a truss of the beams 7 and 8; 9 a node of a plate 10 and a bolt 11; 20 a duct.
    const el = (/** @type {number} */ id, /** @type {string} */ cls, /** @type {number|null} */ parent, body = true) => ({ id, cls, parent, body, hasParts: false, volume: null });
    const tree = w.treeOf([el(1, 'IfcWall', null, false), el(2, 'IfcBuildingElementPart', 1), el(3, 'IfcMember', 1), el(4, 'IfcWallStandardCase', null), el(5, 'IfcCovering', 4), el(6, 'IfcElementAssembly', null, false), el(7, 'IfcBeam', 6), el(8, 'IfcMember', 6), el(9, 'IfcElementAssembly', null, false), el(10, 'IfcPlate', 9), el(11, 'IfcMechanicalFastener', 9)]);
    const c = (/** @type {number} */ a, /** @type {number} */ b, depth = 0.01, more = {}) => Object.assign({ am: 0, bm: 0, a, b, depth }, more);
    const run = (/** @type {any[]} */ list, /** @type {any} */ within = () => true) => { const r = w.told(list, [tree], within); return [r.list.map((/** @type {any} */ x) => [x.a, x.b, x.depth]), r.inner, r.folded]; };
    assert.deepEqual(run([c(2, 20), c(20, 3, 0.05)]), [[[20, 1, 0.05]], 0, 1], 'a duct through a wall of parts is one clash with the wall, the deepest');
    assert.deepEqual(run([c(4, 20, 0.02), c(5, 20, 0.03)]), [[[4, 20, 0.03]], 0, 1], 'a wall with a body tells for its cladding');
    assert.deepEqual(run([c(5, 20)]), [[[5, 20, 0.01]], 0, 0], 'the cladding alone is told as itself');
    assert.deepEqual(run([c(7, 20), c(8, 20)]), [[[7, 20, 0.01], [8, 20, 0.01]], 0, 0], 'the beams of a truss are beams');
    assert.deepEqual(run([c(10, 20), c(11, 20)]), [[[9, 20, 0.01]], 0, 1], 'a node of plates and bolts is one');
    assert.deepEqual(run([c(2, 3), c(4, 5), c(10, 11), c(7, 8)]), [[], 4, 0], 'nothing clashes within one whole');
    assert.deepEqual(run([c(7, 8, 0.1, { twin: true }), c(4, 5, 0.1, { twin: true })]), [[[7, 8, 0.1]], 1, 0], 'but one drawn twice is told, unless it is the whole itself');
    assert.deepEqual(run([c(2, 20), c(3, 20)], (/** @type {number} */ _f, /** @type {string} */ _s, /** @type {number} */ id) => id !== 1), [[[2, 20, 0.01], [3, 20, 0.01]], 0, 0], 'a set of boards only keeps each board');
    assert.deepEqual(run([c(2, 5)]), [[[1, 5, 0.01]], 0, 0], 'two walls still clash');
    return 'ok';
  });

  test('whole-once: a duct through four walls, a door, a node and a type with placeholders', async (assert) => {
    await D.ensure(['analysera', 'draw', 'recipes', 'kontrollera', 'dela', 'ai']);
    const ds = await importOf(parts.more()); const id = ds.id; const clash = D.require('analysis/clash');
    try {
      const says = (/** @type {any} */ c) => [c.a.namn, c.b.namn].sort().join(' × '); const both = { a: { datasetId: id }, b: { datasetId: id } };
      const got = await clash.run(Object.assign({ mode: 'intersection' }, both));
      assert.deepEqual([got.clashes.map(says).sort(), got.inner, got.folded], [['Kanal × Vagg delar', 'Kanal × Vagg dubbel', 'Kanal × Vagg skikt', 'Kanal × Vagg skikt med panel'], 5, 6], 'the duct clashes once with each wall, however it is made');
      const near = await clash.run(Object.assign({ mode: 'clearance' }, both)); assert.deepEqual(near.clashes.map(says).filter((/** @type {string} */ x) => !x.startsWith('Kanal')), ['Knut × Pelare'], 'the node stands close to the column, and nothing within a wall or a door is told');
      const boards = await clash.run({ a: { datasetId: id, types: ['IfcBuildingElementPart'] }, b: { datasetId: id, types: ['IfcDuctSegment'] }, mode: 'intersection' });
      assert.ok(boards.clashes.length > 3 && boards.clashes.every((/** @type {any} */ c) => [c.a, c.b].some((x) => x.typ === 'IfcBuildingElementPart')), 'whoever asks for the boards has the boards');
      const wall = got.clashes.find((/** @type {any} */ c) => says(c) === 'Kanal × Vagg delar'); const side = wall.a.namn === 'Vagg delar' ? wall.a : wall.b;
      assert.equal([side.parts.length, side.fids.length, side.guids.length].join(), '17,17,17', 'the wall says what it is made of'); const seen = clash.viewpointOf(wall).components.selection;
      assert.ok(seen.length === 19 && seen.some((/** @type {any} */ x) => x.ifc_guid === side.guid), 'a BCF view shows its parts, and the wall is there');
      const again = await clash.locate([wall].map((c) => Object.assign({}, c, { a: { file: c.a.file, guid: c.a.guid }, b: { file: c.b.file, guid: c.b.guid } })), got); assert.deepEqual([again[0].a.parts, again[0].b.parts], [wall.a.parts, wall.b.parts], 'and one kept from an earlier run too');
      const holes = D.require('analysis/void-provisions');
      for (const c of got.clashes) { const m = await holes.measure(got, c); assert.deepEqual([m.through.namn, m.opening.width, m.opening.height, m.opening.depth], ['Kanal', 0.4, 0.3, m.host.namn === 'Vagg skikt med panel' ? 0.239 : 0.217], `the hole in ${m.host.namn} goes through the whole wall`); }
      const remedy = D.require('analysis/clash-remedy'); const moves = await remedy.propose(got, wall, { moves: 'a' }); assert.deepEqual([moves.mover.namn, moves.host.namn, moves.moves.length > 0], ['Kanal', 'Vagg delar', true], 'and what can be done is told of the wall');
      const count = async () => { const r = (await (await datasets.ensureOpen(id)).engine.exec("select count(*) from data where typ = 'IfcMember'"))[0].values[0][0]; return Number(r); };
      const file = await D.require('data/model').original(id); const checked = await D.require('data/ids-check').run(file.bytes, IDS); assert.deepEqual([checked.summary.specs[0].applicable, await count()], [9, 9], 'nothing is asked of a part of a type, which stands nowhere in the building');
      const gaps = (await D.require('docgen/model-description').context(id)).luckor.rader.map((/** @type {any} */ x) => x.text).find((/** @type {string} */ x) => /material/.test(x)); assert.ok(/: 10\.$/.test(gaps), 'the wall whose parts have their materials lacks none: ' + gaps);
      // The wall with a body and the boards that fill it: hatched once, by its boards.
      const marks = D.require('viz/sheet-wholes'); const wholes = await marks.read(id); assert.equal(wholes.size, 2, 'the two walls that have a body and parts');
      const [filled, clad] = Array.from(wholes).sort((x, y) => y[1].length - x[1].length); const cuts = [filled[0], ...filled[1], clad[0], ...clad[1]].map((x) => ({ id: x, segments: [x], told: false }));
      marks.mark(cuts, wholes, (/** @type {number[]} */ s) => (s[0] === filled[0] || s[0] === clad[0] ? 1 : clad[1].includes(s[0]) ? 0.1 : 0.32)); assert.deepEqual(cuts.filter((x) => x.told).map((x) => x.id), [filled[0]], 'the wall its boards fill gives up its hatching, the clad one keeps it');
      const d = await D.require('viz/model-sheets').sheetsOf(await datasets.get(id), { drawings: [{ id: 'p', kind: 'plan', storey: 'Plan 1' }] }); assert.equal(d.sheets[0].facts.walls.length, 3, 'and is measured once');
    } finally { await datasets.remove(id, { quiet: true }); }
    return 'ok';
  }, 240000);

  // The same requirement through ifctester in the app's Python (?python=1): the two ways ask of the same elements.
  if (/[?&]python=1/.test(location.search)) test('whole-once: ifctester in Python asks nothing of a part of a type either', async (assert) => {
    const bridge = D.require('data/python-bridge').bridge; const ds = await importOf(parts.text());
    try {
      await bridge.start(); await bridge.writeFile('/data/ids/delar.ids', new TextEncoder().encode(IDS));
      const r = await bridge.ifcTool(ds.id, 'ids', { ids: '/data/ids/delar.ids' }); assert.equal(r.summary.specs[0].applicable, 9);
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok';
  }, 900000);
})();
