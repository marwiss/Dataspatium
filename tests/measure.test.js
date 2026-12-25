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
    assert.equal(m.gridFor(undefined, 12.1, 57.5).code, 3007, 'no system: the nearest zone');
    const at = (/** @type {number} */ lon, /** @type {number} */ lat, /** @type {any} */ crs) => m.gridFor(crs, lon, lat).code;
    assert.deepEqual([at(12.58, 55.68), at(12.6, 56.03), at(12.1, 56.0), at(14.8, 55.1), at(10.75, 59.91), at(11.5, 56.7)], [null, null, null, null, null, null], 'no system in Denmark or Norway: no Swedish zone (P-2200)');
    assert.deepEqual([at(13.0, 55.6), at(12.7, 56.05), at(14.35, 55.55), at(11.17, 58.94), at(24.13, 65.83), at(20.22, 67.86), at(18.1, 57.6)], [3008, 3007, 3012, 3007, 3018, 3016, 3011], 'and in Sweden beside them one');
    assert.deepEqual([[24.137, 65.835], [18.12, 68.426], [12.295, 59.885], [12.1, 63.316], [22.48, 68.44], [23.37, 67.21], [11.17, 58.94], [19.2, 57.9]].filter((p) => !m.inSweden(p[0], p[1])), [], 'Haparanda, Riksgränsen, Charlottenberg, Storlien, Karesuando, Pajala, Strömstad and Fårö (P-2232)');
    assert.deepEqual([[24.147, 65.848], [17.43, 68.44], [12.0, 60.19], [11.387, 59.124], [11.75, 63.42], [23.79, 67.33], [19.94, 60.1]].filter((p) => m.inSweden(p[0], p[1])), [], 'and not Torneå, Narvik, Kongsvinger, Halden, Meråker, Kolari or Mariehamn');
    assert.deepEqual([at(12.58, 55.68, 4326), at(13.0, 55.6, 4326), at(12.58, 55.68, 3006)], [null, 3008, 3007], 'WGS 84 says no country, SWEREF 99 does');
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
    const tm = m.measure({ kind: 'point', coords: [20.27, 63.83] });
    assert.ok(Math.abs(tm.convergence - 5.27 * Math.sin(63.83 * Math.PI / 180)) < 0.02, 'the convergence of the system the coordinates are told in (SWEREF 99 TM): ' + tm.convergence);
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

  test('measure: how a border departs from the one it follows (P-418)', (assert) => {
    const P = (pts) => pts.map((p) => ll(p[0], p[1], 3011));
    // A use whose south side runs along a boundary, its south-east corner 0.4 m off, the others on it or far away.
    const use = { type: 'Polygon', coordinates: [P([[150000, 6580000], [150040, 6580000.4], [150040, 6580030], [150000, 6580030], [150000, 6580000]])] };
    const border = { type: 'LineString', coordinates: P([[149990, 6580000], [150060, 6580000]]) };
    const d = m.deviation(use, border, 3011);
    assert.deepEqual([d.corners, d.on], [2, 1], 'two corners follow it, one lies on it: ' + JSON.stringify(d));
    assert.ok(Math.abs(d.max - 0.4) < 1e-4, 'the largest ' + d.max);
    const at = geo.wgs84ToSweref(d.from[0], d.from[1], 3011);
    assert.ok(Math.abs(at[0] - 150040) < 1e-3, 'at the corner ' + at);
    // A corner of the boundary that the use passes by counts too; one nothing follows gives nothing.
    const bent = { type: 'LineString', coordinates: P([[150000, 6580000], [150020, 6579999], [150040, 6580000.4]]) };
    assert.ok(Math.abs(m.deviation(use, bent, 3011).max - 1.2) < 0.01, 'the boundary\'s own corner ' + m.deviation(use, bent, 3011).max);
    assert.equal(m.deviation(use, { type: 'LineString', coordinates: P([[150100, 6580100], [150200, 6580100]]) }, 3011), null);
    assert.equal(m.deviation(use, { type: 'Point', coordinates: ll(150000, 6580000, 3011) }, 3011), null, 'a point has no line');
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

  test('measure: in 3D the rise between two points, points along a line and round a ring with their lengths, and points inside an area (PLAN 30 a, M3)', (assert) => {
    const P = (e, n) => ll(e, n, 3011);
    const r = m.rise({ ll: P(150000, 6580000), z: 10 }, { ll: P(150030, 6580040), z: 12.5 }, 3011);
    assert.ok(Math.abs(r.horizontal - 50) < 1e-4 && Math.abs(r.vertical - 2.5) < 1e-9 && Math.abs(r.distance - Math.hypot(50, 2.5)) < 1e-4, 'the distances: ' + JSON.stringify(r));
    assert.ok(Math.abs(r.slope - 5) < 1e-4 && Math.abs(r.degrees - Math.atan(0.05) * 180 / Math.PI) < 1e-4, '5 per cent');
    assert.equal(m.rise({ ll: P(150000, 6580000), z: 1 }, { ll: P(150000, 6580000), z: 3 }, 3011).slope, null, 'no slope straight up');
    // A line of 25 m with a corner, every 10 m: the corners among the points, the weights summing to the length.
    const line = m.stations([P(150000, 6580000), P(150015, 6580000), P(150015, 6580010)], 10, { planCrs: 3011 });
    assert.ok(Math.abs(line.length - 25) < 1e-4, 'length ' + line.length);
    assert.deepEqual(line.stations.map((x) => Math.round(x.at * 100) / 100), [0, 7.5, 15, 25], 'the points along it');
    assert.deepEqual(line.stations.map((x) => x.corner), [true, false, true, true]);
    assert.ok(Math.abs(line.stations.reduce((n, x) => n + x.weight, 0) - 25) < 1e-4, 'the weights sum to the length');
    // A 20 × 10 m ring every 5 m: no repeated first point, its weights the whole way round.
    const sq = [P(150000, 6580000), P(150020, 6580000), P(150020, 6580010), P(150000, 6580010)];
    const ring = m.stations(sq.concat([sq[0]]), 5, { planCrs: 3011, ring: true });
    assert.equal(ring.stations.length, 12, '4 + 2 + 4 + 2 points round it');
    assert.ok(Math.abs(ring.stations.reduce((n, x) => n + x.weight, 0) - 60) < 1e-4 && ring.stations.every((x) => Math.abs(x.weight - 5) < 1e-4), 'each stands for 5 m');
    assert.ok(m.stations(sq, 0.01, { planCrs: 3011, ring: true, max: 100 }).stations.length <= 100, 'at most max points: the step grows');
    // Points inside: on a grid, inside the area, at most max.
    const inside = m.pointsInside([sq.concat([sq[0]])], 50, 3011);
    assert.ok(inside.points.length > 30 && inside.points.length <= 50, inside.points.length + ' points');
    const g = m.gridFor(3011, sq[0][0], sq[0][1]);
    assert.ok(inside.points.map((q) => m.project(q, g)).every((q) => q[0] > 150000 && q[0] < 150020 && q[1] > 6580000 && q[1] < 6580010), 'all inside');
  });

  test('measure: in 3D the height statistics, the profile along a line and the ground\'s mean level round an outline, weighted by length (PLAN 30 a, M3)', (assert) => {
    const P = (e, n) => ll(e, n, 3011);
    assert.deepEqual(m.heightStats([1, null, 3, 5]), { min: 1, max: 5, mean: 3, n: 3, missing: 1 });
    assert.equal(m.heightStats([2, 4], [3, 1]).mean, 2.5, 'weighted');
    assert.equal(m.heightStats([null]), null);
    // The profile: up 3 m, down 1 m, the steepest 3 m over 7.5 m.
    const line = m.stations([P(150000, 6580000), P(150015, 6580000), P(150015, 6580010)], 10, { planCrs: 3011 });
    const pr = m.profileOf(line, [10, 13, 12.5, 12]);
    assert.ok(pr.start === 10 && pr.end === 12 && pr.min === 10 && pr.max === 13 && Math.abs(pr.climb - 3) < 1e-9 && Math.abs(pr.fall - 1) < 1e-9, JSON.stringify(pr));
    assert.ok(Math.abs(pr.steepest - 40) < 1e-6 && pr.steepestAt === 0, 'the steepest: 3 m over 7.5 m');
    // An L-shaped outline on ground rising 0.2 m a metre east: the mean along it weighted by length is the height at the middle of
    // its edges; the corners' mean lies elsewhere, more than LEVEL_SPREAD off, and is said.
    const L = [[0, 0], [40, 0], [40, 4], [4, 4], [4, 40], [0, 40]];
    const ring = m.stations(L.map(([e, n]) => P(150000 + e, 6580000 + n)), 1, { planCrs: 3011, ring: true });
    const g = m.gridFor(3011, ring.stations[0].ll[0], ring.stations[0].ll[1]);
    const zs = ring.stations.map((x) => 20 + 0.2 * (m.project(x.ll, g)[0] - 150000));
    const lv = m.levelOf(ring, zs);
    // The edges' middle in east: (40·20 + 4·40 + 36·22 + 36·4 + 4·2 + 40·0) / 160 = 11.9 m.
    assert.ok(Math.abs(lv.mean - (20 + 0.2 * 11.9)) < 0.01, 'the mean along the outline: ' + lv.mean);
    assert.ok(Math.abs(lv.corners - (20 + 0.2 * (0 + 40 + 40 + 4 + 4 + 0) / 6)) < 0.01, 'the corners\' mean: ' + lv.corners);
    assert.ok(lv.spread && Math.abs(lv.min - 20) < 0.01 && Math.abs(lv.max - 28) < 0.01, 'the two said to differ: ' + JSON.stringify(lv));
    // Points along a straight side are no corners (G811): a house of 10 by 8 m with many on its west side, on ground that rises evenly.
    const many = [[0, 0], [10, 0], [10, 8], [0, 8], [0, 7], [0.005, 6], [0, 5], [0, 4], [0, 3], [0, 2], [0, 1]]; const house = m.stations(many.map(([e, n]) => P(150000 + e, 6580000 + n)), 1, { planCrs: 3011, ring: true });
    const lh = m.levelOf(house, house.stations.map((x) => 25 + 0.05 * (m.project(x.ll, g)[0] - 150000))); assert.equal(house.stations.filter((x) => x.corner).length, 4); assert.ok(Math.abs(lh.corners - 25.25) < 0.001, 'the corners\' mean: ' + lh.corners);
    // A round one keeps its shape.
    assert.ok(m.stations(Array.from({ length: 72 }, (_, i) => P(150000 + 5 * Math.cos(i * Math.PI / 36), 6580000 + 5 * Math.sin(i * Math.PI / 36))), 1, { planCrs: 3011, ring: true }).stations.filter((x) => x.corner).length >= 12);
    // Level ground: no spread.
    assert.equal(m.levelOf(ring, ring.stations.map(() => 5)).spread, false);
  });
})();
