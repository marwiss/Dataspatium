// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rings in the browser's own shapely (P-1797): the app closes each ring before shapely gets it (python/dataspatium.py _close_rings), as Safari has
 * given one that shapely's compiled code closed itself wrong points. The line of the test tells how shapely's own way fares in this browser. With
 * the real Pyodide (`?python=1` or cached components).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('rings with Python: an open ring becomes the polygon it draws, time after time, alone, with a hole and in height, and every kind of ring is what shapely itself makes of it, faults too (P-1797)', async (assert) => {
    const catalog = D.require('engines/python/catalog'); const { bridge } = D.require('data/python-bridge');
    const real = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
    if (!real && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await bridge.start(); await bridge.ensurePackages(['shapely', 'numpy']);
    const run = await bridge.run([
      'import json, shapely',
      'from shapely.geometry import Polygon',
      'def fares(make, turns):',
      '    wrong, first, said = 0, None, []',
      '    for i in range(turns):',
      '        w, d = 2 + i % 7, 1 + i % 5',
      '        ring = [(i % 3, 0.5), (i % 3 + w, 0.5), (i % 3 + w, 0.5 + d), (i % 3, 0.5 + d)]',
      '        try:',
      '            r = make(ring); got = list(r.coords); good = got == ring + ring[:1]; why = got',
      '        except Exception as x:',
      '            good, why = False, str(x)[:90]',
      '        if not good:',
      '            wrong += 1; first = i if first is None else first',
      '            if len(said) < 3: said.append([ring, why])',
      '    return {"wrong": wrong, "first": first, "said": said}',
      'from shapely import creation',
      'from shapely.geometry import LineString, LinearRing, Point',
      'from shapely.validation import explain_validity',
      'import numpy as np',
      'own = getattr(shapely.linearrings, "dm_own", None)',
      '# The same geometry, validity and refusal with the closing as with shapely alone, each made anew.',
      'S = [(0, 0), (6, 0), (6, 4), (0, 4)]; H = [(1, 1), (2, 1), (2, 2), (1, 2)]; Z = [(x, y, 1 + x) for x, y in S]; shut = lambda q: q + q[:1]',
      'nan = float("nan")',
      'cases = {',
      '    "open": lambda: Polygon(S), "closed": lambda: Polygon(shut(S)), "three": lambda: Polygon(S[:3]), "three closed": lambda: Polygon(shut(S[:3])),',
      '    "turned": lambda: Polygon(S[::-1]), "z": lambda: Polygon(Z), "z closed": lambda: Polygon(shut(Z)), "z closed but for z": lambda: Polygon(Z + [(0, 0, 9)]),',
      '    "ring": lambda: LinearRing(S), "ring of a ring": lambda: LinearRing(LinearRing(S)), "of a ring": lambda: Polygon(LinearRing(S)), "of a line": lambda: Polygon(LineString(S)), "of a closed line": lambda: Polygon(LineString(shut(S))),',
      '    "ring of a line": lambda: LinearRing(LineString(S)), "of points": lambda: Polygon([Point(p) for p in S]), "generator": lambda: Polygon(p for p in S), "generator closed": lambda: Polygon(p for p in shut(S)), "generator ring": lambda: LinearRing(p for p in Z),',
      '    "array": lambda: Polygon(np.array(S)), "array closed": lambda: Polygon(np.array(shut(S), dtype=float)), "array by columns": lambda: Polygon(np.asfortranarray(np.array(S, dtype=float))), "array cut": lambda: Polygon(np.array(Z, dtype=float)[:, :2]), "array z": lambda: Polygon(np.array(Z)), "float32": lambda: Polygon(np.array(S, dtype=np.float32)),',
      '    "hole": lambda: Polygon(S, [H]), "hole closed": lambda: Polygon(S, [shut(H)]), "holes z": lambda: Polygon(Z, [[(x, y, 2) for x, y in H]]), "hole ring": lambda: Polygon(S, [LinearRing(H)]), "hole of three": lambda: Polygon(shut(S), [H[:3]]), "hole outside": lambda: Polygon(S, [[(x + 9, y) for x, y in H]]),',
      '    "many": lambda: shapely.MultiPolygon(list(shapely.polygons([S, [(x + 9, y) for x, y in S]]))), "many mixed": lambda: shapely.MultiPolygon(list(shapely.polygons([shut(S[:3]), [(x + 9, y) for x, y in S]]))), "polygons with holes": lambda: shapely.polygons(S, [H, shut(H)[1:]]), "indices": lambda: shapely.linearrings(shut(S), indices=[0] * 5)[0], "x and y": lambda: shapely.linearrings([0, 6, 6, 0], [0, 0, 4, 4]),',
      '    "crossed": lambda: Polygon([(0, 0), (6, 4), (6, 0), (0, 4)]), "crossed closed": lambda: Polygon(shut([(0, 0), (6, 4), (6, 0), (0, 4)])), "flat": lambda: Polygon([(0, 0), (3, 0), (6, 0)]), "one place": lambda: Polygon([(1, 1)] * 4), "spike": lambda: Polygon([(0, 0), (6, 0), (6, 4), (6, 8), (6, 4), (0, 4)]), "point twice": lambda: Polygon([(0, 0), (6, 0), (6, 0), (6, 4), (0, 4)]),',
      '    "nan": lambda: Polygon([(0, 0), (6, nan), (6, 4), (0, 4)]), "nan first": lambda: Polygon([(nan, 0), (6, 0), (6, 4), (0, 4)]), "nan closed": lambda: Polygon([(nan, 0), (6, 0), (6, 4), (nan, 0)]), "inf": lambda: Polygon([(0, 0), (float("inf"), 0), (6, 4), (0, 4)]),',
      '    "empty": lambda: Polygon([]), "nothing": lambda: Polygon(), "one": lambda: Polygon(S[:1]), "two": lambda: Polygon(S[:2]), "two closed": lambda: Polygon(shut(S[:2])), "uneven": lambda: Polygon([(0, 0), (1, 0, 2), (1, 1)]), "words": lambda: Polygon(["a", "b", "c"]), "one ordinate": lambda: Polygon([(0,), (1,), (2,)]), "four ordinates": lambda: Polygon([(0, 0, 0, 0)] * 4),',
      '}',
      'def outcome(make):',
      '    try:',
      '        g = make(); return [shapely.to_wkb(g, hex=True, output_dimension=3), bool(g.is_valid), explain_validity(g), g.area, len(shapely.get_coordinates(g))]',
      '    except Exception as x:',
      '        return [type(x).__name__, str(x)]',
      'app = shapely.linearrings',
      'def with_way(way, make):',
      '    creation.linearrings = shapely.linearrings = way',
      '    try:',
      '        return outcome(make)',
      '    finally:',
      '        creation.linearrings = shapely.linearrings = app',
      'both = {k: [with_way(app, make), with_way(own or app, make)] for k, make in cases.items()}',
      'differ = {k: [repr(x) for x in v] for k, v in both.items() if repr(v[0]) != repr(v[1])}',
      '# What the core refuses an outline for is told as before.',
      'refused = {k: both[k][0][1] is False or both[k][0][3] < 0.01 for k in ("crossed", "crossed closed", "flat", "one place", "nan", "spike")}',
      'square = [(0, 0), (6, 0), (6, 4), (0, 4)]',
      'out = {"cases": len(both), "differ": differ, "refused": refused, "laid": own is not None, "app": fares(shapely.linearrings, 20000), "own": fares(own or shapely.linearrings, 20000)}',
      'out["areas"] = [Polygon(square).area, Polygon(square[:3]).area, Polygon(square, [[(1, 1), (2, 1), (2, 2), (1, 2)]]).area, Polygon([(x, y, 3) for x, y in square]).area]',
      'print("RINGS", json.dumps(out))',
    ].join('\n'));
    const said = run.entries.map((/** @type {any} */ e) => String(e.text || '')).join(''); const got = /RINGS (\{.*\})/.exec(said);
    assert.ok(got, said.slice(-900)); const facts = JSON.parse(/** @type {RegExpExecArray} */ (got)[1]);
    assert.ok(facts.laid, 'the app closes the rings'); assert.deepEqual(facts.areas, [24, 12, 23, 24]); assert.equal(facts.app.wrong, 0, JSON.stringify(facts));
    assert.ok(facts.cases > 45 && Object.values(facts.refused).every(Boolean), 'a ring that crosses itself or has no area is still that: ' + JSON.stringify(facts.refused));
    // Safari's own closing is what is doubted, so there a difference is told; elsewhere the two are one.
    const safari = /AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent);
    if (!safari) { assert.deepEqual(facts.differ, {}, 'the same as shapely itself'); assert.equal(facts.own.wrong, 0, JSON.stringify(facts.own)); }
    return `${facts.cases} kinds, differ ${JSON.stringify(facts.differ)}; shapely alone: ${JSON.stringify(facts.own)}`;
  }, 240000);
})();
