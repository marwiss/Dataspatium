// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the exact input in Mät (P-418): the direction Shift locks, points written by coordinates, by length and direction and
 * by a difference, the corners as a table, and the tool on a map with written points and a line held square to an edge. Made-up
 * data, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const geo = D.require('data/geo');
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const load = (name) => D.ensure(['bearbeta'], () => D.require(name));

  test('measure exact: Shift locks to the edge started on, then to the last segment, else to north', async (assert) => {
    const lock = await load('ui/bearbeta/draw-lock');
    // An edge 30° up from east.
    const edge = [[0, 0], [100 * Math.cos(Math.PI / 6), 50]];
    const source = { forEachFeatureIntersectingExtent: (_e, f) => f({ getGeometry: () => ({ getCoordinates: () => edge }) }) };
    const on = [edge[1][0] / 2, 25];
    const dirOf = (p, q) => ((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI + 360) % 360;
    assert.ok(near(dirOf(on, lock.locked([on], [on[0] - 48, on[1] + 90], [source], 1)), 120, 1e-6), 'square to the edge');
    assert.ok(near(dirOf(on, lock.locked([on], [on[0] + 90, on[1] + 48], [source], 1)), 30, 1e-6), 'along the edge');
    assert.ok(near(dirOf([500, 500], lock.locked([[500, 500]], [503, 590], [source], 1)), 90, 1e-6), 'off the edge: north');
    assert.ok(near(dirOf([10, 20], lock.locked([[0, 0], [10, 20]], [-10, 31], [], 1)), dirOf([0, 0], [10, 20]) + 90, 1e-6), 'square to the last segment');
    assert.deepEqual(lock.locked([], [1, 2], [], 1), [1, 2], 'nothing drawn yet');
    // A corner tapped with no pointer moved after it: Draw's ring is not closed yet, and the corner is one given all the same.
    const ring = (list) => ({ getType: () => 'Polygon', getCoordinates: () => [list] });
    assert.deepEqual([lock.fixed(ring([[1, 1], [1, 1]])), lock.fixed(ring([[1, 1], [5, 5], [1, 1]])), lock.fixed(ring([[1, 1], [2, 2], [5, 5], [1, 1]]))], [[[1, 1]], [[1, 1]], [[1, 1], [2, 2]]], 'the corners given');
  });

  test('measure exact: a point by N and E, by a difference, and by a length that measures the same', async (assert) => {
    const exact = await load('ui/bearbeta/measure-exact');
    const measure = D.require('data/measure');
    const a = exact.pointAt(6571000, 512000, 3006);
    const p = geo.fromWgs84(a[0], a[1], 3006);
    assert.ok(near(p[0], 512000, 0.002) && near(p[1], 6571000, 0.002), JSON.stringify(p));
    const q = exact.offset(a, -30, 40, 3006); const b = geo.fromWgs84(q[0], q[1], 3006);
    assert.ok(near(b[0], 512040, 0.002) && near(b[1], 6570970, 0.002), JSON.stringify(b));
    const far = exact.polar(a, 1000, 60, 3006);
    const r = measure.measure({ kind: 'line', coords: [a, far], planCrs: 3006 });
    assert.ok(near(r.length, 1000, 0.003) && near(r.directions[0], 60, 0.001), `${r.length} m, ${r.directions[0]}°`);
    await assert.throws(() => exact.pointAt(6571000, 512000, 'EPSG:2154'), null); // a grid the app cannot convert is said
    assert.equal(exact.numberOf('6 571 000,25'), 6571000.25); assert.equal(exact.numberOf('\u221230'), -30); assert.ok(Number.isNaN(exact.numberOf('12 m')) && Number.isNaN(exact.numberOf('')));
  });

  test('measure exact: the corners of a line and of an area as a table', async (assert) => {
    const exact = await load('ui/bearbeta/measure-exact');
    const ll = (e, n) => geo.swerefToWgs84(512000 + e, 6571000 + n, 3006);
    const line = exact.tableOf({ type: 'LineString', coordinates: [ll(0, 0), ll(0, 100), ll(50, 100)] }, 3006);
    assert.equal(line.length, 3);
    assert.ok(near(line[0][1], 6571000, 0.002) && near(line[0][2], 512000, 0.002) && near(line[0][3], 100, 0.1) && near(line[1][3], 50, 0.1), JSON.stringify(line));
    assert.deepEqual([line[2][3], line[2][4]], [null, null], 'nothing after the last point');
    const area = exact.tableOf({ type: 'Polygon', coordinates: [[ll(0, 0), ll(0, 100), ll(50, 100), ll(0, 0)]] }, 3006);
    assert.ok(area.length === 3 && near(area[2][3], Math.hypot(50, 100), 0.1), 'an area comes back to its first corner: ' + JSON.stringify(area));
  });

  test('measure exact: on a map an area is written and kept as a table, and Shift holds a line square to an edge', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
    const mapMeasure = await load('ui/bearbeta/map-measure');
    const leaflet = D.require('viz/leaflet'); const olh = D.require('tests/ol-helpers');
    const ll = (e, n) => geo.swerefToWgs84(512000 + e, 6571000 + n, 3006);
    // A plot whose lower side rises 30 m over 100 m.
    const plot = [[ll(0, 0), ll(100, 30), ll(70, 130), ll(-30, 100), ll(0, 0)]];
    const meta = await datasets.create({ name: 'Provtomt', columns: [{ name: 'namn', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Tomt', JSON.stringify({ type: 'Polygon', coordinates: plot })]] });
    const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-10000px; top:0; width:700px; height:500px;'; document.body.appendChild(el);
    const side = document.createElement('div'); side.style.cssText = 'position:absolute; left:-10000px; top:0; width:320px;'; document.body.appendChild(side);
    const said = []; const made = [meta.id]; let hd = null; let tool = null;
    try {
      const chart = D.require('viz/charts').create('map', meta, 'Prov');
      chart.map = leaflet.defaultMap(await datasets.columns(meta.id), meta);
      hd = await D.require('viz/ol-map').create(el, chart, {});
      const ctx = { ui: { toast: { show: (m) => said.push(m) } }, shell: { log() {} }, store: { set() {} } };
      const over = []; tool = mapMeasure.create(ctx, { handle: () => hd, dataset: () => meta, sources: () => over });
      side.append(tool.block());
      const q = (s) => /** @type {any} */ (side.querySelector(s));
      assert.ok(!q('[data-measure-exact-toggle]'), 'no fields before a mode');
      tool.start('area');
      const press = (id) => { const b = q(`[data-measure-exact-${id}]`); (b.querySelector('button') || b).click(); };
      press('toggle');
      const write = (values) => { for (const [k, v] of Object.entries(values)) { const f = q(`[data-measure-exact-field="${k}"]`); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); } };
      write({ length: '40', direction: '90' }); press('polar');
      assert.equal(said.pop(), t('plan.edit.exact.err.first'), 'a length needs a point to start from');
      write({ n: '6571000', e: '512000' }); press('point');
      // An empty field says what it takes itself, not a northing (G632).
      const why = (k) => q(`[data-measure-exact-field="${k}"]`).error; write({ length: '', direction: '' }); press('polar'); assert.deepEqual([why('length'), why('direction')], [t('plan.edit.exact.err.length'), t('plan.edit.exact.err.direction')]); assert.ok(!/6578123/.test(why('length') + why('direction')));
      said.length = 0; write({ length: '40', direction: '90' }); press('polar');
      write({ dn: '20', de: '0' }); press('relative');
      assert.deepEqual(said, [], 'the points taken without a word');
      press('finish');
      const r = tool.result;
      assert.ok(r && r.kind === 'area' && r.vertices === 3 && near(r.area, 400, 1), JSON.stringify(r));
      const shot = q('[data-measure-table]'); (shot.querySelector('button') || shot).click();
      for (let i = 0; i < 100 && !said.length; i++) await new Promise((res) => setTimeout(res, 50));
      const table = (await datasets.list()).find((d) => d.name === t('measure.table.name', { plan: 'Provtomt' }));
      assert.ok(table && table.rowCount === 3, 'the table of corners: ' + said.join('; '));
      made.push(table.id); assert.ok(table.source.read.length && table.source.read.every((x) => made.includes(x)), 'the plan it was measured in: ' + JSON.stringify(table.source));
      const labels = (await datasets.columns(table.id)).map((c) => c.label); assert.ok(/SWEREF/.test(labels[1]) && labels[3].endsWith(`(${r.grid.label})`), 'the columns say the systems: ' + labels.join('; '));
      // An angle ends at its third point, written too.
      tool.start('angle');
      write({ n: '6571000', e: '512000' }); press('point');
      write({ length: '40', direction: '0' }); press('polar');
      write({ length: '30', direction: '90' }); press('polar');
      assert.ok(tool.result && near(tool.result.angle, 90, 0.01) && near(tool.result.legs[1], 30, 0.01), JSON.stringify(tool.result));
      // A line from the middle of the plot's lower side, clicked roughly square to it with Shift.
      tool.start('line');
      // Zoomed in to the side, as a person does: the map opens with the plot 20 px wide, where every click snaps to the same corner.
      const from = ll(50, 15); const view = { handle: hd };
      hd.map.getView().setCenter(hd.toMap(from)); hd.map.getView().setZoom(18);
      await olh.clickAt(view, from);
      // Another dataset over the map in the middle of the line (P-1074): Mät snaps to it too, and the line goes on.
      const snapped = () => hd.map.getInteractions().getArray().filter((x) => x instanceof hd.ol.interaction.Snap).length; const had = snapped();
      over.push(new hd.ol.source.Vector()); tool.resnap();
      assert.equal(snapped(), had + 1);
      over.pop(); tool.resnap();
      assert.equal(snapped(), had);
      const to = ll(50 - 13, 15 + 38);
      await olh.clickAt(view, to, true); await olh.clickAt(view, to, true);
      const line = tool.result;
      assert.ok(line && line.kind === 'line' && line.segments.length === 1 && near(line.length, 40, 3), JSON.stringify(line));
      const lower = D.require('data/measure').measure({ kind: 'line', coords: [plot[0][0], plot[0][1]], planCrs: 3006 }).directions[0];
      const off = Math.abs(((line.directions[0] - lower) % 90 + 90) % 90);
      assert.ok(Math.min(off, 90 - off) < 0.2, `square to the side: ${line.directions[0]}° against ${lower}°`);
    } finally {
      if (tool) tool.destroy();
      if (hd) hd.finalize();
      el.remove(); side.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 30000);

  test('measure exact: a field for how many takes whole numbers within its bounds, and says why another is not used', async (assert) => {
    const { counted } = await load('ui/bearbeta/measure-input'); const { t, formatNumber } = D.require('ui/i18n'); const set = [];
    const input = /** @type {any} */ (counted('Antal', 3, { min: 1, max: 20 }, (v) => set.push(v)));
    document.body.appendChild(input);
    try {
      const give = (v) => { input.value = v; input.dispatchEvent(new Event('change')); return input.error || ''; };
      const why = t('model.edit.exact.err.whole', { least: formatNumber(1), most: formatNumber(20) });
      assert.deepEqual([give('0'), give('21'), give('2.5'), give('')], [why, why, why, why]);
      assert.deepEqual(set, [], 'none of them used');
      assert.equal(give('5'), ''); assert.deepEqual(set, [5]);
    } finally { input.remove(); }
    return 'ok';
  });
})();
