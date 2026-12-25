// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** A road's edges, formation level and cross sections to LandXML (P-1958): against the made-up road's own outlines, there and back within a millimetre, on the map too, and what does not go with it is said. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('waited for ' + what); await new Promise((r) => setTimeout(r, 25)); } };
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const kits = () => D.ensure(['lines'], () => ({ road: D.require('data/road-edges'), lx: D.require('data/landxml-lines'), al: D.require('data/alignment'), place: D.require('data/line-place') }));
  /** The outlines of the made-up road, from the top (tests/fixtures/road-fixture). */
  const OUTLINES = { Slitlager: [[-3.077922, -0.126948], [0, -0.05], [3.077922, -0.126948], [3, -0.075], [0, 0], [-3, -0.075]], Bärlager: [[-3.311688, -0.282792], [0, -0.2], [3.311688, -0.282792], [3.077922, -0.126948], [0, -0.05], [-3.077922, -0.126948]] };
  const seg = (type, o) => Object.assign({ type, centre: null }, o);
  /** Straight for 40 m and then to the left on a radius of 70 m, over a crest. */
  const lineA = { id: 5, name: 'Väg', description: '', gauge: null, frame: null, horizontal: [seg('LINE', { x: 0, y: 0, direction: 0, k0: 0, k1: 0, length: 40 }), seg('CIRCULARARC', { x: 40, y: 0, direction: 0, k0: 1 / 70, k1: 1 / 70, length: 60 })],
    vertical: [seg('PARABOLICARC', { from: 0, length: 100, height: 10, g0: 0.02, g1: -0.03 })], cant: [], referents: [{ name: '', at: 0, station: 1203, incoming: null, falling: false }] };
  const layer = (id, name, cuts) => ({ id, guid: '', name, line: 5, sections: cuts.map(([at, points]) => ({ at, points })) });
  const WAY = { side: (n, s) => `${n} ${s}`, terrace: (n) => `${n} terrass` };

  test('road edges: each edge lies within a millimetre of the outline all along the line, and the lowest underside is the formation level (P-1958)', async (assert) => {
    const { road, al, place } = await kits(); const line = al.lineOf(lineA); const wide = OUTLINES.Slitlager.map(([x, y]) => [x * 1.5, y]);
    const sweeps = [layer(1, 'Slitlager', [[0, OUTLINES.Slitlager], [100, wide]]), layer(2, 'Bärlager', [[0, OUTLINES.Bärlager], [50, OUTLINES.Bärlager]])]; const got = road.of(line, sweeps, { edges: true, sections: true }); assert.deepEqual([got.odd, got.edges.map((e) => [e.name, e.side])], [[], [['Slitlager', 'left'], ['Slitlager', 'right'], ['Bärlager', 'left'], ['Bärlager', 'right']]]);
    // Halfway between two points, where a straight way is farthest from the curve: its place along the line against the outline there.
    for (const e of got.edges) { const sign = e.side === 'left' ? 1 : -1; let most = 0;
      for (let i = 1; i < e.points.length; i++) for (const u of [0, 0.5]) { const p = e.points[i - 1].map((v, k) => v + (e.points[i][k] - v) * u); const f = place.placeOf(line, p); const w = e.name === 'Slitlager' ? 3 * (1 + 0.5 * f.distance / 100) : 3.077922; const h = e.name === 'Slitlager' ? -0.075 : -0.126948; most = Math.max(most, Math.hypot(f.offset - sign * w, f.height - h)); }
      assert.ok(most < 1e-3, `${e.name} ${e.side}: ${most}`); assert.ok(e.points.length < 250, String(e.points.length)); }
    // The base ends at 50 m; from there on the underside of the wearing course is the lowest.
    const low = got.terrace.points.map((p) => place.placeOf(line, p)); assert.ok(low.filter((f) => f.distance < 49.99).every((f) => near(f.height, near(f.offset, 0, 1e-3) ? -0.2 : -0.282792, 1e-3))); assert.ok(low.filter((f) => f.distance > 50.01).every((f) => near(f.height, near(f.offset, 0, 1e-3) ? -0.05 : -0.126948, 1e-3)));
    const area = got.terrace.faces.reduce((sum, f) => { const [a, b, c] = f.map((i) => got.terrace.points[i]); return sum + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }, 0); assert.ok(near(area, 6.623376 * 50 + 2 * 3.077922 * 1.375 * 50, 0.05), String(area));
    // At even stations, 1210, 1220 …, and where a layer begins or ends.
    assert.deepEqual(got.sections.map((s) => Math.round(line.station(s.at) * 1000) / 1000), [1203, 1210, 1220, 1230, 1240, 1250, 1253, 1260, 1270, 1280, 1290, 1300, 1303]); assert.deepEqual(got.sections.map((s) => s.layers.length), [2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1]);
    const round = Array.from({ length: 8 }, (_x, i) => [Math.cos(i * Math.PI / 4 + 0.3), Math.sin(i * Math.PI / 4 + 0.3)]); assert.deepEqual(road.of(line, [layer(3, 'Rör', [[0, round], [10, round]])], { edges: true }).odd, ['Rör']);
    return 'ok';
  });

  test('road edges: at a corner of the line the layers are mitred (P-1958)', async (assert) => {
    const { road, al } = await kits(); const line = al.lineOf(Object.assign({}, lineA, { horizontal: [seg('LINE', { x: 0, y: 0, direction: 0, k0: 0, k1: 0, length: 20 }), seg('LINE', { x: 20, y: 0, direction: Math.PI / 2, k0: 0, k1: 0, length: 20 })], vertical: [seg('CONSTANTGRADIENT', { from: 0, length: 40, height: 0, g0: 0, g1: 0 })] }));
    const [left, right] = road.of(line, [layer(1, 'Slitlager', [[0, OUTLINES.Slitlager], [40, OUTLINES.Slitlager]])], { edges: true }).edges; const has = (e, x, y) => e.points.some((p) => near(p[0], x, 1e-3) && near(p[1], y, 1e-3)); assert.ok(has(left, 17, 3) && has(right, 23, -3), JSON.stringify([left.points, right.points])); assert.ok(!has(left, 20, 3));
    return 'ok';
  });

  test('road edges: written to LandXML and read again the line, the edges, the formation level and the sections are the same within a millimetre (P-1958)', async (assert) => {
    const { road, lx, al } = await kits(); const importer = D.require('io/importers/landxml'); const line = al.lineOf(lineA); const made = road.of(line, [layer(1, 'Slitlager', [[0, OUTLINES.Slitlager], [100, OUTLINES.Slitlager]]), layer(2, 'Bärlager', [[0, OUTLINES.Bärlager], [100, OUTLINES.Bärlager]])], { edges: true, sections: true });
    const place = { eastings: 674000, northings: 6580000, height: 40, rotation: 30, scale: 1 }; const { xml, lines } = lx.write([lineA], { name: 'P', place, crs: { code: '3006', name: 'SWEREF 99 TM', heights: 'RH 2000' }, now: new Date(0), roads: new Map([[5, made]]), say: WAY }); assert.deepEqual(lines[0].left, []);
    const got = lx.parse(xml); assert.deepEqual(got.left, [{ key: 'surfaces', n: 1 }, { key: 'features', n: 4 }]); assert.deepEqual(got.lines[0].left, [{ key: 'sections', n: 12 }]);
    const back = got.lines[0].sections; assert.equal(back.length, made.sections.length); back.forEach((s, i) => { const own = made.sections[i]; assert.ok(near(s.at, own.at, 1e-4)); assert.deepEqual(s.surfaces.map((x) => [x.name, x.closed]), [['Slitlager', true], ['Bärlager', true]]); s.surfaces.forEach((x, j) => x.points.forEach((p, k) => assert.ok(near(p[0], own.layers[j].points[k][0], 1e-4) && near(p[1], own.layers[j].points[k][1] + 40, 1e-4)))); });
    const p = await importer.parse(new File([xml], 'vag.xml', { type: 'application/xml' })); const col = (r, name) => r[p.columns.indexOf(name)]; const kind = (type) => p.rows.filter((r) => col(r, 'type') === type); const r = Math.PI / 6; const onMap = (q) => [674000 + Math.cos(r) * q[0] - Math.sin(r) * q[1], 6580000 + Math.sin(r) * q[0] + Math.cos(r) * q[1], q[2] + 40];
    const edges = kind('PlanFeature'); assert.deepEqual(edges.map((x) => col(x, 'name')), ['Slitlager left', 'Slitlager right', 'Bärlager left', 'Bärlager right']); edges.forEach((x, i) => { const c = JSON.parse(col(x, 'geometry')).coordinates; assert.equal(c.length, made.edges[i].points.length); c.forEach((q, k) => { const w = onMap(made.edges[i].points[k]); assert.ok(Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2]) < 1e-3); }); });
    const [net] = kind('Surface'); assert.deepEqual([col(net, 'name'), col(net, 'triangles')], ['Väg terrass', made.terrace.faces.length]); assert.equal(JSON.parse(col(net, 'geometry')).type, 'Polygon', 'one surface, whole');
    const cuts = kind('CrossSect'); assert.equal(cuts.length, 12); const c = JSON.parse(col(cuts[0], 'geometry')).coordinates; assert.ok(near(Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]), 6.623376, 1e-3)); const left = onMap([0, 3.311688, 0]); assert.ok(near(c[0][0], left[0], 1e-3) && near(c[0][1], left[1], 1e-3), 'its left side first');
    assert.ok(!/NaN|undefined/.test(xml)); assert.ok(!lx.write([lineA], { name: 'P' }).xml.includes('CrossSect'), 'nothing of it unasked');
    return 'ok';
  });

  test('road edges: a model\'s layers are read as they are swept, the boxes in Exportera say what goes with the lines, and a layer of another shape is named (P-1958)', async (assert) => {
    const { lx } = await kits(); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); const fixture = D.require('tests/fixtures/road-fixture');
    // A fourth layer with a body of triangles, and one of its own placed a metre beside the line.
    const more = "#901=IFCCOURSE('2REZ5ZHX90Dfj3Ibde0G7r',$,'Lagning',$,$,#45,#902,$,.PAVEMENT.);\n#902=IFCPRODUCTDEFINITIONSHAPE($,$,(#903));\n#903=IFCSHAPEREPRESENTATION(#12,'Body','Tessellation',(#904));\n#904=IFCTRIANGULATEDFACESET(#905,$,.F.,((1,2,3)),$);\n#905=IFCCARTESIANPOINTLIST3D(((0.,0.,11.),(1.,0.,11.),(0.,1.,11.)),$);\n"
      + "#911=IFCCOURSE('2REZ5ZHX90Dfj3Ibde0G7s',$,'Bredvid',$,$,#912,#136,$,.PAVEMENT.);\n#912=IFCLOCALPLACEMENT($,#913);\n#913=IFCAXIS2PLACEMENT3D(#914,$,$);\n#914=IFCCARTESIANPOINT((0.,1.,0.));\n#915=IFCRELCONTAINEDINSPATIALSTRUCTURE('0tQ7zzYxz0XvJ7p5hP0bB2',$,$,$,(#901,#911),#18);\n";
    const ds = await D.require('io/import').run(new File([fixture.text(1).replace(/ENDSEC;\s*END-ISO/, more + '$&')], 'vagen.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Väg'); const host = document.createElement('div');
    try {
      const { exportDataset } = D.require('io/export'); const kit = D.require('io/exporters/landxml'); const got = await kit.plan(ds.id, { edges: true, sections: true }); assert.deepEqual([got.road.layers, got.road.edges, got.road.sections], [3, 6, 10]); assert.deepEqual(got.left.map((x) => [x.key, x.names]), [['roadshape', 'Lagning'], ['roadplace', 'Bredvid']]);
      assert.deepEqual(lx.parse(got.xml).lines[0].sections[0].surfaces.map((s) => [s.name, s.points[0]].flat().map((v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v))), [['Infart, Slitlager', -3.0779, 10.4731], ['Infart, Bärlager', -3.3117, 10.3172], ['Infart, Förstärkningslager', -3.9351, 9.9016]]);
      const plain = await exportDataset(ds.id, 'model-landxml'); assert.ok(!/CrossSect|PlanFeature/.test(await plain.blob.text()));
      const list = D.require('ui/share/landxml-list'); document.body.append(host); host.append(list.create(ds)); const box = (/** @type {string} */ k) => /** @type {any} */ (host.querySelector(`[data-landxml-out="${k}"]`)); const tick = async (/** @type {string} */ k) => { const b = await waitFor(() => box(k), 15000, k); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); };
      await tick('edges'); await waitFor(() => host.querySelector('[data-landxml-edges="6"]'), 15000, 'the edges'); await tick('sections'); await waitFor(() => host.querySelector('[data-landxml-sections="10"]'), 15000, 'the sections'); assert.ok(box('edges').checked && host.textContent.includes('Lagning') && host.textContent.includes(t('landxml.out.road')) && !/landxml\.|\{\w+\}/.test(host.textContent), host.textContent);
      assert.deepEqual(list.options(ds), { edges: true, sections: true }); const out = await exportDataset(ds.id, 'model-landxml', list.options(ds)); const text = await out.blob.text(); assert.ok(text.includes(t('landxml.road.terrace', { name: 'Infart' })) && text.includes(t('landxml.road.left', { name: 'Infart, Slitlager' }))); assert.ok(out.note.includes('Bredvid'), out.note);
      return 'ok';
    } finally { host.remove(); await datasets.remove(ds.id).catch(() => {}); }
  }, 120000);
})();
