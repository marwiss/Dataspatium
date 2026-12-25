// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for CityJSON as a map layer (io/importers/cityjson, PLAN 12 c) on a small hand-written CityJSON 2.0 file in SWEREF 99 TM:
 * a box-shaped building (its lowest surface), a building whose GroundSurface is smaller than its roof (the semantics decide), a
 * terrain of four triangles (the convex hull), a lamp post (a point) and a building part without geometry. The transform is
 * applied, the system comes from metadata.referenceSystem (a compound one with RH 2000 too) and is kept with the dataset, a
 * CityJSONSeq is joined into one model, a .json file is recognised by its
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

  /**
   * A file for 3D: a house in LoD 1 (a box) and LoD 2 (the same box with ground, roof and walls, and a window as a hole in the
   * front wall), a part of it without geometry, a tree placed from a template at twice its size (LoD 2) and a terrain in LoD 1.
   */
  const CITY3D = {
    type: 'CityJSON', version: '2.0',
    transform: { scale: [0.001, 0.001, 0.001], translate: [674000, 6580000, 0] },
    metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/3006' },
    CityObjects: {
      hus: { type: 'Building', attributes: { name: 'Huset', yearOfConstruction: 1965, measures: { floors: 3 } }, children: ['hus-del'], geometry: [
        { type: 'Solid', lod: 1, boundaries: box(0, 1, 2, 3, 4, 5, 6, 7) },
        { type: 'Solid', lod: 2, boundaries: [[[[0, 3, 2, 1]], [[4, 5, 6, 7]], [[0, 1, 5, 4], [8, 9, 10, 11]], [[1, 2, 6, 5]], [[2, 3, 7, 6]], [[3, 0, 4, 7]]]],
          semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }, { type: 'WallSurface' }], values: [[0, 1, 2, 2, 2, 2]] } },
      ] },
      'hus-del': { type: 'BuildingPart', parents: ['hus'] },
      trad: { type: 'SolitaryVegetationObject', geometry: [{ type: 'GeometryInstance', template: 0, boundaries: [12], transformationMatrix: [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1] }] },
      mark: { type: 'TINRelief', geometry: [{ type: 'CompositeSurface', lod: 1, boundaries: [[[13, 14, 17]], [[14, 15, 17]], [[15, 16, 17]], [[16, 13, 17]]] }] },
    },
    'geometry-templates': { templates: [{ type: 'MultiSurface', lod: 2, boundaries: [[[0, 1, 2]]] }], 'vertices-templates': [[0, 0, 0], [1, 0, 0], [0, 0, 1]] },
    vertices: [
      [0, 0, 0], [10000, 0, 0], [10000, 20000, 0], [0, 20000, 0], [0, 0, 9000], [10000, 0, 9000], [10000, 20000, 9000], [0, 20000, 9000],
      [2000, 0, 3000], [2000, 0, 5000], [4000, 0, 5000], [4000, 0, 3000],
      [30000, 0, 0],
      [40000, 0, 0], [60000, 0, 0], [60000, 20000, 0], [40000, 20000, 0], [50000, 10000, 1000],
    ],
  };

  test('cityjson: as a 3D model, each CityObject is an element with its attributes, at the highest level of detail by default', async (assert) => {
    const file = () => new File([JSON.stringify(CITY3D)], 'kvarter3d.city.json');
    const p = await importer.preview(file(), {});
    assert.deepEqual(p.modelAble, { count: 3, lods: ['1', '2'], lod: '2' }, 'three objects with surfaces, in LoD 1 and 2');
    const pm = await importer.preview(file(), { model: true });
    assert.ok(pm.kind === 'model' && pm.model.lod === '2' && pm.model.elements === 4 && pm.model.schema === 'CityJSON 2.0', JSON.stringify(pm.model));
    assert.deepEqual(pm.dataRows[0], ['Building', 'hus', 'Huset', 'LoD 2']);
    const meta = await importer.run(file(), { model: true }, null, 'Kvarter i 3D');
    created.push(meta.id);
    assert.ok(meta.kind === 'model' && meta.model.geometry === 'mesh' && meta.model.crs === 'EPSG:3006' && meta.model.lod === '2', JSON.stringify(meta.model));
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    const rows = await datasets.query(meta.id);
    const pick = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [pick(r, 'id'), pick(r, 'guid'), pick(r, 'typ'), pick(r, 'objekttyp'), pick(r, 'tagg')]),
      [[1, 'hus', 'Building', 'LoD 2', null], [2, 'hus-del', 'BuildingPart', null, 'hus'], [3, 'trad', 'SolitaryVegetationObject', 'LoD 2', null], [4, 'mark', 'TINRelief', 'LoD 1', null]], 'the terrain has only LoD 1, and is drawn in it');
    assert.deepEqual(JSON.parse(pick(rows[0], 'egenskaper')), { attributes: CITY3D.CityObjects.hus.attributes });
    const props = await (await datasets.ensureOpen(meta.id)).engine.exec('select namn, varde, tal from _properties where id = 1 order by namn');
    assert.deepEqual(props[0].values, [['measures', '{"floors":3}', null], ['name', 'Huset', null], ['yearOfConstruction', '1965', 1965]]);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(meta.id);
    assert.ok(drawn.elements === 3 && !drawn.byElement.has(2), 'the part without geometry is a row, not a mesh');
    assert.ok(Math.abs(drawn.stats.get(1).area - 936) < 1e-3, 'the walls, the roof and the ground, less the window: ' + drawn.stats.get(1).area);
    assert.equal(drawn.byElement.get(1).length / 3, 3, 'ground, roof and walls in their own colours');
    const tree = drawn.stats.get(3);
    assert.ok(Math.abs(tree.area - 2) < 1e-6 && Math.abs(tree.max[0] - tree.min[0] - 2) < 1e-6 && Math.abs(tree.max[1] - tree.min[1] - 2) < 1e-6, 'the template at twice its size, standing up');
    const low = await importer.run(file(), { model: true, lod: '1' }, null, 'Kvarter i LoD 1');
    created.push(low.id);
    assert.equal(low.model.lod, '1');
    const lowDrawn = await draw.meshesOf(low.id);
    assert.ok(Math.abs(lowDrawn.stats.get(1).area - 940) < 1e-3 && lowDrawn.byElement.get(1).length / 3 === 1, 'the box of LoD 1 in one colour: ' + lowDrawn.stats.get(1).area);
    assert.ok(lowDrawn.stats.has(3), 'the tree has no LoD 1 and is drawn in the lowest it has');
    const out = await D.require('io/export').exportDataset(low.id, 'model-original');
    assert.equal(out.filename, 'kvarter3d.city.json');
    draw.clearCache();
    return 'ok';
  });

  test('cityjson: a compound system with RH 2000 (EPSG:5845 and OGC\'s compound URL) and a CityJSONSeq of features with their own vertices', async (assert) => {
    // The compound codes: the plan system converts, the heights stay; the label says both.
    assert.deepEqual([geo.crsCode('EPSG:5845'), geo.crsCode('EPSG:5850'), geo.crsCode('https://www.opengis.net/def/crs/EPSG/0/5973'), geo.crsCode('EPSG:7416')], [3006, 3011, 25833, 25832], 'the plan systems');
    const url = 'https://www.opengis.net/def/crs-compound?1=https://www.opengis.net/def/crs/EPSG/0/3006&2=https://www.opengis.net/def/crs/EPSG/0/5613';
    assert.deepEqual([geo.crsCode(url), geo.crsLabel(url), geo.crsLabel('EPSG:5845'), geo.crsText('EPSG:5845'), geo.crsUnknown('EPSG:5845')], [3006, 'SWEREF 99 TM + RH 2000', 'SWEREF 99 TM + RH 2000', 'SWEREF 99 TM + RH 2000 (EPSG:5845)', false], 'the compound URL and its name');
    const ll = geo.toWgs84({ type: 'Point', coordinates: [674000, 6580000, 12] }, 'EPSG:5845');
    const tm = geo.toWgs84({ type: 'Point', coordinates: [674000, 6580000, 12] }, 'EPSG:3006');
    assert.deepEqual(ll.coordinates, tm.coordinates, 'converted as SWEREF 99 TM');
    const compound = Object.assign({}, CITY, { metadata: { referenceSystem: url } });
    assert.equal(cityjson.tableOf(compound).crs, 'EPSG:5845', 'the URL\'s two parts as the compound code');
    const other = Object.assign({}, CITY, { metadata: { referenceSystem: 'https://www.opengis.net/def/crs-compound?1=https://www.opengis.net/def/crs/EPSG/0/3006&2=https://www.opengis.net/def/crs/EPSG/0/5718' } });
    assert.ok(/crs-compound/.test(cityjson.tableOf(other).crs) && geo.crsCode(cityjson.tableOf(other).crs) === 3006 && geo.crsLabel(cityjson.tableOf(other).crs) === 'SWEREF 99 TM + RH 70', 'a pair without a code of its own stays the URL');
    // A sequence: the first line's transform and system, then a feature per line with vertices from 0.
    const head = { type: 'CityJSON', version: '2.0', transform: CITY.transform, metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/5845' }, CityObjects: {}, vertices: [] };
    const f1 = { type: 'CityJSONFeature', id: 'b1', CityObjects: { b1: CITY.CityObjects.b1, 'b1-p1': CITY.CityObjects['b1-p1'] }, vertices: CITY.vertices.slice(0, 8) };
    const f2 = { type: 'CityJSONFeature', id: 'b2', CityObjects: { b2: { type: 'Building', attributes: { roofType: 'flat' }, geometry: [{ type: 'MultiSurface', lod: '2.0', boundaries: [[[0, 3, 2, 1]], [[4, 5, 6, 7]]], semantics: CITY.CityObjects.b2.geometry[0].semantics }] } }, vertices: CITY.vertices.slice(8, 16) };
    const seq = [head, f1, f2].map((o) => JSON.stringify(o)).join('\n') + '\n';
    const joined = cityjson.joinSeq(seq);
    assert.deepEqual([Object.keys(joined.CityObjects), joined.vertices.length, joined.CityObjects.b2.geometry[0].boundaries[0][0]], [['b1', 'b1-p1', 'b2'], 16, [8, 11, 10, 9]], 'the features joined, the second\'s vertices moved by the first\'s');
    const whole = cityjson.tableOf(CITY);
    const both = cityjson.tableOf(joined);
    const g = (tb, id) => tb.rows.find((r) => r[0] === id)[tb.columns.indexOf('geometry')];
    assert.ok(g(both, 'b2') === g(whole, 'b2') && g(both, 'b1') === g(whole, 'b1'), 'the same footprints as in one file');
    for (const name of ['kvarter.city.jsonl', 'kvarter.jsonl']) {
      const p = await importer.preview(new File([seq], name), {});
      assert.deepEqual([p.importer, p.totalRows, p.crs, p.crsUnknown || ''], ['cityjson', 3, 'EPSG:5845', ''], name + ': a sequence, drawn on the map');
    }
    const meta = await importer.run(new File([seq], 'kvarter.city.jsonl'), {}, null, 'Sekvens');
    created.push(meta.id);
    assert.equal(geo.crsOfMeta(await datasets.get(meta.id)), 'EPSG:5845', 'the compound system kept with the dataset');
    const lines = await importer.preview(new File(['{"a": 1}\n{"a": 2}\n'], 'rader.jsonl'), {});
    assert.equal(lines.importer, 'json', 'JSON Lines that are no sequence stay JSON Lines');
    return 'ok';
  });

  test('cityjson: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
