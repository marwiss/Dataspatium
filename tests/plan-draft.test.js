// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The steps of a change set done on a model's parts for the building right meter and check_plan (data/plan-draft, P-338): roofs of
 * every shape as the core makes them, a dormer, existing buildings, copies, moves and deletions, new measures, what only a preview
 * counts, and a preview's candidate file measured in place of the model. Own test data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['kontrollera'], () => D.require('data/plan-draft'));
  const r3 = (v) => Math.round(v * 1000) / 1000 + 0;
  const boundsOf = (list) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of list) for (let i = 0; i < p.tris.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p.tris[i + k]); b[k + 3] = Math.max(b[k + 3], p.tris[i + k]); } return b.map(r3); };
  const STOREYS = [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, axes: [] }, { name: 'Plan 2', elevation: 3, frame: { origin: [0, 0, 3], angle: 0 }, axes: [] }];
  const box = [[0, 0], [10, 0], [10, 6], [0, 6]];
  const place = { toTM: (x, y) => [674000 + x, 6580000 + y], z0: null };

  test('plan draft: gable, hip, shed, flat, mansard and gambrel roofs as high and as wide as the core makes them, on the walls without an outline', async (assert) => {
    const pd = await load();
    const roof = (o) => boundsOf(pd.apply({ parts: [] }, [Object.assign({ tool: 'create_roof', storey: 'Plan 1', outline: box, base: 3, thickness: 0.2, overhang: 0 }, o)], STOREYS).parts);
    const up = (deg) => 0.2 / Math.cos(deg * Math.PI / 180);
    assert.deepEqual(roof({ shape: 'gable', pitch: 45 }), [0, 0, 3, 10, 6, r3(6 + up(45))], 'a gable along the longer side: the ridge half the span up');
    assert.deepEqual(roof({ shape: 'gable', pitch: 45, ridge: 'y' }), [0, 0, 3, 10, 6, r3(8 + up(45))], 'its ridge along y');
    assert.deepEqual(roof({ shape: 'hip', pitch: 45 }), [0, 0, 3, 10, 6, r3(6 + up(45))], 'a hip roof');
    assert.deepEqual(roof({ shape: 'shed', pitch: 45 }), [0, 0, 3, 10, 6, r3(9 + up(45))], 'a shed roof across the whole width');
    assert.deepEqual(roof({ shape: 'flat' }), [0, 0, 3, 10, 6, 3.2], 'a flat roof');
    assert.deepEqual(roof({ shape: 'gable', pitch: 45, overhang: 0.5 }), [-0.5, -0.5, 2.5, 10.5, 6.5, r3(6 + up(45))], 'the overhang lowers the eaves, not the ridge');
    // Mansard: 60 degrees 1 m in, then 25 degrees to the middle.
    assert.deepEqual(roof({ shape: 'mansard', break: 1 })[5], r3(3 + Math.tan(Math.PI / 3) + 2 * Math.tan(25 * Math.PI / 180) + up(25)), 'a mansard roof');
    assert.deepEqual(roof({ shape: 'gambrel', break: 1 })[5], r3(3 + Math.tan(Math.PI / 3) + 2 * Math.tan(25 * Math.PI / 180) + up(25)), 'a gambrel roof');
    // A hip's faces share the roof without gap or overlap: their areas in plan are the rectangle's.
    const hip = pd.roofFaces({ shape: 'hip', outline: box, pitch: 30, overhang: 0 }, null);
    const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    assert.deepEqual([hip.faces.length, r3(hip.faces.reduce((s, f) => s + area(f.ring), 0))], [4, 60], 'four faces over 60 m²');
    // Without an outline and a base: on the walls drafted before it, on the storey named.
    const on = pd.apply({ parts: [] }, [{ tool: 'create_wall', storey: 'Plan 2', start: [0, 0], end: [10, 0], thickness: 0.2, height: 2.4 }, { tool: 'create_wall', storey: 'Plan 2', start: [0, 6], end: [10, 6], thickness: 0.2, height: 2.4 }, { tool: 'create_roof', shape: 'flat', thickness: 0.3 }], STOREYS);
    assert.deepEqual([on.drafted, on.left, boundsOf(on.parts.filter((p) => p.roof))], [3, [], [0, -0.1, 5.4, 10, 6.1, 5.7]], 'on the top storey, over its walls and on their tops');
    return 'ok';
  });

  test('plan draft: a dormer on a drafted roof with its front, its own roof and its rise, and existing buildings by height, eaves, hip and mesh', async (assert) => {
    const pd = await load();
    const got = pd.apply({ parts: [] }, [
      { tool: 'create_roof', ref: 'new-1', shape: 'gable', storey: 'Plan 1', outline: box, base: 3, pitch: 45, thickness: 0.2, overhang: 0 },
      { tool: 'create_dormer', ref: 'new-2', roof_id: 'new-1', side: '-y', center: 5, width: 2, height: 1, setback: 0.5, pitch: 35, overhang: 0, thickness: 0.2 }], STOREYS);
    const own = got.parts.filter((p) => p.rise === 'new-2');
    assert.ok(got.drafted === 2 && own.length === 6, 'the dormer is a part of its own that rises from the roof: ' + own.length);
    const lift = 0.2 * Math.SQRT2; const ze = 3 + 0.5 + lift + 1; const b = boundsOf(own);
    assert.deepEqual([b[0], b[1], b[3], b[5]], [4, 0.5, 6, r3(ze + Math.tan(35 * Math.PI / 180) + 0.2 / Math.cos(35 * Math.PI / 180))], 'its front 0.5 m in, 2 m wide, its ridge over the front wall');
    const building = await D.require('data/plan-check').buildingOf(got.parts, place, {});
    assert.ok(building.roofTop === r3(6 + lift).valueOf() || Math.abs(building.roofTop - 6 - lift) < 0.01, 'the ridge stays the roof\'s top: ' + building.roofTop);
    const house = (o) => boundsOf(pd.apply({ parts: [] }, [Object.assign({ tool: 'create_existing_building', name: 'Grannen', outline: box, base: 2 }, o)], STOREYS).parts);
    assert.deepEqual(house({ height: 4 }), [0, 0, 2, 10, 6, 6], 'a volume by its height');
    assert.deepEqual(house({ top: 9, roof: { shape: 'gable', eaves: 5 } }), [0, 0, 2, 10, 6, 9], 'with a gable roof to its top');
    assert.deepEqual(house({ top: 9, roof: { shape: 'hip', eaves: 5 } }), [0, 0, 2, 10, 6, 9], 'with a hip roof');
    assert.deepEqual(house({ outline: null, base: null, mesh: { points: [[0, 0, 0], [3, 0, 0], [0, 4, 5]], triangles: [[0, 1, 2]] } }), [0, 0, 0, 3, 4, 5], 'as a mesh');
    const terrain = [-20, -20, 1, 40, -20, 1, 40, 40, 1, -20, -20, 1, 40, 40, 1, -20, 40, 1];
    assert.deepEqual(boundsOf(pd.apply({ parts: [], terrain }, [{ tool: 'create_existing_building', name: 'G', outline: box, height: 3 }], STOREYS).parts), [0, 0, 1, 10, 6, 4], 'without a base, on the model\'s terrain');
    return 'ok';
  });

  test('plan draft: the model\'s elements moved, turned, mirrored, copied, changed and deleted with what belongs to them, and what only a preview counts', async (assert) => {
    const pd = await load();
    const wall = (id, x0, y0, x1, y1, storey = 'Plan 1', o = {}) => Object.assign({ id, tris: pd.prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], pd.frameOf(STOREYS[storey === 'Plan 2' ? 1 : 0]), 0, 3), roof: false, storey, kind: 'IfcWall', rise: null }, o);
    const base = { parts: [wall(1, 0, 0, 4, 0.2), wall(2, 0, 5, 4, 5.2), wall(3, 1, 0, 2, 0.2, 'Plan 1', { kind: 'IfcDoor' })], wholes: new Map([[1, [10]], [10, [3]]]), guids: new Map([['guid-2', 2]]) };
    const before = JSON.stringify(base.parts);
    const run = (ops, storeys = STOREYS) => pd.apply(base, ops, storeys);
    const of = (r, id) => boundsOf(r.parts.filter((p) => p.id === id));
    let r = run([{ tool: 'delete_elements', ids: [1], confirm: true }]);
    assert.deepEqual([r.parts.map((p) => p.id), r.drafted], [[2], 1], 'the wall gone with its door');
    r = run([{ tool: 'transform_elements', ids: ['guid-2'], dx: 1, dy: 2, dz: null }]);
    assert.deepEqual(of(r, 2), [1, 7, 0, 5, 7.2, 3], 'moved by its GlobalId');
    r = run([{ tool: 'rotate_elements', ids: [1], angle: 90, about: [0, 0] }]);
    assert.deepEqual([of(r, 1), of(r, 3)], [[-0.2, 0, 0, 0, 4, 3], [-0.2, 1, 0, 0, 2, 3]], 'turned with its door');
    r = run([{ tool: 'mirror_elements', ids: [1], start: [0, 1], end: [5, 1] }]);
    assert.deepEqual(of(r, 1), [0, 1.8, 0, 4, 2, 3], 'mirrored in the line y = 1');
    r = run([{ tool: 'copy_elements', ids: [1], dx: 10, dy: 0, dz: 0, refs: ['new-1'] }, { tool: 'transform_elements', ids: ['new-1'], dx: 0, dy: -5, dz: 0 }]);
    assert.deepEqual([r.parts.length, boundsOf(r.parts)], [5, [0, -5, 0, 14, 5.2, 3]], 'a copy moved by its ref in the next step');
    r = run([{ tool: 'array_elements', ids: [2], count: 3, dx: 5, dy: 0, dz: 0, refs: ['new-1', 'new-2'] }]);
    assert.deepEqual([r.parts.length, boundsOf(r.parts)[3]], [5, 14], 'a row of three');
    r = run([{ tool: 'edit_element', id: 1, height: 4.5 }]);
    assert.deepEqual(of(r, 1), [0, 0, 0, 4, 0.2, 4.5], 'a higher wall');
    r = run([{ tool: 'edit_element', id: 1, end: [8, 0.1] }], [Object.assign({}, STOREYS[0], { axes: [{ id: 1, pts: [[0, 0.1], [4, 0.1]] }] }), STOREYS[1]]);
    assert.deepEqual(of(r, 1), [0, 0, 0, 8, 0.2, 3], 'a longer wall, as thick and high as it was');
    r = run([{ tool: 'create_slab', ref: 'new-1', storey: 'Plan 2', outline: box }, { tool: 'edit_element', id: 'new-1', outline: [[0, 0], [12, 0], [12, 6], [0, 6]] }]);
    assert.deepEqual(boundsOf(r.parts.slice(-1)), [0, 0, 2.75, 12, 6, 3], 'a drafted slab with a new outline');
    r = run([{ tool: 'set_properties', ids: [1] }, { tool: 'create_spaces', rooms: [] }, { tool: 'edit_element', id: 1, name: 'V1' }, { tool: 'edit_element', id: 3, width: 1.2 }]);
    assert.deepEqual([r.drafted, r.left], [0, []], 'steps that change no body are neither counted nor missed');
    r = run([{ tool: 'copy_building', id: 'Huset', name: 'Huset 2' }, { tool: 'create_dormer', roof_id: 99, side: '-y' }, { tool: 'transform_elements', ids: ['new-1'], dx: 1 }]);
    assert.deepEqual([r.drafted, r.left], [0, ['copy_building', 'create_dormer', 'transform_elements']], 'what only a preview counts is named');
    assert.equal(JSON.stringify(base.parts), before, 'the model\'s own parts are never changed');
    return 'ok';
  });

  test('plan draft: check_plan and the meter measure a preview\'s file with its new elements, and say which steps they lack without one', async (assert) => {
    const pd = await load();
    const meter = D.require('data/plan-meter'); const tools = D.require('ai/model-tools'); const datasets = D.require('data/datasets');
    const fixtures = D.require('tests/fixtures/ifc');
    const geo = (text) => text.replace('ENDSEC;\nEND-ISO-10303-21;', "#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,674010.,6580010.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;");
    const meta = await D.require('io/import').run(new File([geo(fixtures.ifcText({ walls: 2 }))], 'utkast.ifc'), { format: 'model' }, null, 'Utkastet');
    try {
      const candidate = new TextEncoder().encode(geo(fixtures.ifcText({ walls: 4 })));
      const base = await meter.partsOf(meta.id);
      const made = await meter.partsOf(meta.id, candidate);
      // The fixture numbers its GlobalIds in order, so the files are compared by class, not by element.
      const walls = (r) => r.parts.filter((p) => p.kind === 'IfcWall'); const rest = (r) => r.parts.length - walls(r).length;
      assert.ok(walls(made).length > walls(base).length && rest(made) === rest(base) && walls(made).every((p) => p.storey), 'the candidate\'s new walls with their class and storey: ' + JSON.stringify(made.parts.map((p) => [p.kind, p.storey])));
      const plain = await meter.measure(meta.id, null, {});
      const got = await meter.measure(meta.id, null, { candidate, steps: 2 });
      assert.ok(got.drafted === 2 && got.left.length === 0 && got.building.area > plain.building.area, 'the candidate measured: ' + got.building.area + ' over ' + plain.building.area);
      const changeset = { id: 'c1', datasetId: meta.id, refs: 0, ops: [{ tool: 'copy_building', id: 'Huset', name: 'Huset 2' }] };
      const told = await tools.call(meta.id, 'check_plan', {}, { changeset, preview: async () => ({ bytes: candidate, report: {} }) });
      assert.ok(!told.error && told.drafted === 1 && !told.not_counted && told.building.area === got.building.area, 'check_plan on the preview: ' + JSON.stringify(told).slice(0, 300));
      // Other steps than those above: the same steps on the same model reuse the preview already made (ai/view-tools candidateOf).
      const other = { id: 'c2', datasetId: meta.id, refs: 0, ops: [{ tool: 'copy_building', id: 'Huset', name: 'Huset 3' }] };
      const without = await tools.call(meta.id, 'check_plan', {}, { changeset: other, preview: async () => { throw new Error('no Python'); } });
      assert.deepEqual([without.drafted, without.not_counted, without.building.area], [0, ['copy_building'], plain.building.area], 'without a preview the step is named, not counted');
      assert.equal((await meter.partsOf(meta.id)).parts.length, base.parts.length, 'the model\'s own parts stay kept apart from the candidate\'s');
      assert.ok((await pd.structureFrom(pd.structureIn(geo(fixtures.ifcText({ walls: 2 })), false))).wholes.size > 0, 'what belongs to what is read');
    } finally {
      D.require('viz/model-draw').clearCache();
      await datasets.remove(meta.id).catch(() => {});
    }
    return 'ok';
  }, 90000);
})();
