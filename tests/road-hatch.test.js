// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the area closed to traffic painted by VGU's measures (P-2197, K237725): border, stripes, tips and what cannot be drawn. Made-up areas, nothing is fetched. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ d) => Math.abs(a - b) <= d;
  const area = (/** @type {number[][]} */ r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const straight = { length: 200, at: (/** @type {number} */ d) => ({ x: d, y: 0, z: 0 }) };
  const along = (/** @type {number[]} */ p) => Math.min(200, Math.max(0, p[0]));

  test('road hatch: border, stripes and filled tips by the kind of road, straight and on a bend (P-2197)', async (assert) => {
    await ready(); const H = D.require('data/road-hatch'); const M = D.require('data/rulesets').of('se-road-vgu2').values.marking.hatch;
    const of = (/** @type {number[][]} */ ring, /** @type {string} */ kind, /** @type {any} */ o = {}, line = /** @type {any} */ (straight), nearest = along) => H.hatched(ring, line, nearest, M, M.by[kind], Object.assign({ traffic: 'both', tips: 'both' }, o));
    const sum = (/** @type {any} */ g) => g.polygons.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + area(p[0]), 0);
    const painted = (/** @type {any} */ g, /** @type {number} */ x, /** @type {number} */ y) => g.polygons.some((/** @type {any} */ p) => p[0].every((/** @type {number[]} */ a, /** @type {number} */ i) => { const b = p[0][(i + 1) % p[0].length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; }));
    const box = [[10, 0], [31, 0], [31, 4], [10, 4]]; const town = of(box, 'town'); assert.equal(town.error, undefined);
    // A border 0.2 m wide, 0.2 m clear of it, and stripes 0.2 m wide every 3 m that go one across for two along.
    for (const [x, y, on] of /** @type {any[]} */ ([[20, 0.1, true], [20, 0.3, false], [10.1, 2, true], [10.3, 2, false], [13.2, 2, true], [15.2, 1, true], [11.2, 3, true], [15.2, 3, false], [16.2, 2, true], [14.5, 2, false]])) assert.equal(painted(town, x, y), on, `${x}, ${y}`);
    assert.ok(near(sum(town), 9.84 + 20.2 * 3.2 * 0.2 * Math.sqrt(5) / 3, 0.3), String(sum(town))); assert.equal(town.apart, 3);
    // Pieces do not overlap: what is counted is what is covered.
    let hits = 0; const step = 0.05; for (let x = 10 + step / 2; x < 31; x += step) for (let y = step / 2; y < 4; y += step) if (painted(town, x, y)) hits += 1; assert.ok(near(hits * step * step, sum(town), 0.25), [hits * step * step, sum(town)].join());
    // A wedge on a motorway between two streams: filled till it is 2 m wide, at 25 m, then feathers out from the middle, away from the one who meets it.
    const wedge = [[10, 2], [40, 0], [40, 4]]; const nose = of(wedge, 'motorway', { traffic: 'along' }); for (const [x, y, on] of /** @type {any[]} */ ([[20, 2, true], [24.8, 1.2, true], [25.2, 1.6, false], [28.4, 2, true], [29.4, 2.5, true], [29.4, 1.5, true], [27.4, 2.3, false]])) assert.equal(painted(nose, x, y), on, `nose ${x}, ${y}`);
    const back = of(wedge, 'motorway', { traffic: 'against' }); assert.ok(painted(back, 27.2, 2.3) && !painted(nose, 27.2, 2.3) && painted(nose, 29, 2.3) && !painted(back, 29, 2.3), 'the other way round');
    assert.ok(!painted(of(wedge, 'motorway', { tips: 'none' }), 20, 2.02) && !painted(of(wedge, 'motorway', { tips: 'end' }), 23, 2.3), 'the tip left when asked'); assert.ok(near(sum(of([[10, 0], [40, 0], [40, 1]], 'motorway')), 15, 0.01), 'an area never as wide is filled whole');
    // More than 100 m outside a town: 6 m apart; in a town still 3 m.
    const far = [[10, 0], [130, 0], [130, 4], [10, 4]]; assert.deepEqual([of(far, 'road').apart, of(far, 'town').apart, of(box, 'road').apart], [6, 3, 3]);
    // A corner that points in, and a road that bends: 0.2 m and the stripes hold.
    const ell = of([[10, 0], [40, 0], [40, 6], [30, 6], [28, 3], [10, 3]], 'road'); assert.ok(!ell.error && !painted(ell, 28.1, 2.6) && painted(ell, 28.05, 2.8), 'round the corner');
    const R = 80; const bend = { length: 100, at: (/** @type {number} */ d) => ({ x: R * Math.sin(d / R), y: R - R * Math.cos(d / R), z: 0 }) }; const on = (/** @type {number} */ d, /** @type {number} */ l) => [(R - l) * Math.sin(d / R), R - (R - l) * Math.cos(d / R)]; const ds = Array.from({ length: 11 }, (_v, i) => 20 + i * 3);
    const curved = of(ds.map((d) => on(d, -2)).concat(ds.slice().reverse().map((d) => on(d, 2))), 'town', {}, bend, (p) => R * Math.atan2(p[0], R - p[1])); assert.ok(near(curved.length, 30, 0.1) && curved.stripes >= 10 && painted(curved, .../** @type {[number, number]} */ (on(32.2, 0))) && painted(curved, .../** @type {[number, number]} */ (on(34.2, -1))) && !painted(curved, .../** @type {[number, number]} */ (on(34.2, 1))), JSON.stringify([curved.length, curved.stripes]));
    // What cannot be painted says why.
    assert.deepEqual([of([[10, 0], [20, 4], [20, 0], [10, 4]], 'town').error, of([[10, 0], [20, 0]], 'town').error, of([[300, 0], [310, 0], [310, 4]], 'town').error], ['none', 'none', 'beside']);
    assert.equal(of([[10, 0], [30, 4], [30, 0], [10, 8]], 'town').error, 'crossed');
    return 'ok';
  }, 60000);
})();
