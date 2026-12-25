// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of drawing in layers read from map files (P-1506): what data/layer-kind tells from the record, what data/layer-new reads of
 * the values, a feature drawn and one changed with every other row as the file had it, the system asked for when the file names none,
 * shapes of several kinds and none, and the map view's question. Own test data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const geo = D.require('data/geo');
  const made = /** @type {string[]} */ ([]);
  const mods = () => D.ensure(['bearbeta'], () => ({ layerNew: D.require('data/layer-new'), kind: D.require('data/layer-kind') }));
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** @param {() => any} fn @param {number} ms @param {string} what */
  async function waitFor(fn, ms, what) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await wait(40); } }
  /** A layer as an importer leaves it: a name, the shape's type and the shape. @param {string} name @param {any[]} shapes GeoJSON, text or null @param {any} [importOptions] */
  async function layer(name, shapes, importOptions = {}) {
    const text = (/** @type {any} */ g) => (g && typeof g === 'object' ? JSON.stringify(g) : g);
    const meta = await datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'geometry_type', type: 'text' }, { name: 'geometry', type: 'text' }],
      rows: shapes.map((g, i) => ['objekt ' + (i + 1), g && g.type ? g.type : null, text(g)]), source: { kind: 'file', format: 'shapefile', fileName: name + '.zip' }, importOptions });
    made.push(meta.id); return meta;
  }
  const all = async (/** @type {string} */ id) => { const r = await (await datasets.ensureOpen(id)).engine.exec('select rowid, namn, geometry_type, geometry from data order by rowid'); return r[0] ? r[0].values : []; };
  const AREA = { type: 'Polygon', coordinates: [[[18.0123456789, 59.1], [18.02, 59.1], [18.02, 59.11], [18.0123456789, 59.1]]] };

  test('layer import: which datasets are map layers is told from the record alone, for one made in the app and one read from a map file', async (assert) => {
    const { kind } = await mods(); const from = (/** @type {any} */ source, /** @type {any} */ more) => kind.isLayer(Object.assign({ source }, more));
    assert.ok(from({ kind: 'new', format: 'kartlager' }) && from({ kind: 'file', format: 'fgb' }) && from({ kind: 'file', format: 'json', fileName: 'Parker.geojson' }) && from({ kind: 'paste', format: 'json' }, { importOptions: { features: true } }));
    assert.deepEqual([from({ kind: 'file', format: 'json', fileName: 'data.json' }), from({ kind: 'preset', format: 'geo' }), from({ kind: 'file', format: 'gml' }, { kind: 'plan' }), from(null)], [false, false, false, false]);
    assert.equal(D.require('data/open-in').isLayer, kind.isLayer, 'one rule for the lists and the drawing');
    const text = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { namn: 'A' }, geometry: AREA }] });
    const got = await D.require('io/importers/json').parse(new File([text], 'a.json'), {});
    assert.equal(got.meta.features, true, 'a JSON file of features says so');
  }, 60000);

  test('layer import: shapes of several kinds and none, one changed: its other corners and every other row stand as the file had them, and Ångra and Gör om hold', async (assert) => {
    const { layerNew } = await mods(); const line = '{"type": "LineString", "coordinates": [[18, 59], [18.1, 59.1]]}';
    const meta = await layer('Blandat', [AREA, line, null, '', { type: 'Point', coordinates: [18.5, 59.5] }]); const before = await all(meta.id);
    const got = await layerNew.read(meta.id); assert.deepEqual([got.column, got.type, got.kind, got.crs, got.multi], ['geometry', 'geometry_type', null, 'EPSG:4326', false], 'degrees are WGS 84');
    await assert.throws(() => layerNew.addFeature(meta.id, AREA), new RegExp(t('layers.draw.mixed').slice(0, 30)));
    const moved = JSON.parse(JSON.stringify(AREA)); moved.coordinates[0][2] = [18.03, 59.12];
    await layerNew.setGeometry(meta.id, 1, moved); const after = await all(meta.id);
    assert.deepEqual(JSON.parse(after[0][3]), { type: 'Polygon', coordinates: [[[18.0123456789, 59.1], [18.02, 59.1], [18.03, 59.12], [18.0123456789, 59.1]]] }, 'the corners left alone keep their numbers');
    assert.deepEqual([after[0].slice(0, 3), after.slice(1)], [before[0].slice(0, 3), before.slice(1)], 'nothing else is touched, not even its spaces');
    await assert.throws(() => layerNew.setGeometry(meta.id, 3, AREA), new RegExp(t('newlayer.err.geometry').slice(0, 25)));
    await layerNew.undo(meta.id); assert.deepEqual(await all(meta.id), before); await layerNew.redo(meta.id); assert.deepEqual(await all(meta.id), after);
  }, 60000);

  test('layer import: metres in no named system are not drawn in until the person says which, and a new feature is then written as the file\'s own', async (assert) => {
    const { layerNew } = await mods(); const own = { type: 'MultiPoint', coordinates: [[153000, 6580000, 12.5]] };
    const meta = await layer('Meter', [own, own]); const before = await all(meta.id);
    const got = await layerNew.read(meta.id); assert.deepEqual([got.kind, got.crs, got.named, got.multi], ['point', '', '', true]);
    await assert.throws(() => layerNew.addFeature(meta.id, { type: 'Point', coordinates: [18, 59] }), new RegExp(t('newlayer.err.crs.none').slice(0, 25)));
    await layerNew.setCrs(meta.id, '3011'); assert.deepEqual(await all(meta.id), before, 'the numbers stay');
    const now = await layerNew.read(meta.id); assert.deepEqual([now.crs, now.said], ['EPSG:3011', '3011']);
    const rowid = await layerNew.addFeature(meta.id, { type: 'Point', coordinates: [18.05, 59.33] }); const row = (await all(meta.id)).find((/** @type {any} */ r) => r[0] === rowid);
    const want = geo.fromWgs84(18.05, 59.33, 3011); const shape = JSON.parse(row[3]);
    assert.deepEqual([row[2], shape.type], ['MultiPoint', 'MultiPoint'], 'of the form the others have, with its type beside it'); assert.ok(Math.hypot(shape.coordinates[0][0] - want[0], shape.coordinates[0][1] - want[1]) < 0.002);
    const there = geo.toWgs84(own, 'EPSG:3011'); there.coordinates.push([18.06, 59.34, 0]); await layerNew.setGeometry(meta.id, 1, there);
    const changed = JSON.parse((await all(meta.id))[0][3]); assert.deepEqual([changed.coordinates[0], changed.coordinates[1][2]], [[153000, 6580000, 12.5], 12.5], 'the corner had, and the height of the one put in');
    await layerNew.undo(meta.id); await layerNew.undo(meta.id); assert.deepEqual(await all(meta.id), before);
    const strange = await layer('Okänt', [{ type: 'Point', coordinates: [500000, 200000] }], { crs: 'EPSG:27700' }); assert.deepEqual([(await layerNew.read(strange.id)).crs, (await layerNew.read(strange.id)).named], ['', 'EPSG:27700'], 'one the app cannot write is not guessed either');
    assert.ok(recipes.canRedo(meta.id));
  }, 60000);

  test('layer import: the map in Rita asks for the system in the inspector, and the tool comes when it is given', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    await mods(); const meta = await layer('Fråga', [{ type: 'Point', coordinates: [674000, 6580000] }]);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    const center = document.createElement('div'); center.style.cssText = 'width:900px; height:700px; display:flex; flex-direction:column;'; const right = document.createElement('div'); right.style.width = '320px'; const app = document.createElement('div');
    root.append(app, center, right); document.body.appendChild(root); let view = /** @type {any} */ (null);
    try {
      const shell = await D.require('app').start(app);
      view = D.require('ui/bearbeta/map-view').create(shell.ctx, { draw: true, onTable() {}, tileFactory: () => ({}) });
      await view.render(await datasets.get(meta.id), { center, right });
      const select = await waitFor(() => right.querySelector('[data-layer-crs]'), 20000, 'the question');
      assert.ok(right.querySelector('[data-layer-crs-ask]').textContent.includes(t('layer.draw.crs.ask')) && view.editor.hint().step === t('layer.draw.crs.hint'), 'why nothing can be drawn yet');
      assert.deepEqual(Object.keys(view.editor.barActions()).sort(), ['redo', 'undo'], 'no tool to draw with');
      select.value = '3006'; select.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => view.editor.barActions().drawPoint, 20000, 'the tool'); await waitFor(() => { const x = right.querySelector('[data-layer-crs]'); return x && x.value === '3006'; }, 10000, 'the system said, to put right');
      assert.equal((await datasets.get(meta.id)).importOptions.crs, 'EPSG:3006');
    } finally { if (view) view.destroy(); root.remove(); }
    return 'ok';
  }, 90000);

  test('layer import: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => null); assert.ok(true); });
})();
