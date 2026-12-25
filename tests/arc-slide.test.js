// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Doors and windows in a curved wall (P-2562, data/arc-slide): moved or copied they go along the arc and turn with it, by steps the core lays on
 * the arc; the plan shows them there; past the wall's end and as a row they are refused; and a copy into a wall that stands takes its piece out. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const arcs = D.require('data/arc-slide'); const follow = D.require('data/wall-follow');
  const ready = () => new Promise((resolve, reject) => { D.ensure(['ai'], resolve).catch(reject); });
  const round = (/** @type {number[]} */ p) => p.map((v) => Math.round(v * 1000) / 1000 + 0);
  const polar = (/** @type {number} */ r, /** @type {number} */ deg) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
  const arc = (/** @type {number} */ r, /** @type {number} */ from, /** @type {number} */ to) => Array.from({ length: 31 }, (_x, i) => polar(r, from + ((to - from) * i) / 30));
  /** A quarter of a circle, 5 m in radius, 0.2 m thick, with a window 1 m wide whose middle is at 30 degrees, and one beside it in a straight wall. */
  function house() {
    const [m, u] = [polar(5, 30), polar(1, 120)]; const at = (/** @type {number} */ s, /** @type {number} */ c) => [m[0] + u[0] * s - u[1] * c, m[1] + u[1] * s + u[0] * c]; const box = (/** @type {number} */ c) => [at(-0.5, -c), at(0.5, -c), at(0.5, c), at(-0.5, c)];
    return { id: 7, name: 'Plan 1', axes: [{ id: 1, guid: 'bow', type: 'IfcWall', name: 'B', pts: arc(5, 0, 90), bent: true, arc: { center: [0, 0], radius: 5 } }, { id: 2, guid: 'rak', type: 'IfcWall', name: 'R', pts: [[10, 0], [16, 0]] }],
      outlines: [{ id: 1, type: 'IfcWall', name: 'B', rings: [arc(5.1, 0, 90).concat(arc(4.9, 90, 0))] }, { id: 2, type: 'IfcWall', name: 'R', rings: [[[10, -0.1], [16, -0.1], [16, 0.1], [10, 0.1]]] }, { id: 11, type: 'IfcWindow', name: 'F', rings: [box(0.05)] }],
      voids: [{ id: 21, guid: 'hal', wall: 1, low: 1, high: 2, ring: box(0.2) }, { id: 22, guid: 'hal2', wall: 2, low: 1, high: 2, ring: [[11, -0.2], [12, -0.2], [12, 0.2], [11, 0.2]] }],
      fills: [{ id: 11, guid: 'fonster', type: 'IfcWindow', name: 'F', width: 1, wall: 1, void: 21, origin: at(-0.5, 0), angle: (120 * Math.PI) / 180 }, { id: 12, guid: 'fonster2', type: 'IfcWindow', name: 'F2', width: 1, wall: 2, void: 22, origin: [11, 0], angle: 0 }] };
  }
  const kit = (/** @type {any} */ plan, /** @type {any[]} */ ops = []) => ({ plans: () => [{ names: ['Plan 1'], plan }], ops: () => ops });
  /** How far the window is moved to have its middle at an angle, a little off the wall as a hand points. */
  const by = (/** @type {number} */ deg, /** @type {number} */ r = 5.3) => { const [a, b] = [polar(5, 30), polar(r, deg)]; return { dx: b[0] - a[0], dy: b[1] - a[1], dz: 0 }; };
  const along = (/** @type {number} */ deg) => Math.round(((5 * deg * Math.PI) / 180 - 0.5) * 1000) / 1000;

  test('Curved walls: a window moved goes along the arc, one copied too, and past the end or in a row it is refused (P-2562)', async (assert) => {
    await ready(); const plan = house(); const moved = arcs.stepsFor('transform_elements', Object.assign({ ids: [11] }, by(60)), kit(plan));
    assert.deepEqual(moved.steps.map((/** @type {any} */ x) => [x.tool, x.args.id, x.args.wall_id, round([x.args.offset])[0], x.args.sill, round([x.was.offset, x.was.width, x.was.sill, x.was.height])]), [['move_opening', 11, '1', along(60), null, [along(30), 1, 1, 1]]]);
    const both = arcs.stepsFor('transform_elements', Object.assign({ ids: [11, 12] }, by(60)), kit(plan)); assert.deepEqual(both.steps.map((/** @type {any} */ x) => [x.tool, x.args.ids || x.args.id]), [['transform_elements', [12]], ['move_opening', 11]], 'the one in a straight wall is moved as before');
    const copy = arcs.stepsFor('copy_elements', Object.assign({ ids: [11] }, by(60)), kit(plan)); assert.deepEqual([copy.steps[0].tool, copy.steps[0].args.dx, copy.steps[0].was.apart, copy.steps[1].tool], ['copy_elements', 0, true, 'move_opening']);
    const seat = copy.steps[1].args([], ['new-1']); assert.deepEqual([seat.id, round([seat.offset])[0]], ['new-1', along(60)]);
    assert.deepEqual([arcs.stepsFor('transform_elements', Object.assign({ ids: [11] }, by(89)), kit(plan)), arcs.stepsFor('array_elements', { ids: [11], dx: 1, dy: 0, count: 3 }, kit(plan))], [{ error: 'outside' }, { error: 'array' }]);
    for (const [name, args] of /** @type {any[]} */ ([['transform_elements', { ids: [12], dx: 1, dy: 0, dz: 0 }], ['transform_elements', { ids: [1, 11], dx: 1, dy: 0, dz: 0 }], ['array_elements', { ids: [1, 11], dx: 1, dy: 0, count: 3 }], ['transform_elements', { ids: [11], dx: 0, dy: 0, dz: 1 }]])) assert.equal(arcs.stepsFor(name, args, kit(plan)), null, JSON.stringify([name, args]));
    // From where the steps before have left it, and one the steps themselves make.
    const once = [Object.assign({ tool: 'move_opening' }, moved.steps[0].args)]; const back = by(60); const next = arcs.stepsFor('transform_elements', { ids: [11], dx: -(polar(5, 60)[0] - polar(5, 45)[0]), dy: -(polar(5, 60)[1] - polar(5, 45)[1]), dz: 0 }, kit(plan, once)); assert.ok(back && Math.abs(next.steps[0].args.offset - along(45)) < 2e-3, JSON.stringify(next));
    const cut = [{ tool: 'create_opening', ref: 'new-5', wall_id: '1', offset: along(30), width: 1, height: 1, sill: 1, fill: 'window' }]; assert.equal(round([arcs.stepsFor('transform_elements', Object.assign({ ids: ['new-5'] }, by(60)), kit(plan, cut)).steps[0].args.offset])[0], along(60));
    assert.deepEqual([follow.railOf([11], kit(plan).plans(), []), follow.railOf([12], kit(plan).plans(), [])], ['arc', [1, 0]]);
  });

  test('Curved walls: the plan shows a window moved along the arc, turned with it, and a copy that is moved stands in its new place (P-2562)', async (assert) => {
    await ready(); const plan = house(); const ops = [{ tool: 'move_opening', id: 11, wall_id: '1', offset: along(60), sill: 1.5 }]; const walls = follow.wallsOf(plan, ops); const now = follow.shaped(plan, walls, ops);
    const f = now.fills.find((/** @type {any} */ x) => x.id === 11); const v = now.voids.find((/** @type {any} */ x) => x.id === 21); const middle = [0, 1].map((k) => v.ring.reduce((/** @type {number} */ n, /** @type {number[]} */ p) => n + p[k], 0) / 4);
    assert.ok(Math.hypot(middle[0] - polar(5, 60)[0], middle[1] - polar(5, 60)[1]) < 2e-3, JSON.stringify(middle)); assert.deepEqual([Math.round((f.angle * 180) / Math.PI), v.low, v.high], [150, 1.5, 2.5]);
    const to = follow.movers(plan, ops).get(11); const p = to.at([...polar(5, 30), 1]); assert.ok(Math.hypot(p[0] - polar(5, 60)[0], p[1] - polar(5, 60)[1]) < 2e-3 && Math.abs(p[2] - 1.5) < 1e-9, 'and so in the 3D view: ' + JSON.stringify(p));
    // A copy in a straight wall, then moved.
    const steps = [{ tool: 'copy_elements', ids: [12], dx: 0, dy: 0, dz: 0, refs: ['new-1'] }, { tool: 'move_opening', id: 'new-1', wall_id: '2', offset: 4, sill: null }]; const opens = follow.wallsOf(plan, steps).find((/** @type {any} */ w) => w.id === 2).opens; assert.deepEqual(opens.map((/** @type {any} */ o) => [o.ref, o.offset]), [['new-1', 4]]);
    const over = follow.wallsOf(plan, steps.slice(0, 1).concat(/** @type {any} */ ({ tool: 'move_opening', id: 'new-1', wall_id: '1', offset: 2, sill: null }))); assert.deepEqual([1, 2].map((id) => over.find((/** @type {any} */ w) => w.id === id).opens.length), [1, 0], 'in another wall it stands there');
  });

  test('Rebuilding: a window copied into a wall that stands takes a piece out of it, and the old hole keeps what it says (P-2563)', (assert) => {
    const words = new Map([[10, 'EXISTING'], [11, 'EXISTING'], [12, 'EXISTING']]); const facts = () => ({ words, fills: new Map([[11, { opening: 12, wall: 10, width: 1, height: 1 }]]), pieces: new Map() });
    const holes = D.require('ui/bearbeta/rebuild-holes').create({ facts, ops: () => [], status: () => 'NEW', schema: () => 'IFC4X3', has: () => true, typeOf: (/** @type {any} */ id) => (id === 10 ? 'IfcWall' : 'IfcWindow') });
    const run = (/** @type {any} */ got) => { let last = /** @type {any[]} */ ([]); return got.steps.map((/** @type {any} */ x) => { const a = typeof x.args === 'function' ? x.args([], last) : x.args; last = x.tool === 'copy_elements' ? ['new-1'] : []; return [x.tool, a.ids || a.id, a.status || '']; }); };
    const want = [['set_status', [12], 'NEW'], ['copy_elements', [11], ''], ['fill_wall_opening', 'new-1', 'DEMOLISH'], ['set_status', [12], 'EXISTING']];
    assert.deepEqual(run(holes.stepsFor('copy_elements', { ids: [11], dx: 2, dy: 0, dz: 0 })), want); assert.deepEqual(run(holes.stepsFor('copy_elements', { ids: [11], dx: 0, dy: 0, dz: 0 }, { apart: true })), want);
    for (const a of [{ ids: [11], dx: 0.4, dy: 0, dz: 0 }, { ids: [11], dx: 2, dy: 0, dz: 0, angle: 90 }, { ids: [10], dx: 2, dy: 0, dz: 0 }, { ids: [11], dx: 0, dy: 0, dz: 0, storeys: ['Plan 2'] }]) assert.equal(holes.stepsFor('copy_elements', a), null, JSON.stringify(a));
  });
})();
