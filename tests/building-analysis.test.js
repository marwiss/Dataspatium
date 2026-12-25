// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Byggnadsanalys (P-432): the geometry core on boxes whose answers can be counted by hand (a room's measures, the daylight
 * under an open sky and through a window, the way to a door at right angles, the roofs), the arithmetic, and the tool in Analysera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  /** A box as a closed body, its faces turned outwards. */
  const box = (id, a, b) => {
    const pos = []; for (let i = 0; i < 8; i++) pos.push(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]);
    return { id, pos: Float64Array.from(pos), ix: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) };
  };
  const near = (assert, a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);

  test('building analysis: every tool of a model in Analysera has its name and what it does in words', async (assert) => {
    const i18n = D.require('ui/i18n'); const tools = await D.ensure(['analysera'], () => D.require('ui/analysis/model-panel').IFC_TOOLS);
    assert.deepEqual(tools.filter((x) => !i18n.has('model.tool.' + x) || !i18n.has('model.tool.about.' + x)), []);
  });

  test('building analysis: a room\'s measures, reverberation and outdoor air', async (assert) => {
    await D.ensure(['draw']);
    const core = D.require('analysis/room-core').run; const a = D.require('analysis/building-analysis');
    const room = core({ task: 'rooms', rooms: [box(1, [0, 0, 0], [5, 4, 2.5])] }).rooms[0];
    near(assert, room.floor, 20, 1e-6, 'floor'); near(assert, room.ceiling, 20, 1e-6, 'ceiling'); near(assert, room.wall, 45, 1e-6, 'walls'); near(assert, room.volume, 50, 1e-6, 'volume');
    const r = a.reverberation(room, { floor: 0.1, ceiling: 0.6, wall: 0.1, furniture: null }, 0.5);
    near(assert, r.absorption, 18.5, 1e-6, 'absorption'); near(assert, r.time, 0.161 * 50 / 18.5, 1e-6, 'Sabine'); near(assert, r.need, 16.1, 1e-6, 'what 0.5 s asks for');
    assert.deepEqual([a.reverberation(room, { floor: 0.1, ceiling: null, wall: 0.1, furniture: null }, 0.5).time, a.reverberation(room, { floor: null, ceiling: null, wall: null, furniture: null }, null).need], [null, null], 'nothing made up');
    near(assert, a.airNeed('dwelling', 20, null), 7, 1e-9, '0.35 l/s per m²'); near(assert, a.airNeed('dwelling', 20, 2), 8, 1e-9, '4 l/s per person'); near(assert, a.airNeed('work', 20, 2), 21, 1e-9, 'a workplace');
    assert.equal(a.airNeed('work', 20, null), null);
    // Finland's guide per room, and Denmark's count of the glass (P-1766).
    const rooms = [['Makuuhuone 1', 10], ['Makuuhuone 2', 9], ['Sovrum 3', 12], ['Olohuone', 25], ['Kylpyhuone', 5]].map(([name, floor], id) => ({ id, name, longName: '', floor, unit: id === 2 ? 'B' : 'A' }));
    assert.deepEqual(Array.from(a.roomAir(rooms, { room: 8, bed: 12, large: 11 })), [[0, 12], [1, 8], [2, 12], [3, 8]], 'the dwelling\'s largest bedroom, and every one over 11 m²'); assert.equal(a.roomAir(rooms, { area: 0.35 }).size, 0, 'where no guide is named');
    const counts = { light: 0.75, roof: 1.4, lean: 60, faces: 1.2, least: 0.3, deep: 0.9, over: 6 }; const panes = new Map([1, 2, 3].map((id) => [id, { id, glass: 0.8, light: 0.6 }])); const face = (id, area, bearing, tilt = 90) => ({ id, area, bearing, tilt, shade: 0 });
    near(assert, a.countedGlass({ faces: [face(1, 2, 0), face(2, 1, 5)], depth: 4 }, panes, counts), 3 * 0.8 * 0.8, 1e-9, 'one face, by the light the pane lets through');
    near(assert, a.countedGlass({ faces: [face(1, 2, 0), face(2, 1, 90)], depth: 7 }, panes, counts), 3 * 0.64 * 1.2 * 0.9, 1e-9, 'two faces in a deep room'); near(assert, a.countedGlass({ faces: [face(1, 2, 0), face(2, 0.5, 90)], depth: 4 }, panes, counts), 2.5 * 0.64, 1e-9, 'too little in the other face');
    near(assert, a.countedGlass({ faces: [face(3, 1, 0, 30)], depth: 2 }, panes, counts), 0.64 * 1.4, 1e-9, 'a roof light');
    assert.deepEqual([a.escapeLimit('3', false), a.escapeLimit('2A', false), a.escapeLimit('2C', true), a.escapeLimit('3', true)], [45, 30, 30, 60]);
    return 'ok';
  });

  test('building analysis: daylight is whole under the open sky, nothing in a closed room, and less farther from the window', async (assert) => {
    await D.ensure(['draw']);
    const core = D.require('analysis/room-core').run; const reflectance = { floor: 0.2, wall: 0.5, ceiling: 0.7 };
    const run = (solids, windows) => core({ task: 'daylight', rooms: [box(1, [0, 0, 0], [4, 5, 2.6])], solids, windows, reflectance }).rooms[0];
    near(assert, run([], []).mean, 100, 0.2, 'no walls: the whole sky');
    const shell = [box(2, [-0.2, -0.2, 2.6], [4.2, 5.2, 2.8]), box(3, [-0.2, -0.2, 0], [0, 5.2, 2.6]), box(4, [4, -0.2, 0], [4.2, 5.2, 2.6]), box(5, [0, 5, 0], [4, 5.2, 2.6])];
    const front = [box(6, [0, -0.2, 0], [4, 0, 0.9]), box(7, [0, -0.2, 2.1], [4, 0, 2.6]), box(8, [0, -0.2, 0.9], [1, 0, 2.1]), box(9, [3, -0.2, 0.9], [4, 0, 2.1])];
    const closed = run(shell.concat([box(10, [0, -0.2, 0], [4, 0, 2.6])]), []);
    near(assert, closed.mean, 0, 1e-9, 'a closed room');
    const pane = Object.assign(box(20, [1, -0.12, 0.9], [3, -0.08, 2.1]), { tau: 0.5 });
    const lit = run(shell.concat(front), [pane]);
    assert.equal(lit.windows, 1, 'the window is the room\'s own'); near(assert, lit.glass, 2.4, 1e-6, 'its area');
    assert.ok(lit.mean > 0.5 && lit.mean < 4 && lit.mean > lit.median, `mean ${lit.mean}, median ${lit.median}: lighter by the window`);
    assert.ok(lit.share > 0 && lit.share < 1, 'a part of the area reaches 1 per cent: ' + lit.share);
    const dim = run(shell.concat(front, [box(11, [-20, -8, 0], [24, -6, 20])]), [pane]);
    assert.ok(dim.mean < lit.mean * 0.6, `a house in front takes the light: ${dim.mean} of ${lit.mean}`);
    // The houses opposite (P-2681): the default is the method's own fifth, a darker facade gives less light and a lighter one more.
    const facing = (/** @type {number|undefined} */ facade) => core({ task: 'daylight', rooms: [box(1, [0, 0, 0], [4, 5, 2.6])], solids: shell.concat(front, [box(11, [-20, -8, 0], [24, -6, 6])]), windows: [pane], reflectance, facade }).rooms[0].mean;
    near(assert, facing(0.3), facing(undefined), 1e-9, 'the default changes nothing'); assert.ok(facing(0.2) < facing(0.3) * 0.95 && facing(0.5) > facing(0.3) * 1.1, 'the facade counts');
    near(assert, core({ task: 'daylight', rooms: [box(1, [0, 0, 0], [4, 5, 2.6])], solids: shell.concat(front), windows: [pane], reflectance, facade: 0.1 }).rooms[0].mean, lit.mean, lit.mean * 0.03, 'nothing opposite: only the niche of the window itself reflects');
    assert.deepEqual(['0,2', '20', '', 'x', '300'].map((facade) => D.require('analysis/building-analysis').facadeOf({ facade })), [0.2, 0.2, 0.3, 0.3, 0.3]);
    // Glass to the floor (P-1047): what lies under the working plane gives almost nothing, and glass between rooms no sky of its own.
    const wide = [box(8, [0, -0.2, 0], [1, 0, 2.6]), box(9, [3, -0.2, 0], [4, 0, 2.6]), box(7, [1, -0.2, 2.1], [3, 0, 2.6])]; const door = Object.assign(box(21, [1, -0.12, 0], [3, -0.08, 2.1]), { tau: 0.5 });
    const tall = run(shell.concat(wide), [door]); assert.ok(tall.mean > lit.mean && tall.mean < lit.mean * 1.4, `a glazed door ${tall.mean}, a window ${lit.mean}`);
    const two = core({ task: 'daylight', rooms: [box(1, [0, 0, 0], [4, 5, 2.6]), box(2, [0, -5.2, 0], [4, -0.2, 2.6])], solids: shell.concat(wide, [box(12, [-0.2, -5.4, 2.6], [4.2, 0, 2.8]), box(13, [-0.2, -5.4, 0], [0, 0, 2.6]), box(14, [4, -5.4, 0], [4.2, 0, 2.6]), box(15, [0, -5.4, 0], [4, -5.2, 2.6])]), windows: [door], reflectance }).rooms;
    assert.deepEqual(two.map((r) => [r.windows, r.mean]), [[1, 0], [1, 0]], 'a glazed door between two dark rooms');
    const corner = Object.assign(box(22, [0, -0.2, 0], [4, 1, 2.6]), { tau: 0.5, whole: true }); assert.deepEqual(core({ task: 'daylight', rooms: [box(1, [0, 0, 0], [4, 5, 2.6])], solids: shell, windows: [corner], reflectance }).opaque, [22], 'a whole that is not flat is no pane');
    const a = D.require('analysis/building-analysis');
    const units = a.daylightSum([{ stay: true, unit: 'A', assessed: 10, share: 0.8 }, { stay: true, unit: 'A', assessed: 10, share: 0.4 }, { stay: false, unit: 'A', assessed: 50, share: 0 }, { stay: true, unit: 'B', assessed: 5, share: 0.2 }]);
    assert.deepEqual(units.map((u) => [u.unit, u.area, Math.round(u.share * 100)]), [['A', 20, 60], ['B', 5, 20]], 'over the dwelling, not per room');
    return 'ok';
  });

  test('building analysis: hours of sun on a room\'s window and on a patio, for a day and hours chosen (P-1419)', async (assert) => {
    await D.ensure(['draw']);
    const core = D.require('analysis/room-core').run; const a = D.require('analysis/building-analysis'); const place = { lat: 59.33, lon: 18.06, rotation: 0, convergence: 0, north: 'map' };
    const day = { sunDay: '2026-03-20', sunFrom: '', sunTo: '' }; const suns = a.sunsOf(place, day); const minutes = (l) => l.reduce((x, s) => x + s.m, 0);
    near(assert, minutes(suns) / 60, 12.2, 0.25, 'the equinox\'s day in Stockholm'); assert.equal(minutes(a.sunsOf(place, Object.assign({}, day, { sunFrom: '10:02', sunTo: '14:00' }))), 238, 'between two times');
    for (const bad of [{ sunDay: '' }, { sunFrom: '15:00', sunTo: '14:00' }]) await assert.throws(async () => a.sunsOf(place, Object.assign({}, day, bad)));
    const rooms = [box(1, [0, 0, 0], [4, 5, 2.6]), box(2, [0, -4, 0], [4, -0.3, 2.5])];
    const house = [box(3, [-0.2, -0.2, 2.6], [4.2, 5.2, 2.8]), box(4, [-0.2, -0.2, 0], [0, 5.2, 2.6]), box(5, [4, -0.2, 0], [4.2, 5.2, 2.6]), box(6, [0, 5, 0], [4, 5.2, 2.6]), box(7, [0, -0.2, 0], [4, 0, 0.9]), box(8, [0, -0.2, 2.1], [4, 0, 2.6]), box(9, [0, -0.2, 0.9], [1, 0, 2.1]), box(10, [3, -0.2, 0.9], [4, 0, 2.1])];
    const pane = Object.assign(box(20, [1, -0.12, 0.9], [3, -0.08, 2.1]), { tau: 0.5 }); const run = (solids, more) => core(Object.assign({ task: 'sun', rooms, open: [false, true], solids, windows: [pane], suns }, more)).rooms;
    const [south, patio] = run(house); assert.deepEqual([south.windows, patio.windows], [1, null]);
    assert.ok(south.half / 60 > 9 && south.half <= south.any && south.any / 60 < 12.4, `a window to the south: ${south.half} and ${south.any} minutes`); assert.ok(patio.half / 60 > 9 && patio.any <= minutes(suns), 'the patio before it: ' + patio.half);
    const turned = run(house, { suns: suns.map((s) => Object.assign({}, s, { v: [-s.v[0], -s.v[1], s.v[2]] })) })[0]; assert.ok(turned.half / 60 < 1, 'the same window to the north: ' + turned.half);
    const shut = run(house.concat([box(11, [-60, -8, 0], [64, -6, 40])])); assert.ok(shut[0].half < south.half / 3 && shut[1].half < patio.half / 3, `a house in front: ${shut[0].half}, ${shut[1].half}`);
    assert.equal(run(house.concat([box(12, [-9, -9, 4], [9, 9, 5]), box(13, [-9, -9, -1], [-8, 9, 5]), box(14, [8, -9, -1], [9, 9, 5]), box(15, [-9, -9, -1], [9, -8, 5]), box(16, [-9, 8, -1], [9, 9, 5])]))[0].first, -1, 'shut in, no sun');
    const t = D.require('ui/i18n').t; const got = { kind: 'sun', v: day, place, up: 730, without: 0, glass: { unsaid: 0, guessed: 0, bent: 0 }, rooms: [Object.assign({ storey: 'Plan 1', name: '1', longName: 'Kök', patio: false, from: '08:00', to: '16:00' }, south)] };
    const table = a.tableOf(got, t); assert.ok(table.rows[0].length === table.columns.length && table.columns.every((c) => c.label && !/^banalys/.test(c.label)), JSON.stringify(table));
    const said = a.noteOf(got, t, String); assert.ok(said.includes('2026-03-20') && said.includes(t('banalys.source.sun')) && said.includes(t('banalys.sun.nopatio')) && !/banalys\.|undefined/.test(said), said); assert.equal(a.noteOf({ kind: 'sun', v: day, place: null, rooms: [] }, t, String), t('banalys.sun.noplace'));
    // Over the table stand the day and how long the sun is up, the hours only when they are asked for; the hours come first after the room.
    const part = a.sunParts(got, t, String); assert.deepEqual([part.lead, part.rest.length > 3, said.startsWith(part.lead)], [t('banalys.lead.sun', { day: '2026-03-20', up: '12.166666666666666' }), true, true], part.lead);
    assert.ok(a.sunParts(Object.assign({}, got, { v: Object.assign({}, day, { sunFrom: '10:00' }) }), t, String).lead.includes('10:00')); assert.deepEqual(table.columns.slice(0, 4).map((/** @type {any} */ c) => c.name), ['namn', 'langt_namn', 'soltimmar', 'soltimmar_del']);
    return 'ok';
  });

  test('building analysis: the way to the exit at right angles, through doors, and lost behind a wall without one', async (assert) => {
    await D.ensure(['draw']);
    const core = D.require('analysis/room-core').run;
    const rooms = [box(1, [0, 0, 0], [4, 5, 2.6]), box(2, [4.2, 0, 0], [8, 5, 2.6]), box(3, [8.2, 0, 0], [10, 5, 2.6])];
    const exit = box(10, [0.5, -0.2, 0], [1.5, -0.1, 2.1]); const door = box(11, [4.05, 0.5, 0], [4.15, 1.5, 2.1]);
    const s = core({ task: 'escape', storeys: [{ name: 'Plan 1', rooms, exits: [exit], doors: [exit, door] }] }).storeys[0]; const by = new Map(s.rooms.map((r) => [r.id, r]));
    // From (4, 5) to the door's edge at (1.4, 0): 2.6 + 5 m; the door's edges are left a tenth free.
    near(assert, by.get(1).distance, 7.6, 0.35, 'the first room'); near(assert, by.get(2).distance, 6.6 + 5, 0.5, 'the room behind it');
    assert.equal(by.get(3).distance, null, 'no door, no way'); assert.equal(s.exits, 1);
    const turn = (b) => { const p = b.pos.slice(); for (let i = 0; i < p.length; i += 3) { const x = b.pos[i]; const y = b.pos[i + 1]; const c = Math.cos(0.5236); const q = Math.sin(0.5236); p[i] = 1e5 + x * c - y * q; p[i + 1] = 6e6 + x * q + y * c; } return Object.assign({}, b, { pos: p }); };
    const turned = core({ task: 'escape', storeys: [{ name: 'Plan 1', rooms: rooms.map(turn), exits: [turn(exit)], doors: [turn(exit), turn(door)] }] }).storeys[0];
    near(assert, turned.rooms[1].distance, by.get(2).distance, 0.5, 'the same for a house that stands askew, far from the origin');
    return 'ok';
  });

  test('building analysis: the roofs from above, the sun on them, and the heating need', async (assert) => {
    await D.ensure(['draw']);
    const core = D.require('analysis/room-core').run; const a = D.require('analysis/building-analysis');
    // Two slopes of 45 degrees over a ridge along x, one to the south and one to the north, and a slab under them.
    const slope = (id, y0, y1) => ({ id, pos: Float64Array.from([0, y0, 0, 10, y0, 0, 10, y1, 3, 0, y1, 3]), ix: Uint32Array.from([0, 1, 2, 0, 2, 3]) });
    const got = core({ task: 'roofs', roofs: [slope(1, 0, 3), slope(2, 6, 3), box(3, [0, 0, -1], [10, 6, -0.8])], above: [] }).surfaces;
    assert.deepEqual(got.map((x) => [x.el, Math.round(x.tilt), Math.round(x.bearing) % 360]).sort((x, y) => x[0] - y[0]), [[1, 45, 180], [2, 45, 0]], 'the slab under them is not seen');
    near(assert, got[0].area, 10 * 3 * Math.SQRT2, 1, 'the slope\'s own area');
    const c = await a.tables(); const s = a.nearest(c.radiation, 59.35, 18.07); assert.equal(s.station[0], 'Stockholm'); const level = s.station.slice(3);
    const flat = level.reduce((x, y) => x + y, 0); near(assert, a.tilted(59.35, level, 0, 180), flat, flat * 0.02, 'a level surface gets what is measured');
    const south = a.tilted(59.35, level, 40, 180); const north = a.tilted(59.35, level, 40, 0); const east = a.tilted(59.35, level, 40, 90); const west = a.tilted(59.35, level, 40, 270);
    assert.ok(south > flat * 1.1 && south < flat * 1.35, `south ${south} of ${flat}`); assert.ok(north < flat * 0.75 && east < south && east > north, `north ${north}, east ${east}`); near(assert, east, west, 1, 'east as west');
    const h = a.heating({ ua: 100, bridges: 10, area: 100, airflow: 0.35, recovery: 50, leakage: null, gains: null, indoor: 21, winter: -19, months: new Array(12).fill(11) });
    near(assert, h.air, 21, 1e-9, 'the air'); near(assert, h.loss, 131, 1e-9, 'per degree'); near(assert, h.power, 5.24, 1e-9, 'power'); near(assert, h.year, 131 * 10 * 8760 / 1000, 1e-6, 'the year');
    assert.deepEqual([a.heating({ ua: 1, bridges: null, area: 0, airflow: null, recovery: null, leakage: null, gains: null, indoor: 21, winter: null, months: null }).power], [null]);
    return 'ok';
  });

  test('building analysis: daylight comes through curtain walls and glazed doors, and it says what was taken for glass (P-1047)', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']);
    const datasets = D.require('data/datasets'); const a = D.require('analysis/building-analysis'); const t = D.require('ui/i18n').t;
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'glas.ifc' }); const at = (cls, x, y, z, dx, dy, dz, tail) => m.add(`${cls}('${m.G()}',$,'${cls}',$,$,#${m.place(x, y, z)},#${m.box(dx, dy, dz)},$${tail})`);
    const wall = (x, y, dx, dy) => at('IFCWALL', x, y, 0, dx, dy, 2.6, ',.STANDARD.');
    // Two rooms side by side, 4 by 5 metres: one with a curtain wall to the south, the other with two doors in its south wall.
    const room = (x, name) => m.add(`IFCSPACE('${m.G()}',$,'${name}',$,$,#${m.place(x, 2.5)},#${m.box(4, 5, 2.6)},'Vardagsrum',.ELEMENT.,.INTERNAL.,$)`);
    const rooms = [room(2, '1'), room(6.2, '2')]; m.aggregate(m.storeys[0], rooms);
    const curtain = m.add(`IFCCURTAINWALL('${m.G()}',$,'Glasfasad',$,$,#${m.place()},$,$,.NOTDEFINED.)`);
    const panel = (x) => at('IFCPLATE', x, -0.1, 0, 1.9, 0.03, 2.6, ',.CURTAIN_PANEL.'); const panels = [panel(1), panel(3)]; const bars = [0.02, 2, 3.98].map((x) => at('IFCMEMBER', x, -0.1, 0, 0.06, 0.15, 2.6, ',.MULLION.')); m.aggregate(curtain, [...panels, ...bars]);
    const door = (x) => at('IFCDOOR', x, -0.1, 0, 0.9, 0.05, 2.1, ',2.1,0.9,.DOOR.,.NOTDEFINED.,$'); const doors = [door(5.2), door(7.2)]; m.properties([doors[0]], 'Pset_DoorCommon', { GlazingAreaFraction: 'IFCPOSITIVERATIOMEASURE(0.8)' });
    const steel = m.add("IFCMATERIAL('Aluminiumkassett',$,$)"); const glass = m.add("IFCMATERIAL('Isolerglas',$,$)"); const made = (ids, x) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,${m.list(ids)},#${x})`);
    made([panels[1]], glass);
    m.contain(m.storeys[0], [curtain, ...doors, wall(4.1, 2.5, 0.2, 5), wall(-0.1, 2.5, 0.2, 5.4), wall(8.3, 2.5, 0.2, 5.4), wall(4.1, 5.1, 8.6, 0.2), wall(4.425, -0.1, 0.65, 0.2), wall(6.2, -0.1, 1.1, 0.2), wall(7.95, -0.1, 0.6, 0.2), at('IFCWALL', 6.2, -0.1, 2.1, 4.2, 0.2, 0.5, ',.STANDARD.'), at('IFCSLAB', 4.1, 2.5, 2.6, 8.8, 5.6, 0.2, ',.ROOF.')]);
    const run = async (file, kind = 'daylight') => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, 'Glas'); try { const got = await a.run(ds.id, kind, Object.assign({}, a.DEFAULTS)); return { got, say: a.noteOf(got, t, (x) => String(x)), by: new Map(got.rooms.map((r) => [r.name, r])) }; } finally { await datasets.remove(ds.id); } };
    const first = await run(m.file()); const g = first.got.glass; assert.deepEqual([first.got.windows, g.doors, g.panels, g.guessed, g.unsaid, g.bent], [3, 1, 2, 1, 1, 0], JSON.stringify(g));
    assert.deepEqual([first.by.get('1').windows, first.by.get('2').windows], [2, 1]); assert.ok(first.by.get('1').mean > first.by.get('2').mean && first.by.get('2').mean > 0.3, `the glass front ${first.by.get('1').mean}, the door ${first.by.get('2').mean}`);
    assert.ok(first.say.includes(t('banalys.glass.guessed', { n: 1 })) && first.say.includes(t('banalys.glass.unsaid', { n: 1 })), first.say);
    made([panels[0]], steel); const second = await run(m.file()); assert.equal(second.got.glass.panels, 1, 'a panel of metal is no glass'); assert.ok(second.by.get('1').mean < first.by.get('1').mean * 0.7, 'and takes the light');
    // The hours of sun of the same rooms (P-1419): nothing before the model has a place on earth.
    const nowhere = await run(m.file(), 'sun'); assert.ok(nowhere.got.place === null && nowhere.say === t('banalys.sun.noplace'), nowhere.say);
    const crs = m.add("IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$)"); m.add(`IFCMAPCONVERSION(#${(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(await m.file().text()) || [])[1]},#${crs},674000.,6580000.,0.,1.,0.,1.)`);
    const sunny = await run(m.file(), 'sun'); assert.deepEqual(['1', '2'].map((x) => [sunny.by.get(x).windows, sunny.by.get(x).half > 300, sunny.by.get(x).patio]), [[1, true, false], [1, true, false]], JSON.stringify(sunny.got.rooms)); assert.ok(sunny.say.includes(t('banalys.north.map')), sunny.say);
    return 'ok';
  }, 60000);

  test('building analysis: the tool in Analysera measures a house, says what it assumed and never that the rules are met', async (assert) => {
    await D.ensure(['draw', 'bearbeta', 'analysera']);
    const datasets = D.require('data/datasets'); const a = D.require('analysis/building-analysis'); const t = D.require('ui/i18n').t;
    const house = D.require('tests/house-fixture').house();
    const meta = await D.require('io/import').run(new File([house.text], 'hus.ifc'), { format: 'model' }, null, 'Analyshuset');
    try {
      const run = (kind, patch) => a.run(meta.id, kind, Object.assign({}, a.DEFAULTS, patch || {})); const say = (got) => a.noteOf(got, t, (x, d = 1) => (x === null ? '–' : String(Math.round(x * 10 ** d) / 10 ** d)));
      const escape = await run('escape'); const by = new Map(escape.rooms.map((r) => [r.name, r]));
      assert.equal(escape.assumed, 'Plan 1', 'the outer door is taken for the exit'); assert.ok(by.get('Hall 1').distance > 5 && by.get('Hall 1').distance < 9, 'the hall: ' + by.get('Hall 1').distance);
      assert.ok(by.get('Rum 1').distance > by.get('Hall 1').distance, 'the room behind it is farther'); assert.deepEqual([by.get('Hall 2').from, by.get('Hall 2').level], ['assumed', 3], 'the upper storey through the stair');
      const table = a.tableOf(escape, t); assert.equal(table.rows.length, 4); const at = (r, name) => r[table.columns.findIndex((c) => c.name === name)]; assert.equal(at(table.rows[0], 'bedomning'), t('banalys.escape.nolimit'), 'nothing is assessed before a class is chosen'); assert.ok(say(escape).includes(t('ways.nojudge')), 'and it says so');
      const judged = await run('escape', { occupancy: '3' }); assert.ok(a.tableOf(judged, t).rows.some((r) => at(r, 'bedomning') === t('banalys.escape.within')) && !say(judged).includes(t('ways.nojudge')), 'with a class against its distance'); assert.ok(table.columns.every((c) => c.label && !/^banalys/.test(c.label)), 'every column is named');
      assert.ok(say(escape).includes('Plan 2') && /FireExit/.test(say(escape)), say(escape));
      const air = await run('air'); near(assert, air.rooms[0].need, 0.35 * 20, 0.05, 'the hall of 20 m²'); assert.ok(/BFS 2024:8/.test(say(air)));
      const echo = await run('reverberation'); assert.ok(echo.rooms.every((r) => r.time === null && r.need > 0), 'no time without absorption');
      const light = await run('daylight'); assert.equal(light.windows, 0); assert.ok(say(light).startsWith(t('banalys.nowindows')));
      const heat = await run('heat', { place: 'Stockholm' }); assert.ok(heat.missing.includes('bridges') && heat.missing.includes('leakage') && heat.input.winter < -5, JSON.stringify(heat.missing) + heat.input.winter);
      assert.equal((await run('heat')).result.power, null, 'no place, no power');
      assert.equal(say(await run('solar')), t('banalys.noroof'));
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);
})();
