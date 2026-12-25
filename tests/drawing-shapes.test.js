// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the windows drawn as lines and the curved walls (P-429, data/drawing-shapes): in a drawing of layers as a DXF file gives,
 * on a page of pens, and in pixels; what is no window; a curved wall between straight ones, as the steps the write tools take.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const loaded = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));

  // ---- a drawing as the readers give it, in metres
  const path = (layer, pts, closed = false) => ({ layer, ins: -1, kind: 'path', pts, closed });
  const line = (layer, x1, y1, x2, y2) => path(layer, [[x1, y1], [x2, y2]]);
  const arc = (layer, x, y, r, a, b, n = 24) => ({ layer, ins: -1, kind: 'arc', c: [x, y], r, sweep: b - a, pts: Array.from({ length: n + 1 }, (_x, i) => [x + r * Math.cos(a + (b - a) * i / n), y + r * Math.sin(a + (b - a) * i / n)]), closed: false });
  const drawing = (items, more = {}) => Object.assign({ units: 'm', items: items.flat().map((x, i) => Object.assign({ id: i + 1 }, x)), inserts: [] }, more);
  const find = (d, layers, more = {}) => D.require('data/drawing-parts').recognise(d, Object.assign({ place: { origin: [0, 0], factor: 1, angle: 0 }, layers }, more));
  const said = (f) => JSON.stringify({ walls: f.walls.map((w) => [w.start, w.through, w.end, w.t, w.why]), openings: f.openings.map((o) => [o.kind, o.offset, o.width, o.why]), left: f.left });
  const wins = (f) => f.openings.filter((x) => x.kind === 'window').map((x) => [Math.round(x.offset * 100) / 100, Math.round(x.width * 100) / 100]).sort((a, b) => a[0] - b[0]);
  /** A piece of wall 200 thick along x with its jambs. */
  const piece = (l, x1, x2) => [line(l, x1, 0, x2, 0), line(l, x1, 0.2, x2, 0.2), line(l, x1, 0, x1, 0.2), line(l, x2, 0, x2, 0.2)];

  test('drawing shapes P-429: lines through a gap are a window, on the walls\' layer, on another or in a block without a role', async (assert) => {
    await loaded();
    for (const layer of ['V', 'X']) {
      const f = find(drawing([piece('V', 0, 2), piece('V', 3.2, 6), piece('V', 7.5, 10), line(layer, 2, 0, 3.2, 0), line(layer, 2, 0.1, 3.2, 0.1), line(layer, 2, 0.2, 3.2, 0.2), line(layer, 6, 0.08, 7.5, 0.08), line(layer, 6, 0.12, 7.5, 0.12)]), { V: 'wall', X: '' });
      assert.equal(f.walls.length, 1, layer + ' one wall, and the panes no wall of their own: ' + said(f)); assert.deepEqual(wins(f), [[2, 1.2], [6, 1.5]], said(f));
      assert.ok(f.openings.every((x) => !x.sure && x.why.includes('glazed')), 'proposed, not sure');
    }
    const block = drawing([piece('V', 0, 2), piece('V', 3.2, 6), [0, 0.1, 0.2].map((y) => Object.assign(line('0', 2, y, 3.2, y), { ins: 0 }))]);
    block.inserts = [{ name: 'B12', layer: 'X', parent: -1, items: [] }];
    assert.deepEqual(wins(find(block, { V: 'wall', X: '', 0: '' })), [[2, 1.2]], 'a block whose name says nothing');
    return 'ok';
  });

  test('drawing shapes P-429: what is no window: a bare gap, one line, a door\'s swing, a layer of the wall and a wall that meets it', async (assert) => {
    await loaded();
    const none = (items, layers = { V: 'wall', X: '' }) => { const f = find(drawing(items), layers); return [wins(f).length, said(f)]; };
    const two = [piece('V', 0, 2), piece('V', 2.9, 6)];
    for (const [label, items, layers] of /** @type {any[]} */ ([
      ['a bare gap', two], ['one line, as a threshold', [two, line('X', 2, 0.1, 2.9, 0.1)]],
      ['a door with its threshold', [two, line('X', 2, 0, 2.9, 0), line('X', 2, 0.2, 2.9, 0.2), arc('D', 2, 0.2, 0.9, 0, Math.PI / 2)], { V: 'wall', X: '', D: 'door' }],
      ['a layer through the wall', [piece('V', 0, 5), line('V', 0, 0.1, 5, 0.1)]], ['a layer broken by a post', [piece('V', 0, 5), line('V', 0, 0.1, 2.4, 0.1), line('V', 2.45, 0.1, 5, 0.1), line('V', 2.4, 0, 2.4, 0.2), line('V', 2.45, 0, 2.45, 0.2)]],
      ['a wall that meets it', [line('V', 0, 0, 8, 0), line('V', 0, 0.2, 4, 0.2), line('V', 4.1, 0.2, 8, 0.2), line('V', 4, 0.2, 4, 3), line('V', 4.1, 0.2, 4.1, 3)]],
      ['a measure beside the wall', [two, line('X', 0, -0.5, 6, -0.5), line('X', 0, -0.8, 6, -0.8)]],
    ])) { const [n, text] = none(items, layers); assert.equal(n, 0, label + ': ' + text); }
    // Between two jambs in a wall whose faces go on.
    const f = find(drawing([piece('V', 0, 8), line('X', 3, 0, 3, 0.2), line('X', 4.5, 0, 4.5, 0.2), line('X', 3, 0.1, 4.5, 0.1)]), { V: 'wall', X: '' });
    assert.deepEqual(wins(f), [[3, 1.5]], said(f)); assert.equal(f.walls.length, 1);
    return 'ok';
  });

  test('drawing shapes P-429: two arcs with one centre are a curved wall that meets the straight ones, and becomes a step the write tools take', async (assert) => {
    await loaded();
    const parts = D.require('data/drawing-parts'); const tools = D.require('ai/write-tools'); const q = Math.PI / 2;
    // A house whose corner is round: 4 m radius to the wall's middle, the straight walls 200 thick go on from it.
    const items = [arc('V', 4, 4, 4.1, 2 * q, 3 * q), arc('V', 4, 4, 3.9, 2 * q, 3 * q), line('V', 4, -0.1, 10, -0.1), line('V', 4, 0.1, 10, 0.1), line('V', -0.1, 4, -0.1, 10), line('V', 0.1, 4, 0.1, 10)];
    const f = find(drawing(items), { V: 'wall' }); const round = f.walls.filter((w) => w.through);
    assert.deepEqual([f.walls.length, round.length, round[0].t, f.left.curved], [3, 1, 0.2, 0], said(f));
    const near = (p, x, y) => Math.hypot(p[0] - x, p[1] - y) < 0.01;
    assert.ok([round[0].start, round[0].end].some((p) => near(p, 0, 4)) && [round[0].start, round[0].end].some((p) => near(p, 4, 0)) && near(round[0].through, 4 - 4 * Math.SQRT1_2, 4 - 4 * Math.SQRT1_2), said(f));
    assert.ok(!round[0].sure && Math.abs(round[0].length - 2 * Math.PI) < 0.01);
    const o = { keep: () => true, storey: 'Plan 1', room: 200, types: {}, gridName: 'R', spaceName: 'Rum', typeName: () => 'x', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.2, spaceHeight: null };
    const cs = tools.create('delar'); const steps = parts.steps(f, o).steps; for (const x of steps) { const out = tools.call(cs, x.tool, x.args); assert.ok(!out.error, JSON.stringify([x, out])); }
    assert.equal(D.require('ai/many-steps').each(cs.ops).filter((x) => x.through).length, 1);
    // The same once it is in the model; and a round room is two halves, whose outermost lines are its faces.
    const again = find(drawing(items), { V: 'wall' }, { existing: { walls: [{ id: 9, pts: parts.axisOf(round[0]), t: 0.2 }] } });
    assert.deepEqual(again.walls.map((w) => w.exists).sort(), [false, false, true], said(again));
    const ring = (r) => ({ layer: 'V', ins: -1, kind: 'circle', c: [0, 0], r, pts: [[r, 0], [0, r], [-r, 0], [0, -r]], closed: true });
    const tower = find(drawing([ring(3), ring(2.9), ring(2.7)]), { V: 'wall' }); assert.deepEqual(tower.walls.map((w) => [w.t, Math.round(w.length * 100) / 100]), [[0.3, 8.95], [0.3, 8.95]], said(tower));
    // Straight walls that end on the curved one's side are drawn to its line.
    const spoke = find(drawing([ring(3), ring(2.8), line('V', 2.96, -0.05, 6, -0.05), line('V', 2.96, 0.05, 6, 0.05)]), { V: 'wall' }); const s = spoke.walls.find((w) => !w.through);
    assert.ok([s.start, s.end].some((p) => near(p, 2.9, 0)), said(spoke));
    return 'ok';
  });

  test('drawing shapes P-429: doors and windows in a curved wall lie along its arc, and become steps the write tools take', async (assert) => {
    await loaded();
    const parts = D.require('data/drawing-parts'); const tools = D.require('ai/write-tools'); const r = 5; const near = (x, y, d = 0.02) => Math.abs(x - y) <= d;
    /** Pieces of a wall 200 thick on the circle, each with its jambs; angles as metres along its middle. */
    const bow = (spans) => spans.flatMap(([a, b]) => [arc('V', 0, 0, r + 0.1, a / r, b / r), arc('V', 0, 0, r - 0.1, a / r, b / r), ...[a, b].map((x) => line('V', (r - 0.1) * Math.cos(x / r), (r - 0.1) * Math.sin(x / r), (r + 0.1) * Math.cos(x / r), (r + 0.1) * Math.sin(x / r)))]);
    const at = (x, d = 0) => [(r + d) * Math.cos(x / r), (r + d) * Math.sin(x / r)]; const chord = (layer, a, b, d) => line(layer, ...at(a, d), ...at(b, d));
    const hinge = at(4.0, -0.1); const shut = at(4.9, -0.1); const width = Math.hypot(shut[0] - hinge[0], shut[1] - hinge[1]); const turn = Math.atan2(shut[1] - hinge[1], shut[0] - hinge[0]);
    // A window of arcs, a door that opens toward the centre, a window of straight lines, and a gap with nothing in it.
    const items = [bow([[0, 2], [3.2, 4], [4.9, 6.5], [7.7, 9], [10, 11]]), arc('X', 0, 0, r + 0.02, 2 / r, 3.2 / r), arc('X', 0, 0, r - 0.02, 2 / r, 3.2 / r), arc('D', hinge[0], hinge[1], width, turn, turn + Math.PI / 2), chord('X', 6.5, 7.7, 0.05), chord('X', 6.5, 7.7, -0.05)];
    const f = find(drawing(items), { V: 'wall', D: 'door', X: '' }); const got = f.openings.slice().sort((a, b) => a.offset - b.offset);
    assert.deepEqual([f.walls.length, got.map((x) => x.kind)], [1, ['window', 'door', 'window', 'opening']], said(f));
    [[2, 1.2], [4, 0.9], [6.5, 1.2], [9, 1]].forEach(([x, w], i) => assert.ok(near(got[i].offset, x) && near(got[i].width, w), i + ': ' + said(f)));
    assert.deepEqual([got[1].side, got[1].operation], ['left', 'SINGLE_SWING_LEFT'], 'toward the centre, which is the left of a wall drawn counter-clockwise');
    const o = { keep: () => true, storey: 'Plan 1', room: 200, types: {}, gridName: 'R', spaceName: 'Rum', typeName: () => 'x', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.2, spaceHeight: null };
    const all = (keep) => { const cs = tools.create('delar'); for (const x of parts.steps(f, Object.assign({}, o, { keep })).steps) { const out = tools.call(cs, x.tool, x.args); assert.ok(!out.error, JSON.stringify([x, out])); } const ops = D.require('ai/many-steps').each(cs.ops); return ['wall', 'opening'].map((k) => ops.filter((x) => (x.tool || x.op) === 'create_' + k)); };
    const [one, four] = all(() => true); assert.deepEqual([one.length, four.length], [1, 4]);
    // The gap left out leaves two curved walls on the same circle.
    const [two, three] = all((x) => x.kind !== 'opening'); assert.deepEqual([two.length, three.length], [2, 3]);
    assert.ok(two.every((w) => [w.start, w.through, w.end].every((p) => near(Math.hypot(p[0], p[1]), r, 0.002))), JSON.stringify(two));
    // In the model already, drawn the other way round: the opening is the model's wall's, measured from its start.
    const w = f.walls[0]; const again = find(drawing(items), { V: 'wall', D: 'door', X: '' }, { existing: { walls: [{ id: 9, pts: parts.axisOf(w).reverse(), t: 0.2 }] } });
    const door = again.openings.find((x) => x.kind === 'door'); assert.ok(again.walls[0].exists && door.wall.model === 9 && door.side === 'right' && near(door.offset, 11 - 4.9), said(again));
    // A wall that meets the curved one breaks one face: still one wall, no opening. A bare gap without jambs is two walls.
    const meets = find(drawing([arc('V', 0, 0, 5.1, 0, 2), arc('V', 0, 0, 4.9, 0, 0.99), arc('V', 0, 0, 4.9, 1.01, 2)]), { V: 'wall' }); assert.deepEqual([meets.walls.length, meets.openings.length], [1, 0], said(meets));
    const apart = find(drawing([arc('V', 0, 0, 5.1, 0, 1), arc('V', 0, 0, 4.9, 0, 1), arc('V', 0, 0, 5.1, 1.2, 2), arc('V', 0, 0, 4.9, 1.2, 2)]), { V: 'wall' }); assert.deepEqual([apart.walls.length, apart.openings.length], [2, 0], said(apart));
    // All the way round, with a window across the angle the circle begins at.
    const tower = find(drawing([bow([[0.6, 2 * Math.PI * r - 0.6]]), arc('X', 0, 0, r + 0.02, -0.6 / r, 0.6 / r), arc('X', 0, 0, r - 0.02, -0.6 / r, 0.6 / r)]), { V: 'wall', X: '' });
    assert.deepEqual([tower.walls.length, tower.openings.length, tower.openings[0].kind], [2, 1, 'window'], said(tower)); assert.ok(near(tower.openings[0].width, 1.2) && near(tower.openings[0].at[0], 5) && near(tower.openings[0].at[1], 0), said(tower));
    return 'ok';
  });

  test('drawing shapes P-429: arcs drawn as many short pieces are a curved wall, but a wall with corners is not', async (assert) => {
    await loaded();
    const near = (p, x, y) => Math.hypot(p[0] - x, p[1] - y) < 0.02; const pts = (r, n, a = Math.PI, b = 1.5 * Math.PI) => Array.from({ length: n + 1 }, (_x, i) => [4 + r * Math.cos(a + (b - a) * i / n), 4 + r * Math.sin(a + (b - a) * i / n)]);
    const loose = (p) => p.slice(1).map((q, i) => line('V', ...p[i], ...q));
    const straight = [line('V', 4, -0.1, 10, -0.1), line('V', 4, 0.1, 10, 0.1), line('V', -0.1, 4, -0.1, 10), line('V', 0.1, 4, 0.1, 10)];
    for (const [label, items] of /** @type {any[]} */ ([
      ['separate lines', [loose(pts(4.1, 16)), loose(pts(3.9, 16)), straight]], ['one line a face', [path('V', pts(4.1, 20)), path('V', pts(3.9, 24)), straight]],
      ['faces whose straight parts go on', [path('V', [[-0.1, 10], ...pts(4.1, 16), [10, -0.1]]), path('V', [[0.1, 10], ...pts(3.9, 16), [10, 0.1]])]],
    ])) {
      const f = find(drawing(items), { V: 'wall' }); const round = f.walls.filter((w) => w.through);
      assert.deepEqual([f.walls.length, round.length, round[0] && round[0].t, f.openings.length], [3, 1, 0.2, 0], label + ': ' + said(f)); assert.ok(near(round[0].through, 4 - 4 * Math.SQRT1_2, 4 - 4 * Math.SQRT1_2), label + ': ' + said(f));
    }
    // Eight corners are eight walls; one arc of pieces alone is nothing.
    const octagon = find(drawing([path('V', pts(4.1, 8, 0, 2 * Math.PI)), path('V', pts(3.9, 8, 0, 2 * Math.PI))]), { V: 'wall' }); assert.deepEqual([octagon.walls.length, octagon.walls.filter((w) => w.through).length], [8, 0], said(octagon));
    assert.equal(find(drawing([path('V', pts(4.1, 20))]), { V: 'wall' }).walls.length, 0);
    // Numbers a broken file has made endless are left out, and the rest is read.
    const broken = [{ layer: 'V', ins: -1, kind: 'circle', c: [0, 0], r: Infinity, pts: [[Infinity, 0], [0, Infinity]], closed: true }, path('V', [[NaN, 0], [1, 1]]), path('V', [[Infinity, 0], [1, 1]])];
    assert.equal(find(drawing([broken, piece('V', 0, 5)]), { V: 'wall' }).walls.length, 1);
    return 'ok';
  });

  test('drawing shapes P-429: on a page of pens a curved wall is told from a door\'s swing, and lone arcs are neither', async (assert) => {
    await loaded();
    const q = Math.PI / 2; const parts = D.require('data/drawing-parts');
    const d = drawing([line('P', 0, 0, 6, 0), line('P', 0, 0.2, 6, 0.2), line('P', 0, 5, 6, 5), line('P', 0, 5.2, 6, 5.2), arc('P, bågar', 6, 2.6, 2.6, -q, q), arc('P, bågar', 6, 2.6, 2.4, -q, q), arc('P, bågar', 2, 0.2, 0.9, 0, q)], { mixed: true, grain: 0.001 });
    const layers = Object.fromEntries(parts.summarise(d, 1).layers.map((x) => [x.name, x.guess])); const f = find(d, layers);
    assert.deepEqual([layers.P, f.walls.length, f.walls.filter((w) => w.through).length, f.openings.length], ['wall', 3, 1, 1], said(f)); assert.equal(f.openings[0].kind, 'door');
    return 'ok';
  });
})();
