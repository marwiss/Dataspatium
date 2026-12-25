// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a point stands along a line (data/line-place, P-1935): the way back from a distance to a point on straights, arcs and transition
 * curves, on both sides and in a line placed and turned in the model; a station that leaps; a point beside the ends; and a hairpin.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => D.ensure(['lines'], () => ({ alignment: D.require('data/alignment'), place: D.require('data/line-place') }));
  /** The parts of a line, each beginning where the one before it ends. @param {any} alignment @param {any[]} parts @param {{x: number, y: number, heading: number}} from */
  const run = (alignment, parts, from) => parts.map((s) => { const g = Object.assign({ k0: 0, k1: 0, centre: null }, s, { x: from.x, y: from.y, direction: from.heading }); from = alignment.inPlan(g, g.length); return g; });
  const near = (/** @type {number} */ a, /** @type {number} */ b, within = 1e-5) => Math.abs(a - b) <= within;

  test('line place: a point beside a line gives back its distance, its side measure and its height on straights, arcs and transition curves (P-1935)', async (assert) => {
    const { alignment, place } = await load(); const turn = 0.7; const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const horizontal = run(alignment, [{ type: 'LINE', length: 100 }, { type: 'CLOTHOID', length: 60, k1: 1 / 200 }, { type: 'CIRCULARARC', length: 150, k0: 1 / 200, k1: 1 / 200 }, { type: 'BLOSSCURVE', length: 60, k0: 1 / 200, k1: -1 / 300 }, { type: 'CIRCULARARC', length: 200, k0: -1 / 300, k1: -1 / 300 }], { x: 10, y: 20, heading: 0.3 });
    // Placed far from the origin and turned; at 250 m the station leaps from 1 250 to 2 000, and it begins at 1 000.
    const line = alignment.lineOf({ horizontal, vertical: [{ type: 'CONSTANTGRADIENT', from: 0, length: 400, height: 5, g0: 0.02, g1: 0.02 }], cant: [], gauge: null, frame: { o: [150000, 6170000, 2], x: [c, s, 0], y: [-s, c, 0], z: [0, 0, 1] }, referents: [{ at: 0, station: 1000, falling: false }, { at: 250, station: 2000, falling: false }] });
    let tried = 0;
    for (let d = 0; d <= line.length; d += 9.5) {
      for (const off of [-40, -3.5, 0, 2.5, 60]) {
        const p = line.at(d); const heading = p.heading + turn; const got = place.placeOf(line, [p.x - Math.sin(heading) * off, p.y + Math.cos(heading) * off, (p.z === null ? 0 : p.z) + 1.5]); const at = `${d} m, ${off} m: ${JSON.stringify(got)}`;
        assert.ok(got && near(got.distance, d) && near(got.offset, off), at); assert.equal(got.side, off > 0 ? 'left' : off < 0 ? 'right' : '', at); assert.equal(got.feet.length, 1, at); tried++;
        if (p.z === null) assert.equal(got.height, null, 'no height past the profile'); else assert.ok(near(got.height, 1.5), at);
        assert.ok(near(got.station, d < 250 ? 1000 + d : 1750 + d), at);
      }
    }
    return `${tried} points`;
  });

  test('line place: beside the ends of a line there is no answer, a station found twice stays two distances, and the nearest of several lines is chosen (P-1935)', async (assert) => {
    const { alignment, place } = await load(); const make = (/** @type {any[]} */ horizontal, /** @type {any[]} */ referents = []) => alignment.lineOf({ horizontal, vertical: [], cant: [], gauge: null, frame: null, referents });
    const line = make(run(alignment, [{ type: 'LINE', length: 100 }], { x: 0, y: 0, heading: 0 }), [{ at: 0, station: 0, falling: false }, { at: 60, station: 40, falling: false }]);
    assert.equal(place.placeOf(line, [-1, 3, 0]), null, 'before it begins'); assert.equal(place.placeOf(line, [100.5, 0, 0]), null, 'after it ends'); assert.ok(place.placeOf(line, [100, 0, 0]) && place.placeOf(line, [0, -2, 0]), 'at the ends themselves');
    const [a, b] = [place.placeOf(line, [50, 1, 0]), place.placeOf(line, [70, 1, 0])]; assert.deepEqual([a.station, b.station, a.distance, b.distance], [50, 50, 50, 70], 'the same station at two places');
    const other = make(run(alignment, [{ type: 'LINE', length: 100 }], { x: 0, y: 10, heading: 0 })); const lines = [{ name: 'A', line }, { name: 'B', line: other }, { name: 'C', line: null }];
    const got = place.nearest(lines, [50, 7, 0]); assert.equal(got.item.name, 'B'); assert.deepEqual([got.place.side, got.place.offset], ['right', -3]); assert.equal(place.nearest(lines, [200, 7, 0]), null, 'beside them all');
    // A corner without an arc: a point outside it stands at the corner.
    const corner = make([...run(alignment, [{ type: 'LINE', length: 50 }], { x: 0, y: 0, heading: 0 }), ...run(alignment, [{ type: 'LINE', length: 50 }], { x: 50, y: 0, heading: Math.PI / 2 })]);
    const out = place.placeOf(corner, [53, -4, 0]); assert.deepEqual([out.distance, out.offset, out.side], [50, -5, 'right']);
    return 'ok';
  });

  test('line place: within a hairpin both places as near as each other are told (P-1935)', async (assert) => {
    const { alignment, place } = await load(); const horizontal = run(alignment, [{ type: 'LINE', length: 100 }, { type: 'CIRCULARARC', length: Math.PI * 10, k0: 0.1, k1: 0.1 }, { type: 'LINE', length: 100 }], { x: 0, y: 0, heading: 0 });
    const line = alignment.lineOf({ horizontal, vertical: [], cant: [], gauge: null, frame: null, referents: [] });
    const mid = place.placeOf(line, [50, 10, 0]); assert.equal(mid.feet.length, 2, JSON.stringify(mid)); assert.ok(near(mid.feet[0].distance, 50) && near(mid.feet[1].distance, 150 + Math.PI * 10) && mid.feet.every((/** @type {any} */ f) => near(f.offset, 10)), JSON.stringify(mid.feet));
    assert.equal(place.placeOf(line, [50, 9, 0]).feet.length, 1, 'nearer to one of them'); assert.equal(mid.height, null, 'a line without a profile has no height');
    return JSON.stringify(mid.feet);
  });
})();
