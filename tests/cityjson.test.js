// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for CityJSON as a map layer (io/importers/cityjson, PLAN 12 c) on a small hand-written CityJSON 2.0 file in SWEREF 99 TM:
 * a box-shaped building (its lowest surface), a building whose GroundSurface is smaller than its roof (the semantics decide), a
 * terrain of four triangles (the convex hull), a lamp post (a point) and a building part without geometry. The transform is
 * applied, the system comes from metadata.referenceSystem and is kept with the dataset, a .json file is recognised by its
 * contents, and a CityJSON 1.0 file in a system the app cannot convert is said to be so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const cityjson = D.require('io/importers/cityjson');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const leaflet = D.require('viz/leaflet');
  const box = (a, b, c, d, e, f, g, h) => [[[[a, d, c, b]], [[e, f, g, h]], [[a, b, f, e]], [[b, c, g, f]], [[c, d, h, g]], [[d, a, e, h]]]];
  /** The file: vertices in millimetres from (674000, 6580000, 0), as a writer with a transform of 0.001 gives them. */
  const CITY = {
    type: 'CityJSON', version: '2.0',
    transform: { scale: [0.001, 0.001, 0.001], translate: [674000, 6580000, 0] },
    metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/3006' },
    CityObjects: {
      b1: { type: 'Building', attributes: { yearOfConstruction: 1965, type: 'flerbostadshus', measures: { floors: 3 } }, children: ['b1-p1'],
        geometry: [{ type: 'Solid', lod: '1', boundaries: box(0, 1, 2, 3, 4, 5, 6, 7) }] },
      'b1-p1': { type: 'BuildingPart', parents: ['b1'] },
      b2: { type: 'Building', attributes: { roofType: 'flat' },
        geometry: [{ type: 'MultiSurface', lod: '2.0', boundaries: [[[8, 11, 10, 9]], [[12, 13, 14, 15]]],
          semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }], values: [0, 1] } }] },
      terrain: { type: 'TINRelief', geometry: [{ type: 'CompositeSurface', lod: '1', boundaries: [[[16, 17, 20]], [[17, 18, 20]], [[18, 19, 20]], [[19, 16, 20]]] }] },
      lamp: { type: 'CityFurniture', geometry: [{ type: 'MultiPoint', lod: '1', boundaries: [21] }] },
    },
    vertices: [
      [0, 0, 0], [10000, 0, 0], [10000, 20000, 0], [0, 20000, 0], [0, 0, 9000], [10000, 0, 9000], [10000, 20000, 9000], [0, 20000, 9000],
      [20000, 0, 0], [25000, 0, 0], [25000, 5000, 0], [20000, 5000, 0], [20000, 0, 6000], [30000, 0, 6000], [30000, 10000, 6000], [20000, 10000, 6000],
      [40000, 0, 0], [60000, 0, 0], [60000, 20000, 0], [40000, 20000, 0], [50000, 10000, 1000],
      [5000, 30000, 0],
    ],
  };
  const text = JSON.stringify(CITY);
  const ring = (pts) => pts.map(([x, y]) => [674000 + x, 6580000 + y]);
  const created = [];

  test('cityjson: each CityObject is a row with its type, attributes, heights and a footprint in the file\'s system', async (assert) => {
    const p = await importer.preview(new File([text], 'kvarter.city.json'), {});
    assert.equal(p.importer, 'cityjson');
    assert.equal(p.crs, 'EPSG:3006', 'the system of metadata.referenceSystem');
    assert.ok(!p.crsUnknown, 'a system the map converts');
    assert.deepEqual(p.columns, ['id', 'type', 'parents', 'lod', 'z_min', 'z_max', 'yearOfConstruction', 'attributes.type', 'measures', 'roofType', 'geometry_type', 'geometry']);
    const rows = Object.fromEntries(p.dataRows.map((r) => [r[0], r]));
    assert.equal(p.totalRows, 5);
    const col = (id, name) => rows[id][p.columns.indexOf(name)];
    const shape = (id) => JSON.parse(col(id, 'geometry'));
    assert.deepEqual([col('b1', 'type'), col('b1', 'yearOfConstruction'), col('b1', 'attributes.type'), col('b1', 'measures'), col('b1', 'lod'), col('b1', 'z_min'), col('b1', 'z_max')],
      ['Building', 1965, 'flerbostadshus', '{"floors":3}', '1', 0, 9], 'type, attributes (one named type kept apart, an object as JSON), LoD and heights');
    assert.deepEqual(shape('b1'), { type: 'Polygon', coordinates: [ring([[10, 0], [10, 20], [0, 20], [0, 0], [10, 0]])] }, 'the lowest surface, transformed, closed and anticlockwise');
    assert.deepEqual(shape('b2'), { type: 'Polygon', coordinates: [ring([[25, 0], [25, 5], [20, 5], [20, 0], [25, 0]])] }, 'the GroundSurface, though the roof is larger');
    assert.deepEqual([col('b2', 'z_min'), col('b2', 'z_max'), col('b2', 'roofType')], [0, 6, 'flat']);
    assert.deepEqual(shape('terrain'), { type: 'Polygon', coordinates: [ring([[40, 0], [60, 0], [60, 20], [40, 20], [40, 0]])] }, 'no surface covers the terrain: the convex hull');
    assert.deepEqual([col('terrain', 'z_max'), col('terrain', 'geometry_type')], [1, 'Polygon']);
    assert.deepEqual(shape('lamp'), { type: 'Point', coordinates: [674005, 6580030] }, 'a point');
    assert.deepEqual([col('b1-p1', 'parents'), col('b1-p1', 'geometry'), col('b1-p1', 'lod')], ['b1', null, null], 'a part without geometry of its own');
    const lonLat = geo.toWgs84(shape('lamp'), p.crs).coordinates;
    assert.ok(lonLat[0] > 18 && lonLat[0] < 18.2 && lonLat[1] > 59.3 && lonLat[1] < 59.4, 'in Stockholm: ' + lonLat.join(', '));
    return 'ok';
  });

  test('cityjson: a .json file is recognised by its contents, the system is kept with the dataset, and the map opens', async (assert) => {
    const p = await importer.preview(new File([text], 'kvarter.json', { type: 'application/json' }), {});
    assert.equal(p.importer, 'cityjson', 'CityJSON in a .json file');
    const feature = await importer.preview(new File([JSON.stringify({ type: 'CityJSONFeature', id: 'b1', CityObjects: {}, vertices: [] })], 'del.json'), {});
    assert.equal(feature.importer, 'json', 'a CityJSONFeature of a sequence is not a CityJSON file');
    const meta = await importer.run(new File([text], 'kvarter.city.json'), {}, null, 'Kvarter');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(geo.crsOfMeta(got), 'EPSG:3006', 'the system is kept with the dataset');
    assert.equal(got.importOptions.format, 'cityjson');
    const cols = await datasets.columns(meta.id);
    assert.ok(leaflet.mapDefault(cols), 'opens as a map');
    const rows = await datasets.query(meta.id);
    assert.equal(rows.length, 5);
    return 'ok';
  });

  test('cityjson: CityJSON 1.0 without a transform, a system the app cannot convert, and files that are not CityJSON', async (assert) => {
    const old = { type: 'CityJSON', version: '1.0', metadata: { referenceSystem: 'urn:ogc:def:crs:EPSG::7415' },
      CityObjects: { a: { type: 'Building', geometry: [{ type: 'MultiSurface', lod: 1, boundaries: [[[0, 1, 2]]] }] } }, vertices: [[85000.5, 446000.25, 1], [85010.5, 446000.25, 1], [85010.5, 446010.25, 1]] };
    const table = cityjson.tableOf(old);
    assert.equal(table.crs, 'EPSG:7415', 'the URN of CityJSON 1.0');
    assert.deepEqual(JSON.parse(table.rows[0][table.columns.indexOf('geometry')]).coordinates[0], [[85000.5, 446000.25], [85010.5, 446000.25], [85010.5, 446010.25], [85000.5, 446000.25]], 'the vertices as they are');
    assert.equal(table.rows[0][table.columns.indexOf('lod')], '1');
    const p = await importer.preview(new File([JSON.stringify(old)], 'rotterdam.city.json'), {});
    assert.equal(p.crsUnknown, 'EPSG:7415', 'Inhämta says the places will not be drawn');
    const refused = async (content) => { try { await importer.preview(new File([content], 'fel.city.json'), {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused('{"type": "FeatureCollection", "features": []}'), t('import.err.cityjson'));
    assert.equal(await refused('{"type": "CityJSON", "version": "2.0"'), t('import.err.cityjson'), 'JSON that does not parse');
    assert.equal(await refused('{"type": "CityJSON", "version": "2.0", "CityObjects": {}, "vertices": []}'), t('import.err.cityjson.empty'));
    return 'ok';
  });

  test('cityjson: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
