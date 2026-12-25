// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for IFC4X3 models of roads and other facilities (IB-02): the STEP reader's summary names the facility and lists only
 * elements, the type names are readable, IfcOpenShell's triangles are drawn where the IFC engine's fail, and IfcOpenShell writes glTF and
 * OBJ (IB-03).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, assert } = D.require('tests/harness');

  // A road made with IfcOpenShell 0.9.0: an alignment, a course swept along it, a kerb and a wall, in metres.
  const ROAD = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('','2026-12-13T17:27:17',(''),(''),'IfcOpenShell 0.9.0post1+b5e509b','IfcOpenShell 0.9.0post1+b5e509b','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('3h$8mGyD9AZf3VDqdLcCgx',$,'Provv\\X2\\00E4\\X0\\gen',$,$,$,$,(#10,#27),#5);\n#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#3=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);\n#4=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);\n#5=IFCUNITASSIGNMENT((#3,#4,#2));\n#6=IFCCARTESIANPOINT((0.,0.,0.));\n#7=IFCDIRECTION((0.,0.,1.));\n#8=IFCDIRECTION((1.,0.,0.));\n#9=IFCAXIS2PLACEMENT3D(#6,#7,#8);\n#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9,$);\n#11=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#10,$,.MODEL_VIEW.,$);\n#12=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,#10,$,.GRAPH_VIEW.,$);\n#13=IFCSITE('390zukAqnCNv4JlUgtRxuO',$,'Platsen',$,$,$,$,$,$,$,$,$,$,$);\n#14=IFCRELAGGREGATES('13gpWfQIH7I8GZVjLH0mKz',$,$,$,#1,(#13,#20));\n#15=IFCROAD('0GCa5ClDDEuvoxbephX$8r',$,'V\\X2\\00E4\\X0\\gen',$,$,$,$,$,$,$);\n#16=IFCRELAGGREGATES('3Bs9o4ydb2ugA5$PRLsZMS',$,$,$,#13,(#15));\n#20=IFCALIGNMENT('0JXyjgfu57hxlDBFDA5mjT',$,'A1',$,$,#48,#31,$);\n#21=IFCALIGNMENTHORIZONTAL('1dDwCmO6fCyOnnQ25V9U9x',$,$,$,$,$,$);\n#22=IFCRELNESTS('2S6lj3hcDES8RE71h39N23',$,$,$,#20,(#21));\n#23=IFCCARTESIANPOINT((0.,0.,0.));\n#24=IFCDIRECTION((0.,0.,1.));\n#25=IFCDIRECTION((1.,0.,0.));\n#26=IFCAXIS2PLACEMENT3D(#23,#24,#25);\n#27=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#26,$);\n#28=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,#27,$,.MODEL_VIEW.,$);\n#29=IFCCOMPOSITECURVE((#65,#89,#113,#43),.F.);\n#30=IFCSHAPEREPRESENTATION(#28,'Axis','Curve2D',(#29));\n#31=IFCPRODUCTDEFINITIONSHAPE($,$,(#30));\n#32=IFCCARTESIANPOINT((100.,40.));\n#33=IFCALIGNMENTHORIZONTALSEGMENT($,$,#32,0.7853981633974483,0.,0.,0.,$,.LINE.);\n#34=IFCALIGNMENTSEGMENT('3_zSwW43b0YPtVTuE5igbr',$,$,$,$,$,$,#33);\n#35=IFCRELNESTS('36Q2$JbcDDRhbBF88E2NBb',$,$,$,#21,(#51,#75,#99,#34));\n#36=IFCCARTESIANPOINT((0.,0.));\n#37=IFCDIRECTION((1.,0.));\n#38=IFCVECTOR(#37,1.);\n#39=IFCLINE(#36,#38);\n#40=IFCCARTESIANPOINT((100.,40.));\n#41=IFCDIRECTION((0.7071067811865476,0.7071067811865476));\n#42=IFCAXIS2PLACEMENT2D(#40,#41);\n#43=IFCCURVESEGMENT(.DISCONTINUOUS.,#42,IFCLENGTHMEASURE(0.),IFCLENGTHMEASURE(0.),#39);\n#44=IFCCARTESIANPOINT((0.,0.,0.));\n#45=IFCDIRECTION((0.,0.,1.));\n#46=IFCDIRECTION((1.,0.,0.));\n#47=IFCAXIS2PLACEMENT3D(#44,#45,#46);\n#48=IFCLOCALPLACEMENT($,#47);\n#49=IFCCARTESIANPOINT((0.,0.));\n#50=IFCALIGNMENTHORIZONTALSEGMENT($,$,#49,0.,0.,0.,47.57359312880715,$,.LINE.);\n#51=IFCALIGNMENTSEGMENT('1$rMfliKj6OAjch5R5$Uar',$,$,$,$,$,$,#50);\n#59=IFCCARTESIANPOINT((0.,0.));\n#60=IFCDIRECTION((1.,0.));\n#61=IFCVECTOR(#60,1.);\n#62=IFCLINE(#59,#61);\n#63=IFCDIRECTION((1.,0.));\n#64=IFCAXIS2PLACEMENT2D(#49,#63);\n#65=IFCCURVESEGMENT(.CONTSAMEGRADIENT.,#64,IFCLENGTHMEASURE(0.),IFCLENGTHMEASURE(47.57359312880715),#62);\n#73=IFCCARTESIANPOINT((47.57359312880715,0.));\n#74=IFCALIGNMENTHORIZONTALSEGMENT($,$,#73,0.,30.,30.,23.561944901923447,$,.CIRCULARARC.);\n#75=IFCALIGNMENTSEGMENT('33QBwEdc98jODXumQkThlc',$,$,$,$,$,$,#74);\n#83=IFCCARTESIANPOINT((0.,0.));\n#84=IFCDIRECTION((1.,0.));\n#85=IFCAXIS2PLACEMENT2D(#83,#84);\n#86=IFCCIRCLE(#85,30.);\n#87=IFCDIRECTION((1.,0.));\n#88=IFCAXIS2PLACEMENT2D(#73,#87);\n#89=IFCCURVESEGMENT(.CONTSAMEGRADIENT.,#88,IFCLENGTHMEASURE(0.),IFCLENGTHMEASURE(23.561944901923447),#86);\n#97=IFCCARTESIANPOINT((68.78679656440357,8.786796564403575));\n#98=IFCALIGNMENTHORIZONTALSEGMENT($,$,#97,0.7853981633974483,0.,0.,44.14213562373095,$,.LINE.);\n#99=IFCALIGNMENTSEGMENT('1$8$KnNSP179EMQzxeifL_',$,$,$,$,$,$,#98);\n#107=IFCCARTESIANPOINT((0.,0.));\n#108=IFCDIRECTION((1.,0.));\n#109=IFCVECTOR(#108,1.);\n#110=IFCLINE(#107,#109);\n#111=IFCDIRECTION((0.7071067811865476,0.7071067811865476));\n#112=IFCAXIS2PLACEMENT2D(#97,#111);\n#113=IFCCURVESEGMENT(.CONTSAMEGRADIENTSAMECURVATURE.,#112,IFCLENGTHMEASURE(0.),IFCLENGTHMEASURE(44.14213562373095),#110);\n#124=IFCCARTESIANPOINT((-4.,0.));\n#125=IFCCARTESIANPOINT((4.,0.));\n#126=IFCCARTESIANPOINT((3.5,-0.4));\n#127=IFCCARTESIANPOINT((-3.5,-0.4));\n#128=IFCCARTESIANPOINT((-4.,0.));\n#129=IFCPOLYLINE((#124,#125,#126,#127,#128));\n#130=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,'Bana',#129);\n#131=IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(0.),$,$,$,#29);\n#132=IFCAXIS2PLACEMENTLINEAR(#131,$,$);\n#133=IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(100.),$,$,$,#29);\n#134=IFCAXIS2PLACEMENTLINEAR(#133,$,$);\n#135=IFCSECTIONEDSOLIDHORIZONTAL(#29,(#130,#130),(#132,#134));\n#136=IFCCOURSE('1K4QkVqCTE68gNLXRtHgwY',$,'Slitlager',$,$,#144,#138,$,$);\n#137=IFCSHAPEREPRESENTATION(#11,'Body','AdvancedSweptSolid',(#135));\n#138=IFCPRODUCTDEFINITIONSHAPE($,$,(#137));\n#139=IFCRELCONTAINEDINSPATIALSTRUCTURE('35Mp0ZkKT32B7dkFCOyRBa',$,$,$,(#161,#136,#150),#15);\n#140=IFCCARTESIANPOINT((0.,0.,0.));\n#141=IFCDIRECTION((0.,0.,1.));\n#142=IFCDIRECTION((1.,0.,0.));\n#143=IFCAXIS2PLACEMENT3D(#140,#141,#142);\n#144=IFCLOCALPLACEMENT($,#143);\n#145=IFCCARTESIANPOINT((4.2,0.1));\n#146=IFCAXIS2PLACEMENT2D(#145,$);\n#147=IFCRECTANGLEPROFILEDEF(.AREA.,'Kantsten',#146,0.15,0.3);\n#148=IFCDIRECTION((0.,0.,1.));\n#149=IFCFIXEDREFERENCESWEPTAREASOLID(#147,$,#29,IFCLENGTHMEASURE(0.),IFCLENGTHMEASURE(100.),#148);\n#150=IFCKERB('381v3t2oj6Ah4BbtuoPAoA',$,'Kantsten',$,$,#160,#155,$,$);\n#154=IFCSHAPEREPRESENTATION(#11,'Body','AdvancedSweptSolid',(#149));\n#155=IFCPRODUCTDEFINITIONSHAPE($,$,(#154));\n#156=IFCCARTESIANPOINT((0.,0.,0.));\n#157=IFCDIRECTION((0.,0.,1.));\n#158=IFCDIRECTION((1.,0.,0.));\n#159=IFCAXIS2PLACEMENT3D(#156,#157,#158);\n#160=IFCLOCALPLACEMENT($,#159);\n#161=IFCWALL('0llG8LxLH6t8OLvzeScQpy',$,'St\\X2\\00F6\\X0\\dmur',$,$,#176,#171,$,$);\n#165=IFCCARTESIANPOINT((5.,0.1));\n#166=IFCAXIS2PLACEMENT2D(#165,$);\n#167=IFCRECTANGLEPROFILEDEF(.AREA.,$,#166,10.,0.2);\n#168=IFCDIRECTION((0.,0.,1.));\n#169=IFCEXTRUDEDAREASOLID(#167,$,#168,2.);\n#170=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#169));\n#171=IFCPRODUCTDEFINITIONSHAPE($,$,(#170));\n#172=IFCCARTESIANPOINT((0.,8.,9.));\n#173=IFCDIRECTION((0.,0.,1.));\n#174=IFCDIRECTION((1.,0.,0.));\n#175=IFCAXIS2PLACEMENT3D(#172,#173,#174);\n#176=IFCLOCALPLACEMENT($,#175);\nENDSEC;\nEND-ISO-10303-21;\n";

  /** The wheel's mesh file (`_ifc_meshes`): a header and the triangles of elements, IFC's axes, metres. */
  function meshFile(elements, offset, missed = { failed: [99] }) {
    const verts = []; const index = []; const head = Object.assign({ elements: [] }, missed);
    for (const e of elements) {
      // A box from (0, 0, 0) to the size given, as eight corners and twelve triangles turned outwards.
      const [w, d, hgt] = e.size; const o = [offset[0] + (e.at || [0, 0, 0])[0], offset[1] + (e.at || [0, 0, 0])[1], offset[2] + (e.at || [0, 0, 0])[2]];
      for (let k = 0; k < 8; k++) verts.push(o[0] + (k & 1 ? w : 0), o[1] + (k & 2 ? d : 0), o[2] + (k & 4 ? hgt : 0));
      const tris = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
      index.push(...tris);
      head.elements.push([e.id, 8, [[36, 0.5, 0.6, 0.7, 1]]]);
    }
    const text = new TextEncoder().encode(JSON.stringify(head));
    let at = 4 + text.length; at += (8 - at % 8) % 8;
    const out = new Uint8Array(at + verts.length * 8 + index.length * 4);
    new DataView(out.buffer).setUint32(0, text.length, true);
    out.set(text, 4);
    out.set(new Uint8Array(new Float64Array(verts).buffer), at);
    out.set(new Uint8Array(new Uint32Array(index).buffer), at + verts.length * 8);
    return out;
  }

  test('ifc4x3: IfcOpenShell\'s triangles are packed as the engine\'s, measured, and moved near the origin when far from it', async () => {
    const ifc = D.require('engines/ifc');
    const near = await ifc.packed(meshFile([{ id: 7, size: [2, 3, 4] }, { id: 8, size: [1, 1, 1], at: [5, 0, 0] }], [0, 0, 0]));
    ifc.release();
    assert.equal(near.elements, 2);
    assert.deepEqual(near.failed, [99]);
    assert.equal(near.coordination, null, 'near the origin nothing is moved');
    const seven = near.stats.find((r) => r[0] === 7);
    assert.ok(Math.abs(seven[1] - 52) < 1e-3, 'the surface of a 2 × 3 × 4 box: ' + seven[1]);
    assert.ok(Math.abs(seven[2] - 24) < 1e-3, 'its volume: ' + seven[2]);
    // The view has Y up: IFC's (x, y, z) is (x, z, -y), so the box is 4 high along Y and 3 deep along -Z.
    assert.deepEqual(seven[3].map((v) => Math.round(v * 1000) / 1000), [0, 0, -3]);
    assert.deepEqual(seven[4].map((v) => Math.round(v * 1000) / 1000), [2, 4, 0]);
    assert.equal(Math.round(seven[5][3] * 1000) / 1000, 4, 'the height of the take-off');
    const batch = near.batches[0];
    assert.deepEqual(batch.color.map((c) => Math.round(c * 100) / 100), [0.5, 0.6, 0.7, 1]);
    assert.equal(batch.index.length, 72, 'every triangle gets its own corners');
    const far = await ifc.packed(meshFile([{ id: 7, size: [2, 3, 4] }], [6400000, 300000, 10]));
    ifc.release();
    assert.ok(far.coordination && far.coordination.length === 16, 'a model far from the origin keeps its move');
    const draw = D.require('viz/model-draw');
    // The lowest corner in the view (x, y up, -z) is IFC's (x min, y max, z min); map coordinates keep their millimetres.
    const back = draw.toIfc(far.coordination, far.stats[0][3]);
    assert.deepEqual(back.map((v) => Math.round(v * 1000) / 1000), [6400000, 300003, 10], 'toIfc gives the model\'s own coordinates back');
  });

  test('ifc4x3: what IfcOpenShell cannot make or makes nothing of is drawn by the IFC engine, in the same place (P-1790)', async () => {
    const ifc = D.require('engines/ifc'); const fixture = D.require('tests/fixtures/road-fixture'); const draw = D.require('viz/model-draw');
    const bytes = new TextEncoder().encode(fixture.far(fixture.text(1), 672000, 6580000));
    const main = await ifc.packed(meshFile([{ id: 129, size: [2, 3, 4] }], [672000, 6580000, 10], { failed: [156, 99999], empty: [182] }));
    const got = await ifc.filled(main, bytes); const own = await ifc.meshes(bytes);
    assert.deepEqual([got.stats.map((r) => r[0]).sort((a, b) => a - b), got.failed, got.filled], [[129, 156, 182], [99999], 2], 'the two of the engine\'s, and what neither could make');
    const at = (m, id) => { const r = m.stats.find((x) => x[0] === id); return draw.toIfc(m.coordination, r[3]).concat(draw.toIfc(m.coordination, r[4])); };
    for (const id of [156, 182]) assert.ok(at(got, id).every((v, k) => Math.abs(v - at(own, id)[k]) < 0.005), `#${id}: ${at(got, id)}, ${at(own, id)}`);
    assert.ok(Math.abs(at(got, 129)[0] - 672000) < 0.005, 'and IfcOpenShell\'s own where it was');
    // Nothing drawn at all by IfcOpenShell, and nothing for the engine to fill.
    const all = await ifc.filled(await ifc.packed(meshFile([], [0, 0, 0], { failed: [129] })), bytes); assert.deepEqual([all.stats.map((r) => r[0]), all.failed, all.filled], [[129], [], 1]);
    const none = await ifc.filled(await ifc.packed(meshFile([{ id: 7, size: [2, 3, 4] }], [0, 0, 0])), bytes); assert.deepEqual([none.stats.length, none.failed, none.filled || 0], [1, [99], 0]);
    ifc.release();
  });

  test('ifc4x3: the 3D view\'s geometry choice is kept per dataset for the session', async () => {
    const draw = D.require('viz/model-draw');
    assert.equal(draw.geometryOf('ds-x'), 'engine');
    draw.setGeometry('ds-x', 'ifcopenshell');
    assert.equal(draw.geometryOf('ds-x'), 'ifcopenshell');
    assert.equal(draw.geometryOf('ds-y'), 'engine', 'other datasets keep the engine');
    draw.setGeometry('ds-x', 'engine');
    assert.equal(draw.geometryOf('ds-x'), 'engine');
  });

  test('ifc4x3: what the IFC engines make of solids swept along an alignment, and that IFClite names what it leaves out', async () => {
    const ifc = D.require('engines/ifc'); const bytes = new TextEncoder().encode(ROAD); const said = {};
    for (const engine of ifc.ENGINES) {
      const m = await ifc.meshes(bytes, { engine });
      const volume = (id) => { const r = m.stats.find((x) => x[0] === id); return r ? +r[2].toFixed(2) : null; };
      said[engine] = { course: volume(136), kerb: volume(150), elements: m.stats.length, failed: m.failed };
      if (engine === 'ifclite') for (const id of [136, 150]) assert.ok(volume(id) !== null || m.failed.includes(id), '#' + id + ' is drawn or named: ' + JSON.stringify(said));
    }
    ifc.release();
    console.log('DATASPATIUM-LOG: ifc4x3 swept (IfcOpenShell: course 300.5, kerb 5.19) ' + JSON.stringify(said));
    return JSON.stringify(said);
  }, 60000);

  test('ifc4x3: IfcOpenShell makes the kerb, swept along the alignment (with Python)', async () => {
    const catalog = D.require('engines/python/catalog');
    const wantReal = new URLSearchParams(location.search).get('python') === '1';
    if (!wantReal && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { bridge } = D.require('data/python-bridge');
    const made = await bridge.runIfcMeshes(new TextEncoder().encode(ROAD));
    assert.equal(made.info.elements, 3, JSON.stringify(made.info));
    const ifc = D.require('engines/ifc');
    const m = await ifc.packed(made.bin);
    ifc.release();
    const kerb = m.stats.find((r) => r[0] === 150);
    assert.ok(kerb && Math.abs(kerb[2] - 5.19) < 0.05, 'the kerb\'s volume, 0.15 × 0.3 m along 100 m and more: ' + (kerb && kerb[2]));
    const course = m.stats.find((r) => r[0] === 136);
    assert.ok(course && Math.abs(course[2] - 300.5) < 1, 'the course\'s volume: ' + (course && course[2]));
    return `kerb ${kerb[2].toFixed(2)} m³, course ${course[2].toFixed(1)} m³`;
  }, 900000);

  test('ifc4x3: glTF and OBJ through IfcOpenShell are offered for an IFC file, and say what they need without one', async () => {
    const exporter = D.require('io/export');
    const of = (model) => exporter.formatsFor({ kind: 'model', model }).filter((f) => f.ifcFile);
    assert.deepEqual(of({ format: 'ifc', schema: 'IFC4X3_ADD2' }).map((f) => [f.id, f.ext, f.unavailable || '']), [['model-view-reference', 'ifc', 'export.needs.ifc4only'], ['model-view-transfer', 'ifc', 'export.needs.ifc4only'], ['model-ifczip', 'ifczip', ''], ['model-ifcxml', 'ifcxml', ''], ['model-ifcjson', 'ifcjson', ''], ['model-selection', 'ifc', 'export.needs.selection'], ['model-storeys', 'zip', ''], ['model-glb-elements', 'glb', ''], ['model-obj', 'zip', ''], ['model-drawings-bonsai', 'ifc', ''], ['model-bip', 'ifc', ''], ['model-cityjson', 'city.json', ''], ['model-byggnad', 'geojson', ''], ['model-ifcx-layers', 'zip', '']], 'and a selection\'s own file, which waits for one');
    for (const geometry of ['server', 'mesh']) {
      const all = of({ format: 'ifc', geometry }); assert.ok(all.length >= 3 && all.every((f) => f.unavailable === 'export.needs.ifcfile'), geometry);
    }
    assert.deepEqual(of({ format: 'dxf' }), [], 'not for a DXF drawing');
    const kinds = await D.ensure(['export'], () => D.require('io/export-kinds'));
    assert.ok(kinds.handles('model-obj') && kinds.handles('model-glb-elements'));
  });

  test('ifc4x3: IfcOpenShell writes glTF and OBJ with an element per GlobalId, moved near the origin when far (with Python)', async () => {
    const catalog = D.require('engines/python/catalog');
    const wantReal = new URLSearchParams(location.search).get('python') === '1';
    if (!wantReal && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { bridge } = D.require('data/python-bridge');
    const glb = await bridge.runIfcExport(new TextEncoder().encode(ROAD), 'glb');
    assert.equal(glb.info.elements, 3, JSON.stringify(glb.info));
    assert.deepEqual(glb.info.offset, [0, 0, 0]);
    const bytes = glb.files[0].bytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.equal(view.getUint32(0, true), 0x46546c67, 'glTF magic');
    assert.equal(view.getUint32(8, true), bytes.byteLength, 'the length in the header');
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
    assert.deepEqual(json.nodes.map((n) => n.name).sort(), ['0llG8LxLH6t8OLvzeScQpy', '1K4QkVqCTE68gNLXRtHgwY', '381v3t2oj6Ah4BbtuoPAoA']);
    // The same road at SWEREF 99 coordinates: the course, the kerb and the wall placed 6 400 km north and 300 km east.
    const far = ROAD.replace('#140=IFCCARTESIANPOINT((0.,0.,0.));', '#140=IFCCARTESIANPOINT((6400000.,300000.,0.));')
      .replace('#156=IFCCARTESIANPOINT((0.,0.,0.));', '#156=IFCCARTESIANPOINT((6400000.,300000.,0.));')
      .replace('#172=IFCCARTESIANPOINT((0.,8.,9.));', '#172=IFCCARTESIANPOINT((6400000.,300008.,9.));');
    const obj = await bridge.runIfcExport(new TextEncoder().encode(far), 'obj');
    assert.deepEqual(obj.files.map((f) => f.name), ['model.obj', 'model.mtl']);
    assert.deepEqual(obj.info.offset, [6400000, 300000, 0]);
    const text = new TextDecoder().decode(obj.files[0].bytes);
    assert.ok(/^# Dataspatium: 6400000\.000 300000\.000 0\.000 m subtracted/.test(text), text.slice(0, 160));
    assert.deepEqual((text.match(/^g .*$/gm) || []).sort(), ['g 0llG8LxLH6t8OLvzeScQpy', 'g 1K4QkVqCTE68gNLXRtHgwY', 'g 381v3t2oj6Ah4BbtuoPAoA']);
    const xs = (text.match(/^v .*$/gm) || []).map((l) => l.split(' ').slice(1).map(Number));
    assert.ok(xs.length && xs.every((v) => Math.abs(v[0]) < 200 && Math.abs(v[2]) < 200), 'near the origin');
    const wall = xs.filter((v) => v[1] > 8.99);  // Y up: the wall stands from 9 to 11 m
    assert.ok(wall.length && Math.abs(Math.max(...wall.map((v) => v[1])) - 11) < 1e-3, 'the wall\'s top at 11 m');
    // The app reads both back as mesh models, an element per GlobalId.
    const reader = await D.ensure(['import'], () => D.require('io/importers/mesh'));
    const back = await reader.readGltf(bytes);
    assert.equal(back.parts.length, 3, 'glTF read back');
    const backObj = await reader.readObj(text);
    assert.equal(backObj.parts.length, 3, 'OBJ read back');
    // Through Exportera: the road as a dataset gives a ZIP with the OBJ and its materials under the dataset's name.
    const meta = await D.require('io/import').run(new File([far], 'vagen.ifc'), { format: 'model' }, null, 'Vägen långt bort');
    try {
      const out = await D.require('io/export').exportDataset(meta.id, 'model-obj');
      assert.equal(out.filename, 'Vägen långt bort.zip');
      const entries = await D.require('platform/storage/zip').readZip(out.blob);
      assert.deepEqual(Object.keys(entries).sort(), ['Vägen långt bort.mtl', 'Vägen långt bort.obj']);
      assert.ok(new TextDecoder().decode(entries['Vägen långt bort.obj']).includes('\nmtllib Vägen långt bort.mtl\n'), 'the OBJ names its material file');
    } finally {
      await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
    return `${obj.info.elements} elements, ${xs.length} vertices`;
  }, 900000);

  test('ifc4x3: the summary names the road and lists only its elements', async () => {
    const sum = await D.require('data/ifc-step').summary(new TextEncoder().encode(ROAD));
    assert.equal(sum.building, 'V\u00e4gen');
    assert.deepEqual(sum.elementTypes.map((x) => x.name).sort(), ['IfcCourse', 'IfcKerb', 'IfcWall']);
    const names = sum.types.map((x) => x.name);
    ['IfcAxis2Placement3D', 'IfcAxis2Placement2D', 'IfcAlignmentHorizontalSegment', 'IfcPointByDistanceExpression',
      'IfcFixedReferenceSweptAreaSolid', 'IfcSectionedSolidHorizontal', 'IfcAxis2PlacementLinear'].forEach((n) => {
      assert.ok(names.includes(n), n + ' in ' + names.join(', '));
    });
  });
})();
