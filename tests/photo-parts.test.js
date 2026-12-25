// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for building parts out of points solved from photos (P-153; data/photo-parts): walls, slab, openings and a roof of a house
 * whose measures are known, with the points off by a centimetre, as steps that the write tools take.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const harness = D.require('tests/harness');
  /** Every test waits for the group the modules are in. */
  const test = (/** @type {string} */ name, /** @type {(assert: any) => any} */ run) => harness.test(name, async (/** @type {any} */ assert) => { await D.ensure(['bearbeta']); return run(assert); });
  const near = (a, b, d) => Math.abs(a - b) <= d;
  /** An 8 × 6 m house, its eaves at 2.7 m and its ridge at 4.6 m, each corner off by up to a centimetre, seen from outside. */
  const POINTS = { a: [0.006, -0.004, 0.003], b: [8.004, 0.007, -0.005], c: [7.995, 6.006, 0.004], d: [-0.007, 5.996, -0.002], A: [0.003, 0.005, 2.704], B: [7.996, -0.003, 2.697], C: [8.005, 5.995, 2.703], D: [0.004, 6.007, 2.695], r: [0.005, 3.006, 4.604], R: [7.997, 2.995, 4.597],
    d1: [1.004, 0.006, 0.004], d2: [2.003, -0.005, 2.096], w1: [4.002, 0.004, 0.903], w2: [5.597, 0.003, 2.098], g: [30, 30, 0], none: null };
  const cam = (x, y) => ({ at: [x, y, 1.6] });
  const solved = { points: Object.entries(POINTS).map(([id, at]) => ({ id, at })), cameras: [cam(-6, -8), cam(12, -7), cam(13, 12), cam(-6, 13), null], misses: [] };
  const HOUSE = [{ id: 'w', kind: 'window', points: ['w1', 'w2'] }, { id: 'h', kind: 'room', points: ['a', 'd', 'c', 'b'] }, { id: 'e', kind: 'door', points: ['d1', 'd2'] }, { id: 't', kind: 'roof', points: ['A', 'B', 'C', 'D', 'r', 'R'] }];
  const NAMES = { wall: 'Vägg', door: 'Dörr', window: 'Fönster', opening: 'Öppning', slab: 'Platta', roof: 'Tak' };
  const parts = () => D.require('data/photo-parts');

  test('photo parts: four corners, a door, a window and a roof become a house of the right measures', (assert) => {
    const f = parts().build(HOUSE, solved, { thickness: 0.3 }); assert.deepEqual(f.problems, []); assert.equal(f.walls.length, 4); const s = f.walls[0];
    // The corners seen from outside: the axes lie half the thickness inside, square, and turn counter-clockwise.
    const long = f.walls.map((w) => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])).sort(); assert.ok(near(long[0], 5.7, 0.02) && near(long[3], 7.7, 0.02), `sides ${long}`); assert.ok(f.walls.every((w) => near(w.height, 2.7, 0.01) && w.measured && w.off < 0.02), 'the height out of the corners above');
    for (let i = 0; i < 4; i++) { const [p, q] = [f.walls[i], f.walls[(i + 1) % 4]]; assert.ok(near(p.end[0], q.start[0], 1e-9) && near(p.end[1], q.start[1], 1e-9), 'the walls meet'); const u = [p.end[0] - p.start[0], p.end[1] - p.start[1]]; const v = [q.end[0] - q.start[0], q.end[1] - q.start[1]]; assert.ok(Math.abs(u[0] * v[0] + u[1] * v[1]) < 1e-6 && u[0] * v[1] - u[1] * v[0] > 0, 'square and counter-clockwise'); }
    assert.ok(s.side === 'outside' && f.slabs.length === 1 && f.slabs[0].outline.length === 4);
    const [door, win] = [f.openings.find((x) => x.kind === 'door'), f.openings.find((x) => x.kind === 'window')]; const wall = f.walls.find((w) => w.id === door.wall); assert.equal(win.wall, door.wall); assert.ok(near(wall.start[1], 0.15, 0.02), 'in the south wall');
    assert.ok(near(door.offset, 0.85, 0.02) && near(door.width, 1, 0.02) && near(door.height, 2.1, 0.02) && near(win.offset, 3.85, 0.02) && near(win.width, 1.6, 0.02) && near(win.sill, 0.9, 0.02) && near(win.height, 1.2, 0.02), 'their measures');
    const roof = f.roofs[0]; assert.equal(roof.shape, 'gable'); assert.ok(near(roof.pitch, Math.atan2(1.9, 3) * 180 / Math.PI, 0.5) && near(Math.abs(roof.direction) % 180, 0, 1) && near(roof.base, 2.7 - 0.25 / Math.cos(roof.pitch * Math.PI / 180), 0.02), 'its pitch, ridge and base');
    // The same corners seen from within the room: the walls stand outside them.
    const inner = parts().build([HOUSE[1]], Object.assign({}, solved, { cameras: [cam(2, 2), cam(6, 4)] }), {}); assert.ok(inner.walls[0].side === 'inside' && near(Math.max(...inner.walls.map((w) => w.start[0])), 8.1, 0.02));
  });

  test('photo parts: the shapes of a roof, and a wall on its own', (assert) => {
    const roof = (pts, more = {}) => { const ids = pts.map((_, i) => 'p' + i); const f = parts().build([Object.assign({ id: 'r', kind: 'roof', points: ids, side: 'under' }, more)], { points: pts.map((at, i) => ({ id: 'p' + i, at })), cameras: [] }); return f.roofs[0] || f.problems[0].why; };
    const eaves = [[0, 0, 3], [10, 0, 3], [10, 6, 3], [0, 6, 3]]; const hip = roof(eaves.concat([[3, 3, 5], [7, 3, 5]])); assert.equal(hip.shape, 'hip'); assert.ok(near(hip.base, 3, 1e-9) && hip.outline.length === 4);
    const shed = roof([[0, 0, 3], [10, 0, 3], [10, 6, 4], [0, 6, 4]], { shape: 'shed' }); assert.ok(near((shed.direction + 360) % 360, 270, 1e-6) && near(shed.pitch, 9.46, 0.01), 'a shed falls toward its eaves'); assert.equal(roof(eaves).shape, 'flat'); assert.equal(roof([[0, 0, 3], [10, 0, 3], [10, 3, 4.1], [0, 3, 5]]), 'levels');
    const half = roof([[0, 0, 3], [10, 0, 3], [0, 3, 5], [10, 3, 5]]); assert.ok(half.shape === 'gable' && half.mirrored && near(Math.max(...half.outline.map((p) => p[1])), 6, 1e-6), 'the side not seen is its mirror image');
    const f = parts().build([{ id: 'v', kind: 'wall', points: ['a', 'B', 'A', 'b'] }], solved, {}); assert.equal(f.walls.length, 1); assert.ok(f.walls[0].height > 2.6 && near(Math.abs(f.walls[0].end[0] - f.walls[0].start[0]), 8, 0.02), 'corners low and high give one wall');
    const why = (x) => parts().build([HOUSE[1], x], solved, {}).problems.map((p) => p.why); assert.deepEqual(why({ id: 'x', kind: 'window', points: ['g', 'w1'] }), ['wall']); assert.deepEqual(why({ id: 'x', kind: 'slab', points: ['a', 'none', 'b'] }), ['unsolved']); assert.deepEqual(why({ id: 'x', kind: 'slab', points: ['a', 'c', 'b', 'd'] }), ['crossed']);
  });

  test('photo parts: the steps are taken by the write tools, laid where the person says, and marked as unverified', async (assert) => {
    const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = tools.create('foto'); const f = parts().build(HOUSE, solved, { thickness: 0.3 });
    const list = parts().steps(f, { storey: 'Plan 1', place: { x: 100, y: 50, angle: 90 }, names: NAMES, status: 'EXISTING', mark: { name: 'Tolkat ur foton', status: 'Ej verifierat', description: 'x', date: '2026-12-23' } });
    for (const x of list) { const got = tools.call(cs, x.tool, x.args); assert.ok(!got.error, `${x.tool}: ${got.error}`); }
    const each = D.require('ai/many-steps').each(cs.ops); assert.deepEqual(each.map((x) => x.tool), ['create_wall', 'create_wall', 'create_wall', 'create_wall', 'create_opening', 'create_opening', 'create_slab', 'create_roof', 'extend_walls', 'set_approval']);
    assert.equal(each[9].ids.length, 8); assert.deepEqual(each[8], Object.assign({}, each[8], { ids: ['new-1', 'new-2', 'new-3', 'new-4'], to: 'new-8' }), 'the walls end at the roof'); assert.ok(each.slice(0, 4).every((w) => w.start[0] <= 100.01 && w.start[1] >= 50 && w.status === 'EXISTING'), 'turned a quarter and moved'); assert.ok(near(each[7].direction % 180, 90, 1), 'the ridge turned with it');
    const fewer = parts().steps(f, { storey: 'Plan 1', place: { x: 0, y: 0, z: 1, angle: 0 }, names: NAMES, off: new Set(['t', 'e']) }); assert.ok(!fewer.some((x) => x.tool === 'create_roof' || x.tool === 'set_approval' || x.tool === 'create_slab'), 'left out, and no slab off the storey\'s level');
  });
})();
