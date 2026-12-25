// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for cameras and points out of photos (P-153; data/photo-solve): a house of known size seen by known cameras, its corners
 * marked with noise, solved back. No photos: the marks are computed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const harness = D.require('tests/harness');
  /** Every test waits for the group the modules are in. */
  const test = (/** @type {string} */ name, /** @type {(assert: any) => any} */ run) => harness.test(name, async (/** @type {any} */ assert) => { await D.ensure(['bearbeta']); return run(assert); });
  const solver = () => D.require('data/photo-solve');
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  /** Normal noise that is the same every time. */
  function noise(seed) { let s = seed; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); }
  /** A camera at `at` looking at `to`, rolled a little; W × H pixels with the focal length f. */
  function camera(at, to, f, roll = 0, k = 0, [w, h] = [4000, 3000]) {
    const d = to.map((x, i) => x - at[i]); const l = Math.hypot(...d); const z = d.map((x) => x / l); const s = Math.hypot(z[0], z[1]); const x = [z[1] / s, -z[0] / s, 0]; const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; const c = Math.cos(roll); const q = Math.sin(roll);
    return { at, R: [x.map((v, i) => c * v + q * y[i]), y.map((v, i) => c * v - q * x[i]), z], f, k, cx: w / 2, cy: h / 2, w, h };
  }
  /** The house: 8 × 6 m, 2.7 m to the eaves and a ridge at 4.6 m, a door and windows. Each point with the faces it is on. */
  const HOUSE = { a: [0, 0, 0, 'sw'], b: [8, 0, 0, 'se'], c: [8, 6, 0, 'en'], d: [0, 6, 0, 'nw'], A: [0, 0, 2.7, 'swr'], B: [8, 0, 2.7, 'ser'], C: [8, 6, 2.7, 'enq'], D: [0, 6, 2.7, 'nwq'], r: [0, 3, 4.6, 'wrq'], R: [8, 3, 4.6, 'erq'],
    door1: [1, 0, 0, 's'], door2: [2, 0, 2.1, 's'], door3: [2, 0, 0, 's'], win1: [4, 0, 0.9, 's'], win2: [5.6, 0, 2.1, 's'], east1: [8, 2, 0.9, 'e'], east2: [8, 4, 2.1, 'e'], north1: [3, 6, 0.9, 'n'], north2: [5, 6, 2.1, 'n'], west1: [0, 2.2, 0.8, 'w'], west2: [0, 4, 2.2, 'w'] };
  const FACES = { s: [[0, 0, 0], [0, -1, 0]], n: [[0, 6, 0], [0, 1, 0]], w: [[0, 0, 0], [-1, 0, 0]], e: [[8, 0, 0], [1, 0, 0]], r: [[0, 0, 2.7], [0, -1.9, 3]], q: [[0, 6, 2.7], [0, 1.9, 3]] };
  /** The marks a person would make: the points on faces turned toward the camera, inside the picture. */
  function marksOf(points, cams, px, rnd, seen) {
    const see = solver().kernel.see;
    return Object.keys(points).map((id) => { const marks = {}; cams.forEach((c, i) => { if (!seen(points[id], c)) return; const p = see(c, points[id]); if (p && p[0] > 0 && p[1] > 0 && p[0] < c.w && p[1] < c.h) marks[i] = [p[0] + px * rnd(), p[1] + px * rnd()]; }); return { id, marks }; });
  }
  const outside = (p, c) => p[3].split('').some((f) => { const [o, n] = FACES[f]; return (c.at[0] - o[0]) * n[0] + (c.at[1] - o[1]) * n[1] + (c.at[2] - o[2]) * n[2] > 0.5; });
  const asked = (cams, trust = 0.05, wrong = 1) => cams.map((c) => ({ w: c.w, h: c.h, f: c.f * wrong, trust }));
  /** The greatest and the middle miss, in metres, of points solved in the house's own axes. */
  function missesOf(got, truth) { const l = got.points.filter((p) => p.at).map((p) => dist(p.at, truth[p.id])).sort((x, y) => x - y); return { most: l[l.length - 1], mid: l[l.length >> 1], n: l.length }; }
  const FRAME = { origin: 'a', along: 'b', upright: [{ foot: 'a', top: 'A' }, { foot: 'b', top: 'B' }], level: [['a', 'b', 'c', 'd']] };
  const round8 = (f = 3000, k = 0) => [[-6, -8], [2, -11], [11, -8], [15, 1], [13, 12], [4, 16], [-6, 13], [-8, 3]].map(([x, y], i) => camera([x, y, 1.6], [4, 3, 1.8 + (i % 2) * 0.3], f, (i % 3 - 1) * 0.02, k));

  test('eight photos round a house, marked within a pixel, give its corners within centimetres', () => {
    const cams = round8(3000, -0.03); let worst = 0;
    for (const seed of [11, 12, 13]) {
      const got = solver().kernel.solve(Object.assign({ pictures: asked(cams, 0.05, 1.03), points: marksOf(HOUSE, cams, 1, noise(seed), outside), measures: [{ a: 'a', b: 'b', length: 8 }, { a: 'b', b: 'c', length: 6, check: true }] }, FRAME));
      assert_(got.cameras.every(Boolean), 'every photo was placed'); const m = missesOf(got, HOUSE); worst = Math.max(worst, m.most);
      assert_(m.n === Object.keys(HOUSE).length && m.most < 0.04, `every point within 4 cm, was ${m.most}`); assert_(got.px < 1.6, `the marks miss by about the noise, was ${got.px}`);
      assert_(Math.abs(got.measures[1].error) < 0.02 && Math.abs(got.measures[0].error) < 1e-6, 'the check measure is within 2 cm'); assert_(near(got.cameras[0].f, 3000, 45), `the focal length was found, ${got.cameras[0].f}`);
      got.cameras.forEach((c, i) => assert_(dist(c.at, cams[i].at) < 0.12, 'the cameras stand where they stood')); assert_(got.points.every((p) => p.sigma > 0 && p.sigma < 0.03), 'the uncertainty is told');
    }
    return `ok, worst ${(worst * 1000).toFixed(0)} mm`;
  });

  test('a wrong mark is named as the worst point and does not bend the rest', () => {
    const cams = round8(); const points = marksOf(HOUSE, cams, 0.7, noise(5), outside); const bad = points.find((p) => p.id === 'win2'); const k = Number(Object.keys(bad.marks)[0]); bad.marks[k] = [bad.marks[k][0] + 90, bad.marks[k][1] - 40];
    const got = solver().kernel.solve(Object.assign({ pictures: asked(cams), points, measures: [{ a: 'a', b: 'b', length: 8 }] }, FRAME)); const p = got.points.find((x) => x.id === got.worst);
    assert_(got.worst === 'win2' && p.picture === k && p.most > 40, 'the wrong mark is named, with its picture'); const rest = Object.assign({}, got, { points: got.points.filter((x) => x.id !== 'win2') }); assert_(missesOf(rest, HOUSE).most < 0.04, 'the rest stands');
  });

  test('two photos of a flat facade, and three with it, are solved through the plane', () => {
    const flat = Object.fromEntries(Object.entries(HOUSE).filter(([, p]) => p[3].includes('s'))); const cams = [camera([-3, -9, 1.6], [4, 0, 1.5], 3000), camera([10, -8, 1.7], [4, 0, 1.4], 3000), camera([3, -12, 1.6], [4, 0, 1.6], 3000)]; const all = () => true;
    for (const n of [2, 3]) {
      const got = solver().kernel.solve({ pictures: asked(cams.slice(0, n), 0.01), points: marksOf(flat, cams.slice(0, n), 0.7, noise(3 + n), all), measures: [{ a: 'a', b: 'b', length: 8 }], origin: 'a', along: 'b', upright: [{ foot: 'a', top: 'A' }, { foot: 'b', top: 'B' }], level: [] });
      const m = missesOf(got, HOUSE); assert_(m.most < (n === 2 ? 0.12 : 0.08), `${n} photos of a facade within ${m.most} m`); assert_(got.up === 'upright', 'up from the corners');
    }
  });

  test('a room from inside, wide-angle photos, needs no plumb line but takes the floor', () => {
    const W = 4.2; const L = 5.1; const H = 2.5; const room = { a: [0, 0, 0], b: [L, 0, 0], c: [L, W, 0], d: [0, W, 0], A: [0, 0, H], B: [L, 0, H], C: [L, W, H], D: [0, W, H], w1: [1.5, W, 0.9], w2: [2.9, W, 2.1], d1: [L, 1, 0], d2: [L, 1.9, 2.1], t1: [2, 2, 0.72], t2: [3.1, 2.7, 0.72] };
    const spots = [[0.4, 0.4], [L - 0.4, 0.5], [L - 0.5, W - 0.4], [0.5, W - 0.5], [2.4, 0.3], [2.4, W - 0.3]]; const cams = spots.map(([x, y]) => camera([x, y, 1.6], [L - x, W - y, 1.1], 1500, 0.01));
    const got = solver().kernel.solve({ pictures: asked(cams, 0.05, 0.98), points: marksOf(room, cams, 1, noise(8), () => true), measures: [{ a: 'a', b: 'b', length: L }], origin: 'a', along: 'b', upright: [], level: [['a', 'b', 'c', 'd']] });
    const m = missesOf(got, room); assert_(m.n === 14 && m.most < 0.03, `the room within 3 cm, was ${m.most} (${m.n})`); assert_(got.up === 'level', 'up from the floor');
  });

  test('marks that say too little are refused with a reason, and a photo without enough stays out', () => {
    const cams = round8(); const points = marksOf(HOUSE, cams, 0.5, noise(2), outside); const code = (f) => { try { f(); } catch (err) { return /** @type {any} */ (err).code; } return ''; };
    assert_(code(() => solver().kernel.solve({ pictures: asked(cams.slice(0, 2)), points: points.slice(0, 3), measures: [], upright: [], level: [] })) === 'shared', 'too few points in common');
    for (const p of points) if (!['a', 'A', 'r'].includes(p.id)) delete p.marks[7]; const got = solver().kernel.solve(Object.assign({ pictures: asked(cams), points, measures: [] }, FRAME)); assert_(got.cameras[7] === null && got.cameras.filter(Boolean).length === 7 && got.scale === null, 'one photo out, no scale');
  });

  test('three points give the camera, and the solved camera becomes a placement', () => {
    const { kernel, placementOf, focalOf } = solver(); const cam = camera([-5, -7, 2], [4, 3, 1.2], 2800, 0.03); const X = [HOUSE.a, HOUSE.B, HOUSE.r].map((p) => p.slice(0, 3)); const mv = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
    const got = kernel.perspective(X.map((x) => mv(cam.R, x.map((v, i) => v - cam.at[i]))), X); const true_ = got.some((c) => c.R.every((r, i) => r.every((v, j) => near(v, cam.R[i][j], 1e-5)))); assert_(true_, `the camera is one of ${got.length}`);
    const p = placementOf(cam); assert_(near(p.heading, Math.atan2(9, 10) * 180 / Math.PI, 1e-6) && p.tilt < 0 && near(Math.abs(p.roll), 0.03 * 180 / Math.PI, 1e-6), 'heading, tilt and roll'); assert_(near(p.fov, 2 * Math.atan(1500 / 2800) * 180 / Math.PI, 1e-9), 'field of view');
    const f = focalOf({ focalLength35: 26 }, 4032, 3024); assert_(near(f.f, 26 * Math.hypot(4032, 3024) / Math.hypot(36, 24), 3) && f.trust < 0.1 && focalOf(null, 4032, 3024).trust > 0.1, 'the focal length out of the photo');
  });

  test('the worker solves the same, and a signal stops it', async (assert) => {
    const cams = round8(); const task = Object.assign({ pictures: asked(cams), points: marksOf(HOUSE, cams, 0.5, noise(4), outside), measures: [{ a: 'a', b: 'b', length: 8 }] }, FRAME);
    const got = await solver().solve(task); assert.ok(missesOf(got, HOUSE).most < 0.03, 'solved in the worker'); await assert.throws(() => solver().solve({ pictures: [], points: [], measures: [] })); const stop = new AbortController(); stop.abort(); await assert.throws(() => solver().solve(task, stop.signal));
  });

  function assert_(v, m) { if (!v) throw new Error(m || 'not ok'); }
})();
