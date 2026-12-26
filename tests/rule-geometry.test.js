// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the rules measured in the geometry (P-250; analysis/rule-geometry, data/rule-library): the measures of a storey written
 * here as boxes, the rules tried on them, and a house read as a model with the card in Kontrollera. No network and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const library = D.require('data/rule-library');
  const t = D.require('ui/i18n').t;
  const box = (x0, y0, z0, x1, y1, z1) => ({ pos: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  const item = (id, kind, b, more) => Object.assign({ id, kind }, box(...b), more);
  const geometry = () => D.ensure(['draw'], () => D.require('analysis/rule-geometry'));
  const by = (results, id) => results.find((r) => r.rule.id === id);
  const said = (r) => r.items.map((x) => [x.guid, x.status, x.value]);
  const named = (got) => { for (const list of Object.values(got)) for (const x of list) x.guid = String(x.id); return got; };

  test('rule geometry: windows for escape, glass near the floor and the fall behind it (P-250)', async (assert) => {
    const g = await geometry();
    // The storey's floor at 3 m, the ground at 0, a wall along y = 0.
    const got = named(g.dataspatiumRuleGeometry({ rooms: false, items: [item(1, 'floor', [0, 0.2, 2.8, 20, 6, 3]), item(2, 'ground', [-5, -8, -0.2, 25, 0, 0]), item(3, 'wall', [0, 0, 3, 20, 0.2, 5.8]),
      item(10, 'window', [1, 0.05, 3.9, 2, 0.15, 5.1], { exit: true }), item(11, 'window', [3, 0.05, 4.3, 3.55, 0.15, 5.3], { exit: true }), item(12, 'window', [5, 0.05, 4.1, 5.9, 0.15, 4.6], { exit: true }),
      item(13, 'window', [7, 0.05, 3.3, 8, 0.15, 5.1]), item(14, 'window', [9, 0.05, 3.3, 10, 0.15, 5.1], { safe: true }), item(15, 'glass', [21, 0.05, -0.1, 22, 0.1, 2.6])] }));
    assert.deepEqual(got.windows.map((w) => [w.id, w.width, w.height, w.sill, w.fall]), [[10, 1, 1.2, 0.9, 3], [11, 0.55, 1, 1.3, 3], [12, 0.9, 0.5, 1.1, 3], [13, 1, 1.8, 0.3, 3], [14, 1, 1.8, 0.3, 3], [15, 1, 2.7, 0, 0]]);
    // Turned in plan the measures are the same.
    const turned = item(16, 'window', [0, 0, 4, 1.2, 0.1, 5.2]); for (let i = 0; i < turned.pos.length; i += 3) { const [x, y] = [turned.pos[i], turned.pos[i + 1]]; turned.pos[i] = 6e5 + x * Math.cos(0.7) - y * Math.sin(0.7); turned.pos[i + 1] = 6.5e6 + x * Math.sin(0.7) + y * Math.cos(0.7); }
    assert.deepEqual(g.dataspatiumRuleGeometry({ rooms: false, items: [turned] }).windows.map((w) => [w.width, w.height, w.sill]), [[1.2, 1.2, null]]);
    const r = library.evaluate(got);
    assert.deepEqual(said(by(r, 'escape-window')), [['12', 'fail', 0.9], ['11', 'warn', 0.55], ['10', 'ok', 1]], 'too low fails whatever the frame; near the limit is to judge; others are not for escape');
    assert.deepEqual(by(r, 'escape-window').items[0].also, [0.5], 'the sum is tried and not shown');
    assert.deepEqual(said(by(r, 'escape-sill')), [['11', 'warn', 1.3], ['10', 'ok', 0.9], ['12', 'ok', 1.1]]);
    assert.deepEqual(said(by(r, 'glass-fall')).map((x) => x.slice(0, 2)), [['13', 'warn'], ['14', 'warn'], ['10', 'ok'], ['11', 'ok'], ['12', 'ok']], 'only with a fall of more than 2 m behind');
    assert.deepEqual(said(by(r, 'glass-cut')).filter((x) => x[1] === 'warn').map((x) => x[0]), ['13', '15'], 'tempered or laminated glass meets it');
    return 'ok';
  });

  test('rule geometry: a door by a descending stair, a low duct, charging points, walkways and places for vehicles (P-250)', async (assert) => {
    const g = await geometry();
    const slope = (id, k) => ({ id, kind: 'ground', tag: 'walk', pos: [40, 0, 0, 50, 0, 10 * k, 50, 2, 10 * k, 40, 2, 0], ix: [0, 1, 2, 0, 2, 3] });
    const got = named(g.dataspatiumRuleGeometry({ rooms: true, items: [item(1, 'floor', [0, 0, 2.8, 10, 10, 3]), item(2, 'ground', [-60, -60, -0.2, 60, 60, 0]), item(3, 'room', [0, 0, 3, 10, 10, 5.6]), item(4, 'wall', [0, 5, 3, 10, 5.1, 5.6]),
      // The stair goes down along x from 5 m; the door 0.5 m before it, one 1.2 m away, and one behind the wall.
      item(20, 'stair', [5, 1, 0, 5.3, 2, 2.85]), item(21, 'stair', [5.3, 1, 0, 5.6, 2, 2.7]), item(30, 'door', [4.4, 1, 3, 4.5, 2, 5.1], { exit: true }), item(31, 'door', [3.7, 1, 3, 3.8, 2, 5.1]), item(32, 'door', [4.4, 5.6, 3, 5.4, 5.7, 5.1]),
      item(33, 'door', [4.45, 1, 3, 4.5, 2, 5.1]),
      item(40, 'over', [0.5, 7, 4.9, 9.5, 7.3, 5.2]), item(41, 'over', [0.5, 8, 5.3, 9.5, 8.3, 5.5]), item(42, 'over', [0.5, 5.02, 4, 9.5, 5.08, 4.1]),
      item(50, 'other', [20, 20, 0, 20.3, 20.2, 1.1], { tag: 'charge' }), item(51, 'other', [22, 20, 0, 22.3, 20.2, 1.6], { tag: 'charge' }), item(52, 'other', [24, 20, 1.3, 24.3, 20.2, 1.6], { tag: 'charge' }),
      slope(60, 0.05), slope(61, 0.1),
      item(70, 'door', [9.9, 8, 3, 10, 9, 5.1], { external: true }), item(71, 'floor', [30, 8, 0, 33, 12, 0.05], { tag: 'setdown' }), item(72, 'floor', [55, 8, 0, 58, 12, 0.05], { tag: 'setdown' }), item(73, 'floor', [-55, 8, 0, -52, 12, 0.05], { tag: 'rescue' })] }));
    assert.deepEqual(got.doorstairs.map((x) => [x.id, x.distance, x.exit]), [[30, 0.5, 1], [31, 1.2, 0], [33, 0.5, 0]], 'the stair behind a wall is not by the door');
    assert.deepEqual(got.overhangs.map((x) => [x.id, x.clear]), [[40, 1.9], [41, 2.3]], 'what lies inside a wall hangs over nothing');
    const r = library.evaluate(got);
    assert.deepEqual(said(by(r, 'door-stair')), [['30', 'fail', 0.5], ['33', 'warn', 0.5], ['31', 'ok', 1.2]], 'only the way out fails');
    assert.deepEqual(said(by(r, 'overhang')), [['40', 'warn', 1.9], ['41', 'ok', 2.3]]);
    assert.deepEqual(by(r, 'charging-height').items.map((x) => [x.guid, x.status, x.value, x.also]), [['52', 'fail', 1.3, [1.6]], ['51', 'warn', 0, [1.6]], ['50', 'ok', 0, [1.1]]]);
    assert.deepEqual(said(by(r, 'walk-slope')), [['61', 'warn', 0.1], ['60', 'ok', 0.05]], 'which walkways the section is about is for a person');
    assert.deepEqual(said(by(r, 'setdown-distance')), [['71', 'warn', 20]], 'the nearest place; the walk is longer than the crow flies');
    assert.deepEqual(said(by(r, 'rescue-distance')), [['70', 'warn', 61.9]]);
    assert.deepEqual(['Laddstolpe 3', 'Gångväg till entré', 'Angöringsplats', 'Uppställningsplats för räddningsfordon', 'EV charger', 'Platta'].map(g.tagOf), ['charge', 'walk', 'setdown', 'rescue', 'charge', '']);
    assert.deepEqual(g.dataspatiumRuleGeometry({ rooms: false, items: [] }).windows, [], 'a model without bodies');
    return 'ok';
  });

  /** Boxes as one body of an element. */
  const many = (id, kind, boxes, more) => { const out = { id, kind, pos: [], ix: [] }; for (const b of boxes) { const x = box(...b); const n = out.pos.length / 3; out.pos.push(...x.pos); out.ix.push(...x.ix.map((i) => i + n)); } return Object.assign(out, more); };
  /** A guard along x at y: a top rail, a bottom rail `gap` over the floor, and bars `free` apart. */
  const bars = (x0, x1, y, z, h, gap, free) => { const list = [[x0, y, z + h - 0.04, x1, y + 0.04, z + h], [x0, y, z + gap, x1, y + 0.04, z + gap + 0.03]]; for (let x = x0; x <= x1; x += free + 0.012) list.push([x, y + 0.01, z + gap, x + 0.012, y + 0.022, z + h]); return list; };

  test('rule geometry: guards from the side, floor edges without one, and handrails by a ramp (P-250)', async (assert) => {
    const g = await geometry();
    const floor = item(1, 'floor', [0, 0, 2.8, 4, 4, 3]); const ground = item(2, 'ground', [-20, -20, -0.2, 20, 20, 0]);
    const walls = [item(3, 'wall', [0, 3.9, 0, 4, 4.1, 5.6]), item(4, 'wall', [-0.1, 0, 0, 0.1, 4, 5.6])];
    const near = (a, b, e) => Math.abs(a - b) <= e;
    const of = (rail) => named(g.dataspatiumRuleGeometry({ rooms: false, items: [floor, ground, ...walls, ...rail] }));
    const good = of([many(10, 'rail', bars(0, 4, 0, 3, 1.1, 0.045, 0.09)), many(11, 'rail', [[3.95, 0, 3.05, 3.99, 4, 4.1]])]);
    const a = good.guards.find((x) => x.id === 10);
    assert.ok(near(a.height, 1.1, 0.011) && near(a.gap, 0.045, 0.011) && a.opening <= 0.0901 && a.opening > 0.075 && near(a.fall, 3, 0.01), JSON.stringify(a));
    assert.deepEqual(good.drops, [{ id: 1, open: 0, fall: 3, guid: '1' }], 'walls and guards all round');
    const r = library.evaluate(good);
    assert.deepEqual(['fall-guard', 'guard-climb', 'guard-openings', 'guard-gap'].map((id) => by(r, id).status), ['ok', 'ok', 'ok', 'ok'], JSON.stringify(good.guards));
    // Bars too far apart, too low and too high over the floor, and one side with nothing.
    const bad = of([many(10, 'rail', bars(0, 4, 0, 3, 0.7, 0.12, 0.15))]);
    const b = bad.guards[0];
    assert.ok(near(b.height, 0.7, 0.011) && near(b.gap, 0.12, 0.011) && b.opening <= 0.1501 && b.opening > 0.135, JSON.stringify(b));
    assert.ok(near(bad.drops[0].open, 3.1, 0.3), 'the open side: ' + JSON.stringify(bad.drops));
    const rb = library.evaluate(bad);
    assert.deepEqual(['fall-guard', 'guard-climb', 'guard-openings', 'guard-gap'].map((id) => by(rb, id).status), ['warn', 'warn', 'warn', 'warn'], 'to judge, never a failure');
    // One railing round the balcony's corner is measured side by side; a handrail on a wall is no guard; one with no fall is not tried.
    const corner = of([many(10, 'rail', bars(0, 4, 0, 3, 1.1, 0.045, 0.09).concat([[3.95, 0, 3.045, 3.99, 4, 4.1]])), many(12, 'rail', [[0.12, 1, 3.9, 0.16, 3, 3.95]], { handrail: true }), many(13, 'rail', bars(1, 3, 2, 3, 1, 0.3, 0.3))]);
    assert.deepEqual(corner.guards.map((x) => x.id), [10, 13]);
    assert.ok(corner.guards[0].opening <= 0.0901 && near(corner.guards[0].height, 1.1, 0.06), JSON.stringify(corner.guards));
    assert.deepEqual(said(by(library.evaluate(corner), 'guard-openings')).map((x) => x[0]), ['10'], 'no fall beside the other');
    // A stair of ten steps with a guard on its open side: read from the line through the nosings.
    const steps = []; for (let i = 0; i < 10; i++) steps.push([10 + i * 0.28, 0, i * 0.17, 10 + (i + 1) * 0.28, 1, (i + 1) * 0.17]);
    const lean = (y, z, h) => { const x = box(10, y, 0, 12.8, y + 0.04, h); for (let i = 0; i < x.pos.length; i += 3) x.pos[i + 2] += z + (x.pos[i] - 10) * 0.17 / 0.28; return x; };
    const slab = { id: 20, kind: 'rail', ...lean(0, 0.17 + 0.04, 0.9) };
    const st = named(g.dataspatiumRuleMeasures({ rooms: false, items: [ground, many(21, 'stair', steps), slab, item(22, 'floor', [9, -1, 2.5, 11, 2, 2.7])] }));
    assert.ok(near(st.guards[0].gap, 0.04, 0.05) && near(st.guards[0].height, 0.94, 0.06) && st.guards[0].opening < 0.02, JSON.stringify(st.guards));
    assert.ok(st.stairclears.length === 1 && near(st.stairclears[0].clear, 2.5 - 4 * 0.17, 0.001), 'under the floor over the fourth step: ' + JSON.stringify(st.stairclears));
    assert.equal(by(library.evaluate(st), 'stair-clear').status, 'fail', 'measured, so no longer only to judge (P-1384)');
    const ramp = { id: 30, kind: 'stair', ramp: true, pos: [0, 10, 0, 6, 10, 0.5, 6, 11.5, 0.5, 0, 11.5, 0], ix: [0, 1, 2, 0, 2, 3] };
    // A ramp is measured as a stair is, and what only the free height asks for hangs over it (P-1001).
    const under = named(g.dataspatiumRuleMeasures({ rooms: false, items: [ground, ramp], above: [item(32, 'part', [2, 9, 2, 3, 12, 2.4])] }));
    assert.ok(under.stairclears.length === 1 && under.stairclears[0].id === 30 && near(under.stairclears[0].clear, 1.75, 0.03), JSON.stringify(under.stairclears));
    const sides = (list) => g.dataspatiumRuleGeometry({ rooms: false, items: [ramp, ...list] }).rampsides.map((x) => x.sides);
    assert.deepEqual([sides([]), sides([item(31, 'rail', [0, 9.95, 0.9, 6, 10, 1.4])]), sides([many(31, 'rail', [[0, 9.95, 0.9, 6, 10, 1.4], [0, 11.5, 0.9, 6, 11.55, 1.4]])]), sides([item(31, 'rail', [0, 9.95, 0.9, 1, 10, 1.4])])], [[0], [1], [2], [0]]);
    return 'ok';
  });

  test('rule geometry: windows to fall out of, corridors, glass beside them and a walkway\'s width (P-250)', async (assert) => {
    const g = await geometry();
    const got = named(g.dataspatiumRuleGeometry({ rooms: true, items: [item(1, 'floor', [0, 0.2, 2.8, 20, 6, 3]), item(2, 'ground', [-5, -8, -0.2, 25, 0, 0]), item(3, 'wall', [0, 0, 3, 20, 0.2, 5.8]),
      item(4, 'room', [0, 0.2, 3, 5, 6, 5.5]), item(5, 'room', [5, 0.2, 3, 20, 6, 4.9], { passage: true }),
      item(10, 'window', [1, 0.05, 4, 2, 0.15, 5.1]), item(11, 'window', [7, 0.05, 4, 8, 0.15, 4.8]), item(12, 'window', [9, 0.05, 4.85, 10, 0.15, 5.2]), item(13, 'window', [11, 0.05, 4, 12, 0.15, 4.8], { safe: true }),
      item(14, 'door', [15, 0.05, 3, 16, 0.15, 4.8], { external: true }), item(15, 'door', [17, 0.05, 3, 18, 0.15, 4.8]),
      { id: 20, kind: 'ground', tag: 'walk', pos: [30, 0, 0, 40, 0, 0, 40, 8, 0, 39.2, 8, 0, 39.2, 0.8, 0, 30, 0.8, 0], ix: [0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4] }] }));
    const r = library.evaluate(got);
    assert.deepEqual(said(by(r, 'window-child')), [['10', 'warn', 1], ['11', 'warn', 1], ['13', 'warn', 1], ['14', 'warn', 0], ['12', 'ok', 1.85]], JSON.stringify(got.openings));
    assert.deepEqual(said(by(r, 'passage-height')), [['5', 'fail', 1.9]], 'only the room one passes through');
    assert.deepEqual(said(by(r, 'glass-passage')), [['11', 'warn', 1], ['13', 'ok', 1]], 'beside the corridor and not over its ceiling, and tempered glass meets it');
    assert.deepEqual(said(by(r, 'walk-width')), [['20', 'warn', 0.8]], 'a bent strip');
    assert.deepEqual(['Korridor', 'Trapphus 1', 'Entré', 'Hall', 'Flur EG', 'Treppenhaus', 'Sporthall', 'Kök', 'Flurstück'].map((x) => g.PASSAGE.test(x)), [true, true, true, true, true, true, false, false, false]);
    assert.deepEqual(['Ladepunkt 3', 'Ladesäule', 'Feuerwehraufstellfläche', 'Feuerwehrzufahrt', 'Kiss-and-ride, Bringzone', 'Gehweg Nord', 'Dachterrasse', 'Sichtschutz', 'Balkon', 'Fassade', 'Ladezone', 'Radweg'].map((x) => g.tagOf(x)), ['charge', 'charge', 'rescue', 'road', 'setdown', 'walk', 'terrace', 'screen', '', '', '', ''], 'German names');
    assert.deepEqual(['Laubengang 2', 'Windfang', 'Eingangshalle', 'Haupteingang außen', 'Durchgangsbad'].map((x) => g.PASSAGE.test(x)), [true, true, true, false, false]);
    return 'ok';
  });

  test('rule geometry: rooms people stay in, dwellings, buildings apart, and the rescue service\'s places (P-1766)', async (assert) => {
    const g = await geometry(); const { ROOMS } = D.require('analysis/building-model');
    const sloped = item(5, 'room', [10, 0, 3, 14, 4, 5.5], { stay: true }); sloped.pos[14] = 4.5; sloped.pos[23] = 4.5;
    const got = named(g.dataspatiumRuleGeometry({ rooms: true, items: [item(1, 'ground', [-50, -50, -0.2, 70, 50, 0]), item(2, 'floor', [0, 0, 2.8, 14, 4, 3]), item(3, 'wall', [0, -0.3, 0, 14, 0, 5.6], { house: 100 }), item(11, 'wall', [5, 3.7, 0, 9, 4, 3], { house: 100 }), item(9, 'wall', [0, -6.6, 0, 14, -6.3, 4], { house: 101 }),
      item(4, 'room', [0, 0, 3, 5, 4, 5.4], { stay: true, living: true, home: 200, house: 100 }), sloped, item(6, 'room', [5, 0, 3, 7, 2, 5.4], { store: true, home: 200 }), item(15, 'room', [7.5, 0, 3, 9.5, 3, 5.6], { work: true }), item(7, 'window', [1, -0.2, 3.9, 2, -0.1, 5]), item(8, 'window', [3, -0.2, 3.6, 4.5, -0.1, 5], { exit: true }),
      item(10, 'floor', [5, 4, 0.7, 9, 7, 0.9], { tag: 'terrace' }), item(12, 'wall', [20, 0, 0, 26, 0.1, 1.9], { tag: 'screen' }), item(13, 'floor', [30, 0, 0, 42, 5, 0.1], { tag: 'rescue' }), item(14, 'floor', [30, 10, 0, 60, 12.5, 0.1], { tag: 'road' })] }));
    assert.deepEqual(got.stays.map((x) => [x.id, x.height, x.floor, x.living, x.sill, x.windows]), [[4, 2.4, 20, 1, 0.6, 2], [5, 2, 16, 0, null, 0]], 'the mean height under a sloping ceiling: ' + JSON.stringify(got.stays));
    assert.deepEqual(got.workrooms.map((x) => [x.id, x.height, x.floor]), [[15, 2.6, 6]], 'a workroom is measured by itself');
    assert.ok(Math.abs(got.stays[0].free - 6.1) < 0.11, 'the wall opposite, lower than the window or not: ' + got.stays[0].free);
    assert.deepEqual([got.homes, got.gaps].map((l) => l.map(({ guid, ...x }) => x)), [[{ id: 200, area: 24, store: 4 }], [{ id: 100, distance: 6, other: 101 }, { id: 101, distance: 6, other: 100 }]]);
    assert.deepEqual(got.dwellings.map(({ guid, ...x }) => x), [{ id: 100, homes: 1, reach: null, need: 1, lacking: null, storey: null, share: null }], 'no door is said to be an outer one');
    // Eleven dwellings on three levels: two at the level of the outer door, three with it, none without a lift by an outer door on another level; the lift reaches all.
    const flats = Array.from({ length: 11 }, (_x, i) => item(300 + i, 'room', [i * 6, 0, i < 2 ? 0 : i < 6 ? 3 : 6, i * 6 + 5, 5, (i < 2 ? 0 : i < 6 ? 3 : 6) + 2.5], { home: 400 + i, house: 100 })); const outer = (/** @type {number} */ z, o = {}) => item(350, 'door', [1, -0.2, z, 2, 0, z + 2.1], Object.assign({ external: true, house: 100 }, o));
    const reach = (/** @type {any[]} */ list, lifted = []) => g.dataspatiumRuleGeometry({ rooms: true, lifted, items: flats.concat(list) }).dwellings.map((x) => [x.homes, x.reach, x.need, x.lacking, x.storey, x.share])[0];
    assert.deepEqual([reach([outer(0)]), reach([outer(1.5)]), reach([outer(3.1)]), reach([outer(1.5)], [100]), reach([outer(0, { external: null })]), reach([outer(0, { house: 101 })])], [[11, 2, 3, 1, 0, 0], [11, 0, 3, 3, 2, 2], [11, 4, 3, 0, 0, 0], [11, 11, 3, 0, 0, 0], [11, null, 3, null, null, null], [11, null, 3, null, null, null]], 'a fifth, one storey\'s, and one of the first three and of each eight more');
    assert.deepEqual([got.roads, got.ladders, got.terraces, got.screens].map((l) => l.map(({ guid, ...x }) => x)), [[{ id: 14, slope: 0, width: 2.5 }], [{ id: 13, slope: 0, short: 5, long: 12 }], [{ id: 10, height: 0.9, reach: 3 }], [{ id: 12, height: 1.9, length: 6 }]]);
    assert.equal(got.windows.find((w) => w.id === 8).rise, 3.6, 'over the ground outside'); assert.ok(got.drops.some((x) => x.id === 10), 'a terrace is still a floor with edges');
    const says = (k, words) => words.map((x) => ROOMS[k].test(x));
    assert.deepEqual([says('STAY', ['Kök', 'Stue/kjøkken', 'Soverom 1', 'Værelse', 'Olohuone', 'Grovkjøkken', 'Badeværelse', 'Farstue', 'Bad']), says('STORE', ['Bod', 'Sportsbod', 'Förråd', 'Bodega', 'Bostad'])], [[true, true, true, true, true, false, false, false, false], [true, true, true, false, false]]);
    assert.deepEqual(['Brandvej', 'Räddningsväg 1', 'Brandredningsareal', 'Altan', 'Levegg', 'Vägg'].map(g.tagOf), ['road', 'road', 'rescue', 'terrace', 'screen', '']);
    // Norway's small measures without application rest on them.
    await D.ensure(['kontrollera']); const no = D.require('data/norway-check'); const small = no.smallOf({ bya: 14 }, got);
    assert.deepEqual(small.map((f) => [f.check, f.status, f.conditions.map((c) => c.status[0]).join('')]), [['extension', 'unknown', 'ouu'], ['terrace', 'unknown', 'oouu'], ['screen', 'fail', 'fou']], 'never free of application by the app alone');
    assert.deepEqual(no.smallOf({ bya: 90 }, null), [], 'a house is no extension');
    return 'ok';
  });

  test('rule geometry: a house read as a model, its rules in the card, and a word where the geometry cannot be read (P-250)', async (assert) => {
    const g = await geometry(); const ops = D.require('data/ifc-ops'); const real = ops.ruleMeasuresOf;
    const made = D.require('tests/house-fixture').house();
    const ds = await D.require('io/import').run(new File([made.text], 'Regelhus.ifc'), { format: 'model' }, null, 'Regelhus');
    const cards = [];
    try {
      const got = await g.measure(ds.id);
      assert.deepEqual([got.windows, got.charging, got.walks, got.setdowns, got.rescue], [[], [], [], [], []]);
      assert.deepEqual(got.doorstairs.map((x) => [x.id, x.exit]), [[made.ids['Dorr 2'], 0]], JSON.stringify(got.doorstairs));
      assert.ok(/^.{22}$/.test(got.doorstairs[0].guid) && got.doorstairs[0].label.includes('Dorr 2'), JSON.stringify(got.doorstairs[0]));
      ops.ruleMeasuresOf = async () => ({ ramps: [], doors: [], buildings: [], lifts: [], stairs: [] });
      const show = async (id) => {
        const el = D.require('ui/kinds/rules-card').card({ ui: { button: D.require('ui/basic').button } }, { id }); cards.push(el); document.body.appendChild(el);
        /** @type {any} */ (el.querySelector('[data-rules-run]')).click();
        const t0 = performance.now(); while (!el.querySelector('[data-rules-rule]')) { if (performance.now() - t0 > 60000) throw new Error('no rules: ' + el.textContent); await new Promise((r) => setTimeout(r, 30)); }
        return el;
      };
      const el = await show(ds.id);
      assert.ok(!el.querySelector('[data-rules-geometry-error]'), el.textContent.slice(0, 600));
      assert.equal(el.querySelector('[data-rules-rule="door-stair"]').getAttribute('data-rules-status'), 'ok');
      const none = await show('no-such-model');
      assert.ok(none.querySelector('[data-rules-geometry-error]').textContent.startsWith(t('rulelib.geometry.none', { reason: '' }).slice(0, 20)), 'said, not hidden');
    } finally { ops.ruleMeasuresOf = real; cards.forEach((c) => c.remove()); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);
})();
