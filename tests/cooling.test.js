// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Kylbehov in Byggnadsanalys (P-1614, analysis/cooling) against answers counted by hand: rooms of 4 × 5 × 2.6 m with 440 W of
 * people, lighting and equipment, 7 l/s of outdoor air two degrees warmer than the room (16.8 W), and a window of 2.4 m² with 80 per cent
 * glass and g 0.5 in a wall of 8 m² (8.96 W by U 1.2 and 0.2). The sun on the glass on 21 June at 59.33° N, 18.06° E with the turbidity 3 is
 * counted apart from the app's code, with the sun's place by the Astronomical Almanac: 665.5 W/m² to the south in the best hour, 254.0 to
 * the north, and 84.0 from the ground alone behind a screen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (assert, a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
  const PLACE = { lat: 59.33, lon: 18.06, rotation: 0, convergence: 0, north: 'map', from: 'site', preset: false };
  const box = (id, a, b, more = {}) => {
    const pos = []; for (let i = 0; i < 8; i++) pos.push(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]);
    return Object.assign({ id, pos: Float64Array.from(pos), ix: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) }, more);
  };
  const FIELDS = { coolDay: '2026-06-21', coolTurbid: '3', coolPerson: '70', coolEquip: '10', coolAir: '0.35', coolAbsorb: '0', coolGains: 'Provets källa' };

  test('cooling P-1614: the clear sky, the day\'s temperature and the hours in use', async (assert) => {
    await D.ensure(['draw']); const c = D.require('analysis/cooling');
    const top = c.clearSky(1, 172, 3); near(assert, top.beam, 965.9, 0.5, 'the sun overhead'); near(assert, top.diffuse, 104.4, 0.2, 'the sky then'); const low = c.clearSky(0.5, 172, 3); near(assert, low.beam, 774.9, 0.5, 'thirty degrees up'); near(assert, low.diffuse, 86.9, 0.2, 'the sky then');
    assert.deepEqual([c.clearSky(-0.1, 172, 3).beam, c.clearSky(0, 172, 3).diffuse], [0, 0], 'night');
    const day = c.outdoors(27, 10); assert.ok(day.indexOf(Math.max(...day)) === 14 && Math.max(...day) <= 27 && Math.min(...day) >= 17, day.join()); assert.equal(c.outdoors(27, 0)[3], 27);
    assert.deepEqual([c.within('', '').every((x) => x === 1), c.within('08:30', '17:00').slice(7, 10), c.within('22:00', '06:00').reduce((a, x) => a + x, 0)], [true, [0, 0.5, 1], 8]);
    return 'ok';
  });

  test('cooling P-1614: a room\'s balance by hand, and what is missing makes the sum "at least" only when it could but add', async (assert) => {
    await D.ensure(['draw']); const c = D.require('analysis/cooling'); const all = c.within('', '');
    const room = { people: 140, light: 100, equip: 200, on: all, indoor: 25, outdoor: c.outdoors(27, 0), panes: [], skin: [], airflow: 7, supply: null, blind: null }; const of = (patch) => c.balance(Object.assign({}, room, patch)); const said = (r) => [r.verdict, r.missing.map((m) => m.key)];
    const plain = of({}); near(assert, plain.need, 456.8, 1e-9, '440 W and 1.2 · 7 · 2'); assert.deepEqual([said(plain), plain.hour], [['whole', []], 0]);
    near(assert, of({ on: c.within('08:00', '17:00') }).need, 456.8, 1e-9, 'in use by day'); assert.equal(of({ on: c.within('08:00', '17:00') }).hour, 8); near(assert, of({ supply: 18 }).need, 440 - 58.8, 1e-9, 'air of 18 degrees takes 58.8 W');
    const pane = { area: 2.4, glass: 0.8, g: 0.5, u: 1.2, sun: all.map((_x, h) => (h === 12 ? 500 : 0)) }; const lit = of({ panes: [pane], skin: [{ area: 8, u: 0.2 }] }); near(assert, lit.need, 456.8 + 480 + 8.96, 1e-9, 'the sun and the outside'); assert.equal(lit.hour, 12); near(assert, of({ panes: [pane], blind: 0.5 }).need, 456.8 + 240 + 5.76, 1e-9, 'half of the sun past the blinds');
    assert.deepEqual(said(of({ panes: [{ ...pane, g: null }] })), ['least', ['g']]); assert.deepEqual(said(of({ people: null, unmet: 'person' })), ['least', ['person']]); assert.deepEqual(said(of({ panes: [{ ...pane, u: null }] })), ['least', ['u']]);
    assert.deepEqual([said(of({ formless: 2 })), of({ formless: 2 }).missing[0].n], [['least', ['window']], 2]);
    assert.deepEqual(said(of({ perhaps: 1 })), ['least', ['perhaps']]);
    // Colder outside than in, a U-value or an air flow that is not known could as well take heat away.
    assert.deepEqual(said(of({ outdoor: c.outdoors(20, 0), panes: [{ ...pane, u: null }] })), ['open', ['u']]); assert.deepEqual(said(of({ outdoor: c.outdoors(20, 0), airflow: null })), ['open', ['air']]); assert.deepEqual(said(of({ indoor: null })), ['open', ['indoor']]);
    assert.equal(of({ people: 0, light: 0, equip: 0, outdoor: c.outdoors(10, 0) }).need, 0, 'no need of cooling'); assert.deepEqual(said(of({ airflow: 0, indoor: null, outdoor: null })), ['whole', []], 'a room without outside and air needs no temperature');
    return 'ok';
  });

  test('cooling P-1614: the sun and the outside on the geometry, to the south, to the north and behind a screen', async (assert) => {
    await D.ensure(['draw']); const c = D.require('analysis/cooling'); const core = D.require('analysis/room-core').run; const suns = D.require('analysis/building-model').sunsOf(PLACE, { sunDay: '2026-06-21', sunFrom: '', sunTo: '' });
    const room = box(1, [0, 0, 0], [4, 5, 2.6]); const wall = (y) => [[0, 4, 0, 0.9], [0, 4, 2.1, 2.6], [0, 1, 0.9, 2.1], [3, 4, 0.9, 2.1]].map(([a, b, lo, hi], i) => box(10 + i, [a, y, lo], [b, y + 0.2, hi]));
    const run = (walls, pane, more = [], rooms = [room]) => core({ task: 'sun', rooms, open: rooms.map(() => false), windows: [pane], solids: walls.concat(more), suns, skin: walls }).rooms[0]; const best = (r) => Math.max(...c.onPane(r.panes[0], suns, 172, 3)); const outside = (r) => r.skin.reduce((a, s) => a + s.area, 0);
    const south = run(wall(-0.2), box(20, [1, -0.2, 0.9], [3, -0.1, 2.1])); near(assert, best(south), 665.5, 5, 'to the south'); near(assert, south.panes[0].area, 2.4, 1e-6, 'the pane'); near(assert, outside(south), 8, 0.4, 'the wall round it'); near(assert, south.volume, 52, 1e-6, 'the room'); assert.equal(south.panes[0].sky, 1);
    near(assert, best(run(wall(5), box(20, [1, 5.1, 0.9], [3, 5.2, 2.1]))), 254, 4, 'to the north'); near(assert, best(run(wall(-0.2), box(20, [1, -0.2, 0.9], [3, -0.1, 2.1]), [box(30, [-18, -1.4, 0], [22, -1.2, 30])])), 84, 3, 'behind a screen: the ground alone');
    // A wall that does not say whether it is outer counts where no room is behind it; one that says so counts anyway.
    const next = box(2, [0, -5.2, 0], [4, -0.2, 2.6]); const probe = wall(-0.2).map((b) => Object.assign(b, { probe: true })); const far = box(20, [50, 0, 0], [51, 0.1, 1]);
    assert.ok(outside(core({ task: 'sun', rooms: [room], open: [false], windows: [far], solids: probe, suns, skin: probe }).rooms[0]) > 7); assert.equal(core({ task: 'sun', rooms: [room, next], open: [false, false], windows: [far], solids: probe, suns, skin: probe }).rooms[0].skin.length, 0);
    const roof = box(40, [-0.3, -0.3, 2.7], [4.3, 5.3, 3], { top: true }); near(assert, core({ task: 'sun', rooms: [room], open: [false], windows: [far], solids: [roof], suns, skin: [roof] }).rooms[0].skin[0].area, 20, 1e-6, 'the roof over it'); return 'ok';
  });

  test('cooling P-1719: a wall gives the sun back as the exact answer for a thick wall says, all of it, and a light one within some hours', async (assert) => {
    await D.ensure(['draw']); const s = D.require('analysis/heat-storage'); const concrete = { thickness: 2, density: 2300, capacity: 900, conductivity: 1.7 }; const total = (r) => r.reduce((a, x) => a + x, 0);
    // A sine of a day on a wall without end: what comes back is h / (h + √(iω·λ·ρ·c)) of it, by Fourier's equation, and lags by its angle.
    const shares = s.released(s.slicesOf([concrete]), 3.076); near(assert, total(shares), 1, 1e-9, 'all of it'); const w = 2 * Math.PI / 86400; const e = Math.sqrt(w * 1.7 * 2300 * 900 / 2); const exact = 3.076 / Math.hypot(3.076 + e, e); const angle = Math.atan2(e, 3.076 + e);
    const back = [Math.cos, Math.sin].map((f) => shares.reduce((a, x, k) => a + x * f(2 * Math.PI * k / 24), 0)); near(assert, Math.hypot(...back), exact, 0.012, 'the size of the wave'); near(assert, Math.atan2(back[1], back[0]), angle, 0.12, 'how late it is');
    const board = s.released(s.slicesOf([{ thickness: 0.026, density: 700, capacity: 1000, conductivity: 0.2 }]), 3.076); assert.ok(board[0] > 0.4 && board[1] > board[2] && board[6] < 0.01, 'a light wall: ' + board.slice(0, 7).join());
    assert.deepEqual([s.released([], 3), s.sharesOf([{ ...concrete, capacity: null }], false)], [Array.from({ length: 24 }, (_x, h) => (h ? 0 : 1)), null]);
    // Of a board on concrete the board's side counts, whichever way it is written; and only half of a wall.
    const gypsum = { thickness: 0.013, density: 700, capacity: 1000, conductivity: 0.2 }; const wool = { thickness: 0.2, density: 30, capacity: 840, conductivity: 0.037 }; const layers = [gypsum, wool, { ...concrete, thickness: 0.2 }];
    assert.deepEqual(s.sharesOf(layers, false), s.sharesOf(layers.slice().reverse(), false)); assert.ok(s.sharesOf(layers, false)[0] > 0.4); near(assert, s.slicesOf([{ ...concrete, thickness: 0.2 }]).reduce((a, x) => a + x.c, 0), 0.1 * 2300 * 900, 1e-6, 'half the wall');
    // P-1896: with the room's side told, concrete inside evens out more than a board inside, and it is as told however it is written.
    const [inside, outside] = [s.sharesOf(layers, false, -1), s.sharesOf(layers, false, 1)]; assert.ok(inside[0] < 0.4 && inside[0] < outside[0] - 0.1, `${inside[0]} and ${outside[0]}`); assert.deepEqual([outside, inside], [s.sharesOf(layers, false), s.sharesOf(layers.slice().reverse(), false, 1)]);
    const laid = { n: [0, 1, 0], sense: 1 }; assert.deepEqual([s.turnOf(laid, [0, 1, 0]), s.turnOf(laid, [0, -1, 0]), s.turnOf({ ...laid, sense: -1 }, [0, 1, 0]), s.turnOf(laid, [1, 0, 0]), s.turnOf(undefined, [0, 1, 0]), s.turnOf(laid, undefined)], [1, -1, -1, 0, 0, 0]);
    const seen = (way) => s.ofRoom({ surfaces: [{ id: 1, face: 'wall', way, area: 40 }], closed: 40 }, new Map([[1, layers]]), null, { 1: laid }).shares; near(assert, seen([0, -1, 0])[0], inside[0], 1e-9, 'the concrete towards the room'); near(assert, seen([0, 1, 0])[0], outside[0], 1e-9, 'the board'); assert.equal(s.sharesOf([{ ...gypsum, density: null }, concrete], false, 1), null, 'the side of the room is not told');
    near(assert, s.slicesOf([gypsum, { ...concrete, density: null }]).length, 2, 0, 'to the layer that is not told');
    const half = s.ofRoom({ surfaces: [{ id: 1, face: 'wall', area: 20 }], closed: 40 }, new Map([[1, [concrete]]]), null); near(assert, half.known, 0.5, 1e-9, 'half of the surfaces'); near(assert, half.shares[0], 0.5 + s.sharesOf([concrete], false)[0] / 2, 1e-9, 'the rest at once'); near(assert, total(half.shares), 1, 1e-9, 'nothing lost');
    assert.equal(s.ofRoom({ surfaces: [], closed: 40 }, new Map(), null), null); const typed = s.ofRoom({ surfaces: [], closed: 80 }, new Map(), 20 * 50 * 3600); assert.ok(typed.from === 'typed' && typed.shares[0] < 0.2 && typed.shares[23] > 0, typed.shares[0]);
    const c = D.require('analysis/cooling'); const all = c.within('', ''); const pane = { area: 2.4, glass: 0.8, g: 0.5, u: 0, sun: all.map((_x, h) => (h > 9 && h < 15 ? 500 : 0)) }; const room = (more) => c.balance(Object.assign({ people: 0, light: 0, equip: 0, on: all, indoor: 25, outdoor: c.outdoors(25, 0), panes: [pane], skin: [], airflow: 0, supply: null, blind: null }, more));
    const plain = room({}); const heavy = room({ shares }); assert.ok(heavy.need < 0.7 * plain.need && heavy.hour >= plain.hour && heavy.hour < 18, `${heavy.need} of ${plain.need} at ${heavy.hour}`); near(assert, total(heavy.hours.map((o) => o.sun)), total(plain.hours.map((o) => o.sun)), 1e-6, 'the day has the same sun');
    return 'ok';
  });

  test('cooling P-1811: the outdoor temperature comes through a wall as late and as evened out as the exact answer says, whichever way it is written', async (assert) => {
    await D.ensure(['draw']); const s = D.require('analysis/heat-storage'); const c = D.require('analysis/cooling'); const concrete = { thickness: 0.3, density: 2300, capacity: 900, conductivity: 1.7 }; const total = (r) => r.reduce((a, x) => a + x, 0); const wave = (r) => [Math.cos, Math.sin].map((f) => r.reduce((a, x, k) => a + x * f(2 * Math.PI * k / 24), 0));
    // By Fourier's equation, with both surfaces held at a temperature, x / sinh x of a day's swing comes through, x = L·√(iω·ρ·c/λ) = a·(1 + i).
    const a = 0.3 * Math.sqrt(2 * Math.PI / 86400 * 2300 * 900 / 1.7 / 2); const [re, im] = [Math.sinh(a) * Math.cos(a), Math.cosh(a) * Math.sin(a)]; const size = a * Math.SQRT2 / Math.hypot(re, im); const angle = Math.atan2(im, re) - Math.PI / 4;
    const got = s.through(s.slicesOf([{ ...concrete, thickness: 0.6 }]), 0, 0); near(assert, total(got), 1, 1e-9, 'all of it'); const [x, y] = wave(got); near(assert, Math.hypot(x, y), size, 0.012, 'how much of the swing'); near(assert, (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI), angle, 0.15, 'how late');
    const wool = { thickness: 0.2, density: 30, capacity: 840, conductivity: 0.037 }; const board = { thickness: 0.013, density: 700, capacity: 1000, conductivity: 0.2 }; const wall = [{ ...concrete, thickness: 0.15 }, wool, board]; const swing = (r) => Math.hypot(...wave(r));
    const one = s.delayOf(wall, 0.17); const other = s.delayOf(wall.slice().reverse(), 0.17); near(assert, Math.max(...one.map((v, i) => Math.abs(v - other[i]))), 0, 1e-6, 'either way'); assert.ok(swing(one) < 0.8, `${swing(one)}`); assert.ok(swing(s.delayOf([board, wool, board], 0.18)) > 0.85, 'a light wall holds little');
    assert.deepEqual([s.delayOf(undefined, 0.2), s.delayOf(wall, null), s.delayOf([{ ...concrete, density: null }], 0.2), s.delayOf([board, { ...board, density: null, vented: true }, { thickness: 0.1, density: null, capacity: null, conductivity: null }], 0.2)], [null, null, null, null]);
    const vented = s.delayOf([{ ...concrete, thickness: 0.12 }, { thickness: 0.03, density: null, capacity: null, conductivity: null, vented: true }, wool, board], 0.18); assert.ok(swing(vented) > 0.85, 'the bricks before a ventilated layer do not count: ' + swing(vented));
    const all = c.within('', ''); const room = (late) => c.balance({ people: 0, light: 0, equip: 0, on: all, indoor: 22, outdoor: c.outdoors(30, 10), panes: [], skin: [{ area: 100, u: 0.5, late }], airflow: 0, supply: null, blind: null }); const plain = room(null); const slow = room(got);
    near(assert, plain.need, 50 * (c.outdoors(30, 10)[14] - 22), 1e-9, 'at once'); assert.ok(slow.need < plain.need && slow.hour !== plain.hour, `${slow.need} at ${slow.hour}`); near(assert, total(slow.hours.map((o) => o.trans)), total(plain.hours.map((o) => o.trans)), 1e-6, 'the same heat in a day');
    return 'ok';
  });

  test('cooling P-1810: how thick a body is by its form, and a wall of one material without layers counts with it', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']); const s = D.require('analysis/heat-storage'); const of = (b) => s.thicknessOf(b.pos, b.ix); near(assert, of(box(1, [500000, 6500000, 0], [500004, 6500000.2, 2.6])), 0.2, 1e-6, 'a wall far from the origin'); assert.equal(of(box(1, [0, 0, 0], [1, 1, 1])), null);
    // Two piers beside a door: what is left of the faces, and what is left of the body.
    const [p, q] = [box(1, [0, 0, 0], [1, 0.3, 2.6]), box(1, [2, 0, 0], [6, 0.3, 2.6])]; near(assert, s.thicknessOf([...p.pos, ...q.pos], [...p.ix, ...Array.from(q.ix, (i) => i + 8)]), 0.3, 1e-6, 'a wall in two pieces');
    const { text, rooms } = D.require('tests/fixtures/cooling-rooms').make('IFC4'); const walls = Array.from(text.matchAll(/#(\d+)=IFCWALL\(/g), (m) => m[1]); const at = text.lastIndexOf('ENDSEC;'); const c = D.require('analysis/cooling'); const t = D.require('ui/i18n').t; const made = [];
    const more = ["#90001=IFCMATERIAL('Betong',$,$);", "#90002=IFCPROPERTYSINGLEVALUE('MassDensity',$,IFCMASSDENSITYMEASURE(2300.),$);", "#90003=IFCPROPERTYSINGLEVALUE('SpecificHeatCapacity',$,IFCSPECIFICHEATCAPACITYMEASURE(900.),$);", "#90004=IFCPROPERTYSINGLEVALUE('ThermalConductivity',$,IFCTHERMALCONDUCTIVITYMEASURE(1.7),$);",
      "#90005=IFCMATERIALPROPERTIES('Pset_MaterialCommon',$,(#90002),#90001);", "#90006=IFCMATERIALPROPERTIES('Pset_MaterialThermal',$,(#90003,#90004),#90001);", `#90011=IFCRELASSOCIATESMATERIAL('0Stomme000000000000001',$,$,$,(${walls.slice(0, 2).map((x) => '#' + x).join()}),#90001);`,
      "#90020=IFCMATERIALCONSTITUENT($,$,#90001,$,$);", "#90021=IFCMATERIALCONSTITUENTSET($,$,(#90020));", `#90022=IFCWALLTYPE('0Stomme000000000000002',$,'Betong',$,$,$,$,$,$,.STANDARD.);`, "#90023=IFCRELASSOCIATESMATERIAL('0Stomme000000000000003',$,$,$,(#90022),#90021);", `#90024=IFCRELDEFINESBYTYPE('0Stomme000000000000004',$,$,$,(${walls.slice(2, 4).map((x) => '#' + x).join()}),#90022);`].join('\n');
    const load = async (body, name) => { const ds = await D.require('io/import').run(new File([body], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    try {
      const v = Object.assign({}, c.DEFAULTS, FIELDS, { coolSwing: '10' }); const [a, b] = [await c.run(await load(text, 'Utan material'), v), await c.run(await load(text.slice(0, at) + more + '\n' + text.slice(at), 'Ett material'), v)]; const south = (got) => got.rooms.find((r) => r.id === rooms.south); const [x, y] = [south(a), south(b)];
      assert.deepEqual([x.held, x.late], [null, 0]); assert.equal(y.held.from, 'model'); near(assert, y.late, y.outside, 1e-9, 'the whole wall, half of it by its type'); assert.ok(y.outside > 7 && y.need < x.need - 5, `${y.need} and ${x.need}`);
      const [without, said] = [a, b].map((g) => c.partsOf(g, t, String).all); assert.ok(without.includes(t('banalys.cool.late.none')) && /Fourier/.test(said) && !/banalys\./.test(said + without), said);
    } finally { for (const id of made) await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 120000);

  test('cooling P-1853: the sun on the outside of walls and roofs, by hand after Walton, late by the layers, and missing when nothing says how much is taken up', async (assert) => {
    await D.ensure(['draw']); const c = D.require('analysis/cooling'); const s = D.require('analysis/sun-skin'); const all = c.within('', ''); const total = (r) => r.reduce((a, x) => a + x, 0);
    near(assert, s.taken({ SolarReflectanceFront: 0.3 }), 0.7, 1e-9, 'what is not sent back'); near(assert, s.taken({ SolarReflectanceFront: 0.5, SolarReflectanceBack: 0.3, SolarTransmittance: 0.1 }), 0.6, 1e-9, 'the side that sends back the least'); assert.deepEqual([s.taken({}), s.taken({ SolarTransmittance: 0.1 }), s.taken({ SolarReflectanceFront: 7 })], [null, null, null]);
    const way = (sense) => ({ n: [0, 1, 0], sense }); assert.deepEqual([s.outermost([0.7, 0.2], way(1), [0, -1, 0]), s.outermost([0.7, 0.2], way(1), [0, 1, 0]), s.outermost([0.7, 0.2], way(-1), [0, 1, 0]), s.outermost([0.7, 0.2], undefined, [0, 1, 0]), s.outermost([0.7, 0.7], undefined, [0, 1, 0]), s.outermost([null, 0.2], way(1), [0, -1, 0])], [0.7, 0.2, 0.7, null, 0.7, null]);
    // 600 W/m² for an hour, 0.5 taken up, 20 W/(m²·K) at the outside: 15 K more by 100 m² and U 0.5.
    const room = (more) => c.balance({ people: 0, light: 0, equip: 0, on: all, indoor: 25, outdoor: c.outdoors(25, 0), panes: [], skin: [Object.assign({ area: 100, u: 0.5 }, more)], airflow: 0, supply: null, blind: null }); const heat = all.map((_x, h) => (h === 12 ? 600 * 0.5 / 20 : 0));
    const plain = room({ heat }); assert.equal(plain.hour, 12); near(assert, plain.need, 750, 1e-9, 'at once'); const late = all.map((_x, h) => (h > 3 && h < 8 ? 0.25 : 0)); const slow = room({ heat, late }); assert.equal(slow.hour, 16); near(assert, slow.need, 187.5, 1e-9, 'four hours later, a quarter at a time'); near(assert, total(slow.hours.map((o) => o.trans)), 750, 1e-6, 'the same heat');
    assert.deepEqual(['absorb', 'film', 'weather'].map((lack) => [room({ lack }).verdict, room({ lack }).missing.map((m) => m.key)]), [['least', ['absorb']], ['least', ['film']], ['least', ['weather']]]);
    // On the geometry: a wall to the south gets what the pane in it gets, a flat roof the sun by the sine of its height, a sloping one by its slope, and a wall under a cladding by the cladding.
    const core = D.require('analysis/room-core').run; const suns = D.require('analysis/building-model').sunsOf(PLACE, { sunDay: '2026-06-21', sunFrom: '', sunTo: '' }); const box1 = box(1, [0, 0, 0], [4, 5, 2.6]); const far = box(20, [50, 0, 0], [51, 0.1, 1]);
    const run = (skin, more = []) => core({ task: 'sun', rooms: [box1], open: [false], windows: [far], solids: skin.concat(more), suns, skin, warm: true }).rooms[0].skin; const best = (f) => Math.max(...c.onPane(f, suns, 172, 3)); const wall = box(10, [0, -0.2, 0], [4, 0, 2.6]);
    const [w] = run([wall]); assert.deepEqual([w.sun.length, w.sun[0].id, w.sun[0].way.map((v) => Math.round(v) + 0), w.sun[0].share], [1, 10, [0, -1, 0], 1]); near(assert, best(w.sun[0]), 665.5, 5, 'the wall to the south');
    const [clad] = run([wall], [box(30, [0, -0.25, 0], [4, -0.2, 2.6])]); assert.deepEqual(clad.sun.map((f) => f.id), [30], 'the cladding is outermost'); near(assert, best(clad.sun[0]), 665.5, 5, 'and lit'); const [hidden] = run([wall], [box(30, [-18, -1.4, 0], [22, -1.2, 30])]); near(assert, best(hidden.sun[0]), 84, 3, 'behind a screen');
    const [flat] = run([box(40, [-0.3, -0.3, 2.6], [4.3, 5.3, 2.9], { top: true })]); const noon = Math.max(...suns.map((x) => x.v[2])); const sky = c.clearSky(noon, 172, 3); near(assert, best(flat.sun[0]), sky.beam * noon + sky.diffuse, 12, 'a flat roof');
    // The roof's upper side slopes 45 degrees to the south: its lowest edge at y = -0.3.
    const slope = box(41, [-0.3, -0.3, 2.6], [4.3, 5.3, 2.9], { top: true }); for (let i = 4; i < 8; i++) slope.pos[3 * i + 2] = i & 2 ? 8.5 : 2.9; const [tilted] = run([slope]); const n = tilted.sun[0].way; near(assert, n[2], Math.SQRT1_2, 0.02, 'the slope is seen'); assert.ok(n[1] < -0.6, n.join());
    return 'ok';
  });

  test('cooling P-1853: how much a wall takes up comes from the material of its outermost layer in the model, else from the field, else it is said to be missing', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']); const c = D.require('analysis/cooling'); const t = D.require('ui/i18n').t; const made = []; const load = async (body, name) => { const ds = await D.require('io/import').run(new File([body], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    const with4 = D.require('tests/fixtures/cooling-rooms').make('IFC4'); const with2 = D.require('tests/fixtures/cooling-rooms').make('IFC2X3'); const G = (n) => `'0Solyta${String(n).padStart(15, '0')}'`; const put = (text, lines) => { const at = text.lastIndexOf('ENDSEC;'); return text.slice(0, at) + lines.join('\n') + '\n' + text.slice(at); };
    const refs = (text, from, to) => Array.from(text.matchAll(/#(\d+)=IFCWALL\(/g), (m) => '#' + m[1]).slice(from, to).join();
    // The south room's walls: their layers go inwards from the south, a dark brick outermost and a white board innermost; the wall's y is north.
    const four = put(with4.text, ["#90001=IFCMATERIAL('Tegel',$,$);", "#90002=IFCMATERIAL('Skiva',$,$);", "#90003=IFCPROPERTYSINGLEVALUE('SolarReflectanceFront',$,IFCPOSITIVERATIOMEASURE(0.3),$);", "#90004=IFCPROPERTYSINGLEVALUE('SolarReflectanceFront',$,IFCPOSITIVERATIOMEASURE(0.8),$);", "#90005=IFCMATERIALPROPERTIES('Pset_MaterialOptical',$,(#90003),#90001);", "#90006=IFCMATERIALPROPERTIES('Pset_MaterialOptical',$,(#90004),#90002);",
      '#90007=IFCMATERIALLAYER(#90001,0.15,$,$,$,$,$);', '#90008=IFCMATERIALLAYER(#90002,0.05,$,$,$,$,$);', "#90009=IFCMATERIALLAYERSET((#90007,#90008),'Tegelv\\X2\\00E4\\X0\\gg',$);", '#90010=IFCMATERIALLAYERSETUSAGE(#90009,.AXIS2.,.POSITIVE.,0.,$);', `#90011=IFCRELASSOCIATESMATERIAL(${G(1)},$,$,$,(${refs(with4.text, 0, 4)}),#90010);`]);
    const two = put(with2.text, ["#90001=IFCMATERIAL('Puts');", '#90002=IFCOPTICALMATERIALPROPERTIES(#90001,$,$,$,$,$,$,$,0.3,$);', '#90003=IFCGENERALMATERIALPROPERTIES(#90001,$,$,1800.);', '#90004=IFCTHERMALMATERIALPROPERTIES(#90001,900.,$,$,1.);', `#90011=IFCRELASSOCIATESMATERIAL(${G(1)},$,$,$,(${refs(with2.text, 0, 4)}),#90001);`]);
    try {
      const extra = []; const v = Object.assign({}, c.DEFAULTS, FIELDS); const south = (got, f) => got.rooms.find((r) => r.id === f.rooms.south); const north = (got, f) => got.rooms.find((r) => r.id === f.rooms.north); const keys = (r) => r.missing.map((m) => m.key);
      for (const [name, text, f] of /** @type {any[]} */ ([['fyra', four, with4], ['tva', two, with2]])) {
        const id = await load(text, name); const zero = await c.run(id, v); assert.ok(c.partsOf(zero, t, String).all.includes(t('banalys.cool.skin.zero')) && !south(zero, f).missing.length);
        // 8 m² of U 0.2, 0.7 of some 665 W/m² by 20 W/(m²·K): 37 W more at the best hour.
        const own = await c.run(id, Object.assign({}, v, { coolAbsorb: '', coolFilm: '20' })); const day = (r) => r.hours.reduce((a, o) => a + o.trans, 0);
        // The old schema's wall also tells what it holds, so there the heat comes late: less at the best hour, and as much in the day.
        const more = south(own, f).need - south(zero, f).need; const most = 8 * 0.2 * 0.7 * 665.5 / 20; if (name === 'fyra') near(assert, more, most, 1.5, 'the material of the model'); else assert.ok(more > 3 && more < most - 5 && south(own, f).late > 7, `${more} of ${most}, late ${south(own, f).late}`);
        extra.push(day(south(own, f)) - day(south(zero, f))); if (extra.length > 1) near(assert, extra[1], extra[0], 0.01 * extra[0], 'the same heat in a day'); assert.deepEqual([south(own, f).warmed, keys(south(own, f)), keys(north(own, f)), keys(own.rooms.find((r) => r.id === f.rooms.inner))], [['model'], [], ['absorb'], []]);
        const said = c.partsOf(own, t, String).all; assert.ok(/NBSIR 83-2655/.test(said) && said.includes(t('banalys.cool.skin.model', { n: 1 })) && said.includes(t('banalys.cool.skin.lack.absorb')) && !/banalys\.|undefined|NaN/.test(said), said);
        assert.deepEqual(keys(south(await c.run(id, Object.assign({}, v, { coolAbsorb: '' })), f)), ['film'], 'nothing is preset');
        const typed = await c.run(id, Object.assign({}, v, { coolAbsorb: '0.5', coolFilm: '20', coolSkinFrom: 'Provets blad' })); assert.deepEqual([south(typed, f).warmed, north(typed, f).warmed], [['model'], ['typed']]); near(assert, north(typed, f).need - north(zero, f).need, 8 * 0.2 * 0.5 * 254 / 20, 1, name + ': the field'); assert.ok(c.partsOf(typed, t, String).all.includes('Provets blad'));
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 180000);

  test('cooling P-1719: the build-ups come from the model, from a wall and from its type, and lower the peak of the room they are round', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']); const s = D.require('analysis/heat-storage'); const c = D.require('analysis/cooling'); const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const model = D.require('data/model'); const { text, rooms } = D.require('tests/fixtures/cooling-rooms').make('IFC4');
    // The walls of the second room have concrete of their own, and those of the third a type with it; density and heat are told apart, as the sets of the standard have them.
    const walls = Array.from(text.matchAll(/#(\d+)=IFCWALL\(/g), (m) => m[1]); const G = (n) => `'0Stomme${String(n).padStart(15, '0')}'`; const usage = '#90010';
    const more = ["#90001=IFCMATERIAL('Betong',$,$);", "#90002=IFCPROPERTYSINGLEVALUE('MassDensity',$,IFCMASSDENSITYMEASURE(2300.),$);", "#90003=IFCPROPERTYSINGLEVALUE('SpecificHeatCapacity',$,IFCSPECIFICHEATCAPACITYMEASURE(900.),$);", "#90004=IFCPROPERTYSINGLEVALUE('ThermalConductivity',$,IFCTHERMALCONDUCTIVITYMEASURE(1.7),$);",
      "#90005=IFCMATERIALPROPERTIES('Pset_MaterialCommon',$,(#90002),#90001);", "#90006=IFCMATERIALPROPERTIES('Pset_MaterialThermal',$,(#90003,#90004),#90001);", '#90007=IFCMATERIALLAYER(#90001,0.2,$,$,$,$,$);', "#90008=IFCMATERIALLAYERSET((#90007),'Betong 200',$);", `${usage}=IFCMATERIALLAYERSETUSAGE(#90008,.AXIS2.,.POSITIVE.,0.,$);`,
      `#90011=IFCRELASSOCIATESMATERIAL(${G(1)},$,$,$,(${walls.slice(0, 4).map((x) => '#' + x).join()}),${usage});`, `#90012=IFCWALLTYPE(${G(2)},$,'Betong',$,$,$,$,$,$,.STANDARD.);`, `#90013=IFCRELASSOCIATESMATERIAL(${G(3)},$,$,$,(#90012),#90008);`, `#90014=IFCRELDEFINESBYTYPE(${G(4)},$,$,$,(${walls.slice(4, 8).map((x) => '#' + x).join()}),#90012);`].join('\n');
    const at = text.lastIndexOf('ENDSEC;'); const made = []; const load = async (body, name) => { const ds = await D.require('io/import').run(new File([body], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    try {
      const plain = await load(text, 'Utan stomme'); const heavy = await load(text.slice(0, at) + more + '\n' + text.slice(at), 'Med stomme'); const file = await model.original(heavy); const read = await s.read(heavy, new Uint8Array(file.bytes));
      assert.deepEqual(Array.from(read.keys()).sort((a, b) => a - b), walls.slice(0, 8).map(Number).concat(90012), 'the walls and the type that has it'); assert.deepEqual(read.get(Number(walls[5])), [{ thickness: 0.2, density: 2300, capacity: 900, conductivity: 1.7 }]);
      const v = Object.assign({}, c.DEFAULTS, FIELDS); const [a, b] = [await c.run(plain, v), await c.run(heavy, v)]; const of = (got, key) => got.rooms.find((r) => r.id === rooms[key]);
      const [x, y] = [of(a, 'south'), of(b, 'south')]; assert.equal(x.held, null); assert.equal(y.held.from, 'model'); near(assert, y.held.known, 8 / (40 + 46.8 - 2.4), 0.01, 'the outer wall among the surfaces of the room'); assert.ok(y.need < x.need - 5 && y.need > 0.8 * x.need, `${y.need} and ${x.need}`); assert.equal(of(b, 'inner').held, null);
      const said = c.partsOf(b, t, String).all; assert.ok(said.includes(t('banalys.cool.store.how')) && said.includes(t('banalys.cool.store.none', { n: b.rooms.length - 2 })) && !said.includes(t('banalys.cool.store')) && !/banalys\./.test(said), said);
      // P-1896: the same walls of concrete and wool, the concrete first and last: the walls lie to the south, so the usage's y is into the room.
      const two = (sense) => (text.slice(0, at) + more.replace("((#90007),'Betong 200'", "((#90007,#90031),'Betong och ull'").replace('.POSITIVE.', sense) + "\n#90030=IFCMATERIAL('Ull',$,$);\n#90031=IFCMATERIALLAYER(#90032,0.2,$,$,$,$,$);\n#90032=IFCMATERIAL('Skiva',$,$);\n#90033=IFCPROPERTYSINGLEVALUE('MassDensity',$,IFCMASSDENSITYMEASURE(30.),$);\n#90034=IFCPROPERTYSINGLEVALUE('ThermalConductivity',$,IFCTHERMALCONDUCTIVITYMEASURE(0.037),$);\n#90035=IFCMATERIALPROPERTIES('Pset_MaterialThermal',$,(#90033,#90003,#90034),#90032);\n" + text.slice(at));
      const [first, last] = [of(await c.run(await load(two('.POSITIVE.'), 'Betong ute'), v), 'south'), of(await c.run(await load(two('.NEGATIVE.'), 'Betong inne'), v), 'south')]; assert.ok(first.held.from === 'model' && last.held.from === 'model' && last.need < first.need - 1, `${last.need} and ${first.need}`);
      const typed = await c.run(plain, Object.assign({}, v, { coolMass: '50', coolMassFrom: 'Provets källa' })); const z = of(typed, 'south'); assert.ok(z.held.from === 'typed' && z.need < y.need, `${z.need}`); assert.ok(c.partsOf(typed, t, String).all.includes(t('banalys.cool.store.source', { source: 'Provets källa' })));
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 120000);

  for (const schema of ['IFC4', 'IFC2X3', 'IFC4X3_ADD2']) {
    test(`cooling P-1614: seven rooms of a model in ${schema}, from the standard's own places to the steps`, async (assert) => {
      await D.ensure(['draw', 'bearbeta', 'analysera']); const datasets = D.require('data/datasets'); const a = D.require('analysis/building-analysis'); const c = D.require('analysis/cooling'); const t = D.require('ui/i18n').t; const { text, rooms } = D.require('tests/fixtures/cooling-rooms').make(schema);
      const meta = await D.require('io/import').run(new File([text], 'kylrum.ifc'), { format: 'model' }, null, 'Kylrum ' + schema);
      try {
        const run = (patch) => a.run(meta.id, 'cooling', Object.assign({}, a.DEFAULTS, FIELDS, patch)); const got = await run({}); const at = (key) => got.rooms.find((r) => r.id === rooms[key]); const base = 440 + 16.8; const outer = 8.96;
        near(assert, at('inner').need, base, 0.1, 'without windows: ' + JSON.stringify([at('inner').missing, at('inner').hours[0]])); near(assert, at('south').need, base + outer + 638.9, 6, 'to the south'); near(assert, at('north').need, base + outer + 243.9, 5, 'to the north'); near(assert, at('shaded').need, base + outer + 80.6, 4, 'behind the screen');
        near(assert, at('noG').need, base + outer, 0.5, 'the sun is left out'); assert.deepEqual(['inner', 'south', 'north', 'shaded', 'noG', 'noU'].map((k) => [at(k).verdict, at(k).missing.map((m) => m.key)]), [['whole', []], ['whole', []], ['whole', []], ['whole', []], ['least', ['g']], ['least', ['skin', 'window']]]); assert.equal(got.formless, 1); assert.deepEqual(got.without.map((r) => r.id), [rooms.bare]);
        const table = a.tableOf(got, t); assert.ok(table.rows.length === 7 && table.rows.every((r) => r.length === table.columns.length) && table.columns.every((x) => x.label && !/^banalys/.test(x.label)), JSON.stringify(table.rows)); const cell = (key, name) => table.rows[Object.keys(rooms).indexOf(key)][table.columns.findIndex((x) => x.name === name)];
        assert.deepEqual([cell('noG', 'omfattning'), cell('noG', 'saknas'), cell('bare', 'omfattning'), cell('bare', 'saknas')], [t('banalys.cool.least'), t('banalys.cool.lack.g', { n: 1 }), t('banalys.cool.not'), t('banalys.cool.lack.shape')]);
        const part = c.partsOf(got, t, String); assert.ok(part.lead.includes(t('banalys.cool.simple')) && part.lead.includes(t('banalys.cool.some', { n: 3, all: 7 })) && ['store', 'first'].every((k) => part.all.includes(t('banalys.cool.' + k))) && part.all.includes('Provort') && part.all.includes('Provets källa') && !/banalys\.|undefined|NaN/.test(part.all), part.all);
        const hours = a.tableOf(Object.assign({}, got, { v: Object.assign({}, got.v, { coolBy: 'hours' }) }), t); assert.ok(hours.rows.length === 24 && hours.rows.every((r) => r.length === hours.columns.length && r[1] === 27), JSON.stringify(hours.rows[0]));
        // Written on the standard's place of the schema, for the rooms where nothing is missing; the core takes the steps.
        const steps = await c.steps(meta.id, got); const new43 = /4X3/.test(schema); assert.deepEqual([steps.length, steps[0].args.ids, steps[0].args.pset, steps[0].args.properties], [4, [rooms.inner], new43 ? 'Pset_SpaceAirHandlingDimensioning' : 'Pset_SpaceThermalDesign', [{ name: new43 ? 'SensibleHeatGain' : 'TotalSensibleHeatGain', value: 457 }, { name: 'CoolingDryBulb', value: 298.15 }]]);
        const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const out = tools.call(tools.create(meta.id), steps[0].tool, steps[0].args); assert.ok(out.ok, JSON.stringify(out));
        // Nothing is preset: without the person's fields each room says what it lacks, and the sun is left out in words.
        const bare = await run(Object.fromEntries(Object.keys(FIELDS).map((k) => [k, '']))); const lacks = bare.rooms.find((r) => r.id === rooms.south).missing.map((m) => m.key); assert.deepEqual([lacks.sort(), bare.sunny], [['air', 'equip', 'person', 'weather'], false]); assert.ok(c.partsOf(bare, t, String).all.includes(t('banalys.cool.nosun.day')));
      } finally { await datasets.remove(meta.id); }
      return 'ok';
    }, 120000);
  }

  test('cooling P-1718: a window without a shape is every room\'s that could hold it', async (assert) => {
    await D.ensure(['draw']); const { holders } = D.require('analysis/cooling'); const room = (id, storey, low, high) => ({ id, storey, low, high }); const rooms = [room(1, 'Plan 1', 0, 2.6), room(2, 'Plan 1', 0, 5.8), room(3, 'Plan 2', 3, 5.6), room(4, '', 0, 2.6)]; const of = (list) => [...holders(list, rooms).entries()].sort((a, b) => a[0] - b[0]);
    assert.deepEqual(of(['Plan 2']), [[2, 1], [3, 1], [4, 1]], 'the hall two storeys high too'); assert.deepEqual(of(['']), [[1, 1], [2, 1], [3, 1], [4, 1]], 'nothing says where it is'); assert.deepEqual(of(['Vind']), [[1, 1], [2, 1], [3, 1], [4, 1]], 'a storey without rooms'); assert.deepEqual([of([]), of(['Plan 2', 'Plan 2'])[1]], [[], [3, 2]]);
    return 'ok';
  });

  for (const [schema, more] of /** @type {any[]} */ ([['IFC4', { astray: true, hourly: true }], ['IFC2X3', { loads: true }], ['IFC4X3_ADD2', { hourly: true }]])) test(`cooling P-1718, P-1717: what else a model in ${schema} says of its rooms: ${Object.keys(more).join(', ')}`, async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']); const datasets = D.require('data/datasets'); const a = D.require('analysis/building-analysis'); const c = D.require('analysis/cooling'); const t = D.require('ui/i18n').t; const { text, rooms } = D.require('tests/fixtures/cooling-rooms').make(schema, more);
    const meta = await D.require('io/import').run(new File([text], 'kylrum.ifc'), { format: 'model' }, null, 'Kylrum mer ' + schema);
    try {
      const run = (kind, patch = {}) => a.run(meta.id, kind, Object.assign({}, a.DEFAULTS, FIELDS, patch)); const got = await run('cooling'); const at = (key) => got.rooms.find((r) => r.id === rooms[key]); const all = c.partsOf(got, t, String).all; const steps = await c.steps(meta.id, got);
      // 36 m³/h is 10 l/s: 1.2 · 10 · 2 W.
      if (more.hourly) near(assert, at('inner').need, 440 + 24, 0.1, 'air by the hour'); assert.equal(got.odd, 0);
      // 140 W dry heat of people, 100 of lighting and 300 of equipment; the second room's equipment is left to the field.
      if (more.loads) { near(assert, at('inner').need, 540 + 16.8, 0.1, 'the loads of IFC2X3'); near(assert, at('south').hours[0].equip, 200, 0.1, 'the field'); assert.ok(got.unread === 1 && all.includes(t('banalys.cool.unread', { n: 1 })), all); }
      if (more.astray) { assert.ok(got.rooms.every((r) => r.verdict === 'least' && r.missing.some((m) => m.key === 'perhaps' && m.n === 1)), JSON.stringify(got.rooms.map((r) => r.missing))); assert.equal(steps.length, 0, 'nothing is written as whole'); assert.ok(a.tableOf(got, t).rows[0].includes(t('banalys.cool.lack.perhaps', { n: 1 }))); } else assert.equal(steps.length, 4);
      // The screen is a sunshade in the later schemas, and the tools that rest on it say so.
      const shades = schema === 'IFC2X3' ? 0 : 1; const said = t('banalys.shades', { n: 1 }); const light = await run('daylight'); const sun = await run('sun', { sunDay: '2026-06-21' }); assert.deepEqual([light.glass.shades, sun.glass.shades, a.noteOf(light, t, String).includes(said), a.sunParts(sun, t, String).lead.includes(said), all.includes(said)], [shades, shades, !!shades, !!shades, !!shades]);
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  }, 120000);

  test('cooling P-1614: the tool in Analysera asks for what the model lacks, shows rooms and hours and hands over the steps', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']); const h = D.require('ui/base').h; const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; const { text } = D.require('tests/fixtures/cooling-rooms').make('IFC4');
    const meta = await D.require('io/import').run(new File([text], 'kylrum.ifc'), { format: 'model' }, null, 'Kylrummen'); const host = h('div', { class: 'dm-stack-sm' }); document.body.append(host); let steps = null; let counts = 0;
    try {
      const panel = D.require('ui/analysis/building-panel').create({ refresh: () => { counts++; }, redraw: () => {}, change: (_ds, list) => { steps = list; } }); panel.setKind('cooling'); const ds = await datasets.get(meta.id); host.append(...await panel.fields(ds));
      // A figure is shown with the language's decimal sign (G506).
      panel.setKind('daylight'); const day = await panel.fields(ds); const dayBox = h('div', null, day); assert.deepEqual(['tau', 'glazing'].map((k) => /** @type {any} */ (dayBox.querySelector(`[data-building-${k}]`)).value), [0.7, 0.75].map((x) => D.require('ui/i18n').formatNumber(x, { minimumFractionDigits: 2 }))); panel.setKind('cooling');
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-building-${name}]`)); const set = (key, v) => { const el = find(key.toLowerCase()); assert.ok(el, key); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const before = await panel.compute(ds); assert.ok(before.issues.querySelector('[data-building-write]').hasAttribute('disabled') && before.lead.includes(t('banalys.cool.simple')), before.lead);
      find('more="loads"').open = true; find('more="glass"').open = true; find('more="skin"').open = true; for (const [k, v] of Object.entries(FIELDS)) set(k, v); assert.equal(counts, Object.keys(FIELDS).length);
      const out = await panel.compute(ds); assert.ok(out.rows.length === 7 && out.how.length > 5 && /kW/.test(out.lead), out.lead); const write = out.issues.querySelector('[data-building-write]'); assert.ok(!write.hasAttribute('disabled')); host.append(out.issues); (write.querySelector('button') || write).click(); assert.equal((steps || []).length, 4);
      find('coolby').value = 'hours'; find('coolby').dispatchEvent(new Event('change', { bubbles: true })); assert.equal((await panel.compute(ds)).rows.length, 24);
    } finally { host.remove(); await datasets.remove(meta.id); }
    return 'ok';
  }, 120000);
})();
