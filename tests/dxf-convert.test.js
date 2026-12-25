// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * To and from DXF (P-455, decision F631 a): the file the app writes from the start (io/dxf-write), a model's drawings in natural size
 * with hidden lines, hatching and dimensions (viz/model-dxf), tables and plans with geometry (io/dxf-places), and a drawing with a
 * coordinate system made into a map layer (data/dxf-geo). Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const dxf = D.require('data/dxf');
  const dxfFile = D.require('data/dxf-file');
  const datasets = D.require('data/datasets');
  const COLUMNS = ['id', 'typ', 'lager', 'farg', 'langd', 'area', 'text', 'x', 'y'];
  const col = (name) => COLUMNS.indexOf(name);
  const read = (bytes) => dxf.read(dxfFile.decode(bytes));
  const near = (a, b, d = 0.01) => Math.abs(a - b) <= d;
  const created = [];
  async function waitFor(fn, ms = 5000, label = 'condition') { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } }

  test('dxf-convert: a drawing written from the start is read back with its layers, line types, texts, dimension and unit', async (assert) => {
    const writer = await D.ensure(['draw'], () => D.require('io/dxf-write'));
    for (const unit of ['mm', 'm']) {
      const k = unit === 'mm' ? 1000 : 1;
      const d = writer.create({ unit, comments: [writer.crsComment('SWEREF 99 TM', 3006)] });
      d.line([0, 0], [4 * k, 0], { layer: 'Vägg/yttre', dash: [0.3 * k, 0.1 * k], colour: 1 });
      d.polyline([[0, 0], [2 * k, 0, 1], [2 * k, 2 * k]], { layer: 'Yta', closed: true });
      d.circle([k, k], k); d.point([k, 2 * k]); d.solid([0, 0], [k, 0], [0, k]);
      d.text([k, k], 'Kök Ω 20 m²\r\n  0\r\nLINE', { layer: 'Text', height: 0.2 * k, align: 1, valign: 2 });
      d.dimension({ a: [0, 0], b: [4 * k, 0], da: [0, -k], db: [4 * k, -k], text: '4 000', scale: 100, layer: 'Mått' });
      d.group(() => { d.line([0, 0], [k, k]); d.line([k, 0], [0, k]); }, { layer: 'Skraffering' });
      const got = d.finish();
      assert.equal(got.entities, 8);
      const back = await read(got.bytes);
      assert.deepEqual(back.rows.map((r) => r[1]), ['LINE', 'POLYLINE', 'CIRCLE', 'POINT', 'SOLID', 'TEXT', 'DIMENSION', 'INSERT'], unit);
      assert.equal(back.summary.units, unit); assert.equal(back.summary.version, 'AC1009'); assert.equal(back.summary.crs, 'EPSG:3006');
      assert.equal(back.rows[0][col('lager')], 'Vagg_yttre', 'a layer has only the letters release 12 allows');
      assert.ok(near(back.rows[1][col('langd')], (4 + Math.PI + 0) * k - (2 - Math.hypot(2, 2)) * k, 0.02 * k), 'the arc is an arc: ' + back.rows[1][col('langd')]);
      assert.equal(back.rows[5][col('text')], 'Kök Ω 20 m²   0 LINE', 'every letter, on one line, so that a text adds no object');
      assert.ok(back.svg.includes('>4 000<'), 'the dimension with its measure');
      assert.ok(got.bytes.includes(0xf6), 'ANSI_1252 letters are one byte'); assert.ok(new TextDecoder('windows-1252').decode(got.bytes).includes('\\U+03A9'), 'the others as \\U+XXXX');
      // Every pair of lines is a code and a value, and what was written can be edited like any drawing.
      assert.equal(dxfFile.kindsOf(got.bytes).rows.length, 8);
      assert.ok((await dxfFile.edit(got.bytes, [])).bytes.every((v, i) => v === got.bytes[i]));
    }
    return 'ok';
  });

  test('dxf-convert: a drawing in natural size hides what lies behind, hatches as one object, measures with dimensions, and stands in the model\'s coordinates', async (assert) => {
    const drawer = await D.ensure(['kontrollera'], () => D.require('viz/model-dxf')); const hatching = D.require('viz/model-hatch');
    /** A sheet as viz/model-sheets gives one: ten by six metres at (100, 200), a line behind a face, a cut with a hole, a measure. */
    const sheet = (label, x0, y0) => ({
      label, scale: 100, site: {
        focus: [x0, y0, x0 + 10, y0 + 6],
        draw: (ctx, toMm, h) => {
          const line = (a, b) => { ctx.beginPath(); const p = toMm(a); const q = toMm(b); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); };
          const P = (x, y) => [x0 + x, y0 + y];
          const ring = (pts) => { pts.map(toMm).forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };
          ctx.strokeStyle = '#000000';
          ctx.layer = 'IfcBeam-SEEN'; line(P(0, 1), P(10, 1)); line(P(0, 5), P(10, 5));
          // A nearer face of two triangles, two metres wide, over the first line.
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ring([P(4, 0), P(6, 0), P(6, 2)]); ring([P(4, 0), P(6, 2), P(4, 2)]); ctx.fill();
          // A cut with a hole: paper, hatching, outline.
          const wall = () => { ctx.beginPath(); ring([P(1, 3), P(4, 3), P(4, 6), P(1, 6)]); ring([P(2, 4), P(3, 4), P(3, 5.5), P(2, 5.5)]); };
          wall(); ctx.fill();
          const rings = hatching.wound([[P(1, 3), P(4, 3), P(4, 6), P(1, 6)], [P(2, 4), P(3, 4), P(3, 5.5), P(2, 5.5)]].map((r) => r.map(toMm)));
          ctx.hatch(hatching.linesOver(rings, { angle: 45, spacing: Math.SQRT2 }), '#000000');
          ctx.layer = 'IfcWall'; line(P(1, 3), P(4, 3)); line(P(4, 3), P(1, 3));
          ctx.dimension(toMm(P(1, 3)), toMm(P(4, 3)), toMm(P(1, 2.5)), toMm(P(4, 2.5)), '3 000');
          ctx.layer = 'ROOMS'; ctx.font = h.font(h.SIZE.body); ctx.textAlign = 'center'; ctx.fillStyle = '#000000'; const c = toMm(P(8, 3)); ctx.fillText('Sovrum', c[0], c[1]);
        },
      },
    });
    for (const [units, k] of /** @type {Array<['mm'|'m', number]>} */ ([['mm', 1000], ['m', 1]])) {
      const got = await drawer.fromSheets([sheet('Plan 1', 100, 200), sheet('Sektion A-A', 100, 0)], { units, name: 'Huset' });
      const back = await read(got.bytes);
      const own = back.rows.filter((r) => r[col('x')] < 112 * k);
      const beam = own.filter((r) => r[1] === 'LINE' && r[2] === 'IfcBeam-SEEN' && near(r[col('y')], 201 * k, 0.001 * k));
      assert.equal(beam.length, 2, 'the line is cut in two by the face'); assert.ok(beam.every((r) => near(r[col('langd')], 4 * k, 0.005 * k)), beam.map((r) => r[col('langd')]).join(' '));
      const upper = own.filter((r) => r[2] === 'IfcBeam-SEEN' && near(r[col('y')], 205 * k, 0.001 * k)).map((r) => r[col('langd')] / k).sort();
      assert.equal(upper.length, 3, 'and by the cut, but not in its hole: ' + upper.join(' ')); assert.ok(near(upper[0], 1) && near(upper[1], 1) && near(upper[2], 6));
      assert.equal(own.filter((r) => r[2] === 'IfcWall').length, 1, 'a line drawn twice is written once');
      const hatch = back.rows.filter((r) => r[2] === 'HATCH');
      assert.equal(hatch.length, 2, 'one object of hatching for each drawing');
      // The hatched area over the lines' distance is their length: 9 less 1.5 square metres, 2 mm / √2 apart on the paper.
      assert.ok(near(hatch[0][col('langd')] / k, 7.5 / (0.2 / Math.SQRT2), 1.5), 'the lines stop at the hole: ' + hatch[0][col('langd')]);
      assert.equal(back.rows.filter((r) => r[1] === 'DIMENSION' && r[2] === 'DIMENSIONS').length, 2);
      assert.ok(back.svg.includes('>3 000<'), 'measured in millimetres whatever the file\'s unit');
      assert.deepEqual(back.rows.filter((r) => r[2] === 'TITLES').map((r) => r[col('text')]), ['Plan 1', '1:100  Huset', 'Sektion A-A', '1:100  Huset']);
      assert.deepEqual(got.drawings.map((d) => d.offset), [[0, 0], [20, 200]], 'the first where the model has it, the next beside it');
      assert.equal(back.summary.units, units);
    }
    return 'ok';
  });

  test('dxf-convert: a table with geometry becomes DXF in its own system, layers and texts from columns, and the drawing becomes the same map layer again', async (assert) => {
    const exporter = D.require('io/export');
    const imports = D.require('io/import');
    const area = { type: 'Polygon', coordinates: [[[674000, 6580000], [674100, 6580000], [674100, 6580050], [674000, 6580050], [674000, 6580000]], [[674010, 6580010], [674020, 6580010], [674020, 6580020], [674010, 6580020], [674010, 6580010]]] };
    const line = { type: 'LineString', coordinates: [[674000.125, 6580100], [674050, 6580150.5]] };
    const meta = await datasets.create({ name: 'Ytor & linjer', importOptions: { crs: 'EPSG:3006' }, columns: [{ name: 'slag', type: 'text' }, { name: 'beteckning', type: 'text' }, { name: 'geometry', type: 'text' }],
      rows: [['Kvarter', 'B1', JSON.stringify(area)], ['Väg', 'V\r\n  0\r\nLINE', JSON.stringify(line)], ['Punkt', null, 'POINT (674010 6580200)'], ['Tom', 'x', null]] });
    created.push(meta.id);
    const format = exporter.formatsFor(meta, { geometry: true }).find((f) => f.id === 'dxf');
    assert.ok(format && format.places && !format.unavailable, 'offered for places');
    for (const units of ['m', 'mm']) {
      const { blob, filename } = await exporter.exportDataset(meta.id, 'dxf', { units, layer: 'slag', text: 'beteckning' });
      assert.ok(/\.dxf$/.test(filename), filename);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const back = await read(bytes);
      assert.deepEqual(back.rows.map((r) => [r[1], r[2]]), [['POLYLINE', 'Kvarter'], ['POLYLINE', 'Kvarter'], ['POLYLINE', 'Vag'], ['POINT', 'Punkt'], ['TEXT', 'Kvarter_TEXT'], ['TEXT', 'Vag_TEXT']], 'a hole is an outline of its own; a value adds no object');
      assert.equal(back.summary.crs, 'EPSG:3006'); assert.equal(back.summary.units, units);
      assert.ok(new TextDecoder('windows-1252').decode(bytes).includes('beteckning: B1'), 'the values follow as extended data');
      // And back: the drawing as a dataset, made a map layer with the system the file names.
      const drawing = await imports.run(new File([blob], `tillbaka-${units}.dxf`), { format: 'model' }, null, 'Tillbaka ' + units);
      created.push(drawing.id);
      const geoMaker = D.require('data/dxf-geo');
      const guess = geoMaker.guess((await datasets.get(drawing.id)).model);
      assert.deepEqual(guess, { unit: units, crs: '3006' });
      const layer = await geoMaker.toPlaces(drawing.id, Object.assign({ without: new Set(['Kvarter_TEXT', 'Vag_TEXT']) }, guess));
      created.push(layer.id);
      const rows = await datasets.allRows(layer.id);
      const shapes = rows.map((r) => JSON.parse(r[5]));
      assert.deepEqual(shapes.map((g) => g.type), ['Polygon', 'Polygon', 'LineString', 'Point']);
      assert.deepEqual(shapes[0].coordinates[0], area.coordinates[0]); assert.deepEqual(shapes[3].coordinates, [674010, 6580200]);
      assert.ok(shapes[2].coordinates.every((c, i) => near(c[0], line.coordinates[i][0], 0.001) && near(c[1], line.coordinates[i][1], 0.001)), 'within a millimetre');
      const places = JSON.parse(await (await exporter.exportDataset(layer.id, 'geojson')).blob.text());
      assert.ok(near(places.features[3].geometry.coordinates[0], 18.05, 0.1) && near(places.features[3].geometry.coordinates[1], 59.33, 0.1), 'in Stockholm: ' + places.features[3].geometry.coordinates);
      let said = ''; try { await geoMaker.toPlaces(drawing.id, { crs: '3006', unit: 'km' }); } catch (err) { said = err.message; }
      assert.ok(said.includes('SWEREF 99 TM'), 'coordinates outside the system are refused: ' + said);
    }
    // Degrees are written in SWEREF 99 TM.
    const points = await datasets.create({ name: 'Punkter', columns: [{ name: 'longitud', type: 'number' }, { name: 'latitud', type: 'number' }], rows: [[18.0686, 59.3293], [18.07, 59.33]] });
    created.push(points.id);
    const back = await read(new Uint8Array(await (await exporter.exportDataset(points.id, 'dxf')).blob.arrayBuffer()));
    assert.equal(back.summary.crs, 'EPSG:3006'); assert.ok(near(back.rows[0][col('x')], 674600, 200) && near(back.rows[0][col('y')], 6580800, 300), back.rows[0].join(' '));
    return 'ok';
  }, 60000);

  test('dxf-convert: degrees are written in the system of the country they lie in, also just across the Sound (P-2200)', (assert) => {
    const at = D.require('io/dxf-places').systemFor;
    assert.deepEqual([at(13.0, 55.6), at(12.7, 56.05), at(18.06, 59.33), at(24.13, 65.83)], ['3006', '3006', '3006', '3006'], 'Malmö, Helsingborg, Stockholm, Haparanda');
    assert.deepEqual([at(12.58, 55.68), at(12.6, 56.03), at(10.2, 56.15), at(14.8, 55.1)], ['25832', '25832', '25832', '25832'], 'Köpenhamn, Helsingör, Århus, Bornholm');
    assert.deepEqual([at(10.75, 59.91), at(17.43, 68.44), at(24.94, 60.17)], ['25832', '25833', '25835'], 'Oslo, Narvik, Helsingfors');
  });

  test('dxf-convert: a hatch keeps its islands as holes, a block becomes its lines, a text its point', async (assert) => {
    const maker = await D.ensure(['model'], () => D.require('data/dxf-geo'));
    const shapes = maker.shapesOf('<svg><g data-layer="a&lt;"><g data-id="1"><path d="M0 0L10 0L10 -10L0 -10ZM2 -2L8 -2L8 -8L2 -8ZM4 -4L5 -4L5 -5Z" fill="x"/></g><g data-id="2"><g stroke="#fff"><path d="M0 0L1 -1"/><path d="M0 0L2 0L2 -2Z"/></g></g><g data-id="3"><circle cx="3" cy="-4" r="0.5"/></g></g></svg>');
    const hatch = maker.geometryOf('HATCH', shapes.get(1), null);
    assert.equal(hatch.type, 'MultiPolygon'); assert.deepEqual(hatch.coordinates.map((p) => p.length), [2, 1], 'an island in the hole is an area again');
    assert.equal(maker.geometryOf('INSERT', shapes.get(2), [0, 0]).type, 'MultiLineString');
    const box = [674000, 6580000, 674100, 6580200];
    assert.deepEqual(maker.guess({ units: 'in', bounds: box }), { unit: 'm', crs: '3006' }, 'QGIS writes inches: metres fit');
    assert.deepEqual(maker.guess({ units: 'mm', bounds: [0, 0, 9000, 5000] }), { unit: 'mm', crs: '' }, 'a drawing without a place');
    assert.deepEqual(maker.geometryOf('POINT', shapes.get(3), null), { type: 'Point', coordinates: [3, 4] });
    assert.deepEqual(maker.geometryOf('TEXT', undefined, [7, 8]), { type: 'Point', coordinates: [7, 8] });
    return 'ok';
  });

  test('dxf-convert: an IFC model\'s drawings are written by class, in millimetres unless metres are chosen', async (assert) => {
    const house = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, spaces: true, groups: true })], 'cadhuset.ifc'), { format: 'model' }, null, 'CAD-huset');
    created.push(house.id);
    const exporter = D.require('io/export');
    const sizes = [];
    for (const units of [undefined, 'm']) {
      const back = await read(new Uint8Array(await (await exporter.exportDataset(house.id, 'model-drawings-dxf', { units })).blob.arrayBuffer()));
      assert.equal(back.summary.units, units || 'mm');
      const layers = back.summary.layers.map((l) => l.name);
      for (const name of ['IfcWall', 'DIMENSIONS', 'TITLES', 'LEVELS', 'ROOMS']) assert.ok(layers.includes(name), name + ' among ' + layers.join(', '));
      assert.equal(back.rows.filter((r) => r[2] === 'TITLES').length, 16, 'eight drawings with a name and a scale');
      sizes.push(back.summary.bounds[2] - back.summary.bounds[0]);
    }
    assert.ok(near(sizes[0] / sizes[1], 1000, 1), sizes.join(' '));
    return 'ok';
  }, 90000);

  test('dxf-convert: of a plan only the boundary of its area can be written, on a layer of its own, and the choice is there only for a plan with one', async (assert) => {
    const exporter = D.require('io/export');
    const box = (x, y, w) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]] });
    const columns = ['objektid', 'objekttyp', 'beteckning', 'geometri'].map((name) => ({ name, type: 'text' }));
    const make = async (name, rows) => { const m = await datasets.create({ name, kind: 'plan', importOptions: { crs: 'EPSG:3006' }, columns, rows }); created.push(m.id); return m; };
    const plan = await make('Provplan med gräns', [['a', 'planomrade', 'DP 1', box(674000, 6580000, 100)], ['b', 'anvandning', 'B', box(674000, 6580000, 50)]]);
    const bare = await make('Provplan utan gräns', [['b', 'anvandning', 'B', box(674000, 6580000, 50)]]);
    const layer = 'Planomradesgrans';
    const back = await read(new Uint8Array(await (await exporter.exportDataset(plan.id, 'dxf', { objects: 'boundary', layer: 'objekttyp', text: 'beteckning' })).blob.arrayBuffer()));
    if (D.require('ui/i18n').t('export.dxf.boundary.layer') === 'Planområdesgräns') assert.deepEqual(back.rows.map((r) => [r[1], r[2]]), [['POLYLINE', layer]], 'one closed line and no text');
    assert.equal(back.rows.length, 1); assert.deepEqual(back.summary.bounds, [674000, 6580000, 674100, 6580100]);
    assert.equal((await read(new Uint8Array(await (await exporter.exportDataset(plan.id, 'dxf')).blob.arrayBuffer()))).rows.length, 4, 'else every object with its text');
    // Read again as a drawing and made a map layer, the boundary is one area, which the plan's *Form från lager* takes as it is.
    const model = await D.ensure(['model'], () => D.require('data/model')); const places = await D.ensure(['model'], () => D.require('data/dxf-geo'));
    const again = await model.createDxfDataset({ name: 'Gräns tillbaka', fileName: 'grans.dxf', bytes: new Uint8Array(await (await exporter.exportDataset(plan.id, 'dxf', { objects: 'boundary' })).blob.arrayBuffer()), source: { kind: 'file', fileName: 'grans.dxf' } });
    created.push(again.id);
    const map = await places.toPlaces(again.id, places.guess((await datasets.get(again.id)).model)); created.push(map.id);
    const areas = (await datasets.allRows(map.id)).map((r) => JSON.parse(String(r[5])));
    assert.equal(areas.length, 1); assert.equal(areas[0].type, 'Polygon');
    assert.deepEqual(areas[0].coordinates[0].slice(1).map((p) => p.join(' ')).sort(), JSON.parse(box(674000, 6580000, 100)).coordinates[0].slice(1).map((p) => p.join(' ')).sort(), 'the same corners');
    let said = ''; try { await exporter.exportDataset(bare.id, 'dxf', { objects: 'boundary' }); } catch (err) { said = err.message; }
    assert.ok(said, 'a plan without one says so');
    const ui = D.require('ui/share/dxf-choices');
    const fields = ui.exportFields(plan, 'dxf'); const what = /** @type {any} */ (await waitFor(() => fields.el.querySelector('[data-dxf-objects]'), 10000, 'the choice'));
    what.value = 'boundary'; what.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(fields.state.objects, 'boundary'); assert.ok(fields.el.querySelector('[data-dxf-layer]').hidden && fields.el.querySelector('[data-dxf-text-column]').hidden, 'the columns go');
    const without = ui.exportFields(bare, 'dxf'); await waitFor(() => without.el.querySelector('[data-dxf-layer]'), 10000, 'the columns');
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(without.el.querySelector('[data-dxf-objects]'), null);
    return 'ok';
  }, 60000);

  test('dxf-convert: Exportera asks for the unit and the columns, and Bearbeta makes a drawing a map layer', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const drawing = (await datasets.list()).find((d) => d.name === 'Tillbaka m');
      assert.ok(drawing, 'the drawing of the test above');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === drawing.id), 5000, 'the drawing in the store');
      shell.store.set({ selectedId: drawing.id });
      shell.activate('bearbeta');
      const button = await waitFor(() => root.querySelector('[data-dxf-geo]'), 15000, 'the button');
      /** @type {HTMLElement} */ (button.querySelector('button') || button).click();
      const system = /** @type {any} */ (await waitFor(() => document.querySelector('[data-dxf-geo-crs]'), 15000, 'the dialog'));
      assert.equal(system.value, '3006', 'the system the file names is chosen'); assert.equal(/** @type {any} */ (document.querySelector('[data-dxf-geo-unit]')).value, 'm');
      const make = /** @type {any} */ (system.closest('dialog').querySelector('.dm-dialog-actions').lastElementChild);
      (make.querySelector('button') || make).click();
      const layer = await waitFor(async () => (await datasets.list()).find((d) => d.name.startsWith('Tillbaka m,') && !created.includes(d.id)), 10000, 'the map layer');
      created.push(layer.id);
      assert.equal(layer.rowCount, 6);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === layer.id), 5000, 'the layer in the store');
      shell.store.set({ selectedId: layer.id });
      shell.activate('exportera');
      const format = /** @type {any} */ (await waitFor(() => Array.from(root.querySelectorAll('dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === 'dxf')), 15000, 'the formats'));
      format.value = 'dxf'; format.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(/** @type {any} */ (await waitFor(() => root.querySelector('[data-dxf-units]'), 5000, 'the unit')).value, 'm');
      assert.equal(/** @type {any} */ (await waitFor(() => root.querySelector('[data-dxf-layer]'), 15000, 'the columns')).value, 'lager', 'the drawing\'s layers are the file\'s');
      return 'ok';
    } finally { root.remove(); dxf.stop(); }
  }, 60000);

  test('dxf-convert: the test datasets are removed', async (assert) => { for (const id of created) await datasets.remove(id).catch(() => {}); assert.ok(true); return 'ok'; });
})();
