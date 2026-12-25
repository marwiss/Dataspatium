// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what Mät tells about the ground and the roads (P-438): the slope and the sight along a line, the volumes and slopes of
 * an area, the shortest way along the lines of a layer, the heights read from a GeoTIFF of the workspace, what is measured saved as
 * a map layer, and the section in the inspector with a shape measured. Made-up data, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const E = 512000; const N = 6571000;
  const made = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const ll = (x, y) => geo.swerefToWgs84(E + x, N + y);
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const load = () => D.ensure(['bearbeta'], () => D.require('data/ground-measure'));
  /** A ground given by a function of metres east and north of the corner. */
  const groundBy = (f, cell = 1) => ({ cell, heightAt: (p) => { const q = geo.wgs84ToSweref(p[0], p[1]); return f(q[0] - E, q[1] - N); } });
  const box = (x, y, w, h) => [[ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)]];

  test('map ground: the slope along a line and the sight over a ridge, with the height the target must have', async (assert) => {
    const g = await load(); const line = [ll(0, 0), ll(200, 0)];
    const slope = g.along(line, groundBy((x) => 50 + x * 0.05));
    assert.ok(near(slope.length, 200, 0.3) && near(slope.mean, 5, 0.05) && near(slope.climb, 10, 0.05) && slope.fall < 0.01 && slope.missing === 0, JSON.stringify([slope.length, slope.mean, slope.climb, slope.fall]));
    const flat = g.sight(line, groundBy(() => 50));
    assert.ok(flat.visible && near(flat.eye, 1.7, 0) && flat.blocked === null, 'free over flat ground');
    // A ridge 5 m high half way: seen from 1.7 m, the target must reach 5 + (5 - 1.7) = 8.3 m to show over it.
    const ridge = g.sight(line, groundBy((x) => 50 + (Math.abs(x - 100) < 3 ? 5 : 0)));
    assert.ok(!ridge.visible && near(ridge.blocked.at, 97, 1.6) && near(ridge.needed, 8.5, 0.3), JSON.stringify([ridge.blocked && ridge.blocked.at, ridge.needed]));
    assert.ok(g.sight(line, groundBy((x) => 50 + (Math.abs(x - 100) < 3 ? 5 : 0)), { target: 9 }).visible, 'and is seen from there');
    assert.ok(g.sight(line, groundBy((x) => (x > 150 ? null : 50))).unknown, 'unknown where the target has no height');
    // The curvature over ten kilometres hides a low target.
    assert.ok(!g.sight([ll(0, 0), ll(10000, 0)], groundBy(() => 0, 20)).visible && g.sight([ll(0, 0), ll(10000, 0)], groundBy(() => 0, 20), { target: 5 }).visible, 'the earth is round');
    return 'ok';
  }, 60000);

  test('map ground: an area\'s volumes over and under a level, and its slopes', async (assert) => {
    const g = await load(); const rings = box(0, 0, 40, 20); const ground = groundBy((x) => 50 + x * 0.1);
    const v = await g.volume(rings, ground, 50);
    assert.ok(near(v.area, 800, 2) && near(v.over, 1600, 12) && v.under < 1, 'a wedge of 1 600 m³: ' + JSON.stringify([v.area, v.over, v.under]));
    const even = await g.volume(rings, ground);
    assert.ok(near(even.level, 52, 0.02) && near(even.over, even.under, 1) && near(even.over, 400, 5), 'balance at the mean height');
    const half = await g.volume(rings, groundBy((x) => (x > 20 ? null : 51)), 50);
    assert.ok(near(half.over, 400, 12) && half.missing > 0, 'what has no height is left out and counted');
    const s = await g.slopes(rings, ground);
    assert.ok(near(s.mean, 10, 0.2) && s.where && s.missing === 0, String(s.mean));
    return 'ok';
  }, 60000);

  test('map ground: the shortest way along lines, joined at a shared vertex and not where two only cross', async (assert) => {
    const g = await load();
    // A street east, one north from its middle vertex, and a bridge over the first without a vertex on it.
    const lines = [[ll(0, 0), ll(50, 0), ll(100, 0)], [ll(50, 0), ll(50, 80)], [ll(75, -40), ll(75, 40)]];
    const r = await g.route(lines, ll(0, 5), ll(53, 80));
    assert.ok(r.found && near(r.length, 130, 0.3) && near(r.toStart, 5, 0.1) && near(r.toEnd, 3, 0.1) && r.path.length === 3, JSON.stringify([r.length, r.toStart, r.toEnd, r.path && r.path.length]));
    assert.equal((await g.route(lines, ll(0, 0), ll(75, 40))).found, false, 'the bridge is not reached');
    const same = await g.route(lines, ll(10, 1), ll(40, 1));
    assert.ok(near(same.length, 30, 0.1), 'on one leg, straight along it');
    assert.equal(await g.route([], ll(0, 0), ll(1, 1)), null);
    return 'ok';
  }, 60000);

  test('map ground: heights from a GeoTIFF of the workspace, and what is measured saved as a map layer', async (assert) => {
    const g = await load(); await D.ensure(['raster'], () => null);
    const fx = D.require('tests/fixtures/geotiff');
    const file = fx.file({ width: 60, height: 50, bands: 1, bits: 32, format: 'float', geo: { res: 2, east: E - 10, north: N + 60, epsg: 3006 }, pixel: (x) => [50 + (x * 2 + 1 - 10) * 0.1] }, 'mark.tif');
    const raster = await D.require('data/raster').importFiles([file], {}, 'Mark prov'); made.push(raster.id);
    const ds = await datasets.get(raster.id);
    assert.equal(g.kindOf(ds), 'raster'); assert.deepEqual(g.candidates([ds, { id: 'x', kind: 'table', columns: [] }]).map((x) => x.id), [ds.id]);
    const a = ll(0, 0); const b = ll(40, 20); const ground = await g.groundOf(ds, [a[0], a[1], b[0], b[1]]);
    assert.ok(near(ground.heightAt(ll(20, 10)), 52, 0.02) && near(ground.heightAt(ll(20.7, 10)), 52.07, 0.02), 'between the pixels: ' + ground.heightAt(ll(20.7, 10)));
    assert.equal(ground.heightAt(ll(3000, 0)), null, 'none outside');
    await assert.throws(() => g.groundOf(ds, [10, 60, 10.01, 60.01]), /Mark prov/);
    const meta = await g.saveLayer([{ geometry: { type: 'LineString', coordinates: [ll(0, 0), ll(30, 0)] }, text: '30,00 m' }, { geometry: { type: 'LineString', coordinates: [ll(0, 0), ll(0, 10)] }, text: '10,00 m' }], 'Min mätning'); made.push(meta.id);
    const rows = (await (await datasets.ensureOpen(meta.id)).engine.exec('select * from data order by rowid'))[0].values;
    assert.equal(rows.length, 2); assert.ok(rows[0][0] === '30,00 m' && near(rows[0][1], 30, 0.05) && rows[0][2] === null, JSON.stringify(rows[0]));
    assert.ok(D.require('data/layer-new').isLayer(meta) && D.require('data/layer-new').kindOf(meta) === 'line');
    return 'ok';
  }, 60000);

  test('map ground: a surface of two large triangles gives its height at a place and round a house within one of them (G652, G659)', async (assert) => {
    await load(); const P = (id, x, y, z) => `<P id="${id}">${N + y} ${E + x} ${z}</P>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter"/></Units><CoordinateSystem epsgCode="3006"/><Surfaces><Surface name="Mark"><Definition surfType="TIN"><Pnts>${P(1, -500, -500, 0)}${P(2, 500, -500, 100)}${P(3, 500, 500, 100)}${P(4, -500, 500, 0)}</Pnts><Faces><F>1 2 3</F><F>1 3 4</F></Faces></Definition></Surface></Surfaces></LandXML>`;
    const importer = await D.ensure(['bearbeta', 'import'], () => D.require('io/import')); const surface = await importer.run(new File([xml], 'stor.xml'), { model: true }, null, 'Stor mark'); made.push(surface.id);
    const ground = D.require('data/plan-ground'); const list = [await datasets.get(surface.id)]; const said = (got, x, y) => got && Math.round(got.at(...ll(x, y)) * 10) / 10;
    const house = [[100, -300], [112, -300], [112, -292], [100, -292]]; const round = await ground.ofWorkspace(list, house.map(([x, y]) => ll(x, y)));
    assert.deepEqual([round && round.covered, said(round, 100, -300), said(round, 106, -296)], [4, 60, 60.6]);
    assert.equal(said(await ground.ofWorkspace(list, [ll(100, -300)]), 100, -300), 60, 'one place');
    return 'ok';
  }, 60000);

  test('map ground: the section offers what fits the shape measured, says its result and draws the way on the map', async (assert) => {
    await load();
    const roads = await datasets.create({ name: 'Vägar prov', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['A', JSON.stringify({ type: 'LineString', coordinates: [ll(0, 0), ll(50, 0)] })], ['B', JSON.stringify({ type: 'LineString', coordinates: [ll(50, 0), ll(50, 80)] })]] }); made.push(roads.id);
    const drawn = []; let measured = /** @type {any[]} */ ([]);
    const handle = { mark: (list, o) => { const m = { list, o, extent: [0, 0, 1, 1], remove() { drawn.splice(drawn.indexOf(m), 1); } }; drawn.push(m); return m; }, fitExtent() {} };
    const ctx = { ui: { dialog: { prompt: async () => 'Sparad mätning' }, toast: { show() {} } }, shell: { log() {}, activate() {} }, store: { set() {} } };
    const tool = D.require('ui/bearbeta/map-ground').create(ctx, { handle: () => handle, measured: () => measured, name: () => 'Kartan' });
    document.body.appendChild(tool.el);
    try {
      assert.ok(tool.el.querySelector('[data-ground-none]'), 'nothing measured yet');
      measured = [{ geometry: { type: 'LineString', coordinates: [ll(0, 0), ll(50, 80)] }, text: '94 m' }]; tool.refresh();
      await waitFor(() => tool.el.querySelector('[data-ground-do="route"]'), 5000, 'the choices');
      assert.ok(tool.el.querySelector('[data-ground-do="sight"]') && !tool.el.querySelector('[data-ground-do="volume"]'), 'a line\'s choices');
      tool.state.lines = roads.id;
      await tool.calculate('route');
      const kv = /** @type {any} */ (tool.el.querySelector('[data-ground-result="route"]'));
      assert.ok(kv && near(parseFloat(kv.items[0].value.replace(',', '.')), 130, 0.3), JSON.stringify(kv && kv.items));
      assert.equal(drawn.length, 1, 'the way on the map');
      tool.state.heights = made[0]; measured = [{ geometry: { type: 'Polygon', coordinates: box(0, 0, 40, 20) }, text: '800 m²' }]; tool.refresh();
      assert.equal(drawn.length, 0, 'another shape: the way goes'); assert.ok(tool.el.querySelector('[data-ground-do="volume"]') && !tool.el.querySelector('[data-ground-result]'));
      tool.state.level = '50'; await tool.calculate('volume');
      const items = /** @type {any} */ (tool.el.querySelector('[data-ground-result="volume"]')).items;
      assert.equal(items[0].label, t('ground.level')); assert.ok(/1.600/.test(items[1].value) || near(Number(items[1].value.replace(/[^0-9]/g, '')), 1600, 15), items[1].value);
      tool.state.level = 'x'; await tool.calculate('volume');
      assert.equal(/** @type {any} */ (tool.el.querySelector('[data-ground-error]')).textContent, t('ground.err.level'));
      await tool.save();
      const saved = (await datasets.list()).find((d) => d.name === 'Sparad mätning'); assert.ok(saved, 'saved as a layer'); made.push(saved.id);
    } finally { tool.destroy(); tool.el.remove(); }
    return 'ok';
  }, 60000);

  test('map ground: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of made) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  }, 30000);
})();
