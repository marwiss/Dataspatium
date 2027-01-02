// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a point cloud against a model (P-239; analysis/cloud-core, cloud-checks, ui/kinds/cloud-card): the nearest distance against
 * one counted by brute force, the judgement by P95 with stray points, a moved, a hidden and a rightly placed element, a cloud laid by
 * its coordinate system in a turned model, the table, and the card over a LAS file and a small IFC model; and a phone's scanned
 * surface with a place given by hand (P-155). Made-up points only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 15000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** Repeatable numbers from 0 to 1. */
  const dice = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
  const boxOf = (id, x, y, z, dx, dy, dz) => ({ id, pos: new Float64Array([x, y, z, x + dx, y, z, x + dx, y + dy, z, x, y + dy, z, x, y, z + dz, x + dx, y, z + dz, x + dx, y + dy, z + dz, x, y + dy, z + dz]),
    ix: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) });
  const same = [1, 0, 0, 0, 1, 0, 0];
  const base = { frame: same, ok: 0.02, warn: 0.05, reach: 0.15, few: 30 };

  test('cloud checks: the nearest surface, as counted by trying every one (P-239)', async (assert) => {
    const { core } = await D.ensure(['analysera'], () => ({ core: D.require('analysis/cloud-core') }));
    const r = dice(7);
    // Boxes: the distance to a box is known without any triangle.
    const boxes = Array.from({ length: 60 }, (_x, i) => [i + 1, r() * 20, r() * 20, r() * 5, 0.2 + r() * 3, 0.2 + r() * 3, 0.2 + r() * 3]);
    const items = boxes.map((b) => boxOf(.../** @type {[number, number, number, number, number, number, number]} */ (b)));
    const outside = (p, b) => Math.hypot(...[0, 1, 2].map((k) => Math.max(b[1 + k] - p[k], 0, p[k] - b[1 + k] - b[4 + k])));
    const distance = (p, b) => { const d = outside(p, b); return d > 0 ? d : Math.min(...[0, 1, 2].flatMap((k) => [p[k] - b[1 + k], b[1 + k] + b[4 + k] - p[k]])); };
    const pts = Array.from({ length: 3000 }, () => [r() * 24 - 1, r() * 24 - 1, r() * 9 - 1]);
    const want = new Map(items.map((x) => [x.id, { n: 0, sum: 0, max: 0 }]));
    let given = 0;
    for (const p of pts) {
      let best = Infinity; let who = null;
      for (const b of boxes) { const d = distance(p, b); if (d < best) { best = d; who = b[0]; } }
      if (best <= 0.5) { given++; const w = want.get(who); w.n++; w.sum += best; w.max = Math.max(w.max, best); }
    }
    const got = core.compute(Object.assign({}, base, { items, points: Float64Array.from(pts.flat()), reach: 0.5 }));
    assert.equal(got.near, given, 'the points within the reach');
    for (const e of got.elements) { const w = want.get(e.id); assert.ok(e.n === w.n && near(e.mean * e.n, w.sum) && near(e.max, w.max), `element ${e.id}: ${e.n} ${e.mean} against ${w.n} ${w.sum / w.n}`); }
    return given + ' points';
  });

  /** Points on the side y = `y` of a wall, `n` of them, moved by `off` along y with some noise. */
  const face = (r, n, x0, x1, y, z1, off, noise = 0.004) => Array.from({ length: n }, () => [x0 + r() * (x1 - x0), y + off + (r() - 0.5) * noise, 0.3 + r() * (z1 - 0.6)]);

  test('cloud checks: within, warning and outside by P95, too few and none, and the table (P-239)', async (assert) => {
    const { checks, core } = await D.ensure(['analysera'], () => ({ checks: D.require('analysis/cloud-checks'), core: D.require('analysis/cloud-core') }));
    const r = dice(11);
    const items = [boxOf(1, 0, 0, 0, 4, 0.2, 3), boxOf(2, 10, 0, 0, 4, 0.2, 3), boxOf(3, 20, 0, 0, 4, 0.2, 3), boxOf(4, 30, 0, 0, 4, 0.2, 3), boxOf(5, 40, 0, 0, 4, 0.2, 3)];
    const pts = [].concat(face(r, 960, 0, 4, 0, 3, -0.005), face(r, 40, 0, 4, 0, 3, -0.1), face(r, 500, 10, 14, 0, 3, -0.035), face(r, 500, 20, 24, 0, 3, -0.08), face(r, 10, 30, 34, 0, 3, 0), [[2, -5, 1], [500, 500, 0]]);
    const raw = core.compute(Object.assign({}, base, { items, points: Float64Array.from(pts.flat()) }));
    const by = new Map(raw.elements.map((e) => [e.id, e]));
    assert.deepEqual([1, 2, 3, 4, 5].map((id) => by.get(id).status), ['within', 'warning', 'outside', 'few', 'none'], 'four stray points in a hundred decide nothing');
    assert.deepEqual([raw.points, raw.inside, raw.near], [2012, 2010, 2010], 'the two far off are not the model\'s');
    assert.ok(near(by.get(3).p95, 0.082, 0.001) && near(by.get(3).shift[1], -0.08, 0.001) && near(by.get(3).shift[0], 0, 0.001), JSON.stringify(by.get(3)));
    const rows = new Map([[3, { guid: 'g3', typ: 'IfcWall', namn: 'V3', storey: 'Plan 1' }]]);
    const res = checks.resultOf(raw, { rows, seconds: 1 });
    const of = (id) => res.checks.find((c) => c.id === id);
    assert.deepEqual(['C01', 'C02', 'C03'].map((id) => [of(id).status, of(id).count]), [['fail', 1], ['fail', 1], ['info', 2]]);
    assert.equal(res.judged, 3);
    const table = checks.tableOf(res); const col = (n) => table.columns.findIndex((c) => c.name === n);
    assert.deepEqual([table.rows.length, table.rows[0][col('guid')], table.rows[0][col('andel_utanfor')]], [5, 'g3', 100], 'the farthest first');
    assert.ok(near(table.rows[0][col('dy_mm')], -80, 1) && table.rows.every((x) => x.length === table.columns.length) && !table.columns.some((c) => /cloudcheck/.test(c.label)));
  });

  test('cloud checks: a cloud in SWEREF 99 is laid on a model turned and placed on the map (P-239)', async (assert) => {
    const { checks, core, geo } = await D.ensure(['analysera'], () => ({ checks: D.require('analysis/cloud-checks'), core: D.require('analysis/cloud-core'), geo: D.require('data/geo') }));
    const a = 0.4; const toTM = (x, y) => [674000 + Math.cos(a) * x - Math.sin(a) * y, 6580000 + Math.sin(a) * x + Math.cos(a) * y];
    const place = { toTM, z0: 12 }; const r = dice(3);
    const own = face(r, 400, 0, 4, 0, 3, -0.03);
    for (const code of [3006, 3011]) {
      const pts = own.map((p) => { const tm = toTM(p[0], p[1]); const ll = geo.swerefToWgs84(tm[0], tm[1], 3006); const q = code === 3006 ? tm : geo.fromWgs84(ll[0], ll[1], code); return [q[0], q[1], p[2] + 12]; });
      const raw = core.compute(Object.assign({}, base, { items: [boxOf(1, 0, 0, 0, 4, 0.2, 3)], points: Float64Array.from(pts.flat()), frame: checks.frameOf(place, code, [0, 0]) }));
      assert.ok(raw.near === 400 && near(raw.elements[0].shift[1], -0.03, 0.002) && near(raw.elements[0].shift[0], 0, 0.002), code + ': ' + JSON.stringify(raw.elements[0]));
    }
    assert.equal(checks.frameOf(null, 3006), null, 'a model without a place');
    assert.deepEqual(checks.frameOf(null, null), same, 'a cloud without a system is in the model\'s own coordinates');
  });

  test('cloud checks: a scanned surface gets even points, and a scan placed by hand lies as the 3D view draws it (P-155)', async (assert) => {
    const { checks, core, links } = await D.ensure(['analysera', 'draw'], () => ({ checks: D.require('analysis/cloud-checks'), core: D.require('analysis/cloud-core'), links: D.require('data/model-links') }));
    const m = (format, x = {}) => ({ id: format, kind: 'model', model: Object.assign({ format }, x) });
    const list = [m('ifc'), m('obj', { triangles: 2, geometry: 'mesh' }), m('e57', { points: 9, triangles: 0 }), m('ply', { splats: 3, points: 3 }), m('las'), m('usd', { triangles: 0 }), Object.assign(m('laz'), { trashed: true })];
    assert.deepEqual(checks.cloudsOf(list).map((d) => d.id), ['e57', 'las', 'obj'], 'point clouds first, then surfaces, no splats');
    // A wall's side as two triangles 30 mm out: 4 by 2 metres is 20 000 points, two centimetres apart.
    const wall = [[0, -0.03, 0.5], [4, -0.03, 0.5], [4, -0.03, 2.5], [0, -0.03, 2.5], [90, 0, 0], [99, 0, 0], [99, 9, 0]];
    const triangles = Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6]);
    const items = [boxOf(1, 0, 0, 0, 4, 0.2, 3)];
    const own = core.compute(Object.assign({}, base, { items, points: Float64Array.from(wall.flat()), triangles }));
    assert.ok(Math.abs(own.points - 20000) <= 1 && own.near === own.points, 'the triangle far off gets none: ' + own.points);
    assert.ok(near(own.elements[0].p95, 0.03, 0.001) && own.elements[0].status === 'warning' && near(own.elements[0].shift[1], -0.03, 1e-6), JSON.stringify(own.elements[0]));
    const few = core.compute(Object.assign({}, base, { items, points: Float64Array.from(wall.flat()), triangles, most: 500 }));
    assert.ok(Math.abs(few.points - 500) <= 1, 'never more than asked for: ' + few.points);
    // The same matrix as the view's: a point of the scan by both ways, whichever way is up in it.
    const place = { up: 'front', scale: 0.001, turn: 30, x: 5, y: -2, z: 1 };
    for (const facts of [{ up: 'z', origin: [100, 200, 3] }, { up: 'y', origin: [100, 200, 3] }, { up: 'z' }]) {
      const M = links.movedMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1], place); const v = [1200, 340, -560]; const o = facts.origin || [0, 0, 0];
      const w = [0, 1, 2].map((r) => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r]);
      // As data/terrain-source meshOf gives the point: Z up, its origin added.
      const p = facts.up === 'y' ? [v[0] + o[0], -(v[2] + o[2]), v[1] + o[1]] : [v[0] + o[0], -v[2] + o[1], v[1] + o[2]];
      const r = checks.placedBy(M, facts); const got = [0, 1, 2].map((k) => r[k * 4] * p[0] + r[k * 4 + 1] * p[1] + r[k * 4 + 2] * p[2] + r[k * 4 + 3]);
      assert.ok(near(got[0], w[0]) && near(got[1], -w[2]) && near(got[2], w[1]), JSON.stringify([facts, got, w]));
    }
  });

  test('cloud checks: the fit finds how far a scan of a room lies off, past a wall built elsewhere and furniture (P-835)', async (assert) => {
    const { core } = await D.ensure(['analysera'], () => ({ core: D.require('analysis/cloud-core') }));
    const items = [boxOf(1, -0.2, -0.2, 0, 6.4, 0.2, 2.5), boxOf(2, -0.2, 4, 0, 6.4, 0.2, 2.5), boxOf(3, -0.2, 0, 0, 0.2, 4, 2.5), boxOf(4, 6, 0, 0, 0.2, 4, 2.5), boxOf(5, -0.2, -0.2, -0.3, 6.4, 4.4, 0.3)];
    /** The room's inside, the wall at y = 0 built 60 mm off, and furniture; laid wrong by a move and a turn about (3, 2). */
    const scan = (sides, off, turn, furniture) => {
      const r = dice(7); const noise = () => (r() + r() - 1) * 0.006; const c = Math.cos(turn); const s = Math.sin(turn);
      const at = { 1: () => [r() * 6, noise() - 0.06, r() * 2.5], 2: () => [r() * 6, 4 + noise(), r() * 2.5], 3: () => [noise(), r() * 4, r() * 2.5], 4: () => [6 + noise(), r() * 4, r() * 2.5], 5: () => [r() * 6, r() * 4, noise()] };
      const pts = sides.flatMap((k) => Array.from({ length: 4000 }, at[k])).concat(Array.from({ length: furniture }, () => [1 + r() * 2, 0.1 + r(), r() * 0.9]));
      return Float64Array.from(pts.flatMap(([x, y, z]) => [c * (x - 3) - s * (y - 2) + 3 + off[0], s * (x - 3) + c * (y - 2) + 2 + off[1], z + off[2]]));
    };
    const fit = (points) => core.compute(Object.assign({}, base, { items, points, reach: 0.5, fit: true })).fit;
    const f = fit(scan([1, 2, 3, 4, 5], [0.12, -0.08, 0.05], 0.026, 4000));
    // Where the room's middle comes back to, the turn undone.
    const c = Math.cos(f.turn); const s = Math.sin(f.turn); const p = [3.12 - f.about[0], 1.92 - f.about[1]];
    const back = [f.about[0] + c * p[0] - s * p[1] + f.move[0], f.about[1] + s * p[0] + c * p[1] + f.move[1], 0.05 + f.move[2]];
    assert.ok(near(f.turn, -0.026, 0.0005) && near(back[0], 3, 0.002) && near(back[1], 2, 0.002) && near(back[2], 0, 0.002), JSON.stringify([f, back]));
    assert.ok(f.after.middle < 0.005 && f.before.middle > 0.05 && f.after.within > f.before.within, JSON.stringify(f));
    assert.deepEqual(f.loose, [false, false, false, false]);
    const one = fit(scan([2], [0.02, 0.05, 0.01], 0, 0));
    assert.ok(one.loose[0] && one.loose[2] && !one.loose[1] && !one.loose[3] && near(one.move[1], -0.05, 0.002) && Math.abs(one.move[0]) < 0.005, 'one wall says nothing along itself: ' + JSON.stringify(one));
    const still = fit(scan([1, 2, 3, 4, 5], [0, 0, 0], 0, 0));
    assert.ok(Math.hypot(...still.move) < 0.001 && Math.abs(still.turn) < 0.0002, 'the wall built elsewhere does not pull: ' + JSON.stringify(still));
    assert.equal(fit(Float64Array.from([3, 2, 1.2, 3, 2.1, 1.2])).move, undefined, 'too few points');
  });

  test('cloud checks: a phone\'s OBJ in millimetres, linked and placed by hand, is measured against the model (P-155)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'telefon.ifc' });
    m.contain(m.storeys[0], [m.add(`IFCWALL('${m.G()}',$,'Vagg',$,$,#${m.place(2, 0.1)},#${m.box(4, 0.2, 3)},$,.STANDARD.)`)]);
    const datasets = D.require('data/datasets'); const run = D.require('io/import').run; const made = [];
    try {
      const { checks, links } = await D.ensure(['kontrollera', 'draw'], () => ({ checks: D.require('analysis/cloud-checks'), links: D.require('data/model-links') }));
      const ds = await run(m.file(), { format: 'model' }, null, 'Telefonhus'); made.push(ds.id);
      // Y up in millimetres, with the wall's side at the scan's own zero: 1 metre east of the wall's corner and 50 mm off after the place.
      const obj = ['v 0 500 0', 'v 2000 500 0', 'v 2000 2500 0', 'v 0 2500 0', 'f 1 2 3', 'f 1 3 4'].join('\n');
      const scan = await run(new File([obj], 'rum.obj'), {}, null, 'Telefonskanning'); made.push(scan.id);
      assert.ok(checks.cloudsOf(await datasets.list()).some((d) => d.id === scan.id), 'offered as a scan');
      let said = ''; await checks.run(ds.id, { cloudId: scan.id }).catch((err) => { said = err.message; });
      assert.equal(said, D.t('cloudcheck.err.away.own'), 'without a place its millimetres are metres');
      await links.write(ds.id, [scan.id]); await links.setPlace(ds.id, scan.id, { up: '', scale: 0.001, turn: 0, x: 1, y: -0.01, z: 0 });
      const r = await checks.run(ds.id, { cloudId: scan.id });
      assert.deepEqual([r.byHand, r.surface, r.placed, r.elements.length, r.elements[0].status], [true, true, false, 1, 'within'], JSON.stringify(r.elements));
      assert.ok(near(r.elements[0].shift[1], -0.01, 0.001) && r.elements[0].n > 9000, JSON.stringify(r.elements[0]));
      // Laid by eye, a little off and askew: the fit says so without moving it, and lays it when told, with the way back (P-835).
      const eye = { up: '', scale: 0.001, turn: 1, x: 1, y: -0.07, z: 0 }; await links.setPlace(ds.id, scan.id, eye);
      const f = await checks.fit(ds.id, { cloudId: scan.id });
      assert.deepEqual((await links.places(ds.id))[scan.id], eye, 'nothing moved yet');
      assert.ok(f.better && f.sure && near(f.turn, -1, 0.05) && near(f.after.middle, 0, 0.001) && f.loose[0] && f.loose[2], JSON.stringify(f));
      const back = await checks.lay(ds.id, scan.id, f.place); const fitted = await checks.run(ds.id, { cloudId: scan.id });
      assert.ok(fitted.elements[0].status === 'within' && fitted.elements[0].max < 0.002, JSON.stringify(fitted.elements));
      assert.equal((await checks.fit(ds.id, { cloudId: scan.id })).better, false, 'and then it lies as well as it can');
      await back(); assert.deepEqual((await links.places(ds.id))[scan.id], eye, 'put back');
      await links.write(ds.id, []);
      said = ''; await checks.run(ds.id, { cloudId: scan.id }).catch((err) => { said = err.message; });
      assert.equal(said, D.t('cloudcheck.err.away.own'), 'a scan no longer linked is not where it was placed');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  /** A LAS 1.2 file of point format 0 to the millimetre. */
  function lasOf(pts) {
    const b = new Uint8Array(227 + pts.length * 20); const v = new DataView(b.buffer);
    b.set([0x4c, 0x41, 0x53, 0x46]); b[24] = 1; b[25] = 2; v.setUint16(94, 227, true); v.setUint32(96, 227, true); v.setUint16(105, 20, true); v.setUint32(107, pts.length, true);
    for (let k = 0; k < 3; k++) { v.setFloat64(131 + k * 8, 0.001, true); v.setFloat64(179 + k * 16, Math.max(...pts.map((p) => p[k])), true); v.setFloat64(187 + k * 16, Math.min(...pts.map((p) => p[k])), true); }
    pts.forEach((p, i) => { for (let k = 0; k < 3; k++) v.setInt32(227 + i * 20 + k * 4, Math.round(p[k] * 1000), true); b[227 + i * 20 + 15] = 6; });
    return new File([b], 'skanning.las');
  }

  test('cloud checks: the card compares a LAS file with a model and makes the table (P-239)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'moln.ifc' });
    const wall = (x, name) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place(x + 2, 0.1)},#${m.box(4, 0.2, 3)},$,.STANDARD.)`);
    const ids = [wall(0, 'Ratt'), wall(10, 'Fel'), wall(20, 'Dold')];
    m.contain(m.storeys[0], ids);
    const datasets = D.require('data/datasets'); const run = D.require('io/import').run; const made = [];
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await run(m.file(), { format: 'model' }, null, 'Molnhus'); made.push(ds.id);
      const r = dice(5); const pts = face(r, 300, 0, 4, 0, 3, 0).concat(face(r, 300, 10, 14, 0, 3, -0.08));
      const cloud = await run(lasOf(pts), { format: 'las' }, null, 'Skanning'); made.push(cloud.id);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.filter((d) => made.includes(d.id)).length === 2, 5000, 'the datasets');
      // From the cloud itself: no checks of a building, but the way to the one of points against a model, with the cloud chosen (G803).
      shell.store.set({ selectedId: cloud.id }); shell.activate('kontrollera');
      const way = /** @type {any} */ (await waitFor(() => root.querySelector('[data-card="cloud-from"] [data-cloud-from-open]'), 10000, 'the way to the check'));
      assert.ok(!root.querySelector('[data-model-checks], [data-check-row]'), 'no list of building checks');
      const models = /** @type {any} */ (root.querySelector('[data-cloud-from-model]')); assert.ok(models.options.some((/** @type {any} */ o) => o.value === ds.id) && !models.options.some((/** @type {any} */ o) => o.value === cloud.id)); models.value = ds.id;
      (way.querySelector('button') || way).click();
      const opened = /** @type {any} */ (await waitFor(() => root.querySelector('[data-cloud-pick]'), 10000, 'the check, open')); assert.deepEqual([shell.store.get().selectedId, opened.value], [ds.id, cloud.id]);
      const card = await D.require('tests/open-check').open(root, 'cloud');
      const pick = /** @type {any} */ (card.querySelector('[data-cloud-pick]')); pick.value = cloud.id; pick.dispatchEvent(new Event('change'));
      const press = (q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      press('[data-cloud-run]');
      await waitFor(() => card.querySelector('[data-cloud-counts], [data-cloud-error]'), 30000, 'the result');
      assert.ok(!card.querySelector('[data-cloud-error]'), card.textContent);
      const count = (id) => card.querySelector(`[data-cloud-check="${id}"]`).getAttribute('data-cloud-count');
      assert.deepEqual([count('C01'), count('C03')], ['1', '1'], card.textContent);
      assert.ok(card.querySelector(`[data-cloud-check="C01"] [data-cloud-example="${ids[1]}"]`) && card.querySelector('[data-cloud-placed="own"]'), 'the moved wall, in the model\'s own coordinates');
      assert.ok(!/cloudcheck\./.test(card.textContent), 'every text is there');
      // Another limit than the answer's is told of, until it is the answer's again (P-3308).
      { const other = /** @type {any} */ (card.querySelector('[data-cloud-other]')); const warn = /** @type {any} */ (card.querySelector('[data-cloud-warn]')); const set = (/** @type {string} */ v) => { warn.value = v; warn.dispatchEvent(new Event('change')); }; const was = warn.value;
        assert.ok(other.hidden, 'the answer is of what is chosen'); set(String(Number(was) + 5)); assert.ok(!other.hidden && other.textContent.includes('Skanning') && other.textContent.includes(was), other.textContent); set(was); assert.ok(other.hidden); }
      // Passa in asks before anything is moved, and links the scan when it is (P-835).
      const { checks, links } = await D.ensure(['kontrollera', 'draw'], () => ({ checks: D.require('analysis/cloud-checks'), links: D.require('data/model-links') })); const real = checks.fit;
      const place = Object.assign({}, links.NO_PLACE, { y: 0.01 });
      checks.fit = async () => ({ place, move: [0, 0.01, 0], distance: 0.01, turn: -0.25, before: { middle: 0.03, within: 0.2 }, after: { middle: 0.004, within: 0.7 }, loose: [true, false, false, true], points: 500, better: true, sure: false, ok: 0.02 });
      try {
        const answer = async (yes) => { press('[data-cloud-fit]'); const d = await waitFor(() => { const b = document.querySelector('dialog[open] [data-cloud-fit-said]'); return b && b.closest('dialog'); }, 10000, 'the question');
          assert.ok(d.querySelector('[data-cloud-fit-loose]') && d.querySelector('[data-cloud-fit-unsure]') && !/cloudcheck\./.test(d.textContent), d.textContent);
          const bs = d.querySelectorAll('.dm-dialog-actions dm-button'); /** @type {HTMLElement} */ (Array.from(bs).find((b) => (b.getAttribute('variant') === 'primary') === yes).querySelector('button')).click(); await waitFor(() => !d.open, 5000, 'answered'); };
        await answer(false); await wait(100);
        assert.deepEqual([await links.read(ds.id), await links.places(ds.id)], [[], {}], 'no: nothing is moved or linked');
        await answer(true);
        await waitFor(async () => (await links.places(ds.id))[cloud.id], 5000, 'the place');
        assert.deepEqual([await links.read(ds.id), (await links.places(ds.id))[cloud.id]], [[cloud.id], place]);
        await waitFor(() => card.querySelector('[data-cloud-placed="hand"]'), 30000, 'compared again where it lies');
      } finally { checks.fit = real; }
      { const kept = await D.require('tests/card-table').save(assert, shell, () => press('[data-cloud-table]'), ds, { name: 'Avvikelser', title: D.t('cloudcheck.title'), rows: 3, columns: 15 }); made.push(kept.id); }
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
