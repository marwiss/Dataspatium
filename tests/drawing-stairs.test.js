// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Stairs out of a plan's lines (P-2869; data/drawing-stairs in data/drawing-parts' worker), on drawings made here: a straight flight with its
 * arrow, numbers and words; landings straight on, in a quarter and in a half turn, flights side by side with and without a gap; winders; a stair cut
 * off; spirals, and winding steps in several turns and at a stair's ends (P-2903); what a person says of it; and the steps, which the write tools take and, with Python, the core builds to the storey's height.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });

  // ---- a drawing written here, in millimetres
  const at = (x, y, a = 10, b = 20) => [a, x, b, y];
  const L = 'A-STAIR';
  const line = (x1, y1, x2, y2) => [0, 'LINE', 8, L, ...at(x1, y1), ...at(x2, y2, 11, 21)];
  const poly = (pts, closed = false) => [0, 'LWPOLYLINE', 8, L, 90, pts.length, 70, closed ? 1 : 0, ...pts.flatMap((p) => at(p[0], p[1]))];
  const circle = (x, y, r) => [0, 'CIRCLE', 8, L, ...at(x, y), 40, r];
  const text = (x, y, s) => [0, 'TEXT', 8, L, ...at(x, y), 40, 100, 1, s];
  const dxf = (ents) => [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
  /** n risers along x from x0, over y0 to y1. */
  const flight = (n, x0, y0, y1, g = 270) => Array.from({ length: n }, (_v, i) => line(x0 + g * i, y0, x0 + g * i, y1));
  /** A walking line through points with an open arrow at its end. */
  const walk = (...pts) => { const [p, q] = pts.slice(-2); const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; return [poly(pts), ...[1, -1].map((k) => line(q[0], q[1], q[0] - 150 * u[0] - k * 70 * u[1], q[1] - 150 * u[1] + k * 70 * u[0]))]; };
  async function find(ents, o = {}) {
    await ready(['bearbeta']); const s = await D.require('data/drawing-parts').open(dxf(ents), 0.001);
    try { return Object.assign(await s.recognise(Object.assign({ place: { origin: [0, 0], factor: 0.001, angle: 0 }, layers: Object.fromEntries(s.summary.layers.map((x) => [x.name, x.guess])), rise: 2.7 }, o)), { summary: s.summary }); } finally { s.close(); }
  }
  const one = async (assert, ents, o) => { const f = await find(ents, o); assert.equal(f.stairs.length, 1, JSON.stringify(f.stairs.map((x) => [x.n, x.line, x.why]))); return f.stairs[0]; };
  const nears = (assert, got, want, what) => assert.ok(got.length === want.length && got.every((p, i) => Math.hypot(p[0] - want[i][0], p[1] - want[i][1]) < 0.006), what + ': ' + JSON.stringify(got));
  const SIDES = [line(0, 0, 3780, 0), line(0, 1000, 3780, 1000)];

  test('drawing stairs P-2869: risers, the arrow, numbers and words of a straight stair, whichever way it lies', async (assert) => {
    const a = await one(assert, [...flight(15, 0, 0, 1000), ...SIDES, ...walk([0, 500], [3780, 500])]);
    assert.deepEqual([a.n, a.width, a.going, a.turns.length, a.why, a.sure, a.off], [15, 1, 0.27, 0, [], true, false]); nears(assert, a.line, [[0, 0.5], [3.78, 0.5]], 'the foot and the top');
    // Drawn from the top, and with a ring at the foot.
    nears(assert, (await one(assert, [...flight(15, 0, 0, 1000), ...walk([3780, 500], [0, 500])])).line, [[3.78, 0.5], [0, 0.5]], 'the arrow leads');
    nears(assert, (await one(assert, [...flight(15, 0, 0, 1000), line(3780, 500, 0, 500), circle(3780, 500, 60)])).line, [[3.78, 0.5], [0, 0.5]], 'a ring is the foot');
    // Steps as closed rectangles, with the nosing beside each, at a slant, and the walking line broken by a word.
    const rects = Array.from({ length: 14 }, (_v, i) => [poly([[270 * i, 0], [270 * (i + 1), 0], [270 * (i + 1), 1000], [270 * i, 1000]], true), line(270 * i - 30, 0, 270 * i - 30, 1000)]).flat();
    const b = await one(assert, [...rects, line(0, 500, 1500, 500), text(1650, 450, 'UPP'), ...walk([2100, 500], [3780, 500])], { place: { origin: [5, 7], factor: 0.001, angle: 0.4 } });
    assert.deepEqual([b.n, b.going, b.why], [15, 0.27, []]); nears(assert, b.line, [[5 - 0.5 * Math.sin(0.4), 7 + 0.5 * Math.cos(0.4)], [5 + 3.78 * Math.cos(0.4) - 0.5 * Math.sin(0.4), 7 + 3.78 * Math.sin(0.4) + 0.5 * Math.cos(0.4)]], 'at a slant');
    // Numbers on the steps say the way before the arrow; without either nothing does.
    const numbers = [1, 5, 10, 14].map((n) => text(3780 - 270 * n + 100, 700, String(n)));
    const c = await one(assert, [...flight(15, 0, 0, 1000), ...numbers]); assert.deepEqual(c.why, []); nears(assert, c.line, [[3.78, 0.5], [0, 0.5]], 'the numbers rise');
    const d = await one(assert, [...flight(15, 0, 0, 1000), ...SIDES]); assert.deepEqual([d.why, d.sure, d.off], [['noway'], false, false]);
    // Down: the storey below's.
    const e = await one(assert, [...flight(15, 0, 0, 1000), ...walk([0, 500], [3780, 500]), text(200, 300, 'NED')]); assert.deepEqual([e.why, e.off], [['down'], true]); nears(assert, e.line, [[3.78, 0.5], [0, 0.5]], 'the foot is where the arrow points');
    const f = await find([...flight(15, 0, 0, 1000), ...walk([0, 500], [3780, 500])], { existing: { stairs: [[[0, 0], [3.8, 0], [3.8, 1], [0, 1]]] } }); assert.ok(f.stairs[0].exists, 'one the model has is not built again');
    return 'ok';
  });

  test('drawing stairs P-2869: a stair cut off, a count in words, and what a person says of it', async (assert) => {
    const parts = () => D.require('data/drawing-parts'); const cut = [...flight(7, 0, 0, 1000), line(1890, 0, 1890, 700), line(2160, 0, 2160, 350), line(1800, 1100, 2400, -100), ...walk([0, 500], [1700, 500])];
    const a = await one(assert, cut); assert.equal(a.n, 9, JSON.stringify(a)); assert.deepEqual([a.why, a.off], [['cut', 'few'], true]);
    const b = parts().stairAs(a, { risers: 15 }); assert.deepEqual([b.n, b.why, b.off, b.sure], [15, [], false, true]); nears(assert, b.line, [[0, 0.5], [3.78, 0.5]], 'as long as its steps');
    const c = await one(assert, [...cut, text(300, 200, '15 st x 180')]); assert.deepEqual([c.n, c.why, c.off], [15, ['cut', 'count'], false]);
    assert.deepEqual((await one(assert, [...flight(15, 0, 0, 1000), ...walk([0, 500], [3780, 500]), text(300, 200, '14 plansteg')])).why, [], 'treads are one fewer');
    const d = parts().stairAs(await one(assert, flight(15, 0, 0, 1000)), { reverse: true }); assert.deepEqual(d.why, []); nears(assert, d.line, [[3.78, 0.5], [0, 0.5]], 'turned round');
    assert.deepEqual((await one(assert, [...flight(15, 0, 0, 1000), ...walk([0, 500], [3780, 500])], { rise: 1.5 })).why, ['riser']);
    // Shelves and tiles are no stair, and are counted when they lie on its layer.
    const e = await find([line(0, 0, 2000, 0), line(0, 600, 2000, 600), line(0, 1200, 2000, 1200)]); assert.deepEqual([e.stairs.length, e.left.treads], [0, 3]);
    return 'ok';
  });

  // Two flights of 8 risers 1000 wide with a landing: straight on, round a corner, and back beside each other.
  const RUN = 7 * 270;
  const LANDED = {
    straight: [...flight(8, 0, 0, 1000), ...flight(8, RUN + 1200, 0, 1000), ...walk([0, 500], [2 * RUN + 1200, 500])],
    quarter: [...flight(8, 0, 0, 1000), ...Array.from({ length: 8 }, (_v, i) => line(RUN, 1000 + 270 * i, RUN + 1000, 1000 + 270 * i)), ...walk([0, 500], [RUN + 500, 500], [RUN + 500, 1000 + RUN])],
    gap: [...flight(8, 0, 0, 1000), ...flight(8, 0, 1100, 2100), line(RUN + 1100, 0, RUN + 1100, 2100), ...walk([0, 500], [RUN + 550, 500], [RUN + 550, 1600], [0, 1600])],
    flush: [...flight(8, 0, 0, 2000), line(0, 1000, RUN, 1000), line(RUN + 1000, 0, RUN + 1000, 2000), ...walk([0, 1500], [RUN + 500, 1500], [RUN + 500, 500], [0, 500])],
    winding: [...flight(5, 0, 0, 1000), ...Array.from({ length: 5 }, (_v, i) => line(1080, 1000 + 270 * i, 2080, 1000 + 270 * i)), line(1080, 1000, 1657, 0), line(1080, 1000, 2080, 423), ...walk([0, 500], [1580, 500], [1580, 2080])],
  };

  // P-2903. A spiral of n risers round (3000, 3000), each `step` degrees from the last, with its walking line as an arc with an arrow.
  const on = (r, a) => [3000 + r * Math.cos(a * Math.PI / 180), 3000 + r * Math.sin(a * Math.PI / 180)];
  const spiral = (n, step, from = 0) => Array.from({ length: n }, (_v, i) => line(...on(100, from + i * step), ...on(1000, from + i * step)));
  const arrow = (p, a) => [0.4, -0.4].map((d) => line(...p, p[0] + 150 * Math.cos(a + d), p[1] + 150 * Math.sin(a + d)));
  /** The arc from 10 to 300 degrees, as DXF has it, with the arrow at its end or its beginning. */
  const round = (end) => [[0, 'ARC', 8, L, ...at(3000, 3000), 40, 600, 50, 10, 51, 300], ...(end ? arrow(on(600, 300), 210 * Math.PI / 180 - 0.1) : arrow(on(600, 10), 100 * Math.PI / 180 + 0.1))];
  const up = (n, x0, x1, y0) => Array.from({ length: n }, (_v, i) => line(x0, y0 + 270 * i, x1, y0 + 270 * i));
  const WOUND = {
    // Up along x, winding steps, up along y, winding steps, and back.
    two: [...flight(4, 0, 0, 1000), line(810, 1000, 1387, 0), line(810, 1000, 1810, 423), ...up(4, 810, 1810, 1000), line(810, 1810, 1810, 2387), line(810, 1810, 1387, 2810), ...flight(4, 0, 1810, 2810), ...walk([0, 500], [1310, 500], [1310, 2310], [0, 2310])],
    // A long flight that begins and ends with winding steps, and nothing beyond them.
    ends: [...flight(9, 0, 0, 1000), line(2160, 1000, 2737, 0), line(2160, 1000, 3160, 423), line(2160, 1000, 3160, 1000), line(0, 1000, -577, 0), line(0, 1000, -1000, 423), line(-1000, 1000, 0, 1000), ...walk([-400, 500], [2600, 500])],
    // Winding steps in the first turn, a landing in the second.
    mixed: [...flight(4, 0, 0, 1000), line(810, 1000, 1387, 0), line(810, 1000, 1810, 423), ...up(4, 810, 1810, 1000), ...flight(5, -1350 + 1080, 1810, 2810), ...walk([0, 500], [1310, 500], [1310, 2310], [-270, 2310])],
    spiral: [...spiral(15, 22), ...round(true), circle(3000, 3000, 100)],
  };
  const WISH = { keep: () => true, storey: 'Plan 1', room: 50, gridName: '', spaceName: '', typeName: () => '', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.25, spaceHeight: null, stairRise: 2.7 };

  test('drawing stairs P-2903: a spiral, whichever way it turns, and what a drawing all the way round does not say', async (assert) => {
    await ready(['bearbeta', 'ai']); const parts = D.require('data/drawing-parts'); const words = D.require('data/drawing-finds').labelOf;
    const built = async (ents, o = {}) => { const f = await find(ents, o); assert.equal(f.stairs.length, 1, JSON.stringify(f.stairs.map((x) => [x.n, x.why]))); const made = parts.steps(f, WISH); assert.equal(made.steps.length, 1); return [f.stairs[0], made.steps[0].args, f]; };
    const [a, x, f] = await built(WOUND.spiral); assert.deepEqual([a.n, a.width, a.why, a.sure, a.off, f.left.treads], [15, 0.9, [], true, false, 0], JSON.stringify(a.why));
    assert.deepEqual([x.at, x.rotation, x.stair.turn, x.stair.risers, x.stair.width, x.stair.spiral], [[3, 3], 90, 'left', 15, null, { inner_radius: 0.1, outer_radius: 1, angle: 308, column: 0.1 }]); assert.ok(words(a).includes('308') && !/model\.plan/.test(words(a)), words(a));
    const [, y] = await built([...spiral(15, 22), ...round(false)]); assert.deepEqual([y.rotation, y.stair.turn, 'column' in y.stair.spiral], [218, 'right', false], 'from its last line, clockwise');
    // Its steps drawn as closed pieces, on a drawing laid at a slant.
    const [b] = await built([...Array.from({ length: 14 }, (_v, i) => poly([on(100, i * 22), on(1000, i * 22), on(1000, i * 22 + 22), on(100, i * 22 + 22)], true)), ...round(true)], { place: { origin: [5, 7], factor: 0.001, angle: 0.4 } }); assert.deepEqual([b.n, b.why], [15, []]);
    // Turned round, and with the risers a person gives; nothing says which way.
    const [c] = await built(spiral(15, 22)); assert.deepEqual([c.why, c.sure], [['noway'], false]); const back = parts.stairAs(c, { reverse: true, risers: 17 }); assert.deepEqual([back.n, back.why, back.spiral.dir], [17, [], -1]); nears(assert, [back.line[0]], [c.line[c.line.length - 1]], 'its top is its foot');
    // All the way round: numbers say where it begins, and else it is asked about.
    const numbers = [1, 4, 8, 15].map((n) => text(...on(800, 90 - (n - 0.5) * 22.5), String(n))); const [d, z] = await built([...spiral(16, 22.5), ...numbers]); assert.deepEqual([d.n, d.why, z.stair.turn, z.rotation], [16, ['round'], 'right', 0]);
    assert.deepEqual((await built(spiral(16, 22.5)))[0].why, ['noway', 'round']);
    // One the model has at the same place, and one in the change set.
    const have = D.require('data/drawing-finds').existingOf({ outlines: [] }, [Object.assign({ tool: 'create_element', ref: 'new-1' }, x)], 'Plan 1', (p) => p); assert.equal((await find(WOUND.spiral, { existing: have })).stairs[0].exists, true);
    // A table with its chairs' lines, too few to be one, is none.
    assert.equal((await find(spiral(5, 22))).stairs.length, 0);
    return 'ok';
  });

  test('drawing stairs P-2903: winding steps in several turns, at the ends of a stair, and beside a landing', async (assert) => {
    await ready(['bearbeta', 'ai']); const parts = D.require('data/drawing-parts'); const tools = D.require('ai/write-tools'); const turn = (first, k = 3) => ({ turn: 'left', first, winders: k });
    const made = async (name, ents = WOUND[name]) => { const f = await find(ents); assert.equal(f.stairs.length, 1, name + ' ' + JSON.stringify(f.stairs.map((x) => [x.n, x.line]))); const list = parts.steps(f, WISH).steps; const cs = tools.create(name); for (const s of list) { const got = tools.call(cs, s.tool, s.args); assert.ok(!got.error, name + ' ' + s.tool + ': ' + got.error); } return { x: f.stairs[0], ops: cs.ops, args: list[0].args }; };
    const two = await made('two'); assert.deepEqual([two.x.n, two.x.why, two.x.unmade, two.ops.length], [16, ['winding'], false, 1]); const st = two.ops[0].stair; assert.deepEqual([st.risers, st.turn, st.first, st.winders, st.more_turns], [16, 'left', 4, 3, [turn(4)]]);
    const ends = await made('ends'); assert.deepEqual([ends.x.n, ends.ops[0].at, ends.ops[0].rotation, ends.ops[0].stair.first, ends.ops[0].stair.more_turns], [15, [-0.5, 1], 270, 1, [turn(9)]]);
    // The other way up: the same stair to the right.
    const back = parts.stairAs(ends.x, { reverse: true }); const again = parts.steps({ walls: [], openings: [], slabs: [], holes: [], spaces: [], columns: [], stairs: [back], grid: null, left: {} }, WISH).steps[0].args; assert.deepEqual([again.at, again.rotation, again.stair.turn, again.stair.more_turns], [[2.66, 1], 270, 'right', [Object.assign(turn(9), { turn: 'right' })]]);
    const mixed = await made('mixed'); assert.deepEqual(mixed.ops.map((op) => [op.tool, op.ifc_class || '', op.stair ? op.stair.risers : null]), [['create_element', 'IfcStair', null], ['create_element', 'IfcStairFlight', 10], ['create_slab', '', null], ['create_element', 'IfcStairFlight', 5]]); assert.deepEqual([mixed.ops[1].stair.winders, mixed.ops[1].stair.first, mixed.ops[3].z], [3, 4, 1.8]);
    // What the change set says of them, and what the tools refuse.
    const text1 = tools.describe(two.ops[0]); assert.ok(!/ai\.change|undefined|null/.test(text1) && (text1.match(/3/g) || []).length >= 2, text1);
    const wrong = (stair, words) => { const got = tools.call(tools.create('w'), 'create_element', Object.assign({}, two.args, { stair: Object.assign({}, two.args.stair, stair) })); assert.ok(got.error && got.error.includes(words), words + ': ' + JSON.stringify(got)); };
    wrong({ more_turns: [turn(4), turn(2), turn(2)] }, 'one or two turns'); wrong({ winders: null }, 'after one that winds'); wrong({ angle: 180, winders: 6 }, 'follow a quarter turn'); wrong({ more_turns: [turn(12)] }, 'and it has 16'); wrong({ more_turns: [{ turn: 'up', first: 2, winders: 3 }] }, 'must be left or right');
    return 'ok';
  });

  test('drawing stairs P-2869: flights with a landing or winders are one stair, built in the core\'s form or as drawn', async (assert) => {
    await ready(['bearbeta', 'ai']); const parts = D.require('data/drawing-parts'); const tools = D.require('ai/write-tools');
    const want = { straight: ['straight', '', 16, 4], quarter: ['quarter', 'left', 16, 1], gap: ['half', 'left', 16, 4], flush: ['half', 'right', 16, 1], winding: ['quarter', 'left', 12, 1] };
    for (const [name, [type, side, n, count]] of Object.entries(want)) {
      const f = await find(LANDED[name], { rise: name === 'winding' ? 2.1 : 2.7 }); assert.equal(f.stairs.length, 1, name + ' ' + JSON.stringify(f.stairs.map((x) => [x.n, x.line]))); const x = f.stairs[0];
      assert.deepEqual([x.turns.map((q) => q.type), x.turns[0].side, x.n, x.why], [[type], side, n, name === 'winding' ? ['winding'] : []], name + ' ' + JSON.stringify(x));
      const made = parts.steps(f, { keep: () => true, storey: 'Plan 1', room: 50, gridName: '', spaceName: '', typeName: () => '', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.25, spaceHeight: null, stairRise: 2.7 });
      assert.equal(made.steps.length, count, name + ' ' + JSON.stringify(made.steps)); assert.ok(made.taken.has(x.id));
      const cs = tools.create(name); for (const s of made.steps) { const got = tools.call(cs, s.tool, s.args); assert.ok(!got.error, name + ' ' + s.tool + ': ' + got.error); }
      if (count > 1) assert.ok(cs.ops.slice(1).every((op) => op.part_of === cs.ops[0].ref), 'its parts are the stair\'s'); else assert.deepEqual([cs.ops[0].stair.turn, cs.ops[0].stair.first, cs.ops[0].stair.risers], [side, name === 'winding' ? 5 : 8, n]);
      const words = D.require('data/drawing-finds').labelOf(x); assert.ok(words.includes(String(n)) && !/model\.plan/.test(words), words);
    }
    // Nothing says where the landing of two flights beside each other is.
    const open = await one(assert, [...flight(8, 0, 0, 1000), ...flight(8, 0, 1100, 2100)]); assert.ok(open.why.includes('landing') && open.why.includes('noway'), JSON.stringify(open.why));
    // Two stairs far apart are two.
    assert.equal((await find([...flight(15, 0, 0, 1000), ...flight(15, 0, 9000, 10000)])).stairs.length, 2);
    return 'ok';
  });

  test('drawing stairs P-2869: Bygg delar shows the stairs with their arrow, turns one round and takes the number of risers a person gives', async (assert) => {
    await ready(['bearbeta', 'ai']); const datasets = D.require('data/datasets'); const tools = D.require('ai/write-tools'); const parts = D.require('ui/bearbeta/drawing-parts');
    const drawing = await D.require('io/import').run(new File([dxf([...flight(9, 0, 0, 1000), ...LANDED.flush.map((e) => e.map((v, i) => (e[i - 1] === 20 || e[i - 1] === 21 ? v + 5000 : v)))])], 'trappor.dxf'), { format: 'model' }, null, 'Trappritning');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px'; document.body.appendChild(el); let panel = /** @type {any} */ (null);
    const PLAN = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [], grids: [], fills: [] }; const UP = { name: 'Plan 2', elevation: 2.755, frame: { origin: [0, 0, 2.755], angle: 0 }, outlines: [], axes: [] }; const cs = tools.create('trappor'); const view = await D.require('viz/ol-storey').create(el, PLAN); parts.forget();
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 500; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what + (panel ? ' ' + panel.state.step + ' ' + panel.state.error : '')); };
    try {
      panel = parts.create({ ui: { toast: { show: () => {} } } }, { view, item: { dataset: drawing.id, kind: 'dxf', storey: 'Plan 1', origin: [0, 0], rotation: 0, scale: 1, units: 'mm', opacity: 1, visible: true }, name: 'Trappritning', storey: 'Plan 1', done: () => {},
        host: { storeys: () => ['Plan 1', 'Plan 2'], planOf: (k) => (k === 'Plan 1' ? PLAN : UP), load: async () => {}, types: () => [], ops: () => cs.ops, add: (steps) => { for (const x of steps) { const got = tools.call(cs, x.tool, x.args); if (got.error) return { added: 0, refused: { step: 1, tool: x.tool, error: got.error } }; } return { added: steps.length, refused: null }; } } });
      el.appendChild(panel.el);
      const dialog = await until(() => document.querySelector('[data-plan-parts-dialog]'), 'dialog'); assert.equal(dialog.querySelector(`[data-plan-parts-role="${L}"]`).value, 'stair'); assert.equal(dialog.querySelector('[data-plan-parts-measure="stairRise"]').value, '2,76', 'shown to the centimetre'); assert.equal(panel.state.choice.measures.stairRise, 2.755, 'and kept to the millimetre');
      const go = Array.from(dialog.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop(); (go.querySelector('button') || go).click();
      await until(() => panel.state.step === 'finds' && panel.el.querySelector('[data-plan-parts-kind="stair"]'), 'finds'); const of = () => panel.state.finds.stairs; assert.deepEqual(of().map((x) => [x.n, x.why, panel.state.off.has(x.id)]), [[9, ['noway', 'few'], true], [16, [], false]]);
      const q = (/** @type {string} */ what, /** @type {any} */ x) => panel.el.querySelector(`[data-plan-parts-${what}="${x.id}"]`); const press = (b) => (b.querySelector('button') || b).click(); const foot = of()[0].line[0];
      press(q('turn', of()[0])); assert.deepEqual([of()[0].line[1], of()[0].why], [foot, ['few']], 'turned round, and still too few');
      const input = q('risers', of()[0]); input.value = '0'; input.dispatchEvent(new Event('change')); assert.ok(input.hasAttribute('error')); input.value = '16'; input.dispatchEvent(new Event('change'));
      assert.deepEqual([of()[0].n, of()[0].sure, panel.state.off.size], [16, true, 0]); view.map.renderSync();
      const out = panel.add(); assert.equal(out.refused, null, JSON.stringify(out.refused)); assert.deepEqual(cs.ops.map((x) => [x.ifc_class, x.stair.risers, x.stair.rise]), [['IfcStair', 16, 2.755], ['IfcStair', 16, 2.755]]);
      // The drawing read again: both are in the change set.
      const back = D.require('data/drawing-finds').existingOf(PLAN, cs.ops, 'Plan 1', (p) => p); const again = await find(LANDED.flush, { place: { origin: [0, 5], factor: 0.001, angle: 0 }, existing: back }); assert.deepEqual(again.stairs.map((x) => x.exists), [true]);
    } finally { if (panel) panel.destroy(); view.destroy(); el.remove(); await datasets.remove(drawing.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('drawing stairs P-2869 with Python: the core builds each form from the floor to the storey above', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const parts = D.require('data/drawing-parts'); const model = D.require('data/model'); const made = /** @type {string[]} */ ([]);
    try {
      const first = await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'hus.ifc'), { format: 'model' }, null, 'Trappor'); made.push(first.id);
      const cs = w.create('trappor'); let n = 0;
      for (const [name, ents] of Object.entries(LANDED).concat(Object.entries(WOUND))) {
        const f = await find(ents, { place: { origin: [0, 10 * n++], factor: 0.001, angle: 0 } });
        for (const s of parts.steps(f, { keep: () => true, storey: 'Plan 1', room: 50, gridName: '', spaceName: '', typeName: () => '', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.25, spaceHeight: null, stairRise: 2.7 }).steps) { const got = w.call(cs, s.tool, s.args, { by: 'hand' }); assert.ok(!got.error, name + ': ' + got.error); }
      }
      const out = await io.previewChangeset(first.id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
      const id = (await D.require('io/import').run(new File([out.bytes], 't.ifc'), { format: 'model' }, null, 'Trappor 2')).id; made.push(id);
      const ifc = new TextDecoder().decode(out.bytes); assert.equal((ifc.match(/=\s*IFCSTAIR\(/g) || []).length, 9); assert.equal((ifc.match(/=\s*IFCSTAIRFLIGHT\(/g) || []).length, 14, 'two each, and one that winds; a stair that winds all the way has one, one with a landing besides two');
      for (const form of ['TWO_STRAIGHT_RUN_STAIR', 'QUARTER_TURN_STAIR', 'HALF_TURN_STAIR', 'QUARTER_WINDING_STAIR', 'TWO_QUARTER_WINDING_STAIR', 'SPIRAL_STAIR', 'WINDER']) assert.ok(ifc.includes('.' + form + '.'), form);
      const rows = await model.rowsOf(id, "select id from data where typ = 'IfcStair'"); assert.equal(rows.length, 9);
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 240000);
})();
