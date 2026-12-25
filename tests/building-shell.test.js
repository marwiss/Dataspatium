// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a building's outer shell and its exports (data/building-shell, io/exporters/building, P-416): closed bodies with the
 * volume told beforehand for a gabled house, crossing gables, roofs at two levels, a courtyard and a house without a roof, also turned
 * and with walls that miss each other by a millimetre; the CityJSON read back by the app's own importer; the national
 * specification's features with what its schema requires; a small IFC model exported both ways; and the shipped detailed house, closed at any angle. Nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 0.01) => Math.abs(a - b) <= d;
  const turfOf = async () => { if (!(/** @type {any} */ (globalThis).turf)) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); return /** @type {any} */ (globalThis).turf; };
  const quad = (a, b, c, d) => [a, b, c, a, c, d].flat();
  /** A slab under four corners given anticlockwise from above, `t` thick. */
  const slab = (p, t, kind, roof) => {
    const l = p.map((q) => [q[0], q[1], q[2] - t]);
    return { kind, roof: !!roof, tris: quad(p[0], p[1], p[2], p[3]).concat(quad(l[3], l[2], l[1], l[0]), ...p.map((_q, i) => { const j = (i + 1) % 4; return quad(l[i], l[j], p[j], p[i]); })) };
  };
  const box = (x, y, z, dx, dy, dz, kind = 'IfcWall', roof = false) => slab([[x, y, z + dz], [x + dx, y, z + dz], [x + dx, y + dy, z + dz], [x, y + dy, z + dz]], dz, kind, roof);
  const walls = (x, y, w, d, h = 3, t = 0.3) => [box(x, y, 0, w, t, h), box(x, y + d - t, 0, w, t, h), box(x, y + t, 0, t, d - 2 * t, h), box(x + w - t, y + t, 0, t, d - 2 * t, h)];
  /** Ten by eight metres, three metres to the eave, a gable roof of 1:2 with its top 0.2 m over the walls and half a metre of eave. */
  const zr = (y) => 3.2 + 0.5 * (y <= 4 ? y : 8 - y);
  const gable = () => [slab([[-0.5, -0.5, zr(-0.5)], [10.5, -0.5, zr(-0.5)], [10.5, 4, zr(4)], [-0.5, 4, zr(4)]], 0.2, 'IfcSlab', true), slab([[-0.5, 4, zr(4)], [10.5, 4, zr(4)], [10.5, 8.5, zr(8.5)], [-0.5, 8.5, zr(8.5)]], 0.2, 'IfcSlab', true)];
  const zw = (x) => 3.2 + 0.5 * (x <= 5 ? x - 3 : 7 - x);
  const wing = () => walls(3, 8, 4, 6).concat([slab([[2.5, 3.9, zw(2.5)], [5, 3.9, zw(5)], [5, 14.5, zw(5)], [2.5, 14.5, zw(2.5)]], 0.2, 'IfcSlab', true), slab([[5, 3.9, zw(5)], [7.5, 3.9, zw(7.5)], [7.5, 14.5, zw(7.5)], [5, 14.5, zw(5)]], 0.2, 'IfcSlab', true)]);
  const floor = () => box(0, 0, -0.2, 10, 8, 0.2, 'IfcSlab');
  const turned = (parts, a, dx = 0, dy = 0) => parts.map((p) => Object.assign({}, p, { tris: p.tris.map((v, i) => (i % 3 === 2 ? v : i % 3 === 0 ? Math.cos(a) * v - Math.sin(a) * p.tris[i + 1] + dx : Math.sin(a) * p.tris[i - 1] + Math.cos(a) * v + dy)) }));
  const kindsOf = (b) => { const n = {}; for (const s of b.surfaces) n[s.type] = (n[s.type] || 0) + 1; return n; };

  test('building shell: closed bodies with their ground, walls, roofs and eaves (P-416)', async (assert) => {
    const shell = await D.ensure(['kontrollera'], () => D.require('data/building-shell'));
    const turf = await turfOf();
    const of = async (parts) => { const r = await shell.shellOf(turf, parts); for (const b of r.bodies) assert.deepEqual(shell.openEdges(b.surfaces), [], 'closed'); return r; };

    const house = await of([...walls(0, 0, 10, 8), floor(), ...gable()]);
    assert.equal(house.bodies.length, 1);
    assert.deepEqual(kindsOf(house.bodies[0]), { ground: 1, roof: 2, wall: 6, overhang: 2 });
    assert.ok(near(house.bodies[0].area, 80) && near(house.bodies[0].volume, 352, 0.1), 'ten by eight, 4.4 m on average: ' + house.bodies[0].volume);
    assert.ok(near(house.bodies[0].low, -0.2) && near(house.bodies[0].high, 5.2) && house.flat === 0 && !house.roofless);

    const far = await of(turned([...walls(0, 0, 10, 8), floor(), ...gable(), ...wing()], 0.37, 674000, 6580000));
    assert.ok(near(far.bodies[0].area, 104, 0.05) && near(far.bodies[0].volume, 446.93, 0.3), 'crossing gables, turned, in the grid\'s coordinates: ' + far.bodies[0].area + ' ' + far.bodies[0].volume);

    const steps = await of([...walls(0, 0, 10, 8), ...walls(10, 0, 6, 8, 5), box(0, 0, 3, 10, 8, 0.2, 'IfcSlab', true), box(10, 0, 5, 6, 8, 0.2, 'IfcSlab', true)]);
    assert.ok(steps.bodies.length === 1 && near(steps.bodies[0].volume, 80 * 3.2 + 48 * 5.2, 0.1), 'a wall between the two levels');

    const yard = await of([...walls(0, 0, 20, 20), ...walls(6, 6, 8, 8), box(0, 0, 3, 20, 6.3, 0.2, 'IfcSlab', true), box(0, 13.7, 3, 20, 6.3, 0.2, 'IfcSlab', true), box(0, 6.3, 3, 6.3, 7.4, 0.2, 'IfcSlab', true), box(13.7, 6.3, 3, 6.3, 7.4, 0.2, 'IfcSlab', true)]);
    assert.ok(near(yard.bodies[0].area, 400 - 7.4 * 7.4, 0.05) && yard.bodies[0].surfaces[0].rings.length === 2, 'the courtyard is a hole in the ground surface');

    const bare = await of([...walls(0, 0, 10, 8), floor()]);
    assert.ok(bare.roofless && near(bare.flat, 80) && near(bare.bodies[0].volume, 80 * 3.2, 0.1), 'closed flat, and said so');

    const two = await of([...walls(0, 0, 10, 8), ...gable(), ...walls(20, 0, 5, 5), box(20, 0, 3, 5, 5, 0.2, 'IfcRoof', true)]);
    assert.deepEqual(two.bodies.map((b) => Math.round(b.area)), [80, 25], 'two bodies apart');
    const none = await shell.shellOf(turf, []).catch((e) => e);
    assert.ok(none instanceof Error && !/shell\.err/.test(none.message));
  }, 40000);

  /** Two bodies as the exporter's read gives them. */
  async function made(purpose = '1234') {
    const shell = await D.ensure(['kontrollera'], () => D.require('data/building-shell'));
    const r = await shell.shellOf(await turfOf(), turned([...walls(0, 0, 10, 8), floor(), ...gable(), ...walls(20, 0, 5, 5), box(20, 0, 3, 5, 5, 0.2, 'IfcRoof', true)], 0, 674000, 6580000));
    return [{ guid: '0Litet0000000000000007', uuid: '15bab7a7-0000-4000-8000-000000000007', name: 'Hus', purpose, flat: 0, roofless: false, bodies: r.bodies }];
  }

  test('building shell: CityJSON that the app reads back as the same building (P-416)', async (assert) => {
    const exporter = await D.ensure(['kontrollera'], () => D.require('io/exporters/building'));
    const cj = exporter.cityjsonOf(await made(), { title: 'Prov' });
    assert.deepEqual([cj.type, cj.version, cj.metadata.referenceSystem], ['CityJSON', '2.0', 'https://www.opengis.net/def/crs/EPSG/0/5845']);
    const objects = Object.values(cj.CityObjects);
    assert.deepEqual(objects.map((o) => o.type), ['Building', 'BuildingPart', 'BuildingPart']);
    assert.ok(objects[0].children.every((c) => cj.CityObjects[c].parents.length === 1), 'parents and children name each other');
    assert.ok(cj.vertices.every((v) => v.every(Number.isInteger)));
    const importer = await D.ensure(['import'], () => D.require('io/importers/cityjson'));
    const table = importer.tableOf(JSON.parse(JSON.stringify(cj)));
    const col = (n) => table.columns.indexOf(n); const part = table.rows[1];
    assert.equal(table.crs, 'EPSG:5845');
    assert.ok(near(part[col('z_min')], -0.2) && near(part[col('z_max')], 5.2) && part[col('lod')] === '2.2', JSON.stringify(part));
    assert.equal(importer.modelOf(cj).parts.length, 2, 'both parts have surfaces in 3D');
  }, 30000);

  test('building shell: the national specification Byggnad with what its schema requires (P-416)', async (assert) => {
    const exporter = await D.ensure(['kontrollera'], () => D.require('io/exporters/building'));
    const doc = exporter.byggnadOf(await made(), { from: 'map', now: '2026-12-23T12:00:00.000Z' });
    assert.equal(doc['feature:mediatyp'], 'application/vnd.lm.byggnad.v1+json');
    const of = (typ) => doc.features.filter((f) => f.properties['feature:typ'] === typ);
    assert.deepEqual(['byggnad', 'byggnadsdel', 'solid byggnadsdel', 'bottenyta', 'väggyta', 'takyta'].map((x) => of(x).length), [1, 2, 2, 2, 10, 5]);
    const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
    assert.ok(doc.features.every((f) => UUID.test(f.properties.objektidentitet)) && new Set(doc.features.map((f) => f.properties.objektidentitet)).size === doc.features.length, 'an identity each');
    assert.deepEqual(of('byggnad')[0].properties.andamalskatalogreferens, { kod: '1234' });
    assert.ok(of('byggnadsdel').every((f) => f.geometry === null && f.properties.variantNSLOD === '2.3' && f.properties.byggnad === of('byggnad')[0].properties.objektidentitet));
    const parts = new Set(of('byggnadsdel').map((f) => f.properties.objektidentitet));
    for (const f of doc.features.filter((x) => x.geometry)) {
      const p = f.properties; const g = p.geometribeskrivning;
      assert.ok(parts.has(p.byggnadsdel) && g.geometri.hojdsystem === 'EPSG:5613' && g.geometrimetadata.lagesbestamningsmetodIHojd.typ === 'konvertering');
      for (const r of f.geometry.coordinates) assert.ok(r.length >= 4 && String(r[0]) === String(r[r.length - 1]) && r.every((c) => c.length === 3), 'closed rings in 3D');
    }
    assert.ok(of('bottenyta').every((f) => f.geometry.coordinates[0].every((c) => c[2] === f.geometry.coordinates[0][0][2])), 'horizontal');
    assert.deepEqual(of('takyta').map((f) => f.properties.takdel).sort(), ['takyta utan överhäng', 'takyta utan överhäng', 'takyta utan överhäng', 'överhäng', 'överhäng']);
    assert.ok(of('takyta').every((f) => (f.properties.takdel === 'överhäng') === !f.properties.solidByggnadsdel), 'the eaves are outside the solid');
    let refused = null; try { exporter.byggnadOf(await made(''), { from: 'map', now: '' }); } catch (err) { refused = err; }
    assert.ok(refused && /Hus/.test(refused.message) && refused.told, 'a building without its purpose is named, as something to mend');
  }, 30000);

  test('building shell: a small model is exported both ways, with the purpose its building is classified with (P-416)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'skal.ifc' });
    const wall = (x, y, dx, dy) => m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place(x, y)},#${m.box(dx, dy, 3)},$,.STANDARD.)`);
    const parts = [wall(5, 0.15, 10, 0.3), wall(5, 7.85, 10, 0.3), wall(0.15, 4, 0.3, 7.4), wall(9.85, 4, 0.3, 7.4), m.add(`IFCSLAB('${m.G()}',$,'Tak',$,$,#${m.place(5, 4, 3)},#${m.box(11, 9, 0.2)},$,.ROOF.)`)];
    m.contain(m.storeys[0], parts);
    const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text())[1];
    m.add(`IFCMAPCONVERSION(#${ctx},#${m.add("IFCPROJECTEDCRS('EPSG:3006',$,'SWEREF99','RH2000',$,$,$)")},674000.,6580000.,12.,1.,0.,1.)`);
    const system = m.add("IFCCLASSIFICATION('Boverket',$,$,'Boverket_Andamalskatalogen',$,$,$)");
    m.add(`IFCRELASSOCIATESCLASSIFICATION('${m.G()}',$,$,$,(#${m.building}),#${m.add(`IFCCLASSIFICATIONREFERENCE($,'2300','Prov',#${system},$,$)`)})`);
    const datasets = D.require('data/datasets'); const exporter = D.require('io/export');
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Skalhus');
    try {
      const offered = exporter.formatsFor(await datasets.get(ds.id)).filter((f) => /^model-(cityjson|byggnad)$/.test(f.id));
      assert.deepEqual(offered.map((f) => [f.ext, !!f.unavailable]), [['city.json', false], ['geojson', false]]);
      const city = await exporter.exportDataset(ds.id, 'model-cityjson');
      const cj = JSON.parse(await city.blob.text());
      assert.ok(/\.city\.json$/.test(city.filename) && !city.note, city.filename + ' ' + city.note);
      const [x0, y0, z0, x1, y1, z1] = cj.metadata.geographicalExtent;
      assert.ok(near(x0, 674000) && near(y0, 6580000) && near(z0, 12) && near(x1, 674010) && near(y1, 6580008) && near(z1, 15.2), JSON.stringify(cj.metadata.geographicalExtent));
      assert.equal(Object.values(cj.CityObjects)[0].attributes.function, '2300');
      const doc = JSON.parse(await (await exporter.exportDataset(ds.id, 'model-byggnad')).blob.text());
      assert.equal(doc.features[0].properties.andamalskatalogreferens.kod, '2300');
      assert.equal(doc.features.filter((f) => f.properties.takdel === 'överhäng').length, 1, 'the roof reaches half a metre out');
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 60000);

  test('building shell: the shipped detailed house, with rafters, windows and a stair, closes as a plain gabled body however it is turned (P-732)', async (assert) => {
    const turf = await turfOf(); const B = D.require('data/building-shell'); const datasets = D.require('data/datasets');
    // The file has no place in Sweden: a map conversion is written into it, turned some 11 degrees.
    const text = new TextDecoder('latin1').decode(await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc'));
    const ctx = /(#\d+)\s*=\s*IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model'/.exec(text)[1]; const end = text.lastIndexOf('ENDSEC;');
    const placed = `${text.slice(0, end)}#9000001=IFCPROJECTEDCRS('EPSG:3006',$,'SWEREF99','RH2000',$,$,$);\n#9000002=IFCMAPCONVERSION(${ctx},#9000001,674000.,6580000.,12.,0.98,0.198997487,1.);\n${text.slice(end)}`;
    const ds = await D.require('io/import').run(new File([Uint8Array.from(placed, (c) => c.charCodeAt(0))], 'hus.ifc'), { format: 'model' }, null, 'Detaljerat hus');
    try {
      const { parts } = await D.require('data/plan-meter').partsOf(ds.id);
      assert.ok(parts.some((p) => p.kind === 'IfcMember') && parts.some((p) => p.kind === 'IfcWindow'), 'rafters and windows are among the parts');
      const plain = parts.map((p) => ({ kind: p.kind, roof: p.roof, tris: Array.from(p.tris) }));
      // 12 by 10 metres from -0.2 to a roof of 3.431 at the walls and 6.318 at the ridge.
      const volume = 120 * (0.2 + (3.431 + 6.318) / 2);
      for (const a of [0, 0.2, 1.3, 3.3]) {
        const got = await B.shellOf(turf, a ? turned(plain, a, 674000.3, 6580000.7) : plain);
        assert.equal(got.bodies.length, 1, 'one body turned ' + a);
        const b = got.bodies[0]; const n = kindsOf(b);
        assert.deepEqual([n.ground, n.roof, n.overhang, B.openEdges(b.surfaces).length, got.flat], [1, 2, 2, 0, 0], `closed, two roofs and their eaves, turned ${a}: ${JSON.stringify(n)}`);
        assert.ok(near(b.area, 120, 0.3) && near(b.volume, volume, 2), `120 square metres and ${volume.toFixed(1)} cubic metres, turned ${a}: ${b.area} ${b.volume}`);
      }
      const city = JSON.parse(await (await D.require('io/export').exportDataset(ds.id, 'model-cityjson')).blob.text());
      const e = city.metadata.geographicalExtent;
      assert.ok(near(e[2], 11.8, 0.02) && near(e[5], 18.318, 0.02) && e[0] > 673990 && e[3] < 674020 && e[1] > 6579990 && e[4] < 6580020, JSON.stringify(e));
      assert.equal(Object.values(city.CityObjects).length, 1, 'one building without parts');
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 120000);
})();
