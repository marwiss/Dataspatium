// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for LandXML (io/importers/landxml, PLAN 12 c) on a small hand-written LandXML 1.2 file in SWEREF 99 TM: two CgPoints
 * (north first in the file, east first in the rows), an alignment of a line from a point reference, a quarter circle and a
 * spiral (its chord), and a TIN of a 4 × 4 grid with the middle cell missing (an outline with a hole) and one invisible face.
 * By default the file is a map layer in the file's system; with `model` the TIN becomes a model dataset in 3D that the view
 * draws from its glTF (data/mesh-model). A .xml file is recognised by its root, and so is a file without a name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const landxml = D.require('io/importers/landxml');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const E0 = 674000; const N0 = 6580000;
  /** The grid's points: id j*4+i+1 at (E0 + 10 i, N0 + 10 j) with the height i + j, written north first. */
  const points = []; const faces = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) points.push(`<P id="${j * 4 + i + 1}">${N0 + 10 * j} ${E0 + 10 * i} ${i + j}</P>`);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    if (i === 1 && j === 1) continue;
    const a = j * 4 + i + 1; const b = a + 1; const c = a + 5; const d = a + 4;
    faces.push(`<F>${a} ${b} ${c}</F>`, `<F>${a} ${c} ${d}</F>`);
  }
  const XML = `<?xml version="1.0" encoding="UTF-8"?>
<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-11-30" time="12:00:00">
  <Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="HPA"/></Units>
  <CoordinateSystem epsgCode="3006" name="SWEREF 99 TM"/>
  <CgPoints>
    <CgPoint name="P1" code="BM" desc="Fixpunkt">${N0}.000 ${E0}.000 12.500</CgPoint>
    <CgPoint name="P2">${N0 + 100} ${E0}</CgPoint>
  </CgPoints>
  <Alignments name="Vägar">
    <Alignment name="Väg 1" length="278.54" staStart="1000">
      <CoordGeom>
        <Line><Start pntRef="P1"/><End>${N0} ${E0 + 100}</End></Line>
        <Curve rot="ccw" radius="100"><Start>${N0} ${E0 + 100}</Start><Center>${N0 + 100} ${E0 + 100}</Center><End>${N0 + 100} ${E0 + 200}</End></Curve>
        <Spiral length="50" radiusStart="INF" radiusEnd="100" rot="ccw" spiType="clothoid"><Start>${N0 + 100} ${E0 + 200}</Start><PI>${N0 + 125} ${E0 + 200}</PI><End>${N0 + 150} ${E0 + 200}</End></Spiral>
      </CoordGeom>
    </Alignment>
  </Alignments>
  <Surfaces>
    <Surface name="Mark" desc="Befintlig mark">
      <Definition surfType="TIN">
        <Pnts>${points.join('')}</Pnts>
        <Faces>${faces.join('')}<F i="1">6 7 11</F></Faces>
      </Definition>
    </Surface>
  </Surfaces>
</LandXML>`;
  const signed = (ring) => { let a = 0; for (let i = 0; i + 1 < ring.length; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a / 2; };
  const created = [];

  test('landxml: points, an alignment and a TIN outline become rows of a map layer in the file\'s system, east first', async (assert) => {
    const p = await importer.preview(new File([XML], 'vag.xml', { type: 'application/xml' }), {});
    assert.equal(p.importer, 'landxml', 'a .xml file with the root LandXML');
    assert.equal(p.crs, 'EPSG:3006', 'the system of CoordinateSystem epsgCode');
    assert.deepEqual(p.columns, ['id', 'type', 'name', 'desc', 'code', 'z', 'z_min', 'z_max', 'length', 'sta_start', 'triangles', 'geometry_type', 'geometry']);
    assert.equal(p.totalRows, 4);
    assert.deepEqual(p.modelAble, { count: 1 }, 'the TIN can be a 3D model');
    const col = (r, name) => r[p.columns.indexOf(name)];
    const byId = Object.fromEntries(p.dataRows.map((r) => [col(r, 'id'), r]));
    assert.deepEqual(['type', 'code', 'desc', 'z'].map((c) => col(byId.P1, c)), ['CgPoint', 'BM', 'Fixpunkt', 12.5]);
    assert.deepEqual(JSON.parse(col(byId.P1, 'geometry')), { type: 'Point', coordinates: [E0, N0] }, 'north first in the file, east first in the row');
    assert.equal(col(byId.P2, 'z'), null, 'a point without a height');
    const road = byId['Väg 1'];
    assert.deepEqual([col(road, 'type'), col(road, 'length'), col(road, 'sta_start'), col(road, 'geometry_type')], ['Alignment', 278.54, 1000, 'LineString']);
    const line = JSON.parse(col(road, 'geometry')).coordinates;
    assert.deepEqual([line[0], line[1]], [[E0, N0], [E0 + 100, N0]], 'the line from the point reference');
    assert.equal(line.length, 48, 'line, 44 steps of two degrees on the quarter circle, its end and the spiral\'s chord');
    assert.ok(line.slice(2, 46).every(([e, n]) => Math.abs(Math.hypot(e - (E0 + 100), n - (N0 + 100)) - 100) < 1e-5 && e > E0 + 100 && n < N0 + 100), 'the arc turns anticlockwise around its centre');
    assert.deepEqual(line.slice(-2), [[E0 + 200, N0 + 100], [E0 + 200, N0 + 150]], 'the spiral as its chord');
    const mark = byId.Mark;
    assert.deepEqual(['type', 'desc', 'triangles', 'z_min', 'z_max'].map((c) => col(mark, c)), ['Surface', 'Befintlig mark', 16, 0, 6], 'the invisible face is left out');
    const shape = JSON.parse(col(mark, 'geometry'));
    assert.equal(shape.type, 'Polygon');
    assert.equal(shape.coordinates.length, 2, 'an outer ring and the hole of the missing cell');
    assert.deepEqual([shape.coordinates[0].length, shape.coordinates[1].length], [13, 5], 'closed rings');
    assert.deepEqual([signed(shape.coordinates[0]), signed(shape.coordinates[1])], [900, -100], 'outer anticlockwise, hole clockwise');
    return 'ok';
  });

  test('landxml: the map layer keeps the system, and the TIN as a 3D model is drawn from its glTF with its facts and source file', async (assert) => {
    const meta = await importer.run(new File([XML], 'vag.xml'), {}, null, 'Väg');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.ok(!got.kind || got.kind === 'table', 'a table');
    assert.equal(geo.crsOfMeta(got), 'EPSG:3006', 'the system is kept with the dataset');
    assert.ok(D.require('viz/leaflet').mapDefault(await datasets.columns(meta.id)), 'opens as a map');
    const p = await importer.preview(new File([XML], 'vag.xml'), { model: true });
    assert.equal(p.kind, 'model');
    assert.ok(p.model.geometry === 'mesh' && p.model.triangles === 16 && p.model.schema === 'LandXML 1.2', JSON.stringify(p.model));
    const m = await importer.run(new File([XML], 'vag.xml'), { model: true }, null, 'Mark i 3D');
    created.push(m.id);
    assert.equal(m.kind, 'model');
    assert.ok(m.model.geometry === 'mesh' && m.model.format === 'landxml' && m.model.crs === 'EPSG:3006' && m.model.triangles === 16, JSON.stringify(m.model));
    assert.deepEqual(m.model.origin, [E0 + 15, N0 + 15, 0], 'moved to the middle before the 32-bit floats');
    const cols = (await datasets.columns(m.id)).map((c) => c.name);
    const rows = await datasets.query(m.id);
    assert.deepEqual(rows.map((r) => [r[cols.indexOf('id')], r[cols.indexOf('guid')], r[cols.indexOf('typ')], r[cols.indexOf('namn')]]), [[1, 'Mark', 'Surface', 'Mark']]);
    const engine = (await datasets.ensureOpen(m.id)).engine;
    const props = await engine.exec("select namn, tal from _properties where id = 1 order by namn");
    assert.deepEqual(props[0].values, [['punkter', 16], ['trianglar', 16], ['z_max', 6], ['z_min', 0]]);
    assert.equal(await D.require('data/model').original(m.id), null, 'no IFC file for what reads one');
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(m.id);
    const st = drawn.stats.get(1);
    const r = (v) => Math.round(v * 1000) / 1000;
    assert.ok(drawn.elements === 1 && drawn.triangles === 16, 'one element of 16 triangles');
    assert.deepEqual([st.min.map(r), st.max.map(r)], [[-15, 0, -15], [15, 6, 15]], 'east on x, the height up, north towards -z');
    assert.ok(Math.abs(st.area - 800 * Math.sqrt(1.02)) < 0.01, 'the sloped area: ' + st.area);
    const out = await D.require('io/export').exportDataset(m.id, 'model-original');
    assert.equal(out.filename, 'vag.xml');
    assert.ok((await out.blob.text()).includes('<LandXML'), 'the file read is the original');
    draw.clearCache();
    return 'ok';
  });

  test('landxml: a file without a name is recognised by its root, and files that are not LandXML or hold nothing are said to be so', async (assert) => {
    const file = await importer.recognise(new File([XML], t('import.paste.file')));
    assert.equal((importer.recognisedAs(file) || {}).id, 'landxml');
    assert.equal((await importer.preview(file, {})).importer, 'landxml');
    const refused = async (content, opts = {}) => { try { await importer.preview(new File([content], 'fel.landxml'), opts); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused('<LandXML version="1.2"><CgPoints>'), t('import.err.landxml'), 'XML that does not parse');
    assert.equal(await refused('<?xml version="1.0"?><Survey/>'), t('import.err.landxml'), 'another root');
    assert.equal(await refused('<LandXML version="1.2"><CgPoints/></LandXML>'), t('import.err.landxml.empty'));
    const flat = landxml.outline([[0, 1, 2], [0, 2, 1]], [[0, 0, 0], [1, 0, 0], [0, 1, 0]]);
    assert.equal(flat.type, 'Polygon', 'triangles that turn different ways: the convex hull');
    return 'ok';
  });

  test('landxml: Inhämta offers the TIN as a 3D model, and the switch imports it without the column step', async (assert) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } };
    const button = (root, label) => Array.from(root.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('dm-dropzone'), 3000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File([XML], 'terrang.xml', { type: 'application/xml' })] }, bubbles: true }));
      const sw = /** @type {any} */ (await waitFor(() => root.querySelector('[data-import-model]'), 8000, 'the 3D switch'));
      assert.ok(!sw.checked, 'a map layer unless asked');
      assert.ok(root.querySelector('[data-import-columns]'), 'the map layer has columns to choose');
      sw.checked = true;
      sw.dispatchEvent(new Event('change', { bubbles: true }));
      // Importera stands there all the time (P-2397): the file is read again as a model first, which the hint tells of.
      await waitFor(() => root.textContent.includes(t('mesh.import.hint')), 8000, 'what the import makes');
      const go = await waitFor(() => { const b = button(root, t('common.import')); return b && !b.querySelector('button').disabled ? b : null; }, 5000, 'Import without the column step');
      /** @type {HTMLElement} */ (go.querySelector('button')).click();
      await waitFor(() => root.querySelector('.dm-success'), 10000, 'the result');
      const made = await waitFor(() => shell.store.get().datasets.find((d) => d.name === 'terrang' && d.kind === 'model'), 3000, 'the model');
      created.push(made.id);
      assert.equal(made.model.geometry, 'mesh');
    } finally { root.remove(); }
    return 'ok';
  }, 45000);

  test('landxml: a file with nothing but terrain is a 3D model from the start, chosen or sorted, and its map layer when asked for (P-2606)', async (assert) => {
    const bare = XML.replace(/<CgPoints>[\s\S]*<\/Alignments>/, ''); const file = () => new File([bare], 'terrangyta.xml', { type: 'application/xml' });
    const p = await importer.preview(file(), {});
    assert.deepEqual([p.kind, p.modelAble], ['model', { count: 1, only: true }]);
    assert.equal((await importer.preview(file(), { model: false })).kind, 'landxml', 'the outline is still there to choose');
    const m = await importer.run(file(), {}, null, 'Bara mark'); created.push(m.id);
    assert.ok(m.kind === 'model' && (await D.ensure(['bearbeta', 'plan'], () => D.require('data/plan-ground'))).isTerrain(m), 'terrain for the checks');
    const flat = await importer.run(file(), { model: false }, null, 'Konturen'); created.push(flat.id);
    assert.ok(!flat.kind || flat.kind === 'table');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('dm-dropzone'), 3000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file()] }, bubbles: true }));
      const sw = /** @type {any} */ (await waitFor(() => root.querySelector('[data-import-model]'), 8000, 'the 3D switch'));
      assert.ok(sw.checked, 'on from the start');
      sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => root.querySelector('[data-import-columns]'), 8000, 'the map layer\'s columns when it is turned off');
      assert.ok(!/** @type {any} */ (root.querySelector('[data-import-model]')).checked, 'and it stays off');
    } finally { root.remove(); }
    return 'ok';
  }, 45000);

  test('landxml: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
