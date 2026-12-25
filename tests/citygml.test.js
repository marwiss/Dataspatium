// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for CityGML (io/importers/citygml, PLAN 12 c) on small hand-written files in SWEREF 99 TM. CityGML 2.0: a house with
 * a footprint (LoD 0), a solid of XLinks (LoD 2) to its boundary surfaces (ground, roof and walls, a window as a hole written
 * with gml:pos), simple and generic attributes and a part with a box of its own (LoD 1), and a terrain of triangles; in a
 * compound system with heights. CityGML 3.0: a building with its boundaries and generic attributes in the 3.0 form, an XLink to
 * nothing and one to another file. As a map layer of footprints and as a 3D model at the level of detail chosen; recognised by
 * its contents as .gml, .xml and without a name; a GML file that is no CityGML stays GML; and files that are not CityGML, are
 * empty or too large are refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const citygml = D.require('io/importers/citygml');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const leaflet = D.require('viz/leaflet');
  const created = [];
  const X = 674000; const Y = 6580000;
  const P = (pts) => pts.map(([x, y, z]) => `${X + x} ${Y + y} ${z}`).join(' ');
  const ring = (pts) => `<gml:LinearRing><gml:posList srsDimension="3">${P(pts.concat([pts[0]]))}</gml:posList></gml:LinearRing>`;
  const poly = (id, pts, hole = '') => `<gml:Polygon${id ? ` gml:id="${id}"` : ''}><gml:exterior>${ring(pts)}</gml:exterior>${hole}</gml:Polygon>`;
  const multi = (polys) => `<gml:MultiSurface>${polys.map((p) => `<gml:surfaceMember>${p}</gml:surfaceMember>`).join('')}</gml:MultiSurface>`;
  /** The six faces of a box: ground, roof and the four walls (the first one at y0). */
  const faces = (x0, y0, x1, y1, z0, z1) => [
    [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
    [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]];
  const solid = (polys) => `<gml:Solid><gml:exterior><gml:CompositeSurface>${polys.map((p) => `<gml:surfaceMember>${p}</gml:surfaceMember>`).join('')}</gml:CompositeSurface></gml:exterior></gml:Solid>`;
  const house = faces(0, 0, 10, 20, 0, 9);
  const opening = `<gml:interior><gml:LinearRing>${[[2, 0, 3], [2, 0, 5], [4, 0, 5], [4, 0, 3], [2, 0, 3]].map(([x, y, z]) => `<gml:pos srsDimension="3">${X + x} ${Y + y} ${z}</gml:pos>`).join('')}</gml:LinearRing></gml:interior>`;
  const boundary = (type, id, pts, hole) => `<bldg:boundedBy><bldg:${type} gml:id="${id}-s"><bldg:lod2MultiSurface>${multi([poly(id, pts, hole)])}</bldg:lod2MultiSurface></bldg:${type}></bldg:boundedBy>`;
  const CITY2 = `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0" xmlns:bldg="http://www.opengis.net/citygml/building/2.0" xmlns:gen="http://www.opengis.net/citygml/generics/2.0"
  xmlns:dem="http://www.opengis.net/citygml/relief/2.0" xmlns:gml="http://www.opengis.net/gml" xmlns:xlink="http://www.w3.org/1999/xlink">
 <gml:name>Kvarteret</gml:name>
 <gml:boundedBy><gml:Envelope srsName="urn:ogc:def:crs,crs:EPSG::3006,crs:EPSG::5613" srsDimension="3"><gml:lowerCorner>${X} ${Y} 0</gml:lowerCorner><gml:upperCorner>${X + 60} ${Y + 20} 9</gml:upperCorner></gml:Envelope></gml:boundedBy>
 <core:cityObjectMember>
  <bldg:Building gml:id="hus">
   <gml:name>Huset</gml:name>
   <gen:stringAttribute name="fastighet"><gen:value>Kvarteret 1</gen:value></gen:stringAttribute>
   <gen:intAttribute name="våningar"><gen:value>3</gen:value></gen:intAttribute>
   <bldg:yearOfConstruction>1965</bldg:yearOfConstruction>
   <bldg:measuredHeight uom="m">9</bldg:measuredHeight>
   <bldg:lod0FootPrint>${multi([poly('', house[0])])}</bldg:lod0FootPrint>
   <bldg:lod2Solid>${'<gml:Solid><gml:exterior><gml:CompositeSurface>' + ['g', 'r', 'w1', 'w2', 'w3', 'w4'].map((id) => `<gml:surfaceMember xlink:href="#${id}"/>`).join('') + '</gml:CompositeSurface></gml:exterior></gml:Solid>'}</bldg:lod2Solid>
   ${boundary('GroundSurface', 'g', house[0])}${boundary('RoofSurface', 'r', house[1])}${boundary('WallSurface', 'w1', house[2], opening)}${boundary('WallSurface', 'w2', house[3])}${boundary('WallSurface', 'w3', house[4])}${boundary('WallSurface', 'w4', house[5])}
   <bldg:consistsOfBuildingPart><bldg:BuildingPart gml:id="hus-del"><bldg:function>förråd</bldg:function><bldg:lod1Solid>${solid(faces(10, 0, 15, 5, 0, 4).map((f) => poly('', f)))}</bldg:lod1Solid></bldg:BuildingPart></bldg:consistsOfBuildingPart>
  </bldg:Building>
 </core:cityObjectMember>
 <core:cityObjectMember>
  <dem:ReliefFeature gml:id="mark"><dem:lod>1</dem:lod><dem:reliefComponent><dem:TINRelief gml:id="mark-tin"><dem:lod>1</dem:lod><dem:tin><gml:TriangulatedSurface><gml:trianglePatches>
   ${[[[40, 0, 0], [60, 0, 0], [50, 10, 1]], [[60, 0, 0], [60, 20, 0], [50, 10, 1]], [[60, 20, 0], [40, 20, 0], [50, 10, 1]], [[40, 20, 0], [40, 0, 0], [50, 10, 1]]].map((tri) => `<gml:Triangle><gml:exterior>${ring(tri)}</gml:exterior></gml:Triangle>`).join('')}
  </gml:trianglePatches></gml:TriangulatedSurface></dem:tin></dem:TINRelief></dem:reliefComponent></dem:ReliefFeature>
 </core:cityObjectMember>
</core:CityModel>`;
  const CITY3 = `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:core="http://www.opengis.net/citygml/3.0" xmlns:bldg="http://www.opengis.net/citygml/building/3.0" xmlns:con="http://www.opengis.net/citygml/construction/3.0"
  xmlns:gen="http://www.opengis.net/citygml/generics/3.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink">
 <core:cityObjectMember>
  <bldg:Building gml:id="ny">
   <core:genericAttribute><gen:DoubleAttribute><gen:name>area</gen:name><gen:value>25.5</gen:value></gen:DoubleAttribute></core:genericAttribute>
   <core:boundary><con:GroundSurface gml:id="ny-g"><core:lod2MultiSurface><gml:MultiSurface srsName="https://www.opengis.net/def/crs/EPSG/0/3006" srsDimension="3"><gml:surfaceMember>${poly('ny-gp', [[20, 0, 0], [20, 5, 0], [25, 5, 0], [25, 0, 0]])}</gml:surfaceMember></gml:MultiSurface></core:lod2MultiSurface></con:GroundSurface></core:boundary>
   <core:boundary><con:RoofSurface gml:id="ny-r"><core:lod2MultiSurface><gml:MultiSurface srsDimension="3"><gml:surfaceMember>${poly('', [[20, 0, 6], [25, 0, 6], [25, 5, 6], [20, 5, 6]])}</gml:surfaceMember><gml:surfaceMember xlink:href="#finns-inte"/><gml:surfaceMember xlink:href="annan.gml#yta"/></gml:MultiSurface></core:lod2MultiSurface></con:RoofSurface></core:boundary>
  </bldg:Building>
 </core:cityObjectMember>
</core:CityModel>`;
  const outline = (pts) => pts.map(([x, y]) => [X + x, Y + y]);

  test('citygml: each city object is a row with its attributes, heights and footprint, in the horizontal part of a compound system', async (assert) => {
    const p = await importer.preview(new File([CITY2], 'kvarter.gml'), {});
    assert.equal(p.importer, 'citygml', 'a .gml file with a CityModel');
    assert.equal(p.crs, 'EPSG:3006');
    assert.ok(!p.crsUnknown);
    assert.equal(p.version, '2.0');
    assert.deepEqual(p.columns, ['id', 'type', 'parents', 'lod', 'z_min', 'z_max', 'name', 'fastighet', 'våningar', 'yearOfConstruction', 'measuredHeight', 'function', 'geometry_type', 'geometry']);
    assert.equal(p.totalRows, 3);
    const rows = Object.fromEntries(p.dataRows.map((r) => [r[0], r]));
    const col = (id, name) => rows[id][p.columns.indexOf(name)];
    assert.deepEqual(['type', 'name', 'fastighet', 'våningar', 'yearOfConstruction', 'measuredHeight', 'lod'].map((c) => col('hus', c)), ['Building', 'Huset', 'Kvarteret 1', 3, 1965, 9, '0'], 'the attributes; the footprint is the lowest LoD');
    assert.deepEqual(JSON.parse(col('hus', 'geometry')), { type: 'Polygon', coordinates: [outline([[10, 0], [10, 20], [0, 20], [0, 0], [10, 0]])] }, 'the footprint, closed and anticlockwise');
    assert.deepEqual(['parents', 'function', 'lod', 'z_max'].map((c) => col('hus-del', c)), ['hus', 'förråd', '1', 4], 'a part of its own');
    assert.deepEqual(JSON.parse(col('hus-del', 'geometry')).coordinates[0].length, 5);
    assert.deepEqual(['type', 'lod', 'z_max', 'geometry_type'].map((c) => col('mark', c)), ['ReliefFeature', '1', 1, 'Polygon'], 'the terrain: the convex hull of its triangles');
    const lonLat = geo.toWgs84(JSON.parse(col('hus', 'geometry')), p.crs).coordinates[0][0];
    assert.ok(lonLat[0] > 18 && lonLat[0] < 18.2 && lonLat[1] > 59.3 && lonLat[1] < 59.4, 'in Stockholm: ' + lonLat.join(', '));
    const meta = await importer.run(new File([CITY2], 'kvarter.gml'), {}, null, 'Kvarter');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(geo.crsOfMeta(got), 'EPSG:3006');
    assert.equal(got.importOptions.format, 'citygml');
    assert.ok(leaflet.mapDefault(await datasets.columns(meta.id)), 'opens as a map');
    return 'ok';
  });

  test('citygml: as a 3D model, the boundary surfaces count once though the solid links to them, at the level of detail chosen', async (assert) => {
    const file = () => new File([CITY2], 'kvarter.gml');
    const p = await importer.preview(file(), {});
    assert.deepEqual(p.modelAble, { count: 3, lods: ['0', '1', '2'], lod: '2' });
    const pm = await importer.preview(file(), { model: true });
    assert.ok(pm.kind === 'model' && pm.model.lod === '2' && pm.model.elements === 3 && pm.model.schema === 'CityGML 2.0', JSON.stringify(pm.model));
    const meta = await importer.run(file(), { model: true }, null, 'Kvarter i 3D');
    created.push(meta.id);
    assert.ok(meta.kind === 'model' && meta.model.geometry === 'mesh' && meta.model.crs === 'EPSG:3006' && meta.model.format === 'citygml', JSON.stringify(meta.model));
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    const rows = await datasets.query(meta.id);
    const pick = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [pick(r, 'guid'), pick(r, 'typ'), pick(r, 'namn'), pick(r, 'objekttyp'), pick(r, 'tagg')]),
      [['hus', 'Building', 'Huset', 'LoD 2', null], ['hus-del', 'BuildingPart', null, 'LoD 1', 'hus'], ['mark', 'ReliefFeature', null, 'LoD 1', null]]);
    const props = await (await datasets.ensureOpen(meta.id)).engine.exec("select namn, varde, kalla from _properties where id = 1 and namn = 'fastighet'");
    assert.deepEqual(props[0].values, [['fastighet', 'Kvarteret 1', 'CityGML']]);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(meta.id);
    assert.ok(Math.abs(drawn.stats.get(1).area - 936) < 1e-3, 'ground, roof and walls once, less the window: ' + drawn.stats.get(1).area);
    assert.equal(drawn.byElement.get(1).length / 3, 3, 'ground, roof and walls in their own colours');
    assert.ok(Math.abs(drawn.stats.get(2).area - (2 * 25 + 4 * 20)) < 1e-3, 'the part in LoD 1, its highest below 2: ' + drawn.stats.get(2).area);
    const low = await importer.run(file(), { model: true, lod: '0' }, null, 'Kvarter i LoD 0');
    created.push(low.id);
    const lowDrawn = await draw.meshesOf(low.id);
    assert.ok(Math.abs(lowDrawn.stats.get(1).area - 200) < 1e-3, 'the footprint in LoD 0: ' + lowDrawn.stats.get(1).area);
    const out = await D.require('io/export').exportDataset(low.id, 'model-original');
    assert.equal(out.filename, 'kvarter.gml', 'the file kept');
    draw.clearCache();
    return 'ok';
  });

  test('citygml: CityGML 3.0 in a .xml file and without a name, XLinks to nothing or to other files passed over, and GML that is no CityGML', async (assert) => {
    const p = await importer.preview(new File([CITY3], 'ny.xml', { type: 'application/xml' }), {});
    assert.equal(p.importer, 'citygml');
    assert.deepEqual([p.version, p.crs, p.totalRows], ['3.0', 'EPSG:3006', 1]);
    const at = (c) => p.dataRows[0][p.columns.indexOf(c)];
    assert.deepEqual([at('area'), at('lod'), at('z_min'), at('z_max')], [25.5, '2', 0, 6], 'a generic attribute of 3.0 as a number');
    assert.deepEqual(JSON.parse(at('geometry')), { type: 'Polygon', coordinates: [outline([[25, 0], [25, 5], [20, 5], [20, 0], [25, 0]])] }, 'the GroundSurface');
    const nameless = await importer.preview(new File([CITY3], 'export'), {});
    assert.ok(nameless.importer === 'citygml' && nameless.recognised === 'CityGML', nameless.importer);
    const wfs = '<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:app="urn:app"><wfs:member><app:Hus gml:id="h1"><app:namn>A</app:namn><app:geom><gml:Point srsName="EPSG:4326"><gml:pos>18 59</gml:pos></gml:Point></app:geom></app:Hus></wfs:member></wfs:FeatureCollection>';
    assert.equal((await importer.preview(new File([wfs], 'hus.gml'), {})).importer, 'gml', 'a WFS answer stays GML');
    return 'ok';
  });

  test('citygml: files that are not CityGML, have no city objects or are too large are refused with a message', async (assert) => {
    const refused = async (content, options = {}) => { try { await importer.preview(new File([content], 'fel.gml'), Object.assign({ format: 'citygml' }, options)); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused('{"type": "CityJSON"}'), t('import.err.citygml'));
    assert.equal(await refused('<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0"><core:cityObjectMember></core:CityModel>'), t('import.err.citygml'), 'XML that does not close');
    assert.equal(await refused('<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0" xmlns:gml="http://www.opengis.net/gml"><gml:name>Tom</gml:name></core:CityModel>'), t('import.err.citygml.empty'));
    const before = citygml.limits.maxBytes;
    try {
      citygml.limits.maxBytes = 1024;
      assert.equal(await refused(CITY2), t('import.err.citygml.large', { size: Math.ceil(new Blob([CITY2]).size / 1024) + ' kB', max: '1 kB' }));
    } finally { citygml.limits.maxBytes = before; }
    return 'ok';
  });

  test('citygml: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
