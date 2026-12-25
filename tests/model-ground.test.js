// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the ground and the roof on the model's drawings (viz/model-ground, P-136): the ground's upper side from a cut, also of a
 * closed body, what an elevation shows above it, the new and the existing line with their levels at the building's corners, the
 * ridge, the eaves and the slopes seen in profile, and the sheets of an elevation and a section that say them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const same = (x, y, z) => [x, y, z];
  const mesh = (points, faces) => ({ positions: points.flat(), index: faces.flat() });
  const quads = (list) => list.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
  const box = (x0, y0, z0, x1, y1, z1) => mesh([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], quads([[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]]));
  const meshesOf = (list) => ({ batches: list, byElement: new Map(list.map((b, i) => [i + 1, [i, 0, b.index.length]])) });
  /** A house 8 × 10 m, its walls 3 m high from −0.5, a saddle roof 45° with its ridge along Y and eaves 0.5 m out, a new ground that rises to the right and an existing one below it. */
  const house = () => meshesOf([
    box(0, 0, -0.5, 8, 10, 3),
    mesh([[-0.5, -0.5, 2.5], [4, -0.5, 7], [8.5, -0.5, 2.5], [-0.5, 10.5, 2.5], [4, 10.5, 7], [8.5, 10.5, 2.5], [-0.5, -0.5, 2.3], [4, -0.5, 6.8], [8.5, -0.5, 2.3], [-0.5, 10.5, 2.3], [4, 10.5, 6.8], [8.5, 10.5, 2.3]],
      quads([[0, 1, 4, 3], [1, 2, 5, 4], [6, 9, 10, 7], [7, 10, 11, 8]])),
    mesh([[-20, -20, -2], [28, -20, 2.8], [28, 30, 2.8], [-20, 30, -2]], quads([[0, 1, 2, 3]])),
    mesh([[-20, -20, -1], [28, -20, -1], [28, 30, -1], [-20, 30, -1]], quads([[0, 1, 2, 3]])),
  ]);
  const grounds = [{ id: 3, status: 'NEW' }, { id: 4, status: 'EXISTING' }];

  test('model ground: the upper side of a cut, and what an elevation shows above it', (assert) => {
    const g = D.require('viz/model-ground');
    assert.deepEqual(g.profileOf([0, 0, 10, 0, 10, 0, 10, 2, 10, 2, 0, 1, 0, 1, 0, 0]), [[0, 1, 10, 2]], 'a closed body has only its top');
    assert.deepEqual(g.profileOf([10, 2, 4, 1, 0, 1, 4, 1]), [[0, 1, 4, 1], [4, 1, 10, 2]], 'from left to right');
    const flat = [[0, 1, 4, 1], [4, 1, 10, 2]];
    assert.ok(g.levelAt(flat, 7) === 1.5 && g.levelAt(flat, 11) === null && g.levelAt(flat, 10.4, 0.5) === 2, 'a level, none past the end, the nearest within the reach');
    assert.deepEqual(g.above([2, 0, 2, 5, 7, 0, 7, 1, 0, 3, 10, 3], flat), [2, 1, 2, 5, 0, 3, 10, 3], 'an upright line from the ground up, one below it gone, one above whole');
    assert.deepEqual(g.above([4, 2, 10, 1], flat), [4, 2, 7, 1.5], 'a line that goes down into the ground ends there');
    assert.deepEqual(g.above([12, -3, 12, 5], flat), [12, -3, 12, 5], 'where there is no ground nothing is taken');
    assert.deepEqual(g.above([1, 0, 1, 1], []), [1, 0, 1, 1]);
  });

  test('model ground: the new and the existing line at the front of the walls, and the roof\'s ridge, eaves and slopes', (assert) => {
    const g = D.require('viz/model-ground'); const meshes = house();
    const front = g.frontOf(meshes, [1], '-y', same);
    assert.deepEqual([front.box, front.depth], [[0, -0.5, 8, 3], 0]);
    // A section's corners: a wall wholly before the cut counts for nothing, one across it from the cut on.
    const two = meshesOf([box(0, 0, 0, 8, 10, 3), box(12, 0, 0, 16, 4, 3), mesh([[0, 0, 0], [20, 10, 0], [20, 10, 3]], [[0, 1, 2]])]);
    assert.deepEqual([g.frontOf(two, [1, 2], '-y', same).box[2], g.frontOf(two, [1, 2], '-y', same, 5).box[2], g.frontOf(two, [2], '-y', same, 5)], [16, 8, null]);
    assert.deepEqual([g.frontOf(two, [3], '-y', same, 5).box[0], g.frontOf(two, [3], '-y', same, 5).depth], [10, 5], 'from where it passes the cut');
    const lines = g.linesOf(meshes, grounds, '-y', front.depth - g.OUTSIDE, same);
    assert.deepEqual(lines.map((l) => l.kind), ['new', 'old']);
    assert.ok(Math.abs(g.levelAt(lines[0].profile, 0)) < 0.002 && Math.abs(g.levelAt(lines[0].profile, 8) - 0.8) < 0.002 && g.levelAt(lines[1].profile, 4) === -1, JSON.stringify(lines[0].profile));
    assert.deepEqual(g.linesOf(meshes, grounds, '-y', -40, same), [], 'the terrain does not reach there');
    const elements = [{ id: 1, cls: 'IfcWall' }, { id: 2, cls: 'IfcRoof' }];
    const gable = g.roofOf(meshes, elements, '-y', same);
    assert.deepEqual([gable.ridge, gable.eaves, gable.slopes], [7, 2.5, [45]]);
    assert.deepEqual(gable.profiles.map((p) => p.line).sort(), [[-0.5, 2.5, 4, 7], [8.5, 2.5, 4, 7]].sort(), 'both slopes in profile, their upper side');
    assert.deepEqual(g.roofOf(meshes, elements, '+x', same).profiles, [], 'from the long side the slope is not seen in profile');
    // A flat roof with a ramp under it has no ridge.
    const ramp = meshesOf([box(0, 0, 0, 8, 10, 3), mesh([[1, 1, 0], [6, 1, 1], [6, 3, 1], [1, 3, 0]], quads([[0, 1, 2, 3]]))]);
    assert.equal(g.roofOf(ramp, [{ id: 1, cls: 'IfcWall' }, { id: 2, cls: 'IfcSlab' }], '-y', same), null);
  });

  test('model ground: a ground of one element with many triangles rests at every five hundred, and gives the same as at once', (assert) => {
    const g = D.require('viz/model-ground'); const points = []; const faces = []; const n = 4000;
    for (let i = 0; i <= n; i++) points.push([i, -5, i / 100], [i, 5, i / 100]);
    for (let i = 0; i < n; i++) faces.push([2 * i, 2 * i + 2, 2 * i + 1], [2 * i + 1, 2 * i + 2, 2 * i + 3]);
    const meshes = meshesOf([mesh(points, faces)]); let read = 0; const counted = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => { read++; return [x, y, z]; };
    const most = (/** @type {Generator<any, any, any>} */ work) => { let top = 0; for (;;) { read = 0; const x = work.next(); top = Math.max(top, read / 3); if (x.done) return { top, value: x.value }; } };
    const front = most(g.frontIn(meshes, [1], '-y', counted)); const lines = most(g.linesIn(meshes, [{ id: 1, status: 'NEW' }], '-y', 0, counted)); const roof = most(g.roofIn(meshes, [{ id: 1, cls: 'IfcSlab' }], '-y', counted));
    for (const x of [front, lines, roof]) assert.ok(x.top > 0 && x.top <= 500, 'triangles between the rests: ' + x.top);
    assert.deepEqual([front.value, lines.value, roof.value], [g.frontOf(meshes, [1], '-y', same), g.linesOf(meshes, [{ id: 1, status: 'NEW' }], '-y', 0, same), g.roofOf(meshes, [{ id: 1, cls: 'IfcSlab' }], '-y', same)]);
    assert.ok(lines.value[0].profile.length > 1000);
  });

  test('model ground: an elevation and a section draw the ground\'s line with its levels, and say the ridge, the eaves and the pitch', async (assert) => {
    const g = D.require('viz/model-ground'); const sheets = D.require('viz/model-sheets'); const planSheet = D.require('viz/plan-sheet'); const meshes = house();
    const facts = { model: 'Provhuset', file: 'provhuset.ifc', sha256: 'ab'.repeat(32), date: '2026-12-23' };
    const front = await D.require('data/model-elevations').elevationAsync(meshes, [1, 2], '-y', same);
    const ground = { lines: g.linesOf(meshes, grounds, '-y', -g.OUTSIDE, same), corners: [0, 8], roof: g.roofOf(meshes, [{ id: 1, cls: 'IfcWall' }, { id: 2, cls: 'IfcRoof' }], '-y', same), missed: false };
    const storeys = [{ name: 'Plan 1', floor: 0 }];
    const plain = sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys }, front), { facts });
    const o = sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys, ground }, front), { facts });
    assert.equal(o.scale, plain.scale, 'a terrain 48 m wide does not choose the scale');
    assert.ok(o.ext[1] <= -1 && o.ext[0] === -0.5 && o.ext[2] === 8.5, 'the existing ground is within the drawing, which is as wide as the building: ' + o.ext);
    const svg = planSheet.build(o).pages[0];
    const signed = (v) => (v < 0 ? '−' : '+') + D.require('ui/i18n').formatNumber(Math.abs(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    for (const text of [`${t('drawing.roof.ridge')} ${signed(7)}`, `${t('drawing.roof.eaves')} ${signed(2.5)}`, '45°', `>${signed(0.8)}<`, `>${signed(-1)}<`]) assert.ok(svg.includes(text), 'the elevation says ' + text);
    // A storey 20 cm under the eaves: the eaves' words stand over the storey's, not on them.
    const twin = planSheet.build(sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys: storeys.concat({ name: 'Tak', floor: 2.3 }), ground }, front), { facts })).pages[0];
    const yOf = (words) => { const el = Array.from(new DOMParser().parseFromString(twin, 'image/svg+xml').querySelectorAll('text')).find((x) => String(x.textContent).startsWith(words)); return el ? Number(el.getAttribute('y')) : NaN; };
    assert.ok(yOf('Tak ') - yOf(t('drawing.roof.eaves')) > 2, 'the eaves over the storey: ' + [yOf(t('drawing.roof.eaves')), yOf('Tak ')]);
    assert.ok(!planSheet.build(plain).pages[0].includes(t('drawing.roof.ridge')), 'nothing without them');
    const cut = sheets.sectionSheetOf({ id: 'A', axis: 'y', at: 5, segments: [0, -0.5, 8, -0.5, 8, -0.5, 8, 3, 8, 3, 0, 3, 0, 3, 0, -0.5], storeys, ground }, { facts });
    assert.ok(planSheet.build(cut).pages[0].includes(`>${signed(0.8)}<`) && cut.facts.ground === ground, 'the section too');
  });

  test('model ground: a model with a terrain 100 m wide has its line on its elevations and sections, at the scale of the house', async (assert) => {
    const datasets = D.require('data/datasets'); const drawings = D.require('data/model-drawings');
    let house = null;
    try {
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: 4 });
      const id = (re) => { const m = re.exec(text); if (!m) throw new Error('not in the fixture: ' + re); return m[1]; };
      const context = id(/^#(\d+)\s*=\s*IFCGEOMETRICREPRESENTATIONCONTEXT\(/m); const site = id(/^#(\d+)\s*=\s*IFCSITE\(/m); const place = id(/^#\d+\s*=\s*IFCSITE\('[^']*',#\d+,'[^']*',\$,\$,#(\d+)/m);
      const terrain = ["#99001=IFCCARTESIANPOINTLIST3D(((-50000.,-50000.,-300.),(50000.,-50000.,-300.),(50000.,50000.,-300.),(-50000.,50000.,-300.)));", '#99002=IFCTRIANGULATEDFACESET(#99001,$,.F.,((1,2,3),(1,3,4)),$);',
        `#99003=IFCSHAPEREPRESENTATION(#${context},'Body','Tessellation',(#99002));`, '#99004=IFCPRODUCTDEFINITIONSHAPE($,$,(#99003));',
        `#99005=IFCGEOGRAPHICELEMENT('2TerrainGroundLine0001',$,'Mark',$,$,#${place},#99004,$,.TERRAIN.);`, `#99006=IFCRELCONTAINEDINSPATIALSTRUCTURE('2TerrainGroundLine0002',$,$,$,(#99005),#${site});`].join('\n');
      house = await D.require('io/import').run(new File([text.replace('ENDSEC;\nEND-ISO-10303-21;', terrain + '\nENDSEC;\nEND-ISO-10303-21;')], 'markhuset.ifc'), { format: 'model' }, null, 'Markhuset');
      assert.ok((await drawings.groundOf(house.id)).includes(99005), 'the terrain found by its PredefinedType');
      await drawings.write(house.id, { drawings: [{ kind: 'elevation', side: '-y' }, { kind: 'section', id: 'A', axis: 'x' }] });
      const got = await (await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'))).sheetsOf(await datasets.get(house.id));
      for (const sheet of got.sheets) {
        const g = sheet.facts.ground;
        assert.ok(g && g.lines.length === 1 && !g.missed && sheet.facts.width < 40, `${sheet.label}: ${sheet.facts.width} m wide, ${JSON.stringify(g)}`);
        assert.ok(g.lines[0].profile.every((p) => Math.abs(p[1] + 0.3) < 0.002 && Math.abs(p[3] + 0.3) < 0.002), 'at its height: ' + JSON.stringify(g.lines[0].profile));
        assert.ok(D.require('viz/plan-sheet').build(sheet).pages[0].replace(/<[^>]+>/g, '').toLowerCase().includes(t('drawing.ground').toLowerCase()), sheet.label + ' says it in the title block');
      }
    } finally { if (house) await datasets.remove(house.id); }
  }, 120000);
})();
