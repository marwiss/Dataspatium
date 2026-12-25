// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of a storey's plan as a plan drawing (viz/plan-marks and viz/ol-storey, G6, G13 and G27): walls cut at their openings, doors, windows, roofs and rooms' texts. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => new Promise((resolve, reject) => D.ensure(['bearbeta', 'ai'], resolve).catch(reject));
  const round = (v) => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 + 0 : x));
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  const PLAN = () => ({ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, grids: [], dimensions: [], unread: {},
    axes: [{ id: 1, type: 'IfcWall', pts: [[0, 0], [8, 0]] }, { id: 2, type: 'IfcWall', pts: [[8, 0], [8, 6]] }],
    outlines: [{ id: 1, type: 'IfcWall', rings: [box(-0.1, -0.1, 8.1, 0.1)] }, { id: 2, type: 'IfcWall', rings: [box(7.9, 0.1, 8.1, 6)] }, { id: 20, type: 'IfcDoor', rings: [box(1, 0.05, 1.9, 0.1)] },
      { id: 30, type: 'IfcSpace', name: '1', called: 'Kök', rings: [box(0.1, 0.1, 7.9, 5.9)] }, { id: 40, type: 'IfcSlab', whole: 41, over: true, rings: [box(-0.4, -0.4, 8.4, 6.4)] }],
    voids: [{ id: 21, wall: 1, low: 0, high: 2.1, ring: box(1, -0.12, 1.9, 0.12) }, { id: 23, wall: 1, low: 0.9, high: 2.1, ring: box(4, -0.12, 5.2, 0.12) }, { id: 25, wall: 1, low: 1.6, high: 2.1, ring: box(6, -0.12, 7, 0.12) }],
    fills: [{ id: 20, type: 'IfcDoor', wall: 1, void: 21, width: 0.9, operation: 'SINGLE_SWING_LEFT', origin: [1, 0.05], angle: 0 }, { id: 22, type: 'IfcWindow', wall: 1, void: 23, width: 1.2, operation: null, origin: [4, 0.05], angle: 0 }] });

  test('plan marks: a wall is cut where the plan cuts its openings, a door has its leaf and swing, a window its faces and pane', async (assert) => {
    await ready();
    const marks = D.require('viz/plan-marks'); const p = PLAN();
    const got = marks.wallOf(p.axes[0], p.outlines[0].rings[0], p.voids);
    assert.deepEqual(got.rings.map((r) => round([Math.min(...r.map((q) => q[0])), Math.max(...r.map((q) => q[0]))])), [[-0.1, 1], [1.9, 4], [5.2, 8.1]], 'a window over the cut leaves the wall whole');
    const door = marks.symbolOf(p.fills[0], { rings: p.outlines[2].rings });
    assert.deepEqual(round([door.lines[0], door.lines[1][0], door.lines[1][16], door.unsure]), [[[1, 0.1], [1, 1]], [1, 1], [1.9, 0.1], false], 'hung on the left, opening from the face');
    const swept = marks.swingsOf(door.lines); assert.deepEqual([swept.length, round(swept[0].ring[0]), round(swept[0].area)], [1, [1, 0.1], round(0.81 * Math.PI / 4)], 'the floor it sweeps, from its hinge');
    assert.equal(marks.swingsOf([[[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]).length, 0, 'a line and a square sweep none');
    assert.equal(marks.symbolOf(Object.assign({}, p.fills[0], { operation: null })).unsure, true, 'a door that does not say how it opens');
    assert.deepEqual(round(marks.symbolOf(p.fills[1], { axis: p.axes[0], ring: p.outlines[0].rings[0], voids: p.voids }).lines), [[[4, -0.1], [5.2, -0.1]], [[4, 0], [5.2, 0]], [[4, 0.1], [5.2, 0.1]]]);
    // A bent wall is not cut: its openings are drawn over it.
    assert.equal(marks.wallOf({ pts: [[0, 0], [4, 1], [8, 0]], bent: true }, p.outlines[0].rings[0], p.voids).holes.length, 2);
  }, 30000);

  test('plan marks: an opening of the change set lies as the core will make it, by its side and its type', async (assert) => {
    await ready();
    const { openingOf } = D.require('viz/plan-marks'); const wall = { pts: [[8, 6], [0, 6]], low: -0.1, high: 0.1 };
    const types = [{ ref: 'new-1', name: 'D', width: 0.9, operation: 'SINGLE_SWING_LEFT' }, { ref: 'g', name: 'Fönster 12x13', width: null }];
    // The same door as ifc-model-ops makes in that wall: from x = 6 toward 5.1, opening into the room from the face at y = 5.9.
    const got = /** @type {any} */ (openingOf({ ref: 'new-2', wall_id: 3, offset: 2, sill: 0, fill: 'door', type: 'new-1', side: 'left', width: null, height: null }, wall, types));
    assert.deepEqual(round([got.hole[0], got.hole[1], got.lines[0], got.cut, got.unsure]), [[6, 6.1], [5.1, 6.1], [[6, 5.9], [6, 5]], true, false]);
    assert.deepEqual(round(/** @type {any} */ (openingOf({ wall_id: 3, offset: 2, fill: 'door', type: 'new-1', side: 'right' }, wall, types)).lines[0]), [[5.1, 6.1], [5.1, 7]], 'turned round');
    const window_ = /** @type {any} */ (openingOf({ wall_id: 3, offset: 1, sill: 0.8, fill: 'window', type: 'g', side: 'left' }, wall, types));
    assert.deepEqual(round([window_.hole[0], window_.hole[1], window_.lines.length]), [[7, 6.1], [5.8, 6.1], 3], 'its size by its type\'s name');
  }, 30000);

  test('plan marks: the plan view fills cut walls, hides their axes until a tool works, draws a roof above as an outline only and writes the rooms', async (assert) => {
    await ready();
    const el = document.createElement('div'); el.style.cssText = 'width:900px;height:700px;position:fixed;left:0;top:0'; document.body.appendChild(el);
    let view = /** @type {any} */ (null);
    try {
      view = await D.require('viz/ol-storey').create(el, PLAN());
      const layers = view.map.getLayers(); const of = (i, id) => layers.item(i).getSource().getFeatures().find((f) => f.get('dmId') === id);
      const styles = (i, id) => { const got = layers.item(i).getStyleFunction()(of(i, id), view.map.getView().getResolution()); return got ? [].concat(got) : []; };
      assert.deepEqual([styles(0, 1).length, styles(1, 1).length, styles(0, 20).length], [2, 0, 0], 'the wall filled between its lines, no axis, and the door by its symbol');
      assert.equal(styles(0, 1)[1].getGeometryFunction()(of(0, 1)).getPolygons().length, 3);
      view.setTool({ click() {} }); assert.equal(styles(1, 1).length, 1, 'the axis while a tool works'); view.setTool(null);
      assert.ok(!styles(0, 40)[0].getFill() && styles(0, 40)[0].getStroke().getLineDash().length, 'the roof is a dashed outline');
      const all = layers.getArray(); const names = all[all.length - 1]; const symbols = all[all.length - 2];
      assert.equal(symbols.getSource().getFeatures().length, 2, 'the door and the window');
      const text = names.getStyleFunction()(names.getSource().getFeatures()[0], view.map.getView().getResolution()).getText().getText();
      assert.ok(/1 Kök/.test(text) && /45[,.]2 m²/.test(text), text);
      const px = view.pixelOf([4, 3]);
      assert.deepEqual(view.hitsAt(px[0], px[1]), [30], 'a click in the room takes the room, not the roof over it');
      // The floor a door's leaf sweeps takes the door (P-1676): not outside its arc, not for a tool that takes walls, not where the door is taken out.
      const swept = view.pixelOf([1.4, 0.5]); const past = view.pixelOf([1.85, 0.95]);
      assert.deepEqual([view.hitsAt(swept[0], swept[1]), view.hitsAt(past[0], past[1]), view.pickAt(swept[0], swept[1], (type) => type === 'IfcWall')], [[20, 30], [30], null]);
      view.setHidden([20]); assert.deepEqual(view.hitsAt(swept[0], swept[1]), [30]); view.setHidden([]);
      view.select([1]); assert.equal(styles(0, 1).length, 3, 'chosen');
      // What a step takes away is red and dashed with its doors and windows, by its id or its GlobalId, until the step is undone (G388).
      const red = D.require('viz/theme').tokens().error; const strokeOf = (/** @type {any} */ st) => { const x = [st].flat()[0]; return x && x.getStroke() ? [x.getStroke().getColor(), !!x.getStroke().getLineDash()] : null; };
      view.setLeaving(['1']); assert.deepEqual([strokeOf(styles(0, 1)), strokeOf(styles(0, 30))[0] === red], [[red, true], false]); assert.equal(view.leavingIds().length, 1 + PLAN().fills.filter((/** @type {any} */ f) => f.wall === 1).length);
      view.setLeaving([]); assert.equal(styles(0, 1).length, 3, 'as before');
      // The change set: an opening in the file's wall and one in a wall drawn, both at once.
      const marks = D.require('viz/plan-marks');
      view.setDraft([{ pts: [[0, 6], [8, 6]], width: 0.2, ref: 'new-1' }, marks.openingOf({ ref: 'new-2', offset: 1, fill: 'window', width: 1.2, height: 1.2, sill: 0.9 }, { pts: [[0, 6], [8, 6]], low: -0.1, high: 0.1 })]);
      assert.deepEqual(view.draftedKinds().counts, { wall: 1, band: 1, opening: 1, symbol: 1 });
      // A wall moved shows where it will lie, with its opening, and goes back.
      const walls = D.require('data/wall-follow'); const plan = PLAN();
      const at = () => { const e = of(0, 1).getGeometry().getExtent(); return round([e[1], e[3], of(1, 1).getGeometry().getCoordinates()[0][1], symbols.getSource().getExtent()[1]]); };
      const was = at(); view.setShaped(walls.shaped(plan, walls.wallsOf(plan, [{ tool: 'transform_elements', ids: [1], dx: 0, dy: -1, dz: 0 }])));
      assert.deepEqual(at(), was.map((v) => round(v - 1))); assert.equal(of(0, 1).get('dmCut').getPolygons().length, 3);
      view.setShaped(null); assert.deepEqual(at(), was);
      // A room that grows is written with its new area where it has room, and as before when the step is undone.
      const label = () => { const ft = names.getSource().getFeatures()[0]; return [round(ft.getGeometry().getCoordinates()), ft.get('dmTexts')[0].join(' ')]; }; const wrote = label(); const room = plan.outlines.find((o) => o.id === 30);
      view.setShaped({ axes: [], outlines: [Object.assign({}, room, { rings: room.rings.map((q) => q.map((p) => [p[0] * 2, p[1]])) })] }); const [spot, says] = label(); assert.ok(spot[0] > wrote[0][0] + 1 && /1 Kök.*90[,.]5 m²/.test(says), says);
      view.setShaped(null); assert.deepEqual(label(), wrote);
      // A grid's axes as a step leaves them, and the file's when it is undone (P-1306).
      const near = () => { const g = view.gridNear([1, 1, 0]); return g ? [g.tag, round(g.distance)] : null; }; const before = near(); const line = (/** @type {number} */ x) => ({ axes: [], outlines: [], grids: [{ id: 90, tag: 'X', dir: 'U', pts: [[x, 0], [x, 6]] }] });
      view.setShaped(line(1.5)); assert.deepEqual(near(), ['X', 0.5]); view.setShaped(line(3)); assert.deepEqual(near(), ['X', 2]); view.setShaped(null); assert.deepEqual(near(), before);
    } finally { if (view) view.destroy(); el.remove(); }
  }, 30000);

  test('plan marks: a storey is read with what its doors stand in, what lies over the cut and the rooms\' names, from a house the core made', async (assert) => {
    await ready();
    const read = await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/plan-house').house)); const p = read.storeys.find((x) => x.name === 'Plan 1');
    const walls = new Set(p.outlines.filter((o) => o.type === 'IfcWall').map((o) => o.id));
    assert.ok(p.fills.length === 3 && p.fills.every((f) => walls.has(f.wall) && p.voids.some((v) => v.id === f.void && v.wall === f.wall)));
    assert.deepEqual(p.outlines.filter((o) => o.over).map((o) => o.type), ['IfcSlab', 'IfcSlab'], 'the roof\'s faces and nothing else');
    assert.deepEqual(p.outlines.filter((o) => o.type === 'IfcSpace').map((o) => [o.name, o.called]), [['1', 'Sovrum'], ['2', 'Kök och vardagsrum']]);
    // A dormer's wall over the cut is dashed as the roof is, and one that stands on the floor is cut (G402).
    const plan = async (/** @type {number[]} */ feet) => { const f = D.require('tests/fixtures/small-ifc').start(); f.contain(f.storeys[0], feet.map((z, i) => f.add(`IFCWALL('${f.G()}',$,'V${i}',$,$,#${f.place(0, i, z)},#${f.box(4, 0.3, 2.6)},$,$)`))); return (await D.require('data/ifc-step').plan(new TextEncoder().encode(f.text()))).storeys[0].outlines.map((/** @type {any} */ o) => !!o.over); };
    assert.deepEqual([await plan([0, 3.1]), await plan([3, 3.1])], [[false, true], [false, false]], 'walls that all lie over it are the plan themselves');
  }, 60000);
})();
