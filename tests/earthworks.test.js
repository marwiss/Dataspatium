// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of cut and fill for many areas (P-413, data/earthworks, ui/bearbeta/map-earthworks): a sloping plane counted by hand against a
 * level, a level of its own, the balance and a planned surface; the volumes by plot; the bulking factor; the areas of a layer; the
 * dataset and the picture; and the section in the map's inspector. Made-up data, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const geo = D.require('data/geo'); const datasets = D.require('data/datasets');
  const E = 512000; const N = 6571000; const made = /** @type {string[]} */ ([]);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const load = () => D.ensure(['bearbeta'], () => D.require('data/earthworks'));
  const ll = (x, y) => geo.swerefToWgs84(E + x, N + y);
  const near = (assert, got, want, by, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= by, `${what}: ${got}, expected ${want} ± ${by}`);
  const box = (x, y, w, h) => [[ll(x, y), ll(x + w, y), ll(x + w, y + h), ll(x, y + h), ll(x, y)]];
  const area = (name, x, y, w, h, level = null) => ({ name, polygons: [box(x, y, w, h)], level });
  const heights = (f) => (p) => { const q = geo.wgs84ToSweref(p[0], p[1]); return f(q[0] - E, q[1] - N); };
  /** The ground 50 m in the west, rising one metre in ten to the east. */
  const slope = { heightAt: heights((x) => 50 + x / 10) };

  test('earthworks: a slope of one in ten counted by hand, to a level, balanced, and against a planned surface (P-413)', async (assert) => {
    const { compute } = await load();
    // 40 by 20 m from 50 to 54 m. At 51 m: cut from x = 10, a wedge of 30 m by 3 m, 20 m wide = 900; fill 10 m by 1 m by 20 m / 2 = 100.
    const given = await compute([area('A', 0, 0, 40, 20)], slope, { level: 51 });
    near(assert, given.total.cut, 900, 6, 'cut'); near(assert, given.total.fill, 100, 2, 'fill'); near(assert, given.total.area, 800, 2, 'area');
    assert.equal(given.areas[0].levelFrom, 'given');
    // Its own level goes before the common one: 54 m is all fill, 40 × 4 × 20 / 2 = 1 600.
    const own = await compute([area('A', 0, 0, 40, 20, 54), area('B', 0, 30, 40, 20)], slope, { level: 50 });
    near(assert, own.areas[0].fill, 1600, 8, 'own level'); near(assert, own.areas[0].cut, 0, 1, 'nothing over it'); near(assert, own.areas[1].cut, 1600, 8, 'the common level');
    const even = await compute([area('A', 0, 0, 40, 20)], slope);
    assert.equal(even.areas[0].levelFrom, 'balance'); near(assert, even.areas[0].level, 52, 0.02, 'the mean'); near(assert, even.total.cut, 400, 4, 'half the wedge'); near(assert, even.total.cut - even.total.fill, 0, 1, 'balanced');
    // A planned ground that lies 0.5 m under the west half's slope and 0.25 m over the east half's: 400 × 0.5 and 400 × 0.25.
    const planned = await compute([area('A', 0, 0, 40, 20, 99)], slope, { planned: heights((x) => 50 + x / 10 + (x < 20 ? -0.5 : 0.25)) });
    near(assert, planned.total.cut, 200, 5, 'down to the planned ground'); near(assert, planned.total.fill, 100, 3, 'up to it'); assert.deepEqual([planned.areas[0].levelFrom, planned.areas[0].level], ['planned', null]);
    const half = await compute([area('A', 0, 0, 40, 20)], { heightAt: heights((x) => (x < 20 ? 52 : null)) }, { level: 51 });
    near(assert, half.total.cut, 400, 8, 'only where the ground is known'); near(assert, half.total.missing, 400, 8, 'the rest is told');
    return 'ok';
  }, 60000);

  test('earthworks: the volumes by plot and the bulking factor in the table (P-413)', async (assert) => {
    const { compute, tableOf } = await load();
    const got = await compute([area('Hus', 0, 0, 40, 20)], slope, { level: 52, plots: [area('Tomt 1', -5, -5, 25, 40), area('Tomt 2', 20, -5, 10, 40)] });
    // West of x = 20 only fill, 20 × 2 × 20 / 2 = 400. From 20 to 30 cut 10 × 1 × 20 / 2 = 100, and the last 300 lie outside the plots.
    assert.deepEqual(got.plots.map((p) => p.name), ['Tomt 1', 'Tomt 2', '']);
    near(assert, got.plots[0].fill, 400, 5, 'plot 1'); near(assert, got.plots[1].cut, 100, 4, 'plot 2'); near(assert, got.plots[2].cut, 300, 6, 'outside');
    near(assert, got.plots.reduce((s, p) => s + p.cut, 0), got.total.cut, 0.01, 'nothing lost');
    const table = tableOf(got, 1.25); const at = (name) => table.columns.findIndex((c) => c.name === name);
    near(assert, table.rows[0][at('schakt_los_m3')], 500, 6, '400 m³ in the ground, loose'); assert.equal(table.rows.length, 4);
    assert.equal(table.rows[3][at('geometri')], null, 'outside the plots has no shape'); assert.ok(table.rows.every((r) => r.length === table.columns.length));
    assert.ok(!tableOf(got, null).columns.some((c) => /svall|los/.test(c.name)), 'no factor assumed');
    return 'ok';
  }, 60000);

  test('earthworks: the section reads a layer and heights, counts, and saves a dataset and a picture (P-413)', async (assert) => {
    await load(); await D.ensure(['raster'], () => null);
    const file = D.require('tests/fixtures/geotiff').file({ width: 60, height: 50, bands: 1, bits: 32, format: 'float', geo: { res: 2, east: E - 10, north: N + 60, epsg: 3006 }, pixel: (x) => [50 + (x * 2 + 1 - 10) * 0.1] }, 'schakt.tif');
    const raster = await D.require('data/raster').importFiles([file], {}, 'Mark schakt'); made.push(raster.id);
    const shape = (rings) => JSON.stringify({ type: 'Polygon', coordinates: rings });
    const layer = await datasets.create({ name: 'Terrasser prov', columns: [{ name: 'namn', type: 'text' }, { name: 'plan', type: 'number' }, { name: 'geometri', type: 'text' }], rows: [['Hus A', 51, shape(box(0, 0, 40, 20))], ['Hus B', null, shape(box(0, 25, 40, 20))]] }); made.push(layer.id);
    const said = []; const ctx = { ui: { toast: { show: (m) => said.push(m) } }, shell: { log() {}, activate() {} }, store: { set() {} } };
    const tool = D.require('ui/bearbeta/map-earthworks').create(ctx, { dataset: () => layer, measured: () => [] });
    document.body.appendChild(tool.el);
    try {
      assert.equal(tool.section().id, 'earthworks');
      await waitFor(() => tool.el.querySelector('[data-earthworks-run]'), 5000, 'the choices');
      assert.equal(tool.state.areas, layer.id, 'the layer shown first');
      Object.assign(tool.state, { heights: raster.id, column: 'plan', level: '50', factor: '1,2' });
      await tool.calculate();
      assert.equal(tool.state.error, '');
      const got = tool.state.result.got; near(assert, got.areas[0].cut, 900, 10, 'the column\'s level'); near(assert, got.areas[1].cut, 1600, 15, 'the common level');
      assert.ok(tool.el.querySelector('[data-earthworks-areas="2"]') && !/earthworks\./.test(tool.el.textContent), tool.el.textContent);
      await tool.save('data'); await tool.save('picture');
      assert.equal(said.length, 2, tool.state.error);
      const kept = (await datasets.list()).filter((d) => d.source && d.source.tool === 'earthworks'); made.push(...kept.map((d) => d.id));
      const table = kept.find((d) => d.kind !== 'raster'); const picture = kept.find((d) => d.kind === 'raster');
      for (const d of [table, picture]) for (const x of [layer.id, raster.id]) assert.ok(D.require('data/project-ties').refs(d).includes(x), 'the layer and the heights: ' + JSON.stringify(d.source));
      const rows = (await (await datasets.ensureOpen(table.id)).engine.exec('select namn, niva_m, svallfaktor, geometri from data order by rowid'))[0].values;
      assert.deepEqual(rows.map((r) => r.slice(0, 3)), [['Hus A', 51, 1.2], ['Hus B', 50, 1.2]]); assert.equal(JSON.parse(rows[0][3]).type, 'Polygon');
      assert.ok(picture && picture.raster.files[0].placed && picture.raster.attribution === D.t('earthworks.picture.ground', { ground: 'Mark schakt' }) && picture.description.startsWith(D.t('earthworks.picture.colours', { depth: '|' }).split('|')[0]) && /\d/.test(picture.description), 'the picture on the map, its source on the map and its colours in the description (P-2609): ' + picture.raster.attribution + ' | ' + picture.description);
      // The picture: red in the east of the first house, where it is dug, and clear between the houses.
      const works = await load(); const pic = await works.picture(got, tool.state.result.ground, { side: 100 }); near(assert, pic.deepest, 4, 0.1, 'the deepest');
      const bitmap = await createImageBitmap(pic.blob); const canvas = Object.assign(document.createElement('canvas'), { width: pic.width, height: pic.height }); const g = canvas.getContext('2d'); g.drawImage(bitmap, 0, 0);
      const px = (x, y) => Array.from(g.getImageData(Math.round(x * pic.width), Math.round(y * pic.height), 1, 1).data);
      assert.ok(px(0.95, 0.8)[0] > px(0.95, 0.8)[2] && px(0.95, 0.8)[3] === 255 && px(0.5, 0.5)[3] === 0, JSON.stringify([px(0.95, 0.8), px(0.5, 0.5)]));
      tool.state.areas = '#measured'; await tool.calculate(); assert.equal(tool.state.error, D.t('earthworks.err.measured'));
      tool.state.areas = layer.id; tool.state.factor = '9'; await tool.calculate(); assert.equal(tool.state.error, D.t('earthworks.err.factor'));
    } finally { tool.destroy(); tool.el.remove(); await datasets.flushSaves(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);
})();
