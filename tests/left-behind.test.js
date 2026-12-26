// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a wall moved leaves behind (data/left-behind): the roof over it (P-1243) and the finishes of the rooms along it (P-1249), and the lines
 * about them under the steps (ui/bearbeta/near-notes).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  /** A house of 10 × 8 m: its walls 1–4 from the south, counter-clockwise, an inner wall 5, a gable roof 50 of the slabs 51 and 52 with half a metre's overhang, and two rooms, of which 7 has a flooring. */
  const plan = () => ({ name: 'Plan 1', axes: [[1, [0.15, 0.15], [9.85, 0.15]], [2, [9.85, 0.15], [9.85, 7.85]], [3, [9.85, 7.85], [0.15, 7.85]], [4, [0.15, 7.85], [0.15, 0.15]], [5, [5, 0.15], [5, 7.85]]].map(([id, a, b]) => ({ id, guid: 'g' + id, type: 'IfcWall', name: 'V' + id, pts: [a, b] })),
    outlines: [{ id: 51, type: 'IfcSlab', whole: 50, rings: [[[-0.5, -0.5], [10.5, -0.5], [10.5, 4], [-0.5, 4]]] }, { id: 52, type: 'IfcSlab', whole: 50, rings: [[[-0.5, 4], [10.5, 4], [10.5, 8.5], [-0.5, 8.5]]] },
      { id: 6, type: 'IfcSpace', name: '1', called: 'Hall', rings: [[[0.3, 0.3], [4.95, 0.3], [4.95, 7.7], [0.3, 7.7]]] }, { id: 7, type: 'IfcSpace', name: '2', called: 'Kök', rings: [[[5.05, 0.3], [9.7, 0.3], [9.7, 7.7], [5.05, 7.7]]] }],
    fits: [{ to: 50, guid: 'gRoof', name: 'Tak', roof: true, parts: [51, 'gA', 52, 'gB'], types: [], walls: [1, 2, 3, 4].map((id) => ({ id, guid: 'g' + id, name: '' })) }], roofs: [{ id: 50, guid: 'gRoof', name: 'Tak', parts: [51, 'gA', 52, 'gB'] }], covered: [{ space: 7, coverings: [70, 'gC'] }] });
  const ring = [[0, 0], [10, 0], [10, 8], [0, 8]];
  const move = (/** @type {any[]} */ ids, /** @type {number} */ dx, dy = 0) => ({ tool: 'transform_elements', ids, dx, dy, dz: 0 });
  /** The gable to the east moved, and the walls joined to it after it. */
  const gable = (/** @type {number} */ d) => [move([2], d), { tool: 'edit_element', id: 1, end: [9.85 + d, 0.15] }, { tool: 'edit_element', id: 3, start: [9.85 + d, 7.85] }];

  test('left behind: a roof follows the walls that are moved from under its sides, and stands for all else (P-1243)', async (assert) => {
    await ready(); const { roofs, follows } = D.require('data/left-behind');
    const out = roofs(gable(1), plan()); assert.deepEqual(out.map((/** @type {any} */ x) => [x.to, x.name, x.ring, x.fitted]), [[50, 'Tak', null, [1, 2, 3, 4]]]);
    assert.deepEqual(follows(ring, out[0].moves), [[0, 0], [11, 0], [11, 8], [0, 8]], 'out'); assert.deepEqual(follows(ring, roofs(gable(-2), plan())[0].moves), [[0, 0], [8, 0], [8, 8], [0, 8]], 'and in');
    const on = (/** @type {any[]} */ ...ops) => roofs(ops, plan()).length;
    assert.deepEqual([on(move([5], 1)), on({ tool: 'edit_element', id: 5, end: [5, 6] }), on(...gable(1), ...gable(-1)), on(move([1, 2, 3, 4, 5, 50], 3)), on({ tool: 'edit_element', id: 1, name: 'Ny' })], [0, 0, 0, 0, 0], 'an inner wall, one made shorter, one moved back, the whole house, a name');
    assert.equal(on(...gable(1), { tool: 'edit_element', id: 'gRoof', outline: [[0, 0], [11, 0], [11, 8], [0, 8]] }), 0, 'the roof has followed');
    assert.equal(on(...gable(1), { tool: 'delete_elements', ids: [50] }), 0, 'the roof is gone');
    // The roof moved with its house first: the outline the core reads from the file is moved as far.
    const after = roofs([move([1, 2, 3, 4, 5, 50], 3), move([2], 1)], plan())[0]; assert.deepEqual([after.at.slice(4), follows(ring.map((p) => [p[0] + 3, p[1]]), after.moves)], [[3, 0], [[3, 0], [14, 0], [14, 8], [3, 8]]]);
    // With the plan of the preview, which has the steps already.
    const seen = plan(); seen.axes[1].pts = [[10.85, 0.15], [10.85, 7.85]]; seen.axes[0].pts[1] = [10.85, 0.15]; seen.axes[2].pts[0] = [10.85, 7.85];
    assert.deepEqual(follows(ring, roofs(gable(1), seen, { taken: 3 })[0].moves), [[0, 0], [11, 0], [11, 8], [0, 8]], 'previewed');
    // Drawn in the same change set, by its refs: the outline is the step's. An outline that no side can follow is only told of.
    const at = [[0.15, 0.15], [9.85, 0.15], [9.85, 7.85], [0.15, 7.85]]; const drawn = /** @type {any[]} */ (at.map((p, i) => ({ tool: 'create_wall', ref: 'new-' + (i + 1), start: p, end: at[(i + 1) % 4] }))).concat([{ tool: 'create_roof', ref: 'new-5', name: 'T', outline: ring, pitches: [30, null, 30, null] }, { tool: 'extend_walls', ids: ['new-1', 'new-2'], to: 'new-5' }]);
    const own = roofs(drawn.concat([move(['new-2'], 1.5)]), null)[0]; assert.deepEqual([own.to, own.outline, own.pitches, own.fitted], ['new-5', [[0, 0], [11.5, 0], [11.5, 8], [0, 8]], [30, null, 30, null], ['new-1', 'new-2']]);
    assert.deepEqual(roofs(drawn.concat([move(['new-2'], -12)]), null).map((/** @type {any} */ x) => x.outline), [null], 'moved out past the other gable: only told of');
    return 'ok';
  }, 30000);

  test('left behind: a roof on a storey of its own, one turned or mirrored with its house, and a wall turned at its end before the preview (P-1287)', async (assert) => {
    await ready(); const { roofs, follows, lain, beyond } = D.require('data/left-behind'); const round = (/** @type {any} */ r) => r && r.map((/** @type {number[]} */ p) => p.map((v) => Math.round(v * 1000) / 1000 + 0));
    // The roof on the storey Tak, over the walls of Plan 1: found from its own storey, with the walls cut by it below.
    const whole = plan(); const below = /** @type {any} */ (Object.assign(whole, { building: 1, frame: { origin: [0, 0, 0], angle: 0 } })); const own = (/** @type {any} */ x) => x.whole === 50;
    const top = /** @type {any} */ ({ name: 'Tak', building: 1, frame: { origin: [0, 0, 3], angle: 0 }, axes: [], outlines: whole.outlines.filter(own), roofs: whole.roofs }); below.outlines = whole.outlines.filter((x) => !own(x)); below.roofs = [];
    const of = (/** @type {any} */ p, /** @type {any[]} */ ops) => roofs(ops, p, { near: beyond(p, [below, top]), on: (/** @type {any} */ op) => op.storey === p.name });
    const [up] = of(top, gable(1)); assert.deepEqual([up.to, up.seen, up.fitted, follows(ring, up.moves)], [50, true, [1, 2, 3, 4], [[0, 0], [11, 0], [11, 8], [0, 8]]]); assert.deepEqual(of(below, gable(1)).map((/** @type {any} */ x) => [x.to, x.seen]), [[50, false]], 'from below only by the walls it cuts');
    assert.deepEqual(of(top, [move([5], 1)]), []); below.fits = []; assert.deepEqual([of(top, gable(1)).length, of(below, gable(1)).length], [1, 0], 'also a roof that no wall is cut by');
    // Turned a quarter about the corner with its house: north is where east was.
    const all = [1, 2, 3, 4, 5, 50]; const quarter = { tool: 'rotate_elements', ids: all, angle: 90, about: [0, 0] }; assert.deepEqual(roofs([quarter], plan()), [], 'the whole house turned');
    const turned = roofs([quarter, move([2], 0, 1)], plan())[0]; assert.deepEqual(round(follows(lain(ring, turned.at).ring, turned.moves)), [[0, 0], [0, 11], [-8, 11], [-8, 0]]);
    // Mirrored in x = 20: the outline runs the other way round, and each side keeps its pitch.
    const mirror = { tool: 'mirror_elements', ids: all, start: [20, 0], end: [20, 8] }; assert.deepEqual(roofs([mirror], plan()), []);
    const over = roofs([mirror, move([2], -1)], plan())[0]; const lies = lain(ring, over.at, [30, null, 35, 40]); assert.deepEqual([round(lies.ring), lies.pitches], [[[40, 8], [30, 8], [30, 0], [40, 0]], [35, null, 30, 40]]);
    assert.deepEqual(round(follows(lies.ring, over.moves)), [[40, 8], [29, 8], [29, 0], [40, 0]]);
    // A wall turned at its end: known after the preview too when the lines before it are.
    const bent = [{ tool: 'edit_element', id: 2, end: [10.85, 7.85] }, { tool: 'edit_element', id: 3, start: [10.85, 7.85] }]; const seen = plan(); seen.axes[1].pts = [[9.85, 0.15], [10.85, 7.85]]; seen.axes[2].pts = [[10.85, 7.85], [0.15, 7.85]];
    const first = roofs(bent, plan())[0]; assert.ok(first && follows(ring, first.moves), 'before'); assert.deepEqual(roofs(bent, seen, { taken: 2 }), [], 'not known by the preview alone');
    const before = new Map(plan().axes.map((a) => [String(a.id), a.pts])); assert.deepEqual(follows(ring, roofs(bent, seen, { taken: 2, before })[0].moves), follows(ring, first.moves));
    return 'ok';
  }, 30000);

  test('left behind: the rooms with finishes along a moved wall, until those are fitted (P-1249)', async (assert) => {
    await ready(); const { rooms } = D.require('data/left-behind'); const of = (/** @type {any[]} */ ...ops) => { const x = rooms(ops, plan()); return x && [x.ids, x.names]; };
    assert.deepEqual(of(move([2], 1)), [[7], ['Kök']]); assert.deepEqual(of(move([5], 1)), [[7], ['Kök']], 'the hall has no finishes'); assert.equal(of(move([4], -1)), null, 'nor does the wall lie along the kitchen');
    const update = (/** @type {any} */ id) => ({ tool: 'update_coverings', ids: [id] });
    assert.deepEqual([of(move([2], 1), update(7)), of(move([2], 1), update('gC')), of(update(7), move([2], 1))], [null, null, [[7], ['Kök']]], 'by the room or its flooring, and not before the move');
    assert.deepEqual(of({ tool: 'create_coverings', ids: [6], predefined_type: 'FLOORING', refs: ['new-1'] }, move([5], 1)), [[7, 6], ['Kök', 'Hall']], 'one laid in the same change set');
    assert.deepEqual(of(move([5], 1), { tool: 'create_coverings', ids: [6], predefined_type: 'FLOORING', refs: ['new-1'] }), [[7], ['Kök']], 'or after the move');
    return 'ok';
  }, 30000);

  /** The house on a ground slab at its outer faces, with a floor in the kitchen, strip footings under the south and the east wall, and a terrace. */
  const grounds = () => { const p = /** @type {any} */ (plan()); p.outlines.push({ id: 80, guid: 'gSlab', type: 'IfcSlab', name: 'Platta', rings: [[[0, 0], [10, 0], [10, 8], [0, 8]]] }, { id: 81, type: 'IfcSlab', name: 'Golv', rings: [[[5.05, 0.3], [9.7, 0.3], [9.7, 7.7], [5.05, 7.7]]] },
    { id: 82, type: 'IfcFooting', name: 'Sula', rings: [[[-0.15, -0.15], [10.15, -0.15], [10.15, 0.45], [-0.15, 0.45]]] }, { id: 83, type: 'IfcFooting', name: '', rings: [[[9.55, 0.45], [10.15, 0.45], [10.15, 7.55], [9.55, 7.55]]] }, { id: 84, type: 'IfcSlab', name: 'Terrass', rings: [[[10.4, 0], [14, 0], [14, 8], [10.4, 8]]] }, { id: 85, type: 'IfcSlab', name: 'Vilplan', whole: 86, rings: [[[9, 1], [9.7, 1], [9.7, 2], [9, 2]]] }); return p; };

  test('left behind: slabs, floors and footings follow the walls along their sides', async (assert) => {
    await ready(); const { bases, laid } = D.require('data/left-behind'); const of = (/** @type {any[]} */ ...ops) => bases(ops, grounds()).map((/** @type {any} */ x) => [x.to, x.next]);
    assert.deepEqual(of(...gable(1)), [[80, [[0, 0], [11, 0], [11, 8], [0, 8]]], [81, [[5.05, 0.3], [10.7, 0.3], [10.7, 7.7], [5.05, 7.7]]], [82, [[-0.15, -0.15], [11.15, -0.15], [11.15, 0.45], [-0.15, 0.45]]], [83, [[10.55, 0.45], [11.15, 0.45], [11.15, 7.55], [10.55, 7.55]]]], 'neither the terrace nor the stair\'s landing');
    assert.deepEqual(of(move([5], 0.5)), [[81, [[5.55, 0.3], [9.7, 0.3], [9.7, 7.7], [5.55, 7.7]]]], 'the floor alone along the inner wall'); assert.deepEqual(of(move([1, 2, 3, 4, 5, 80, 81, 82, 83], 3)), [], 'the whole house');
    assert.deepEqual(of(move([80], 0.2)), [], 'a slab moved by itself: no wall has left it'); assert.deepEqual(of(move([80], 1), ...gable(1)).map((/** @type {any} */ x) => x[0]).includes(80), true, 'until one is moved');
    assert.deepEqual(of(...gable(1), { tool: 'edit_element', id: 'gSlab', outline: [[0, 0], [11, 0], [11, 8], [0, 8]] }).map((/** @type {any} */ x) => x[0]), [81, 82, 83], 'the slab has followed');
    const found = bases(gable(1), grounds()); const by = (/** @type {number} */ id) => found.find((/** @type {any} */ x) => x.to === id);
    assert.deepEqual(laid(by(80), null), [{ tool: 'edit_element', args: { id: 80, outline: [[0, 0], [11, 0], [11, 8], [0, 8]] } }]); assert.deepEqual(laid(by(83), { along: 'z', shape: { profile: 'rectangle', x: 7.1, y: 0.6 } }), [{ tool: 'transform_elements', args: { ids: [83], dx: 1, dy: 0, dz: 0 } }], 'moved as it is');
    assert.deepEqual(laid(by(82), { along: 'z', shape: { profile: 'rectangle', x: 10.3, y: 0.6 } }), [{ tool: 'edit_element', args: { id: 82, shape: { x: 11.3 } } }, { tool: 'transform_elements', args: { ids: [82], dx: 0.5, dy: 0, dz: 0 } }], 'a box stays one');
    assert.deepEqual(laid(by(82), { along: 'x', start: [10.15, 0.15], end: [-0.15, 0.15] }), [{ tool: 'edit_element', args: { id: 82, start: [11.15, 0.15], end: [-0.15, 0.15] } }], 'one along its axis runs as it ran');
    const holed = grounds(); holed.outlines.find((/** @type {any} */ x) => x.id === 80).rings.push([[2, 2], [3, 2], [3, 3]]); assert.equal(bases(gable(1), holed)[0].next, null, 'one with a hole in its outline is only told of');
    // Drawn in the same change set, and with the plan of a preview that has the steps.
    const drawn = [{ tool: 'create_slab', ref: 'new-1', name: 'P', outline: ring }, ...gable(1)]; assert.deepEqual(bases(drawn, plan()).map((/** @type {any} */ x) => [x.to, x.next[1]]), [['new-1', [11, 0]]]);
    const made = grounds(); made.outlines = made.outlines.filter((/** @type {any} */ x) => x.id === 82); made.axes[1].pts = [[10.85, 0.15], [10.85, 7.85]]; made.axes[0].pts[1] = [10.85, 0.15]; made.axes[2].pts[0] = [10.85, 7.85];
    const after = bases([{ tool: 'create_footings', ids: [1], type: 'T', refs: ['new-1'] }, ...gable(1)], made, { taken: 4, own: (/** @type {string} */ id) => (id === '82' ? 'new-1' : null) }); assert.deepEqual(after.map((/** @type {any} */ x) => [x.to, laid(x, null)[0].args]), [['new-1', { id: 'new-1', start: [-0.15, 0.15], end: [11.15, 0.15] }]], 'by its ref');
    return 'ok';
  }, 30000);

  test('left behind: the note on walls under a roof goes when a later step fits them (G378)', async (assert) => {
    const { stillSaid } = D.require('data/left-behind'); const note = "wall #1 'V1' keeps the shape it had under roof #80 'Tak' before it changed: roof #80 comes down to 1.2 m above the base of wall #1: the wall must stand wholly under the roof. Fit it with {\"tool\": \"extend_walls\", \"ids\": [\"gWall\"], \"to\": \"gRoof\"}"; const roof = { tool: 'edit_element', id: 80, outline: [[0, 0]] }; const fit = { tool: 'extend_walls', ids: [1], to: 80 };
    assert.deepEqual([[roof], [roof, fit], [fit, roof], [roof, Object.assign({}, fit, { to: 81 })]].map((ops) => stillSaid([note, 'other'], ops).length), [2, 1, 2, 2]);
    // The roof by its GlobalId, or by a slab of it, on either side (P-1993).
    const read = [{ roofs: [{ id: 80, guid: 'gRoof', parts: [81, 'gSlab'] }], outlines: [{ id: 90, guid: 'gOther', type: 'IfcRoof' }] }];
    const by = (/** @type {any} */ a, /** @type {any} */ b) => stillSaid([note], [Object.assign({}, roof, { id: a }), Object.assign({}, fit, { to: b })], read).length;
    assert.deepEqual([by('gRoof', 80), by(80, 'gRoof'), by(81, 'gSlab'), by('gSlab', 80), by(80, 'gOther'), by('gRoof', 90)], [0, 0, 0, 0, 1, 1]);
    return 'ok';
  });

  test('left behind: footings made longer and moved together are not told of again, before the preview or after it (G378)', (assert) => {
    const behind = D.require('data/left-behind');
    const strip = (/** @type {number[]} */ a, /** @type {number[]} */ c, /** @type {number} */ w) => { const d = Math.hypot(c[0] - a[0], c[1] - a[1]); const n = [-(c[1] - a[1]) / d * w / 2, (c[0] - a[0]) / d * w / 2]; const r = [[a[0] - n[0], a[1] - n[1]], [c[0] - n[0], c[1] - n[1]], [c[0] + n[0], c[1] + n[1]], [a[0] + n[0], a[1] + n[1]]]; return r.concat([r[0]]); };
    const house = (/** @type {number} */ x) => { const c = [[0, 0], [x, 0], [x, 8], [0, 8]]; const lines = c.map((p, i) => [p, c[(i + 1) % 4]]);
      return { name: 'P', frame: { origin: [0, 0, 0], angle: 0 }, axes: lines.map((pts, i) => ({ id: i + 1, type: 'IfcWall', pts })),
        outlines: lines.flatMap(([a, e], i) => [{ id: i + 1, type: 'IfcWall', rings: [strip(a, e, 0.3)] }, { id: i + 11, type: 'IfcFooting', name: 'Grundsula', rings: [strip(a, e, 0.6)] }]) }; };
    const was = house(10); const ops = [{ tool: 'transform_elements', ids: [2], dx: 1, dy: 0, dz: 0 }];
    assert.deepEqual(behind.bases(ops, was, { near: [] }).map((x) => x.to), [11, 12, 13]);
    const all = ops.concat(/** @type {any} */ ([{ tool: 'edit_element', id: 11, shape: { x: 11 } }, { tool: 'edit_element', id: 13, shape: { x: 11 } }, { tool: 'transform_elements', ids: [11, 13], dx: 0.5, dy: 0, dz: 0 }, { tool: 'transform_elements', ids: [12], dx: 1, dy: 0, dz: 0 }]));
    assert.deepEqual(behind.bases(all, was, { near: [] }), [], 'before the preview');
    const before = new Map(was.axes.map((a) => [String(a.id), a.pts]));
    assert.deepEqual(behind.bases(all, house(11), { near: [], taken: all.length, before, was: behind.stood(was) }), [], 'and after it');
  });

  test('left behind: a floor on the walls of the storey below, footings under those of the one above, and footings the steps have just made (P-1302)', async (assert) => {
    await ready(); const { bases, beyond, laid } = D.require('data/left-behind'); const frame = (/** @type {number} */ z, x = 0) => ({ origin: [x, 0, z], angle: 0 }); const box = (/** @type {number} */ id, /** @type {string} */ type, /** @type {number} */ d) => ({ id, type, name: '', rings: [[[-d, -d], [10 + d, -d], [10 + d, 8 + d], [-d, 8 + d]]] });
    const below = Object.assign({ building: 1 }, plan(), { frame: frame(0) }); const above = /** @type {any} */ ({ name: 'Plan 2', building: 1, frame: frame(3), axes: [], outlines: [box(180, 'IfcSlab', 0)] });
    const ground = /** @type {any} */ ({ name: 'Grund', building: 1, frame: frame(-1), axes: [], outlines: [{ id: 190, type: 'IfcFooting', name: 'Sula', rings: [[[9.55, 0.45], [10.15, 0.45], [10.15, 7.55], [9.55, 7.55]]] }] }); const all = [below, above, ground];
    const of = (/** @type {any} */ p, /** @type {any[]} */ ops, list = all) => bases(ops, p, { near: beyond(p, list), on: (/** @type {any} */ op) => op.storey === p.name }).map((/** @type {any} */ x) => [x.to, x.next && x.next[1]]);
    assert.deepEqual([beyond(below, all).map((/** @type {any} */ x) => [x.plan.name, x.rank]), beyond(above, all).map((/** @type {any} */ x) => x.plan.name), beyond(ground, all).map((/** @type {any} */ x) => x.plan.name)], [[['Grund', 1]], ['Plan 1'], ['Plan 1']], 'above only for a storey without walls');
    assert.deepEqual([of(above, gable(1)), of(ground, gable(1))], [[[180, [11, 0]]], [[190, [11.15, 0.45]]]]);
    above.axes = below.axes.map((/** @type {any} */ x) => Object.assign({}, x, { id: x.id + 100, guid: 'h' + x.id })); assert.deepEqual([of(above, gable(1)), of(above, [move([102], 1)])], [[], [[180, [11, 0]]]], 'its own walls hold it');
    assert.deepEqual([beyond(above, [Object.assign({}, below, { building: 2 }), Object.assign({}, below, { frame: frame(0, 5) })]), of(above, gable(1), [above])], [[], []], 'another building, or drawn from another point');
    // Footings of steps that no preview has made: as the core lays them, the longer wall's past the corner and the shorter one's short of it.
    const foot = (/** @type {any} */ more) => Object.assign({ tool: 'create_footings', ids: [1, 2, 5], refs: ['new-1', 'new-2', 'new-3'], name: null }, more); const got = bases([foot({ width: 0.6, depth: 0.3 }), ...gable(1)], plan());
    assert.deepEqual(got.map((/** @type {any} */ x) => [x.to, x.ring]), [['new-1', [[0.15, -0.15], [10.15, -0.15], [10.15, 0.45], [0.15, 0.45]]], ['new-2', [[10.15, 0.45], [10.15, 7.85], [9.55, 7.85], [9.55, 0.45]]]], 'not the inner wall, which stands still');
    assert.deepEqual(got.map((/** @type {any} */ x) => laid(x, null)), [[{ tool: 'edit_element', args: { id: 'new-1', shape: { x: 11 } } }, { tool: 'transform_elements', args: { ids: ['new-1'], dx: 0.5, dy: 0, dz: 0 } }], [{ tool: 'transform_elements', args: { ids: ['new-2'], dx: 1, dy: 0, dz: 0 } }]], 'a box stays a box');
    // Laid by those steps they lie under their walls, and are offered again when a wall moves on, before any preview.
    const steps = (/** @type {any[]} */ list) => list.flatMap((x) => laid(x, null)).map((s) => Object.assign({ tool: s.tool }, s.args)); const once = [foot({ width: 0.6, depth: 0.3 }), ...gable(1)]; const fitted = once.concat(steps(got)); assert.deepEqual(bases(fitted, plan()), []);
    assert.deepEqual(bases(fitted.concat([move([2], 1)]), plan()).map((/** @type {any} */ x) => [x.to, x.next]), [['new-1', [[0.15, -0.15], [12.15, -0.15], [12.15, 0.45], [0.15, 0.45]]], ['new-2', [[12.15, 0.45], [12.15, 7.85], [11.55, 7.85], [11.55, 0.45]]]]);
    // An end that no other footing of the step meets goes as far as the wall's body, past the middle of the corner (P-3031).
    const cornered = plan(); cornered.outlines.push(/** @type {any} */ ({ id: 1, type: 'IfcWall', name: 'V1', rings: [[[0, 0], [10, 0], [9.7, 0.3], [0.3, 0.3]]] }));
    assert.deepEqual(bases([foot({ width: 0.6, depth: 0.3 }), ...gable(1)], cornered)[0].ring, [[0, -0.15], [10.15, -0.15], [10.15, 0.45], [0, 0.45]]);
    const typed = foot({ type: 'new-9' }); assert.deepEqual(bases([typed, ...gable(1)], plan(), { width: (/** @type {any} */ ref) => (ref === 'new-9' ? 0.6 : null) }).map((/** @type {any} */ x) => laid(x, null)[0].args), [{ id: 'new-1', start: [0.15, 0.15], end: [11.15, 0.15] }, { ids: ['new-2'], dx: 1, dy: 0, dz: 0 }]);
    assert.deepEqual(bases([typed, ...gable(1)], plan()), [], 'a type whose width is not known waits for the preview');
    return 'ok';
  }, 30000);

  test('left behind: the claddings whose ends or holes are no longer the wall\'s', async (assert) => {
    await ready(); const { clads } = D.require('data/left-behind'); const p = /** @type {any} */ (plan()); p.clad = [1, 2, 4].map((id) => ({ wall: id, coverings: [90 + id, 'gB' + id] }));
    const of = (/** @type {any[]} */ ...ops) => { const x = clads(ops, p); return x && x.ids; }; const fit = (/** @type {any[]} */ ...ids) => ({ tool: 'update_coverings', ids });
    assert.deepEqual([of(...gable(1)), of(move([1, 2, 3, 4, 5], 3)), of(move([5], 1)), of({ tool: 'edit_element', id: 3, end: [0, 7.85] })], [[1], null, null, [4]], 'the one made longer, not the gable, which took its corners along; the whole house; an inner wall between its ends; the neighbour of one made longer');
    assert.deepEqual(of(move([2], 1)), [1, 2], 'a gable moved by itself'); assert.deepEqual([of(...gable(1), fit(1, 2)), of(...gable(1), fit('gB1', 92)), of(...gable(1), fit(1)), of(fit(1, 2), ...gable(1))], [null, null, null, [1]], 'by the wall or its cladding, and not before the move');
    assert.deepEqual([of({ tool: 'create_opening', wall_id: 'g4', offset: 1, width: 1, height: 1 }), of({ tool: 'create_opening', wall_id: 3, offset: 1, width: 1, height: 1 }), of({ tool: 'edit_element', id: 2, thickness: 0.4 }), of({ tool: 'delete_elements', ids: [92] }, { tool: 'edit_element', id: 2, thickness: 0.4 })], [[4], null, [2], null], 'an opening, a new thickness, one deleted');
    assert.deepEqual(of({ tool: 'create_coverings', ids: [3], predefined_type: 'CLADDING', refs: ['new-1'] }, { tool: 'create_opening', wall_id: 3 }), [3], 'one laid in the same change set');
    // A wall of another height: what reached its top goes on to it, a plinth stays, and what a door or a window in it does.
    const q = /** @type {any} */ (plan()); q.clad = [{ wall: 1, coverings: [91, 'gB1', 95, 'gB5'], reach: { 91: 1, 95: 0.15 } }, { wall: 2, coverings: [92, 'gB2'], reach: { 92: 1 } }]; q.fills = [{ id: 60, guid: 'gDoor', wall: 1, void: 61 }]; q.voids = [{ id: 61, guid: 'gHole', wall: 1 }, { id: 62, guid: 'gBare', wall: 2 }];
    const say = (/** @type {any[]} */ ops, o = {}, at = q) => { const x = clads(ops, at, o); return x && [x.ids, x.tall, x.walls]; }; const high = (/** @type {any} */ id) => ({ tool: 'edit_element', id, height: 3 });
    assert.deepEqual([say([high(1)]), say([high('g2')]), say([{ tool: 'extend_walls', ids: [1, 2, 3], to: 50 }]), say([high(3)]), say([high(1), { tool: 'update_coverings', ids: [91], under_slab: true }])], [[[], [91], 1], [[], [92], 1], [[], [91, 92], 2], null, null]);
    assert.deepEqual([say([...gable(1), high(1)]), say([{ tool: 'edit_element', id: 2, thickness: 0.4, height: 3 }]), say([{ tool: 'delete_elements', ids: ['gB1'] }, high(1)])], [[[1], [91], 1], [[], [92], 1], null], 'also longer: both; thicker as well, and only the plinth left');
    assert.deepEqual([say([{ tool: 'create_coverings', ids: [3], predefined_type: 'CLADDING', refs: ['new-1'], height: null }, high(3)]), say([{ tool: 'create_coverings', ids: [3], predefined_type: 'CLADDING', refs: ['new-1'], top: 0.4 }, high(3)])], [[[], ['new-1'], 1], null], 'made in the same change set');
    for (const step of [{ tool: 'edit_element', id: 'gDoor', offset: 2 }, { tool: 'edit_element', id: 61, width: 1.2 }, { tool: 'edit_element', id: 60, height: 2.3 }, { tool: 'swap_fill', id: 60, fill: 'window' }, { tool: 'transform_elements', ids: [60], dx: 1, dy: 0, dz: 0 }, { tool: 'delete_elements', ids: ['gHole'] }]) assert.deepEqual(say([step]), [[1], [], 1], JSON.stringify(step));
    assert.deepEqual([say([{ tool: 'delete_elements', ids: [60] }]), say([{ tool: 'edit_element', id: 60, name: 'D1' }]), say([{ tool: 'move_opening', id: 60, wall_id: 2 }]), say([{ tool: 'move_opening', id: 60, wall_id: 3 }]), say([{ tool: 'delete_elements', ids: [1, 61] }])], [null, null, [[1, 2], [], 2], [[1], [], 1], null], 'a door deleted leaves its opening; the wall it left and the one it came to');
    // The preview's plan has no opening any more, and the wall is higher already: what was there is remembered, or taken from how high the cladding reaches.
    const seen = /** @type {any} */ (plan()); seen.clad = [{ wall: 1, coverings: [91, 'gB1', 95, 'gB5'], reach: { 91: 0.8, 95: 0.12 } }]; const was = D.require('data/left-behind').stood(q);
    assert.deepEqual([say([{ tool: 'delete_elements', ids: [61] }, high(1)], { taken: 2, was }, seen), say([high(1)], { taken: 1 }, seen)], [[[1], [91], 1], [[], [91], 1]]);
    // Another type, or its layers changed: only when that moves the wall's faces. And the foot, whichever way it goes (core 1.90.0).
    const w = /** @type {any} */ (plan()); w.outlines.push(...[1, 2].map((id) => ({ id, type: 'IfcWall', rings: [id === 1 ? [[0, 0], [10, 0], [10, 0.3], [0, 0.3]] : [[10, 0], [10, 8], [9.7, 8], [9.7, 0]]], seat: { origin: [0, 0, 0], angle: 0 } }))); w.clad = [1, 2].map((id) => ({ wall: id, coverings: [90 + id, 'gB' + id], type: [7, 'gT'] }));
    const width = (/** @type {any} */ ref) => (/** @type {any} */ ({ 8: 0.45, 9: 0.3 })[String(ref)] || null); const typed = (/** @type {any[]} */ ...ops) => { const x = clads(ops, w, { width }); return x && x.ids; }; const layers = (/** @type {number} */ v) => [{ material: 'A', thickness: v }];
    assert.deepEqual([typed({ tool: 'change_type', ids: [1, 3], type: 8 }), typed({ tool: 'change_type', ids: [1], type: 9 }), typed({ tool: 'edit_element', id: 'g2', type: 8 }), typed({ tool: 'edit_type', id: 'gT', layers: layers(0.4) }), typed({ tool: 'edit_type', id: 7, layers: layers(0.3) }), typed({ tool: 'edit_type', id: 7, name: 'Ny' }),
      typed({ tool: 'change_type', ids: [1], type: 8 }, { tool: 'edit_type', id: 8, layers: layers(0.5) }, fit(1), { tool: 'edit_type', id: 7, layers: layers(0.4) })], [[1], null, [2], [1, 2], null, null, [2]]);
    assert.deepEqual([typed({ tool: 'edit_element', id: 1, base: 0.3 }), typed({ tool: 'edit_element', id: 1, base: -0.3 }), typed({ tool: 'edit_element', id: 1, base: -0.3 }, { tool: 'edit_element', id: 1, base: 0 })], [[1], [1], [1]]);
    p.clad[1].loose = true; assert.deepEqual([of(move([1, 2, 3, 4, 5], 3)), of(move([1, 2, 3, 4, 5, 92], 3))], [[2], null], 'one that is related to its wall and not a part of it stays behind');
    return 'ok';
  }, 30000);

  test('left behind: the plan reads the roofs with their slabs and the rooms with finishes', async (assert) => {
    await ready(); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const ids = (/** @type {string} */ cls) => Array.from(text.matchAll(new RegExp('#(\\d+)=' + cls + '\\(', 'g'))).map((/** @type {any} */ m) => Number(m[1]));
    const top = ids('IFCSLAB')[1]; const [one, two] = ids('IFCSPACE'); const line = (/** @type {number} */ n, /** @type {string} */ cls, /** @type {string} */ rest) => `#${n}=${cls}('0Efterlamnat${String(n).padStart(10, '0')}',$,${rest});\n`;
    const covering = (/** @type {number} */ n, /** @type {string} */ kind) => line(n, 'IFCCOVERING', `'Y',$,$,$,$,$,.${kind}.`);
    // The roof stands where its slab does: the form and the place it is drawn anew by when its outline changes (P-1306).
    const stand = /** @type {any} */ (new RegExp('#' + top + '=IFCSLAB\\((?:[^,]*,){5}(#\\d+),').exec(text))[1];
    const more = line(9001, 'IFCROOF', `'Tak',$,$,${stand},$,$,.GABLE_ROOF.`) + line(9002, 'IFCRELAGGREGATES', `$,$,#9001,(#${top})`) + covering(9003, 'FLOORING') + covering(9004, 'SKIRTINGBOARD') + covering(9005, 'NOTDEFINED') + line(9006, 'IFCCOVERINGTYPE', '\'C\',$,$,$,$,$,$,.CEILING.') + line(9007, 'IFCRELDEFINESBYTYPE', '$,$,(#9005),#9006')
      + line(9008, 'IFCRELCOVERSSPACES', `$,$,#${one},(#9003,#9004)`) + line(9009, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', `$,$,(#9004,#9005),#${two}`);
    const at = text.lastIndexOf('ENDSEC;'); const st = (await D.require('data/ifc-step').plan(new TextEncoder().encode(text.slice(0, at) + more + text.slice(at)))).storeys;
    assert.deepEqual(st.flatMap((/** @type {any} */ x) => x.roofs || []).map((/** @type {any} */ x) => [x.id, x.name, x.parts[0]]), [[9001, 'Tak', top]]);
    const roof = st.find((/** @type {any} */ x) => x.roofs); assert.deepEqual([roof.roofs[0].shape, roof.roofs[0].at, roof.placed[9001]], ['gable', roof.placed[top].slice(0, 2), roof.placed[top]]);
    assert.deepEqual(st.flatMap((/** @type {any} */ x) => x.covered || []).map((/** @type {any} */ x) => [x.space, x.coverings.filter((/** @type {any} */ y) => typeof y === 'number')]), [[one, [9003]], [two, [9005]]], 'a skirting is none');
    const wall = ids('IFCWALL')[0] || ids('IFCWALLSTANDARDCASE')[0]; const [far] = [ids('IFCWALL')[1] || ids('IFCWALLSTANDARDCASE')[1]];
    const clad = covering(9103, 'CLADDING') + covering(9104, 'CLADDING') + covering(9105, 'INSULATION') + line(9106, 'IFCRELAGGREGATES', `$,$,#${wall},(#9103,#9105)`) + line(9107, 'IFCRELCOVERSBLDGELEMENTS', `$,$,#${far},(#9104)`);
    const two_ = (await D.require('data/ifc-step').plan(new TextEncoder().encode(text.slice(0, at) + clad + text.slice(at)))).storeys;
    assert.deepEqual(two_.flatMap((/** @type {any} */ x) => x.clad || []).map((/** @type {any} */ x) => [x.wall, x.coverings.filter((/** @type {any} */ y) => typeof y === 'number'), !!x.loose]), [[wall, [9103], false], [far, [9104], true]], 'claddings, not insulation');
    // How much of the wall a cladding reaches up: one drawn as the wall is, all of it.
    const as = /** @type {any} */ (new RegExp(`#${wall}=IFCWALL\\w*\\('[^']*',[^,]*,'?[^,]*,[^,]*,[^,]*,(#\\d+),(#\\d+)`).exec(text)); assert.ok(as, 'the wall\'s placement and shape');
    const up = (await D.require('data/ifc-step').plan(new TextEncoder().encode(text.slice(0, at) + clad.replace("#9103=IFCCOVERING('0Efterlamnat0000009103',$,'Y',$,$,$,$", `#9103=IFCCOVERING('0Efterlamnat0000009103',$,'Y',$,$,${as[1]},${as[2]}`) + text.slice(at)))).storeys;
    assert.deepEqual(up.flatMap((/** @type {any} */ x) => x.clad || []).map((/** @type {any} */ x) => x.reach), [{ 9103: 1 }, undefined]);
    return 'ok';
  }, 60000);

  test('left behind: the lines under the steps lay the roof\'s new outline with its walls fitted, and the finishes\' step (P-1243, P-1249)', async (assert) => {
    await ready(); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('behind'); const one = grounds(); one.clad = [{ wall: 1, coverings: [91] }]; const { t } = D.require('ui/i18n'); let asked = 0;
    const add = (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args); const notes = D.require('ui/bearbeta/near-notes'); const host = document.createElement('div'); document.body.appendChild(host);
    const kit = { scope: 'behind|', plans: () => ({ of: () => one, all: [one] }), taken: () => ({ steps: 0, report: null }), add, again: () => draw(), parameters: async (/** @type {any} */ id) => { asked++; if (id === 82) return { along: 'x', start: [-0.15, 0.15], end: [10.15, 0.15] }; if (id !== 50) return { along: 'z' }; return { shape: 'gable', pitch: 30, overhang: 0.5, outline: ring }; } };
    const lines = [notes.roofs(kit), notes.covers(kit), notes.clads(kit), notes.bases(kit)]; const draw = () => { host.replaceChildren(...lines.map((f) => f(cs.ops)).filter(Boolean)); return host.textContent || ''; };
    try {
      for (const { tool, ...args } of gable(1)) assert.ok(!add(tool, args).error, tool);
      const text = draw(); assert.ok(text.includes(t('near.roof', { name: t('near.refit.roof') })) && text.includes(t('near.cover', { n: 1, name: 'Kök' })), text);
      const press = (/** @type {string} */ kind) => { const el = /** @type {any} */ (host.querySelector(`[data-near-note="${kind}"] [data-near-fix]`)); (el.querySelector('button') || el).click(); };
      press('roof'); press('roof'); for (const t0 = performance.now(); cs.ops.length < 5 && performance.now() - t0 < 5000;) await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual([asked, cs.ops.length, cs.ops[3].tool, cs.ops[3].id, cs.ops[3].outline, cs.ops[4].tool, cs.ops[4].ids, cs.ops[4].to], [1, 5, 'edit_element', 50, [[0, 0], [11, 0], [11, 8], [0, 8]], 'extend_walls', [1, 2, 3, 4], 50], 'once, though pressed twice');
      draw(); assert.equal(host.querySelector('[data-near-note="roof"]'), null, 'nothing left to say of the roof');
      press('cover'); assert.deepEqual([cs.ops[5].tool, cs.ops[5].ids], ['update_coverings', [7]]); draw(); assert.equal(host.querySelector('[data-near-note="cover"]'), null, 'nor of the kitchen');
      press('clad'); assert.deepEqual([cs.ops[6].tool, cs.ops[6].ids], ['update_coverings', [1]]); const say = draw(); assert.ok(say.includes(t('near.base', { n: 4 })), say);
      press('base'); for (const t0 = performance.now(); cs.ops.length < 11 && performance.now() - t0 < 5000;) await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(cs.ops.slice(7).map((/** @type {any} */ x) => [x.tool, x.id || x.ids]), [['edit_element', 80], ['edit_element', 81], ['edit_element', 82], ['transform_elements', [83]]]); assert.equal(draw(), '', 'all has followed');
      // A clad wall made higher, and footings made and led in the same change set.
      const before = cs.ops.length; one.clad[0].reach = { 91: 1 }; assert.ok(!add('edit_element', { id: 1, height: 3 }).error); draw(); press('clad'); assert.deepEqual([cs.ops.length - before, cs.ops[before + 1].ids, cs.ops[before + 1].under_slab], [2, [91], true]); assert.equal(draw(), '', 'to its top');
      const made = add('create_footings', { ids: [5], width: 0.6, depth: 0.3 }); assert.ok(!made.error, String(made.error)); assert.ok(!add('transform_elements', { ids: [5], dx: 0.5, dy: 0, dz: 0 }).error); draw(); const n = cs.ops.length; press('base');
      for (const t0 = performance.now(); cs.ops.length < n + 2 && performance.now() - t0 < 5000;) await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(cs.ops.slice(n).map((/** @type {any} */ x) => [x.tool, x.id || x.ids]).sort(), [['edit_element', 81], ['transform_elements', [cs.ops[n - 2].refs[0]]]], 'the kitchen\'s floor and the new footing');
    } finally { host.remove(); }
    return 'ok';
  }, 60000);
})();
