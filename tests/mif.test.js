// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for MapInfo MIF/MID as a map layer (io/importers/mif, PLAN 12 c) on a small hand-written pair in SWEREF 99 TM with
 * WindowsLatin1 text: a point, a line, a polyline, a polyline of two sections, a region with a hole, a region of two islands, an
 * object without geometry, a text and a rectangle, with their style lines, and a MID with quotes, an empty value and a date. The
 * coordinate systems MapInfo writes for SWEREF 99, RT 90, UTM, WGS 84 and Web Mercator; an unknown one is asked. A MIF without its
 * MID, a pair that does not match and a MapInfo table of no kind are refused with a message (tables: mitab.test.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const mif = D.require('io/importers/mif');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const leaflet = D.require('viz/leaflet');
  const created = [];
  /** A text as WindowsLatin1 bytes (every character below 256). */
  const latin1 = (s) => new Uint8Array(Array.from(s, (c) => c.charCodeAt(0)));
  const ring = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((p) => p.join(' ')).join('\n');
  const head = (coordsys = 'CoordSys Earth Projection 8, 33, "m", 15, 0, 0.9996, 500000, 0 Bounds (-7745844.3, 3500000) (8745844.3, 9997964.9)') => `Version 300
Charset "WindowsLatin1"
Delimiter ","
${coordsys}
Columns 4
  ID Integer
  Namn Char(30)
  Yta Float
  Datum Date
Data
`;
  const MIF = head() + `
Point 674000 6580000
    Symbol (35,0,12)
Line 674000 6580000 674100 6580100
    Pen (1,2,0)
Pline 3
674000 6580000
674050 6580050
674100 6580000
Pline Multiple 2
  2
674000 6580000
674010 6580010
  2
674020 6580020
674030 6580030
Region 2
  5
${ring(674000, 6580000, 100, 100)}
  5
${ring(674020, 6580020, 60, 60)}
    Pen (1,2,0)
    Brush (2,16777215,16777215)
    Center 674050 6580050
Region 2
  4
674200 6580000
674300 6580000
674300 6580100
674200 6580000
  4
674400 6580000
674500 6580000
674500 6580100
674400 6580000
none
Text "Kvarteret Åsen"
    674000 6580000 674100 6580020
    Font ("Arial",0,0,0)
Rect 674000 6580000 674010 6580010
`;
  const MID = `1,"Brunn",0,20261130
2,"Väg ""A""",,20260101
3,"Stig",1.5,
4,"Två delar",2,
5,"Gård",3600,
6,"Öar",10000,
7,"Ingen",,
8,"Text",,
9,"Ruta",100,
`;
  const pair = () => { const files = [new File([latin1(MIF)], 'lager.mif'), new File([latin1(MID)], 'lager.mid')]; return mif.bundle(files); };

  test('mif: the pair is a map layer with the MID\'s columns in their types and every kind of object as GeoJSON', async (assert) => {
    const files = pair();
    assert.equal(files.length, 1, 'the MID goes with its MIF');
    const p = await importer.preview(files[0], {});
    assert.equal(p.importer, 'mif');
    assert.equal(p.crs, 'EPSG:3006');
    assert.ok(!p.crsAsk && !p.crsUnknown);
    assert.deepEqual(p.columns, ['ID', 'Namn', 'Yta', 'Datum', 'mif_text', 'geometry_type', 'geometry']);
    assert.equal(p.totalRows, 9);
    const col = (r, name) => p.dataRows[r][p.columns.indexOf(name)];
    const shape = (r) => JSON.parse(col(r, 'geometry'));
    assert.deepEqual([col(0, 'ID'), col(0, 'Namn'), col(0, 'Yta'), col(0, 'Datum')], [1, 'Brunn', 0, '2026-11-30'], 'typed values');
    assert.deepEqual([col(1, 'Namn'), col(1, 'Yta')], ['Väg "A"', null], 'quotes, WindowsLatin1 and an empty value');
    assert.deepEqual(shape(0), { type: 'Point', coordinates: [674000, 6580000] });
    assert.deepEqual(shape(1), { type: 'LineString', coordinates: [[674000, 6580000], [674100, 6580100]] });
    assert.equal(shape(2).coordinates.length, 3);
    assert.equal(shape(3).type, 'MultiLineString');
    const yard = shape(4);
    assert.ok(yard.type === 'Polygon' && yard.coordinates.length === 2, 'a region with a hole: ' + JSON.stringify(yard));
    const area = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a; };
    assert.ok(area(yard.coordinates[0]) > 0 && area(yard.coordinates[1]) < 0, 'the outer ring anticlockwise, the hole clockwise');
    assert.ok(shape(5).type === 'MultiPolygon' && shape(5).coordinates.length === 2, 'two islands');
    assert.deepEqual([col(6, 'geometry'), col(6, 'geometry_type')], [null, null], 'none');
    assert.deepEqual([col(7, 'mif_text'), shape(7).coordinates], ['Kvarteret Åsen', [674050, 6580010]], 'a text in the middle of its box');
    assert.equal(shape(8).coordinates[0].length, 5, 'a rectangle');
    assert.equal(col(0, 'mif_text'), null);
    const meta = await importer.run(files[0], { format: 'mif' }, null, 'MIF-lager');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(geo.crsOfMeta(got), 'EPSG:3006');
    const cols = await datasets.columns(meta.id);
    assert.deepEqual(cols.slice(0, 4).map((c) => c.type), ['integer', 'text', 'number', 'date']);
    assert.ok(leaflet.mapDefault(cols), 'opens as a map');
    return 'ok';
  });

  test('mif: the coordinate systems MapInfo writes, and an unknown one is asked', async (assert) => {
    const crs = (text) => mif.coordSys(text).crs;
    assert.equal(crs('Earth Projection 1, 104'), 'EPSG:4326');
    assert.equal(crs('Earth Projection 8, 33, "m", 15, 0, 0.9996, 500000, 0 Bounds (0, 0) (1, 1)'), 'EPSG:3006');
    assert.equal(crs('Earth Projection 8, 104, "m", 15, 0, 0.9996, 500000, 0'), 'EPSG:32633', 'WGS 84');
    assert.equal(crs('Earth Projection 8, 115, "m", 21, 0, 0.9996, 500000, 0'), 'EPSG:25834', 'ETRS89');
    assert.equal(crs('Earth Projection 8, 33, "m", 18, 0, 1, 150000, 0'), 'EPSG:3011', 'SWEREF 99 18 00');
    assert.equal(crs('Earth Projection 8, 33, "m", 14.25, 0, 1, 150000, 0'), 'EPSG:3012', 'SWEREF 99 14 15');
    assert.equal(crs('Earth Projection 8, 1000, "m", 15.8082777778, 0, 1, 1500000, 0'), 'EPSG:3021', 'RT 90 2,5 gon V');
    assert.equal(crs('Earth Projection 10, 157, "m", 0'), 'EPSG:3857');
    assert.equal(crs('NonEarth Units "m" Bounds (0, 0) (100, 100)'), null);
    assert.equal(crs('Earth Projection 3, 33, "m", 15, 60, 58, 62, 0, 0'), null, 'a Lambert projection');
    const one = 'Version 300\nCoordSys NonEarth Units "m" Bounds (0, 0) (1000000, 10000000)\nColumns 0\nData\nPoint 674000 6580000\n';
    const p = await importer.preview(new File([one], 'lokalt.mif'), {});
    assert.ok(p.crsAsk && p.crsAsk.text === 'NonEarth Units "m"' && p.crs === '', 'asked: ' + JSON.stringify(p.crsAsk));
    assert.equal(p.totalRows, 1, 'no columns, no MID needed');
    const chosen = await importer.preview(new File([one], 'lokalt.mif'), { crs: '3011' });
    assert.equal(chosen.crs, 'EPSG:3011', 'the choice');
    const noSys = await importer.preview(new File(['Version 300\nColumns 0\nData\nPoint 18.07 59.33\n'], 'grader.mif'), {});
    assert.equal(noSys.crs, 'EPSG:4326', 'no CoordSys is longitude and latitude');
    return 'ok';
  });

  test('mif: a MIF without its MID, a pair that does not match, an unknown object and a TAB of no kind are refused with a message', async (assert) => {
    const refused = async (files) => { try { await importer.preview(mif.bundle(files)[0], {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused([new File([latin1(MIF)], 'ensam.mif')]), t('import.err.mif.nomid', { name: 'ensam.mid' }));
    assert.equal(await refused([new File([latin1(MIF)], 'kort.mif'), new File(['1,"a",0,\n'], 'kort.mid')]), t('import.err.mif.count', { objects: 9, rows: 1 }));
    assert.equal(await refused([new File(['Version 300\nColumns 0\nData\nSpline 3\n'], 'fel.mif')]), t('import.err.mif.object', { object: 'Spline', line: 4 }));
    assert.equal(await refused([new File(['!table\n!version 300\n!charset WindowsLatin1\n\nDefinition Table\n'], 'karta.tab')]), t('import.err.mapinfo.tab.type', { type: '?' }), 'MapInfo tables are read (mitab.test.js); one of no kind is not');
    const before = mif.limits.maxBytes;
    try {
      mif.limits.maxBytes = 1024;
      const all = pair();
      const size = Math.ceil((latin1(MIF).length + latin1(MID).length) / 1024) + ' kB';
      assert.equal(await refused(all), t('import.err.mif.large', { size, max: '1 kB' }));
    } finally { mif.limits.maxBytes = before; }
    return 'ok';
  });

  test('mif: the pair chosen together is sorted as one layer', async (assert) => {
    const pipeline = D.require('io/import-pipeline');
    const sorted = await pipeline.sortFiles([new File([latin1(MIF)], 'par.mif'), new File([latin1(MID)], 'par.mid'), new File(['a;b\n1;2\n3;4\n'], 'annat.csv')]);
    assert.deepEqual(sorted.groups.map((g) => g.importer).sort(), ['csv', 'mif']);
    assert.equal(sorted.skipped.length, 0, 'the MID is no file of its own');
    return 'ok';
  });

  test('mif: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
