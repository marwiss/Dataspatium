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
    const run = (/** @type {any[]} */ list, /** @type {any} */ within = () => true) => { const r = w.told(list, [tree], within); return [r.list.map((/** @type {any} */ x) => [x.a, x.b, x.depth]), r.inWhole, r.folded]; };
    assert.deepEqual(run([c(2, 20), c(20, 3, 0.05)]), [[[1, 20, 0.05]], 0, 1], 'a duct through a wall of parts is one clash with the wall, the deepest');
    assert.deepEqual(run([c(4, 20, 0.02), c(5, 20, 0.03)]), [[[4, 20, 0.02]], 1, 0], 'a wall with a body tells for its cladding, with its own depth');
    assert.deepEqual(run([c(5, 20)]), [[[5, 20, 0.01]], 0, 0], 'the cladding alone is told as itself');
    assert.deepEqual(run([c(7, 20), c(8, 20)]), [[[6, 20, 0.01]], 0, 1], 'a truss without a body is told as the truss');
    assert.deepEqual(run([c(10, 20), c(11, 20)]), [[[9, 20, 0.01]], 0, 1], 'and a node of plates and bolts as the node');
    assert.deepEqual(run([c(2, 3), c(7, 8)]), [[[2, 3, 0.01], [7, 8, 0.01]], 0, 0], 'two parts of one whole are told on the parts, never made one');
    assert.deepEqual([w.told([c(2, 3, 0, { kind: 'clearance', distance: 0 })], [tree])].map((r) => [r.list.length, r.inner]), [[0, 1]], 'that they lie near each other is how it is built');
    const made = w.told([c(10, 11), c(11, 10)], [tree]); assert.deepEqual([made.list.length, made.inner], [0, 2], 'a bolt goes through what it joins, whichever is first'); assert.equal(w.told([c(11, 11.5, 0.01, { twin: true })], [w.treeOf([el(9, 'IfcElementAssembly', null, false), el(11, 'IfcMechanicalFastener', 9), el(11.5, 'IfcMechanicalFastener', 9)])]).list.length, 1, 'but one drawn twice is told');
    assert.deepEqual(run([c(11, 7)]), [[[9, 6, 0.01]], 0, 0], 'and a bolt against another whole is a clash as before');
    assert.deepEqual(run([c(4, 5), c(5, 4, 0.1, { twin: true })]), [[], 2, 0], 'a whole is no clash with a part of itself');
    assert.deepEqual(run([c(2, 20), c(3, 20)], (/** @type {number} */ _f, /** @type {string} */ _s, /** @type {number} */ id) => id !== 1), [[[2, 20, 0.01], [3, 20, 0.01]], 0, 0], 'a set of boards only keeps each board');
    assert.deepEqual(run([c(2, 3)], (/** @type {number} */ _f, /** @type {string} */ _s, /** @type {number} */ id) => id === 1), [[], 0, 0], 'who asks for walls against walls is told nothing of one wall\'s own boards');
    assert.deepEqual(run([c(2, 5)]), [[[1, 5, 0.01]], 0, 0], 'two walls still clash');
    return 'ok';
  });

  test('whole-once: a slab of a roof, a stair or a ramp without a body is a part of it, on numbers', async (assert) => {
    await D.ensure(['kontrollera']); const w = D.require('analysis/clash-wholes');
    // 1 a roof of the slabs 2 and 3 (3 of the layer 4) and the covering 5; 20 a duct.
    const el = (/** @type {number} */ id, /** @type {string} */ cls, /** @type {number|null} */ parent, body = true) => ({ id, cls, parent, body, hasParts: false, volume: null });
    const c = (/** @type {number} */ a, /** @type {number} */ b, depth = 0.01, more = {}) => Object.assign({ am: 0, bm: 0, a, b, depth }, more); const pairs = (/** @type {any} */ r) => r.list.map((/** @type {any} */ x) => [x.a, x.b, x.depth]);
    const make = (/** @type {string} */ cls, body = false) => w.treeOf([el(1, cls, null, body), el(2, 'IfcSlabStandardCase', 1), el(3, 'IfcSlab', 1, false), el(4, 'IfcBuildingElementPart', 3), el(5, 'IfcCovering', 1)]);
    for (const cls of ['IfcRoof', 'IfcStair', 'IfcRamp']) {
      const tree = make(cls); const r = w.told([c(2, 20), c(20, 4, 0.05)], [tree]); assert.deepEqual([pairs(r), r.list[0].ap, w.partsOf(tree, 1), w.homeOf(tree, 4)], [[[1, 20, 0.05]], [2, 4], [2, 3, 4, 5], 1], cls);
      const own = make(cls, true); assert.deepEqual([pairs(w.told([c(2, 20), c(4, 20)], [own])), w.partsOf(own, 1), w.homeOf(own, 4)], [[[2, 20, 0.01], [3, 20, 0.01]], [5], 3], cls + ' with a body');
      assert.deepEqual([w.slabHit(tree, 1, [2]), w.slabHit(tree, 1, [4]), w.slabHit(tree, 1, [2, 4]), w.slabHit(tree, 1, [5]), w.slabHit(tree, 1, []), w.slabHit(own, 1, [2])], [2, 3, null, null, null, null], 'the slab a hole is made in');
    }
    for (const cls of ['IfcElementAssembly', 'IfcWall', 'IfcSlab']) { const tree = make(cls); assert.deepEqual([w.partsOf(tree, 1), pairs(w.told([c(2, 20), c(5, 20)], [tree]))], [[5], [[2, 20, 0.01], [1, 20, 0.01]]], cls + ' has no slab for a part'); }
    const roof = [make('IfcRoof')]; const only = (/** @type {number[]} */ ...ids) => (/** @type {number} */ _f, /** @type {string} */ _s, /** @type {number} */ id) => ids.includes(id);
    assert.deepEqual(pairs(w.told([c(2, 20), c(4, 20)], roof, only(2, 3, 20))), [[2, 20, 0.01], [3, 20, 0.01]], 'who asks for slabs has each slab');
    const two = w.told([c(4, 2, 0.02)], roof, only(2, 3)); assert.deepEqual([pairs(two), two.list[0].ap], [[[3, 2, 0.02]], [4]], 'two slabs of one roof, one of them of layers');
    assert.deepEqual([pairs(w.told([c(4, 2)], roof, only(1))), pairs(w.told([c(4, 2)], roof, only(1, 2)))], [[], []], 'and not unless both were asked for');
    assert.deepEqual([w.told([c(2, 4, 0, { kind: 'clearance', distance: 0 })], roof)].map((r) => [r.list.length, r.inner]), [[0, 1]], 'that they lie near each other is how the roof is built');
    return 'ok';
  });

  test('whole-once: the hole for a pipe through a roof of slabs is made in the slab, and a roof with only a box is without a body', async (assert) => {
    await D.ensure(['kontrollera', 'dela']); const clash = D.require('analysis/clash'); const m = D.require('tests/fixtures/small-ifc').start({ name: 'takhal.ifc' }); const guid = m.G();
    const ctx = Number(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text())[1]); const box = m.add(`IFCBOUNDINGBOX(#${m.add('IFCCARTESIANPOINT((-4.,-2.,0.))')},8.,4.,0.2)`);
    const roof = m.add(`IFCROOF('${m.G()}',$,'Tak',$,$,#${m.place(0, 0, 2)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Box','BoundingBox',(#${box}))`)}))`)},$,.FLAT_ROOF.)`);
    m.aggregate(roof, [m.add(`IFCSLAB('${guid}',$,'Takplatta',$,$,#${m.place(0, 0, 2)},#${m.box(4, 4, 0.2)},$,.ROOF.)`), m.add(`IFCSLAB('${m.G()}',$,'Andra',$,$,#${m.place(5, 0, 2)},#${m.box(4, 4, 0.2)},$,.ROOF.)`)]);
    const pipe = m.add(`IFCPIPESEGMENT('${m.G()}',$,'Ror',$,$,#${m.place(0, 0, 1)},#${m.box(0.1, 0.1, 2)},$,.RIGIDSEGMENT.)`); m.contain(m.storeys[0], [roof, pipe]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Takhal');
    try {
      const got = await clash.run({ a: { datasetId: ds.id, types: ['IfcRoof'] }, b: { datasetId: ds.id, types: ['IfcPipeSegment'] }, mode: 'intersection' }); assert.deepEqual(got.clashes.map((/** @type {any} */ c) => [c.a.namn, c.a.hits, c.b.namn]), [['Tak', [guid], 'Ror']]);
      const remedy = D.require('analysis/clash-remedy'); const p = await remedy.propose(got, got.clashes[0], { moves: 'b' }); assert.deepEqual([p.mover.namn, p.host && p.host.namn, !!p.opening], ['Ror', 'Takplatta', true]);
      const steps = await remedy.holeOf(got, p.host, p.opening); assert.deepEqual(steps.map((/** @type {any} */ x) => [x.tool, x.args.slab_id]), [['create_slab_opening', guid]]);
      const hole = await D.require('analysis/void-provisions').measure(got, got.clashes[0]); assert.deepEqual([hole.host.namn, hole.through.namn], ['Takplatta', 'Ror']);
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok';
  }, 60000);

  test('whole-once: a stair hit in its landing, in a structural model: whose it is, the hole, the approvals given before and what is kept', async (assert) => {
    await D.ensure(['analysera', 'draw', 'recipes', 'kontrollera', 'dela']); const clash = D.require('analysis/clash'); const review = D.require('analysis/clash-review'); const store = D.require('data/clash-store'); const voids = D.require('analysis/void-provisions'); const triage = D.require('analysis/clash-triage');
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'trapphus.ifc' }); const guid = /** @type {Record<string, string>} */ ({});
    const put = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {number[]|null} */ size, tail = ',$,.NOTDEFINED.') => m.add(`${cls}('${(guid[name] = m.G())}',$,'${name}',$,$,#${m.place(...at)},${size ? '#' + m.box(...size) : '$'}${tail})`);
    // A stair of a flight and two landings, a pipe through one of them and a duct through both; and a roof of two slabs with a pipe through each.
    const stair = put('IFCSTAIR', 'Trappa', [0, 0, 0], null); m.aggregate(stair, [put('IFCSTAIRFLIGHT', 'Lopp', [-4, 0, 0], [2, 1, 1], ',$,$,$,$,$,.NOTDEFINED.'), put('IFCSLAB', 'Vilplan 1', [0, 0, 1], [2, 2, 0.2]), put('IFCSLAB', 'Vilplan 2', [0, 0, 2.5], [2, 2, 0.2])]);
    const roof = put('IFCROOF', 'Tak', [10, 0, 0], null); m.aggregate(roof, [put('IFCSLAB', 'Takplatta 1', [10, 0, 5], [2, 2, 0.2]), put('IFCSLAB', 'Takplatta 2', [12.5, 0, 5], [2, 2, 0.2])]);
    m.contain(m.storeys[0], [stair, roof, put('IFCPIPESEGMENT', 'Ror', [0.5, 0.5, 0.5], [0.1, 0.1, 1]), put('IFCDUCTSEGMENT', 'Kanal', [-0.5, 0, 0.5], [0.2, 0.2, 3]), put('IFCDUCTSEGMENT', 'Takkanal', [11.25, 0, 5.05], [4, 0.1, 0.1])]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'K-20-V-001'); const id = ds.id;
    try {
      const run = await clash.run({ mode: 'intersection', a: { datasetId: id, types: ['IfcStair', 'IfcRoof'] }, b: { datasetId: id, types: ['IfcPipeSegment', 'IfcDuctSegment'] } }); const of = (/** @type {string} */ x) => run.clashes.find((/** @type {any} */ c) => c.b.namn === x);
      assert.deepEqual(run.clashes.map((/** @type {any} */ c) => [c.a.namn, c.b.namn, c.a.hits.length, !!c.a.slab].join(' ')).sort(), ['Tak Takkanal 2 false', 'Trappa Kanal 2 false', 'Trappa Ror 1 true']);
      assert.deepEqual([!!voids.sidesOf(of('Ror')), !!voids.sidesOf(of('Kanal')), !!voids.sidesOf(of('Takkanal'))], [true, false, true], 'a hole is offered in the one landing, and in a roof as before'); const hole = await voids.measure(run, of('Ror')); assert.deepEqual([hole.host.namn, hole.through.namn], ['Vilplan 1', 'Ror']);
      const whose = (/** @type {string} */ name) => triage.triage(run, { names: { [id]: name } }).map((/** @type {any} */ x) => x.a); assert.deepEqual([whose('K-20-V-001'), whose('A-40-V-001')], [['str', 'str', 'str'], ['arc', 'arc', 'arc']], 'the slabs say whose the stair and the roof are');
      assert.deepEqual(clash.tableOf(run, { names: { [id]: 'K-20-V-001' } }).rows.map((/** @type {any[]} */ r) => r[clash.COLUMNS.findIndex((/** @type {any} */ c) => c.name === 'disciplin_a')]), ['str', 'str', 'str'], 'and so does the table');
      // Who answers: the whole's own, else the one all the parts hit have, else the model's.
      const plan = (/** @type {string} */ name) => Number(new RegExp(`#(\\d+)=IFC\\w+\\('[^']*',\\$,'${name}'`).exec(m.text())[1]); const group = (/** @type {string} */ name, /** @type {number[]} */ ids) => ({ kind: 'party', name, ids }); const namer = D.require('data/model-parties').namer;
      const party = (/** @type {any[]} */ groups) => { const p = namer([{ id, model: { groups } }]); return p(id, roof, of('Takkanal').a.hitParts.map((/** @type {any} */ x) => x.id)); };
      assert.deepEqual([party([group('K AB', [plan('Takplatta 1'), plan('Takplatta 2')])]), party([group('K AB', [plan('Takplatta 1')])]), party([group('K AB', [plan('Takplatta 1'), plan('Takplatta 2')]), group('A AB', [roof])])], ['K AB', '', 'A AB']);
      // What was approved of the slabs before the roof was told for them stands when it was both, and is taken back with the roof.
      const c = of('Takkanal'); const rows = [{ key: clash.keyOf(c), clash: c }]; const value = store.valueOf(c, false); const key = (/** @type {string} */ x) => 'clash/hard/' + [guid[x], guid.Takkanal].sort().join('/'); const give = (/** @type {string} */ x) => store.approve(id, [{ key: key(x), value }], true, { who: 'Provaren', why: 'Hålet är ritat' });
      await give('Takplatta 1'); let work = await review.record(id, run); assert.deepEqual([work.approved.has(rows[0].key), work.changed.get(rows[0].key).parts], [false, 1], 'one slab is not approved');
      await give('Takplatta 2'); work = await review.record(id, run); assert.deepEqual([work.approved.get(rows[0].key).parts, work.approved.get(rows[0].key).why], [2, 'Hålet är ritat'], 'and now both are, so the roof is');
      await review.approve(id, rows, false); assert.equal((await store.approvals(id)).size, 0, 'taken back for the roof, nothing of the slabs comes back');
      // The next run finds nothing: what is solved has the parts it was hit in, found again by GlobalId, so it is sorted as it was; a run kept before the parts were is as before.
      const cleared = Object.assign({}, run, { clashes: [] }); const names = { [id]: 'K-20-V-001' }; const ask = namer([{ id, model: { groups: [group('K AB', [plan('Takplatta 1'), plan('Takplatta 2')])] } }]); const { engine } = await datasets.ensureOpen(id);
      const shown = async (/** @type {any[]} */ list) => (await review.analyse(await clash.locate(list, run), { names, party: ask, state: 'resolved' })).rows.map((/** @type {any} */ r) => [r.clash.b.namn, r.sort.a, r.parties[0]].join(' ')).sort();
      const current = (await review.analyse(run.clashes, { names, party: ask })).rows.map((/** @type {any} */ r) => [r.clash.b.namn, r.sort.a, r.parties[0]].join(' ')).sort(); assert.deepEqual(current, ['Kanal str ', 'Ror str ', 'Takkanal str K AB']);
      const check = (await store.checks(id))[0]; const last = await store.last(id, check); const roofed = Array.from(last.clashes.values()).find((/** @type {any} */ x) => x.b.namn === 'Takkanal'); assert.deepEqual([roofed.a.hitParts.map((/** @type {any} */ p) => [p.guid, p.typ, p.namn].join(' ')).sort(), roofed.b.hitParts], [['Takplatta 1', 'Takplatta 2'].map((x) => [guid[x], 'IfcSlab', x].join(' ')), undefined]);
      const bytes = await datasets.exportBytes(id); const solved = (await review.record(id, cleared)).resolved; assert.equal(solved.length, 3); assert.deepEqual(await shown(solved), current, 'solved, and sorted as in the list'); assert.equal((await engine.exec('select count(*) from _clash_parts'))[0].values[0][0], 0, 'and nothing of them is kept');
      const old = await datasets.importBytes(bytes, { name: 'Äldre' }); try { const handle = await datasets.ensureOpen(old.id); await handle.engine.run('drop table _clash_parts'); const before = await store.last(old.id, check); assert.deepEqual([before.clashes.size, Array.from(before.clashes.values()).some((/** @type {any} */ x) => x.a.hitParts || x.b.hitParts), triage.triage({ clashes: Array.from(before.clashes.values()) }, {}).map((/** @type {any} */ x) => x.a)], [3, false, ['arc', 'arc', 'arc']], 'an older run is read as it was'); await review.record(old.id, run); assert.ok((await handle.engine.exec('select count(*) from _clash_parts'))[0].values[0][0] === 5, 'and the next has them'); } finally { await datasets.remove(old.id, { quiet: true }); }
    } finally { await datasets.remove(id, { quiet: true }); }
    return 'ok';
  }, 90000);

  test('whole-once: the points agreed with the server, on numbers', async (assert) => {
    await D.ensure(['kontrollera']); const w = D.require('analysis/clash-wholes');
    // Walls 1 (2 a stud, 3 a board, 4 a door with the leaf 5) and 11 (12, 13) without bodies; 21 (22) and 31 (32) with; 6 a frame in wall 1 of the stud 7; 8 a finish on wall 1; 41 a truss of 42 with its bolt 43; 20 a duct.
    const el = (/** @type {number} */ id, /** @type {string} */ cls, /** @type {number|null} */ parent, body = true) => ({ id, cls, parent, body, hasParts: false, volume: null });
    const make = () => w.treeOf([el(1, 'IfcWall', null, false), el(2, 'IfcMember', 1), el(3, 'IfcBuildingElementPart', 1), el(4, 'IfcDoor', 1, false), el(5, 'IfcPlate', 4), el(6, 'IfcElementAssembly', 1, false), el(7, 'IfcMember', 6), el(8, 'IfcCovering', null),
      el(11, 'IfcWall', null, false), el(12, 'IfcMember', 11), el(13, 'IfcBuildingElementPart', 11), el(21, 'IfcWall', null), el(22, 'IfcMember', 21), el(31, 'IfcWall', null), el(32, 'IfcBuildingElementPart', 31), el(41, 'IfcElementAssembly', null, false), el(42, 'IfcBeam', 41), el(43, 'IfcMechanicalFastener', 42)]);
    const tree = make(); tree.covers.set(8, new Set([1]));
    const c = (/** @type {number} */ a, /** @type {number} */ b, depth = 0.01, more = {}) => Object.assign({ am: 0, bm: 0, a, b, depth }, more); const told = (/** @type {any[]} */ ...list) => w.told(list, [tree]); const pairs = (/** @type {any} */ r) => r.list.map((/** @type {any} */ x) => [x.a, x.b, x.depth]);
    let r = told(c(2, 13, 0.01), c(12, 3, 0.04)); assert.deepEqual([pairs(r), r.list[0].ap, r.list[0].bp], [[[1, 11, 0.04]], [2, 3], [13, 12]], '1: a stud against a board is wall against wall, whichever way it was found');
    r = told(c(21, 31, 0.02), c(22, 31, 0.05), c(21, 32, 0.05), c(32, 22, 0.05)); assert.deepEqual([pairs(r), r.inWhole, r.list[0].leftOut, r.list[0].ap], [[[21, 31, 0.02]], 3, 3, undefined], '1, 6: of two walls with bodies only their own is kept, and says how many were left out');
    r = told(c(7, 20), c(5, 20), c(2, 20)); assert.deepEqual([pairs(r), r.list[0].ap, r.list[1].ap], [[[1, 20, 0.01], [4, 20, 0.01]], [7, 2], [5]], '2: a part belongs to the nearest wall over it, and what lies under a door to the door');
    r = told(c(2, 5)); assert.deepEqual(pairs(r), [[1, 4, 0.01]], '2: a stud in the opening is the wall against its door');
    r = told(c(2, 8), c(8, 3)); assert.deepEqual([pairs(r), r.own], [[], 2], '3: a wall and its own covering are no clash'); assert.deepEqual(pairs(told(c(12, 8))), [[11, 8, 0.01]], '3: another wall and it are');
    const twin = { twin: true }; assert.equal(told(c(2, 12, 0.01, twin), c(3, 20)).list[0].twin, false, '4: one shared stud makes no wall drawn twice');
    const two = w.treeOf([el(1, 'IfcWall', null, false), el(2, 'IfcMember', 1), el(3, 'IfcMember', 1), el(11, 'IfcWall', null, false), el(12, 'IfcMember', 11), el(13, 'IfcMember', 11)]);
    assert.equal(w.told([c(2, 12, 0.01, twin), c(3, 13, 0.01, twin)], [two]).list[0].twin, true, '4: every part of both has its twin');
    r = told(c(20, 22)); assert.deepEqual([r.list[0].ap, r.list[0].bp, r.list[0].leftOut], [undefined, undefined, undefined], '6: a clash nothing was made one in has no parts');
    // The whole of any depth, a space clash beside a hard one, a touch of what already clashes, and the same numbers in another file.
    r = told(c(41, 43), c(42, 43)); assert.deepEqual([pairs(r), r.inWhole], [[], 2], 'a whole and a part of its part');
    assert.equal(told(c(2, 20), c(3, 20, 0.01, { kind: 'space' })).list.length, 2, 'space clashes are for themselves');
    const touch = w.told([Object.assign(c(3, 20), { area: 1 })], [tree], undefined, [c(1, 20)]); assert.deepEqual([touch.list.length, touch.inWhole], [0, 1], 'a wall that clashes does not touch too');
    const across = w.told([{ am: 0, bm: 1, a: 2, b: 3, depth: 0.01 }], [tree, make()]); assert.deepEqual(pairs(across), [[1, 1, 0.01]], 'the wall of one file against that of another');
    return 'ok';
  });

  test('whole-once: the server\'s answer says which parts were hit and how many were left out', async (assert) => {
    await D.ensure(['kontrollera']); const clash = D.require('analysis/clash');
    // As Dataregium writes it (opencde/ifcgraph/clash.py): `parts` only where parts were made one, `parts_left_out` on every clash and summed.
    const e = (/** @type {number} */ id, /** @type {string} */ guid, /** @type {string} */ type) => ({ id, guid, type, name: guid, storey: '', document_id: 'd', version_index: 1 });
    const c = (/** @type {any} */ a, /** @type {any} */ more) => Object.assign({ a, b: e(20, 'kanal', 'IfcDuctSegment'), kind: 'intersection', depth: 0.05, distance: 0, point: [0, 0, 0], extent: null }, more); const models = [{ datasetId: 'x', documentId: 'd', versionIndex: 1 }];
    const report = { id: 'r', request: { mode: 'intersection' }, truncated: false, count: 2, parts_left_out: 3, clashes: [
      c(e(1, 'vagg', 'IfcWall'), { parts_left_out: 0, parts: [{ side: 'a', global_id: 'regel', class: 'IfcMember', name: 'Regel' }, { side: 'a', global_id: 'skiva', class: 'IfcBuildingElementPart', name: null }] }), c(e(4, 'vagg2', 'IfcWall'), { parts_left_out: 3 })] };
    const r = clash.fromServer(report, models); const [one, two] = r.clashes;
    assert.deepEqual([r.inWhole, one.a.guids, one.b.guids, one.leftOut, two.a.guids, two.leftOut], [3, ['regel', 'skiva'], undefined, 0, undefined, 3]);
    assert.ok(clash.viewpointOf(one).components.selection.some((/** @type {any} */ x) => x.ifc_guid === 'skiva'), 'a BCF view shows the parts');
    const old = clash.fromServer({ id: 'r', request: {}, parts_left_out: null, clashes: [c(e(1, 'vagg', 'IfcWall'), {})] }, models);
    assert.deepEqual([old.inWhole, old.clashes[0].leftOut, old.clashes[0].a.guids], [0, 0, undefined], 'a report from before the rule is read as it was');
    return 'ok';
  });

  test('whole-once: who names the wall, the slab or the door has its parts too, and a part of a type is counted in no set', async (assert) => {
    await D.ensure(['kontrollera']); const clash = D.require('analysis/clash'); const m = D.require('tests/fixtures/small-ifc').start({ name: 'namngivna.ifc' });
    const put = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {number[]|null} */ size, tail = ',$,.NOTDEFINED.') => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place(...at)},${size ? '#' + m.box(...size) : '$'}${tail})`);
    // Three wholes without a body, each with one part, and a duct through all three; and a type with a part of its own, which stands nowhere.
    const top = [put('IFCWALL', 'Vagg', [0, 0, 0], null), put('IFCSLAB', 'Platta', [2, 0, 0], null), put('IFCDOOR', 'Dorr', [4, 0, 0], null, ',$,$,$,.DOOR.,.NOTDEFINED.,$')];
    top.forEach((id, i) => m.aggregate(id, [put('IFCPLATE', 'Del ' + i, [i * 2, 0, 0], [0.2, 2, 2])])); const duct = put('IFCDUCTSEGMENT', 'Kanal', [2, 0, 0.5], [6, 0.3, 0.3]);
    const type = m.add(`IFCDOORTYPE('${m.G()}',$,'Dorrtyp',$,$,$,$,$,$,.DOOR.,.NOTDEFINED.,$,$)`); m.aggregate(type, [put('IFCPLATE', 'Platshallare', [0, 0, 0], null)]); m.contain(m.storeys[0], top.concat(duct));
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Namngivna');
    try {
      const sizes = /** @type {number[]} */ ([]); const run = async (/** @type {string[]|null} */ types) => { const r = await clash.run({ a: { datasetId: ds.id, types }, b: { datasetId: ds.id, types: ['IfcDuctSegment'] }, mode: 'intersection', tolerance: 0.002 }); sizes.push(r.setA); return [r.clashes.map((/** @type {any} */ c) => [c.a.namn, c.b.namn].find((x) => x !== 'Kanal')).sort(), r.missing, r.parted]; };
      for (const [cls, name] of [['IfcWall', 'Vagg'], ['IfcSlab', 'Platta'], ['IfcDoor', 'Dorr']]) assert.deepEqual(await run([cls]), [[name], 0, 0], cls + ' is met by its parts, and told as itself');
      assert.deepEqual(await run(['IfcPlate']), [['Del 0', 'Del 1', 'Del 2'], 0, 0], 'who names the parts has the parts'); assert.deepEqual(await run(null), [['Dorr', 'Platta', 'Vagg'], 0, 0], 'everything');
      assert.deepEqual(sizes, [1, 1, 1, 3, 7], 'a whole without a body is one of the set, and its parts only when they are asked for');
      const plates = await clash.run({ a: { datasetId: ds.id, types: ['IfcPlate'] }, b: { datasetId: ds.id, types: ['IfcPlate'] }, mode: 'intersection' }); assert.deepEqual([plates.setA, plates.setB, plates.missing], [3, 3, 0], 'the plate of the type is in no set, and not said to lack a shape');
      assert.equal((await clash.idsOf(ds.id, ['IfcPlate'])).length, 3); return 'ok';
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 60000);

  test('whole-once: a duct through four walls, a door, a node and a type with placeholders', async (assert) => {
    await D.ensure(['analysera', 'draw', 'recipes', 'kontrollera', 'dela', 'ai']);
    const ds = await importOf(parts.more()); const id = ds.id; const clash = D.require('analysis/clash');
    try {
      const says = (/** @type {any} */ c) => [c.a.namn, c.b.namn].sort().join(' × '); const both = { a: { datasetId: id }, b: { datasetId: id } };
      const got = await clash.run(Object.assign({ mode: 'intersection' }, both));
      assert.deepEqual([got.clashes.map(says).sort(), got.inWhole >= 1, got.folded >= 1], [['Kanal × Vagg delar', 'Kanal × Vagg dubbel', 'Kanal × Vagg skikt', 'Kanal × Vagg skikt med panel'], true, true], 'the duct clashes once with each wall, however it is made, and the node\'s own bolts with nothing');
      const near = await clash.run(Object.assign({ mode: 'clearance' }, both)); assert.deepEqual(near.clashes.map(says).filter((/** @type {string} */ x) => !x.startsWith('Kanal')), ['Knut × Pelare'], 'the node stands close to the column, and that parts of a wall or a door lie near each other is not told');
      const boards = await clash.run({ a: { datasetId: id, types: ['IfcBuildingElementPart'] }, b: { datasetId: id, types: ['IfcDuctSegment'] }, mode: 'intersection' });
      assert.ok(boards.clashes.length > 3 && boards.clashes.every((/** @type {any} */ c) => [c.a, c.b].some((x) => x.typ === 'IfcBuildingElementPart')), 'whoever asks for the boards has the boards');
      const wall = got.clashes.find((/** @type {any} */ c) => says(c) === 'Kanal × Vagg delar'); const side = wall.a.namn === 'Vagg delar' ? wall.a : wall.b;
      assert.equal([side.made.length, side.fids.length, side.guids.length].join(), '17,17,17', 'the wall says what it is made of'); const seen = clash.viewpointOf(wall).components.selection;
      assert.ok(seen.length === 19 && seen.some((/** @type {any} */ x) => x.ifc_guid === side.guid), 'a BCF view shows its parts, and the wall is there');
      const again = await clash.locate([wall].map((c) => Object.assign({}, c, { a: { file: c.a.file, guid: c.a.guid }, b: { file: c.b.file, guid: c.b.guid } })), got); assert.deepEqual([again[0].a.made, again[0].b.made], [wall.a.made, wall.b.made], 'and one kept from an earlier run too');
      const holes = D.require('analysis/void-provisions');
      for (const c of got.clashes.filter((/** @type {any} */ x) => says(x).startsWith('Kanal'))) { const m = await holes.measure(got, c); assert.deepEqual([m.through.namn, m.opening.width, m.opening.height, m.opening.depth], ['Kanal', 0.4, 0.3, m.host.namn === 'Vagg skikt med panel' ? 0.239 : 0.217], `the hole in ${m.host.namn} goes through the whole wall`); }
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
