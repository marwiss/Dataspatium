// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for data/clip-shapes: areas that share edges, with corners that differ in the last decimals, cut and joined right. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('clip shapes: areas with the same edges, a few nanometres apart, are cut and joined without giving up', async (assert) => {
    const edit = await D.ensure(['plan'], () => D.require('ui/bearbeta/plan-edit'));
    assert.ok(edit, 'the plan\'s group');
    if (!globalThis.turf) await D.assets.loadVendorScript('vendor/turf/turf.min.js');
    const own = globalThis.turf; const turf = D.require('data/clip-shapes').safe(own);
    let seed = 7; const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const fc = (list) => own.featureCollection(list.map((r) => own.feature({ type: 'Polygon', coordinates: [r] })));
    const areaOf = (f) => { let sum = 0; const g = f.geometry; for (const p of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) p.forEach((r, k) => { let a = 0; for (let i = 0; i + 1 < r.length; i++) a += (r[i][0] - r[0][0]) * (r[i + 1][1] - r[0][1]) - (r[i + 1][0] - r[0][0]) * (r[i][1] - r[0][1]); sum += (k ? -1 : 1) * Math.abs(a) / 2; }); return sum; };
    let gaveUp = 0;
    for (let n = 0; n < 300; n++) {
      const turn = (n % 5) * 0.3; const far = [1e-9, 1e-8, 3e-6][n % 3];
      const at = (x, y) => [512000 + x * Math.cos(turn) - y * Math.sin(turn) + noise() * far, 6571000 + x * Math.sin(turn) + y * Math.cos(turn) + noise() * far];
      const box = (w, s, e, m) => { const r = [at(w, s), at(e, s), at(e, m), at(w, m)]; return r.concat([r[0]]); };
      const use = box(0, 0, 120, 150); const whole = box(0, 0, 200, 150); const rest = box(120, 0, 200, 150);
      for (const [op, list, area] of /** @type {Array<[string, any[], number]>} */ ([['intersect', [use, whole], 18000], ['difference', [whole, use], 12000], ['union', [use, rest], 30000]])) {
        try { own[op](fc(list)); } catch (_err) { gaveUp++; }
        const got = turf[op](fc(list));
        assert.ok(got && got.geometry.type === 'Polygon' && Math.abs(areaOf(got) - area) < 0.01, `${op} ${n}: ${got && areaOf(got)}`);
        if (op === 'intersect') assert.ok(got.geometry.coordinates[0].filter((c) => whole.some((w) => w[0] === c[0] && w[1] === c[1])).length >= 3, 'the plan\'s own corners, to the last decimal');
      }
    }
    assert.ok(gaveUp > 0, 'Turf alone gives up on some of them, which this is for');
    assert.equal(turf.difference(fc([[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[-1, -1], [11, -1], [11, 11], [-1, 11], [-1, -1]]])), null, 'nothing left is null');
    // In degrees: two municipalities' worth of shapes that share an edge.
    const deg = D.require('data/clip-shapes').safe(own, 1e-5);
    const both = deg.union(fc([[[15.1, 59.2], [15.2, 59.2], [15.2, 59.3], [15.1, 59.3], [15.1, 59.2]], [[15.2000000001, 59.2], [15.3, 59.2], [15.3, 59.3], [15.2, 59.3000000001], [15.2000000001, 59.2]]]));
    assert.equal(both.geometry.type, 'Polygon', 'one area');
    assert.ok(Math.abs(areaOf(both) - 0.02) < 1e-6, String(areaOf(both)));
    return 'ok';
  }, 60000);
})();
