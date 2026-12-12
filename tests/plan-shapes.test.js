// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the plan editor's shape tools (data/plan-shapes, PLAN 30 b, F537 b): rotate, move, simplify keeping shared vertices,
 * a circle of a radius, and the line tools, every distance in ground metres in the local zone. Pure computation; nothing touches
 * the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const geo = D.require('data/geo');
  const m = D.require('data/measure');
  const s = D.require('data/plan-shapes');
  // Points of SWEREF 99 18 00 near Stockholm, as a plan keeps them (lon/lat).
  const ll = (e, n) => geo.swerefToWgs84(e, n, 3011);
  const en = (p) => geo.fromWgs84(p[0], p[1], 3011);
  const near = (a, b, tol = 1e-3) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
  const square = () => ({ type: 'Polygon', coordinates: [[ll(150000, 6580000), ll(150020, 6580000), ll(150020, 6580020), ll(150000, 6580020), ll(150000, 6580000)]] });

  test('plan-shapes: rotate turns clockwise round the middle, and move goes metres east and north', (assert) => {
    const r = s.rotate(square(), 45, 3011);
    const c = r.coordinates[0].map(en);
    // The square's corner at the south-west goes to the west, 10·√2 m from the middle.
    assert.ok(near(c[0], [150010 - 10 * Math.SQRT2, 6580010], 1e-3), 'south-west corner to the west: ' + c[0]);
    assert.ok(near(c[1], [150010, 6580010 - 10 * Math.SQRT2], 1e-3), 'south-east corner to the south: ' + c[1]);
    const a = m.measure({ kind: 'area', coords: r.coordinates, planCrs: 3011 });
    assert.ok(Math.abs(a.area - 400) < 1e-3, 'the area stays 400 m²: ' + a.area);
    const t = s.translate(square(), 5, -2.5, 3011);
    assert.ok(near(en(t.coordinates[0][2]), [150025, 6580017.5]), 'moved 5 m east and 2.5 m south');
    const around = s.rotate({ type: 'Point', coordinates: ll(150010, 6580000) }, 90, 3011, ll(150000, 6580000));
    assert.ok(near(en(around.coordinates), [150000, 6579990]), 'a point 10 m east of the pivot goes 10 m south: ' + en(around.coordinates));
  });

  test('plan-shapes: simplify drops vertices within the tolerance and keeps those shared with a neighbour', (assert) => {
    // A square's south edge with small bends of 0.05 m; one of them is shared with a neighbour.
    const ring = [ll(150000, 6580000), ll(150005, 6580000.05), ll(150010, 6579999.95), ll(150015, 6580000.04), ll(150020, 6580000), ll(150020, 6580020), ll(150000, 6580020), ll(150000, 6580000)];
    const g = { type: 'Polygon', coordinates: [ring] };
    const all = s.simplify(g, 0.1, 3011);
    assert.equal(all.before, 7);
    assert.equal(all.after, 4, 'the three bends go');
    const kept = s.simplify(g, 0.1, 3011, [ring[2]]);
    assert.equal(kept.after, 5, 'the shared bend stays');
    assert.ok(kept.geometry.coordinates[0].some((p) => p[0] === ring[2][0] && p[1] === ring[2][1]), 'exactly as it was, so that it stays shared');
    const tight = s.simplify(g, 0.01, 3011);
    assert.equal(tight.after, 7, 'a tolerance under the bends drops nothing');
    const tri = { type: 'Polygon', coordinates: [[ll(150000, 6580000), ll(150010, 6580000.01), ll(150020, 6580000), ll(150000, 6580000)]] };
    assert.ok(s.simplify(tri, 1, 3011).geometry.coordinates[0].length >= 4, 'a ring never shrinks below a triangle');
  });

  test('plan-shapes: a circle has its radius on the ground', (assert) => {
    const c = s.circle(ll(150000, 6580000), 50, 3011);
    const a = m.measure({ kind: 'area', coords: c.coordinates, planCrs: 3011 });
    // A 64-gon of radius r has the area 32 r² sin(2π/64).
    assert.ok(Math.abs(a.area - 32 * 2500 * Math.sin((2 * Math.PI) / 64)) < 0.05, 'area ' + a.area);
    assert.ok(near(en(c.coordinates[0][0]), [150000, 6580050]), 'the first corner due north');
  });

  test('plan-shapes: line tools offset, extend, shorten, reverse, split and join', async (assert) => {
    const line = [ll(150000, 6580000), ll(150020, 6580000), ll(150020, 6580020)];
    const left = s.offsetLine(line, 2, 3011).map(en);
    assert.ok(near(left[0], [150000, 6580002]) && near(left[1], [150018, 6580002]) && near(left[2], [150018, 6580020]), 'two metres to the left, the corner where the moved segments meet: ' + JSON.stringify(left));
    const longer = s.extendLine(line, 'end', 5, 3011).map(en);
    assert.ok(near(longer[2], [150020, 6580025]), 'five metres longer at the end');
    const shorter = s.extendLine(line, 'start', -25, 3011).map(en);
    assert.equal(shorter.length, 2, 'past the first corner');
    assert.ok(near(shorter[0], [150020, 6580005]), '25 m shorter from the start: ' + shorter[0]);
    await assert.throws(() => s.extendLine(line, 'end', -45, 3011), /shorter than the line/);
    assert.deepEqual(s.reverse({ type: 'LineString', coordinates: line }).coordinates[0], line[2]);
    const [a, b] = s.splitLine(line, ll(150012, 6580001), 3011);
    assert.ok(near(en(a[a.length - 1]), [150012, 6580000]) && near(en(b[0]), [150012, 6580000]), 'cut at the nearest point on the line');
    assert.equal(a.length + b.length, 5);
    assert.equal(s.splitLine(line, ll(149990, 6579990), 3011), null, 'not at an end');
    const joined = s.joinLines(b, a, 3011);
    assert.equal(joined.length, 4, 'the two halves back as one');
    assert.ok(near(en(joined[0]), [150000, 6580000]) && near(en(joined[3]), [150020, 6580020]));
    assert.equal(s.joinLines(line, [ll(150100, 6580100), ll(150110, 6580100)], 3011), null, 'lines that do not meet');
  });

  test('plan-shapes: parts and merge take a multi-part shape apart and put it together', async (assert) => {
    const a = square(); const b = s.translate(square(), 50, 0, 3011);
    const both = s.merge([a, b]);
    assert.equal(both.type, 'MultiPolygon');
    assert.equal(s.parts(both).length, 2);
    assert.deepEqual(s.parts(both)[1], b);
    await assert.throws(() => s.merge([a, { type: 'Point', coordinates: ll(150000, 6580000) }]), /shapes of different kinds/);
  });
})();
