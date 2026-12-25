// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Ledningar i mark (Väg 21; analysis/buried-core, buried-pipes, ui/kinds/buried-card): the cover is counted from the crown, the least of
 * it is found in the middle of a pipe, risers and what lies outside or over the ground are told apart; the clear distance alongside and
 * where pipes cross, without those that hang together; the turns in chambers; bends and tees along their own middle line; and the card, which judges nothing without a limit and
 * its source, and says so when there is no terrain. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = () => D.ensure(['kontrollera', 'bearbeta', 'draw', 'model', 'lines'], () => ({ core: D.require('analysis/buried-core'), m: D.require('analysis/buried-pipes'), net: D.require('analysis/network-checks') }));
  /** A strip of ground along x, 20 m wide, by its heights at some places. @param {Array<[number, number]>} line x and z @param {number} [y] its middle */
  function strip(line, y = 0) {
    const points = line.flatMap(([x, z]) => [x, y - 10, z, x, y + 10, z]); const triangles = line.slice(1).flatMap((_p, i) => [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]);
    return { points, triangles };
  }
  /** Level at 10 with a ditch, whose bottom at 50.3 is 0.4 m down. */
  const DITCH = /** @type {Array<[number, number]>} */ ([[0, 10], [40, 10], [50.3, 9.6], [60, 10], [100, 10]]);
  const pipe = (id, pts, r = 0.2) => ({ id, pts, up: r, reach: r });
  const ask = (core, items, pipes, more = {}) => core.compute(Object.assign({ items, pipes, near: 0, joined: [], joints: 0.05 }, more));

  test('buried pipes: the cover from the crown, and the least of it in the middle of the pipe (Väg 21)', async (assert) => {
    const { core } = await load(); const level = strip([[0, 10], [100, 10]]);
    // The middle lines lie 1.1 and 1.3 m down: from the crowns it is 0.9 and 1.1.
    const flat = ask(core, [level], [pipe(1, [[10, 1, 8.9], [90, 1, 8.9]]), pipe(2, [[10, 4, 8.7], [90, 4, 8.7]])]); assert.ok(near(flat.pipes[0].least.cover, 0.9) && near(flat.pipes[1].least.cover, 1.1) && near(flat.pipes[1].known, 80), JSON.stringify(flat.pipes));
    const ditch = ask(core, [strip(DITCH)], [pipe(1, [[10, 1, 8.7], [90, 1, 8.7]])]).pipes[0]; assert.ok(near(ditch.least.cover, 0.7, 1e-5) && near(ditch.least.distance, 40.3, 1e-5) && near(ditch.least.at[0], 50.3, 1e-5) && near(ditch.most, 1.1), JSON.stringify(ditch.least));
    assert.deepEqual(ditch.profile.filter((p) => near(p[1], 40, 1e-4) || near(p[1], 60, 1e-4) || near(p[1], 50.3, 1e-4)).map((p) => Math.round(p[3] * 1000) / 1000), [10, 9.6, 10], 'a row where the ground turns');
    // One in 100 down: square out from the pipe the crown is a hair lower than straight up.
    const fall = ask(core, [level], [pipe(1, [[10, 0, 8.7], [90, 0, 7.9]])]).pipes[0]; assert.ok(near(fall.least.cover, 1.1, 1e-4) && near(fall.most, 1.9, 1e-4) && fall.least.distance < 0.01, JSON.stringify(fall));
    // Up through the ground: a third is over it, and a riser is counted apart.
    const out = ask(core, [level], [pipe(1, [[10, 0, 9], [40, 0, 10.5]], 0), pipe(2, [[50, 0, 8], [50, 0, 12]]), pipe(3, [[60, 0, 8.7], [70, 0, 8.7], [70, 0, 11]]), pipe(4, [[20, 0, 12], [30, 0, 12]]), pipe(5, [[90, 0, 8.7], [120, 0, 8.7]]), pipe(6, [[200, 0, 8], [210, 0, 8]])]).pipes;
    assert.ok(near(out[0].least.cover, -0.5, 1e-5) && near(out[0].over, Math.hypot(30, 1.5) / 3, 1e-4) && !out[0].above, JSON.stringify(out[0]));
    assert.ok(out[1].least === null && near(out[1].steep, 4) && near(out[2].steep, 2.3) && near(out[2].least.cover, 1.1), 'the standing part has no cover'); assert.deepEqual([out[3].above, out[3].over > 9.99], [true, true]);
    assert.ok(near(out[4].known, 10, 1e-4) && near(out[4].least.cover, 1.1), 'only what lies under the terrain is known'); assert.deepEqual([out[5].least, out[5].known], [null, 0]);
    const two = ask(core, [level, strip([[30, 9.5], [50, 9.5]])], [pipe(1, [[10, 0, 8.7], [90, 0, 8.7]])]).pipes[0]; assert.ok(near(two.least.cover, 0.6) && near(two.least.at[0], 30, 1e-4), 'to the lowest of two terrains');
    const far = strip([[674000, 10], [674100, 10]], 6580000); assert.ok(near(ask(core, [far], [pipe(1, [[674010, 6580001, 8.7], [674090, 6580001, 8.7]])]).pipes[0].least.cover, 1.1), 'in a map\'s coordinates');
    return 'ok';
  });

  test('buried pipes: the clear distance alongside and where they cross (Väg 21)', async (assert) => {
    const { core } = await load(); const pipes = [pipe(1, [[0, 0, 8], [50, 0, 8]]), pipe(2, [[0, 0.7, 8], [40, 0.7, 8]]), pipe(3, [[25, -5, 8.5], [25, 5, 8.5]]), pipe(4, [[50, 0, 8], [80, 0, 8]]), pipe(5, [[0, 9, 8], [50, 9, 8]])];
    const got = ask(core, [], pipes, { near: 0.5 }); const short = (x) => x.pairs.map((p) => [p.a, p.b, Math.round(p.d * 1000) / 1000, p.cross]).sort();
    assert.deepEqual([short(got), got.together], [[[1, 2, 0.3, false], [1, 3, 0.1, true], [2, 3, 0.1, true]], 1].map((x) => (Array.isArray(x) ? x.map((p) => (p[0] < p[1] ? p : [p[1], p[0], p[2], p[3]])).sort() : x)), 'one goes on from the first: they are one joint');
    const cross = got.pairs.find((p) => p.cross && p.a + p.b === 4); assert.ok(near(Math.abs(cross.dz), 0.5) && near(cross.at[0], 25) && near(cross.at[1], 0), JSON.stringify(cross));
    assert.equal(ask(core, [], pipes, { near: 0.5, joined: [[1, 2]] }).pairs.length, 2, 'what hangs together is left out');
    const inside = ask(core, [], [pipe(1, [[0, 0, 8], [50, 0, 8]]), pipe(2, [[25, -5, 8.1], [25, 5, 8.1]])], { near: 0.1 }); assert.ok(near(inside.pairs[0].d, -0.3), 'one through the other');
    const over = ask(core, [strip([[0, 10], [100, 10]])], [pipe(1, [[0, 0, 12], [50, 0, 12]]), pipe(2, [[0, 0.5, 12], [50, 0.5, 12]])], { near: 1 }); assert.equal(over.pairs.length, 0, 'over the ground they are not in it');
    return 'ok';
  });

  test('buried pipes: what is not tried has never passed, and the turns in chambers (Väg 21)', async (assert) => {
    const { m } = await load(); const own = (id, kind = 'pipe') => ({ id, guid: 'g' + id, typ: 'IfcPipeSegment', namn: 'P' + id, kind }); const row = (id, cover, more) => Object.assign({ id, length: 10, steep: 0, known: 10, over: 0, above: false, least: { cover, distance: 0, at: [0, 0, 0] } }, more);
    const parts = (pipes, more) => Object.assign({ pipes, left: [], joined: [], chambers: [] }, more); const said = (p, rows, o) => { const r = m.check(p, { pipes: rows, pairs: [], together: 0, unmeasured: 0 }, Object.assign({ limits: { pipe: 1 }, source: 'prov', grounds: 1 }, o)); return [r.checks.L01.found.map((x) => x.namn), r.unread.filter((u) => u.check === 'L01').map((u) => u.why)]; };
    const both = [own(1), own(2)]; const rows = [row(1, 0.9), row(2, 1.1)]; assert.deepEqual(said(parts(both), rows), [['P1'], []], '0.9 m is too little against 1.0 m, 1.1 m is not');
    assert.deepEqual(said(parts(both), rows, { grounds: 0 }), [[], ['ground']]); assert.deepEqual(said(parts(both), [row(1, 2), row(2, 2)], { heights: true }), [[], ['heights']], 'against ground in another height system nothing has passed'); assert.deepEqual(said(parts(both), rows, { source: '' }), [[], ['limit']], 'a limit without its source is not used'); assert.deepEqual(said(parts(both), rows, { limits: {} }), [[], ['limit']]);
    assert.deepEqual(said(parts(both, { left: [own(3)] }), [row(1, 2, { known: 6 }), row(2, -3, { above: true })]), [[], ['shape', 'above', 'part']]); assert.deepEqual(said(parts([own(1, 'cable')]), [row(1, 0.1)]), [[], ['none.pipe']]);
    const end = (id, way, flow = '') => ({ pipe: own(id), i: 0, flow, way }); const turn = (ends, more) => { const r = m.turnsOf(Object.assign({ ends, unknown: 0, open: false, blind: false }, more)); return [r.turns.map((x) => Math.round(x.turn)), r.why]; };
    assert.deepEqual([turn([end(1, [-1, 0]), end(2, [1, 0])]), turn([end(1, [-1, 0]), end(2, [0, 1])]), turn([end(1, [1, 0]), end(2, [1, 0])])], [[[0], ''], [[90], ''], [[180], '']], 'straight through, a right angle and back again');
    const three = [end(1, [-1, 0], 'in'), end(2, [0, -1], 'in'), end(3, [1, 0], 'out')]; assert.deepEqual(turn(three), [[0, 90], '']); assert.deepEqual([turn([three[0], three[1], end(3, [1, 0])]), turn([three[0]]), turn([three[0], end(3, null, 'out')]), turn(three, { open: true })[1], turn([], { blind: true })[1]], [[[], 'flow'], [[], 'one'], [[], 'way'], 'open', 'way']);
    const box = { size: { w: 0.4, h: 0.2, round: false }, placement: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, items: [{ kind: 'extrusion', dir: [0, 0, 1], depth: 5, frame: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] } }] };
    assert.ok(near(m.lineOf(box).up, 0.1) && near(m.lineOf(box).reach, Math.hypot(0.4, 0.2) / 2), 'a box lying on its wider side'); assert.equal(m.lineOf({ size: null, items: [] }), null);
    return 'ok';
  });

  /** The head of a file with a map conversion; `datum` its VerticalDatum, `unit` is the file's length unit and `map` the MapUnit, as SI prefixes ('' the metre, null none given). */
  const mapped = (args, map = /** @type {string|null} */ (null), unit = '', datum = 'RH2000') => {
    const si = (id, p) => `#${id}=IFCSIUNIT(*,.LENGTHUNIT.,${p ? `.${p}.` : '$'},.METRE.);`;
    return [si(1, unit), '#2=IFCUNITASSIGNMENT((#1));', ...(map === null ? [] : [si(3, map)]), `#4=IFCPROJECTEDCRS('EPSG:3006',$,$,${datum ? `'${datum}'` : '$'},$,$,${map === null ? '$' : '#3'});`, `#5=IFCMAPCONVERSION(#9,#4,${args});`].join('\n');
  };

  test('buried pipes: ground moved between two models on the map, worked by hand (Väg 21)', async (assert) => {
    const { m } = await load(); const placeOf = (...x) => D.require('data/plan-check').placementOf(mapped(...x)); const carried = async (from, to, points) => { const r = await m.carry([{ points, triangles: [] }], from, to); return Object.assign(r, { p: [...r.terrains[0].points] }); };
    const is = (got, want, text, d = 1e-6) => assert.ok(got.length === want.length && got.every((v, i) => near(v, want[i], d)), `${text}: ${JSON.stringify(got)}`);
    // Turned by 3-4-5: (10, 5, 3) lies at 674000 + 0.8 * 10 - 0.6 * 5 = 674005, 6580000 + 0.6 * 10 + 0.8 * 5 = 6580010 and 20 + 3 = 23.
    const from = placeOf('674000.,6580000.,20.,0.8,0.6,1.');
    // The other is a quarter turned (its x to the north, its y to the west), 11 m lower than the point: 95 m west and 40 m south of its origin
    // is x = -40 and y = 95, and its metre is 0.9996 of the map's.
    const k = 0.9996; const to = placeOf(`674100.,6580050.,12.,0.,1.,${k}`); const there = [-40 / k, 95 / k, 11 / k];
    const got = await carried(from, to, [10, 5, 3]); assert.deepEqual([got.local, got.level], [false, true]); is(got.p, there, 'offset, turn and scale'); is((await carried(to, from, there)).p, [10, 5, 3], 'and back again');
    is((await carried(from, placeOf('674100.,6580050.,12.,0.,1.,1.'), [10, 5, 3])).p, [-40, 95, 11], 'without a scale');
    const flat = await carried(from, placeOf('674100.,6580050.,$,0.,1.,1.'), [10, 5, 3]); assert.deepEqual([flat.local, flat.level], [false, false], 'a height that is not given is said');
    // Two models that name different height systems are told of; the same one spelled two ways, or one that is not named, is not.
    const datum = (name) => placeOf('674100.,6580050.,12.,0.,1.,1.', null, '', name); const heights = async (name) => (await carried(from, datum(name), [10, 5, 3])).heights;
    assert.deepEqual([await heights('RH 2000'), await heights('')], [null, null]); const other = await heights('RH70'); assert.deepEqual([other.state, other.own, other.other], ['differ', 'RH 70', 'RH 2000']); assert.equal((await heights('Lokalt 1')).state, 'unsure');
    const none = await m.carry([{ points: [10, 5, 3], triangles: [] }], from, null); assert.deepEqual([none.local, none.terrains[0].points], [true, [10, 5, 3]], 'without a place the coordinates are taken for the same');
    return 'ok';
  });

  test('buried pipes: ground moved between two models whose maps have different units (Väg 21)', async (assert) => {
    const { m } = await load(); const placeOf = (...x) => D.require('data/plan-check').placementOf(mapped(...x));
    // The same two places as in the test before, written in other units; the points are metres, as every reader gives them. The Scale is map units per unit of the file.
    const from = [['674000.,6580000.,20.,0.8,0.6,1.', ''], ['674000000.,6580000000.,20000.,0.8,0.6,1000.', 'MILLI'], ['674.,6580.,0.02,0.8,0.6,0.001', 'KILO'], ['674000.,6580000.,20.,0.8,0.6,0.001', '', 'MILLI'], ['674000000.,6580000000.,20000.,0.8,0.6,1.', 'MILLI', 'MILLI'], ['674000000.,6580000000.,20000.,0.8,0.6,$', 'MILLI']];
    const to = [['674100.,6580050.,12.,0.,1.,1.', null], ['674100000.,6580050000.,12000.,0.,1.,1000.', 'MILLI'], ['674100.,6580050.,12.,0.,1.,0.001', '', 'MILLI']];
    for (const a of from) for (const b of to) { const r = await m.carry([{ points: [10, 5, 3], triangles: [] }], placeOf(...a), placeOf(...b)); const p = [...r.terrains[0].points]; assert.ok(!r.local && near(p[0], -40, 1e-5) && near(p[1], 95, 1e-5) && near(p[2], 11), JSON.stringify([a, b, p])); }
    return 'ok';
  });

  /** An IFC4 file: pipes as extrusions along their line, a cable swept along corners, a chamber with ports, and ground when asked for; `map` its map conversion's arguments, `move` where the ground's points lie. */
  function fileOf(ground, name, { map = '', move = (/** @type {number[]} */ p) => p, more = /** @type {any} */ (null) } = {}) {
    const m = D.require('tests/fixtures/small-ifc').start({ name }); const f = (v) => v.map((x) => x.toFixed(6)).join(','); const ids = {}; const point = (v) => m.add(`IFCCARTESIANPOINT((${f(v)}))`); const way = (v) => m.add(`IFCDIRECTION((${f(v)}))`);
    const world = m.add(`IFCAXIS2PLACEMENT3D(#${point([0, 0, 0])},$,$)`); const ctx = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`); const shape = (kind, item) => m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','${kind}',(#${item}))`)}))`);
    const port = (key, at, flow, kind = 'PIPE') => { ids[key] = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${key}',$,$,#${m.place(...at)},$,.${flow}.,.${kind}.,.STORMWATER.)`); return ids[key]; }; const nest = (whole, ports) => m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${ids[whole]},${m.list(ports)})`);
    const pipeOf = (key, a, b, ports = false) => {
      const d = [0, 1, 2].map((k) => b[k] - a[k]); const l = Math.hypot(...d); const z = d.map((v) => v / l); const at = m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${point(a)},#${way(z)},#${way([-z[1], z[0], 0])})`)})`);
      ids[key] = m.add(`IFCPIPESEGMENT('${m.G()}',$,'${key}',$,$,#${at},#${shape('SweptSolid', m.add(`IFCEXTRUDEDAREASOLID(#${m.add('IFCCIRCLEPROFILEDEF(.AREA.,$,$,0.2)')},#${world},#${way([0, 0, 1])},${l.toFixed(6)})`))},$,.RIGIDSEGMENT.)`);
      if (ports) nest(key, [port(key + '1', a, 'SINK'), port(key + '2', b, 'SOURCE')]);
    };
    pipeOf('Grund', [10, 1, 8.9], [48, 1, 8.9], true); pipeOf('Djup', [48, 1, 8.7], [48, 9, 8.7], true); pipeOf('Dike', [10, -5, 8.7], [90, -5, 8.7]); pipeOf('Korsar', [30, -9, 8.2], [30, -1, 8.2]);
    ids.Kabel = m.add(`IFCCABLESEGMENT('${m.G()}',$,'Kabel',$,$,#${m.place()},#${shape('AdvancedSweptSolid', m.add(`IFCSWEPTDISKSOLID(#${m.add(`IFCPOLYLINE(${m.list([[60, 5, 9.5], [70, 5, 9.7], [80, 5, 9.5]].map(point))})`)},0.02,$,$,$)`))},$,.CABLESEGMENT.)`);
    ids.Brunn = m.add(`IFCDISTRIBUTIONCHAMBERELEMENT('${m.G()}',$,'Brunn',$,$,#${m.place(48, 1, 8.5)},$,$,.MANHOLE.)`); nest('Brunn', [port('in', [48, 1, 8.9], 'SINK'), port('ut', [48, 1, 8.7], 'SOURCE')]);
    for (const [a, b] of [['Grund2', 'in'], ['ut', 'Djup1']]) m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${ids[a]},#${ids[b]},$)`);
    const all = ['Grund', 'Djup', 'Dike', 'Korsar', 'Kabel', 'Brunn'].map((k) => ids[k]); if (more) all.push(...more({ m, ids, pipeOf, port, nest }));
    if (ground) {
      const s = strip(DITCH); const rows = (list) => Array.from({ length: list.length / 3 }, (_x, k) => list.slice(k * 3, k * 3 + 3));
      ids.Mark = m.add(`IFCGEOGRAPHICELEMENT('${m.G()}',$,'Mark',$,$,#${m.place()},#${shape('Tessellation', m.add(`IFCTRIANGULATEDFACESET(#${m.add(`IFCCARTESIANPOINTLIST3D((${rows(s.points).map((p) => `(${f(move(p))})`).join(',')}))`)},$,.F.,(${rows(s.triangles).map((t) => `(${t.map((v) => v + 1).join(',')})`).join(',')}),$)`))},$,.TERRAIN.)`); all.push(ids.Mark);
    }
    if (map) m.add(`IFCMAPCONVERSION(#${ctx},#${m.add("IFCPROJECTEDCRS('EPSG:3006',$,$,'RH2000',$,$,$)")},${map})`);
    m.contain(m.storeys[0], all); return { file: m.file(), ids };
  }

  test('buried pipes: a bend goes on as the arc between its pipes, a tee straight through with its branch (P-2139)', async (assert) => {
    const { core, m } = await load(); const f = D.require('analysis/buried-fittings'); const long = (line) => line.slice(1).reduce((n, p, i) => n + Math.hypot(...p.map((v, k) => v - line[i][k])), 0); const top = [0, 1, 0];
    // From the west and on to the north: a quarter of a circle of 1 m, whether one of the pipes is known or both.
    for (const way of [top, null]) { const got = f.bend([0, 0, 5], [-1, 0, 0], [1, 1, 5], way); assert.ok(near(long(got.line), Math.PI / 2, 2e-3) && got.line.every((p) => near(Math.hypot(p[0], p[1] - 1), 1) && p[2] === 5), JSON.stringify(got.line)); assert.ok(got.ub.every((v, k) => near(v, top[k]))); }
    assert.ok(near(long(f.bend([1, 1, 5], null, [0, 0, 5], [-1, 0, 0]).line), Math.PI / 2, 2e-3), 'the other way round'); assert.equal(f.bend([0, 0, 5], null, [1, 1, 5], null), null, 'with neither pipe it is not guessed');
    assert.deepEqual(f.bend([0, 0, 5], [-1, 0, 0], [2, 0, 5], [1, 0, 0]).line, [[0, 0, 5], [2, 0, 5]]); assert.equal(f.bend([0, 0, 5], [-1, 0, 0], [1, 1, 5], [0, -1, 0]), null, 'back where it came from is no bend');
    const tee = f.through([{ at: [0, 0, 5], way: [-1, 0, 0] }, { at: [1, 0, 5], way: null }, { at: [0.5, 0.3, 5], way: null }]); assert.equal(JSON.stringify([tee.lines, tee.ways[1], tee.ways[2]]), JSON.stringify([[[[0, 0, 5], [1, 0, 5]], [[0.5, 0.3, 5], [0.5, 0, 5]]], [1, 0, 0], [0, 1, 0]]));
    const slant = f.through([{ at: [0, 0, 5], way: [-1, 0, 0] }, { at: [2, 0, 5], way: null }, { at: [1.5, 0.5, 5], way: [Math.SQRT1_2, Math.SQRT1_2, 0] }]).lines[1][1]; assert.ok(near(slant[0], 1, 0.05) && near(slant[1], 0), 'a slanting branch meets the way through where it points: ' + slant);
    const both = ask(core, [strip([[0, 10], [100, 10]])], [Object.assign(pipe(1, [[10, 0, 8]]), { lines: [[[10, 0, 8], [11, 0, 8]], [[10.5, 1, 8.5], [10.5, 0, 8]]] })]).pipes[0]; assert.ok(near(both.length, 1 + Math.hypot(1, 0.5), 1e-6) && both.least.cover < 1.35 && near(both.most, 2 - 0.2 * 2 / Math.sqrt(5), 1e-6), JSON.stringify(both.least));
    const datasets = D.require('data/datasets'); const made = fileOf(true, 'bojar.ifc', { more: ({ m: file, ids, pipeOf, port, nest }) => {
      const part = (key, kind, ports) => { ids[key] = file.add(`IFCPIPEFITTING('${file.G()}',$,'${key}',$,$,#${file.place()},$,$,.${kind}.)`); if (ports.length) nest(key, ports.map((at, i) => port(key + i, at, i ? 'SOURCE' : 'SINK'))); }; const join = (a, b) => file.add(`IFCRELCONNECTSPORTS('${file.G()}',$,$,$,#${ids[a]},#${ids[b]},$)`);
      pipeOf('R1', [70, -9, 8], [78, -9, 8], true); pipeOf('R2', [79, -8, 8], [79, -7, 8], true); part('Boj', 'BEND', [[78, -9, 8], [79, -8, 8]]); part('Gren', 'JUNCTION', [[79, -7, 8], [79, -6.6, 8], [79.2, -6.8, 8]]); part('Los', 'BEND', []); join('R12', 'Boj0'); join('Boj1', 'R21'); join('R22', 'Gren0'); return ['R1', 'R2', 'Boj', 'Gren', 'Los'].map((k) => ids[k]);
    } }); const ds = await D.require('io/import').run(made.file, { format: 'model' }, null, 'Böjar');
    try {
      const r = await m.run(ds.id, { limits: { pipe: 1.9, along: 0.3 }, source: 'prov' }); const of = (name) => r.pipes.find((x) => x.namn === name); assert.equal(r.fittings, 2);
      assert.ok(near(of('Boj').length, Math.PI / 2, 2e-3) && near(of('Boj').least.cover, 1.8, 1e-4) && of('Boj').fall === null && near(of('Boj').w, 0.4), JSON.stringify(of('Boj'))); assert.ok(near(of('Gren').length, 0.6, 1e-4) && near(of('Gren').least.cover, 1.8, 1e-4), JSON.stringify(of('Gren')));
      const found = r.checks.find((c) => c.id === 'L01'); assert.ok([made.ids.Boj, made.ids.Gren].every((id) => found.ids.includes(id)), JSON.stringify(found.ids)); assert.ok(r.unread.some((u) => u.check === 'L01' && u.why === 'shape' && u.names === 'Los'), 'one that nothing meets is told of: ' + JSON.stringify(r.unread));
      assert.deepEqual(r.checks.find((c) => c.id === 'L03').ids, [], 'a bend is not too near its own pipes'); return 'ok';
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 60000);

  test('buried pipes: a file\'s pipes, cable and chamber in the card, with the limits typed and kept (Väg 21)', async (assert) => {
    const { m } = await load(); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); const made = []; const take = async (x, name) => { const ds = await D.require('io/import').run(x.file, { format: 'model' }, null, name); made.push(ds.id); return ds; };
    const with0 = fileOf(true, 'mark.ifc'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await take(with0, 'Ledningar'); const bare = await take(fileOf(false, 'utan.ifc'), 'Utan mark'); const before = (await datasets.get(ds.id)).updatedAt; const { ids } = with0; const limits = { pipe: 1, cable: 0.3, along: 0.2, cross: 0.2, turn: 60 };
      const r = await m.run(ds.id, { limits, source: 'prov' }); const of = (id) => r.checks.find((c) => c.id === id); const cover = Object.fromEntries(r.pipes.map((x) => [x.namn, x.least && Math.round(x.least.cover * 1000) / 1000]));
      assert.deepEqual([cover.Dike, cover.Djup, cover.Kabel], [0.7, Math.round((9.6 + 0.4 * 2.3 / 10.3 - 8.9) * 1000) / 1000, 0.28], JSON.stringify(cover)); assert.ok(near(r.pipes.find((x) => x.namn === 'Dike').least.distance, 40.3, 1e-4), 'in the ditch, in the middle of the pipe');
      assert.deepEqual(of('L01').ids.slice().sort((a, b) => a - b), [ids.Grund, ids.Djup, ids.Dike].sort((a, b) => a - b), JSON.stringify(of('L01'))); assert.deepEqual([of('L02').ids, of('L03').status, of('L04').ids.length, of('L05').ids], [[ids.Kabel], 'pass', 2, [ids.Brunn]], JSON.stringify(r.checks.map((c) => [c.id, c.status, c.ids])));
      assert.ok(near(of('L04').examples[0].d, 0.1, 1e-4) && near(of('L05').examples[0].turn, 90, 1e-3)); assert.ok(r.unread.every((u) => u.why === 'none'), JSON.stringify(r.unread));
      const lone = await m.run(bare.id, { limits, source: 'prov' }); const status = (x) => x.checks.slice().sort((a, b) => (a.id < b.id ? -1 : 1)).map((c) => c.status); assert.deepEqual(status(lone), ['unread', 'unread', 'pass', 'fail', 'fail'], 'without terrain the cover is not tried'); assert.ok(lone.unread.some((u) => u.why === 'ground'));
      const lent = await m.run(bare.id, { limits, source: 'prov', ground: ds.id }); assert.deepEqual([status(lent), lent.local, lent.groundName], [['fail', 'fail', 'pass', 'fail', 'fail'], true, 'Ledningar'], 'the ground of another model, whose coordinates are taken to be the same');
      // The same ground in a model that lies otherwise on the map (the two places worked by hand above): the cover is the same as the model's own.
      const turned = await take(fileOf(true, 'mark2.ifc', { map: '674000.,6580000.,20.,0.8,0.6,1.', move: ([x, y, z]) => { const [e, n] = [100 - y, 50 + x]; return [0.8 * e + 0.6 * n, -0.6 * e + 0.8 * n, z - 8]; } }), 'Mark på kartan');
      const onMap = await take(fileOf(false, 'utan2.ifc', { map: '674100.,6580050.,12.,0.,1.,1.' }), 'Utan mark på kartan'); const over = await m.run(onMap.id, { limits, source: 'prov', ground: turned.id });
      assert.deepEqual([over.local, over.level, status(over)], [false, true, status(r)]); for (const x of over.pipes) assert.ok(near(x.least.cover, r.pipes.find((y) => y.namn === x.namn).least.cover, 1e-4), `${x.namn}: ${x.least.cover}`);
      const table = m.tableOf(r); const at = (key) => table.columns.findIndex((c) => c.name === t('buried.col.' + key)); assert.equal(table.rows.find((x) => x[0] === 'Dike')[at('least')], 0.7); assert.equal(m.profileOf(r).rows.find((x) => x[0] === 'Dike' && x[5] === 9.6)[8], 0.7);

      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'buried'); const q = (sel) => /** @type {any} */ (card.querySelector(sel)); const press = (sel) => { const b = q(sel); (b.querySelector('button') || b).click(); }; const type = (sel, v) => { q(sel).value = v; q(sel).dispatchEvent(new Event('change')); };
      const run = async () => { const old = q('[data-buried-summary]'); press('[data-buried-run]'); await waitFor(() => (q('[data-buried-summary]') && q('[data-buried-summary]') !== old) || q('[data-buried-error]'), 30000, 'the answer'); assert.ok(!q('[data-buried-error]'), card.textContent); };
      type('[data-buried-limit="pipe"]', '1'); await run(); assert.ok(!q('[data-buried-check]') && q('[data-buried-unread]').getAttribute('data-buried-unread').includes('L01:limit') && q('[data-buried-least]'), 'without a source nothing is judged, but the least cover is told');
      type('[data-buried-source]', 'projektets krav'); await run(); assert.equal(q('[data-buried-check="L01"]').getAttribute('data-buried-count'), '3'); assert.ok(q('[data-buried-check="L01"]').textContent.includes('projektets krav')); assert.ok(q('[data-buried-check="L01"]').textContent.includes(t('checklist.found', { n: 3 })) && card.textContent.includes(t('checklist.checks', { severity: t('modelhealth.severity.major'), n: 1 })), 'the check says three findings, the badge one check (P-2665): ' + card.textContent); assert.ok(!/buried\.|undefined|NaN|\{/.test(card.textContent), card.textContent);
      const asked = shell.ctx.ui.dialog.prompt; let name = ''; shell.ctx.ui.dialog.prompt = async () => name;
      try {
        for (const [sel, called] of [['[data-buried-table]', 'Ledningarna'], ['[data-buried-profile]', 'Profilerna']]) {
          name = called; press(sel); const d = await waitFor(async () => (await datasets.list()).find((x) => x.name === called), 8000, called); made.push(d.id); const full = await datasets.get(d.id); const { engine } = await datasets.ensureOpen(d.id); const rows = (await engine.exec('select * from data'))[0].values;
          for (const [i, c] of full.columns.entries()) for (const x of rows) assert.ok(x[i] === null || typeof x[i] === (c.type === 'text' ? 'string' : 'number'), `${called}: ${c.name} is ${c.type}, not ${typeof x[i]}`);
        }
      } finally { shell.ctx.ui.dialog.prompt = asked; }
      const again = await waitFor(async () => { const v = D.require('data/ifc-validation'); const l = v.latestOf(await v.results(ds.id), 'buried'); return l && v.answerOf(ds.id, 'buried', l.at); }, 5000, 'the answer kept'); assert.deepEqual([again.limits, again.source], [{ pipe: 1 }, 'projektets krav']);
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the model is as it was'); return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
