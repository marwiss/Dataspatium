// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for OpenStreetMap XML as a map layer (io/importers/osm, PLAN 12 c) on a small hand-written extract: a café and benches
 * (nodes with tags), corners without tags of their own, a building (a closed way with an area tag), a street, a fence round a
 * yard (closed but no area) and a meadow as a multipolygon of two outer ways and a hole, a route (not read), a multipolygon cut
 * at the edge of the extract, a deleted node and the editors' names (not read). Common tags are columns and the rest JSON; an
 * extract larger than the limit, one without features and one that is not XML are refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const osm = D.require('io/importers/osm');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const leaflet = D.require('viz/leaflet');
  const created = [];
  const node = (id, lon, lat, tags = {}, extra = '') => {
    const inner = Object.entries(tags).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('');
    return inner ? `<node id="${id}" lat="${lat}" lon="${lon}"${extra}>${inner}</node>` : `<node id="${id}" lat="${lat}" lon="${lon}"${extra}/>`;
  };
  const way = (id, refs, tags = {}) => `<way id="${id}" user="någon" uid="42">${refs.map((r) => `<nd ref="${r}"/>`).join('')}${Object.entries(tags).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('')}</way>`;
  const benches = Array.from({ length: 24 }, (_x, k) => node(1000 + k, 18.05 + k * 0.0001, 59.33, k === 0 ? { amenity: 'bench', wheelchair: 'yes' } : { amenity: 'bench' })).join('\n');
  const OSM = `<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6" generator="handskriven">
 <bounds minlat="59.32" minlon="18.0" maxlat="59.34" maxlon="18.1"/>
 <!-- the building's corners -->
 ${node(1, 18.0, 59.32, {}, ' user="någon" uid="42" changeset="7"')}${node(2, 18.001, 59.32)}${node(3, 18.001, 59.321)}${node(4, 18.0, 59.321, { created_by: 'JOSM' })}
 ${node(9, 18.002, 59.322, { amenity: 'cafe', name: 'Kafé &amp; bageri' })}
 ${node(10, 18.003, 59.322)}${node(11, 18.004, 59.323)}
 ${node(12, 18.01, 59.32)}${node(13, 18.011, 59.32)}${node(14, 18.011, 59.321)}${node(15, 18.01, 59.321)}
 ${node(20, 18.02, 59.32)}${node(21, 18.03, 59.32)}${node(22, 18.03, 59.33)}${node(23, 18.02, 59.33)}
 ${node(24, 18.024, 59.324)}${node(25, 18.026, 59.324)}${node(26, 18.026, 59.326)}${node(27, 18.024, 59.326)}
 ${node(99, 18.09, 59.33, { amenity: 'toilets' }, ' visible="false"')}
 ${benches}
 ${way(100, [1, 2, 3, 4, 1], { building: 'yes', 'building:levels': '3' })}
 ${way(101, [10, 11], { highway: 'residential', name: 'Gatan' })}
 ${way(102, [12, 13, 14, 15, 12], { barrier: 'fence' })}
 ${way(110, [20, 21, 22])}${way(111, [20, 23, 22])}${way(112, [24, 25, 26, 27, 24])}
 <relation id="200"><member type="way" ref="110" role="outer"/><member type="way" ref="111" role="outer"/><member type="way" ref="112" role="inner"/><tag k="type" v="multipolygon"/><tag k="landuse" v="meadow"/><tag k="name" v="Ängen"/></relation>
 <relation id="201"><member type="way" ref="101" role=""/><tag k="type" v="route"/><tag k="route" v="bus"/></relation>
 <relation id="202"><member type="way" ref="999" role="outer"/><tag k="type" v="multipolygon"/><tag k="natural" v="water"/></relation>
</osm>`;

  test('osm: tagged nodes, ways and multipolygons are rows with the common tags as columns, in WGS 84', async (assert) => {
    const p = await importer.preview(new File([OSM], 'kvarter.osm'), {});
    assert.equal(p.importer, 'osm');
    assert.equal(p.crs, 'EPSG:4326');
    assert.ok(!p.crsUnknown);
    assert.equal(p.columns.slice(0, 4).join(), 'osm_type,osm_id,name,amenity', 'name first, then the most used');
    assert.deepEqual(p.columns.slice(-3), ['tags', 'geometry_type', 'geometry']);
    assert.ok(!p.columns.includes('wheelchair') && !p.columns.includes('user') && !p.columns.includes('created_by'), 'a rare tag in tags, no editor: ' + p.columns.join());
    assert.equal(p.totalRows, 25 + 3 + 2, 'the café and 24 benches, three ways and two multipolygons');
    const rows = Object.fromEntries(p.dataRows.map((r) => [r[0] + '/' + r[1], r]));
    const col = (key, name) => rows[key][p.columns.indexOf(name)];
    const shape = (key) => JSON.parse(col(key, 'geometry'));
    assert.deepEqual([col('node/9', 'name'), col('node/9', 'amenity')], ['Kafé & bageri', 'cafe'], 'entities decoded');
    assert.deepEqual(shape('node/9'), { type: 'Point', coordinates: [18.002, 59.322] }, 'longitude first');
    assert.deepEqual(JSON.parse(col('node/1000', 'tags')), { wheelchair: 'yes' }, 'the rest as JSON');
    assert.equal(col('node/1001', 'tags'), null);
    assert.ok(!rows['node/1'] && !rows['node/4'] && !rows['node/99'], 'corners (also one with only created_by) and a deleted node are no rows');
    assert.deepEqual(shape('way/100'), { type: 'Polygon', coordinates: [[[18.0, 59.32], [18.001, 59.32], [18.001, 59.321], [18.0, 59.321], [18.0, 59.32]]] }, 'a building: a polygon, anticlockwise');
    assert.deepEqual(JSON.parse(col('way/100', 'tags')), { building: 'yes', 'building:levels': '3' }, 'tags on one feature in twenty or fewer go into tags');
    assert.ok(p.columns.includes('type'), 'the type of two relations');
    assert.deepEqual([col('way/101', 'geometry_type'), col('way/101', 'name')], ['LineString', 'Gatan']);
    assert.equal(col('way/102', 'geometry_type'), 'LineString', 'a closed fence is a line');
    const meadow = shape('relation/200');
    assert.ok(meadow.type === 'Polygon' && meadow.coordinates.length === 2 && meadow.coordinates[0].length === 5, 'two outer ways joined into a ring, with its hole: ' + JSON.stringify(meadow));
    assert.equal(col('relation/200', 'name'), 'Ängen');
    assert.deepEqual([col('relation/202', 'geometry'), col('relation/202', 'osm_type')], [null, 'relation'], 'a multipolygon cut at the edge: a row without geometry');
    assert.ok(!rows['relation/201'], 'a route is not read');
    assert.ok(!JSON.stringify(p.dataRows).includes('någon'), 'the editors\' names are not read');
    return 'ok';
  });

  test('osm: closed ways are areas by their tags', async (assert) => {
    const cases = [[{ building: 'yes' }, true], [{ landuse: 'grass' }, true], [{ natural: 'coastline' }, false], [{ natural: 'wood' }, true], [{ waterway: 'river' }, false], [{ waterway: 'riverbank' }, true],
      [{ highway: 'residential' }, false], [{ highway: 'services' }, true], [{ barrier: 'fence' }, false], [{ leisure: 'park', area: 'no' }, false], [{ highway: 'pedestrian', area: 'yes' }, true], [{ building: 'no' }, false]];
    for (const [tags, want] of cases) assert.equal(osm.isArea(tags), want, JSON.stringify(tags));
    return 'ok';
  });

  test('osm: an Overpass answer saved as .xml and a file without a name are recognised, and the map opens', async (assert) => {
    const asXml = await importer.preview(new File([OSM], 'overpass.xml', { type: 'application/xml' }), {});
    assert.equal(asXml.importer, 'osm');
    const nameless = await importer.preview(new File([OSM], 'interpreter'), {});
    assert.ok(nameless.importer === 'osm' && nameless.recognised === 'OpenStreetMap XML', nameless.importer);
    const meta = await importer.run(new File([OSM], 'kvarter.osm'), {}, null, 'Kvarter');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(geo.crsOfMeta(got), 'EPSG:4326');
    assert.ok(leaflet.mapDefault(await datasets.columns(meta.id)), 'opens as a map');
    assert.equal((await datasets.query(meta.id)).length, 30);
    return 'ok';
  });

  test('osm: an extract above the limit, one without features and one that is not XML are refused with a message', async (assert) => {
    const refused = async (content, name = 'fel.osm') => { try { await importer.preview(new File([content], name), {}); return ''; } catch (err) { return err.message; } };
    const before = osm.limits.maxBytes;
    try {
      osm.limits.maxBytes = 2048;
      assert.equal(await refused(OSM), t('import.err.osm.large', { size: Math.ceil(new Blob([OSM]).size / 1024) + ' kB', max: '2 kB' }));
    } finally { osm.limits.maxBytes = before; }
    assert.equal(await refused('<?xml version="1.0"?><osm version="0.6">' + node(1, 18, 59) + node(2, 18.1, 59) + '</osm>'), t('import.err.osm.empty'), 'only corners');
    assert.equal(await refused('<osm version="0.6"><node id="1" lat="59" lon="18"><tag k="a" v="b"/></osm>'), t('import.err.osm'), 'a tag that does not close');
    assert.equal(await refused('{"type": "FeatureCollection"}'), t('import.err.osm'), 'JSON in an .osm file');
    return 'ok';
  });

  test('osm: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
