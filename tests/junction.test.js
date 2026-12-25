// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the junction and the roundabout (Väg 30, P-1964): the geometry between two lines (data/junction), its steps (data/junction-steps),
 * the two operations of core 1.117.0 (create_surface_layer, mark_junction), what the file tells of them, the dialog, and the core itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step', 'junction'], () => null);
  const near = (/** @type {number} */ a, /** @type {number} */ b, e = 0.01) => Math.abs(a - b) <= e;
  const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await wait(30); } };
  const def = (/** @type {string} */ name, /** @type {number[]} */ start, /** @type {number} */ direction, /** @type {number} */ length, /** @type {number} */ z, /** @type {number} */ g) => ({ name, start, direction, horizontal: [{ type: 'line', length }], start_height: z, vertical: [{ type: 'gradient', length: null, start_gradient: g }], cant: null, rail_head_distance: null, start_station: 0 });
  const lineOf = (/** @type {any} */ d) => D.require('data/alignment-draft').lineOf(Object.assign({}, d, { cant: [], referents: [] }));
  const MAIN = def('Main', [0, 0], 0, 200, 10, 0.01); const SIDE = def('Side', [100, 0], 90, 80, 11, 0.015); const CROSS = def('Side', [100, -70], 90, 140, 10, 0.015);
  /** The junction of two drafts, with the measures of the tests. @param {any} main @param {any} side @param {any} [more] */
  function made(main, side, more = {}) {
    const J = D.require('data/junction'); const [m, s] = [lineOf(main), lineOf(side)]; const at = J.crossing(m, s); if (!at) return null;
    return { m, s, at, got: Object.assign(J.junctionOf(Object.assign({ main: m, side: s, at, mainWidth: 7, sideWidth: 6, mainFall: 0.025, sideFall: 0.025, radius: 12 }, more)), { kind: 'junction' }) };
  }
  function ring(/** @type {any} */ main, /** @type {any} */ side, more = {}) {
    const J = D.require('data/junction'); const [m, s] = [lineOf(main), lineOf(side)]; const at = J.crossing(m, s);
    return { m, s, at, got: Object.assign(J.roundaboutOf(Object.assign({ lines: [{ line: m, at: at.main, width: 7, fall: 0.025 }, { line: s, at: at.side, width: 6, fall: 0.025 }], centre: at.at, inner: 10, ring: 6, fall: 0.025, radius: 12 }, more)), { kind: 'roundabout' }) };
  }
  const WORDS = { mouth: 'Mynning', kerb: 'Kantsten', ring: 'Cirkulation', island: 'Mitten', circle: 'cirkel', fill: 'Fyllning', traffic: 'Trafikö', paving: 'Yta' };
  const LAYERS = [{ key: 'wearing', thick: 0.05, name: 'slitlager', material: 'Asfalt', colour: '#444444', category: null, styled: false }, { key: 'base', thick: 0.15, name: 'bärlager', material: 'Kross', colour: '#999999', category: null, styled: true }];
  const plan = (/** @type {any} */ x, /** @type {any} */ refs, /** @type {any[]|null} */ runs) => D.require('data/junction-steps').stepsOf(x.got, { name: 'Korset', road: null, roadName: 'Vägen', lines: [{ ref: refs[0], names: [String(refs[0]), 'Main'], line: x.m, at: x.at.main, width: 7 }, { ref: refs[1], names: [String(refs[1]), 'Side'], line: x.s, at: x.at.side, width: 6 }], layers: LAYERS,
    ring: x.got.kind === 'roundabout' ? D.require('data/road-body').layersOf({ width: 6, layers: { wearing: 0.05, base: 0.15 }, fall: 0.025, way: 'right', side: 0 }) : [], kerb: { width: 0.12, up: 0.12, height: 0.3 }, island: { up: 0.15 }, pavement: 'FLEXIBLE', runs, words: WORDS });
  /** The steps through ai/write-tools as the model view's addAll gives them: the refs so far, and those of a step that made several. @param {any} w @param {any} cs @param {any[]} steps */
  function write(w, cs, steps) {
    const refs = /** @type {any[]} */ ([]); let last = /** @type {string[]} */ ([]);
    for (const x of steps) { const out = w.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); if (out.error) throw new Error(`${x.tool}: ${out.error}`); refs.push(out.ref || null); last = out.refs || []; }
    return refs;
  }

  test('a junction is drawn in plan: its layers and kerbs have outlines, which the road beside shows faintly (P-2222)', async (assert) => {
    await ready(); const bytes = new TextEncoder().encode(await D.require('tests/fixtures/junction-fixture').text(1));
    const plans = (await D.require('data/ifc-step').plan(bytes)).facilities; const own = plans.find((/** @type {any} */ x) => x.name === 'Korsning 1');
    const area = (/** @type {number[][]} */ r) => Math.abs(r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]; return n + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0));
    assert.deepEqual([own.unread, own.outlines.map((/** @type {any} */ o) => [o.type, o.rings.length])], [{}, [['IfcCourse', 1], ['IfcCourse', 1], ['IfcCourse', 1], ['IfcKerb', 1], ['IfcKerb', 1]]], 'one outline each, without the slivers of its faces');
    assert.ok(near(area(own.outlines[0].rings[0]), 134.25, 0.01) && own.outlines.slice(1, 3).every((/** @type {any} */ o) => area(o.rings[0]) > 120), JSON.stringify(own.outlines.map((/** @type {any} */ o) => area(o.rings[0]))));
  }, 60000);
  test('junction: a side road meets a main road in a corner of the radius asked for on each side, without folds and at the roads\' own heights', async (assert) => {
    await ready(); const J = D.require('data/junction'); const x = /** @type {any} */ (made(MAIN, SIDE)); const [m] = x.got.mouths; assert.equal(x.got.mouths.length, 1); assert.ok(near(J.gon(x.at.angle), 100, 1e-6), 'a right angle is 100 gon');
    // Between the roads' edges (3.5 m and 3 m from the lines) each corner is an arc about a point 12 m from both.
    for (const [border, way] of /** @type {[number[][], number][]} */ (m.borders.map((/** @type {any} */ b) => [b, b[0][0] < 100 ? -1 : 1]))) {
      const centre = [100 + way * 15, 15.5]; const off = Math.max(...border.map((p) => (p[1] > 15.51 ? Math.abs(Math.abs(p[0] - 100) - 3) : Math.abs(Math.hypot(p[0] - centre[0], p[1] - centre[1]) - 12)))); assert.ok(off < 0.02, `side ${way}: ${off}`);
    }
    // Along the main road's edge the surface has the edge's height: the line's, and the crossfall down to it.
    const edge = m.surface.points.filter((/** @type {number[]} */ p) => near(p[1], 3.5, 1e-3)); assert.ok(edge.length > 5); for (const p of edge) assert.ok(near(p[2], 10 + p[0] * 0.01 - 0.0875, 0.002), p.join(' '));
    const size = J.sizeOf(m.surface); const corners = 2 * (144 - Math.PI * 36); assert.ok(near(size.area, (m.end - 3.5) * 6 + corners, 0.6), `${size.area}`); assert.ok(size.slope < 0.12, `${size.slope}`);
    assert.equal(/** @type {any} */ (made(MAIN, CROSS)).got.mouths.length, 2, 'four ways'); assert.ok(near(J.gon(/** @type {any} */ (made(MAIN, def('Side', [100, 0], 60, 80, 11, 0.02))).at.angle), 66.67), 'the angle in gon');
    const key = (/** @type {() => any} */ f) => { try { f(); } catch (e) { return /** @type {any} */ (e).key; } return ''; };
    assert.equal(key(() => made(MAIN, def('Side', [100, 0], 90, 14, 11, 0))), 'short'); assert.equal(made(MAIN, def('Side', [100, 40], 0, 80, 11, 0)), null, 'two that never meet');
    return 'ok';
  }, 60000);

  test('junction: a kerb round the corner, a surface as much lower as the courses above are thick, the ground under it, and a vehicle that gets round or not', async (assert) => {
    await ready(); const J = D.require('data/junction'); const swept = D.require('analysis/swept-path'); const x = /** @type {any} */ (made(MAIN, SIDE)); const [m] = x.got.mouths;
    const kerb = J.kerbOf(m, 0, 0.12, 0.12); assert.ok(near(kerb.length, 6 * Math.PI + (m.end - 15.5), 0.3), `${kerb.length}`); assert.ok(Math.max(...kerb.surface.points.map((/** @type {number[]} */ p) => p[2])) > Math.max(...m.borders[0].map((/** @type {number[]} */ p) => p[2])));
    assert.ok(J.lowered(m.surface, 0.05).points.every((/** @type {number[]} */ p, /** @type {number} */ i) => near(p[2], m.surface.points[i][2] - 0.05, 1e-6)));
    const g = J.overGround([m.surface], (/** @type {number} */ px) => (px < 100 ? 10 : null)); assert.ok(g.known > 0 && g.known < g.of && g.low < g.high, JSON.stringify(g));
    const over = (/** @type {number} */ base, /** @type {number} */ radius) => { const y = /** @type {any} */ (made(MAIN, SIDE, { radius })); const units = [{ base, front: 1, rear: 1, width: 2.5, hitch: 0 }]; return Math.max(...J.turnsOf(y.m, y.got.mouths[0], 3.5).map((/** @type {any} */ t) => J.overCorner(y.got.mouths[0], swept.drive(t.way, units), 0))); };
    assert.ok(over(2.7, 12) < 0.03, 'a car gets round 12 m'); const [tight, wide] = [over(6, 6), over(6, 20)]; assert.ok(tight > 0.3 && wide < tight, `a lorry: ${tight} m over a corner of 6 m, ${wide} m over one of 20 m`);
    return 'ok';
  }, 60000);

  test('junction: the layers begin where the sides of the main road\'s layers end, one layer\'s underside is the next one\'s top, and in a roundabout they begin where the ring\'s layers end', async (assert) => {
    await ready(); const x = /** @type {any} */ (made(MAIN, SIDE)); const [m] = x.got.mouths; const body = D.require('data/road-body').layersOf({ width: 7, layers: { wearing: 0.05, base: 0.15, subbase: 0.4 }, fall: 0.025, way: 'both', side: 1.5 }); let deep = 0; const w = m.columns + 1;
    assert.equal(m.below(0, 1.5), m.surface); assert.deepEqual(m.below(0.2, 0).points, D.require('data/junction').lowered(m.surface, 0.2).points);
    for (const y of body) {
      deep += { wearing: 0.05, base: 0.15, subbase: 0.4 }[/** @type {'base'} */ (y.layer)]; const low = m.below(deep, 1.5); assert.deepEqual(low.triangles, m.surface.triangles); const [out, z] = y.outline.reduce((/** @type {number[]} */ b, /** @type {number[]} */ p) => (p[0] > b[0] ? p : b));
      for (const p of low.points.slice(0, w)) { assert.ok(near(Math.abs(p[1]), out, 1e-5), `${p[1]} ${out}`); assert.ok(near(p[2], 10 + 0.01 * p[0] + z, 1e-5), `${p[2]}`); }
      assert.deepEqual(low.points.slice(-w).map((/** @type {number[]} */ p) => p.slice(0, 2)), m.surface.points.slice(-w).map((/** @type {number[]} */ p) => p.slice(0, 2)), 'plumb at the other end');
      assert.ok(low.points.every((/** @type {number[]} */ p, /** @type {number} */ i) => p[2] < m.surface.points[i][2]));
    }
    const steps = (/** @type {any} */ y, /** @type {number} */ slope) => { const refs = /** @type {any[]} */ ([]); const W = D.require('data/junction-steps'); const thick = [['wearing', 0.05], ['base', 0.15]].map(([key, v]) => ({ key, thick: v, name: key, material: key, colour: '#333333', category: null, styled: true }));
      return W.stepsOf(y.got, { name: 'K', road: 5, roadName: '', lines: [{ ref: 1, names: ['1'], line: y.m, at: y.at.main, width: 7 }, { ref: 2, names: ['2'], line: y.s, at: y.at.side, width: 6 }], layers: thick, ring: [], kerb: null, pavement: 'FLEXIBLE', slope, runs: null, words: { mouth: 'M', kerb: 'k', ring: 'r', island: 'i', circle: 'c', fill: 'f' } })
        .map((/** @type {any} */ st, /** @type {number} */ i) => { refs.push('new-' + (i + 1)); return { tool: st.tool, args: typeof st.args === 'function' ? st.args(refs, []) : st.args }; }).filter((/** @type {any} */ st) => st.tool === 'create_surface_layer' && st.args.ifc_class === 'IfcCourse').map((/** @type {any} */ st) => st.args); };
    const [top, base] = steps(x, 1.5); assert.deepEqual(top.underside, base.surface.points); assert.equal(base.underside.length, base.surface.points.length); assert.ok(steps(x, 0).every((/** @type {any} */ y) => !('underside' in y))); assert.ok(steps(ring(MAIN, CROSS), 0).every((/** @type {any} */ y) => !('underside' in y)));
    const { got } = ring(MAIN, CROSS); const layers = D.require('data/road-body').layersOf({ width: 6, layers: { wearing: 0.05, base: 0.15, subbase: 0.4 }, fall: 0.025, way: 'right', side: 0, out: 1.5 }); deep = 0;
    for (const y of layers) {
      deep += { wearing: 0.05, base: 0.15, subbase: 0.4 }[/** @type {'base'} */ (y.layer)]; const [out, z] = y.outline.reduce((/** @type {number[]} */ b, /** @type {number[]} */ p) => (p[0] < b[0] ? p : b)); assert.ok(near(Math.max(...y.outline.map((/** @type {number[]} */ p) => p[0])), 3, 1e-9), 'plumb against the island');
      for (const own of got.mouths) for (const p of own.below(deep, 1.5).points.slice(0, own.columns + 1)) assert.ok(near(Math.hypot(p[0] - 100, p[1]), 13 - out, 1e-4) && near(p[2], got.z + z, 1e-5), `${Math.hypot(p[0] - 100, p[1]) - 13} ${out}`);
    }
    assert.ok(steps(ring(MAIN, CROSS), 1.5).every((/** @type {any} */ y) => y.underside.length === y.surface.points.length));
    return 'ok';
  }, 60000);

  test('junction: the crossfall of the lines\' events is followed along the edge and at the far end, up on one side and down on the other, and one that does not say how it changes is refused (P-2220)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const at = (/** @type {number} */ distance, /** @type {string} */ side, /** @type {number} */ value, /** @type {string|null} */ transition = 'LINEAR') => ({ kind: 'superelevation', distance, side, value, transition });
    // From a camber to all of it falling to the right, between 60 and 140 m: the left edge rises.
    const events = [at(60, 'LEFT', -0.025, null), at(60, 'RIGHT', 0.025, null), at(140, 'LEFT', 0.055), at(140, 'RIGHT', 0.055)]; const bank = J.fallsOf(events, 0); assert.deepEqual(bank.sides, [1, -1]); assert.ok(near(bank.fall(60, 1), 0.025, 1e-9) && near(bank.fall(100, 1), -0.015, 1e-9) && near(bank.fall(100, -1), 0.04, 1e-9)); assert.equal(J.fallsOf([], 0.02), null);
    const side = J.fallsOf([at(0, 'BOTH', 0.03, null)], 0); const x = /** @type {any} */ (made(MAIN, SIDE, { mainFall: bank.fall, sideFall: side.fall })); const [m] = x.got.mouths; const edge = m.surface.points.filter((/** @type {number[]} */ p) => near(p[1], 3.5, 1e-3)); assert.ok(edge.length > 5);
    for (const p of edge) assert.ok(near(p[2], 10 + p[0] * 0.01 - 3.5 * bank.fall(p[0], 1), 0.002), `${p} ${bank.fall(p[0], 1)}`);
    // The road that comes in runs north: its left edge lies to the west, 3 % up over the middle.
    const last = m.surface.points.slice(-(m.columns + 1)); const [west, east] = [last.find((/** @type {number[]} */ p) => near(p[0], 97)), last.find((/** @type {number[]} */ p) => near(p[0], 103))]; const middle = 11 + 0.015 * m.end; assert.ok(near(west[2], middle + 0.09, 1e-4) && near(east[2], middle - 0.09, 1e-4), `${west} ${east} ${middle}`);
    const size = J.sizeOf(m.surface); assert.ok(size.slope < 0.2, `${size.slope}`); const low = m.below(0.2, 1.5).points.slice(0, m.columns + 1); for (const p of low) { const fall = bank.fall(p[0], 1); assert.ok(near(p[1], 3.5 + 0.3 / (1 - fall * 1.5), 1e-4) && near(p[2], 10 + p[0] * 0.01 - fall * p[1] - 0.2, 1e-3), p.join(' ')); }
    // On the arm that goes the other way the line's left is the arm's right.
    const back = /** @type {any} */ (made(MAIN, CROSS, { sideFall: side.fall })).got.mouths[1]; const far = back.surface.points.slice(-(back.columns + 1)); assert.ok(far.find((/** @type {number[]} */ p) => near(p[0], 97))[2] - far.find((/** @type {number[]} */ p) => near(p[0], 103))[2] > 0.179);
    let error = /** @type {any} */ (null); try { made(MAIN, SIDE, { mainFall: J.fallsOf([at(60, 'BOTH', 0.025, null), at(140, 'BOTH', 0.055, null)], 0).fall }); } catch (e) { error = e; } assert.deepEqual([error && error.key, error && error.more.d], ['unsaid', 140]); assert.deepEqual(J.widthsOf([{ kind: 'width', distance: 0, side: 'LEFT', value: 3.5, transition: null }, { kind: 'width', distance: 0, side: 'RIGHT', value: 4, transition: null }], 50), { left: 3.5, right: 4 });
    return 'ok';
  }, 60000);

  test('junction: each corner with a radius of its own, in a junction and in a roundabout, and a vehicle that goes round the one it meets (P-2220)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const list = [6, 15, 9, 20]; const radius = (/** @type {number} */ i, /** @type {number} */ k) => list[2 * i + k]; const x = /** @type {any} */ (made(MAIN, CROSS, { radius })); assert.deepEqual(x.got.mouths.flatMap((/** @type {any} */ m) => m.corners.map((/** @type {any} */ c) => c.radius)), list);
    for (const m of x.got.mouths) { m.corners.forEach((/** @type {any} */ c, /** @type {number} */ k) => { const pts = m.borders[k].filter((/** @type {number[]} */ p) => Math.abs(p[1]) < 3.5 + c.radius - 0.01); assert.ok(pts.length > 3 && pts.every((/** @type {number[]} */ p) => near(Math.hypot(p[0] - c.centre[0], p[1] - c.centre[1]), c.radius, 0.02)), `corner ${k}`); assert.ok(near(Math.abs(c.centre[0] - 100), 3 + c.radius, 1e-6)); }); assert.ok(near(m.end, Math.max(...m.corners.map((/** @type {any} */ c) => c.u)), 0.011)); }
    const [m] = x.got.mouths; const [right] = J.turnsOf(x.m, m, 3.5); assert.equal(right.key, 'rightin'); const swept = D.require('analysis/swept-path'); const over = J.overCorner(m, swept.drive(right.way, [{ base: 2.7, front: 1, rear: 1, width: 1.8, hitch: 0 }]), 0); assert.ok(over < 0.03, `${over}`);
    const eight = [8, 12, 10, 14, 9, 13, 11, 15]; const { got } = ring(MAIN, CROSS, { radius: (/** @type {number} */ i, /** @type {number} */ k) => eight[2 * i + k] }); assert.deepEqual(got.mouths.flatMap((/** @type {any} */ y) => y.corners.map((/** @type {any} */ c) => c.radius)), eight); const turns = got.mouths.map((/** @type {any} */ y) => (y.angle + 2 * Math.PI) % (2 * Math.PI)); assert.deepEqual(turns.slice().sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), turns, 'numbered round the ring');
    return 'ok';
  }, 60000);

  test('junction: a traffic island keeps its distance to the through road, the connecting road is wider past it and goes back at its own heights, and the island stands on the surface (P-2220)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const swept = D.require('analysis/swept-path'); const island = { width: 2, length: 12, gap: 2, lane: null, taper: 15 }; const x = /** @type {any} */ (made(MAIN, SIDE, { island })); const [m] = x.got.mouths; const w = m.columns + 1;
    // The road is 6 m wide: 4 m to each side past the island, whose ends lie 5.5 and 17.5 m from the line it opens on, and 3 m again after 15 m more.
    assert.deepEqual([m.arm.half, m.arm.own, Math.round(m.end * 100) / 100, Math.round((m.island.from - 1) * 1000) / 1000, Math.round((m.island.to + 1) * 1000) / 1000], [4, 3, 32.5, 5.5, 17.5]); const rows = []; for (let i = 0; i < m.surface.points.length; i += w) rows.push(m.surface.points.slice(i, i + w));
    const beyond = rows.filter((r) => r.every((/** @type {number[]} */ p) => near(p[1], r[0][1], 1e-6)) && r[0][1] > 15.52); assert.ok(beyond.length > 8); for (const r of beyond) { const half = r[0][1] <= 17.5 ? 4 : 4 - (r[0][1] - 17.5) / 15; for (const p of r) assert.ok(near(p[2], 11 + 0.015 * p[1] - 0.025 * Math.abs(p[0] - 100), 1e-5), p.join(' ')); assert.ok(near(Math.abs(r[0][0] - 100), half, 1e-5) && near(Math.abs(r[w - 1][0] - 100), half, 1e-5), `${r[0]} ${half}`); }
    assert.ok(near(m.end, rows[rows.length - 1][0][1], 1e-6)); assert.ok(J.sizeOf(m.surface).slope < 0.12); assert.ok(m.below(0.2, 1.5).points.every((/** @type {number[]} */ p, /** @type {number} */ i) => p[2] < m.surface.points[i][2])); for (const k of [0, 1]) assert.ok(J.kerbOf(m, k, 0.12, 0.12).length > 6 * Math.PI + 16.9);
    const stands = J.islandOf(m, 0.12, 0.12); const whole = (/** @type {number} */ r) => 10 * 2 * r + Math.PI * r * r; const area = (/** @type {any} */ s) => J.sizeOf(s).area; assert.equal(stands.kerbs.length, 2); assert.ok(near(area(stands.fill), whole(0.88), 0.05), `${area(stands.fill)}`); assert.ok(near(area(stands.kerbs[0].surface) + area(stands.kerbs[1].surface), whole(1) - whole(0.88), 0.02)); assert.ok(near(stands.kerbs[0].length, 10 + Math.PI * 0.94, 0.02));
    for (const s of [stands.fill, stands.kerbs[0].surface, stands.kerbs[1].surface]) for (const p of s.points) { assert.ok(near(p[2], J.heightIn(m.surface, p) + 0.12, 1e-5)); assert.ok(p[1] > 5.499 && p[1] < 17.501 && Math.abs(p[0] - 100) < 1.0001); }
    // A car drives in its own lane past it and round its end; one that drives in the middle of the road goes over it.
    const car = [{ base: 2.7, front: 0.9, rear: 1, width: 1.8, hitch: 0 }]; for (const turn of J.turnsOf(x.m, m, 3.5)) { const over = J.overTraffic(m, swept.drive(turn.way, car), 0); assert.ok(over < 0.03, `${turn.key} ${over}`); } const straight = Array.from({ length: 60 }, (_v, i) => [100, 60 - i]); assert.ok(near(J.overTraffic(m, swept.drive(straight, car), 0), 1, 1e-3), `${J.overTraffic(m, swept.drive(straight, car), 0)}`); assert.equal(J.overTraffic(/** @type {any} */ (made(MAIN, SIDE)).got.mouths[0], swept.drive(straight, car), 0), 0);
    // A width of its own beside the island, a skewed road, and one too short for it.
    assert.equal(/** @type {any} */ (made(MAIN, SIDE, { island: Object.assign({}, island, { lane: 4.5 }) })).got.mouths[0].arm.half, 5.5); const skew = /** @type {any} */ (made(MAIN, def('Side', [100, 0], 70, 80, 11, 0.02), { island })).got.mouths[0]; assert.ok(near(Math.min(...J.islandOf(skew, 0, 0).fill.points.map((/** @type {number[]} */ p) => p[1])), 5.5, 0.02));
    let error = /** @type {any} */ (null); try { made(MAIN, def('Side', [100, 0], 90, 30, 11, 0.015), { island }); } catch (e) { error = e; } assert.equal(error && error.key, 'short');
    const { got } = ring(MAIN, CROSS, { island: Object.assign({}, island, { length: 10, gap: 1 }) }); for (const y of got.mouths) { const far = J.islandOf(y, 0.12, 0.12).fill.points.map((/** @type {number[]} */ p) => Math.hypot(p[0] - 100, p[1])); assert.ok(near(Math.min(...far), 17.12, 0.01) && near(Math.max(...far), 26.88, 0.01), `${Math.min(...far)}`); } for (const way of J.roundsOf(got)) { const steps = swept.drive(way.way, car); for (const y of got.mouths) assert.ok(J.overTraffic(y, steps, 0) < 0.03, way.key); }
    // In the file's own words: a part of its own in each mouth, with two kerbs and what is between them.
    const W = D.require('ai/write-tools'); const cs = W.create('island'); for (const d of [MAIN, CROSS]) W.call(cs, 'create_alignment', Object.assign({ description: null }, d, { horizontal: d.horizontal.map((g) => Object.assign({ start_radius: null, end_radius: null }, g)), vertical: d.vertical.map((g) => Object.assign({ end_gradient: null }, g)) }));
    const four = /** @type {any} */ (made(MAIN, CROSS, { island })); write(W, cs, plan(four, ['new-1', 'new-2'], [])); const parts = cs.ops.filter((/** @type {any} */ op) => op.tool === 'create_spatial' && op.predefined_type === 'TRAFFICISLAND'); assert.equal(parts.length, 2); for (const p of parts) assert.deepEqual(cs.ops.filter((/** @type {any} */ op) => op.tool === 'create_surface_layer' && op.storey === p.ref).map((/** @type {any} */ op) => [op.ifc_class, op.thickness]), [['IfcKerb', 0.15], ['IfcKerb', 0.15], ['IfcEarthworksFill', 0.15]]);
    assert.deepEqual(cs.ops.filter((/** @type {any} */ op) => op.tool === 'set_properties').map((/** @type {any} */ op) => [op.pset, op.ids.length, op.properties.Upstand]), [['Pset_KerbCommon', 4, 0.12], ['Pset_KerbCommon', 4, 0.15]]);
    return 'ok';
  }, 60000);

  test('junction: the slope of the layers\' sides is read from the road, in the file and of the steps, and VGU\'s gradient near a junction and outer radius are reckoned (P-2220)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const redraw = D.require('data/road-redraw'); const body = (/** @type {number} */ side, /** @type {any} */ more = {}) => D.require('data/road-body').layersOf(Object.assign({ width: 7, layers: { wearing: 0.05, base: 0.15, subbase: 0.4 }, fall: 0.025, way: 'both', side }, more));
    for (const y of body(2)) { const got = redraw.slopesOf(y.outline); assert.ok(near(got.left, 2, 0.002) && near(got.right, 2, 0.002), JSON.stringify(got)); } const uneven = redraw.slopesOf(body(0, { way: 'right', out: 1.5 })[2].outline); assert.ok(near(uneven.left, 0, 1e-9) && near(uneven.right, 1.5, 0.002), JSON.stringify(uneven));
    const op = (/** @type {any} */ y, /** @type {number} */ i) => ({ tool: 'create_element', ref: 'new-' + (i + 2), ifc_class: 'IfcCourse', shape: { outline: y.outline, alignment: { id: 'new-1', from: null, to: 60, offset_lateral: null, offset_vertical: null } } }); const ops = body(2).map(op);
    const sides = (/** @type {any[]} */ list, /** @type {any[]} */ swept, /** @type {number} */ d) => { const got = redraw.sidesAt(redraw.layersAlong(list, ['new-1', 'Main'], swept), d); return got && [Math.round(got.left * 100) / 100, Math.round(got.right * 100) / 100]; };
    assert.deepEqual([sides(ops, [], 30), sides(ops, [], 90), sides(ops.concat([{ tool: 'delete_elements', ids: ['new-2', 'new-3', 'new-4'] }]), [], 30)], [[2, 2], null, null]); const file = body(3).map((/** @type {any} */ y, /** @type {number} */ i) => ({ id: i, guid: 'g' + i, cls: 'IfcCourse', off: [0, 0], sections: [0, 100].map((at) => ({ at, points: y.outline })) }));
    assert.deepEqual(sides([], file, 90), [3, 3]); assert.deepEqual(sides([{ tool: 'edit_sections', id: 'g2', sections: [0, 100].map((distance) => ({ distance, outline: body(1)[2].outline })) }], file, 90), [1, 1], 'the thickest layer, as the steps leave it');
    const line = lineOf(Object.assign({}, MAIN, { vertical: [{ type: 'gradient', length: 150, start_gradient: 0.01 }, { type: 'gradient', length: null, start_gradient: 0.04 }] })); const near70 = J.approachOf(line, 100, 70); assert.ok(near(near70.steepest, 0.04, 1e-9) && near70.within === 150 && near70.seen === 100, JSON.stringify(near70)); assert.equal(J.approachOf(line, 100, 60), null); assert.deepEqual([80, 90, 110].map((v) => J.approachOf(line, 100, v).within), [300, 500, 500]);
    assert.ok(near(J.outerFor('Lps', 10), 17.7, 1e-9) && near(J.outerFor('Lps', 30), 34.6, 1e-9) && near(J.outerFor('Lps', 12), 19.02, 1e-9), `${J.outerFor('Lps', 12)}`); assert.deepEqual([J.outerFor('P', 10), J.outerFor('Lps', 9), J.outerFor('Lps', 31)], [null, null, null]);
    return 'ok';
  }, 60000);

  test('junction: the resting length of the road that comes in, over the mouth and on along its line, against the tables of VGU (P-2314)', async (assert) => {
    await ready(); const J = D.require('data/junction'); const { rest, restRound } = J.RULES; assert.deepEqual([rest.id, restRound.id, rest.kinds.A1.length, restRound.length], ['K236413', 'K236602', 25, 35]);
    const of = (/** @type {number} */ z, /** @type {number} */ g, kind = 'A1', length = 80) => J.restOf(/** @type {any} */ (made(MAIN, def('Side', [100, 0], 90, length, z, g))).got.mouths[0], rest.kinds[kind], 0.025);
    // Out from the main road's edge, which lies 3.5 m out and 2.5 % lower than its middle, to 28.5 m along the line.
    const edge = 11 - 0.0875; const flat = of(10.9, 0); assert.equal(flat.state, 'ok', JSON.stringify(flat)); const mild = of(11, 0.015); assert.ok(near(mild.height, 11 + 0.015 * 28.5 - edge, 0.001) && mild.slope > 0.025 && mild.slope < 0.035, JSON.stringify(mild)); assert.equal(mild.state, 'ask');
    const steep = of(11, 0.06); assert.ok(steep.state === 'over' && near(steep.height, 11 + 0.06 * 28.5 - edge, 0.001) && steep.bend > rest.bend.most, JSON.stringify(steep)); assert.deepEqual([of(11, 0.015, 'A2').state, of(11, 0.06, 'A2').state, of(11, 0.03, 'A5').state], ['ok', 'over', 'ok']); assert.ok(mild.bend < rest.bend.most && near(of(11, 0.01, 'A1', 20).seen, 16.5, 0.01));
    // A roundabout: 35 m, and with approval down to 25 where the road is steeper farther out.
    const round = (/** @type {number} */ g) => ring(def('Main', [0, 0], 0, 200, 10, 0), Object.assign(def('Side', [100, -100], 90, 200, 10, 0), { vertical: [{ type: 'gradient', length: 144, start_gradient: 0 }, { type: 'gradient', length: null, start_gradient: g }] })).got.mouths.map((/** @type {any} */ m) => J.restOf(m, restRound)); assert.ok(round(0).every((/** @type {any} */ x) => x.state === 'ok' && x.length === 35 && x.bend === null), JSON.stringify(round(0)));
    const short = round(0.06).filter((/** @type {any} */ x) => x.state !== 'ok'); assert.ok(short.length === 1 && short[0].state === 'ask' && short[0].length >= 25 && short[0].length < 35, JSON.stringify(short));
    return 'ok';
  }, 60000);

  test('junction: a roundabout with four arms, its ring, island and mouths that keep apart, and what it refuses', async (assert) => {
    await ready(); const J = D.require('data/junction'); const { got } = ring(MAIN, CROSS); assert.deepEqual([got.mouths.length, got.inner, got.outer, got.middle], [4, 10, 16, 13]);
    const turns = got.mouths.map((/** @type {any} */ m, /** @type {number} */ i) => { const next = got.mouths[(i + 1) % 4]; return ((next.from - m.to) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); }); assert.ok(turns.every((/** @type {number} */ v) => v > 0 && v < Math.PI / 2), turns.join(' '));
    for (const m of got.mouths) { const rim = m.surface.points.filter((/** @type {number[]} */ p) => near(Math.hypot(p[0] - 100, p[1]), 16, 1e-3)); assert.ok(rim.length > 5); for (const p of rim) assert.ok(near(p[2], got.z - 0.025 * 3, 0.002), 'the ring falls outwards'); }
    const key = (/** @type {() => any} */ f) => { try { f(); } catch (e) { return /** @type {any} */ (e).key; } return ''; };
    assert.equal(key(() => ring(def('Main', [0, 0], 0, 105, 10, 0), SIDE)), 'few'); assert.equal(J.roundsOf(got).length > 0, true);
    return 'ok';
  }, 60000);

  test('junction: the steps in IFC\'s own words, each checked by the write tools, and what lies along the lines cut where the junction is', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const writing = D.require('data/junction-steps'); const start = () => { const cs = w.create('junction'); for (const d of [MAIN, CROSS]) assert.ok(w.call(cs, 'create_alignment', Object.assign({ description: null }, d, { horizontal: d.horizontal.map((g) => Object.assign({ start_radius: null, end_radius: null }, g)), vertical: d.vertical.map((g) => Object.assign({ end_gradient: null }, g)) })).ok); return cs; };
    const swept = (/** @type {any} */ cs, /** @type {string} */ cls, /** @type {string} */ line, /** @type {number} */ left) => w.call(cs, 'create_element', { storey: 'Plan 1', ifc_class: cls, predefined_type: null, type: null, name: cls, at: null, z: null, rotation: null, stair: null, part_of: null, host: null, shape: { profile: 'rectangle', x: 0.2, y: 0.3, radius: null, outline: null, depth: null, along: null, alignment: { id: line, from: null, to: null, offset_lateral: left, offset_vertical: null, follow: 'profile' } } }).ref;
    let cs = start(); const [course, kerb, across] = [swept(cs, 'IfcCourse', 'new-1', 0), swept(cs, 'IfcKerb', 'new-1', 3.6), swept(cs, 'IfcCourse', 'new-2', 0)]; assert.equal(across, 'new-5');
    const x = /** @type {any} */ (made(MAIN, CROSS)); const runs = writing.runsOf(cs.ops, []); assert.deepEqual(runs.map((/** @type {any} */ r) => [r.id, r.line, r.kind, r.left]), [['new-3', 'new-1', 'IFCCOURSE', 0], ['new-4', 'new-1', 'IFCKERB', 3.6], ['new-5', 'new-2', 'IFCCOURSE', 0]]);
    write(w, cs, plan(x, ['new-1', 'new-2'], runs)); const of = (/** @type {string} */ tool) => cs.ops.filter((/** @type {any} */ op) => op.tool === tool);
    assert.deepEqual(of('create_spatial').map((/** @type {any} */ op) => [op.ifc_class, op.predefined_type]), [['IfcRoad', null], ['IfcRoadPart', 'INTERSECTION']]); assert.equal(of('create_surface_layer').length, 2 * (2 + 2), 'two courses and two kerbs in each mouth'); assert.equal(of('create_pavement').length, 2);
    assert.deepEqual(of('mark_junction')[0].lines, [{ alignment: 'new-1', distance: 100 }, { alignment: 'new-2', distance: 70 }]);
    // The main road goes through; its kerb on the left is cut at the mouth there, and the side road's course in the middle.
    const cuts = of('split_along'); assert.deepEqual(cuts.map((/** @type {any} */ op) => op.id).sort(), [kerb, across].sort()); assert.ok(!cuts.some((/** @type {any} */ op) => op.id === course)); const gone = of('delete_elements'); assert.deepEqual(gone.map((/** @type {any} */ op) => op.ids), cuts.map((/** @type {any} */ op) => [op.refs[0]]), 'the part between the cuts goes');
    for (const op of cs.ops) assert.ok(!/undefined|\{\w+\}|ai\.change/.test(w.describe(op)), w.describe(op));
    // A roundabout takes both roads, and its circle is a line of its own.
    cs = start(); swept(cs, 'IfcCourse', 'new-1', 0); swept(cs, 'IfcCourse', 'new-2', 0); const r = ring(MAIN, CROSS); write(w, cs, plan(r, ['new-1', 'new-2'], writing.runsOf(cs.ops, [])));
    assert.deepEqual(of('create_spatial').map((/** @type {any} */ op) => op.predefined_type), [null, 'ROUNDABOUT', 'CENTRALISLAND']); assert.equal(of('split_along').length, 2); const circle = of('create_alignment')[2]; assert.ok(near(circle.horizontal[0].length, 2 * Math.PI * 13, 1e-3)); assert.equal(of('create_element').filter((/** @type {any} */ op) => op.shape && op.shape.alignment.id === circle.ref && op.ifc_class === 'IfcKerb').length, 5, 'one round the island and one between each pair of mouths');
    return 'ok';
  }, 60000);

  test('core 1.117.0: a layer under a surface of triangles and a junction\'s mark as steps, their refs, what is refused and in whose words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const { t } = D.require('ui/i18n'); const { wordsOf } = D.require('ai/core-words'); const cs = w.create('surface'); const surface = { points: [[0, 0, 1], [4, 0, 1.1], [4, 3, 1.1], [0, 3, 1]], triangles: [[0, 1, 2], [0, 2, 3]] };
    const layer = (/** @type {any} */ more) => w.call(cs, 'create_surface_layer', Object.assign({ storey: null, ifc_class: 'IfcCourse', predefined_type: 'PAVEMENT', object_type: null, name: 'Slitlager', surface, thickness: 0.05, length: null, description: null }, more)); assert.equal(layer({}).ref, 'new-1');
    const other = { points: surface.points.concat([[2, 1, 5]]), triangles: [[0, 1, 2], [0, 1, 4]] };
    for (const [more, words] of /** @type {[any, string][]} */ ([[{ thickness: 0 }, 'thickness'], [{ name: ' ' }, 'needs a name'], [{ ifc_class: 'IfcPavement' }, 'made of parts'], [{ surface: { points: surface.points, triangles: [[0, 1, 1]] } }, 'no area'], [{ surface: { points: surface.points, triangles: [[0, 1, 9]] } }, 'indices'], [{ surface: other }, 'folds back'], [{ underside: [[0, 0, 0.9]] }, 'as many points'], [{ underside: surface.points }, 'must lie below'], [{ underside: surface.points.map((p) => p.slice(0, 2)) }, 'must be [x, y, z]']])) { const error = String(layer(more).error); assert.ok(error.includes(words), `${words}: ${error}`); if (words === 'folds back') assert.ok(!wordsOf(error).includes('folds'), wordsOf(error)); }
    const under = surface.points.map(([x, y, z]) => [x, y, z - 0.05]); const probe = w.create('underside'); assert.ok(w.call(probe, 'create_surface_layer', { storey: null, ifc_class: 'IfcCourse', predefined_type: 'PAVEMENT', object_type: null, name: 'Slitlager', surface, underside: under, thickness: 0.05, length: null, description: null }).ok); assert.deepEqual(probe.ops[0].underside, under);
    assert.equal(wordsOf('underside must have as many points as the surface: 4, not 3'), t('core.err.underside.count', { n: '4', given: '3' })); for (const said of ['the underside must lie below the surface: its point (0, 4, 0) belongs to (0, 4, 0)', 'the underside must lie below the surface, and it does not at (1, 0, 1.9)', 'the underside must lie below the surface: its point 0 does not']) assert.equal(wordsOf(said), t('core.err.underside.above'));
    assert.ok(w.call(cs, 'create_alignment', { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }], start_height: 0, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: 0 }).ok); assert.ok(w.call(cs, 'create_spatial', { ifc_class: 'IfcRoadPart', parent: null, name: 'Korset', long_name: null, description: null, object_type: null, predefined_type: 'INTERSECTION', usage_type: 'REGION', at: null, elevation: null, rotation: null }).ok);
    const mark = (/** @type {any} */ a) => w.call(cs, 'mark_junction', a); const good = mark({ part: 'new-3', lines: [{ alignment: 'new-2', distance: 20 }] }); assert.ok(good.ok, good.error || ''); assert.equal(good.ref, undefined); assert.ok(w.describe(cs.ops[3]).includes('new-2 20 m'));
    for (const [a, words] of /** @type {[any, string][]} */ ([[{ part: null, lines: [] }, 'part is required'], [{ part: 'new-1', lines: [] }, 'part must name'], [{ part: 'new-3', lines: [{ alignment: 'new-2', distance: -1 }] }, 'needs distance'], [{ part: 'new-3', lines: [{ alignment: 'new-2', distance: 1 }, { alignment: 'new-2', distance: 2 }] }, 'given twice']])) { const error = String(mark(a).error); assert.ok(error.includes(words), `${words}: ${error}`); }
    // Without the first step the refs of the rest move, those of the lines too; and a ref made elsewhere is counted from here.
    assert.deepEqual(w.without(cs.ops, 0).ops[2].lines, [{ alignment: 'new-1', distance: 20 }]); assert.deepEqual(w.rebase({ part: 'new-2', lines: [{ alignment: 'new-1', distance: 0 }] }, 3), { part: 'new-5', lines: [{ alignment: 'new-4', distance: 0 }] });
    assert.equal(wordsOf("the distance 90 m is not on the alignment 'Väg 1', which is 60 m long"), t('core.err.junction.distance', { at: '90', line: "'Väg 1'", length: '60' }));
    return 'ok';
  }, 60000);

  test('junction: a road marking that reaches out of the junction is cut there and stays on the road, a symbol goes whole with its middle, and both are said before anything is made (P-2611, P-2614)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const writing = D.require('data/junction-steps'); const x = made(MAIN, SIDE); assert.ok(x); if (!x) return 'no';
    const o = { lines: [{ ref: 'new-1', names: ['new-1'], line: x.m, at: x.at.main, width: 7 }, { ref: 'new-2', names: ['new-2'], line: x.s, at: x.at.side, width: 6 }] };
    const strip = (/** @type {number} */ from, /** @type {number} */ to, at = 100) => [[[at, from, 11], [at + 0.1, from, 11], [at + 0.1, to, 11], [at, to, 11]]];
    const feature = (/** @type {number} */ id, /** @type {string} */ name, /** @type {any} */ faces, on = 71, kind = 'LINEMARKING') => ({ id, on, guid: 'g' + id, name, kind, length: null, faces });
    const things = [{ pavements: [{ id: 7, courses: [71, 72] }], features: [feature(1, 'Mitt', strip(1, 20)), feature(2, 'Lång', strip(1, 78)), feature(3, 'Inne', strip(1, 6)), feature(4, 'Annan', strip(1, 20), 99), feature(5, 'Oläst', null), feature(6, 'Pil', strip(1, 20), 71, 'SYMBOLMARKING'), feature(7, 'Pil bortom', strip(8, 78), 71, 'SYMBOLMARKING'), feature(8, 'Bortom', strip(30, 44))] }];
    const runs = [{ id: 7, line: 'new-2', from: 0, to: 80, kind: 'IFCPAVEMENT', left: 0 }]; const end = writing.stretchesOf(x.got, o)[0].to; assert.ok(end > 10.5 && end < 20, String(end));
    const met = (/** @type {any[]} */ ops, /** @type {any[]} */ list = runs) => writing.crossedOf(x.got, o, list, writing.marksOf(ops, things)).map((/** @type {any} */ y) => [y.id, y.name, y.whole]);
    const long = ['2', 'Lång', false]; const arrow = ['6', 'Pil', true]; assert.deepEqual(met([]), [['1', 'Mitt', false], long, arrow], 'on a course of the pavement cut, also the one whose middle is outside; one all inside or all outside is not cut, and a symbol whose middle is outside stays');
    // The steps not approved yet: one drawn on a course, one taken away, one drawn anew, and a pavement cut before.
    assert.deepEqual(met([{ tool: 'create_surface_feature', ref: 'new-9', name: 'Ny', kind: 'SYMBOLMARKING', element: 72, faces: strip(2, 20) }, { tool: 'delete_elements', ids: [1] }]), [long, arrow, ['new-9', 'Ny', true]]);
    assert.deepEqual(met([{ tool: 'edit_surface_feature', id: 1, faces: strip(1, 9) }]), [long, arrow]);
    assert.deepEqual(met([{ tool: 'split_along', id: 7, at: [8], refs: ['new-9'] }], [{ id: 7, line: 'new-2', from: 0, to: 8, kind: 'IFCPAVEMENT', left: 0 }, { id: 'new-9', line: 'new-2', from: 8, to: 80, kind: 'IFCPAVEMENT', left: 0 }]), [['1', 'Mitt', false], long, arrow]);
    const form = D.require('ui/bearbeta/junction-form'); let asked = 0; const state = form.STATE();
    const f = form.create({ state, main: { ref: 'new-1', names: ['new-1'], name: 'Main', line: x.m }, side: { ref: 'new-2', names: ['new-2'], name: 'Side', line: x.s }, near: null, names: [], roads: [], materials: [], ground: async () => () => 10, runs: async () => runs, marks: async () => { asked++; return writing.marksOf([], things); } });
    document.body.append(f.node); const told = (what = 'marks') => f.node.querySelector(`[data-junction-${what}]`);
    try {
      await f.draw(); assert.ok(told(), 'said in the dialog'); assert.equal(told().textContent, t('junction.fact.marks', { n: 2, names: 'Mitt, Lång' })); assert.ok(!told().classList.contains('dm-warn'), 'nothing is lost on the road'); assert.ok(told('symbols').classList.contains('dm-warn')); assert.equal(told('symbols').textContent, t('junction.fact.symbols', { n: 1, names: 'Pil' }));
      await f.draw(); assert.equal(asked, 1, 'read once');
      state.cut = false; await f.draw(); assert.deepEqual([told(), told('symbols')], [null, null], 'nothing is cut, so nothing goes'); state.cut = true;
      for (const key of ['marks', 'symbols']) { const [one, two] = [1, 2].map((n) => t('junction.fact.' + key, { n, names: 'A' })); assert.ok(one !== two && !/[{}]|junction\./.test(one + two), one + two); }
    } finally { f.state.turn++; f.node.remove(); }
    return 'ok';
  }, 60000);

  test('junction: the dialog says the angle, the slopes, the vehicle and what is not made, and gives the steps', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const form = D.require('ui/bearbeta/junction-form'); const [m, s] = [lineOf(MAIN), lineOf(SIDE)]; const state = form.STATE();
    const f = form.create({ state, main: { ref: 'new-1', names: ['new-1'], name: 'Main', line: m }, side: { ref: 'new-2', names: ['new-2'], name: 'Side', line: s }, near: null, names: ['Korsning 1'], roads: [], materials: [], ground: async () => () => 10, runs: async () => [{ id: 7, line: 'new-2', from: 0, to: 80, kind: 'IFCCOURSE', left: 0 }] });
    document.body.append(f.node); const vehicles = D.require('data/design-vehicles'); const was = vehicles.last(); vehicles.keep({ form: 'rigid', name: '', height: '', most: '', values: { base: '6', front: '1', rear: '2', width: '2,5' } });
    try {
      await f.draw(); const q = (/** @type {string} */ x) => f.node.querySelector(x); assert.equal(q('[data-junction-error]').hidden, true, q('[data-junction-error]').textContent); assert.equal(q('[data-junction-angle]').dataset.junctionAngle, 'ok'); for (const key of ['ground', 'vehicle', 'steer', 'cuts', 'area', 'slope']) assert.ok(q(`[data-junction-${key}]`), key);
      assert.equal(f.node.querySelectorAll('[data-junction-not] li').length, 4); assert.ok(q('[data-junction-not]').textContent.includes(t('junction.not.drainage'))); assert.equal(f.node.querySelectorAll('[data-junction-road]').length, 2, 'the roads as they lie'); assert.ok(q('svg [class~="dm-sketch-vehicle"], svg [data-junction-area]')); assert.equal(f.state.name, 'Korsning 2', 'the name that is free');
      const steps = f.result(); assert.ok(steps.some((/** @type {any} */ x) => x.tool === 'mark_junction') && steps.some((/** @type {any} */ x) => x.tool === 'split_along'));
      const pick = async (/** @type {string} */ code) => { const el = q('[data-junction-field="vehicle"]'); el.value = code; el.dispatchEvent(new Event('change', { bubbles: true })); await f.draw(); return q('[data-junction-facts]').textContent; };
      assert.ok((await pick('Los')).includes('TRV 2024:148 2.0')); assert.ok(q('[data-junction-vehicle]')); assert.equal(vehicles.last().standard, 'Los', 'kept for Körspår'); assert.ok((await pick('Lmod')).includes('Lmod') && q('[data-junction-lackvehicle]') && !q('[data-junction-vehicle]'), 'what the source lacks'); await pick('P');
      state.values.radius = '500'; await f.draw(); assert.equal(q('[data-junction-error]').hidden, false); let said = ''; try { f.result(); } catch (e) { said = /** @type {any} */ (e).message; } assert.ok(said.includes('100'), said);
      Object.assign(state, { kind: 'roundabout' }); state.values.radius = '12'; f.fill(); await f.draw(); assert.ok(q('[data-junction-arms]'), 'three arms of a T are enough'); assert.ok(q('[data-junction-field="inner"]'));
    } finally { f.state.turn++; f.node.remove(); vehicles.keep(was); }
    return 'ok';
  }, 60000);

  test('junction: the dialog follows the line\'s events, numbers the corners, reads the layers\' sides and tries VGU\'s figures; its button is off with the reason while nothing can be drawn, and waits for what is reckoned (P-2220, P-2270)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const form = D.require('ui/bearbeta/junction-form'); const [m, s] = [lineOf(MAIN), lineOf(CROSS)]; const state = form.STATE(); const event = (/** @type {string} */ kind, /** @type {string} */ side, /** @type {number} */ value) => ({ kind, distance: 0, side, value, transition: null });
    const vehicles = D.require('data/design-vehicles'); const was = vehicles.last(); const now = vehicles.last(); vehicles.choose(now, 'Lps'); vehicles.keep(now); const saved = /** @type {any[]} */ ([]);
    const events = [event('superelevation', 'BOTH', 0.055), event('width', 'LEFT', 3.5), event('width', 'RIGHT', 4)]; let sides = /** @type {any} */ ({ left: 2, right: 2 });
    const done = form.open({ state, main: { ref: 'new-1', names: ['new-1'], name: 'Main', line: m, draft: { events } }, side: { ref: 'new-2', names: ['new-2'], name: 'Side', line: s, draft: { events: [] } }, near: null, names: [], roads: [], materials: [], body: async () => () => sides, save: (/** @type {any[]} */ steps) => { saved.push(steps); return ''; } });
    const dialog = /** @type {HTMLElement} */ (Array.from(document.querySelectorAll('dialog[open]')).pop()); const q = (/** @type {string} */ x) => /** @type {any} */ (dialog.querySelector(x)); const field = (/** @type {string} */ key) => q(`[data-junction-field="${key}"]`); const text = () => q('[data-junction-facts]').textContent; const go = () => q('[data-junction-save]');
    const set = (/** @type {string} */ key, /** @type {any} */ v) => { const el = field(key); if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; const settled = () => waitFor(() => q('[data-junction-error]').hidden && q('[data-junction-steer]'), 20000, 'the junction reckoned');
    try {
      await settled(); assert.equal(field('mainwidth').value.replace(',', '.'), '7.5', 'as wide as its events say'); assert.ok(!field('mainfall') && field('sidefall') && field('events').checked); assert.ok(q('[data-junction-crossfall]').textContent.includes('Main') && /[-\u2212]5[,.]5/.test(q('[data-junction-crossfall]').textContent), text()); assert.ok(q('[data-junction-width]') && q('[data-junction-sides]').textContent.includes('1:2'), text());
      set('events', false); await wait(0); assert.ok(field('mainfall')); await waitFor(() => !q('[data-junction-crossfall]') && q('[data-junction-steer]'), 20000, 'the fields\' own'); set('events', true); set('split', true); await settled(); assert.deepEqual([dialog.querySelectorAll('[data-junction-field^="corner."]').length, dialog.querySelectorAll('[data-junction-corner]').length], [4, 4]);
      set('corner.2', '500'); await waitFor(() => !q('[data-junction-error]').hidden, 20000, 'a corner too large'); assert.ok(q('[data-junction-error]').textContent.includes(t('junction.corner', { n: 2 }))); assert.equal(go().disabled, true); assert.equal(go().querySelector('button').getAttribute('data-tip'), q('[data-junction-error]').textContent); go().querySelector('button').click(); assert.equal(saved.length, 0);
      set('corner.2', '6'); await waitFor(() => !go().disabled, 20000, 'the button again'); assert.ok(!go().querySelector('button').hasAttribute('data-tip')); set('speed', '60'); await settled(); assert.ok(text().includes('K236410') && text().includes('60')); set('speed', '80'); await settled(); assert.equal(q('[data-junction-approach]').dataset.junctionApproach, 'ok'); assert.ok(text().includes('300'), 'the line is too short for all of it');
      assert.ok(text().includes('K236413') && field('access').value === 'A1'); const rests = q('[data-junction-rest]').textContent; set('access', 'A2'); await waitFor(() => q('[data-junction-rest]') && q('[data-junction-rest]').textContent !== rests && q('[data-junction-steer]'), 20000, 'the resting length of a private road'); set('access', 'A1'); await settled();
      set('islands', true); await waitFor(() => q('[data-junction-refuges]') && q('[data-junction-traffic]'), 20000, 'the islands and what drives over them'); assert.ok(field('islandwidth') && q('[data-junction-lane]').dataset.junctionLane === 'narrow' && text().includes('K236429') && text().includes('K236452') && q('[data-junction-not]').textContent.includes('K236463')); assert.equal(dialog.querySelectorAll('[data-junction-island]').length, 2);
      set('islandlength', '1.9'); await waitFor(() => !q('[data-junction-error]').hidden, 20000, 'an island that is too short'); set('islandlength', '2'); await waitFor(() => q('[data-junction-error]').textContent === t('junction.err.island'), 20000, 'no longer than it is wide'); set('islands', false); await settled(); assert.ok(!q('[data-junction-refuges]') && !field('islandwidth'));
      set('kind', 'roundabout'); await waitFor(() => q('[data-junction-outer]'), 20000, 'the outer radius'); assert.equal(q('[data-junction-outer]').dataset.junctionOuter, 'over', text()); assert.ok(q('[data-junction-norefuge]') && text().includes('K236585') && text().includes('K236602') && !field('access')); set('ring', '8'); await waitFor(() => q('[data-junction-outer]') && q('[data-junction-outer]').dataset.junctionOuter === 'near', 20000, 'near the limit'); set('ring', '9'); await waitFor(() => q('[data-junction-outer]') && q('[data-junction-outer]').dataset.junctionOuter === 'ok', 20000, 'enough'); sides = null;
      // Pressed at once after a change, it waits and draws with the new measure.
      set('layerside', ''); set('radius', '14'); go().querySelector('button').click(); assert.equal(await done, true); assert.equal(saved.length, 1); assert.ok(saved[0].some((/** @type {any} */ x) => x.tool === 'mark_junction'));
    } finally { vehicles.keep(was); const x = Array.from(document.querySelectorAll('dialog[open]')).pop(); if (x) /** @type {any} */ (x.querySelector('.dm-dialog-close button')).click(); }
    return 'ok';
  }, 120000);

  test('junction: Korsning under Väg och spår asks for two lines, and a click chooses the one that comes in and opens the dialog there', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('junctiontool'); const line = (/** @type {any} */ d) => assert.ok(w.call(cs, 'create_alignment', Object.assign({ description: null }, d, { horizontal: d.horizontal.map((/** @type {any} */ g) => Object.assign({ start_radius: null, end_radius: null }, g)), vertical: d.vertical.map((/** @type {any} */ g) => Object.assign({ end_gradient: null }, g)) })).ok);
    const s = /** @type {any} */ ({ tool: 'junction', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span'); const same = (/** @type {number[]} */ p) => p; const given = /** @type {any[]} */ ([]);
    const kit = { s, options: /** @type {any} */ ({ schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [] }), add: () => true, addAll: (/** @type {any[]} */ list) => { given.push(...list); return true; }, storeyArg: () => null, render() {}, toModel: same, fromModel: same, num: none, optionalNumber: none, textField: none };
    const { junction: tool } = D.require('ui/bearbeta/line-tools').create(kit); const form = D.require('ui/bearbeta/junction-form'); const opened = form.open; let asked = /** @type {any} */ (null);
    line(MAIN); assert.ok(tool.fields().some((/** @type {any} */ x) => (x.textContent || '').includes(t('model.edit.junction.two')))); line(SIDE); line(def('Other', [150, 0], 90, 80, 11, 0)); assert.equal(tool.fields().length, 3, 'the two lines and the button');
    try {
      const came = new Promise((resolve) => { form.open = async (/** @type {any} */ o) => { asked = o; resolve(null); return true; }; }); tool.place([149, 20]); await came;
      assert.deepEqual([asked.main.name, asked.side.name, asked.near.slice(0, 2)], ['Main', 'Other', [149, 20]]); assert.equal(asked.save([{ tool: 'mark_junction', args: {} }]), ''); assert.equal(given.length, 1);
    } finally { form.open = opened; }
    return 'ok';
  }, 60000);

  test('core 1.117.0 with Python: a T in the file with its part, its pavement and its marks, and undone', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const { text } = D.require('tests/fixtures/pavement-fixture'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools'); const step = D.require('data/ifc-step');
    const ds = await D.require('io/import').run(new File([text], 'vag.ifc'), { format: 'model' }, null, 'Väg med korsning'); let turn = 0;
    const read = async (/** @type {string} */ what) => { const { bytes } = await D.require('data/model').original(ds.id); return step.details(what, `junction:${ds.id}:${turn}`, async () => bytes); };
    const count = async (/** @type {string} */ sql) => { const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    try {
      const main = (await read('alignments')).alignments[0]; const J = D.require('data/junction'); const side = def('Side', [30, 0], 90, 80, 0, 0); const m = D.require('data/alignment').lineOf(main); const s = lineOf(side); const at = J.crossing(m, s);
      const got = Object.assign(J.junctionOf({ main: m, side: s, at, mainWidth: 7, sideWidth: 6, mainFall: 0.025, sideFall: 0.025, radius: 8 }), { kind: 'junction' });
      const cs = w.create('korsning'); assert.ok(w.call(cs, 'create_alignment', Object.assign({ description: null }, side, { horizontal: [{ type: 'line', length: 80, start_radius: null, end_radius: null }], vertical: [{ type: 'gradient', length: null, start_gradient: 0, end_gradient: null }] })).ok);
      write(w, cs, plan({ got, m, s, at }, [30, 'new-1'], null)); await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); turn++;
      assert.ok(/IFCROADPART\([^;]*'Korset'[^;]*INTERSECTION/.test(new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes))); assert.equal((await count("select id from data where typ = 'IfcPavement'")).length, 2);
      const volume = Number((await count("select sum(varde) from _quantities where namn = 'GrossVolume' and id in (select id from data where typ = 'IfcCourse' and namn like 'Mynning%')"))[0][0]); assert.ok(near(volume, J.sizeOf(got.mouths[0].surface).area * 0.2, 0.01), `${volume}`);
      const lines = (await read('alignments')).alignments; assert.deepEqual(lines.map((/** @type {any} */ a) => a.junctions.map((/** @type {any} */ j) => j.name)), [['Korset'], ['Korset']]); const own = lines.find((/** @type {any} */ a) => a.id === 30); assert.ok(near(own.junctions[0].at, 30)); assert.equal(own.referents.length, main.referents.length, 'the mark is no station');
      const all = (await read('sweptall')); assert.deepEqual(all.map((/** @type {any} */ x) => [x.kind, x.line, Math.round(x.to - x.from)]), [['IFCPAVEMENT', 30, 100]], 'the courses of a pavement as the pavement');
      await recipes.undo(ds.id); turn++; assert.equal((await count("select id from data where typ = 'IfcPavement'")).length, 1); assert.deepEqual((await read('alignments')).alignments.map((/** @type {any} */ a) => a.junctions.length), [0]);
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 400000);

  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime()); const SKIP = 'skipped: Python components not cached (open the page with ?python=1)';
  /**
   * A junction from the dialog through Förhandsvisa and Godkänn into the file, in the whole app. @param {any} assert
   * @param {{name: string, text?: string, before?: (id: string) => Promise<void>, fill: (d: {set: (key: string, v: any) => Promise<void>, dq: (sel: string) => any, told: (what: string) => Promise<any>}) => Promise<void>, seen?: (panel: any) => void, after: (got: {file: string, bytes: Uint8Array, text: string, id: string, steps: number, rows: (sql: string) => Promise<any[]>}) => Promise<void>}} o
   */
  async function through(assert, o) {
    await ready(); const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); const made = /** @type {string[]} */ ([]);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const dq = (/** @type {string} */ sel) => /** @type {any} */ (document.querySelector('dialog[open] ' + sel)); const press = (/** @type {any} */ x) => (x.querySelector('button') || x).click(); const vehicles = D.require('data/design-vehicles'); const was = vehicles.last(); let app = /** @type {any} */ (null);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); app = shell; const text = o.text || await D.require('tests/fixtures/junction-fixture').text(0); const now = vehicles.last(); vehicles.choose(now, 'P'); vehicles.keep(now);
      const ds = await D.require('io/import').run(new File([text], 'korsning.ifc'), { format: 'model' }, null, o.name); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); if (o.before) await o.before(ds.id);
      shell.store.set({ selectedId: ds.id }); shell.activate('rita'); await waitFor(() => q('.dm-model-host:not(.dm-model-plan)') && q('.dm-model-host:not(.dm-model-plan)')._dmModel, 60000, 'the model');
      const menu = await waitFor(() => { const m = q('[data-model-tools-group="build"]'); const it = m && m.items().flatMap((/** @type {any} */ x) => [x].concat(x.items || [])).find((/** @type {any} */ x) => x.id === 'junction'); return it && it.onSelect && it; }, 60000, 'Korsning in the menu'); menu.onSelect();
      const go = await waitFor(() => { const x = q('[data-model-tools-build="junction.go"]'); return x && !x.disabled && x; }, 60000, 'the tool'); press(go); await waitFor(() => dq('[data-junction-form]'), 60000, 'the dialog');
      const told = (/** @type {string} */ what) => waitFor(() => dq('[data-junction-cuts]') && !dq('[data-junction-save]').disabled && dq(what), 60000, `the dialog says ${what}: ` + ((dq('[data-junction-error]') || {}).textContent || '')); await told('[data-junction-cuts]');
      const set = async (/** @type {string} */ key, /** @type {any} */ v) => { const el = await waitFor(() => dq(`[data-junction-field="${key}"]`), 5000, key); if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(50); }; await o.fill({ set, dq, told });
      press(dq('[data-junction-save]')); const steps = await waitFor(() => { const e = dq('[data-junction-error]'); if (e && !e.hidden) throw new Error(e.textContent); return !dq('[data-junction-form]') && root.querySelectorAll('.dm-right [data-ai-changes] li').length; }, 60000, 'the steps');
      const said = () => { const e = q('.dm-right [data-changes-error], .dm-right [data-ai-error]'); if (e) throw new Error(String(e.textContent)); }; press(await waitFor(() => { const x = q('.dm-right [data-ai-preview]'); return x && !x.disabled && x; }, 60000, 'Förhandsvisa'));
      const yes = await waitFor(() => { said(); const x = q('.dm-right [data-ai-approve]'); return x && x.querySelector('button') && !x.querySelector('button').disabled && x; }, 300000, 'the preview'); const found = q('.dm-right [data-ai-findings]'); const report = (q('.dm-right [data-ai-report]') || {}).textContent; console.log(`DATASPATIUM-LOG: junction ${o.name} | ${steps} steps | ${found && found.getAttribute('data-ai-findings')} | ${String(report).slice(0, 600)}`); assert.ok(!found || found.getAttribute('data-ai-findings') === '0', report); if (o.seen) o.seen(q('.dm-right')); press(yes);
      await waitFor(() => { said(); const ok = dq('.dm-dialog-actions dm-button[variant="danger"] button') || dq('.dm-dialog-actions dm-button[variant="primary"] button'); if (ok) ok.click(); return !q('.dm-right [data-ai-changes] li'); }, 300000, 'the approval');
      const bytes = (await D.require('data/model').original(ds.id)).bytes; const { engine } = await D.require('data/datasets').ensureOpen(ds.id);
      await o.after({ file: new TextDecoder().decode(bytes), bytes, text, id: ds.id, steps, rows: async (sql) => { const got = await engine.exec(sql); return got[0] ? got[0].values : []; } }); return `ok; ${steps} steps`;
    } finally { vehicles.keep(was); const open = Array.from(document.querySelectorAll('dialog[open]')).pop(); if (open) press(open.querySelector('.dm-dialog-close'));
      // The app lets go of what it shows a moment after the dataset is gone: waited for here, or it falls in the middle of the next test's typing (P-2316).
      if (app) app.store.set({ selectedId: null });
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
      if (app) await waitFor(() => !app.store.get().datasets.some((/** @type {any} */ d) => made.includes(d.id)) && !q('.dm-model-host'), 20000, 'the app to let go of the model').catch((err) => { console.log('DATASPATIUM-LOG: junction | ' + err.message); });
      root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }
  const volumes = (/** @type {any} */ got, /** @type {string} */ cls, /** @type {string} */ name) => got.rows("select d.namn, q.varde from data d join _quantities q on q.id = d.id and q.namn = 'GrossVolume' where d.typ = '" + cls + "' and d.namn like '" + name + "%'");
  /** An element's own points in the model's coordinates: its list of points and the places it stands in, none of them turned. @param {string} file @param {string} cls @param {RegExp} name */
  function pointsOf(file, cls, name) {
    const line = new Map(Array.from(file.matchAll(/^#(\d+)\s*=\s*(\w+)\(([\s\S]*?)\);\s*$/gm), (m) => [m[1], [m[2], m[3]]])); const refs = (/** @type {string} */ id) => Array.from((line.get(id) || ['', ''])[1].matchAll(/#(\d+)/g), (m) => m[1]); const is = (/** @type {string} */ id) => (line.get(id) || [''])[0];
    const own = Array.from(line).filter(([, [k, a]]) => k === cls && name.test(a)); if (own.length !== 1) throw new Error(`${own.length} ${cls} ${name}`); const down = (/** @type {string} */ id, /** @type {string} */ what) => { for (let list = [id], n = 0; list.length && n < 8; n++) { const got = list.find((x) => is(x) === what); if (got) return got; list = list.flatMap((x) => (is(x) === 'IFCLOCALPLACEMENT' ? [] : refs(x))); } return ''; };
    const at = [0, 0, 0]; for (let p = refs(own[0][0]).find((x) => is(x) === 'IFCLOCALPLACEMENT'); p;) { const [parent, axis] = refs(p).length > 1 ? refs(p) : ['', refs(p)[0]]; const o = refs(axis).find((x) => is(x) === 'IFCCARTESIANPOINT'); /** @type {any} */ (line.get(String(o)))[1].match(/-?[\d.]+(?:E-?\d+)?/gi).forEach((/** @type {string} */ v, /** @type {number} */ k) => { at[k] += Number(v); }); p = parent; }
    const list = /** @type {any} */ (line.get(down(own[0][0], 'IFCCARTESIANPOINTLIST3D')))[1]; return Array.from(list.matchAll(/\((-?[\d.E-]+),(-?[\d.E-]+),(-?[\d.E-]+)\)/g), (/** @type {any} */ m) => [1, 2, 3].map((k) => Number(m[k]) + at[k - 1]));
  }

  test('junction: with Python the crossfall of the line\'s events and a radius for each corner go from the dialog through Godkänn into the file\'s surfaces (P-2220)', async (assert) => {
    if (!(await python())) return SKIP; const { t } = D.require('ui/i18n'); const FALL = (/** @type {number} */ d) => -(-0.025 + 0.08 * (d - 30) / 60);
    return through(assert, { name: 'Skevning',
      before: async (id) => { const w = D.require('ai/write-tools'); const cs = w.create('skevning'); const at = (/** @type {number} */ distance, /** @type {string} */ side, /** @type {number} */ value, /** @type {string|null} */ transition) => ({ distance, side, value, transition, name: null }); const out = w.call(cs, 'set_line_events', { id: 'Storgatan', superelevation: [at(30, 'LEFT', -0.025, null), at(30, 'RIGHT', 0.025, null), at(90, 'LEFT', 0.055, 'LINEAR'), at(90, 'RIGHT', 0.055, 'LINEAR')], width: null, edges: null }); assert.ok(out.ok, out.error || ''); await D.require('data/python-bridge').bridge.start(); await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); },
      fill: async ({ set, dq, told }) => { const said = (await told('[data-junction-crossfall]')).textContent; assert.ok(said.includes('Storgatan') && /[-\u2212]1[,.]5/.test(said), said); assert.ok(!dq('[data-junction-field="mainfall"]')); await set('split', true); await set('corner.1', '8'); await set('corner.2', '14'); await told('[data-junction-sides]'); },
      after: async (got) => {
        // Only the top course begins on the road's edge at its own height: 10 m and 1 % up along the line, and the crossfall out to 3.5 m.
        const name = t('junction.part.mouth') + ', ' + t('model.edit.sweep.layer.wearing'); const points = pointsOf(got.file, 'IFCCOURSE', new RegExp(`'${name.replace(/[^ -~]/g, '[^\']+')}'`, 'i')); const top = points.slice(0, points.length / 2); const edge = top.filter((p) => near(p[1], 3.5, 1e-3)); assert.ok(edge.length > 5, `${points.length} ${JSON.stringify(points[0])}`);
        for (const p of edge) assert.ok(near(p[2], 10 + 0.01 * p[0] - 3.5 * FALL(p[0]), 0.002), `${p} ${FALL(p[0])}`); const reach = [Math.min(...edge.map((p) => p[0])), Math.max(...edge.map((p) => p[0]))]; assert.ok(near(reach[0], 60 - 3 - 8, 0.01) && near(reach[1], 60 + 3 + 14, 0.01), `as wide as the two corners: ${reach}`);
        for (const [way, radius] of [[-1, 8], [1, 14]]) { const c = [60 + way * (3 + radius), 3.5 + radius]; const arc = top.filter((p) => way * (p[0] - 60) > 3.001 && p[1] > 3.6 && near(Math.hypot(p[0] - c[0], p[1] - c[1]), radius, 0.02)); assert.ok(arc.length > 6, `${way} ${radius}: ${arc.length}`); }
        const [[, volume]] = await volumes(got, 'IfcCourse', name); const flat = 6 * 14 + (1 - Math.PI / 4) * (8 ** 2 + 14 ** 2); // The layer's side against the main road leans, and its underside follows the main road's crossfall out there, so it is not quite the area times the thickness.
        assert.ok(near(volume, 0.05 * flat, 0.2), `${volume} ${0.05 * flat}`); },
    });
  }, 900000);

  test('junction: with Python a T over a road with markings: the ones that are cut are told of in the dialog and in the preview, what lies outside the junction stays in the file, and none is left without what it lies on (P-2611, P-2614)', async (assert) => {
    if (!(await python())) return SKIP; const { t } = D.require('ui/i18n');
    // On the wearing course of Lillgatan (#268), whose first 15.5 m the junction takes: dashes from 1 to 20 m, whose middle is in it, a line from 1 to 60 m, whose middle is not, and dashes farther out.
    const dash = (/** @type {number} */ a, /** @type {number} */ b) => [[59.95, a, 10.6], [60.05, a, 10.6], [60.05, b, 10.6], [59.95, b, 10.6]];
    const mark = (/** @type {string} */ name, /** @type {any[]} */ faces) => ({ name, element: 268, kind: 'LINEMARKING', faces, length: null, object_type: null, description: null });
    return through(assert, { name: 'Markeringar',
      before: async (id) => {
        const w = D.require('ai/write-tools'); const cs = w.create('markeringar'); for (const args of [mark('Mittlinje vid korset', [dash(1, 4), dash(9, 12), dash(17, 20)]), mark('Kantlinje', [dash(1, 60)]), mark('Mittlinje bortom', [dash(30, 33), dash(41, 44)])]) { const out = w.call(cs, 'create_surface_feature', args); assert.ok(out.ok, out.error || ''); }
        await D.require('data/python-bridge').bridge.start(); await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
      },
      fill: async ({ told }) => { const said = (await told('[data-junction-marks]')).textContent; assert.ok(said.includes('Mittlinje vid korset') && said.includes('Kantlinje') && !said.includes('Mittlinje bortom'), said); },
      seen: (panel) => { const said = panel.querySelector('[data-ai-marks-cut]'); assert.ok(said, 'told of before Godkänn'); assert.ok(['Mittlinje vid korset', 'Kantlinje'].every((x) => said.textContent.includes(x)) && !said.textContent.includes('bortom'), said.textContent); assert.equal(panel.querySelector('[data-ai-marks-gone]'), null, 'no marking goes whole'); },
      after: async ({ file }) => {
        const has = new Set(Array.from(file.matchAll(/^#(\d+)\s*=/gm), (m) => m[1])); const marks = Array.from(file.matchAll(/^#(\d+)\s*=\s*IFCSURFACEFEATURE\('[^']*',[^,]*,'([^']*)'/gm), (m) => [m[1], m[2]]);
        const rels = Array.from(file.matchAll(/^#\d+\s*=\s*IFCRELADHERESTOELEMENT\([^;]*?,#(\d+),\(([^)]*)\)\);/gm), (m) => [m[1], m[2].match(/\d+/g) || []]);
        assert.deepEqual(marks.map((x) => x[1]).sort(), ['Kantlinje', 'Mittlinje bortom', 'Mittlinje vid korset']); assert.deepEqual(rels.flatMap((x) => Array.from(x[1])).sort(), marks.map((x) => x[0]).sort(), 'every relation has a marking, every marking one relation');
        for (const [on] of rels) assert.ok(has.has(on) && new RegExp(`^#${on}\\s*=\\s*IFCCOURSE\\(`, 'm').test(file), 'and lies on a course that is there');
      } });
  }, 900000);

  test('junction: with Python a T with both superelevation events and a traffic island goes from the dialog into the same file (P-2315)', async (assert) => {
    if (!(await python())) return SKIP; const { t } = D.require('ui/i18n'); const FALL = (/** @type {number} */ d) => -(-0.025 + 0.08 * (d - 30) / 60);
    return through(assert, { name: 'Skevning och trafikö', text: D.require('tests/fixtures/junction-fixture').banked(await D.require('tests/fixtures/junction-fixture').text(0), true),
      fill: async ({ set, told }) => { await told('[data-junction-crossfall]'); await set('islands', true); await set('islandlength', '8'); await set('islandtaper', '10'); await told('[data-junction-refuges]'); },
      after: async (got) => {
        const { file } = got; const count = (/** @type {RegExp} */ re) => (file.match(re) || []).length; assert.deepEqual([count(/=IFCROADPART\([^;]*\.INTERSECTION\./g), count(/=IFCROADPART\([^;]*\.TRAFFICISLAND\./g)], [1, 1]);
        const ascii = (/** @type {string} */ x) => new RegExp(`'${x.replace(/[^ -~]/g, '[^\']+')}'`, 'i'); const topOf = (/** @type {number[][]} */ p) => p.slice(0, p.length / 2); const course = topOf(pointsOf(file, 'IFCCOURSE', ascii(t('junction.part.mouth') + ', ' + t('model.edit.sweep.layer.wearing')))); const edge = course.filter((p) => near(p[1], 3.5, 1e-3));
        assert.ok(edge.length > 5); for (const p of edge) assert.ok(near(p[2], 10 + 0.01 * p[0] - 3.5 * FALL(p[0]), 0.002), `${p} ${FALL(p[0])}`);
        // The island begins 2 m from that edge, is 8 m long and stands 0.12 m over the course; the road is 8 m wide past it.
        const fill = topOf(pointsOf(file, 'IFCEARTHWORKSFILL', ascii(t('junction.part.paving')))); const ys = fill.map((p) => p[1]); assert.ok(near(Math.min(...ys), 5.62, 0.01) && near(Math.max(...ys), 13.38, 0.01), `${Math.min(...ys)} ${Math.max(...ys)}`); const row = course.filter((p) => p[1] > 13.4 && p[1] < 16); assert.ok(row.length > 2 && Math.max(...row.map((p) => Math.abs(p[0] - 60))) > 3.5, JSON.stringify(row.slice(0, 3)));
        const own = await got.rows("select q.varde from data d join _quantities q on q.id = d.id and q.namn = 'CompactedVolume' where d.typ = 'IfcEarthworksFill' and d.namn = '" + t('junction.part.paving') + "'"); assert.ok(own.length === 1 && near(own[0][0], (6 * 1.76 + Math.PI * 0.88 ** 2) * 0.12, 0.02), JSON.stringify(own));
      } });
  }, 900000);

  test('junction: with Python a roundabout with traffic islands goes from the dialog through Förhandsvisa and Godkänn into the file, with its parts, its circle, its layers and its kerbs (P-2270, P-2220)', async (assert) => {
    if (!(await python())) return SKIP; const { t } = D.require('ui/i18n');
    return through(assert, { name: 'Cirkulation',
      fill: async ({ set, told }) => { await set('kind', 'roundabout'); await told('[data-junction-arms]'); await set('inner', '10'); await set('ring', '6'); await set('islands', true); await set('islandlength', '8'); await told('[data-junction-refuges]'); },
      after: async (got) => {
        const { file, text, bytes, id } = got; const count = (/** @type {RegExp} */ re) => (file.match(re) || []).length; const before = (/** @type {RegExp} */ re) => (text.match(re) || []).length; assert.deepEqual([count(/=IFCROADPART\([^;]*\.ROUNDABOUT\./g), count(/=IFCROADPART\([^;]*\.CENTRALISLAND\./g), count(/=IFCROADPART\([^;]*\.TRAFFICISLAND\./g), count(/=IFCALIGNMENT\(/g) - before(/=IFCALIGNMENT\(/g)], [1, 1, 3, 1]);
        const ring = await volumes(got, 'IfcCourse', t('junction.part.ring')); const mouths = await volumes(got, 'IfcCourse', t('junction.part.mouth')); assert.deepEqual([ring.length, mouths.length], [3, 9], JSON.stringify([ring, mouths])); const thick = Object.values(D.require('data/road-body').LAYERS); const whole = 2 * Math.PI * 13 * 6; ring.forEach((/** @type {any[]} */ x) => { assert.ok(thick.some((d) => x[1] > whole * d * 0.999 && x[1] < whole * d * 1.2), `${x[0]}: ${x[1]}`); }); assert.ok(mouths.every((/** @type {any[]} */ x) => x[1] > 0));
        // Each island: 8 m long and 2 m wide with its kerb of 0.12 m, 0.12 m high.
        const own = await got.rows("select d.typ, q.varde from data d join _quantities q on q.id = d.id and q.namn = 'CompactedVolume' where d.typ = 'IfcEarthworksFill' and d.namn = '" + t('junction.part.paving') + "'"); const fill = (6 * 1.76 + Math.PI * 0.88 ** 2) * 0.12; assert.ok(own.length >= 3 && own.every((/** @type {any[]} */ x) => near(x[1], fill, 0.02)), `${JSON.stringify(own)} ${fill}`);
        const lines = (await D.require('data/ifc-step').details('alignments', 'roundabout:' + id, async () => bytes)).alignments; const round = lines.find((/** @type {any} */ a) => D.require('data/alignment').lineOf(a).closed || near(D.require('data/alignment').lineOf(a).length, 2 * Math.PI * 13, 0.01)); assert.ok(round, 'the circle'); assert.equal(lines.filter((/** @type {any} */ a) => a.junctions.length).length, 2, 'both roads are marked');
      } });
  }, 900000);
})();
