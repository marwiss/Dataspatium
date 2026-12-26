// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the sources made in Inhämta's Skapa källor (PLAN 12 e): a new table (data/field-collect, filled with add_row and
 * edit_cell in Bearbeta), a new map layer (data/layer-new, drawn on the map with ui/bearbeta/layer-draw and simulated clicks, in
 * the layer's own coordinate system) and a new detailed plan (data/plan-new createDetailed, provisions from data/plan-catalog,
 * the area operations of data/plan-edit, the plan editor's bar, and io/exporters/detaljplan read back by the importer into the same
 * plan). Every change is undone with the app's undo. The forms are found in the group Skapa källor and by deep links. Nothing is
 * fetched and nothing is asked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const geo = D.require('data/geo');
  const collect = D.require('data/field-collect');
  const layerNew = D.require('data/layer-new');
  const catalog = D.require('data/plan-catalog');
  const planEdit = D.require('data/plan-edit');
  const made = [];
  const keep = (meta) => { made.push(meta.id); return meta; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const rowsOf = async (id, sql) => { const hd = await datasets.ensureOpen(id); const r = await hd.engine.exec(sql); return r[0] ? r[0].values : []; };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  /**
   * Avsluta formen on the plan map, unless OpenLayers has closed the shape itself (a slow Firefox may take a click as one on the
   * first point). @param {HTMLElement} root
   */
  /**
   * The plan map fitted to a box [lon, lat] to [lon, lat], again until the view keeps its map: a change of the dataset draws the
   * map anew a moment later, fitted to the whole plan, and clicks after that would land in a view far wider than meant.
   * @param {any} view the plan view @param {number[]} sw @param {number[]} ne
   */
  async function fitView(view, sw, ne) {
    for (let i = 0; i < 20; i++) {
      const hd = view.handle;
      hd.view.fit(D.require('tests/ol-helpers').extentOf(view, sw, ne), { duration: 0 });
      hd.map.renderSync();
      await wait(300);
      if (view.handle === hd) return;
    }
    throw new Error('the plan map never settled');
  }
  /** Avsluta formen, in the tool's section of the inspector or in the small panel over the bar under 1100 px (B-154). */
  async function finishShape(box) {
    const drawing = () => !!box.center.querySelector('.dm-plan-view[data-plan-drawing]');
    const finish = await waitFor(() => box.right.querySelector('[data-plan-draw-finish]') || box.center.querySelector('[data-plan-draw-finish]') || (drawing() ? null : 'closed'), 6000, 'Avsluta formen');
    if (finish !== 'closed') click(finish);
  }
  const B = 'f9e056a6-cda8-4b92-a15d-dc70d61dfa36';
  const NOCK = 'ee5f8de3-89b0-479a-a5cb-7439d40623e8';
  /** A square in SWEREF 99 TM as WGS 84, as a plan keeps its areas. */
  const square = (e, n, side) => geo.toWgs84({ type: 'Polygon', coordinates: [[[e, n], [e + side, n], [e + side, n + side], [e, n + side], [e, n]]] }, 'EPSG:3006');
  /** A host for a view in Bearbeta: the centre and the inspector. */
  function host() {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px;';
    el.append(center, right); document.body.appendChild(el);
    return { el, center, right };
  }
  const click = (el) => /** @type {any} */ (el).click();

  test('create sources: a new table takes its columns and types per line, is filled with Ny rad and cells, and the steps are undone', async (assert) => {
    assert.deepEqual(collect.parseColumns('plats\nantal: heltal\n\ndatum: date\nnot: vad: text'), [{ name: 'plats', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'datum', type: 'date' }, { name: 'not: vad', type: 'text' }], 'name, or name: type in the UI\'s words or the internal ones');
    await assert.throws(() => collect.createEmpty('Tom', '  \n'), new RegExp(t('field.err.nocolumns').slice(0, 12)));
    const meta = keep(await collect.createEmpty('Ny inventering', 'plats\nantal: heltal', { source: { kind: 'new', format: 'tabell' } }));
    assert.equal(meta.rowCount, 0); assert.equal(meta.source.format, 'tabell');
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => [c.name, c.type]), [['plats', 'text'], ['antal', 'integer']]);
    const first = await recipes.apply(meta.id, 'add_row', { values: '{}' });
    await recipes.apply(meta.id, 'edit_cell', { rowid: first.rowid, column: 'plats', value: 'Ån' });
    await recipes.apply(meta.id, 'edit_cell', { rowid: first.rowid, column: 'antal', value: '3' });
    const second = await recipes.apply(meta.id, 'add_row', { values: JSON.stringify({ plats: 'Bron', antal: '7' }) });
    assert.equal(second.rowid, first.rowid + 1, 'the next rowid');
    assert.deepEqual(await rowsOf(meta.id, 'select plats, antal from data order by rowid'), [['Ån', 3], ['Bron', 7]]);
    await assert.throws(() => recipes.apply(meta.id, 'add_row', { values: JSON.stringify({ okand: 1 }) }), /okand/);
    // A row removed comes back with its values and its rowid; a row added goes again.
    await recipes.apply(meta.id, 'delete_row', { rowid: first.rowid });
    assert.deepEqual(await rowsOf(meta.id, 'select plats from data order by rowid'), [['Bron']]);
    await recipes.undo(meta.id);
    assert.deepEqual(await rowsOf(meta.id, 'select rowid, plats, antal from data order by rowid'), [[first.rowid, 'Ån', 3], [second.rowid, 'Bron', 7]], 'put back where it was');
    await recipes.undo(meta.id);
    assert.deepEqual(await rowsOf(meta.id, 'select plats from data'), [['Ån']], 'the second row undone');
    await datasets.flushSaves();
    return 'ok';
  }, 30000);

  test('create sources: a new map layer keeps its features in its own system, and its changes are steps that are undone', async (assert) => {
    const s = layerNew.settings({});
    assert.deepEqual([s.crs, s.geometry, s.name, s.columns], ['EPSG:3006', 'point', t('newlayer.default.name.point'), []], 'SWEREF 99 TM, points');
    assert.equal(layerNew.settings({ crs: 'EPSG:4326' }).crs, 'EPSG:4326', 'WGS 84');
    assert.equal(layerNew.settings({ crs: 'SWEREF99 18 00' }).crs, 'EPSG:3011', 'a local zone by its name');
    await assert.throws(() => layerNew.settings({ crs: 'EPSG:3021' }), /3021/);
    assert.deepEqual(layerNew.settings({ columns: 'namn\ngeometri\nantal: heltal' }).columns.map((c) => c.name), ['namn', 'antal'], 'the geometry column is the layer\'s own');
    const meta = keep(await layerNew.create({ name: 'Träd', geometry: 'point', columns: 'art\nhöjd: decimaltal' }));
    assert.ok(layerNew.isLayer(meta) && layerNew.kindOf(meta) === 'point' && meta.importOptions.crs === 'EPSG:3006');
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => [c.name, c.type]), [['art', 'text'], ['höjd', 'number'], ['geometri', 'text']]);
    assert.ok(D.require('viz/leaflet').mapDefault(await datasets.columns(meta.id)) && await D.require('viz/leaflet').drawable(meta.id), 'opens as a map');
    const rowid = await layerNew.addFeature(meta.id, { type: 'Point', coordinates: [18.07, 59.33] }, { art: 'Ek' });
    const [g0, art] = (await rowsOf(meta.id, 'select geometri, art from data'))[0];
    const want = geo.wgs84ToSweref(18.07, 59.33, 3006);
    const p0 = JSON.parse(g0).coordinates;
    assert.ok(near(p0[0], want[0], 0.001) && near(p0[1], want[1], 0.001) && art === 'Ek', 'metres in SWEREF 99 TM: ' + g0);
    await assert.throws(() => layerNew.addFeature(meta.id, { type: 'LineString', coordinates: [[18, 59], [18.1, 59.1]] }), new RegExp(t('newlayer.geometry.point')));
    await layerNew.setGeometry(meta.id, rowid, { type: 'Point', coordinates: [18.08, 59.34] });
    await layerNew.deleteFeature(meta.id, rowid);
    assert.equal((await datasets.get(meta.id)).rowCount, 0);
    await layerNew.undo(meta.id);
    assert.deepEqual(await rowsOf(meta.id, 'select art from data'), [['Ek']], 'the removed feature is back');
    await layerNew.undo(meta.id);
    assert.equal((await rowsOf(meta.id, 'select geometri from data'))[0][0], g0, 'the place before the move');
    // WGS 84 keeps degrees, a local zone its own metres.
    const wgs = keep(await layerNew.create({ geometry: 'polygon', crs: 'EPSG:4326' }));
    await layerNew.addFeature(wgs.id, { type: 'Polygon', coordinates: [[[18, 59], [18.01, 59], [18.01, 59.01], [18, 59]]] });
    assert.deepEqual(JSON.parse((await rowsOf(wgs.id, 'select geometri from data'))[0][0]).coordinates[0][1], [18.01, 59]);
    await datasets.flushSaves();
    return 'ok';
  }, 30000);

  test('create sources: a map layer drawn with simulated clicks gets its line, point and move in the system chosen', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const consent = D.require('platform/consent');
    const asked = [];
    consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false, remember: false }; });
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const box = host();
    let view = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const olh = D.require('tests/ol-helpers');
      // Another dataset shown over the map (ui/viz/map-overlays), reduced to what the map view asks of it.
      const over = /** @type {any[]} */ ([]); const heard = new Set();
      const overlays = { attach: async () => {}, detach() {}, clear() {}, bounds: () => null, sections: () => [], features: () => null, selected: null, shown: [], snapSources: () => over.slice(), onDrawn: (fn) => { heard.add(fn); return () => heard.delete(fn); } };
      const open = async (meta) => {
        if (view) view.destroy();
        view = D.require('ui/bearbeta/map-view').create(shell.ctx, { onTable() {}, overlays, tileFactory: () => ({}) });
        await view.render(await datasets.get(meta.id), { center: box.center, right: box.right });
        click(await waitFor(() => box.center.querySelector('[data-layer-edit="start"]'), 5000, 'Rita i lagret'));
        await waitFor(() => box.center.querySelector('dm-view-bar [data-layer-draw], dm-view-bar [data-view-tool="editMenu"]') && view.handle && view.editor.editing, 10000, 'the drawing tools in the bar');
      };
      /** The map around a place [lon, lat], close enough for clicks a few hundred metres apart; the clicks land within two pixels. */
      const around = (lon, lat) => { view.handle.map.getView().fit(olh.extentOf(view, [lon - 0.02, lat - 0.01], [lon + 0.03, lat + 0.015]), { duration: 0 }); view.handle.map.renderSync(); return 2 * view.handle.map.getView().getResolution(); };
      // A line in SWEREF 99 18 00: three clicks and Avsluta formen.
      const line = keep(await layerNew.create({ name: 'Stig', geometry: 'line', crs: 'EPSG:3011' }));
      await open(line);
      const bar = box.center.querySelector('dm-view-bar');
      assert.ok(!box.center.querySelector('[data-map-hint]').hidden, 'what to do next on the line over the bar');
      assert.deepEqual(['drawPoint', 'drawLine', 'drawArea'].filter((id) => typeof bar.actions[id] === 'function'), ['drawLine'], 'the layer\'s kind only');
      const tol = around(18.05, 59.33);
      await olh.tool(box.center, 'drawLine');
      await waitFor(() => view.editor.drawing && view.handle.el.getAttribute('data-layer-drawing') === 'line', 3000, 'drawing');
      const at = [[59.33, 18.05], [59.335, 18.06], [59.332, 18.07]];
      const ol = view.handle.ol; const snaps = () => view.handle.map.getInteractions().getArray().filter((x) => x instanceof ol.interaction.Snap); const own = snaps().length;
      await olh.clickAt(view, [at[0][1], at[0][0]]);
      // A dataset shown over the layer in the middle of the line (P-1331): its corner takes the next click, and the line goes on.
      const px = view.handle.map.getView().getResolution(); const [x, y] = view.handle.toMap([at[1][1], at[1][0]]); const corner = [x + 4 * px, y];
      over.push(new ol.source.Vector({ features: [new ol.Feature(new ol.geom.Point(corner))] })); for (const fn of heard) fn();
      assert.equal(snaps().length, own + 1, 'Rita i lagret snaps to it too');
      for (const [lat, lon] of at.slice(1)) await olh.clickAt(view, [lon, lat]);
      const taken = view.editor.half().corners[1]; const there = view.handle.toLonLat(corner);
      assert.ok(near(taken[0], there[0], 1e-6) && near(taken[1], there[1], 1e-6), 'the corner is the other dataset\'s: ' + taken + ' against ' + there);
      over.pop(); for (const fn of heard) fn(); assert.equal(snaps().length, own, 'taken off again');
      const seen = view.handle.map.getView().getResolution();
      click(await waitFor(() => box.center.querySelector('[data-layer-draw-finish]'), 3000, 'Avsluta formen'));
      await waitFor(async () => (await datasets.get(line.id)).rowCount === 1, 10000, 'the line saved');
      const g = JSON.parse((await rowsOf(line.id, 'select geometri from data'))[0][0]);
      assert.equal(g.type, 'LineString');
      assert.equal(g.coordinates.length, 3, 'three points');
      at.forEach(([lat, lon], i) => { const w = geo.wgs84ToSweref(lon, lat, 3011); assert.ok(near(g.coordinates[i][0], w[0], 3 * tol) && near(g.coordinates[i][1], w[1], tol), `point ${i + 1} in SWEREF 99 18 00: ${g.coordinates[i]}`); });
      await waitFor(() => box.right.querySelector('[data-layer-feature]'), 8000, 'the new feature chosen');
      assert.ok(Math.abs(view.handle.map.getView().getResolution() / seen - 1) < 1e-6, 'the map stays where it was drawn in');
      // A point with one click, then moved and the move undone.
      const point = keep(await layerNew.create({ name: 'Brunnar', geometry: 'point', columns: 'namn' }));
      await open(point);
      const tol2 = around(11.97, 57.7);
      await olh.tool(box.center, 'drawPoint');
      await waitFor(() => view.editor.drawing, 3000, 'drawing a point');
      await olh.clickAt(view, [11.97, 57.7]);
      await waitFor(async () => (await datasets.get(point.id)).rowCount === 1, 10000, 'the point saved');
      const before = (await rowsOf(point.id, 'select geometri from data'))[0][0];
      const w0 = geo.wgs84ToSweref(11.97, 57.7, 3006);
      assert.ok(near(JSON.parse(before).coordinates[0], w0[0], tol2), 'in SWEREF 99 TM: ' + before);
      const feature = await waitFor(() => box.right.querySelector('[data-layer-feature]'), 8000, 'the point chosen');
      assert.ok(feature.querySelector('[data-layer-value="namn"]') || await waitFor(() => feature.querySelector('[data-layer-value="namn"]'), 3000, 'its values'), 'its values to change');
      click(await waitFor(() => box.right.querySelector('[data-layer-shape-edit="move"]'), 3000, 'Flytta'));
      await waitFor(() => view.editor.copy, 3000, 'the copy to move');
      view.editor.copy.feature.getGeometry().setCoordinates(view.handle.toMap([11.98, 57.71]));
      click(await waitFor(() => box.right.querySelector('[data-layer-shape-save]'), 3000, 'Spara formen'));
      await waitFor(async () => (await rowsOf(point.id, 'select geometri from data'))[0][0] !== before, 10000, 'the point moved');
      const moved = JSON.parse((await rowsOf(point.id, 'select geometri from data'))[0][0]).coordinates;
      const w1 = geo.wgs84ToSweref(11.98, 57.71, 3006);
      assert.ok(near(moved[0], w1[0], 0.002) && near(moved[1], w1[1], 0.002), 'moved in SWEREF 99 TM: ' + moved);
      await olh.tool(box.center, 'undo');
      await waitFor(async () => (await rowsOf(point.id, 'select geometri from data'))[0][0] === before, 10000, 'the move undone');
      await olh.tool(box.center, 'redo');
      await waitFor(async () => (await rowsOf(point.id, 'select geometri from data'))[0][0] !== before, 10000, 'the move done again');
      click(await waitFor(() => box.center.querySelector('[data-layer-edit="done"]'), 5000, 'Klar'));
      await waitFor(() => !/** @type {any} */ (box.center.querySelector('dm-view-bar')).actions.drawPoint && box.center.querySelector('[data-map-hint]').hidden, 5000, 'out of drawing mode');
      assert.ok(!asked.length, 'nothing asked');
    } finally {
      if (view) view.destroy();
      consent.setAsker(null);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      box.el.remove(); root.remove();
    }
    return 'ok';
  }, 90000);

  test('create sources: a new detailed plan gets its boundary and provisions from the catalogue, and its export reads back the same plan', async (assert) => {
    const planNew = D.require('data/plan-new');
    const exporter = D.require('io/exporters/detaljplan');
    const importer = D.require('io/importers/detaljplan');
    assert.equal(planNew.detailedSettings({}).crs, 'EPSG:3006');
    await assert.throws(() => planNew.detailedSettings({ crs: 'EPSG:4326' }), /4326/);
    // The common provisions ship with the app, in force.
    const uses = await catalog.common('anvandning'); const props = await catalog.common('egenskap');
    assert.equal(uses.length, catalog.COMMON.anvandning.length, 'every common use is in the catalogue'); assert.equal(props.length, catalog.COMMON.egenskap.length);
    assert.ok(uses.concat(props).every(catalog.isCurrent), 'all in force'); assert.ok(uses.every((e) => e.typ === 'anvandning') && props.every((e) => e.typ === 'egenskap'));
    const meta = keep(await planNew.createDetailed({ name: 'Strandängen', beteckning: 'DP 2026:9', kommunkod: '1880', crs: 'EPSG:3010', syfte: 'Bostäder vid stranden' }));
    const info = meta.plan;
    assert.deepEqual([meta.kind, info.slag, info.kommun, info.kommunkod, info.crs, info.typ, info.format, meta.rowCount], ['plan', 'detaljplan', 'Örebro', '1880', 'EPSG:3010', 'detaljplan', 'detaljplan-ny', 0]);
    assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), D.require('data/plan').DP_COLUMNS.map((c) => c.name), 'the columns a detailed plan is read into');
    const ex = D.require('io/export');
    assert.ok(ex.formatsFor(await datasets.get(meta.id)).some((f) => f.id === 'plan-detaljplan'), 'offered for a detailed plan');
    assert.ok(!ex.formatsFor({ kind: 'plan', plan: { slag: 'oversiktsplan' } }).some((f) => f.id === 'plan-detaljplan') && !ex.formatsFor({ kind: 'plan', plan: { slag: 'detaljplan', land: 'DK' } }).some((f) => f.id === 'plan-detaljplan'), 'not for a comprehensive or a Danish plan');
    await assert.throws(() => exporter.build(meta.id), new RegExp(t('plan.dp.export.err.boundary').slice(0, 16)));
    const boundary = await planEdit.addProvision(meta.id, { objekttyp: 'planomrade', geometry: square(512000, 6571000, 300) });
    assert.equal(boundary, info.objektid, 'the plan area is the plan\'s own object');
    const use = await planEdit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: square(512000, 6571000, 200), entry: await catalog.get(B), etikett: 'Nya bostäder nära stranden.' });
    const nock = await planEdit.addProvision(meta.id, { objekttyp: 'egenskap', geometry: square(512020, 6571020, 80), entry: await catalog.get(NOCK), values: { 'höjd': '12' } });
    const bEntry = await catalog.get(B);
    await assert.throws(() => planEdit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: { type: 'LineString', coordinates: [[15.2, 59.27], [15.21, 59.28]] }, entry: bEntry }), new RegExp(t('layers.mark.polygon')));
    const byId = async (id) => { const hd = await datasets.ensureOpen(meta.id); const r = await hd.engine.exec('select beteckning, formulering, katalogreferens, farg, varde, vardetyp, enhet, egenskaper, etikett from data where objektid = ?', [id]); return r[0].values[0]; };
    assert.deepEqual((await byId(use)).slice(0, 4), ['B', 'Bostäder', B, 'Gul'], 'Bostäder from the catalogue');
    const n = await byId(nock);
    assert.deepEqual(n.slice(0, 7), ['h', 'Högsta nockhöjd är 12 meter.', NOCK, null, '12', 'max', 'meter'], 'the variable filled in');
    assert.equal(JSON.parse(n[7]).formuleringsmall, 'Högsta nockhöjd är [höjd:decimaltal] meter.', 'the template kept');
    assert.deepEqual(planEdit.valuesIn(JSON.parse(n[7]).formuleringsmall, n[1]), { 'höjd': '12' }, 'and read back from the text');
    // The value changed, then undone; an area removed and put back.
    const entry = await catalog.get(NOCK);
    await planEdit.editArea(meta.id, nock, planEdit.provisionFields(entry, { 'höjd': '9,5' }, JSON.parse(n[7])));
    assert.equal((await byId(nock))[1], 'Högsta nockhöjd är 9,5 meter.');
    await planEdit.undo(meta.id);
    assert.equal((await byId(nock))[1], 'Högsta nockhöjd är 12 meter.', 'the change undone');
    // Its heights (P-515): between two, then upwards from one, in the exchange form as a body and as a surface; undone.
    const facts0 = (await byId(use))[7];
    await assert.throws(() => planEdit.heightFields('12', '8', ''), new RegExp(t('plan.dp.heights.err.order').slice(0, 16)));
    await assert.throws(() => planEdit.heightFields('tolv', '', ''), /tolv/);
    assert.deepEqual(planEdit.heightFields('', '+20,5', '{"symbol":"x","vertikalAvgransning":"nedåt"}'), { underkant: '', overkant: 20.5, egenskaper: '{"symbol":"x","vertikalAvgransning":"uppåt"}' }, 'an upper edge alone delimits upwards');
    const heightsOf = async () => { const hd = await datasets.ensureOpen(meta.id); return (await hd.engine.exec('select underkant, overkant from data where objektid = ?', [use]))[0].values[0]; };
    const useGeometry = async () => (await exporter.build(meta.id)).features.find((f) => f.id === use).properties;
    await planEdit.editArea(meta.id, use, planEdit.heightFields('4,7', '32', facts0));
    assert.deepEqual(await heightsOf(), [4.7, 32], 'the edges kept as numbers');
    assert.equal((await useGeometry()).bestammelsegeometri[0].geometri.typ, 'kropp', 'a body between them');
    await planEdit.editArea(meta.id, use, planEdit.heightFields('4,7', '', facts0));
    const open = await useGeometry();
    assert.deepEqual([await heightsOf(), open.vertikalAvgransning, open.bestammelsegeometri[0].geometri.dimension], [[4.7, null], 'nedåt', 3], 'a lower edge alone');
    await planEdit.undo(meta.id); await planEdit.undo(meta.id);
    assert.deepEqual(await heightsOf(), [null, null], 'undone');
    await planEdit.deleteArea(meta.id, use);
    assert.equal((await datasets.get(meta.id)).rowCount, 2);
    await planEdit.undo(meta.id);
    assert.deepEqual((await byId(use)).slice(0, 3), ['B', 'Bostäder', B], 'the area put back');
    assert.deepEqual((await datasets.ensureOpen(meta.id)).meta.plan.antal, { anvandning: 1, egenskap: 1, planomrade: 1 }, 'the counts per object type');
    // Exported in the plan's system and read back: the same plan.
    const built = await exporter.build(meta.id);
    assert.equal(built['feature:mediatyp'], exporter.MEDIA_TYPE);
    assert.deepEqual(built.features.map((f) => f.properties['feature:typ']), ['detaljplan', 'användningsbestämmelse', 'egenskapsbestämmelse']);
    const planGeom = built.features[0].properties.plangeometri[0].geometri;
    assert.equal(planGeom.koordinatsystemPlan, 'EPSG:3010');
    const corner = square(512000, 6571000, 300).coordinates[0][0]; const inZone = geo.wgs84ToSweref(corner[0], corner[1], 3010);
    assert.ok(near(planGeom.position.coordinates[0][0][0], inZone[0], 0.001) && near(planGeom.position.coordinates[0][0][1], inZone[1], 0.001), 'metres in SWEREF 99 16 30: ' + planGeom.position.coordinates[0][0]);
    assert.deepEqual(built.features[2].properties.bestammelsevarde, [{ datatyp: 'decimaltal', variabelvarde: '12', beskrivning: 'höjd', vardetyp: 'max', enhet: 'meter' }]);
    const file = new File([await exporter.toBlob(meta.id)], 'strandangen.geojson', { type: 'application/geo+json' });
    const back = keep(await importer.importFile(file, {}, 'Strandängen igen'));
    for (const k of ['slag', 'objektid', 'beteckning', 'namn', 'syfte', 'kommun', 'kommunkod', 'typ', 'datumPaborjat', 'crs']) assert.equal(back.plan[k], info[k], 'the plan\'s ' + k);
    const cols = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'katalogreferens', 'kod', 'kategori', 'underkategori', 'anvandningsform', 'varde', 'vardetyp', 'enhet', 'underkant', 'overkant', 'farg', 'status', 'etikett', 'egenskaper', 'geometri'];
    const all = async (id) => (await rowsOf(id, `select ${cols.join(', ')} from data order by objektid`)).map((r) => {
      const o = {}; cols.forEach((c, i) => { o[c] = r[i] === null || r[i] === undefined ? '' : r[i]; });
      const e = o.egenskaper ? JSON.parse(o.egenskaper) : {}; delete e.objektversion; delete e.versionGiltigFran; delete e.geometrimetadata; o.egenskaper = e;
      return o;
    });
    const a = await all(meta.id); const b = await all(back.id);
    assert.equal(b.length, a.length, 'as many objects');
    a.forEach((x, i) => {
      const y = b[i];
      for (const c of cols) if (c !== 'geometri' && c !== 'egenskaper') assert.equal(y[c], x[c], `${x.objekttyp} ${c}`);
      assert.deepEqual(y.egenskaper, x.egenskaper, x.objekttyp + ' facts');
      const p = JSON.parse(x.geometri).coordinates[0]; const q = JSON.parse(y.geometri).coordinates[0];
      assert.ok(p.length === q.length && p.every((c, j) => near(c[0], q[j][0], 1e-7) && near(c[1], q[j][1], 1e-7)), x.objekttyp + ' geometry within a centimetre');
    });
    await datasets.flushSaves();
    return 'ok';
  }, 60000);

  test('create sources: the detailed plan\'s bar draws its boundary and a use with a common provision, and the step is undone', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const planNew = D.require('data/plan-new');
    const consent = D.require('platform/consent');
    const asked = [];
    consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false, remember: false }; });
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const box = host();
    let view = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = keep(await planNew.createDetailed({ name: 'Ritad detaljplan' }));
      view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, tileFactory: () => ({}) });
      await view.render(await datasets.get(meta.id), { center: box.center, right: box.right });
      click(await waitFor(() => box.center.querySelector('[data-plan-edit="start"]'), 8000, 'Redigera planen'));
      const exportMenu = /** @type {any} */ (box.center.querySelector('[data-plan-export-menu]'));
      assert.ok(exportMenu && exportMenu.items.some((i) => i.id === 'detaljplan'), 'Exportera som detaljplan in the menu Exportera');
      const bar = await waitFor(() => (box.right.querySelector('[data-plan-edit-bar]') || box.center.querySelector('[data-plan-edit-bar]')) && view.handle ? (box.right.querySelector('[data-plan-edit-bar]') || box.center.querySelector('[data-plan-edit-bar]')) : null, 10000, 'the edit bar');
      const olh = D.require('tests/ol-helpers');
      assert.equal(/** @type {any} */ (bar.querySelector('[data-plan-edit-target]')).value, 'dp:planomrade', 'the boundary first');
      // The plan's structure under the bar as it is drawn (B-105 c): no boundary yet.
      const structure = () => /** @type {HTMLElement} */ ((box.right.querySelector('[data-plan-structure]') || box.center.querySelector('[data-plan-structure]')));
      /** Whether a mark explains itself with a sentence. */
      const told = (text) => Array.from(structure().querySelectorAll('dm-badge')).some((b) => b.getAttribute('data-tip') === text);
      assert.equal(structure().getAttribute('data-plan-structure'), 'fail');
      assert.ok(told(t('kindcheck.plan.noboundary')), 'no boundary yet');
      assert.equal(structure().textContent, t('plan.dp.structure.noboundary'), 'a mark, not running text (B-151)');
      assert.equal(/** @type {HTMLElement} */ (structure().querySelector('dm-badge')).tabIndex, 0, 'the keyboard reaches the explanation');
      assert.ok(!box.center.querySelector('[data-plan-text]'), 'no pane of ställningstaganden beside a detaljplan being edited');
      assert.ok((await olh.toolStatus(box.center, 'drawLine')).off && !(await olh.toolStatus(box.center, 'drawArea')).off, 'a boundary is an area');
      // A square drawn with clicks on the map (OpenLayers' Draw), the place in view first.
      const drawSquare = async (lat, lon, d) => {
        await fitView(view, [lon - d, lat - d], [lon + 2 * d, lat + 2 * d]);
        await new Promise((r) => setTimeout(r, 100));
        await olh.tool(box.center, 'drawArea');
        await waitFor(() => { const el = box.center.querySelector('.dm-plan-view'); return el && el.getAttribute('data-plan-drawing') === 'polygon'; }, 3000, 'drawing');
        for (const [y, x] of [[lat, lon], [lat, lon + d], [lat + d, lon + d], [lat + d, lon]]) await olh.clickAt(view, [x, y]);
        await finishShape(box);
      };
      await drawSquare(59.27, 15.2, 0.01);
      await waitFor(async () => (await datasets.get(meta.id)).rowCount === 1, 10000, 'the boundary');
      assert.deepEqual(await rowsOf(meta.id, 'select objekttyp, objektid from data'), [['planomrade', meta.plan.objektid]]);
      await waitFor(() => structure() && told(t('kindcheck.plan.gaps', { share: 100 })), 5000, 'the whole plan area in no use');
      assert.ok(!structure().querySelector('[data-plan-structure-show]'), 'nothing to show for a gap');
      // The bar moves on to the uses, with the common provisions to choose from.
      const pick = /** @type {any} */ (await waitFor(() => { const el = /** @type {any} */ ((box.right.querySelector('[data-plan-dp-provision]') || box.center.querySelector('[data-plan-dp-provision]'))); return el && el.options && el.options.length >= 10 ? el : null; }, 10000, 'the common provisions'));
      assert.equal(/** @type {any} */ ((box.right.querySelector('[data-plan-edit-target]') || box.center.querySelector('[data-plan-edit-target]'))).value, 'dp:anvandning');
      assert.equal(pick.value, B, 'Bostäder first');
      await drawSquare(59.272, 15.202, 0.004);
      await waitFor(async () => (await datasets.get(meta.id)).rowCount === 2, 10000, 'the use area');
      assert.deepEqual(await rowsOf(meta.id, "select beteckning, formulering, katalogreferens from data where objekttyp = 'anvandning'"), [['B', 'Bostäder', B]]);
      // The inspector may draw again while the step settles, so the card is looked up afresh each time rather than held.
      const edit = await waitFor(() => { const card = box.right.querySelector('[data-plan-area-edit]'); return card && card.querySelector('[data-plan-area-provision]') && card.querySelector('[data-plan-area-motive]') ? card : null; }, 15000, 'the use in the inspector with its provision and motive');
      assert.ok(edit.querySelector('[data-plan-tools-hint]') && !edit.querySelector('[data-plan-area-delete]'), 'its shape and Ta bort under the map');
      assert.ok(!(await olh.toolStatus(box.center, 'remove')).off && !(await olh.toolStatus(box.center, 'editVertices')).off && (await olh.toolStatus(box.center, 'join')).off, 'Ta bort and Redigera hörn on, Slå ihop off with one chosen');
      await olh.tool(box.center, 'undo');
      await waitFor(async () => (await datasets.get(meta.id)).rowCount === 1, 10000, 'the use undone');
      // A use drawn across the plan boundary is cut to it by the plan's rules (B-129).
      await drawSquare(59.278, 15.208, 0.004);
      await waitFor(async () => (await datasets.get(meta.id)).rowCount === 2, 10000, 'a use drawn across the boundary');
      const [[drawnGeom]] = await rowsOf(meta.id, "select geometri from data where objekttyp = 'anvandning'");
      const drawnRing = (typeof drawnGeom === 'string' ? JSON.parse(drawnGeom) : drawnGeom).coordinates[0];
      // Within the boundary as it runs in the plan's grid (SWEREF 99 TM), where its edges are straight: a corner cut on an edge lies on
      // the straight line, a little off the parallel 59.28 between the corners, whatever the map's zoom snapped to.
      const [[boundaryGeom]] = await rowsOf(meta.id, "select geometri from data where objekttyp = 'planomrade'");
      const fence = (typeof boundaryGeom === 'string' ? JSON.parse(boundaryGeom) : boundaryGeom).coordinates[0].map(([lon, lat]) => geo.fromWgs84(lon, lat, 3006));
      const onEdge = (p) => fence.some((a, i) => { const b = fence[(i + 1) % fence.length]; const dx = b[0] - a[0]; const dy = b[1] - a[1]; const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + k * dx - p[0], a[1] + k * dy - p[1]) < 0.01; });
      const inside = (p) => { let inner = false; for (let i = 0, j = fence.length - 1; i < fence.length; j = i++) { const a = fence[i]; const b = fence[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inner = !inner; } return inner; };
      assert.ok(drawnRing.map(([lon, lat]) => geo.fromWgs84(lon, lat, 3006)).every((p) => inside(p) || onEdge(p)), 'cut to the plan boundary: ' + JSON.stringify(drawnRing));
      // Moved out across the boundary, it is said at once, and Visa chooses it.
      await waitFor(() => view.state.rows.some((r) => r.objekttyp === 'anvandning'), 5000, 'the use in the view');
      await olh.settled(view, meta.id);
      view.pick([view.state.rows.find((r) => r.objekttyp === 'anvandning')]);
      await olh.tool(box.center, 'moveShape');
      await waitFor(() => { const el = box.center.querySelector('.dm-plan-view'); return el && el.getAttribute('data-plan-edit-shape') === 'move'; }, 3000, 'Translate on');
      await olh.drag(view, [15.209, 59.279], [15.211, 59.281]);
      await olh.tool(box.center, 'moveShape');
      const show = await waitFor(() => structure() && structure().querySelector('[data-plan-structure-show]'), 10000, 'Visa');
      assert.ok(told(t('kindcheck.plan.use.outside', { n: 1 })), 'the use outside the boundary');
      assert.equal(structure().getAttribute('data-plan-structure'), 'fail');
      const [[acrossId]] = await rowsOf(meta.id, "select objektid from data where objekttyp = 'anvandning'");
      // The boundary chosen by its edge first, so that Visa is seen to choose the use.
      await fitView(view, [15.195, 59.265], [15.215, 59.285]);
      await wait(100);
      await olh.clickAt(view, [15.2, 59.275]);
      await waitFor(() => box.right.querySelector(`[data-plan-area-edit="${meta.plan.objektid}"]`), 5000, 'the boundary chosen');
      const again = await waitFor(() => structure().querySelector('[data-plan-structure-show]'), 5000, 'Visa still there');
      click(again.querySelector('button') || again);
      await waitFor(() => box.right.querySelector(`[data-plan-area-edit="${acrossId}"]`), 5000, 'the use chosen');
      // Exact input (B-105 d): a use of 100 × 100 m in the plan's grid, a corner by N and E, then lengths and directions.
      // The use with a corner at a point of the grid, its ring in the grid.
      const useAt = async (e, n) => {
        const rings = (await rowsOf(meta.id, "select geometri from data where objekttyp = 'anvandning'")).map(([g]) => (typeof g === 'string' ? JSON.parse(g) : g).coordinates[0].map(([lon, lat]) => geo.fromWgs84(lon, lat, 3006)));
        return rings.find((ring) => ring.some((p) => Math.hypot(p[0] - e, p[1] - n) < 1)) || [];
      };
      const shown = (ring) => JSON.stringify(ring.map((p) => p.map((v) => Math.round(v * 100) / 100)));
      await olh.tool(box.center, 'drawArea');
      await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-drawing="polygon"]'), 3000, 'drawing');
      click(await waitFor(() => (box.right.querySelector('[data-plan-exact]') || box.center.querySelector('[data-plan-exact]')), 3000, 'Exakt inmatning'));
      const field = (name) => /** @type {any} */ ((box.right.querySelector(`[data-plan-exact-field="${name}"]`) || box.center.querySelector(`[data-plan-exact-field="${name}"]`)));
      await waitFor(() => field('n') && field('length'), 3000, 'the fields');
      const [e0, n0] = geo.fromWgs84(15.202, 59.271, 3006);
      field('n').value = String(n0).replace('.', ','); field('e').value = String(e0);
      click((box.right.querySelector('[data-plan-exact-point]') || box.center.querySelector('[data-plan-exact-point]')));
      // The second corner by its difference from the first (P-418), the others by length and direction.
      field('dn').value = '0'; field('de').value = '100';
      click((box.right.querySelector('[data-plan-exact-relative]') || box.center.querySelector('[data-plan-exact-relative]')));
      for (const [len, dir] of [[100, 0], [100, 270]]) {
        field('length').value = String(len); field('direction').value = String(dir);
        click((box.right.querySelector('[data-plan-exact-polar]') || box.center.querySelector('[data-plan-exact-polar]')));
      }
      // The measures count the corners written, not a loose point left at the corner before (G465), and say why they are in another zone (G466).
      const told2 = box.center.querySelector('[data-plan-measure]'); const zone = D.require('data/measure').gridFor(3006, 15.202, 59.271);
      const at = (/** @type {number} */ i) => geo.toWgs84({ type: 'Point', coordinates: [[e0, n0], [e0 + 100, n0], [e0 + 100, n0 + 100], [e0, n0 + 100]][i] }, 3006).coordinates;
      const real = D.require('data/measure').measure({ kind: 'area', coords: [[at(0), at(1), at(2), at(3), at(0)]], planCrs: 3006 }); const words = D.require('data/measure').texts(D.require('ui/i18n').formatNumber);
      assert.ok(told2.textContent.includes(words.area(real.area)) && Math.abs(real.area - 10000) < 40 && Math.abs(real.perimeter - 400) < 1, `${told2.textContent}, not ${words.area(real.area)}`);
      assert.equal(told2.getAttribute('data-tip'), t('plan.edit.measure.why.tm', { grid: zone.label, crs: geo.crsLabel(3006) }));
      click((box.right.querySelector('[data-plan-draw-finish]') || box.center.querySelector('[data-plan-draw-finish]')));
      await waitFor(async () => (await datasets.get(meta.id)).rowCount === 3, 10000, 'the use given exactly');
      const exact = await useAt(e0, n0);
      const want = [[e0, n0], [e0 + 100, n0], [e0 + 100, n0 + 100], [e0, n0 + 100]];
      assert.ok(want.every((w) => exact.some((p) => Math.hypot(p[0] - w[0], p[1] - w[1]) < 0.01)) && exact.length === 5, 'the corners within a centimetre: ' + shown(exact));
      // A word for a number is refused in the field, and nothing is added.
      await olh.tool(box.center, 'drawArea');
      await waitFor(() => field('n'), 3000, 'the fields again');
      field('n').value = 'norr';
      click((box.right.querySelector('[data-plan-exact-point]') || box.center.querySelector('[data-plan-exact-point]')));
      assert.equal(field('n').getAttribute('error'), t('plan.edit.exact.err.number'), 'not a number');
      click((box.right.querySelector('[data-plan-draw-cancel]') || box.center.querySelector('[data-plan-draw-cancel]')));
      await waitFor(() => !box.center.querySelector('.dm-plan-view[data-plan-drawing]'), 3000, 'drawing cancelled');
      // Shift locks the direction to 15° steps from the last segment: a corner clicked 2° off a right angle lands on it.
      const drawWith = async (corners, shiftFrom) => {
        await fitView(view, corner(-100, -100), corner(300, 300));
        await olh.tool(box.center, 'drawArea');
        await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-drawing="polygon"]'), 3000, 'drawing');
        for (let i = 0; i < corners.length; i++) await olh.clickAt(view, corners[i], i >= shiftFrom);
        await finishShape(box);
      };
      const [ea, na] = geo.fromWgs84(15.2025, 59.2735, 3006);
      const corner = (de, dn) => geo.toWgs84({ type: 'Point', coordinates: [ea + de, na + dn] }, 3006).coordinates;
      // From A east 150 m, then 150 m "north" but 2° to the east of it, and a third corner to close.
      const off = 150 * Math.tan((2 * Math.PI) / 180);
      await drawWith([corner(0, 0), corner(150, 0), corner(150 + off, 150), corner(0, 150)], 2);
      await waitFor(async () => (await datasets.get(meta.id)).rowCount === 4, 10000, 'the use drawn with Shift');
      const locked = await useAt(ea, na);
      if (!locked.length) {
        const all = (await rowsOf(meta.id, "select geometri from data where objekttyp = 'anvandning'")).map(([g]) => (typeof g === 'string' ? JSON.parse(g) : g).coordinates[0].map(([lon, lat]) => geo.fromWgs84(lon, lat, 3006)).map((p) => [Math.round(p[0] - ea), Math.round(p[1] - na)]));
        assert.ok(false, 'a use with its first corner where it was clicked; the uses from A: ' + JSON.stringify(all));
      }
      const third = locked.reduce((best, p) => (Math.hypot(p[0] - ea - 150, p[1] - na - 150) < Math.hypot(best[0] - ea - 150, best[1] - na - 150) ? p : best), [Infinity, Infinity]);
      assert.ok(Math.abs(third[0] - (ea + 150)) < 1.5, `the third corner square to the first segment, not ${Math.round(off * 10) / 10} m off: ` + shown(locked));
      assert.ok(!asked.length, 'nothing asked');
    } finally {
      if (view) view.destroy();
      consent.setAsker(null);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      box.el.remove(); root.remove();
    }
    return 'ok';
  }, 90000);

  test('create sources: a detailed plan\'s use is split with a line, joined again, given a hole, and a gap is filled (B-105 b)', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const planNew = D.require('data/plan-new');
    const pg = D.require('data/plan-geometry');
    const consent = D.require('platform/consent');
    const asked = [];
    consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false, remember: false }; });
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const box = host();
    let view = null;
    const E = 512000; const N = 6571000;
    const rect = (e0, n0, e1, n1) => geo.toWgs84({ type: 'Polygon', coordinates: [[[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]] }, 'EPSG:3006');
    const at = (e, n) => geo.toWgs84({ type: 'Point', coordinates: [E + e, N + n] }, 'EPSG:3006').coordinates;
    // The uses with their rings in SWEREF 99 TM, and an area less its holes.
    const uses = async () => (await rowsOf(meta.id, "select objektid, geometri from data where objekttyp = 'anvandning'")).map(([id, g]) => {
      const geom = typeof g === 'string' ? JSON.parse(g) : g;
      return { id, type: geom.type, rings: geom.type === 'Polygon' ? geom.coordinates.map((r) => r.map(([lon, lat]) => geo.fromWgs84(lon, lat, 3006))) : [] };
    });
    const areaOf = (u) => u.rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(pg.ringArea(r)), 0);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = keep(await planNew.createDetailed({ name: 'Delad detaljplan' }));
      await planEdit.addProvision(meta.id, { objekttyp: 'planomrade', geometry: square(E, N, 300) });
      const useId = await planEdit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: rect(E, N, E + 150, N + 300), entry: await catalog.get(B) });
      const chosen = (o) => box.right.querySelector(`[data-plan-area-edit="${o}"]`);
      // Each change draws the view anew (a new map, then the inspector): the next step waits for both, or its click lands on the old map.
      const drawn = () => ({ map: box.center.querySelector('.dm-plan-view'), use: chosen(useId) });
      const redrawn = (before, label) => waitFor(() => { const m = box.center.querySelector('.dm-plan-view'); const c = chosen(useId); return m && c && m !== before.map && c !== before.use && view.handle && view.handle.el === m ? c : null; }, 10000, label);
      view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, tileFactory: () => ({}) });
      await view.render(await datasets.get(meta.id), { center: box.center, right: box.right });
      click(await waitFor(() => box.center.querySelector('[data-plan-edit="start"]'), 8000, 'Redigera planen'));
      await waitFor(() => (box.right.querySelector('[data-plan-edit-bar]') || box.center.querySelector('[data-plan-edit-bar]')) && view.handle, 10000, 'the edit bar');
      const olh = D.require('tests/ol-helpers');
      await fitView(view, at(-50, -50), at(350, 350));
      await wait(100);
      // Dela med linje: the use chosen on the map, a line across it at N + 100 m.
      await olh.clickAt(view, at(75, 200));
      await olh.tool(box.center, 'split');
      await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-drawing="line"]'), 5000, 'drawing the line');
      await olh.clickAt(view, at(-20, 100));
      await olh.clickAt(view, at(170, 100));
      let before = drawn();
      await finishShape(box);
      await waitFor(async () => (await uses()).length === 2, 10000, 'two uses');
      let list = await uses();
      const sizes = list.map(areaOf).sort((a, b) => a - b);
      assert.ok(near(sizes[0], 15000, 1000) && near(sizes[1], 30000, 1000) && near(sizes[0] + sizes[1], 45000, 50), 'cut at the line, the parts the whole: ' + sizes.map(Math.round));
      // The first part keeps the use's objektidentitet and is chosen.
      await redrawn(before, 'the first part chosen');
      const northFirst = list.find((u) => u.id === useId).rings[0].some((p) => p[1] > N + 150);
      // Slå ihop: the other part added with Shift, one use again, the first's.
      await olh.clickAt(view, northFirst ? at(75, 50) : at(75, 200), true);
      before = drawn();
      await olh.tool(box.center, 'join');
      await waitFor(async () => (await uses()).length === 1, 10000, 'one use');
      list = await uses();
      assert.equal(list[0].id, useId, 'the first part keeps it');
      assert.ok(list[0].type === 'Polygon' && near(areaOf(list[0]), 45000, 50), 'the whole again: ' + Math.round(areaOf(list[0])));
      // Hål: a square of 50 m drawn inside the use, which is chosen after the join, is taken out of it.
      await redrawn(before, 'the joined use chosen');
      await olh.tool(box.center, 'hole');
      await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-drawing="polygon"]'), 5000, 'drawing the hole');
      for (const [e, n] of [[50, 150], [100, 150], [100, 200], [50, 200]]) await olh.clickAt(view, at(e, n));
      before = drawn();
      await finishShape(box);
      await waitFor(async () => { const u = await uses(); return u.length === 1 && u[0].rings.length === 2; }, 10000, 'the use with a hole');
      assert.ok(near(areaOf((await uses())[0]), 45000 - 2500, 100), 'the hole taken out: ' + Math.round(areaOf((await uses())[0])));
      // Fyll en lucka: a click in the east half, with no use, makes it a use with the same border as its neighbour.
      await redrawn(before, 'the use with its hole chosen');
      await olh.tool(box.center, 'fill');
      await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-filling]'), 3000, 'waiting for the click');
      await olh.clickAt(view, at(225, 150));
      await waitFor(async () => (await uses()).length === 2, 10000, 'the gap filled');
      const filled = (await uses()).find((u) => u.rings.length === 1);
      assert.ok(filled && near(areaOf(filled), 45000, 50), 'the east half: ' + (filled && Math.round(areaOf(filled))));
      const [[provision]] = await rowsOf(meta.id, `select katalogreferens from data where objektid = '${filled.id}'`);
      assert.equal(provision, B, 'with the provision chosen');
      // Corners on one line enclose nothing: refused, and nothing is made of them.
      await waitFor(() => view.handle && view.handle.el === box.center.querySelector('.dm-plan-view') && chosen(filled.id), 10000, 'the filled use chosen');
      const flat = () => document.body.textContent.includes(D.t('plan.edit.err.flat'));
      await olh.tool(box.center, 'drawArea');
      await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-drawing="polygon"]'), 5000, 'drawing an area');
      for (const e of [20, 60, 120]) await olh.clickAt(view, at(e, 250));
      await finishShape(box);
      await waitFor(flat, 5000, 'the shape without an area refused'); assert.equal((await uses()).length, 2, 'no use of it');
      // In a plan without a use the whole of it is the gap.
      for (const u of await uses()) await D.require('data/recipes').apply(meta.id, 'plan_area_delete', { objektid: u.id });
      assert.equal((await uses()).length, 0);
      await view.render(await datasets.get(meta.id), { center: box.center, right: box.right });
      await waitFor(() => view.handle && view.handle.el === box.center.querySelector('.dm-plan-view') && box.center.querySelector('[data-view-tool="fill"], [data-view-tool="editMenu"]'), 10000, 'the plan without uses');
      await fitView(view, at(-50, -50), at(350, 350)); await wait(100);
      await olh.tool(box.center, 'fill');
      await waitFor(() => box.center.querySelector('.dm-plan-view[data-plan-filling]'), 3000, 'waiting for the click again');
      await olh.clickAt(view, at(225, 150));
      await waitFor(async () => (await uses()).length === 1, 10000, 'the whole plan filled'); assert.ok(near(areaOf((await uses())[0]), 90000, 50));
      assert.ok(!asked.length, 'nothing asked');
    } finally {
      if (view) view.destroy();
      consent.setAsker(null);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      box.el.remove(); root.remove();
    }
    return 'ok';
  }, 90000);

  test('create sources: Ny datamängd in Hantera holds the forms, the old deep links open them there, and the forms make them', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      // The link Inhämta had (#/inhamta/newtable) opens the form in Hantera: a new dataset is no source.
      history.replaceState(null, '', location.pathname + location.search + '#/inhamta/newtable');
      const shell = await D.require('app').start(root);
      const center = root.querySelector('.dm-center');
      await waitFor(() => center.querySelector('[data-newtable-form]'), 8000, 'Ny tabell from the link at the start');
      await waitFor(() => shell.store.get().mode === 'hantera', 3000, 'in Hantera');
      assert.ok(!D.require('ui/modes/inhamta').GROUPS.some((g) => g.id === 'create'), 'no group Skapa källor among the sources');
      assert.deepEqual(D.require('ui/datasets/new-dataset').ITEMS.map((i) => i.id), ['newmodel', 'newsite', 'newplan', 'newdetailplan', 'newgermanplan', 'newlayer', 'newtable'], 'the forms of Ny datamängd');
      assert.ok(root.querySelector('.dm-left [data-new-dataset]'), 'Ny datamängd in the tree\'s toolbar');
      // Ny tabell: name and columns, then Fyll i tabellen opens it in Bearbeta, where Ny rad adds a row.
      const field = (sel) => /** @type {any} */ (center.querySelector(sel));
      field('[data-newtable="name"]').value = 'Formulärtabell'; field('[data-newtable="name"]').dispatchEvent(new Event('input'));
      // J103: a type that is none is pointed out, and nothing is made.
      field('[data-newtable="columns"]').value = 'plats\nantal: hltal'; field('[data-newtable="columns"]').dispatchEvent(new Event('input')); click(center.querySelector('[data-newtable-create]'));
      const wrong = await waitFor(() => center.querySelector('[data-newtable-error]'), 8000, 'the unknown type said'); assert.ok(wrong.textContent.includes('antal: hltal') && !center.querySelector('[data-newtable-done]'), wrong.textContent);
      field('[data-newtable="columns"]').value = 'plats\nantal: heltal'; field('[data-newtable="columns"]').dispatchEvent(new Event('input'));
      click(center.querySelector('[data-newtable-create]'));
      const done = await waitFor(() => center.querySelector('[data-newtable-done]'), 8000, 'the table made');
      const table = (await datasets.list()).find((m) => m.name === 'Formulärtabell'); made.push(table.id);
      assert.deepEqual((await datasets.columns(table.id)).map((c) => c.type), ['text', 'integer']);
      click(done.querySelector('[data-newtable-open]'));
      click(await waitFor(() => root.querySelector('.dm-toolrow [data-row-add]'), 8000, 'Ny rad in Bearbeta'));
      await waitFor(async () => (await datasets.get(table.id)).rowCount === 1, 8000, 'a row added');
      // J102: opened anew, the form says nothing of the table made before.
      await shell.openRoute({ mode: 'inhamta', object: 'newtable' }); await waitFor(() => center.querySelector('[data-newtable-form]'), 8000, 'Ny tabell anew'); assert.ok(!center.querySelector('[data-newtable-done]'), 'no message of the one before');
      // The other two by deep link: their forms, and the map layer made from its form.
      await shell.activate('inhamta');
      await shell.openRoute({ mode: 'inhamta', object: 'newdetailplan' });
      await waitFor(() => center.querySelector('[data-newdetailplan-form] [data-newdetailplan="crs"]'), 8000, 'Ny detaljplan');
      assert.equal(shell.store.get().mode, 'hantera', 'the link lands in Hantera');
      assert.equal(field('[data-newdetailplan="crs"]').value, 'EPSG:3006', 'SWEREF 99 TM by default');
      await shell.openRoute({ mode: 'inhamta', object: 'newlayer' });
      await waitFor(() => center.querySelector('[data-newlayer-form]'), 8000, 'Nytt kartlager');
      assert.equal(field('[data-newlayer="crs"]').value, 'EPSG:3006');
      field('[data-newlayer="geometry"]').value = 'polygon'; field('[data-newlayer="geometry"]').dispatchEvent(new Event('change'));
      field('[data-newlayer="name"]').value = 'Formulärlager'; field('[data-newlayer="name"]').dispatchEvent(new Event('input'));
      click(center.querySelector('[data-newlayer-create]'));
      const doneLayer = await waitFor(() => center.querySelector('[data-newlayer-done]'), 8000, 'the layer made');
      const layer = (await datasets.list()).find((m) => m.name === 'Formulärlager'); made.push(layer.id);
      assert.equal(layerNew.kindOf(layer), 'polygon');
      assert.ok(doneLayer.querySelector('[data-newlayer-draw]') && doneLayer.querySelector('[data-newlayer-open]'), 'Rita i lagret and Öppna i Bearbeta');
      const cmds = await shell.palette.collect();
      for (const id of ['newdetailplan', 'newlayer', 'newtable']) assert.ok(cmds.some((c) => c.id === 'newdataset:' + id), 'in the palette: ' + id);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
    return 'ok';
  }, 60000);

  test('create sources: a use area takes several uses (BD) that move, split and go as one, and its property provisions stay linked to their uses (BFS 2020:5 2 kap. 7 §)', async (assert) => {
    const planNew = D.require('data/plan-new');
    const pg = D.require('data/plan-geometry');
    const kc = D.require('data/kind-checks');
    const plan = D.require('data/plan');
    const exporter = D.require('io/exporters/detaljplan');
    const importer = D.require('io/importers/detaljplan');
    const E = 512000; const N = 6571000;
    const rect = (e0, n0, e1, n1) => geo.toWgs84({ type: 'Polygon', coordinates: [[[E + e0, N + n0], [E + e1, N + n0], [E + e1, N + n1], [E + e0, N + n1], [E + e0, N + n0]]] }, 'EPSG:3006');
    const clean = (e) => String(e.beteckning || '').replace(/#/g, '').trim();
    const common = await catalog.common('anvandning');
    const vard = common.find((e) => clean(e) === 'D'); const gataEntry = common.find((e) => clean(e) === 'GATA');
    assert.ok(vard && gataEntry, 'D and GATA among the common uses');
    const meta = keep(await planNew.createDetailed({ name: 'Kombinationen', kommunkod: '1880', crs: 'EPSG:3006' }));
    const id = meta.id;
    const all = async (which = id) => { const names = (await datasets.columns(which)).map((c) => c.name); return plan.fromRows(names, await rowsOf(which, `select ${names.map((n) => '"' + n + '"').join(', ')} from data order by ordning, rowid`)); };
    const row = async (oid) => (await all()).find((r) => r.objektid === oid);
    await planEdit.addProvision(id, { objekttyp: 'planomrade', geometry: rect(0, 0, 300, 300) });
    const b = await planEdit.addProvision(id, { objekttyp: 'anvandning', geometry: rect(0, 0, 200, 300), entry: await catalog.get(B) });
    const gata = await planEdit.addProvision(id, { objekttyp: 'anvandning', geometry: rect(200, 0, 300, 300), entry: gataEntry });
    // A property provision drawn in B is linked at once to the use it lies in.
    const e1 = await planEdit.addProvision(id, { objekttyp: 'egenskap', geometry: rect(20, 20, 80, 80), entry: await catalog.get(NOCK), values: { 'höjd': '12' } });
    assert.deepEqual(pg.linksOf(await row(e1)), [b], 'linked to B at once');
    // D on B's area: a provision of its own on the same geometry, the area BD; e1 is not linked to it by itself.
    await assert.throws(() => planEdit.addUse(id, e1, vard, {}), new RegExp(t('plan.dp.use.err.type').slice(0, 12)));
    const d = await planEdit.addUse(id, b, vard, {});
    let rows = await all();
    const area = pg.areaRows(rows, rows.find((r) => r.objektid === b));
    assert.deepEqual(area.map((r) => r.objektid), [b, d], 'B and D one area');
    assert.equal((await row(d)).geometri, (await row(b)).geometri, 'the same geometry');
    assert.deepEqual([(await row(d)).beteckning, (await row(d)).formulering], ['D', 'Vård'], 'D its own provision');
    assert.equal(pg.combinedCode(area), 'BD', 'the designation BD');
    assert.deepEqual(pg.linksOf(await row(e1)), [b], 'not added to the property provision by itself');
    assert.deepEqual(pg.partOf(rows, await row(e1)).map((r) => r.objektid), [b], 'it applies to B of BD');
    let st = kc.planStructure(rows);
    assert.deepEqual([st.uses, st.overlaps.length, st.shared.length], [2, 0, 0], 'the shared geometry is no overlap');
    // The shape: given to both, and undone at once.
    await planEdit.setGeometry(id, b, rect(0, 0, 190, 300));
    assert.ok((await row(b)).geometri === (await row(d)).geometri && JSON.parse((await row(d)).geometri).coordinates[0].length === 5, 'D moved with B');
    assert.ok((await row(d)).geometri !== JSON.stringify(planEdit.checkGeometry(rect(0, 0, 200, 300))), 'a new shape');
    await planEdit.undo(id);
    assert.equal((await row(d)).geometri, JSON.stringify(planEdit.checkGeometry(rect(0, 0, 200, 300))), 'both back');
    assert.equal((await row(b)).geometri, (await row(d)).geometri);
    // e1 applies to both; D removed leaves its list in the same step, undone at once.
    await planEdit.setLinks(id, e1, [b, d]);
    assert.deepEqual(pg.linksOf(await row(e1)), [b, d]);
    await planEdit.removeUse(id, d);
    assert.ok(!(await row(d)), 'D gone');
    assert.deepEqual(pg.linksOf(await row(e1)), [b], 'and out of the link');
    await planEdit.undo(id);
    assert.ok(await row(d), 'D back');
    assert.deepEqual(pg.linksOf(await row(e1)), [b, d], 'and in the link again');
    // The last use is changed, never removed alone.
    await assert.throws(() => planEdit.removeUse(id, gata), new RegExp(t('plan.dp.use.err.last').slice(0, 20)));
    // Ta bort området: both uses, and their links, in one step.
    await planEdit.deleteArea(id, d);
    assert.ok(!(await row(b)) && !(await row(d)), 'the whole area gone');
    assert.deepEqual(pg.linksOf(await row(e1)), [], 'no link to a use that is gone');
    await planEdit.undo(id);
    assert.ok((await row(b)) && (await row(d)), 'the area back');
    assert.deepEqual(pg.linksOf(await row(e1)), [b, d], 'with its links');
    // A second property provision in the right half; split with a line at 100: each part keeps B and D, and the links follow.
    const e2 = await planEdit.addProvision(id, { objekttyp: 'egenskap', geometry: rect(120, 120, 180, 180), entry: await catalog.get(NOCK), values: { 'höjd': '9' } });
    assert.deepEqual(pg.linksOf(await row(e2)), [b, d], 'linked to both uses of the area it lies in');
    const made = await planEdit.partSteps(id, b, [rect(0, 0, 100, 300), rect(100, 0, 200, 300)]);
    await planEdit.applyChanges(id, made.steps, { tool: 'test' });
    rows = await all();
    const groups = pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning')).map((g) => g.rows.map((r) => r.beteckning).join(''));
    assert.deepEqual(groups.sort(), ['BD', 'BD', 'GATA'], 'two areas BD and GATA');
    assert.deepEqual(pg.linksOf(rows.find((r) => r.objektid === e1)), [b, d], 'e1 in the part that kept the ids');
    const right = pg.linksOf(rows.find((r) => r.objektid === e2));
    assert.ok(right.length === 2 && !right.includes(b) && !right.includes(d) && right.every((x) => rows.some((r) => r.objektid === x && r.objekttyp === 'anvandning')), 'e2 linked to the copies in its part: ' + right);
    st = kc.planStructure(rows);
    assert.deepEqual([st.uses, st.overlaps.length, st.shared.length], [3, 0, 0]);
    await planEdit.undo(id);
    assert.equal((await all()).filter((r) => r.objekttyp === 'anvandning').length, 3, 'the split undone at once');
    assert.deepEqual(pg.linksOf(await row(e2)), [b, d]);
    // The kind check: every property provision linked, then one without a link (a warning, never a failure).
    const sections = async () => (await kc.run(await datasets.get(id), 'plan')).flatMap((s) => s.findings);
    assert.ok((await sections()).some((f) => f.key === 'kindcheck.plan.prop.linked' && f.status === 'ok'), 'all linked');
    await planEdit.setLinks(id, e2, []);
    let found = await sections();
    assert.deepEqual(found.filter((f) => f.key === 'kindcheck.plan.prop.unlinked').map((f) => [f.status, f.objects.map((o) => o.objektid).join()]), [['warn', e2]], 'the provision without a link');
    await planEdit.setLinks(id, e2, [gata]);
    found = await sections();
    assert.deepEqual(found.filter((f) => f.key === 'kindcheck.plan.prop.linkapart').map((f) => [f.status, f.objects.map((o) => o.objektid).join()]), [['warn', e2]], 'linked to a use whose area it does not lie in');
    assert.ok(!found.some((f) => /prop\.(unlinked|linkapart)/.test(f.key) && f.status === 'fail'), 'never a failure');
    await planEdit.setLinks(id, e2, [d]);
    // Round trip, the national specification's GeoJSON: one area BD, and the links.
    const before = await all();
    const back = keep(await importer.importFile(new File([await exporter.toBlob(id)], 'bd.geojson', { type: 'application/geo+json' }), {}, 'Kombinationen igen'));
    const again = await all(back.id);
    const ag = pg.groupAreas(again.filter((r) => r.objekttyp === 'anvandning')).map((g) => g.rows.map((r) => r.beteckning).join('')).sort();
    assert.deepEqual(ag, ['BD', 'GATA'], 'read back as one area BD: ' + ag);
    for (const p of [e1, e2]) assert.deepEqual(pg.linksOf(again.find((r) => r.objektid === p)), pg.linksOf(before.find((r) => r.objektid === p)), 'the link of ' + p + ' kept');
    // Round trip, the GeoPackage in Rita Detaljplan's model: one area BD in anvandning_yta, a row per use, the links in their column.
    const out = await exporter.toGeoPackage(id);
    const sqliteImp = await D.ensure(['plan'], () => D.require('io/importers/sqlite'));
    const opened = await sqliteImp.openFile(new File([out.bytes], 'bd.gpkg'));
    try {
      const q = async (sql) => { const r = await opened.engine.exec(sql); return r[0] ? r[0].values : []; };
      assert.deepEqual((await q('select beteckning, bestammelser from anvandning_yta order by beteckning')).map((r) => r.join(':')), ['BD:2', 'GATA:1'], 'one area BD with two provisions');
      const links = (await q("select objektidentitet, reglerarAnvandningsbestammelse from bestammelse where tabell = 'egenskap_yta' order by ordning")).map((r) => [String(r[0]), JSON.parse(r[1])]);
      assert.deepEqual(links, [[e1, [b, d]], [e2, [d]]], 'the links in the column beside Rita\'s');
    } finally { opened.engine.terminate(); }
    const gpkg = keep(await D.require('io/import').run(new File([out.bytes], 'kombinationen.gpkg', { type: 'application/geopackage+sqlite3' }), { plan: true }, null, null));
    const fromGpkg = await all(gpkg.id);
    assert.deepEqual(pg.groupAreas(fromGpkg.filter((r) => r.objekttyp === 'anvandning')).map((g) => g.rows.map((r) => r.beteckning).join('')).sort(), ['BD', 'GATA'], 'the GeoPackage read back as one area BD');
    for (const p of [e1, e2]) assert.deepEqual(pg.linksOf(fromGpkg.find((r) => r.objektid === p)), pg.linksOf(before.find((r) => r.objektid === p)), 'the GeoPackage keeps the link of ' + p);
    await datasets.flushSaves();
    return 'ok';
  }, 90000);

  test('create sources: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of made) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  }, 30000);
})();
