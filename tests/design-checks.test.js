// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the design checks (P-404; analysis/design-core, analysis/design-checks and the card Designkontroller in Kontrollera): a
 * house written here that is in order, and the same house without its upper door, its stair, its railing or its rooms, read with
 * both IFC engines. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { house } = D.require('tests/house-fixture');
  const { t } = D.require('ui/i18n');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function model(name, o) {
    const made = house(o);
    const ds = await D.require('io/import').run(new File([made.text], name + '.ifc'), { format: 'model' }, null, name);
    created.push(ds.id);
    return { ds, ids: made.ids };
  }
  /** The house's stair goes up through a hole, and the house has no roof: nothing is above it to measure to. */
  const OPEN = { why: 'headroom', checks: ['D10'], n: 1 };
  const found = (r) => Object.fromEntries(r.checks.filter((c) => c.count).map((c) => [c.id, c.ids]));

  test('design checks: a house in order has only its open stair to look at, and what is left out is found, in both engines (P-404)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks'));
    const ifc = D.require('engines/ifc');
    const whole = await model('Design hel');
    const r = await design.run(whole.ds.id);
    assert.deepEqual([r.rooms, r.doors, r.stairs, r.entrances, r.unread], [4, 3, 1, 1, [{ why: 'swing', checks: ['D07'] }, { why: 'ground', checks: ['D08'] }, OPEN]], 'no door of the house says how it opens, and it has no ground');
    assert.deepEqual(r.absent, ['D09', 'D11'], 'no beam and no roof: neither passed nor missing'); const bare2 = { D12: [whole.ids['Hall 2'], whole.ids['Rum 2']] };
    assert.deepEqual(found(r), { D06: [whole.ids.Trappa], ...bare2 }, 'the stair\'s two open sides, and the upper rooms, for the house has no roof (P-3068)');
    const side = r.checks.find((c) => c.id === 'D06').examples[0];
    assert.ok(side.length > 2 && side.length < 3.5 && side.fall > 2 && side.fall < 2.8, JSON.stringify(side));
    assert.deepEqual(found(await design.run(whole.ds.id, { fall: 3 })), bare2, 'a deeper fall asked for');
    const other = ifc.DEFAULT === 'ifclite' ? 'web-ifc' : 'ifclite';
    const kinds = Object.keys(design.KIND); const bytes = new TextEncoder().encode(house().text);
    const count = async (engine) => (await ifc.bodies(bytes, kinds, { engine })).map((b) => `${b.id} ${b.type}`).sort();
    assert.deepEqual(await count(other), await count(ifc.DEFAULT), 'the same elements in the two engines');
    const door = await model('Design utan dorr', { upperDoor: false });
    assert.deepEqual(found(await design.run(door.ds.id)).D01, [door.ids['Rum 2']], 'the upper room has no way in');
    const stair = await model('Design utan trappa', { stair: false });
    const up = await design.run(stair.ds.id);
    assert.deepEqual(found(up).D03, [stair.ids['Hall 2'], stair.ids['Rum 2']], 'the upper storey, marked by its rooms');
    assert.equal(up.checks.find((c) => c.id === 'D03').examples[0].namn, 'Plan 2');
    const rail = await model('Design utan racke', { rail: false });
    const edges = found(await design.run(rail.ds.id)).D06;
    assert.deepEqual(['Bjalklag 1', 'Bjalklag 2', 'Bjalklag 3'].map((n) => edges.includes(rail.ids[n])), [true, true, true], 'the three open sides of the hole');
    assert.ok(!edges.includes(rail.ids['Bjalklag 4']), 'not where the stair comes up');
    const slab = (await design.run(rail.ds.id)).checks.find((c) => c.id === 'D06').examples.find((x) => x.sides.length === 1); const words = design.detailOf({ id: 'D06' }, slab); assert.equal(words.split(D.require('ui/i18n').formatNumber(slab.fall, { maximumFractionDigits: 2 })).length, 2, 'one side is told once: ' + words);
    const bare = await design.run((await model('Design utan rum', { rooms: false })).ds.id);
    assert.deepEqual([bare.unread, bare.checks.filter((c) => c.status === 'unread').map((c) => c.id).sort()], [[{ why: 'rooms', checks: ['D01', 'D02', 'D03', 'D04', 'D12', 'D13', 'D14'] }, { why: 'swing', checks: ['D07'] }, { why: 'ground', checks: ['D08'] }, OPEN], ['D01', 'D02', 'D03', 'D04', 'D07', 'D08', 'D10', 'D12', 'D13', 'D14']], 'not made is not passed');
    return `${r.seconds} s`;
  }, 240000);

  test('design checks: an edge without a guard says which side it is and how long, and a hatch over a hole or a breast under a window is no fall (P-3090)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks')); const core = D.require('analysis/design-core').dataspatiumDesignCore;
    const box = (a, b) => { const [x, y, z] = a; const [X, Y, Z] = b; return { pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };
    // A floor of 6 × 6 m as one body, with a hole of 2 × 1 m in it, over the ground floor.
    const floor = { id: 1, kind: 'floor', pos: /** @type {number[]} */ ([]), ix: /** @type {number[]} */ ([]) }; const xs = [0, 2, 4, 6]; const ys = [0, 2, 3, 6];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) { const b = box([xs[i], ys[j], 2.8], [xs[i + 1], ys[j + 1], 3]); const n = floor.pos.length / 3; floor.pos.push(...b.pos); floor.ix.push(...b.ix.map((k) => k + n)); }
    const base = Object.assign({ id: 2, kind: 'floor' }, box([-1, -1, -0.2], [7, 7, 0])); const run = (...more) => core({ items: [floor, base, ...more] }).findings.D06;
    const sides = (list) => list[0].sides.map((s) => [s.hole ? 'hole' : 'edge', s.side, s.length, s.fall].join(' ')).sort();
    const outer = ['edge e 6 3', 'edge n 6 3', 'edge s 6 3', 'edge w 6 3']; const open = run(); assert.deepEqual(sides(open), outer.concat(['hole e 1 3', 'hole n 2 3', 'hole s 2 3', 'hole w 1 3']).sort());
    assert.deepEqual(sides(run(Object.assign({ id: 3, kind: 'door' }, box([2, 2, 2.95], [4, 3, 3])))), outer, 'a hatch lies over the hole');
    assert.deepEqual(sides(run(Object.assign({ id: 3, kind: 'cover' }, box([2, 2, 2.6], [4, 3, 2.62])))).length, 8, 'a ceiling under it is none');
    const breast = Object.assign({ id: 4, kind: 'wall' }, box([0, -0.2, 3], [6, 0, 3.7])); const pane = Object.assign({ id: 5, kind: 'guard' }, box([0, -0.12, 3.7], [6, -0.08, 4.9]));
    assert.ok(sides(run(breast)).includes('edge s 6 3'), 'a breast of 0.7 m alone is too low'); assert.ok(!sides(run(breast, pane)).some((s) => s.startsWith('edge s')), 'with its window it guards');
    const said = design.detailOf({ id: 'D06' }, open[0]); assert.ok(said.includes(t('designcheck.D06.side.n')) && !/designcheck|\{/.test(said) && said.endsWith('…'), said);
    return said;
  }, 60000);

  test('design checks: a column in a door\'s swing, on the side it opens to and up to its height, and in front of it by the person\'s own depth (P-815)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks'));
    // The door between the rooms, 1 m wide at x 4.05-4.15 and y 2.5-3.5; its frame is the house's, so that it opens toward +y.
    const core = D.require('analysis/design-core').dataspatiumDesignCore;
    const box = (a, b) => { const [x, y, z] = a; const [X, Y, Z] = b; return { pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };
    const wall = Object.assign({ id: 1, kind: 'wall' }, box([0, 0, 0], [5, 0.3, 2.8]));
    const at = [2, 0.1]; const swing = (hinge, sides) => ({ at, along: [1, 0], leaves: sides && [{ hinge, share: 1, sides }] });
    const door = (s) => Object.assign({ id: 2, kind: 'door', swing: s }, box([2, 0.1, 0], [3, 0.2, 2.1]));
    const post = (x, y, z = 0, side = 0.1) => Object.assign({ id: 3, kind: 'column' }, box([x, y, z], [x + side, y + side, z + 3]));
    const run = (s, thing, front) => core({ items: [wall, door(s), thing], front }).findings.D07.map((f) => [f.id, f.detail, f.others]);
    assert.deepEqual(run(swing(0, [1]), post(2.5, 0.7)), [[2, 'swing', [3]]]);
    assert.deepEqual(run(swing(0, [1]), post(2.85, 1.05)), [], 'outside the leaf\'s quarter of a circle');
    assert.deepEqual(run(swing(1, [1]), post(2.1, 1.05)), [], 'hinged at the other end');
    assert.deepEqual(run(swing(0, [1]), post(2.85, 1.05), 1), [[2, 'front', [3]]], 'but in front of the door');
    assert.deepEqual(run(swing(0, [1]), post(2.5, -0.4)), [], 'behind the door');
    assert.deepEqual(run(swing(0, [1, -1]), post(2.5, -0.4)), [[2, 'swing', [3]]], 'a leaf that swings both ways');
    assert.deepEqual(run(swing(0, [1]), post(2.5, 0.7, 2.2)), [], 'above the door');
    assert.deepEqual(run(swing(0, null), post(2.5, 1.2), 0.8), [], 'the depth is from the wall\'s face, 0.3 m');
    assert.deepEqual(run(swing(0, null), post(2.5, 1.05), 0.8), [[2, 'front', [3]]]);
    assert.deepEqual([core({ items: [wall, door(swing(0, null))] }).unswung, core({ items: [wall, door(swing(0, [1]))] }).unswung], [1, 0]);
    // Read from a file: Dorr 1 lies with its width across its frame, which the core measures on the body.
    const post2 = /** @type {any} */ (['Pelare', 0, [4, 3.55, 0], [4.1, 3.6, 2.6], 'COLUMN', 'IFCCOLUMN']);
    const clear = await design.run((await model('Design slag', { swing: 'SINGLE_SWING_LEFT', furniture: [['Pelare', 0, [6, 4.5, 0], [6.2, 4.7, 2.6], 'COLUMN', 'IFCCOLUMN']] })).ds.id);
    assert.deepEqual([clear.unread, clear.unswung, clear.checks.find((c) => c.id === 'D07').status], [[{ why: 'ground', checks: ['D08'] }, OPEN], 2, 'pass']);
    const { ds, ids } = await model('Design i slaget', { swing: 'SINGLE_SWING_LEFT', furniture: [post2] });
    const got = (await design.run(ds.id)).checks.find((c) => c.id === 'D07');
    assert.deepEqual([got.ids, design.detailOf(got, got.examples[0])], [[ids['Dorr 1']], t('designcheck.D07.swing', { names: 'Pelare' })]);
    return 'ok';
  }, 180000);

  test('design checks: the ground along the outer walls stands above the floor, lies below a wall nothing carries, or rises away from it (P-819)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks'));
    const core = D.require('analysis/design-core').dataspatiumDesignCore;
    const box = (a, b) => { const [x, y, z] = a; const [X, Y, Z] = b; return { pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };
    // A room of 6 x 4 m with four walls, and ground that is level or slopes in y: z = level + rise * y.
    const parts = [[1, [0, -0.2, 0], [6, 0, 2.6]], [2, [0, 4, 0], [6, 4.2, 2.6]], [3, [-0.2, -0.2, 0], [0, 4.2, 2.6]], [4, [6, -0.2, 0], [6.2, 4.2, 2.6]]].map(([id, a, b]) => Object.assign({ id, kind: 'wall' }, box(a, b)))
      .concat(Object.assign({ id: 5, kind: 'room' }, box([0, 0, 0], [6, 4, 2.5])));
    const ground = (level, rise = 0) => { const z = (y) => level + rise * y; return { id: 9, kind: 'ground', pos: [-20, -20, z(-20), 30, -20, z(-20), 30, 20, z(20), -20, 20, z(20)], ix: [0, 1, 2, 0, 2, 3] }; };
    const run = (g, more = [], limits = {}) => core(Object.assign({ items: parts.concat(g, more) }, limits));
    const said = (r) => r.findings.D08.map((f) => [f.id, f.parts.map((p) => `${p.kind} ${p.amount}`)]);
    const level = run(ground(0)); assert.deepEqual([level.outer, said(level)], [4, []], 'level with the floor');
    assert.deepEqual(said(run(ground(0.3))), [1, 2, 3, 4].map((id) => [id, ['buried 0.3']]));
    assert.deepEqual(said(run(ground(0.3), [], { buried: 0.3 })), [], 'as much as the person lets pass');
    assert.deepEqual(said(run(ground(-0.4))), [1, 2, 3, 4].map((id) => [id, ['hanging 0.4']]));
    assert.deepEqual(said(run(ground(-0.4), [Object.assign({ id: 6, kind: 'floor' }, box([-0.2, -0.2, -0.3], [6.2, 4.2, 0]))])), [], 'a slab carries the walls');
    // Rising 5 cm a metre toward +y from -0.25: the ground falls to the wall at the far side alone.
    const slope = said(run(ground(-0.25, 0.05), [], { hang: 1 }));
    assert.deepEqual(slope, [[2, ['toward 0.05']]]);
    assert.deepEqual([run([]).outer, core({ items: parts.map((p) => (p.kind === 'wall' ? Object.assign({}, p, { external: false }) : p)).concat(ground(0.3)) }).findings.D08], [0, []], 'an inner wall is none of it');
    // From a file: a terrain below the house, whose walls the slab carries on the ground floor alone.
    const { ds, ids } = await model('Design mark', { furniture: [['Mark', 0, [-10, -10, -1], [20, 20, 0.2], 'TERRAIN', 'IFCGEOGRAPHICELEMENT']] });
    const got = (await design.run(ds.id)).checks.find((c) => c.id === 'D08');
    assert.deepEqual([got.ids, design.detailOf(got, got.examples[0])], [['Vagg S1', 'Vagg N1', 'Vagg V1', 'Vagg O1'].map((n) => ids[n]), t('designcheck.D08.buried', { amount: D.require('ui/i18n').formatNumber(0.2), length: D.require('ui/i18n').formatNumber(8.4) })]);
    return 'ok';
  }, 180000);

  test('design checks: how much of a beam\'s ends rests on walls and columns, against the length the person types, and a joint end-on is none (P-820)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks'));
    const core = D.require('analysis/design-core').dataspatiumDesignCore;
    const box = (a, b) => { const [x, y, z] = a; const [X, Y, Z] = b; return { pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };
    const walls = [Object.assign({ id: 1, kind: 'wall' }, box([0, 0, 0], [0.2, 4, 2.5])), Object.assign({ id: 2, kind: 'wall' }, box([5, 0, 0], [5.2, 4, 2.5]))];
    const beam = (a, b) => Object.assign({ id: 3, kind: 'beam' }, box(a, b));
    const run = (b, bearing, more = []) => { const r = core({ items: walls.concat(more, b), bearing }); return r.findings.D09.map((f) => f.parts.map((p) => `${p.kind} ${Math.round(p.amount * 100)}`)); };
    const resting = beam([0.1, 1.9, 2.5], [5.05, 2.1, 2.8]);
    assert.deepEqual(run(resting, 0.1), [['short 5']], '10 cm at one end, 5 at the other');
    assert.deepEqual([run(resting, 0.05), run(resting, 0), core({ items: walls.concat(resting) }).beams], [[], [], 1]);
    assert.deepEqual(run(beam([0.1, 1.9, 2.2], [5.05, 2.1, 2.45]), 0.1), [['short 5']], 'let into the walls');
    assert.deepEqual(run(beam([0.2, 1.9, 2.1], [5, 2.1, 2.4]), 0.1), [], 'fastened end-on between the walls');
    assert.deepEqual(run(beam([0, 1.9, 2.5], [4, 2.1, 2.8]), 0.1), [['free 0']], 'an end in the air');
    assert.deepEqual(run(beam([0, 1.9, 2.5], [4, 2.1, 2.8]), 0.1, [Object.assign({ id: 4, kind: 'column' }, box([3.85, 1.9, 0], [4.05, 2.1, 2.49]))]), [], 'a column a centimetre below');
    assert.deepEqual([run(beam([-0.6, 1.9, 2.5], [5.2, 2.1, 2.8]), 0.1), run(beam([-0.6, 1.9, 2.5], [5.2, 2.1, 2.8]), 0.25)], [[], [['short 20', 'short 20']]], 'an end that goes on past its wall');
    // The whole turned 30 degrees in plan, and the beam's far end half a metre up.
    const c = Math.cos(Math.PI / 6); const s = 0.5;
    const turned = (it, rise = 0) => Object.assign({}, it, { pos: it.pos.map((v, i) => { const k = i - i % 3; const x = it.pos[k]; const y = it.pos[k + 1]; return i % 3 === 0 ? c * x - s * y : i % 3 === 1 ? s * x + c * y : v + (x > 1 ? rise : 0); }) });
    const all = (rise) => core({ items: walls.map((w) => turned(w)).concat(turned(resting, rise)), bearing: 0.1 }).findings.D09.map((f) => f.parts.map((p) => p.kind));
    assert.deepEqual([all(0), all(0.5)], [[['short']], [['free']]], 'the far end above its wall');
    const { ds, ids } = await model('Design balk', { furniture: [['Balk', 1, [3.95, 2, 5.8], [8.1, 2.2, 6], 'BEAM', 'IFCBEAM']] });
    const none = await design.run(ds.id);
    assert.ok(none.unread.some((u) => u.why === 'bearing') && none.checks.find((c) => c.id === 'D09').status === 'unread', 'no length typed');
    const got = (await design.run(ds.id, { bearing: 0.15 })).checks.find((c) => c.id === 'D09');
    assert.deepEqual([got.ids, design.detailOf(got, got.examples[0])], [[ids.Balk], t('designcheck.D09.short', { mm: '100' })]);
    return 'ok';
  }, 180000);

  test('design checks: the free height over a stair\'s steps is measured to what lies above, and a stair with nothing above it says so (P-982)', async (assert) => {
    const design = await D.ensure(['draw'], () => D.require('analysis/design-checks'));
    const headroom = D.require('analysis/stair-headroom');
    const box = (id, kind, a, b, more) => { const [x, y, z] = a; const [X, Y, Z] = b; return Object.assign({ id, kind, pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }, more); };
    const joined = (id, kind, list, more) => { const out = Object.assign({ id, kind, pos: [], ix: [] }, more); for (const b of list) { const n = out.pos.length / 3; out.pos.push(...b.pos); out.ix.push(...b.ix.map((i) => i + n)); } return out; };
    // Fifteen steps of 0.18 x 0.25 m with a nosing of 20 mm, up to a floor whose top is at 2.70 and underside at 2.45.
    const flight = (id, n = 15, at = [0, 0, 0], more) => joined(id, 'stair', Array.from({ length: n }, (_x, i) => box(0, '', [at[0] + i * 0.25 - 0.02, at[1], at[2] + i * 0.18], [at[0] + (i + 1) * 0.25, at[1] + 1, at[2] + (i + 1) * 0.18])), more);
    const floor = (x0, x1, z = 2.45) => box(2, 'floor', [x0, -1, z], [x1, 2, z + 0.25]);
    const read = (...items) => headroom.dataspatiumStairHeadroom({ items }).map((x) => [x.clear, x.over]);
    assert.deepEqual(read(flight(1)), [[null, null]], 'nothing above');
    assert.deepEqual(read(flight(1), floor(3.75, 8)), [[null, null]], 'the floor the stair meets');
    assert.deepEqual(read(flight(1), floor(3.44, 8)), [[null, null]], 'nor its edge 60 mm in over the last step');
    assert.deepEqual(read(flight(1), floor(-5, 0.75)), [[1.91, 2]], 'over the third step');
    assert.deepEqual(read(flight(1), floor(3, 8, 2.41)), [[0.07, 2]], '70 mm');
    assert.deepEqual(read(flight(1), floor(-5, 8)), [[0.11, 2]], 'no hole in the floor: the last step before it');
    // At the well's rim (P-1384): a thin floor over the last step, which one steps onto; the same edge a step further in is in the way; a parapet in the stair's form is not walked on.
    const thin = (x0) => box(2, 'floor', [x0, -1, 2.55], [8, 2, 2.7]); const parapet = box(0, '', [0, 0, 0], [3.75, 0.15, 3.6]);
    assert.deepEqual([read(flight(1, 14), thin(3.25)), read(flight(1, 14), thin(3))], [[[null, null]], [[0.21, 2]]], 'a thin floor over the last step, and over the last two');
    assert.deepEqual([read(joined(1, 'stair', [flight(0), parapet]), floor(-5, -0.5), box(3, 'floor', [0, -1, 5.1], [8, 0.3, 5.3])), read(flight(1), floor(-5, 0.12))], [[[2.4, 3]], [[2.27, 2]]], 'measured from the steps beside the parapet, and right to the rim');
    const layers = Array.from({ length: 15 }, (_x, i) => box(20 + i, 'cover', [i * 0.25, 0, (i + 1) * 0.18], [(i + 1) * 0.25, 1, (i + 1) * 0.18 + 0.02]));
    assert.deepEqual(read(flight(1), floor(-5, 0.75), ...layers), [[1.89, 2]], 'from the top of the covering on the steps');
    assert.deepEqual(read(joined(1, 'stair', [flight(0), box(0, '', [0, 0, 1], [3, 0.05, 1.05])]), floor(-5, 0.75)), [[1.91, 2]], 'a handrail in the stair\'s form is no ceiling');
    assert.deepEqual(read(flight(1, 8, [0, 0, 0], { group: 9 }), flight(4, 8, [0, 0, 2.2], { group: 9 })), [[2.02, 4]], 'under the next flight of the same stair');
    assert.deepEqual(read(...Array.from({ length: 15 }, (_x, i) => box(30 + i, 'stair', [i * 0.125, 0, 0], [(i + 1) * 0.125, 1, (i + 1) * 0.18], { group: 9 })), floor(-5, 0.75)), [[1.37, 2]], 'a stair whose steps are bodies of their own, narrower than the piece read: the sixth step');
    // Whatever else hangs there counts too (P-1001): a wall on the floor above, a plate, a column's foot; what stands on a step or beside it does not.
    const part = (kind, z, more) => box(50, kind, [0.5, 0, z], [0.75, 1, z + 1], more);
    assert.deepEqual(['wall', 'guard', 'column', 'base', 'part'].map((kind) => read(flight(1), part(kind, 2.4))[0]), Array(5).fill([1.86, 50]), 'over the third step');
    assert.deepEqual([read(flight(1), part('guard', 1.44, { rail: true })), read(flight(1), box(50, 'wall', [0.5, 0, 0.54], [0.75, 1, 2])), read(flight(1), box(50, 'wall', [0, 0.95, 0], [4, 1.1, 6]))], [[[null, null]], [[null, null]], [[null, null]]], 'a railing, a wall on the step, a wall along the side');
    assert.deepEqual(read(...Array.from({ length: 8 }, (_x, i) => box(30 + i, i % 2 ? 'part' : 'stair', [i * 0.25 - 0.12, 0, i * 0.18], [(i + 1) * 0.25, 1, i * 0.18 + 0.04], { whole: 9 })), floor(-5, 0.75)), [[2.05, 2]], 'a plate of the stair is its next step');
    const far = [flight(1), floor(-5, 0.75)].map((it) => Object.assign({}, it, { pos: it.pos.map((v, i) => v + [674000, 6580000, 30][i % 3]) }));
    const there = headroom.dataspatiumStairHeadroom({ items: far })[0];
    assert.ok(there.clear === 1.91 && Math.abs(there.point[2] - 30.54) < 0.001 && there.box[0] > 673999, JSON.stringify(there));
    const list = headroom.dataspatiumStairHeadroom({ items: [flight(1), floor(-5, 0.75), flight(3, 15, [0, 20, 0])] });
    assert.deepEqual([headroom.judge(list).low.map((x) => [x.id, x.clear]), headroom.judge(list).measured, headroom.judge(list).open, headroom.judge(list, 1.9).low], [[[1, 1.91]], 1, [3], []], 'another limit is the person\'s');
    // In a file: the house with a ceiling over the stair, an IfcCovering 1.9 m over the sixth step.
    const { ds, ids } = await model('Design trappa', { furniture: [['Undertak', 1, [1.6, 1.1, 2.99], [1.9, 1.9, 3.05], 'CEILING', 'IFCCOVERING']] });
    const r = await design.run(ds.id); const got = r.checks.find((c) => c.id === 'D10');
    assert.deepEqual([got.count, got.examples[0].typ, r.unread.some((u) => u.why === 'headroom')], [1, 'IfcStairFlight', false], JSON.stringify(got));
    assert.ok(got.examples[0].clear < 2 && design.detailOf(got, got.examples[0]).includes('Undertak'), design.detailOf(got, got.examples[0]));
    assert.ok(ids.Undertak && design.CHECKS.some((c) => c.id === 'D10') && (await design.run(ds.id, { headroom: 1 })).checks.find((c) => c.id === 'D10').status === 'pass');
    const defects = await D.ensure(['kontrollera'], () => D.require('analysis/defects'));
    assert.ok((await defects.gather(ds.id)).defects.some((d) => d.key === 'design/D10'), 'in Brister');
    return 'ok';
  }, 240000);

  test('design checks: the card in Kontrollera runs on the button, says the rule and the app\'s own limits, and marks the elements (P-404)', async (assert) => {
    const { ds, ids } = await model('Design kort', { rail: false });
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'design');
      const press = (sel) => { const b = card.querySelector(sel); /** @type {any} */ (b.querySelector('button') || b).click(); };
      assert.equal(/** @type {any} */ (card.querySelector('[data-design-fall]')).value, '0.5');
      press('[data-design-run]');
      const edge = await waitFor(() => card.querySelector('[data-design-check="D06"]'), 60000, 'the finding');
      assert.ok(edge.textContent.includes('BFS 2024:9'), 'the rule named');
      assert.ok(edge.querySelector(`[data-design-example="${ids['Bjalklag 1']}"]`), 'the floor listed');
      assert.ok(card.textContent.includes(t('designcheck.judge')));
      assert.deepEqual(['front', 'buried', 'hang', 'toward', 'bearing'].map((k) => /** @type {any} */ (card.querySelector(`[data-design-${k}]`)).value), ['', '', '', '', ''], 'no figures of the app\'s own');
      assert.ok(!/designcheck\./.test(card.textContent), 'every text is there');
      const kept = await waitFor(async () => (await D.require('data/ifc-validation').results(ds.id)).design, 3000, 'the counts kept');
      assert.deepEqual(kept.checks.map((c) => c.id).sort(), ['D06', 'D12']);
      press('[data-design-mark="D06"]');
      await waitFor(() => shell.store.get().mode === 'bearbeta', 5000, 'Bearbeta');
      const chosen = D.require('data/selection').get();
      assert.ok(chosen && chosen.rowids.length >= 3, JSON.stringify(chosen));
      D.require('data/selection').clear();
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
    return 'ok';
  }, 180000);

  test('design checks: cleanup', async () => {
    const validation = D.require('data/ifc-validation');
    for (const id of created) { await D.require('platform/storage/idb').deleteSetting(validation.PREFIX + id).catch(() => {}); await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });
})();
