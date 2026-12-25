// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a change set draws as solids in 3D before Förhandsvisa (P-979, viz/draft-bodies): walls with their openings cut out, doors and windows
 * in drafted walls and in the file's own, and a roof with the walls brought up to it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  /** The volume and the box of closed solids given as triangles. @param {number[]} tris */
  function measure(tris) {
    let volume = 0; const low = [Infinity, Infinity, Infinity]; const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], tris[i + k]); high[k] = Math.max(high[k], tris[i + k]); }
    // The area seen from above, of the faces that lie flat, is enough for walls and panels: each solid has two of them.
    for (let i = 0; i + 8 < tris.length; i += 9) { const [a, b, c] = [0, 3, 6].map((k) => tris.slice(i + k, i + k + 3)); volume += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
    return { flat: Math.round(volume * 1000) / 1000, low: low.map((x) => Math.round(x * 1000) / 1000 + 0), high: high.map((x) => Math.round(x * 1000) / 1000 + 0) };
  }
  const frame = { origin: [100, 0, 3], angle: 0 }; const frameFor = () => frame;
  const wall = (ref, a, b, more = {}) => Object.assign({ tool: 'create_wall', ref, storey: 'P', start: a, end: b, height: 2.6, thickness: 0.2 }, more);
  const plans = [{ names: ['P'], plan: null, elevation: 3 }];

  test('draft bodies: a drafted wall is a solid with its door and window cut out, and both stand in it, before the core has made them', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf } = D.require('viz/draft-bodies');
    const bare = bodiesOf([wall('new-1', [0, 0], [6, 0])], { plans, frameFor });
    assert.deepEqual([measure(bare.body), bare.fill.length, bare.wait], [{ flat: 2.4, low: [100, -0.1, 3], high: [106, 0.1, 5.6] }, 0, false]);
    const got = bodiesOf([wall('new-1', [0, 0], [6, 0]), { tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 1, width: 1, height: 2.1, fill: 'door' }, { tool: 'create_opening', ref: 'new-3', wall_id: 'new-1', offset: 3, width: 1.2, height: 1.2, sill: 0.9, fill: 'window' }], { plans, frameFor });
    // Over the door one part, over and under the window two: each is seen from above twice.
    assert.equal(measure(got.body).flat, Math.round((6 - 1 - 1.2 + 1 + 2 * 1.2) * 0.2 * 2 * 1000) / 1000);
    assert.deepEqual([measure(got.fill).low, measure(got.fill).high], [[101, -0.03, 3], [104.2, 0.03, 5.1]]);
    const kept = bodiesOf([wall('new-1', [0, 0], [6, 0])], { plans, frameFor, fresh: () => false }); assert.equal(kept.body.length, 0, 'what the preview has is not drawn twice');
  });

  test('draft bodies: a curved wall is a solid along its arc with its door cut out and standing in it, drawn by a step or copied from the file (P-2071)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf } = D.require('viz/draft-bodies'); const k = 5 * Math.SQRT1_2; const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} for ${b}`);
    const bent = wall('new-1', [5, 0], [0, 5], { through: [k, k] }); const bare = bodiesOf([bent], { plans, frameFor }); const whole = Math.PI / 4 * (5.1 * 5.1 - 4.9 * 4.9);
    near(measure(bare.body).flat, 2 * whole); assert.deepEqual([measure(bare.body).low, measure(bare.body).high], [[100, 0, 3], [105.1, 5.1, 5.6]]);
    // By how much of it lies flat at each height: the foot is less by the door, the wall over it has its underside there, and the top is whole.
    const level = (t, z) => { let sum = 0; for (let i = 0; i + 8 < t.length; i += 9) if ([2, 5, 8].every((k_) => Math.abs(t[i + k_] - z) < 1e-6)) sum += Math.abs((t[i + 3] - t[i]) * (t[i + 7] - t[i + 1]) - (t[i + 4] - t[i + 1]) * (t[i + 6] - t[i])) / 2; return sum; };
    const door = { tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 5 * Math.PI / 4 - 0.5, width: 1, height: 2.1, fill: 'door' }; const got = bodiesOf([bent, door], { plans, frameFor });
    near(level(got.body, 3), whole - 0.2); near(level(got.body, 5.1), 0.2); near(level(got.body, 5.6), whole); near(level(got.fill, 3), 0.06); assert.equal(measure(got.fill).high[2], 5.1);
    const xy = (t) => [0, 1].map((n) => t.filter((_v, i) => i % 3 === n)).map((v) => v.reduce((a, b) => a + b, 0) / v.length); near(xy(got.fill)[0], 100 + k); near(xy(got.fill)[1], k);
    const on = (far) => Array.from({ length: 19 }, (_x, i) => [far * Math.cos(i * Math.PI / 36), far * Math.sin(i * Math.PI / 36)]);
    const plan = { axes: [{ id: 70, guid: 'g70', type: 'IfcWall', bent: true, arc: { center: [0, 0], radius: 5 }, pts: on(5) }], outlines: [{ id: 70, guid: 'g70', type: 'IfcWall', top: 2.6, rings: [on(5.1).concat(on(4.9).reverse())] }] };
    const copy = bodiesOf([Object.assign({}, door, { wall_id: 70 }), { tool: 'copy_elements', ids: [70], dx: 10, dy: 0, dz: 0, refs: ['new-3'] }], { plans: [{ names: ['P'], plan, elevation: 3 }], frameFor });
    near(level(copy.body, 3), whole - 0.2); near(level(copy.body, 5.6), whole); assert.deepEqual(measure(copy.body).high, [115.1, 5.1, 5.6]); assert.equal(copy.fill.length, 2 * got.fill.length, 'in the file\'s wall and in the copy');
  });

  test('draft bodies: a junction\'s layer is solid between its top and its underside, and what is cut before a part of it goes is not marked as going whole (P-2222)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf } = D.require('viz/draft-bodies'); const { marksOf, goingOf } = D.require('viz/model-draft');
    const layer = { tool: 'create_surface_layer', ref: 'new-1', storey: 'P', ifc_class: 'IfcCourse', name: 'S', thickness: 0.2, surface: { points: [[0, 0, 5], [4, 0, 5], [4, 2, 5], [0, 2, 5]], triangles: [[0, 1, 2], [0, 2, 3]] } };
    const { body } = bodiesOf([layer], { plans, frameFor }); assert.equal(body.length, 9 * (4 + 8), 'two faces up, two down and four sides'); assert.deepEqual([measure(body).low, measure(body).high], [[0, 0, 4.8], [4, 2, 5]], 'in the project\'s coordinates');
    assert.deepEqual(measure(bodiesOf([Object.assign({}, layer, { underside: [[-1, 0, 4.8], [4, 0, 4.8], [4, 2, 4.8], [-1, 2, 4.8]] })], { plans, frameFor }).body).low, [-1, 0, 4.8]);
    // Another surface for it in the same change set (edit_surface_layer), the thickness as it was or another.
    const moved = { tool: 'edit_surface_layer', id: 'new-1', surface: { points: layer.surface.points.map(([x, y]) => [x + 1, y, 6]), triangles: layer.surface.triangles }, thickness: null, length: null };
    assert.deepEqual([null, 0.5].map((thickness) => { const x = measure(bodiesOf([layer, Object.assign({}, moved, { thickness })], { plans, frameFor }).body); return [x.low, x.high]; }), [[[1, 0, 5.8], [5, 2, 6]], [[1, 0, 5.5], [5, 2, 6]]]);
    const ops = [{ tool: 'split_along', id: 7, at: [15], refs: ['new-1'] }, { tool: 'delete_elements', ids: [7, 8] }, { tool: 'split_along', id: 8, at: [3], refs: ['new-2'] }]; assert.deepEqual(goingOf(ops), [8]); const marks = marksOf(ops, frameFor); assert.deepEqual([marks.removed, marks.changed], [[8], [7]]);
  });

  test('draft bodies: a curved wall brought up to a roof reaches its underside everywhere, with the ridge over it, and its door is still cut out (P-2236)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf, ready } = D.require('viz/draft-bodies'); await ready(); const k = 5 * Math.SQRT1_2;
    const steps = [wall('new-1', [5, 0], [0, 5], { through: [k, k] }), { tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', offset: 5 * Math.PI / 4 - 0.5, width: 1, height: 2.1, fill: 'door' },
      { tool: 'create_roof', ref: 'new-3', storey: 'P', shape: 'gable', pitch: 30, overhang: 0, thickness: 0.2, base: 2.6, outline: [[-1, -1], [7, -1], [7, 7], [-1, 7]] }];
    const roof = bodiesOf(steps, { plans, frameFor, fresh: (r) => r === 'new-3' }).body; const level = bodiesOf(steps, { plans, frameFor, fresh: (r) => r === 'new-1' }).body; assert.equal(measure(level).high[2], 5.6, 'its own height until it is brought up');
    const { body } = bodiesOf(steps.concat([{ tool: 'extend_walls', ids: ['new-1'], to: 'new-3' }]), { plans, frameFor, fresh: (r) => r === 'new-1' });
    // The ridge lies along x or y at 3; the roof's underside falls 30 degrees from it on both sides.
    const pts = (/** @type {number[]} */ t) => Array.from({ length: t.length / 3 }, (_x, i) => t.slice(i * 3, i * 3 + 3)); const peak = Math.max(...pts(roof).map((p) => p[2])); const on = pts(roof).filter((p) => p[2] > peak - 1e-6); const n = Math.abs(on[0][0] - on[1][0]) > 1 || on.some((p) => Math.abs(p[0] - 103) > 0.01) ? 1 : 0;
    const under = (/** @type {number[]} */ p) => 5.6 + (4 - Math.abs(p[n] - (n ? 3 : 103))) * Math.tan(Math.PI / 6); const tops = pts(body).filter((p) => p[2] > 5.6); assert.ok(tops.length > 50); for (const p of tops) assert.ok(Math.abs(p[2] - under(p)) < 1e-6, JSON.stringify([p, under(p)]));
    assert.ok(Math.abs(Math.max(...tops.map((p) => p[2])) - (5.6 + 4 * Math.tan(Math.PI / 6))) < 1e-6, 'up to the ridge where the wall goes under it'); assert.ok(pts(body).some((p) => Math.abs(p[2] - 5.1) < 1e-6), 'the door\'s head');
  });

  test('draft bodies: a slab with a slope lies as the core will lay it, solid and by its edges (P-1021)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf } = D.require('viz/draft-bodies'); const { marksOf } = D.require('viz/model-draft');
    const slab = (more) => Object.assign({ tool: 'create_slab', ref: 'new-1', storey: 'P', thickness: 0.2, outline: [[0, 0], [4, 0], [4, 2], [0, 2]] }, more);
    const drawn = (op) => measure(bodiesOf([op], { plans, frameFor }).body);
    assert.deepEqual(drawn(slab({})), { flat: 16, low: [100, 0, 2.8], high: [104, 2, 3] });
    const down = Math.round(0.2 * Math.hypot(1, 0.25) * 1000) / 1000;
    assert.deepEqual(drawn(slab({ slope: { direction: 0, rise: 1, angle: null, at: null } })), { flat: 16, low: [100, 0, 3 - down], high: [104, 2, 4] }, 'a metre up toward x');
    assert.deepEqual(drawn(slab({ top: 0.5, slope: { direction: 90, angle: 45, rise: null, at: [0, 2] } })).high, [104, 2, 3.5], 'measured from a point of its own');
    const z = marksOf([slab({ slope: { direction: 0, rise: 1, angle: null, at: null } })], frameFor).lines.flat().map((p) => p[2]); assert.deepEqual([Math.max(...z), Math.round(Math.min(...z) * 1000) / 1000], [4, 3 - down], 'the edges too');
  });

  test('draft bodies: a slab with falls goes down to its drains from edges that are level, with a ridge between two (P-1236)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf } = D.require('viz/draft-bodies'); const { fallsOf } = D.require('viz/model-draft');
    const slab = (falls) => ({ tool: 'create_slab', ref: 'new-1', storey: 'P', thickness: 0.2, outline: [[0, 0], [4, 0], [4, 2], [0, 2]], falls: Object.assign({ drains: [[1, 1]], fall: null, depth: 0.05, underside: 'level' }, falls) });
    assert.deepEqual(measure(bodiesOf([slab({})], { plans, frameFor }).body), { flat: 16, low: [100, 0, 2.8], high: [104, 2, 3] });
    assert.equal(measure(bodiesOf([slab({ underside: 'parallel' })], { plans, frameFor }).body).low[2], 2.75, 'the underside follows');
    const two = fallsOf(slab({ drains: [[1, 1], [3, 1]], fall: 1, depth: null })); const at = (x, y) => two.flat().filter((p) => Math.hypot(p[0] - x, p[1] - y) < 1e-9).map((p) => Math.round(p[2] * 1e5) / 1e5);
    assert.deepEqual([at(1, 1)[0], at(3, 1)[0], at(2, 0)[0], at(2, 2)[0]], [-0.01414, -0.01414, 0, 0], 'a hundredth of the way to the corner; level midway');
    assert.equal(fallsOf({ tool: 'create_slab', outline: [[0, 0], [1, 0], [1, 1]] }), null);
  });

  test('draft bodies: a door set in a wall of the file shows on both its faces, and a pitched roof stands on the walls, which reach up to it', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { bodiesOf, ready } = D.require('viz/draft-bodies');
    const plan = { axes: [{ id: 5, type: 'IfcWall', pts: [[0, 0], [4, 0]] }], outlines: [{ id: 5, type: 'IfcWall', rings: [[[0, -0.1], [4, -0.1], [4, 0.1], [0, 0.1], [0, -0.1]]] }] };
    const door = bodiesOf([{ tool: 'create_opening', ref: 'new-1', wall_id: 5, offset: 1, width: 1, height: 2.1, fill: 'door' }], { plans: [{ names: ['P'], plan, elevation: 3 }], frameFor });
    assert.deepEqual([door.body.length, measure(door.fill).low, measure(door.fill).high], [0, [101, -0.12, 3], [102, 0.12, 5.1]]);
    // Copied with the wall, the door is cut out of the copy and stands in it too (P-2059).
    const both = bodiesOf([{ tool: 'create_opening', ref: 'new-1', wall_id: 5, offset: 1, width: 1, height: 2.1, fill: 'door' }, { tool: 'copy_elements', ids: [5], dx: 0, dy: 4, dz: 0, refs: ['new-2'] }], { plans: [{ names: ['P'], plan, elevation: 3 }], frameFor });
    assert.equal(both.fill.length, 2 * door.fill.length); assert.equal(measure(both.fill).high[1], 4.03);
    // Copied to another storey it stands on that one.
    const upper = bodiesOf([{ tool: 'create_opening', ref: 'new-1', wall_id: 5, offset: 1, width: 1, height: 2.1, fill: 'door' }, { tool: 'copy_elements', ids: [5], dx: 0, dy: 0, dz: 0, storeys: ['Q'], refs: ['new-2'] }],
      { plans: [{ names: ['P'], plan: Object.assign({}, plan, { outlines: [Object.assign({ top: 2.6 }, plan.outlines[0])] }), elevation: 3 }, { names: ['Q'], plan: { axes: [], outlines: [] }, elevation: 6 }], frameFor: (name) => ({ origin: [100, 0, name === 'Q' ? 6 : 3], angle: 0 }) });
    assert.deepEqual([measure(upper.body).low, measure(upper.body).high, measure(upper.fill).high], [[100, -0.1, 6], [104, 0.1, 8.6], [102, 0.12, 8.1]]);
    const house = [wall('new-1', [0, 0], [8, 0]), wall('new-2', [8, 0], [8, 6]), wall('new-3', [8, 6], [0, 6]), wall('new-4', [0, 6], [0, 0])];
    await ready();
    const flat = bodiesOf(house, { plans, frameFor }); assert.equal(measure(flat.body).high[2], 5.6);
    const roof = { tool: 'create_roof', ref: 'new-5', storey: 'P', shape: 'gable', pitch: 45, overhang: 0, thickness: 0.2, outline: [[0, 0], [8, 0], [8, 6], [0, 6]] };
    const over = bodiesOf(house.concat([roof]), { plans, frameFor }); assert.ok(Math.abs(measure(over.body).high[2] - (5.6 + 3 + 0.2 * Math.SQRT2)) < 0.01, String(measure(over.body).high));
    const gables = bodiesOf(house.concat([roof, { tool: 'extend_walls', ids: ['new-2', 'new-4'], to: 'new-5' }]), { plans, frameFor });
    const inWall = (tris) => { let z = 0; for (let i = 0; i < tris.length; i += 3) if (Math.abs(tris[i] - 107.9) < 1e-6) z = Math.max(z, tris[i + 2]); return Math.round(z * 100) / 100; };
    assert.deepEqual([inWall(over.body), inWall(gables.body)], [5.6, 8.6]);
  });
})();
