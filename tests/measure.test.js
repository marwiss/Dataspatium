// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the measuring kernel (data/measure, PLAN 29 a, F536 a): the grid chosen (the plan's own local zone, else the nearest
 * local zone), lengths and areas that round-trip exactly in a local zone, the scale of SWEREF 99 TM in the north-east measured away,
 * angles, directions, perpendicular distances and the texts after the rule of UL-105. Pure computation; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const geo = D.require('data/geo');
  const m = D.require('data/measure');
  const ll = (e, n, code) => geo.swerefToWgs84(e, n, code);

  test('measure: the grid is the plan\'s local zone, else the local zone nearest the place', (assert) => {
    assert.equal(m.gridFor(3011, 18.1, 59.3).code, 3011, 'a plan in SWEREF 99 18 00 is measured in its own grid');
    assert.ok(m.gridFor(3011, 18.1, 59.3).own);
    assert.equal(m.gridFor('EPSG:3006', 24.1, 65.8).code, 3018, 'a plan in TM at Haparanda: SWEREF 99 23 15');
    assert.equal(m.gridFor(3006, 24.1, 65.8).own, false);
    assert.equal(m.gridFor(undefined, 12.1, 56.0).code, 3007, 'no system: the nearest zone');
    assert.equal(m.gridFor('urn:ogc:def:crs:EPSG::3010', 18.0, 59.3).code, 3010, 'a local zone is kept even off its meridian');
    const no = m.gridFor(3006, 6.0, 60.0);
    assert.equal(no.code, null, 'west Norway has no Swedish zone');
    assert.equal(no.zone.lon0, 6, 'a scale-1 TM on the nearest 1.5° meridian');
  });

  test('measure: lengths and areas in a local zone round-trip exactly', (assert) => {
    // A 20 × 10 m rectangle in SWEREF 99 18 00 near Stockholm.
    const pts = [[150000, 6580000], [150020, 6580000], [150020, 6580010], [150000, 6580010], [150000, 6580000]].map((p) => ll(p[0], p[1], 3011));
    const a = m.measure({ kind: 'area', coords: [pts], planCrs: 3011 });
    assert.ok(Math.abs(a.area - 200) < 1e-4, 'area ' + a.area);
    assert.ok(Math.abs(a.perimeter - 60) < 1e-5, 'perimeter ' + a.perimeter);
    assert.equal(a.vertices, 4);
    assert.equal(a.grid.label, 'SWEREF 99 18 00');
    const l = m.measure({ kind: 'line', coords: pts.slice(0, 3), planCrs: 3011 });
    assert.ok(Math.abs(l.length - 30) < 1e-5 && Math.abs(l.segments[0] - 20) < 1e-5, 'length ' + l.length);
    assert.ok(Math.abs(l.straight - Math.hypot(20, 10)) < 1e-5, 'straight distance ' + l.straight);
    assert.ok(Math.abs(l.directions[0] - 90) < 1e-6 && Math.abs(l.directions[1]) < 1e-6, 'east, then north: ' + l.directions);
    // A hole of 4 × 4 m.
    const hole = [[150002, 6580002], [150006, 6580002], [150006, 6580006], [150002, 6580006], [150002, 6580002]].map((p) => ll(p[0], p[1], 3011));
    assert.ok(Math.abs(m.measure({ kind: 'area', coords: [pts, hole], planCrs: 3011 }).area - 184) < 1e-4, 'the hole is taken away');
  });

  test('measure: a plan in SWEREF 99 TM in the north-east is measured on the ground, not in TM\'s scale', (assert) => {
    // 100 m in TM grid at Haparanda, where TM's scale is about 1.0017: on the ground the line is about 99.83 m.
    const E = 911000; const N = 7330000;
    const a = ll(E, N, 3006); const b = ll(E + 100, N, 3006);
    const r = m.measure({ kind: 'line', coords: [a, b], planCrs: 3006 });
    assert.equal(r.grid.code, 3018);
    assert.ok(r.length > 99.80 && r.length < 99.86, 'ground length ' + r.length);
    // The same line in the zone itself: the zone's grid distance is the ground distance to well under 0.01 per mille.
    const z = [m.project(a, { zone: geo.SWEREF_ZONES[3018] }), m.project(b, { zone: geo.SWEREF_ZONES[3018] })];
    assert.ok(Math.abs(Math.hypot(z[1][0] - z[0][0], z[1][1] - z[0][1]) - r.length) < 1e-9);
  });

  test('measure: angle, direction, perpendicular and point', (assert) => {
    assert.ok(Math.abs(m.angle([10, 0], [0, 0], [0, 10]) - 90) < 1e-9);
    assert.ok(Math.abs(m.bearing([0, 0], [-1, 0]) - 270) < 1e-9, 'west is 270°');
    const p = m.perpendicular([5, 5], [0, 0], [10, 0]);
    assert.ok(Math.abs(p.distance - 5) < 1e-9 && p.onSegment);
    assert.equal(m.perpendicular([15, 5], [0, 0], [10, 0]).onSegment, false, 'the foot beyond the edge');
    const c = [150000, 6580000];
    const pt = m.measure({ kind: 'point', coords: ll(c[0], c[1], 3011), planCrs: 3011 });
    assert.ok(Math.abs(pt.plan[0] - c[0]) < 1e-4 && Math.abs(pt.plan[1] - c[1]) < 1e-4, 'the point in the plan\'s own grid');
    assert.ok(Math.abs(pt.convergence) < 0.01, 'on the meridian the convergence is near 0: ' + pt.convergence);
    const ang = m.measure({ kind: 'angle', coords: [ll(150010, 6580000, 3011), ll(150000, 6580000, 3011), ll(150000, 6580010, 3011)], planCrs: 3011 });
    assert.ok(Math.abs(ang.angle - 90) < 1e-4, 'angle ' + ang.angle);
    const perp = m.measure({ kind: 'perpendicular', coords: [ll(150005, 6580007, 3011), ll(150000, 6580000, 3011), ll(150010, 6580000, 3011)], planCrs: 3011 });
    assert.ok(Math.abs(perp.distance - 7) < 1e-4, 'perpendicular ' + perp.distance);
  });

  test('measure: Analysera\'s Geo measures a small area in the local zone and a large one on the globe (PLAN 29 a)', async (assert) => {
    const geoTools = D.require('analysis/geo');
    const turf = await geoTools.ensure();
    // 1 × 1 km in SWEREF 99 18 00, and 4 × 4 degrees around Jönköping.
    const sq = [[150000, 6580000], [151000, 6580000], [151000, 6581000], [150000, 6581000], [150000, 6580000]].map((p) => ll(p[0], p[1], 3011));
    const big = [[12, 56], [16, 56], [16, 60], [12, 60], [12, 56]];
    const line = [ll(150000, 6580000, 3011), ll(153000, 6584000, 3011)];
    const f = (type, coordinates) => ({ type: 'Feature', properties: {}, geometry: { type, coordinates } });
    const r = await geoTools.measure({ features: [f('Polygon', [sq]), f('Polygon', [big]), f('LineString', line)], columns: [], geometryColumn: null });
    const col = (n) => r.columns.findIndex((c) => c.name === n);
    assert.equal(r.rows[0][col('area_km2')], 1, 'a square kilometre is 1 km² (the sphere says ' + (turf.area(f('Polygon', [sq])) / 1e6).toFixed(4) + ')');
    assert.equal(r.rows[1][col('area_km2')], Math.round(turf.area(f('Polygon', [big])) / 1e6 * 1e4) / 1e4, 'four degrees: Turf\'s area');
    assert.equal(r.rows[2][col('langd_km')], 5, 'a 3-4-5 line is 5 km');
  });

  test('measure: an object\'s shape and the shortest distance between two objects (PLAN 29 c, M2)', (assert) => {
    const P = (pts) => pts.map((p) => ll(p[0], p[1], 3011));
    const box = (e, n, w, h) => P([[e, n], [e + w, n], [e + w, n + h], [e, n + h], [e, n]]);
    const a = { type: 'Polygon', coordinates: [box(150000, 6580000, 20, 10), box(150002, 6580002, 4, 4)] };
    const s = m.shape(a, 3011);
    assert.ok(Math.abs(s.area - 184) < 1e-4, 'area with the hole ' + s.area);
    assert.ok(Math.abs(s.perimeter - 76) < 1e-5, 'perimeter round both rings ' + s.perimeter);
    assert.equal(s.holes, 1);
    assert.equal(s.vertices, 8);
    assert.equal(s.grid.label, 'SWEREF 99 18 00');
    const line = { type: 'MultiLineString', coordinates: [P([[150000, 6580050], [150030, 6580050]]), P([[150000, 6580060], [150000, 6580070]])] };
    const sl = m.shape(line, 3011);
    assert.ok(Math.abs(sl.length - 40) < 1e-5, 'length of both lines ' + sl.length);
    assert.equal(sl.parts, 2);
    assert.equal(m.shape({ type: 'Polygon', coordinates: [] }, 3011), null, 'no coordinates: no measures');
    // 30 m apart: the box ends at e 150020, the other starts at 150050.
    const b = { type: 'Polygon', coordinates: [box(150050, 6580003, 10, 4)] };
    const d = m.nearest(a, b, 3011);
    assert.ok(Math.abs(d.distance - 30) < 1e-5, 'distance ' + d.distance);
    const back = geo.wgs84ToSweref(d.from[0], d.from[1], 3011);
    assert.ok(Math.abs(back[0] - 150020) < 1e-3, 'the line starts on the nearer edge ' + back);
    // The end of a line that is not the last part counts too.
    const l2 = { type: 'MultiLineString', coordinates: [P([[150100, 6580000], [150090, 6580005]]), P([[150200, 6580000], [150210, 6580000]])] };
    assert.ok(Math.abs(m.nearest(b, l2, 3011).distance - 30) < 1e-5, 'from e 150060 to the first line\'s end at 150090');
    assert.equal(m.nearest(a, { type: 'Point', coordinates: ll(150010, 6580008, 3011) }, 3011).distance, 0, 'a point inside: 0');
    assert.equal(m.nearest(a, { type: 'Point', coordinates: ll(150004, 6580004, 3011) }, 3011).distance > 1.9, true, 'a point in the hole is outside');
    assert.equal(m.nearest(a, { type: 'LineString', coordinates: P([[150010, 6579990], [150010, 6580030]]) }, 3011).distance, 0, 'a crossing line: 0');
  });

  test('measure: the texts follow the rule of UL-105', (assert) => {
    const tx = m.texts((n, o) => new Intl.NumberFormat('en', o).format(n));
    assert.equal(tx.length(12.345, true), '12.35 m', 'two decimals while editing');
    assert.equal(tx.length(12.345), '12.3 m', 'one while viewing');
    assert.equal(tx.length(1234.5), '1.235 km');
    assert.equal(tx.area(56.78), '56.8 m²', 'one decimal under 100 m²');
    assert.equal(tx.area(199.6), '200 m²', 'whole m²');
    assert.equal(tx.area(12345), '1.23 ha', 'hectares from 1 ha');
    assert.equal(tx.angle(89.96), '90.0°');
    assert.equal(tx.coord(6580000.123), '6580000.12');
  });
})();
