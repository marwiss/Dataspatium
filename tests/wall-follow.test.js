// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of what a wall moved takes with it, so that corners stay closed and rooms whole (data/wall-follow, G17). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => new Promise((resolve, reject) => D.ensure(['bearbeta', 'ai'], resolve).catch(reject));
  /** An 8 × 6 room of four walls 0.2 thick with a wall across it at x = 3, as data/ifc-step reads a storey. */
  const wall = (id, a, b, more) => ({ axis: Object.assign({ id, guid: 'g' + id, type: 'IfcWall', name: 'V' + id, pts: [a, b] }, more), ring: (() => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = [-(b[1] - a[1]) / l * 0.1, (b[0] - a[0]) / l * 0.1]; return [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]], [a[0] - n[0], a[1] - n[1]]]; })() });
  const planOf = (walls, more) => Object.assign({ axes: walls.map((w) => w.axis), outlines: walls.map((w) => ({ id: w.axis.id, type: 'IfcWall', rings: [w.ring] })), voids: [], fills: [], apart: [] }, more);
  const house = (more) => planOf([wall(1, [0, 0], [8, 0]), wall(2, [8, 0], [8, 6]), wall(3, [8, 6], [0, 6]), wall(4, [0, 6], [0, 0]), wall(5, [3, 0], [3, 6])], more);
  const steps = (got) => got.steps.map((s) => (s.tool === 'transform_elements' ? ['move', s.args.ids, s.args.dx, s.args.dy] : ['edit', s.args.id, s.args.start || null, s.args.end || null]));

  test('wall follow: the walls that meet a wall moved are lengthened to it, a wall across the room moves alone, and one kept apart stays', async (assert) => {
    await ready();
    const { wallsOf, follow } = D.require('data/wall-follow');
    assert.deepEqual(steps(follow(wallsOf(house()), [2], [1, 0])), [['move', [2], 1, 0], ['edit', 1, null, [9, 0]], ['edit', 3, [9, 6], null]]);
    // The wall across ends against the sides of two others, which hold it: nothing else is changed.
    assert.deepEqual(steps(follow(wallsOf(house()), [5], [0.5, 0])), [['move', [5], 0.5, 0]]);
    // What ends against its side follows it too.
    assert.deepEqual(steps(follow(wallsOf(house()), [1], [0, -1])), [['move', [1], 0, -1], ['edit', 2, [8, -1], null], ['edit', 4, null, [0, -1]], ['edit', 5, [3, -1], null]]);
    // Moved askew, a wall held at both ends goes across only.
    assert.deepEqual(steps(follow(wallsOf(house()), [2], [1, 0.4]))[0], ['move', [2], 1, 0]);
    assert.equal(follow(wallsOf(house()), [2], [0, 1]).error, 'along'); assert.equal(follow(wallsOf(house()), [2], [-8.2, 0]).error, 'short');
    assert.deepEqual(steps(follow(wallsOf(house({ apart: [[1, 2]] })), [2], [1, 0])), [['move', [2], 1, 0], ['edit', 3, [9, 6], null]]);
    // The whole house moved keeps its corners as it is.
    assert.deepEqual(steps(follow(wallsOf(house()), [1, 2, 3, 4, 5], [2, 1])), [['move', [1, 2, 3, 4, 5], 2, 1]]);
  }, 30000);

  test('wall follow: a corner between walls that stay keeps its place, a slanting neighbour keeps its line, and a wall that cannot change is told', async (assert) => {
    await ready();
    const { wallsOf, follow } = D.require('data/wall-follow');
    // Walls 1 and 2 run on in one line, and 3 goes out from where they meet: moved along them it leaves them as they are.
    const row = planOf([wall(1, [0, 0], [4, 0]), wall(2, [4, 0], [9, 0]), wall(3, [4, 0], [4, 5])]);
    assert.deepEqual(steps(follow(wallsOf(row), [3], [1, 0])), [['move', [3], 1, 0]]);
    const slant = planOf([wall(1, [0, 0], [4, 0]), wall(2, [4, 0], [8, 4])]);
    assert.deepEqual(steps(follow(wallsOf(slant), [1], [0, -1])), [['move', [1], 0, -1], ['edit', 1, null, [3, -1]], ['edit', 2, [3, -1], null]]);
    const stiff = planOf([wall(1, [0, 0], [8, 0], { fixed: true }), wall(2, [8, 0], [8, 6])]);
    const got = follow(wallsOf(stiff), [2], [1, 0]);
    assert.deepEqual([steps(got), got.stuck], [[['move', [2], 1, 0]], 1]);
  }, 30000);

  test('wall follow: an end drawn along its wall takes the wall of the corner with it, one drawn aside takes the corner', async (assert) => {
    await ready();
    const { wallsOf, dragEnd } = D.require('data/wall-follow');
    assert.deepEqual(steps(dragEnd(wallsOf(house()), 1, 'end', [9, 0])), [['move', [2], 1, 0], ['edit', 1, null, [9, 0]], ['edit', 3, [9, 6], null]]);
    assert.deepEqual(steps(dragEnd(wallsOf(house()), 1, 'end', [9, -1])), [['edit', 1, null, [9, -1]], ['edit', 2, [9, -1], null], ['edit', 5, [3, -0.333333], null]]);
    // An end against another wall's side goes alone.
    assert.deepEqual(steps(dragEnd(wallsOf(house()), 5, 'end', [3, 4])), [['edit', 5, null, [3, 4]]]);
  }, 30000);

  test('wall follow: the steps show at once: a wall, its corners, its opening and its door lie where the core will put them, and drafted walls count', async (assert) => {
    await ready();
    const { wallsOf, follow, shaped, applied } = D.require('data/wall-follow');
    const plan = house({ voids: [{ id: 11, wall: 1, low: 0, high: 2.1, ring: [[1, -0.2], [2, -0.2], [2, 0.2], [1, 0.2], [1, -0.2]] }], fills: [{ id: 12, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0 }] });
    const ops = follow(wallsOf(plan), [1], [0, -1]).steps.map((s) => Object.assign({ tool: s.tool }, s.args));
    const now = shaped(plan, wallsOf(plan, ops));
    assert.deepEqual(now.axes.map((a) => [a.id, a.pts]), [[1, [[0, -1], [8, -1]]], [2, [[8, -1], [8, 6]]], [4, [[0, 6], [0, -1]]], [5, [[3, -1], [3, 6]]]]);
    assert.deepEqual([now.voids[0].ring[0], now.fills[0].origin], [[1, -1.2], [1, -1]]);
    assert.deepEqual(now.outlines.find((o) => o.id === 5).rings[0].slice(0, 2), [[3.1, -1], [3.1, 6]]);
    const all = applied(plan, wallsOf(plan, ops)); assert.deepEqual([all.axes.length, all.axes[2].pts], [5, [[8, 6], [0, 6]]]);
    // A wall lengthened at its start keeps its door where it stands.
    assert.deepEqual(shaped(plan, wallsOf(plan, [{ tool: 'edit_element', id: 1, start: [-2, 0] }])).fills[0].origin, [1, 0]);
    // The walls the change set draws follow by their refs.
    const drawn = [{ tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2 }, { tool: 'create_wall', ref: 'new-2', storey: 'Plan 1', start: [4, 0], end: [4, 3], thickness: 0.2 }];
    assert.deepEqual(steps(follow(wallsOf(null, drawn), ['new-2'], [1, 0])), [['move', ['new-2'], 1, 0], ['edit', 'new-1', null, [5, 0]]]);
    const more = drawn.concat([{ tool: 'create_opening', ref: 'new-3', wall_id: 'new-1', offset: 1, width: 0.9, height: 2.1 }, { tool: 'edit_element', id: 'new-1', start: [-1, 0] }]);
    const made = D.require('data/draft-moves').settled(more);
    assert.deepEqual([made[0].start, made[2].offset], [[-1, 0], 2]);
  }, 30000);

  test('wall follow: in 3D every corner of a wall, its door and its outlet goes to where the steps leave it, and so does what else is moved (P-1021)', async (assert) => {
    await ready(); const { wallsOf, follow, movers } = D.require('data/wall-follow'); const near = (got, want) => got.map((v) => Math.round(v * 1e6) / 1e6 + 0).join() === want.join();
    const plan = house({ fills: [{ id: 12, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0 }], devices: [{ id: 13, whole: 2, type: 'IfcOutlet', origin: [7.9, 2] }] });
    plan.outlines.push({ id: 20, guid: 'g20', type: 'IfcFurniture', rings: [[[4, 1], [5, 1], [5, 2], [4, 1]]] }, { id: 21, type: 'IfcStairFlight', whole: 30, rings: [[[1, 1], [2, 1], [2, 2], [1, 1]]] });
    const at = (m, id, p) => m.get(id).at(p); const ops = (list) => list.map((s) => Object.assign({ tool: s.tool }, s.args));
    // Wall 2 one metre out: its outlet with it, wall 1 longer at that end, with its door where it was.
    const m = movers(plan, ops(follow(wallsOf(plan), [2], [1, 0]).steps));
    assert.deepEqual([...m.keys()].sort((a, b) => a - b), [1, 2, 3, 12, 13]);
    assert.ok(near(at(m, 2, [8.1, 3, 1.5]), [9.1, 3, 1.5]) && near(at(m, 13, [7.9, 2, 1]), [8.9, 2, 1]), 'the wall with its outlet');
    assert.ok(near(at(m, 1, [8.1, -0.1, 0]), [9.1, -0.1, 0]) && near(at(m, 1, [-0.1, 0.1, 2]), [-0.1, 0.1, 2]), 'one end goes, the other stays');
    assert.ok(near(at(m, 1, [6, 0.1, 2]), [6, 0.1, 2]) && near(at(m, 12, [1.5, 0, 1]), [1.5, 0, 1]), 'and the side of an opening between');
    // Turned a quarter, lifted, and as a part of a whole.
    const n = movers(plan, [{ tool: 'rotate_elements', ids: ['g20'], angle: 90, about: [4, 1] }, { tool: 'transform_elements', ids: [20], dx: 0, dy: 0, dz: 0.5 }, { tool: 'transform_elements', ids: [30], dx: 0, dy: 2, dz: 0 }]);
    assert.deepEqual([...n.keys()], [20, 21]); assert.ok(near(at(n, 20, [5, 1, 0]), [4, 2, 0.5]) && near(at(n, 21, [1, 1, 1]), [1, 3, 1])); assert.deepEqual(n.get(20).turn.map(Math.round), [0, 1]);
    assert.equal(movers(plan, []).size, 0);
  }, 30000);

  test('wall follow: in plan a mirrored wall lies in its new place with its opening and its door, hung on the other side, before the preview (P-1250)', async (assert) => {
    await ready(); const { wallsOf, shaped } = D.require('data/wall-follow'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const plan = house({ fills: [{ id: 12, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0, operation: 'SINGLE_SWING_LEFT', hand: true }], voids: [{ id: 13, wall: 1, ring: [[1, -0.1], [2, -0.1], [2, 0.1], [1, 0.1]] }] });
    const ops = [{ tool: 'mirror_elements', ids: [1], start: [0, 0], end: [2, 2] }, { tool: 'transform_elements', ids: [1], dx: 1, dy: 0, dz: 0 }]; const now = shaped(plan, wallsOf(plan, ops), ops);
    assert.deepEqual([now.axes.length, now.axes[0].id, r(now.axes[0].pts), r(now.outlines[0].rings[0][1]), r(now.voids[0].ring[0])], [1, 1, [[1, 0], [1, 8]], [0.9, 8], [0.9, 1]], 'once, mirrored and then moved');
    // The door between y = 1 and 2 swung to the left of the wall: now to the right, from its far end, hung on the other side.
    assert.deepEqual([r(now.fills[0].origin), r(now.fills[0].angle * 180 / Math.PI), now.fills[0].operation], [[1, 2], -90, 'SINGLE_SWING_RIGHT']);
    // One whose type states no hand keeps its form in the opening, and its symbol with it (P-2071).
    const plain = house({ fills: [{ id: 12, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0, operation: 'SINGLE_SWING_LEFT', symbol: [[[1, 0], [1, 1]]] }] }); const same = shaped(plain, wallsOf(plain, ops), ops).fills[0];
    assert.deepEqual([r(same.origin), r(same.angle * 180 / Math.PI), same.operation, r(same.symbol)], [[1, 2], -90, 'SINGLE_SWING_LEFT', [[[1, 2], [2, 2]]]]);
    assert.deepEqual(shaped(plan, wallsOf(plan, ops.slice(1)), ops.slice(1)).axes.map((/** @type {any} */ x) => r(x.pts)), [[[1, 0], [9, 0]]], 'moved alone as before');
    return 'ok';
  }, 30000);

  test('wall follow: in plan the rooms along a moved wall, what else is moved or turned and a slab with a new outline lie in their new places before the preview', async (assert) => {
    await ready(); const { wallsOf, follow, shaped } = D.require('data/wall-follow'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const plan = house({ fills: [{ id: 12, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0 }], devices: [{ id: 13, type: 'IfcOutlet', origin: [4, 4] }] });
    plan.axes.push({ id: 22, type: 'IfcBeam', pts: [[0, 3], [3, 3]] }); plan.outlines.push({ id: 12, type: 'IfcDoor', rings: [[[1, 0], [2, 0], [2, 0.1]]] }, { id: 13, type: 'IfcOutlet', rings: [[[4, 4], [4.1, 4], [4.1, 4.1]]] }, { id: 20, guid: 'g20', type: 'IfcFurniture', rings: [[[4, 1], [5, 1], [5, 2]]] }, { id: 23, guid: 'g23', type: 'IfcSlab', rings: [[[0, 0], [8, 0], [8, 6], [0, 6]]] },
      { id: 40, type: 'IfcSpace', rings: [[[3.1, 0.1], [7.9, 0.1], [7.9, 5.9], [3.1, 5.9]]] }, { id: 41, type: 'IfcSpace', rings: [[[0.1, 0.1], [2.9, 0.1], [2.9, 5.9], [0.1, 5.9]]] });
    const of = (/** @type {any[]} */ ops) => { const now = shaped(plan, wallsOf(plan, ops), ops); return { now, ring: (/** @type {number} */ id) => { const x = now.outlines.filter((/** @type {any} */ y) => y.id === id); return x.length ? [x.length, r(x[0].rings[0])] : null; } }; };
    const inner = of(follow(wallsOf(plan), [5], [0.5, 0]).steps.map((/** @type {any} */ s) => Object.assign({ tool: s.tool }, s.args)));
    assert.deepEqual([inner.ring(40), inner.ring(41), inner.ring(20), inner.now.axes.length], [[1, [[3.6, 0.1], [7.9, 0.1], [7.9, 5.9], [3.6, 5.9]]], [1, [[0.1, 0.1], [3.4, 0.1], [3.4, 5.9], [0.1, 5.9]]], null, 1]);
    const more = of([{ tool: 'transform_elements', ids: ['g20', 22, 13, 23], dx: 1, dy: 2, dz: 0 }, { tool: 'rotate_elements', ids: [20], angle: 90, about: [5, 3] }, { tool: 'transform_elements', ids: [12], dx: 1, dy: 0, dz: 0 }]);
    assert.deepEqual([more.ring(20), r(more.now.axes.map((/** @type {any} */ x) => x.pts)), r(more.now.devices[0].origin), more.ring(23), more.ring(12)], [[1, [[5, 3], [5, 4], [4, 4]]], [[[1, 5], [4, 5]]], [5, 6], [1, [[1, 2], [9, 2], [9, 8], [1, 8]]], null], 'a door whose opening is not read waits');
    const slab = of([{ tool: 'transform_elements', ids: [23], dx: 5, dy: 0, dz: 0 }, { tool: 'edit_element', id: 'g23', outline: [[0, 0], [9, 0], [9, 6], [0, 6]] }, { tool: 'transform_elements', ids: [23], dx: 0, dy: 1, dz: 0 }]); assert.deepEqual(slab.ring(23), [1, [[0, 1], [9, 1], [9, 7], [0, 7]]], 'the outline it was given last, and moved after');
    // A footing made longer about its middle and then moved to where it began, as Låt dem följa does (G473); a side that could be either is not guessed.
    plan.outlines.push({ id: 24, guid: 'g24', type: 'IfcFooting', rings: [[[0, -0.3], [10.3, -0.3], [10.3, 0.3], [0, 0.3]]] }); const move = { tool: 'transform_elements', ids: [24], dx: 0.5, dy: 0, dz: 0 };
    assert.deepEqual(of([{ tool: 'edit_element', id: 24, shape: { x: 11.3 } }, move]).ring(24), [1, [[0, -0.3], [11.3, -0.3], [11.3, 0.3], [0, 0.3]]]);
    assert.deepEqual(of([move, { tool: 'edit_element', id: 24, shape: { x: 11.3 } }]).ring(24), [1, [[0, -0.3], [11.3, -0.3], [11.3, 0.3], [0, 0.3]]], 'moved first');
    assert.equal(of([{ tool: 'edit_element', id: 24, shape: { x: 2.5 } }]).ring(24), null);
    return 'ok';
  }, 30000);

  test('wall follow: in plan a door goes along its wall and into another with its opening, before the preview (P-1306)', async (assert) => {
    await ready(); const { wallsOf, shaped } = D.require('data/wall-follow'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const cut = (/** @type {number} */ id, /** @type {number} */ x) => ({ id, guid: 'v' + id, wall: 1, low: 0, high: 2.1, ring: [[x, -0.1], [x + 1, -0.1], [x + 1, 0.1], [x, 0.1]] });
    const plan = house({ voids: [cut(11, 1), cut(14, 5)], fills: [{ id: 12, guid: 'g12', void: 11, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0, operation: 'SINGLE_SWING_LEFT' }] }); plan.outlines.push({ id: 12, guid: 'g12', type: 'IfcDoor', rings: [[[1, 0], [2, 0], [2, 0.1], [1, 0.1]]] });
    const of = (/** @type {any[]} */ ops) => { const now = shaped(plan, wallsOf(plan, ops), ops); return { now, door: now.fills.map((/** @type {any} */ f) => [f.id, f.wall, r(f.origin), r(f.angle * 180 / Math.PI), f.width]), holes: now.voids.filter((/** @type {any} */ v) => v.high > 0).map((/** @type {any} */ v) => [v.id, v.wall, r(v.ring[0])]), drawn: now.outlines.map((/** @type {any} */ o) => o.id) }; };
    // By itself, by its measure, and by its opening: the wall is cut anew, the other opening stays.
    const one = of([{ tool: 'transform_elements', ids: ['g12'], dx: 1.5, dy: 0.3, dz: 0 }]);
    assert.deepEqual([one.door, one.holes, one.drawn], [[[12, 1, [2.5, 0], 0, 1]], [[11, 1, [2.5, -0.1]], [14, 1, [5, -0.1]]], [1, 12]], 'moved along the wall, not off it');
    const wide = of([{ tool: 'edit_element', id: 11, offset: 3, width: 1.4 }]); assert.deepEqual([wide.door, wide.now.voids[0].ring[1]], [[[12, 1, [3, 0], 0, 1.4]], [4.4, -0.1]]);
    // The wall drawn out at its start afterwards leaves it where it stands; moved, it takes it along.
    assert.deepEqual(of([{ tool: 'edit_element', id: 12, offset: 3 }, { tool: 'edit_element', id: 1, start: [-2, 0] }]).door[0][2], [3, 0]); assert.deepEqual(of([{ tool: 'transform_elements', ids: [1], dx: 0, dy: -1, dz: 0 }, { tool: 'edit_element', id: 12, offset: 3 }]).door[0][2], [3, -1]);
    // Into the wall at the right end: turned with it, and the wall it left is whole there.
    const over = of([{ tool: 'move_opening', id: 12, wall_id: 'g2', offset: 2, sill: null }]);
    assert.deepEqual([over.door, over.holes, over.drawn], [[[12, 2, [8, 2], 90, 1]], [[11, 2, [8.1, 2]], [14, 1, [5, -0.1]]], [1, 2, 12]]);
    assert.ok(over.now.voids.some((/** @type {any} */ v) => v.id === 11 && v.wall === 1 && v.high === 0), 'the hole it left is closed');
    // Into a wall the steps draw it is one of that wall's openings.
    const made = wallsOf(plan, [{ tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start: [0, 9], end: [5, 9], thickness: 0.2 }, { tool: 'move_opening', id: 12, wall_id: 'new-1', offset: 1 }]).find((/** @type {any} */ w) => w.ref === 'new-1');
    assert.deepEqual(made.opens.map((/** @type {any} */ o) => [o.offset, o.width, o.fill, o.operation]), [[1, 1, 'door', 'SINGLE_SWING_LEFT']]);
    assert.deepEqual(of([{ tool: 'edit_element', id: 12, name: 'D1' }]).door, [], 'a new name moves nothing');
    return 'ok';
  }, 30000);

  test('wall follow: the way a door can go is its wall\'s, for one the steps make, move to another wall or copy too, and its place in plan follows (P-2014)', async (assert) => {
    await ready();
    const { wallsOf, railOf, railed } = D.require('data/wall-follow'); const { settled } = D.require('data/draft-moves');
    const plan = house({ fills: [{ id: 50, guid: 'd', wall: 1, origin: [2, 0], angle: 0 }, { id: 51, wall: 2, origin: [8, 2], angle: Math.PI / 2 }, { id: 52, origin: [1, 1], angle: 0 }] }); const plans = [{ names: ['Plan 1'], plan }]; const way = (/** @type {any[]} */ ids, /** @type {any[]} */ ops = []) => railOf(ids, plans, ops);
    assert.deepEqual([way([50]), way(['d']), way([51]), way([50, 51]), way([52]), way([1]), way([50, 1]), way([])], [[1, 0], [1, 0], [0, 1], 'walls', null, null, null, null]);
    assert.deepEqual(way([50], [{ tool: 'move_opening', id: 50, wall_id: 5, offset: 1 }]), [0, 1], 'in the wall it is moved to');
    const turned = /** @type {any} */ (way([50], [{ tool: 'rotate_elements', ids: [1], angle: 90, about: [0, 0] }])); assert.ok(Math.abs(turned[0]) < 1e-9 && Math.abs(turned[1] - 1) < 1e-9, 'the wall as turned: ' + turned);
    const ops = [{ tool: 'create_opening', ref: 'new-1', wall_id: 2, offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door' }, { tool: 'create_wall', ref: 'new-2', storey: 'Plan 1', start: [0, 0], end: [4, 3], thickness: 0.2 }, { tool: 'create_opening', ref: 'new-3', wall_id: 'new-2', offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door' },
      { tool: 'transform_elements', ids: ['new-1'], dx: 0, dy: 2, dz: 0 }, { tool: 'transform_elements', ids: ['new-3'], dx: 0.8, dy: 0.6, dz: 0 }, { tool: 'copy_elements', ids: ['new-1'], refs: ['new-4'], dx: 0, dy: 1.5, dz: 0 }, { tool: 'copy_elements', ids: ['new-3'], refs: ['new-5'], dx: 0.8, dy: 0.6, dz: 0 }];
    assert.deepEqual([way(['new-1'], ops), way(['new-3'], ops), way(['new-4'], ops), way(['new-5'], ops), way(['new-3', 'new-2'], ops)], [[0, 1], [0.8, 0.6], [0, 1], [0.8, 0.6], null]);
    const opens = (/** @type {any} */ id) => wallsOf(plan, ops).find((/** @type {any} */ w) => w.id === id).opens.map((/** @type {any} */ o) => [o.ref, o.offset]);
    assert.deepEqual([opens(2), opens('new-2')], [[['new-1', 3], ['new-4', 4.5]], [['new-3', 2], ['new-5', 3]]], 'where they lie before the preview');
    assert.deepEqual(settled([ops[1], ops[2], { tool: 'transform_elements', ids: ['new-2', 'new-3'], dx: 1, dy: 0, dz: 0 }]).map((/** @type {any} */ o) => o.offset).filter((/** @type {any} */ x) => x !== undefined), [1], 'with its wall it keeps its place');
    assert.deepEqual(railed([0.8, 0.6], [4, 0]), [2.56, 1.92]);
  }, 30000);

  test('wall follow: a wall copied, repeated or pasted is drawn with its openings, doors and windows before the preview, those of the file and those of the steps (P-2059)', async (assert) => {
    await ready(); const { wallsOf } = D.require('data/wall-follow'); const { openingOf } = D.require('viz/plan-marks'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const cut = (/** @type {number} */ id, /** @type {number} */ x, /** @type {number} */ low) => ({ id, guid: 'v' + id, wall: 1, low, high: 2.1, ring: [[x, -0.1], [x + 1, -0.1], [x + 1, 0.1], [x, 0.1]] });
    const plan = house({ voids: [cut(11, 1, 0), cut(14, 5, 0.9)], fills: [{ id: 12, guid: 'g12', void: 11, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0.1], angle: 0, operation: 'SINGLE_SWING_LEFT', hand: true }, { id: 15, guid: 'g15', void: 14, wall: 1, type: 'IfcWindow', width: 1, origin: [5, 0], angle: 0 }] });
    const of = (/** @type {any[]} */ ops, /** @type {string} */ ref) => { const w = wallsOf(plan, ops).find((/** @type {any} */ x) => x.id === ref); return w.opens.map((/** @type {any} */ o) => openingOf(o, w)).map((/** @type {any} */ h) => [h.ref, h.fill, r(h.hole[0]), r(h.sill), h.lines.length > 0]).sort((/** @type {any} */ a, /** @type {any} */ b) => a[2][0] - b[2][0] || a[2][1] - b[2][1]); };
    const copy = { tool: 'copy_elements', ids: ['g1'], dx: 0, dy: -3, dz: 0, refs: ['new-1'] };
    assert.deepEqual(of([copy], 'new-1'), [[null, 'door', [1, -3.1], 0, true], [null, 'window', [5, -3.1], 0.9, true]]);
    // The door swings from where it does in the file, also with the copy turned a quarter.
    const at = (/** @type {any[]} */ ops) => { const w = wallsOf(plan, ops).find((/** @type {any} */ x) => x.id === 'new-1'); const o = w.opens.find((/** @type {any} */ x) => x.fill === 'door'); return r(openingOf(o, w).lines.flat().reduce((/** @type {number[]} */ m, /** @type {number[]} */ p) => [Math.max(m[0], p[0]), Math.max(m[1], p[1])], [-99, -99])); };
    const [x, y] = at([copy]); assert.ok(y > -2.5, 'the leaf is open towards the same side: ' + [x, y]); assert.ok(at([Object.assign({}, copy, { dy: 0, angle: 90, about: [0, 0] })])[1] <= 2.001 && of([Object.assign({}, copy, { dy: 0, angle: 90, about: [0, 0] })], 'new-1').some((h) => h[1] === 'door' && Math.abs(h[2][0] - 0.1) < 1e-6 && Math.abs(h[2][1] - 1) < 1e-6), 'turned with the wall');
    assert.deepEqual(of([{ tool: 'array_elements', ids: [1], count: 3, dx: 0, dy: 10, dz: 0, refs: ['new-1', 'new-2'] }], 'new-2').map((h) => h[2]), [[1, 19.9], [5, 19.9]], 'each of a row');
    // As it stands when it is copied: the door moved first, one more cut, the window gone; what comes after leaves the copy, and a door marked with its wall keeps its own ref.
    const more = [{ tool: 'transform_elements', ids: ['g12'], dx: 1.5, dy: 0, dz: 0 }, { tool: 'create_opening', ref: 'new-9', wall_id: 1, offset: 7, width: 0.5, height: 1, sill: 1, fill: null }, { tool: 'delete_elements', ids: [15] }];
    assert.deepEqual(of(more.concat([Object.assign({}, copy, { ids: ['g1', 'g12'], refs: ['new-1', 'new-2'] }), { tool: 'transform_elements', ids: ['new-9'], dx: -1, dy: 0, dz: 0 }]), 'new-1').map((h) => [h[0], h[1], h[2]]), [['new-2', 'door', [2.5, -3.1]], [null, null, [7, -3.1]]]);
    // Mirrored first, along its own line: the door is where it was, hung there and open to the other side (P-2064).
    const over = { tool: 'mirror_elements', ids: [1], start: [0, 0], end: [1, 0] }; const flipped = [over, copy]; const w2 = wallsOf(plan, flipped).find((/** @type {any} */ w) => w.id === 'new-1'); const door = w2.opens.map((/** @type {any} */ o) => openingOf(o, w2)).find((/** @type {any} */ h) => h.fill === 'door'); const xs = door.lines.flat().map((/** @type {number[]} */ p) => p[0]); const ys = door.lines.flat().map((/** @type {number[]} */ p) => p[1]);
    assert.deepEqual([r(Math.min(...door.hole.map((/** @type {number[]} */ p) => p[0]))), Math.max(...ys) <= -3, Math.min(...ys) < -3.8, r(Math.min(...xs))], [1, true, true, 1], JSON.stringify(door.lines));
    const loose = Object.assign({}, plan, { fills: plan.fills.map((/** @type {any} */ f) => Object.assign({}, f, { hand: false })) }); const w3 = wallsOf(loose, flipped).find((/** @type {any} */ w) => w.id === 'new-1'); const third = w3.opens.map((/** @type {any} */ o) => openingOf(o, w3)).find((/** @type {any} */ h) => h.fill === 'door');
    assert.deepEqual([r(third.lines[0][0]), r(door.lines[0][0])], [[2, -3.1], [1, -3.1]], 'without a type that states its hand it is hung at the other end, as the core leaves it');
    const leaf = (/** @type {any} */ h) => h.lines.find((/** @type {number[][]} */ l) => l.length === 2 && Math.abs(l[0][0] - l[1][0]) < 0.05 && Math.abs(l[0][1] - l[1][1]) > 0.5); if (leaf(door)) assert.ok(Math.abs(leaf(door)[0][0] - 1) < 0.06, 'the hinge at the same end');
    const back = [over, over, copy]; assert.deepEqual(of(back, 'new-1').map((h) => h[2][0]), of([copy], 'new-1').map((h) => h[2][0]), 'and back');
    // To another storey it is drawn there, not here, from the plans of the others; a copy of that copy too, and one of a copy made here (P-2063).
    const other = { axes: [], outlines: [], voids: [], fills: [], apart: [] }; const on = (/** @type {string} */ name) => (/** @type {any} */ op) => op.here || op.storey === name; const seen = (/** @type {any[]} */ ops, /** @type {any} */ at, /** @type {string} */ name) => wallsOf(at, ops, on(name), [plan, other]).filter((/** @type {any} */ w) => w.ref).map((/** @type {any} */ w) => [w.id, r(w.pts[0]), w.opens.length]);
    const up = [copy, { tool: 'copy_elements', ids: ['new-1', 'g1'], dx: 1, dy: 0, dz: 0, storeys: ['Plan 2'], refs: ['new-4', 'new-8'] }, { tool: 'copy_elements', ids: ['new-8'], dx: 0, dy: 2, dz: 0, refs: ['new-9'] }];
    assert.deepEqual([seen(up, other, 'Plan 2'), seen(up, plan, 'Plan 1')], [[['new-4', [1, -3], 2], ['new-8', [1, 0], 2], ['new-9', [1, 2], 2]], [['new-1', [0, -3], 2]]]);
    assert.deepEqual(seen([copy], other, 'Plan 2'), [], 'nothing of what is copied on its own storey');
    // A curved wall by its arc, as the file has it.
    const bow = { axes: [{ id: 70, guid: 'g70', type: 'IfcWall', bent: true, arc: { center: [0, 0], radius: 5 }, pts: [[5, 0], [3.5355, 3.5355], [0, 5]] }], outlines: [{ id: 70, guid: 'g70', type: 'IfcWall', top: 3, rings: [[[4.9, 0], [3.46, 3.46], [0, 4.9], [0, 5.1], [3.6, 3.6], [5.1, 0]]] }], voids: [], fills: [], apart: [] };
    const drawn = D.require('data/draft-moves').settled([{ tool: 'copy_elements', ids: [70], dx: 10, dy: 0, dz: 0, storeys: ['Plan 2'], refs: ['new-1'] }], [], other, [bow, other]).filter((/** @type {any} */ o) => o.ref); assert.equal(drawn.length, 1); const parts = D.require('viz/ol-storey').draftOf(drawn[0]); assert.equal(parts.length, 1); assert.deepEqual([r(drawn[0].start), r(drawn[0].end), drawn[0].thickness], [[15, 0], [10, 5], 0.2]); assert.deepEqual([...new Set(parts[0].part.map((/** @type {number[]} */ p) => Math.round(Math.hypot(p[0] - 10, p[1]) * 10) / 10))].sort(), [4.9, 5.1]);
    // The copy of a copy, and of a wall the steps draw.
    assert.deepEqual(of([copy, { tool: 'copy_elements', ids: ['new-1'], dx: 0, dy: -3, dz: 0, refs: ['new-3'] }], 'new-3').map((h) => h[2]), [[1, -6.1], [5, -6.1]]);
    const own = [{ tool: 'create_wall', ref: 'new-5', storey: 'Plan 1', start: [0, 20], end: [4, 20], thickness: 0.2, height: 2.7 }, { tool: 'create_opening', ref: 'new-6', wall_id: 'new-5', offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door' }, { tool: 'copy_elements', ids: ['new-5'], dx: 0, dy: 3, dz: 0, refs: ['new-7'] }];
    assert.deepEqual([of(own, 'new-7').map((h) => h[2]), of(own, 'new-5').length], [[[1, 22.9]], 1]);
    return 'ok';
  }, 30000);

  test('wall follow: a curved wall copied, turned or mirrored has its openings on the tangent at their middle, with the door hung as in the file, and so has one the steps draw (P-2071)', async (assert) => {
    await ready(); const { wallsOf } = D.require('data/wall-follow'); const { openingOf, symbolOf } = D.require('viz/plan-marks'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e4) / 1e4 + 0);
    const k = Math.SQRT1_2; const mid = [5 * k, 5 * k]; const at = (/** @type {number} */ s, /** @type {number} */ c) => [mid[0] - k * s - k * c, mid[1] + k * s - k * c];
    const arc = Array.from({ length: 19 }, (_x, i) => i * Math.PI / 36); const on = (/** @type {number} */ far) => arc.map((a) => [far * Math.cos(a), far * Math.sin(a)]);
    const door = { id: 72, guid: 'g72', void: 71, wall: 70, type: 'IfcDoor', width: 1, origin: at(-0.5, 0.1), angle: 3 * Math.PI / 4, operation: 'SINGLE_SWING_LEFT', hand: true };
    const plan = { axes: [{ id: 70, guid: 'g70', type: 'IfcWall', bent: true, arc: { center: [0, 0], radius: 5 }, pts: on(5) }], outlines: [{ id: 70, guid: 'g70', type: 'IfcWall', top: 3, rings: [on(5.1).concat(on(4.9).reverse())] }],
      voids: [{ id: 71, guid: 'g71', wall: 70, low: 0, high: 2.1, ring: [at(-0.5, -0.12), at(0.5, -0.12), at(0.5, 0.15), at(-0.5, 0.15)] }], fills: [door], apart: [] };
    const w0 = wallsOf(plan)[0]; assert.deepEqual([r(w0.low), r(w0.high), r(w0.bow.turn * 180 / Math.PI)], [-0.1, 0.1, 90]);
    const back = 5 - Math.sqrt(4.9 * 4.9 - 0.25); const of = (/** @type {any[]} */ ops, /** @type {any} */ from = plan) => { const w = wallsOf(from, ops).find((/** @type {any} */ x) => x.id === 'new-1'); assert.equal(w.opens.length, 1); return openingOf(w.opens[0], w); };
    const file = symbolOf(door).lines; const copy = { tool: 'copy_elements', ids: [70], dx: 10, dy: 0, dz: 0, refs: ['new-1'] }; const got = of([copy]);
    assert.deepEqual([r(got.hole), r(got.lines), got.cut, got.unsure], [r([at(-0.5, -0.1), at(0.5, -0.1), at(0.5, back), at(-0.5, back)].map((p) => [p[0] + 10, p[1]])), r(file.map((/** @type {number[][]} */ l) => l.map((p) => [p[0] + 10, p[1]]))), true, false]);
    assert.deepEqual(r(of([Object.assign({}, copy, { dx: 0, angle: 90, about: [0, 0] })]).lines), r(file.map((/** @type {number[][]} */ l) => l.map((p) => [-p[1], p[0]]))), 'turned a quarter');
    // Mirrored in y = 0 after: the true image with a type that states its hand, else hung at the other end.
    const over = [copy, { tool: 'mirror_elements', ids: ['new-1'], start: [0, 0], end: [1, 0] }]; assert.deepEqual(r(of(over).lines), r(file.map((/** @type {number[][]} */ l) => l.map((p) => [p[0] + 10, -p[1]]))));
    const other = of(over, Object.assign({}, plan, { fills: [Object.assign({}, door, { hand: false })] })).lines[0][0]; const far = at(0.5, 0.1); assert.deepEqual(r(other), r([far[0] + 10, -far[1]]));
    // An axis that is not the wall's middle: the copy lies where the wall's faces do.
    const aside = Object.assign({}, plan, { axes: [Object.assign({}, plan.axes[0], { arc: { center: [0, 0], radius: 5.1 }, pts: on(5.1) })] }); assert.deepEqual(r(of([copy], aside).lines), r(got.lines));
    // Drawn by a step, and given another end: its door stays as far along it.
    const own = [{ tool: 'create_wall', ref: 'new-1', start: [5, 0], through: mid, end: [0, 5], thickness: 0.2, height: 2.7 }, { tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 5 * Math.PI / 4 - 0.5, width: 1, height: 2.1, fill: 'door', type: 'new-9' }];
    const types = [{ ref: 'new-9', operation: 'SINGLE_SWING_LEFT' }]; const typed = (/** @type {any[]} */ ops) => { const w = wallsOf({ axes: [], outlines: [] }, ops)[0]; return openingOf(w.opens[0], w, types); }; assert.deepEqual([r(typed(own).lines), r(typed(own).hole)], [r(file), r(got.hole.map((/** @type {number[]} */ p) => [p[0] - 10, p[1]]))]);
    assert.deepEqual(r(typed(own.concat([{ tool: 'mirror_elements', ids: ['new-1'], start: [0, 0], end: [1, 0] }])).lines), r(file.map((/** @type {number[][]} */ l) => l.map((p) => [p[0], -p[1]]))));
    const longer = wallsOf({ axes: [], outlines: [] }, own.concat([{ tool: 'edit_element', id: 'new-1', end: [-5, 10] }]))[0]; assert.deepEqual([r(longer.bow.radius), r(longer.bow.center), longer.opens[0].offset], [10, [-5, 0], own[1].offset]);
    const wide = Object.assign({}, own[1], { width: 11 }); assert.equal(typed([own[0], wide]), null, 'one that does not fit across the arc');
    return 'ok';
  }, 30000);

  test('wall follow: a door cut by a step is sketched after its type: mirrored with its wall by the other hand, and by its own word where the type states none (P-2071)', async (assert) => {
    await ready(); const { wallsOf } = D.require('data/wall-follow'); const { openingOf } = D.require('viz/plan-marks'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const types = [{ ref: 'new-8', operation: 'SINGLE_SWING_LEFT' }, { ref: 'new-9', operation: 'NOTDEFINED' }]; const mirror = { tool: 'mirror_elements', ids: ['new-1'], start: [0, 0], end: [0, 1] };
    const leaf = (/** @type {any} */ door, /** @type {any[]} */ after = []) => { const w = wallsOf({ axes: [], outlines: [] }, [{ tool: 'create_wall', ref: 'new-1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.7 }, Object.assign({ tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 1, width: 1, height: 2.1, fill: 'door' }, door)].concat(after))[0]; return r(openingOf(w.opens[0], w, types).lines[0]); };
    assert.deepEqual([leaf({ type: 'new-8' }), leaf({ type: 'new-8' }, [mirror]), leaf({ type: 'new-8' }, [mirror, mirror])], [[[1, 0.1], [1, 1.1]], [[-1, 0.1], [-1, 1.1]], [[1, 0.1], [1, 1.1]]]);
    assert.deepEqual([leaf({ type: 'new-9', operation: 'SINGLE_SWING_RIGHT' }), leaf({ type: 'new-9', operation: 'SINGLE_SWING_RIGHT' }, [mirror])], [[[2, 0.1], [2, 1.1]], [[-1, 0.1], [-1, 1.1]]]);
    assert.deepEqual([leaf({ operation: 'SINGLE_SWING_LEFT' }), leaf({ operation: 'SINGLE_SWING_LEFT' }, [mirror])], [[[1, 0], [1, 1]], [[-2, 0], [-2, 1]]], 'without a type its form is kept in the opening');
    return 'ok';
  }, 30000);

  test('wall follow: a door turned with flip_fill lies turned in plan and in 3D before the preview, one of the file, a copy of it and one the steps cut (P-2079)', async (assert) => {
    await ready(); const { wallsOf, shaped, movers } = D.require('data/wall-follow'); const { openingOf } = D.require('viz/plan-marks'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    // A door 1 m wide in the wall along x, flush with its left face and swinging to the left, in an opening from 1 to 2 m.
    const door = { id: 12, guid: 'g12', void: 13, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0.1], angle: 0, operation: 'SINGLE_SWING_LEFT', hand: true, symbol: [[[1, 0.1], [1, 1.1]]] };
    const plan = house({ fills: [door], voids: [{ id: 13, guid: 'g13', wall: 1, low: 0, high: 2.1, ring: [[1, -0.1], [2, -0.1], [2, 0.1], [1, 0.1]] }] }); plan.outlines.push({ id: 12, type: 'IfcDoor', rings: [[[1, 0.05], [2, 0.05], [2, 0.1], [1, 0.1]]] });
    const flip = (/** @type {string} */ way, /** @type {any} */ id = 12) => ({ tool: 'flip_fill', ids: [id], flip: way }); const now = (/** @type {any[]} */ ops) => shaped(plan, wallsOf(plan, ops), ops); const leaf = (/** @type {any[]} */ ops) => { const f = now(ops).fills[0]; return [r(f.origin), Math.abs(r(f.angle * 180 / Math.PI)), f.operation, r(f.symbol[0])]; };
    assert.deepEqual(leaf([flip('side')]), [[2, -0.1], 180, 'SINGLE_SWING_RIGHT', [[1, -0.1], [1, -1.1]]], 'the same end, the other face');
    assert.deepEqual(leaf([flip('hand')]), [[1, 0.1], 0, 'SINGLE_SWING_RIGHT', [[2, 0.1], [2, 1.1]]], 'the other end, the same face');
    assert.deepEqual(leaf([flip('both', 13)]), [[2, -0.1], 180, 'SINGLE_SWING_LEFT', [[2, -0.1], [2, -1.1]]], 'named by its opening');
    assert.deepEqual([now([flip('side')]).outlines.map((x) => [x.id, r(x.rings[0][0])]), now([flip('side'), flip('side')]).fills, now([flip('side')]).axes], [[[12, [1, -0.05]]], [], []], 'its outline too, and turned back it is as it was');
    // Moved along its wall after, and the wall itself moved.
    assert.deepEqual(leaf([flip('side'), { tool: 'transform_elements', ids: [12], dx: 2, dy: 0, dz: 0 }])[3], [[3, -0.1], [3, -1.1]]);
    assert.deepEqual(leaf([flip('side'), { tool: 'transform_elements', ids: [1], dx: 0, dy: 3, dz: 0 }])[3], [[1, 2.9], [1, 1.9]]);
    // In 3D the same places, turned over or half round.
    for (const [ops, over] of /** @type {Array<[any[], boolean]>} */ ([[[flip('side')], true], [[flip('hand')], true], [[flip('both')], false], [[flip('side'), { tool: 'mirror_elements', ids: [1], start: [0, 0], end: [1, 3] }], false], [[flip('hand'), { tool: 'rotate_elements', ids: [1], angle: 30, about: [2, 1] }], true]])) {
      const x = movers(plan, ops).get(12); assert.equal(!!x.over, over); const p0 = x.at([1, 0.1, 0]); assert.deepEqual([r(p0.slice(0, 2)), r(x.at([1, 1.1, 0]).slice(0, 2))], leaf(ops)[3], JSON.stringify(ops[0]));
      const turn = (/** @type {number[]} */ v) => { const y = x.over ? -v[1] : v[1]; return [x.turn[0] * v[0] - x.turn[1] * y, x.turn[1] * v[0] + x.turn[0] * y]; }; const p1 = x.at([1.6, 0.5, 0]); assert.deepEqual(r([p1[0] - p0[0], p1[1] - p0[1]]), r(turn([0.6, 0.4])), 'the turn says the same as the places');
    }
    // A copy made before the flip keeps the door as it was, one made after has it turned; along the wall and with it.
    const copy = { tool: 'copy_elements', ids: [12], dx: 3, dy: 0, dz: 0, refs: ['new-1'] }; const whole = { tool: 'copy_elements', ids: [1], dx: 0, dy: 9, dz: 0, refs: ['new-1'] };
    const drawn = (/** @type {any[]} */ ops, /** @type {any} */ id) => { const w = wallsOf(plan, ops).find((/** @type {any} */ x) => x.id === id); return r(/** @type {any} */ (openingOf(w.opens[0], w)).lines[0]); };
    assert.deepEqual([drawn([copy, flip('side')], 1), drawn([flip('side'), copy], 1), drawn([copy, flip('side', 'new-1')], 1)], [[[4, 0.1], [4, 1.1]], [[4, -0.1], [4, -1.1]], [[4, -0.1], [4, -1.1]]]);
    assert.deepEqual([drawn([whole, flip('hand')], 'new-1'), drawn([flip('hand'), whole], 'new-1')], [[[1, 9.1], [1, 10.1]], [[2, 9.1], [2, 10.1]]]);
    // One the steps cut, by its type's hand, its own word or neither.
    const types = [{ ref: 'new-8', operation: 'SINGLE_SWING_LEFT' }]; const cut = (/** @type {any} */ more, /** @type {string[]} */ flips) => { const w = wallsOf({ axes: [], outlines: [] }, [{ tool: 'create_wall', ref: 'new-1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.7 }, Object.assign({ tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 1, width: 1, height: 2.1, fill: 'door' }, more)].concat(flips.map((f) => flip(f, 'new-2'))))[0]; const got = /** @type {any} */ (openingOf(w.opens[0], w, types)); return [r(got.lines[0]), got.unsure]; };
    assert.deepEqual(['side', 'hand', 'both'].map((f) => cut({ type: 'new-8' }, [f])[0]), [[[1, -0.1], [1, -1.1]], [[2, 0.1], [2, 1.1]], [[2, -0.1], [2, -1.1]]]);
    assert.deepEqual([cut({ operation: 'SINGLE_SWING_LEFT' }, ['side']), cut({ type: 'new-8', side: 'right' }, ['side'])[0], cut({}, ['hand'])], [[[[1, 0], [1, -1]], false], [[2, 0.1], [2, 1.1]], [[[1, 0], [1, 1]], true]]);
    return 'ok';
  }, 30000);

  test('wall follow: a wall of the file mirrored is the wall it then is: its openings and doors, what steps cut in it and move after, and a new form of it (P-2079)', async (assert) => {
    await ready(); const { wallsOf, shaped, movers, follow } = D.require('data/wall-follow'); const { openingOf } = D.require('viz/plan-marks'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const door = { id: 12, guid: 'g12', void: 13, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0.1], angle: 0, operation: 'SINGLE_SWING_LEFT', hand: true, symbol: [[[1, 0.1], [1, 1.1]]] };
    const plan = house({ fills: [door], voids: [{ id: 13, guid: 'g13', wall: 1, low: 0, high: 2.1, ring: [[1, -0.1], [2, -0.1], [2, 0.1], [1, 0.1]] }] });
    // In the line x = 4: from 8 to 0 becomes from 8 to 0 of its images, so that its left lies below.
    const over = { tool: 'mirror_elements', ids: [1], start: [0, -1], end: [8, -1] }; const w = wallsOf(plan, [over])[0]; assert.deepEqual([r(w.pts), w.odd, r(w.now([1, 0.1]))], [[[8, -2], [0, -2]], false, [1, -2.1]]);
    // A door cut by a step before lies where its image does, and one cut after is counted from the new start.
    const cut = { tool: 'create_opening', ref: 'new-1', wall_id: 1, offset: 5, width: 1, height: 2.1, fill: 'door', operation: 'SINGLE_SWING_LEFT' }; const hole = (/** @type {any[]} */ ops) => { const x = wallsOf(plan, ops)[0]; return r(/** @type {any} */ (openingOf(x.opens[0], x)).hole.map((/** @type {number[]} */ p) => p[0]).sort()); };
    assert.deepEqual([hole([cut, over]), hole([over, cut])], [[5, 5, 6, 6], [2, 2, 3, 3]]);
    // Its own door moved along it, before or after, and to another wall.
    const go = { tool: 'transform_elements', ids: [12], dx: 2, dy: 0, dz: 0 }; const leaf = (/** @type {any[]} */ ops) => { const now = shaped(plan, wallsOf(plan, ops), ops); const f = now.fills.find((/** @type {any} */ x) => x.id === 12); return [r(f.symbol[0]), f.operation, f.wall]; };
    assert.deepEqual([leaf([over, go]), leaf([go, over])], [[[[3, -2.1], [3, -3.1]], 'SINGLE_SWING_RIGHT', 1], [[[3, -2.1], [3, -3.1]], 'SINGLE_SWING_RIGHT', 1]]);
    assert.deepEqual(leaf([over, { tool: 'move_opening', id: 12, wall_id: 5, offset: 2 }]), [[[2.9, 3], [1.9, 3]], 'SINGLE_SWING_RIGHT', 5], 'hung at its far end in the wall across, whose left is x = 2.9');
    const back = shaped(plan, wallsOf(plan, [over, over]), [over, over]); assert.deepEqual([back.axes, back.fills, wallsOf(plan, [over, over])[0].over], [[], [], false], 'twice is as it was');
    // The wall lengthened after, in plan and in 3D, and the walls that meet it where it now is.
    const longer = [over, { tool: 'edit_element', id: 1, start: [9, -2] }]; const got = shaped(plan, wallsOf(plan, longer), longer); assert.deepEqual([Math.max(...got.outlines[0].rings[0].map((/** @type {number[]} */ p) => p[0])), r(got.fills[0].symbol[0])], [9, [[1, -2.1], [1, -3.1]]]);
    const m = movers(plan, longer); assert.deepEqual([r(m.get(1).at([8, 0.1, 0])), r(m.get(1).at([0, -0.1, 0])), r(m.get(12).at([1, 0.1, 0])), m.get(12).over], [[9, -2.1, 0], [0, -1.9, 0], [1, -2.1, 0], true]);
    assert.equal(follow(wallsOf(plan, [over]), [1], [0, 1]).error, null);
    return 'ok';
  }, 30000);

  test('wall follow: a curved wall of the file given another form, bent or made straight is drawn anew with its openings, and a door copied along it goes round with it (P-2079)', async (assert) => {
    await ready(); const { wallsOf, shaped } = D.require('data/wall-follow'); const { openingOf } = D.require('viz/plan-marks'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e4) / 1e4 + 0);
    const arc = Array.from({ length: 19 }, (_x, i) => i * Math.PI / 36); const on = (/** @type {number} */ far) => arc.map((a) => [far * Math.cos(a), far * Math.sin(a)]); const k = Math.SQRT1_2;
    const at = (/** @type {number} */ s, /** @type {number} */ c) => [5 * k - k * s - k * c, 5 * k + k * s - k * c]; const middle = (/** @type {number[][]} */ pts) => r([0, 1].map((i) => pts.reduce((n, p) => n + p[i], 0) / pts.length));
    const door = { id: 72, guid: 'g72', void: 71, wall: 70, type: 'IfcDoor', width: 1, origin: at(-0.5, 0.1), angle: 3 * Math.PI / 4, operation: 'SINGLE_SWING_LEFT', hand: true, symbol: [[at(-0.5, 0.1), at(-0.5, 1.1)]] };
    const plan = { axes: [{ id: 70, guid: 'g70', type: 'IfcWall', bent: true, arc: { center: [0, 0], radius: 5 }, pts: on(5) }], outlines: [{ id: 70, guid: 'g70', type: 'IfcWall', top: 3, rings: [on(5.1).concat(on(4.9).reverse())] }],
      voids: [{ id: 71, guid: 'g71', wall: 70, low: 0, high: 2.1, ring: [at(-0.5, -0.1), at(0.5, -0.1), at(0.5, 0.1), at(-0.5, 0.1)] }], fills: [door], apart: [] };
    const now = (/** @type {any[]} */ ops) => shaped(plan, wallsOf(plan, ops), ops);
    // Straight along x: the door at the middle of its length still, square to it.
    const flat = now([{ tool: 'edit_element', id: 70, straight: true, start: [0, 0], end: [8, 0] }]); assert.deepEqual([r(flat.axes[0].pts), flat.axes[0].bent, r(flat.outlines[0].rings[0]), middle(flat.voids[0].ring), r(flat.fills[0].symbol[0])], [[[0, 0], [8, 0]], false, [[0, -0.1], [8, -0.1], [8, 0.1], [0, 0.1]], [4, 0], [[3.5, 0.1], [3.5, 1.1]]]);
    // Twice as large: the door as far from the start along it as before.
    const big = now([{ tool: 'edit_element', id: 70, start: [10, 0], end: [0, 10] }]); const a = Math.PI / 8; assert.deepEqual([r(big.axes[0].arc.radius), middle(big.voids[0].ring), big.fills.length], [10, r([10 * Math.cos(a), 10 * Math.sin(a)]), 1]);
    assert.deepEqual(r(Math.max(...big.outlines[0].rings[0].map((/** @type {number[]} */ p) => Math.hypot(p[0], p[1])))), 10.1);
    // Mirrored: its centre goes too, and shaped after that the door is the image.
    const over = { tool: 'mirror_elements', ids: [70], start: [0, 0], end: [1, 0] }; const turned = now([over]); assert.deepEqual([r(turned.axes[0].arc.center), r(turned.fills[0].symbol[0])], [[0, 0], r(door.symbol[0].map((p) => [p[0], -p[1]]))]);
    const both = now([over, { tool: 'edit_element', id: 70, start: [0, -5], end: [5, 0], thickness: 0.4 }]); assert.deepEqual([r(both.fills[0].symbol[0]), both.fills[0].operation, r(both.voids[0].ring[0])], [r(door.symbol[0].map((p) => [p[0], -p[1]])), 'SINGLE_SWING_RIGHT', r([at(-0.5, -0.2)[0], -at(-0.5, -0.2)[1]])], 'its opening as much deeper as the wall');
    // A straight wall bent.
    const room = house({ fills: [], voids: [{ id: 13, guid: 'g13', wall: 1, low: 0, high: 2.1, ring: [[3.5, -0.1], [4.5, -0.1], [4.5, 0.1], [3.5, 0.1]] }] }); const bend = [{ tool: 'edit_element', id: 1, through: [4, 4] }]; const bent = shaped(room, wallsOf(room, bend), bend);
    assert.deepEqual([r(bent.axes[0].arc), middle(bent.voids[0].ring)], [{ center: [4, 0], radius: 4 }, [4, 4]].map((x, i) => (i ? x : r(x))));
    // Copied along it, turned with it, and moved; one that leaves it is not drawn.
    const spun = { tool: 'copy_elements', ids: [72], dx: 0, dy: 0, dz: 0, angle: 20, about: [0, 0], refs: ['new-1'] }; const opens = (/** @type {any[]} */ ops) => { const w = wallsOf(plan, ops)[0]; return w.opens.map((/** @type {any} */ o) => middle(/** @type {any} */ (openingOf(Object.assign({}, o, { fill: null }), w)).hole).map((v) => Math.round(v * 10) / 10)); };
    const b = 65 * Math.PI / 180; assert.deepEqual(opens([spun]), [[5 * Math.cos(b), 5 * Math.sin(b)].map((v) => Math.round(v * 10) / 10)]); assert.deepEqual(opens([Object.assign({}, spun, { angle: 0, dx: 3 })]), []);
    const drawn = D.require('data/draft-moves').settled([{ tool: 'create_wall', ref: 'new-1', start: [5, 0], through: [5 * k, 5 * k], end: [0, 5], thickness: 0.2, height: 2.7 }, { tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 1, width: 1, height: 2.1, fill: 'door' }, { tool: 'copy_elements', ids: ['new-2'], dx: 0, dy: 0, dz: 0, angle: 20, about: [0, 0], refs: ['new-3'] }, { tool: 'edit_element', id: 'new-1', straight: true, start: [0, 0], end: [5 * Math.PI, 0] }]);
    assert.deepEqual(drawn.filter((/** @type {any} */ o) => o.tool === 'create_opening').map((/** @type {any} */ o) => r(o.offset)), [2.5, r(2 * (1.5 + 5 * Math.PI / 9) - 0.5)]);
    return 'ok';
  }, 30000);

  test('wall follow: in plan a mirrored stair is turned about its placement, a grid has its new axes and a roof its new faces before the preview (P-1306)', async (assert) => {
    await ready(); const { wallsOf, shaped } = D.require('data/wall-follow'); const r = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(r) : Math.round(v * 1e6) / 1e6 + 0);
    const grid = (/** @type {string} */ tag, /** @type {string} */ dir, /** @type {number[][]} */ pts) => ({ id: 60, guid: 'g60', name: 'Nät', tag, dir, pts, at: [1, 0], angle: Math.PI / 2 });
    const plan = house({ placed: { 30: [2, 2, 0] }, grids: [grid('A', 'U', [[0, 0], [0, 6]]), grid('1', 'V', [[0, 0], [8, 0]])], roofs: [{ id: 50, guid: 'g50', shape: 'gable', at: [0, 0], parts: [51, 'g51', 52, 'g52'] }] });
    plan.outlines.push({ id: 31, type: 'IfcStairFlight', whole: 30, rings: [[[2, 2], [5, 2], [5, 3], [2, 3]]] }, { id: 51, type: 'IfcSlab', whole: 50, rings: [[[-0.5, -0.5], [8.5, -0.5], [8.5, 3], [-0.5, 3]]] }, { id: 52, type: 'IfcSlab', whole: 50, rings: [[[8.5, 6.5], [-0.5, 6.5], [-0.5, 3], [8.5, 3]]] });
    const of = (/** @type {any[]} */ ops) => { const now = shaped(plan, wallsOf(plan, ops), ops); return { now, ring: (/** @type {number} */ id) => { const x = now.outlines.find((/** @type {any} */ y) => y.id === id); return x ? r(x.rings) : null; } }; };
    // In the line x = 6: it stands in (10, 2) and runs the other way, its breadth to its own left still.
    const stair = { tool: 'mirror_elements', ids: [30], start: [6, 0], end: [6, 5] };
    assert.deepEqual([of([stair]).ring(31), of([stair, stair]).ring(31)], [[[[10, 2], [7, 2], [7, 1], [10, 1]]], null]);
    // The grid's own x is the storey's y.
    const now = of([{ tool: 'edit_grid', grid: 'g60', changes: [{ tag: 'A', move: [0, -2] }, { remove: '1' }, { tag: 'A', rename: 'B' }, { add: 'v', tag: '2', start: [3, 1], end: [3, -7] }] }]).now.grids;
    assert.deepEqual(now.map((/** @type {any} */ g) => [g.tag, g.dir, r(g.pts)]), [['B', 'U', [[2, 0], [2, 6]]], ['2', 'V', [[0, 3], [8, 3]]]]);
    assert.deepEqual(of([{ tool: 'transform_elements', ids: [60], dx: 1, dy: 1, dz: 0 }]).now.grids.map((/** @type {any} */ g) => [r(g.pts[0]), r(g.at)]), [[[1, 1], [2, 1]], [[1, 1], [2, 1]]]); assert.equal(of([stair]).now.grids, undefined);
    // A roof two metres longer keeps its overhang and its ridge; with more overhang; with a pitch per side; over an L by its edge.
    const box = (/** @type {any} */ rings) => { const p = rings.flat(); return [0, 1].flatMap((k) => [Math.min(...p.map((/** @type {number[]} */ q) => q[k])), Math.max(...p.map((/** @type {number[]} */ q) => q[k]))]); };
    const long = of([{ tool: 'edit_element', id: 50, outline: [[0, 0], [10, 0], [10, 6], [0, 6]] }]); assert.deepEqual([box(long.ring(51)), box(long.ring(52))].sort((a, b) => a[2] - b[2]), [[-0.5, 10.5, -0.5, 3], [-0.5, 10.5, 3, 6.5]]);
    const eaves = of([{ tool: 'edit_element', id: 'g50', overhang: 1 }]); assert.deepEqual([box(eaves.ring(51)), box(eaves.ring(52))].sort((a, b) => a[2] - b[2]), [[-1, 9, -1, 3], [-1, 9, 3, 7]]);
    const hip = of([{ tool: 'edit_element', id: 50, outline: [[0, 0], [8, 0], [8, 6], [0, 6]], pitches: [30, 30, 30, null] }]); assert.deepEqual([hip.ring(51).length, hip.ring(52).length], [1, 2], 'three faces on two slabs');
    const corner = of([{ tool: 'edit_element', id: 50, outline: [[0, 0], [8, 0], [8, 3], [4, 3], [4, 6], [0, 6]], pitches: [30, 30, 30, 30, 30, 30] }]); assert.deepEqual([box(corner.ring(51)), box(corner.ring(52))], [[-0.5, 8.5, -0.5, 6.5], [-0.5, -0.5, -0.5, -0.5]]);
    assert.equal(of([{ tool: 'edit_element', id: 50, base: 3 }]).ring(51), null, 'lifted it looks the same');
    return 'ok';
  }, 30000);

  test('wall follow: in 3D a mirrored wall lies turned over with its door, a room goes with the walls round it, and what the core only turns stays (P-1236)', async (assert) => {
    await ready(); const { wallsOf, follow, movers } = D.require('data/wall-follow'); const to = (m, id, p) => m.get(id).at(p).map((v) => Math.round(v * 1e6) / 1e6 + 0);
    const plan = house({ fills: [{ id: 12, wall: 1, type: 'IfcDoor', width: 1, origin: [1, 0], angle: 0 }] }); const ops = (list) => list.map((s) => Object.assign({ tool: s.tool }, s.args));
    plan.outlines.push({ id: 21, type: 'IfcStairFlight', rings: [[[1, 1], [2, 1], [2, 2], [1, 1]]] }, { id: 40, type: 'IfcSpace', rings: [[[3.1, 0.1], [7.9, 0.1], [7.9, 5.9], [3.1, 5.9], [3.1, 0.1]]] }, { id: 41, type: 'IfcSpace', rings: [[[0.1, 0.1], [2.9, 0.1], [2.9, 5.9], [0.1, 5.9], [0.1, 0.1]]] },
      { id: 42, type: 'IfcCovering', rings: [[[3.1, 0.1], [7.9, 0.1], [7.9, 5.9], [3.1, 5.9], [3.1, 0.1]]] });
    // In the line x = y, then a metre up: (1, 0.1) becomes (0.1, 1); its own turn is a quarter after the sign of y.
    const m = movers(plan, [{ tool: 'mirror_elements', ids: [1, 21], start: [0, 0], end: [2, 2] }, { tool: 'transform_elements', ids: [1], dx: 0, dy: 0, dz: 1 }]);
    assert.deepEqual([[...m.keys()].sort((a, b) => a - b), to(m, 1, [1, 0.1, 0]), to(m, 12, [1.5, 0, 2]), m.get(1).over, m.get(1).turn.map((v) => Math.round(v) + 0)], [[1, 12], [0.1, 1, 1], [0, 1.5, 3], true, [0, 1]]);
    const twice = movers(plan, [{ tool: 'mirror_elements', ids: [1], start: [0, 0], end: [2, 2] }, { tool: 'mirror_elements', ids: [1], start: [0, 0], end: [2, 2] }]); assert.ok(!twice.has(1), 'and back');
    const wide = movers(plan, [{ tool: 'mirror_elements', ids: [1], start: [0, 0], end: [2, 2] }, { tool: 'edit_element', id: 1, thickness: 0.4 }]).get(1); assert.deepEqual([wide.over, wide.at([4, 0.1, 1]).map((/** @type {number} */ v) => Math.round(v * 1e6) / 1e6)], [true, [0.2, 4, 1]], 'and shaped too (P-2079)');
    // The wall between the rooms half a metre east: one room grows, the other shrinks, the covering lies where it lay.
    const n = movers(plan, ops(follow(wallsOf(plan), [5], [0.5, 0]).steps));
    assert.deepEqual([[...n.keys()].sort((a, b) => a - b), to(n, 40, [3.1, 5.9, 2.5]), to(n, 40, [7.9, 0.1, 0]), to(n, 41, [2.9, 0.1, 0])], [[5, 40, 41], [3.6, 5.9, 2.5], [7.9, 0.1, 0], [3.4, 0.1, 0]]);
    const thick = movers(plan, [{ tool: 'edit_element', id: 5, thickness: 0.4 }]); assert.deepEqual([to(thick, 40, [3.1, 0.1, 0]), to(thick, 41, [2.9, 0.1, 0])], [[3.2, 0.1, 0], [2.8, 0.1, 0]], 'thicker');
    assert.ok(!movers(plan, [{ tool: 'transform_elements', ids: [5], dx: 6, dy: 0, dz: 0 }]).has(40), 'a wall past the other side is another room');
  }, 30000);

  test('wall follow: Flytta, Ändpunkter and the distance to the wall beside take the joined walls along as one step to undo, or only the one', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools'); D.require('ui/bearbeta/wall-moves').reset();
    const cs = writeTools.create('follow'); const plan = house();
    let one = /** @type {any} */ (null); let picked = 2;
    const view = { tool: /** @type {any} */ (null), drawn: () => [1, 2, 3, 4, 5], name: 'Plan 1', rayIfc: (x, y) => ({ origin: [x / 100, y / 100, 100], direction: [0, 0, -1] }), pickAt: () => picked, cornerNear: () => null, axisOf: (id) => (plan.axes.find((a) => a.id === id) || {}).pts, select() {}, setSketch() {}, setTool(t) { this.tool = t; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, planOf: () => plan, chosen: () => one, add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const on = bar.snapping.on; bar.snapping.on = false;
    const click = (x, y) => bar.tool.click(x * 100, y * 100, {});
    try {
      bar.use('move');
      assert.equal(bar.el.querySelector('[data-model-tools-follow]').value, 'joined', 'the choice stands among the tool options');
      click(8, 3); click(8, 3); click(9, 3);
      assert.deepEqual(cs.ops.map((o) => [o.tool, o.ids || o.id]), [['transform_elements', [2]], ['edit_element', 1], ['edit_element', 3]]);
      assert.deepEqual([cs.ops[1].end, cs.ops[2].start], [[9, 0], [9, 6]]);
      bar.el.querySelector('[data-model-tools-undo]').click();
      assert.equal(cs.ops.length, 0, 'one press takes all of it back');
      const el = bar.el.querySelector('[data-model-tools-follow]'); el.value = 'one'; el.dispatchEvent(new Event('change'));
      click(8, 3); click(8, 3); click(9, 3);
      assert.deepEqual(cs.ops.map((o) => o.tool), ['transform_elements'], 'only the one');
      bar.el.querySelector('[data-model-tools-undo]').click();
      // The wall chosen alone: the button beside its measures turns the following on again.
      bar.use(''); one = { id: 5, type: 'IfcWall', storey: 'Plan 1', axis: plan.axes[4].pts }; bar.render();
      const button = () => bar.el.querySelector('[data-model-wall-follow]');
      assert.equal(button().getAttribute('pressed'), 'false'); button().click(); assert.equal(button().getAttribute('pressed'), 'true');
      const gap = bar.el.querySelector('[data-model-wall-gap="1"]'); const was = Number(String(gap.value).replace(',', '.'));
      assert.equal(was, 2.8, 'between the faces'); gap.value = '1,8'; gap.dispatchEvent(new Event('change'));
      assert.deepEqual(cs.ops.map((o) => [o.tool, o.dx]), [['transform_elements', -1]]);
      bar.el.querySelector('[data-model-tools-undo]').click();
      // An end taken by its handle and drawn along the wall moves the corner's wall.
      picked = 1; one = null; bar.grab(1, plan.axes[0].pts, 'end'); click(9, 0);
      assert.deepEqual(cs.ops.map((o) => [o.tool, o.ids || o.id]), [['transform_elements', [2]], ['edit_element', 1], ['edit_element', 3]]);
      // Walls still in Ändringar are taken in the plan and moved in the same way, by their steps' refs.
      cs.ops.length = 0; const refs = [[[20, 0], [24, 0]], [[24, 0], [24, 3]]].map(([start, end]) => writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start, end, height: 2.6, thickness: 0.2 }).ref);
      picked = /** @type {any} */ (null); view.draftAt = () => ({ ref: refs[1], pts: [[24, 0], [24, 3]] });
      bar.use('move'); click(24, 2); click(24, 2); click(25, 2);
      assert.deepEqual(cs.ops.slice(2).map((o) => [o.tool, o.ids || o.id, o.end || o.dx]), [['transform_elements', [refs[1]], 1], ['edit_element', refs[0], [25, 0]]]);
    } finally { D.require('ui/bearbeta/wall-moves').reset(); bar.snapping.on = on; bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('gable walls: those that end below a pitched roof are found, not those along the eaves or inside, and one press brings them up (G29)', async (assert) => {
    await ready(); await new Promise((resolve, reject) => D.ensure(['kontrollera'], resolve).catch(reject));
    const { below } = D.require('data/gable-walls'); const { roofFaces } = D.require('data/plan-draft');
    const list = house().axes.map((a) => ({ id: a.id, pts: a.pts, top: 2.6 })); const outline = [[-0.1, -0.1], [8.1, -0.1], [8.1, 6.1], [-0.1, 6.1]];
    assert.deepEqual(below(roofFaces({ shape: 'gable', pitch: 30, outline, overhang: 0.4 }, null), list, null), [2, 4], 'the ridge along the longer side: the short walls');
    assert.deepEqual(below(roofFaces({ shape: 'hip', pitch: 30, outline, overhang: 0.4 }, null), list, null), [], 'a hipped roof has none');
    assert.deepEqual(below(roofFaces({ shape: 'gable', pitch: 30, outline, overhang: 0.4 }, null), list.map((w) => Object.assign({}, w, { top: 4.5 })), 2.6), [], 'walls that reach it already');
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('gables'); const plan = house(); for (const o of plan.outlines) o.top = 2.6;
    const kit = { add: (tool, args) => !(writeTools.call(cs, tool, args) || {}).error, ops: () => cs.ops, render() {}, plans: () => [{ key: 'Plan 1', names: ['Plan 1'], plan, elevation: 0 }] };
    const offer = D.require('ui/bearbeta/roof-gables').create(kit);
    const made = writeTools.call(cs, 'create_roof', { storey: 'Plan 1', shape: 'gable', outline, pitch: 30, overhang: 0.4, thickness: 0.2 });
    offer.made(made.ref);
    for (let i = 0; i < 100 && !offer.field(); i++) await new Promise((r) => setTimeout(r, 20));
    const button = /** @type {any} */ (offer.field()); assert.equal(button.getAttribute('data-model-tools-gables'), '2');
    // Of the toasts on the page, those of other tests among them, the one with this offer.
    /** @type {any} */ (Array.from(document.querySelectorAll('.dm-toast dm-button')).find((b) => String(/** @type {any} */ (b).label || b.textContent).includes(D.require('ui/base').t('model.edit.gables.do')))).click();
    assert.deepEqual([cs.ops[1].tool, cs.ops[1].ids, cs.ops[1].to, offer.field()], ['extend_walls', [2, 4], made.ref, null]);
  }, 30000);
})();
