// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a storey in plan (spike for phase 2 a, B-106; data/ifc-step `plan`, viz/ol-storey): the axes and outlines read from
 * the STEP text in the storey's own plane (a polyline, a trimmed line, an indexed polycurve as a footprint, a body extruded from a
 * closed profile), the modelling tools (ui/bearbeta/model-tools) making walls in the plan through the same handle as the 3D
 * view, snapping to the end of an axis, and *Vy* in Bearbeta's model view (phase 2 a) showing a storey in plan, choosing in it
 * and modelling on it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const step = D.require('data/ifc-step');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const draw = D.require('viz/model-draw');
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  const guid = (n) => ('0Plan' + String(n).padStart(17, '0'));
  /**
   * A storey at (1, 2, 3) m in millimetres, turned 90°: a wall along its X from (0.5, 0) to (4.5, 0) with a polyline axis, a
   * wall turned 90° at (4.5, 0) with a trimmed line of 3 m as its axis, a slab extruded from a closed 4 × 3 m profile and a space
   * with an indexed polycurve as its footprint.
   */
  const PLAN = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('plan.ifc','2026-12-04T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + guid(1) + "',$,'Plan',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);',
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));',
    "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,3000.);", '#21=IFCLOCALPLACEMENT($,#22);', '#22=IFCAXIS2PLACEMENT3D(#23,$,#24);',
    '#23=IFCCARTESIANPOINT((1000.,2000.,3000.));', '#24=IFCDIRECTION((0.,1.,0.));',
    "#30=IFCWALL('" + guid(30) + "',$,'V1',$,$,#31,#34,$,.SOLIDWALL.);", '#31=IFCLOCALPLACEMENT(#21,#32);', '#32=IFCAXIS2PLACEMENT3D(#33,$,$);', '#33=IFCCARTESIANPOINT((500.,0.,0.));',
    '#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#35));', "#35=IFCSHAPEREPRESENTATION(#9,'Axis','Curve2D',(#36));", '#36=IFCPOLYLINE((#37,#38));',
    '#37=IFCCARTESIANPOINT((0.,0.));', '#38=IFCCARTESIANPOINT((4000.,0.));',
    "#40=IFCWALL('" + guid(40) + "',$,'V2',$,$,#41,#44,$,.SOLIDWALL.);", '#41=IFCLOCALPLACEMENT(#21,#42);', '#42=IFCAXIS2PLACEMENT3D(#43,$,#49);', '#43=IFCCARTESIANPOINT((4500.,0.,0.));', '#49=IFCDIRECTION((0.,1.,0.));',
    '#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#45));', "#45=IFCSHAPEREPRESENTATION(#9,'Axis','Curve2D',(#46));",
    '#46=IFCTRIMMEDCURVE(#47,(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(3000.)),.T.,.PARAMETER.);', '#47=IFCLINE(#37,#48);', '#48=IFCVECTOR(#50,1.);', '#50=IFCDIRECTION((1.,0.));',
    "#60=IFCSLAB('" + guid(60) + "',$,'B1',$,$,#61,#64,$,.FLOOR.);", '#61=IFCLOCALPLACEMENT(#21,#10);',
    '#64=IFCPRODUCTDEFINITIONSHAPE($,$,(#65));', "#65=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#66));", '#66=IFCEXTRUDEDAREASOLID(#67,#10,#70,200.);',
    '#67=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#68);', '#68=IFCPOLYLINE((#37,#38,#71,#72,#37));', '#71=IFCCARTESIANPOINT((4000.,3000.));', '#72=IFCCARTESIANPOINT((0.,3000.));', '#70=IFCDIRECTION((0.,0.,1.));',
    "#80=IFCSPACE('" + guid(80) + "',$,'R1',$,$,#61,#84,$,.ELEMENT.,.INTERNAL.,$);", '#84=IFCPRODUCTDEFINITIONSHAPE($,$,(#85));',
    "#85=IFCSHAPEREPRESENTATION(#9,'FootPrint','Curve2D',(#86));", '#86=IFCINDEXEDPOLYCURVE(#87,(IFCLINEINDEX((1,2,3,4,1))),$);',
    '#87=IFCCARTESIANPOINTLIST2D(((500.,0.),(4500.,0.),(4500.,3000.),(500.,3000.)),$);',
    "#100=IFCGRID('" + guid(100) + "',$,'G',$,$,#61,$,(#102,#103),(#104),$,$);",
    "#102=IFCGRIDAXIS('A',#105,.T.);", '#105=IFCPOLYLINE((#106,#107));', '#106=IFCCARTESIANPOINT((0.,-1000.));', '#107=IFCCARTESIANPOINT((0.,5000.));',
    "#103=IFCGRIDAXIS('B',#108,.T.);", '#108=IFCPOLYLINE((#109,#110));', '#109=IFCCARTESIANPOINT((4000.,-1000.));', '#110=IFCCARTESIANPOINT((4000.,5000.));',
    "#104=IFCGRIDAXIS('1',#111,.T.);", '#111=IFCPOLYLINE((#112,#113));', '#112=IFCCARTESIANPOINT((-1000.,0.));', '#113=IFCCARTESIANPOINT((6000.,0.));',
    "#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(90) + "',$,$,$,(#30,#40,#60,#100),#20);", "#91=IFCRELAGGREGATES('" + guid(91) + "',$,$,$,#20,(#80));",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  /**
   * The model view's storey in plan, used as the select Vy was: the bar's storey menu chooses the storey and the tab 2D shows it
   * (F586 a); the value '' is the tab 3D. @param {Element} root
   */
  function storeyView(root) {
    let value = '';
    const menu = () => /** @type {any} */ (root.querySelector('[data-model-tools-storey]'));
    return {
      get options() { const m = menu(); return [{ value: '', label: '3D' }].concat(m ? m.items().filter((x) => !x.separator && x.id !== 'new').map((x) => ({ value: x.id, label: x.id })) : []); },
      get value() { return value; },
      set value(v) { value = v; },
      dispatchEvent() {
        if (value) menu().items().find((x) => x.id === value).onSelect();
        root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: value ? 'model:2d' : 'model:3d' } }));
        return true;
      },
    };
  }
  test('storey plan: axes and outlines in the storey\'s own plane, from a polyline, a trimmed line, a footprint and a body', async (assert) => {
    const plan = await step.plan(new TextEncoder().encode(PLAN));
    assert.equal(plan.storeys.length, 1);
    const s = plan.storeys[0];
    assert.deepEqual([s.name, s.elevation, s.frame.origin, Math.round(s.frame.angle * 1000) / 1000], ['Plan 1', 3, [1, 2, 3], 1.571], 'the storey with its plane in metres');
    const axis = (name) => s.axes.find((a) => a.name === name);
    assert.deepEqual(axis('V1').pts, [[0.5, 0], [4.5, 0]], 'a polyline through the wall\'s placement, in the storey\'s plane');
    assert.deepEqual(axis('V2').pts, [[4.5, 0], [4.5, 3]], 'a trimmed line by parameters, turned with its wall');
    assert.equal(axis('V1').guid, guid(30));
    const outline = (name) => s.outlines.find((o) => o.name === name);
    assert.equal(outline('B1').from, 'body');
    assert.deepEqual(outline('B1').rings[0], [[0, 0], [4, 0], [4, 3], [0, 3], [0, 0]], 'the slab\'s profile');
    assert.equal(outline('R1').from, 'footprint');
    assert.deepEqual(outline('R1').rings[0], [[0.5, 0], [4.5, 0], [4.5, 3], [0.5, 3], [0.5, 0]], 'the space aggregated in the storey, from its footprint');
    assert.deepEqual(s.grids.map((g) => [g.tag, g.pts]), [['A', [[0, -1], [0, 5]]], ['B', [[4, -1], [4, 5]]], ['1', [[-1, 0], [6, 0]]]], 'the grid’s axes by their tags (phase 2 h)');
    assert.deepEqual(s.grids.map((g) => [g.dir, g.guid, g.name, g.at, g.angle]), [['u', guid(100), 'G', [0, 0], 0], ['u', guid(100), 'G', [0, 0], 0], ['v', guid(100), 'G', [0, 0], 0]], 'each axis with its direction, its grid and the grid\'s plane in the storey\'s (Rutnät, PLAN 27 d)');
    assert.deepEqual(s.unread, {}, 'nothing left unread, the grid neither');
    assert.ok(!s.axes.some((a) => a.fixed), 'a wall with no body is not marked');
  });

  test('ol storey: a floor of flat faces that falls to a drain has its outline and its drain in plan (G436)', async (assert) => {
    // The slab's four corners below and above, and the drain in the middle of its top, 20 mm lower.
    const pts = [[0, 0, 0], [4000, 0, 0], [4000, 3000, 0], [0, 3000, 0], [0, 0, 200], [4000, 0, 200], [4000, 3000, 200], [0, 3000, 200], [2000, 1500, 180]];
    const faces = [[3, 2, 1, 0], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 8], [5, 6, 8], [6, 7, 8], [7, 4, 8]];
    const lines = pts.map((p, i) => `#${300 + i}=IFCCARTESIANPOINT((${p.map((v) => v + '.').join(',')}));`);
    faces.forEach((f, i) => lines.push(`#${320 + i}=IFCPOLYLOOP((${f.map((n) => '#' + (300 + n)).join(',')}));`, `#${340 + i}=IFCFACEOUTERBOUND(#${320 + i},.T.);`, `#${360 + i}=IFCFACE((#${340 + i}));`));
    lines.push(`#380=IFCCLOSEDSHELL((${faces.map((_f, i) => '#' + (360 + i)).join(',')}));`, '#66=IFCFACETEDBREP(#380);');
    const text = PLAN.replace('#66=IFCEXTRUDEDAREASOLID(#67,#10,#70,200.);', lines.join('\n')).replace("'Body','SweptSolid',(#66)", "'Body','Brep',(#66)");
    const plan = await step.plan(new TextEncoder().encode(text)); const slab = plan.storeys[0].outlines.find((o) => o.name === 'B1');
    assert.ok(slab, 'the floor is in the plan');
    const corners = slab.rings[0].slice(1).map((p) => p.join()).sort();
    assert.deepEqual([slab.rings.length, corners, slab.drains], [1, ['0,0', '0,3', '4,0', '4,3'], [[2, 1.5]]]);
    const whole = await step.plan(new TextEncoder().encode(PLAN));
    assert.ok(!whole.storeys[0].outlines.some((o) => o.drains), 'a level floor has none');
  });

  test('storey plan: a dimension of the model (IfcAnnotation DIMENSION) is read in the storey\'s plane and drawn with its lengths (F623 a)', async (assert) => {
    const text = PLAN.replace("(#30,#40,#60,#100),#20);", "(#30,#40,#60,#100,#120),#20);\n#120=IFCANNOTATION('" + guid(120) + "',$,'Mått',$,'DIMENSION',#121,#122);\n#121=IFCLOCALPLACEMENT(#21,#123);\n#123=IFCAXIS2PLACEMENT3D(#124,$,$);\n#124=IFCCARTESIANPOINT((1000.,0.,0.));\n"
      + "#122=IFCPRODUCTDEFINITIONSHAPE($,$,(#125));\n#125=IFCSHAPEREPRESENTATION(#9,'Annotation','Annotation2D',(#126));\n#126=IFCGEOMETRICCURVESET((#127));\n#127=IFCINDEXEDPOLYCURVE(#128,$,$);\n#128=IFCCARTESIANPOINTLIST2D(((0.,0.),(3000.,0.),(3000.,2000.)),$);");
    const plan = await step.plan(new TextEncoder().encode(text));
    const s = plan.storeys[0];
    assert.deepEqual(s.dimensions, [{ id: 120, name: 'Mått', pts: [[1, 0], [4, 0], [4, 2]], world: [[1, 3, 3], [1, 6, 3], [-1, 6, 3]] }], 'its polyline from its placement, in metres, in the storey\'s plane and in the model');
    assert.deepEqual(s.unread, {}, 'nothing left unread');
    const other = await step.plan(new TextEncoder().encode(text.replace("'Mått',$,'DIMENSION'", "'Text',$,$")));
    assert.deepEqual(other.storeys[0].dimensions, [], 'another annotation is not a dimension');
    // The plot's boundary is the site's, in the model's coordinates, and lies in the plan as a line to click.
    const plotted = await step.plan(new TextEncoder().encode(text.replace("'Mått',$,'DIMENSION'", "'Gräns',$,'PROPERTYLINE'")));
    assert.deepEqual([plotted.plot, plotted.storeys[0].dimensions], [[{ id: 120, name: 'Gräns', kind: 'boundary', world: [[1, 3, 3], [1, 6, 3], [-1, 6, 3]] }], []]); assert.equal(plan.plot, undefined, 'a dimension is none');
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const v = await olStorey.create(el, s, {});
    try {
      assert.equal(v.dimensionsShown(), 1, 'drawn');
      const lay = v.map.getLayers().getArray().find((/** @type {any} */ l) => l.getSource && l.getSource().getFeatures && l.getSource().getFeatures().some((/** @type {any} */ f) => f.get('dmDimension'))); const drawn = lay.getStyleFunction()(lay.getSource().getFeatures()[0], 0.01).map((/** @type {any} */ st) => st.getGeometry()).filter((/** @type {any} */ g) => g && g.getType() === 'MultiLineString');
      assert.equal(drawn[0].getCoordinates().length, 3, 'a stroke across the line at each of its points (G393)');
      const { witness, sidesOf } = D.require('viz/plan-marks'); const shared = (/** @type {number[][]} */ ring) => sidesOf([ring]).find((/** @type {number[][]} */ x) => x.flat().every((v) => v === 0 || v === 2)); assert.deepEqual([shared([[0, 0], [4, 0], [2, 2]]), shared([[2, 2], [0, 4], [0, 0]])], [[[0, 0], [2, 2]], [[0, 0], [2, 2]]], 'a hip two faces share is dashed alike in both (G411)');
      const wall = [[0, 0], [8, 0], [8, 0.3], [0, 0.3]];
      assert.deepEqual(witness([[0, -1], [3, -1], [8, -1]], [wall]), [[[0, -1], [0, 0]], [[3, -1], [3, 0]], [[8, -1], [8, 0]]], 'lines to the wall\'s near face');
      assert.deepEqual([witness([[0, 1], [8, 1]], [wall])[0][1], witness([[0, -5], [8, -5]], [wall]), witness([[0, -1], [9, -1]], [wall])], [[0, 0.3], [], []], 'from the other side; and none too far from it or past its end');
      const lined = document.createElement('div'); lined.style.cssText = el.style.cssText; document.body.appendChild(lined);
      const w = await olStorey.create(lined, Object.assign({}, s, { dimensions: [], plot: [{ id: 120, kind: 'boundary', pts: [[1, 0], [4, 0], [4, 2]] }] }), {});
      try { w.map.renderSync(); const [px, py] = w.map.getPixelFromCoordinate([4, 1]); assert.deepEqual([w.pickAt(px, py), w.typeOf(120)], [120, 'IfcAnnotation'], 'the boundary taken by a click'); } finally { w.destroy(); lined.remove(); }
      // P-477: a click on its line takes it, before the slab under it, and a tool that asks for a wall does not.
      const at = v.pixelOf([4, 1]);
      assert.equal(v.pickAt(at[0], at[1]), 120, 'taken by its line'); assert.equal(v.typeOf(120), 'IfcAnnotation');
      assert.ok(v.pickAt(at[0], at[1], (type) => /^IfcWall/.test(type)) !== 120, 'no wall');
    } finally { v.destroy(); el.remove(); }
  });

  test('storey plan: an existing building beside the storey is drawn by its footprint, chosen as itself, and in view when everything is asked for (P-1518)', async (assert) => {
    const f = D.require('tests/fixtures/small-ifc').start(); f.contain(f.storeys[0], [f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place()},#${f.box(4, 0.3, 2.6)},$,$)`)]);
    const shed = f.add(`IFCBUILDING('${f.G()}',$,'Bod',$,$,#${f.place(20, 10)},$,$,.ELEMENT.,$,$,$)`); f.aggregate(f.site, [shed]);
    const proxy = (name, x, y) => f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'${name}',$,$,#${f.place(x, y)},#${f.box(3, 2, 2.5)},$,$)`);
    const id = proxy('Bod', 20, 10); f.contain(shed, [id]);
    // In the site itself, without a name (G321).
    const loose = f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,$,$,$,#${f.place(20, 20)},#${f.box(3, 2, 2.5)},$,$)`); f.contain(f.site, [loose]);
    // On the storey itself, beside its wall: the view starts with what the storey holds.
    f.contain(f.storeys[0], [proxy('Stenen', 1, 3)]);
    const plan = await D.require('data/ifc-step').plan(new TextEncoder().encode(f.text()));
    assert.deepEqual(plan.plot.map((x) => [x.id, x.name, x.kind, x.world.length]), [[id, 'Bod', 'building', 5], [loose, '', 'building', 5]], 'the volume named as its building and the one in the site, and no other');
    const xs = plan.plot[0].world.map((p) => p[0]); const ys = plan.plot[0].world.map((p) => p[1]);
    assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [18.5, 21.5, 9, 11], 'where it stands');
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const v = await D.require('viz/ol-storey').create(el, Object.assign({}, plan.storeys[0], { plot: plan.plot.map((x) => ({ id: x.id, name: x.name, kind: x.kind, pts: x.world.map((p) => p.slice(0, 2)) })) }), {});
    try {
      v.map.renderSync(); assert.ok(v.map.getPixelFromCoordinate([21.5, 10])[0] > 600, 'the storey alone to start with');
      v.fit(undefined, true); v.map.renderSync(); const [x, y] = v.map.getPixelFromCoordinate([21.5, 10]);
      assert.ok(x < 600 && x > 0, 'in view'); assert.deepEqual([v.pickAt(x, y), v.typeOf(id)], [id, 'IfcBuildingElementProxy'], 'taken by its line');
      const [ix, iy] = v.map.getPixelFromCoordinate([20, 10]); assert.equal(v.pickAt(ix, iy), id, 'and inside it');
      el.style.width = '450px'; v.map.updateSize(); await new Promise((resolve) => setTimeout(resolve, 400)); v.map.renderSync();
      assert.ok(v.map.getPixelFromCoordinate([21.5, 10])[0] < 450, 'still in view when the plan becomes narrower');
    } finally { v.destroy(); el.remove(); }
    return 'ok';
  });

  test('storey plan: a wall whose body is a profile the core cannot change is marked fixed, a rectangle\'s and Bonsai\'s mitred one are not, and gets no handles (FU-3689, FU-3691)', async (assert) => {
    // V1 with the core's body (a rectangle), V2 with a profile of five corners, which no tool changes.
    const text = PLAN.replace("#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#35));", "#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#35,#200));\n#200=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#201));\n#201=IFCEXTRUDEDAREASOLID(#202,#10,#70,3000.);\n#202=IFCRECTANGLEPROFILEDEF(.AREA.,$,#203,4000.,200.);\n#203=IFCAXIS2PLACEMENT2D(#204,$);\n#204=IFCCARTESIANPOINT((2000.,0.));")
      .replace("#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#45));", "#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#45,#210));\n#210=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#211));\n#211=IFCEXTRUDEDAREASOLID(#212,#10,#70,3000.);\n#212=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#213);\n#213=IFCPOLYLINE((#214,#215,#218,#216,#217,#214));\n#218=IFCCARTESIANPOINT((3200.,0.));\n#214=IFCCARTESIANPOINT((-100.,-100.));\n#215=IFCCARTESIANPOINT((3100.,-100.));\n#216=IFCCARTESIANPOINT((2900.,100.));\n#217=IFCCARTESIANPOINT((100.,100.));");
    const plan = await step.plan(new TextEncoder().encode(text));
    const axis = (name) => plan.storeys[0].axes.find((a) => a.name === name);
    assert.deepEqual([!!axis('V1').fixed, !!axis('V2').fixed], [false, true], 'the rectangle\'s wall free, the five corners\' fixed');
    // Bonsai's mitred wall (four corners, faces along x), which the core squares first (1.41.0): not fixed.
    const mitred = await step.plan(new TextEncoder().encode(text.replace('#213=IFCPOLYLINE((#214,#215,#218,#216,#217,#214));', '#213=IFCPOLYLINE((#214,#215,#216,#217,#214));')));
    assert.equal(!!mitred.storeys[0].axes.find((a) => a.name === 'V2').fixed, false, 'Bonsai\'s mitred wall free');
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const v = await olStorey.create(el, plan.storeys[0], { onHandle: () => {} });
    try {
      v.select([axis('V1').id]);
      assert.equal(v.handlesShown().length, 2, 'the rectangle\'s wall: a handle at each end');
      v.select([axis('V2').id]);
      assert.deepEqual([v.handlesShown().length, v.fixedOf(axis('V2').id), v.fixedOf(axis('V1').id)], [0, true, false], 'the five corners\' wall: none, and fixedOf says why');
    } finally { v.destroy(); el.remove(); }
  });

  test('storey plan: a room Bonsai drew as a face set is drawn by its underside, of one face or several, and one whose underside is no single ring is counted unread (gap 52)', async (assert) => {
    // R1 as Bonsai draws a room: a prism of six faces, its underside at z 0 and its top at 2.5 m, in the slab's frame.
    const prism = "#84=IFCPRODUCTDEFINITIONSHAPE($,$,(#85));\n#85=IFCSHAPEREPRESENTATION(#9,'Body','Tessellation',(#86));\n"
      + '#86=IFCPOLYGONALFACESET(#87,$,(#120,#121,#122,#123,#124,#125),$);\n'
      + '#87=IFCCARTESIANPOINTLIST3D(((500.,0.,0.),(4500.,0.,0.),(4500.,3000.,0.),(500.,3000.,0.),(500.,0.,2500.),(4500.,0.,2500.),(4500.,3000.,2500.),(500.,3000.,2500.)),$);\n'
      + '#120=IFCINDEXEDPOLYGONALFACE((1,4,3,2));\n#121=IFCINDEXEDPOLYGONALFACE((5,6,7,8));\n#122=IFCINDEXEDPOLYGONALFACE((1,2,6,5));\n'
      + '#123=IFCINDEXEDPOLYGONALFACE((2,3,7,6));\n#124=IFCINDEXEDPOLYGONALFACE((3,4,8,7));\n#125=IFCINDEXEDPOLYGONALFACE((4,1,5,8));';
    const start = PLAN.indexOf('#84=IFCPRODUCTDEFINITIONSHAPE'); const end = PLAN.indexOf("#100=IFCGRID(");
    const text = PLAN.slice(0, start) + prism + '\n' + PLAN.slice(end);
    const s = (await step.plan(new TextEncoder().encode(text))).storeys[0];
    const room = s.outlines.find((o) => o.name === 'R1');
    assert.ok(room, 'the room is drawn');
    assert.deepEqual([room.from, room.rings[0]], ['body', [[0.5, 0], [0.5, 3], [4.5, 3], [4.5, 0], [0.5, 0]]], 'by its underside, in the storey\'s plane');
    // Its underside split in two triangles: their outer edges make the same ring.
    const split = text.replace('#86=IFCPOLYGONALFACESET(#87,$,(#120,#121,', '#86=IFCPOLYGONALFACESET(#87,$,(#126,#127,#121,').replace('#120=IFCINDEXEDPOLYGONALFACE((1,4,3,2));', '#126=IFCINDEXEDPOLYGONALFACE((1,4,3));\n#127=IFCINDEXEDPOLYGONALFACE((1,3,2));');
    const t = (await step.plan(new TextEncoder().encode(split))).storeys[0];
    const ring = t.outlines.find((o) => o.name === 'R1').rings[0];
    assert.deepEqual([ring.length, ring.slice(0, -1).map(String).sort()], [5, ['0.5,0', '0.5,3', '4.5,0', '4.5,3']], 'the two triangles\' outer edges');
    // Two separate squares underneath: no single ring, so it is counted, never guessed.
    const apart = split.replace('#127=IFCINDEXEDPOLYGONALFACE((1,3,2));', '#127=IFCINDEXEDPOLYGONALFACE((9,10,11));').replace('(500.,3000.,2500.)),$);', '(500.,3000.,2500.),(9000.,0.,0.),(9500.,0.,0.),(9500.,500.,0.)),$);');
    const u = (await step.plan(new TextEncoder().encode(apart))).storeys[0];
    assert.deepEqual([!!u.outlines.find((o) => o.name === 'R1'), u.unread.IfcSpace], [false, 1], 'unread');
  });

  test('storey plan: the grid lines are drawn under the elements, snapped to and measured from (phase 2 h)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const { i18n } = D.require('ui/base');
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [],
      grids: [{ id: 5, tag: 'A', pts: [[0, -1], [0, 10]] }, { id: 5, tag: 'B', pts: [[6, -1], [6, 10]] }, { id: 5, tag: '1', pts: [[-1, 0], [10, 0]] }] };
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, storey);
    try {
      const near = (q) => { const g = view.gridNear(view.toWorld(q)); return g ? [g.tag, Math.round(g.distance * 1000) / 1000] : null; };
      assert.deepEqual(near([1.2, 4]), ['A', 1.2], 'the nearest grid line and the distance at right angles to it');
      assert.deepEqual(near([5, 4]), ['B', 1]);
      const s = view.snapNear(view.toWorld([6.05, 0.04]), tools.REACH, null);
      assert.deepEqual([s.kind, s.from, view.toPlan(s.at).map((v) => Math.round(v * 1000) / 1000)], ['cross', 'grid', [6, 0]], 'where two grid lines cross, named a grid intersection');
      assert.equal(view.bubblesShown(), 6, 'each axis\'s tag in a bubble at both ends (PLAN 27 d)');
      // Nearer, with the lines' ends outside the view, each tag stands where its line leaves it, whole, also turned (P-869).
      const seen = () => view.gridTags().filter((x) => x.at); const inView = () => seen().every((x) => x.at[0] >= 10 && x.at[0] <= 590 && x.at[1] >= 10 && x.at[1] <= 390);
      const v = view.map.getView(); const [c0, r0] = [v.getCenter(), v.getResolution()];
      v.setCenter([5, 1]); v.setResolution(0.01); view.map.renderSync();
      const at = (tag) => seen().filter((x) => x.tag === tag).map((x) => x.at.map(Math.round)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      assert.deepEqual(at('B'), [[400, 14], [400, 386]], 'B at the upper and the lower edge'); assert.deepEqual([at('1').length, at('A').length], [2, 0], 'and none for a line outside the view');
      assert.ok(at('1').every((p) => p[1] === 300) && inView(), JSON.stringify(seen()));
      v.setRotation(0.4); view.map.renderSync(); assert.ok(seen().length === 4 && inView(), 'turned: ' + JSON.stringify(seen())); v.setRotation(0);
      v.setCenter(c0); v.setResolution(r0); view.map.renderSync();
      const g = view.gridAt(...view.pixelOf([0.02, 5]));
      assert.deepEqual(g && [g.id, g.tag, g.axes.map((a) => a.tag)], [5, 'A', ['A', 'B', '1']], 'Rutnät takes the grid whose line is clicked, with its axes');
      assert.equal(view.gridAt(...view.pixelOf([3, 5])), null, 'none away from its lines');
      const drafted = olStorey.draftOf({ tool: 'create_grid', ref: 'new-1', rectangular: { x_spacing: 6, x_count: 2, y_spacing: 5, y_count: 1 }, origin: [1, 2], rotation: 0 });
      assert.deepEqual([drafted.length, drafted[0].grid, drafted[0].line], [5, true, [[1, 2], [1, 7]]], 'a grid of the change set drafted by its axes');
      // A map layer's points (P-441) lie under the storey and are snapped to as ends.
      view.setUnderlay([{ kind: 'point', rings: [], at: [3, 5], label: 'Fixpunkt' }]);
      assert.deepEqual(view.underlaid(), { point: 1 });
      const mark = view.snapNear(view.toWorld([3.04, 5.03]), tools.REACH, null);
      assert.deepEqual([mark.kind, mark.from, view.toPlan(mark.at).map((v) => Math.round(v * 1000) / 1000)], ['end', 'underlay', [3, 5]], 'a point of a map layer is snapped to');
      view.setUnderlay([]);
      assert.equal(view.pickAt(...view.pixelOf([0, 5])), null, 'a grid line is no element');
      const bar = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}) });
      document.body.appendChild(bar.el);
      try {
        bar.use('measure');
        bar.tool.move(...view.pixelOf([1.2, 4]), {});
        assert.equal(bar.el.querySelector('[data-model-tools-measure]').textContent, t('model.edit.measure.grid', { tag: 'A', distance: i18n.formatNumber(1.2) }), 'Mät gives the point’s distance to the grid line');
        bar.tool.click(...view.pixelOf([1, 1]), {}); bar.tool.click(...view.pixelOf([4, 1]), {}); bar.tool.click(...view.pixelOf([4, 5]), {});
        bar.tool.move(...view.pixelOf([4, 5]), {});  // the pointer where it clicked last, as a person's is
        assert.deepEqual(view.sketchLabels(), ['3 m', '4 m', 'Σ 7 m'].map((x) => (x.startsWith('Σ') ? t('model.edit.measure.sum', { value: '7' }) : t('model.edit.measure.dim', { value: x.slice(0, 1) }))), 'the plan writes the stretches\' lengths and the sum');
      } finally { bar.destroy(); bar.el.remove(); }
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  /**
   * A radial grid (catalogue 1.43.0, as Revit writes one) at (1, 2) m on a storey, in millimetres: A a full IfcCircle of 4 m, B an
   * IfcTrimmedCurve of an IfcCircle of 8 m from b1 to b2 by parameter in the plane angle unit the units give (#7 degrees, #4
   * radians), run as sense says, its circle placed at position (#51 the grid's x, #54 turned 90°); 1 and 2 straight lines from the
   * centre along x and at 45°.
   */
  const radialPlan = (units, b1, b2, sense, position) => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('radial.ifc','2026-12-22T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + guid(1) + "',$,'Radial',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((' + units + '));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);',
    '#4=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);', '#5=IFCMEASUREWITHUNIT(IFCPLANEANGLEMEASURE(0.0174532925199433),#4);', '#6=IFCDIMENSIONALEXPONENTS(0,0,0,0,0,0,0);', "#7=IFCCONVERSIONBASEDUNIT(#6,.PLANEANGLEUNIT.,'DEGREE',#5);",
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));',
    "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT($,#10);',
    "#30=IFCGRID('" + guid(30) + "',$,'R',$,$,#31,$,(#40,#41),(#42,#43),$,.RADIAL.);", '#31=IFCLOCALPLACEMENT(#21,#32);', '#32=IFCAXIS2PLACEMENT3D(#33,$,$);', '#33=IFCCARTESIANPOINT((1000.,2000.,0.));',
    "#40=IFCGRIDAXIS('A',#50,.T.);", '#50=IFCCIRCLE(#51,4000.);', '#51=IFCAXIS2PLACEMENT2D(#11,$);',
    "#41=IFCGRIDAXIS('B',#52,.T.);", '#52=IFCTRIMMEDCURVE(#53,(IFCPARAMETERVALUE(' + b1 + ')),(IFCPARAMETERVALUE(' + b2 + ')),' + sense + ',.PARAMETER.);', '#53=IFCCIRCLE(' + (position || '#51') + ',8000.);',
    '#54=IFCAXIS2PLACEMENT2D(#11,#55);', '#55=IFCDIRECTION((0.,1.));',
    "#42=IFCGRIDAXIS('1',#56,.T.);", '#56=IFCPOLYLINE((#11,#57));', '#57=IFCCARTESIANPOINT((8000.,0.));',
    "#43=IFCGRIDAXIS('2',#58,.T.);", '#58=IFCPOLYLINE((#11,#59));', '#59=IFCCARTESIANPOINT((5656.854249,5656.854249));',
    "#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(90) + "',$,$,$,(#30),#20);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('storey plan: a radial grid\'s circle and arc are read along them in degrees and in radians, drawn with their tags, snapped to on the circle and drafted (catalogue 1.43.0)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const read = async (...args) => (await step.plan(new TextEncoder().encode(radialPlan(...args)))).storeys[0];
    const round = (p) => p.map((v) => Math.round(v * 1000) / 1000);
    const r45 = round([1 + 8 * Math.SQRT1_2, 2 + 8 * Math.SQRT1_2]);
    for (const [label, units, b2] of [['degrees', '#3,#7', '90.'], ['radians', '#3,#4', '1.5707963267949'], ['no plane angle unit, radians', '#3', '1.5707963267949']]) {
      const s = await read(units, '0.', b2, '.T.');
      const g = (tag) => s.grids.find((x) => x.tag === tag);
      assert.deepEqual(s.grids.map((x) => [x.tag, x.dir]), [['A', 'u'], ['B', 'u'], ['1', 'v'], ['2', 'v']], label + ': the axes by their tags');
      assert.deepEqual([g('A').pts.length, g('A').pts[0], g('A').pts[72]], [73, [5, 2], [5, 2]], label + ': the full circle every 5°, closed at its first point');
      assert.ok(g('A').pts.every((p) => Math.abs(Math.hypot(p[0] - 1, p[1] - 2) - 4) < 1e-5), label + ': every point on the circle');
      assert.deepEqual(g('A').arc, { center: [1, 2], own: [0, 0], radius: 4, start_angle: null, end_angle: null }, label + ': the circle about the grid\'s origin');
      assert.deepEqual([g('B').pts.length, g('B').pts[0], round(g('B').pts[9]), g('B').pts[18]], [19, [9, 2], r45, [1, 10]], label + ': the arc from 0° to 90°, a point every 5°');
      assert.deepEqual([g('B').arc.radius, g('B').arc.start_angle, g('B').arc.end_angle], [8, 0, 90], label + ': its radius and extent');
      assert.deepEqual(g('1').pts, [[1, 2], [9, 2]], label + ': a straight axis by its ends');
      assert.equal(g('1').arc, undefined);
    }
    const back = (await read('#3,#7', '90.', '0.', '.F.')).grids.find((x) => x.tag === 'B');
    assert.deepEqual([back.pts[0], back.pts[18], back.arc.start_angle, back.arc.end_angle], [[1, 10], [9, 2], 0, 90], 'SenseAgreement false: from 90° back to 0°, the same arc');
    const turned = (await read('#3,#7', '0.', '90.', '.T.', '#54')).grids.find((x) => x.tag === 'B');
    assert.deepEqual([turned.pts[0], turned.pts[18], turned.arc.start_angle, turned.arc.end_angle], [[1, 10], [-7, 2], 90, 180], 'a circle whose own x is turned 90°: its trims from there');

    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const storey = await read('#3,#7', '0.', '90.', '.T.');
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, storey);
    try {
      assert.equal(view.bubblesShown(), 7, 'A\'s tag once on its full circle, B\'s, 1\'s and 2\'s at both ends');
      const node = view.snapNear(view.toWorld([1 + 4 * Math.SQRT1_2 + 0.03, 2 + 4 * Math.SQRT1_2 + 0.02]), tools.REACH, null);
      assert.deepEqual([node.kind, node.from, round(view.toPlan(node.at))], ['cross', 'grid', round([1 + 4 * Math.SQRT1_2, 2 + 4 * Math.SQRT1_2])], 'where line 2 crosses circle A, on the circle itself');
      const only = { end: false, cross: false, mid: false, perp: false, ext: false };
      const on = view.snapNear(view.toWorld([1 + 4.05 * Math.cos(2), 2 + 4.05 * Math.sin(2)]), tools.REACH, null, only);
      const p = view.toPlan(on.at);
      assert.ok(on.kind === 'on' && Math.abs(Math.hypot(p[0] - 1, p[1] - 2) - 4) < 1e-6, 'a point on circle A lies on the circle, not on a chord: ' + JSON.stringify(p));
      const ends = view.snapNear(view.toWorld([1 + 8 * Math.cos(0.3), 2 + 8 * Math.sin(0.3)]), tools.REACH, null);
      assert.equal(ends.kind, 'on', 'the points the arc is sampled at are no ends');
      const near = view.gridNear(view.toWorld([1, 6.5]));
      assert.deepEqual([near.tag, Math.round(near.distance * 1000) / 1000], ['A', 0.5], 'the distance to a circle is across it');
      const g = view.gridAt(...view.pixelOf([1, 6]));
      assert.deepEqual(g && [g.tag, g.axes.map((a) => [a.tag, a.arc ? a.arc.radius : null])], ['A', [['A', 4], ['B', 8], ['1', null], ['2', null]]], 'Rutnät takes the grid by its circle, its circles with their radii');
      const drafted = olStorey.draftOf({ tool: 'create_grid', ref: 'new-1', rectangular: null, radial: { center: null, radii: [4, 8], angles: [0, 45, 90], start_angle: 0, end_angle: 90, inner: 1, outer: null }, u_axes: null, v_axes: null, origin: [1, 2], rotation: 90 });
      assert.deepEqual(drafted.map((x) => [x.line.length, x.line[0], x.line[x.line.length - 1], x.circle || null]),
        [[19, [1, 6], [-3, 2], [1, 2, 4]], [19, [1, 10], [-7, 2], [1, 2, 8]], [2, [1, 3], [1, 10], null], [2, [0.292893, 2.707107], [-4.656854, 7.656854], null], [2, [0, 2], [-7, 2], null]],
        'a radial grid of the change set drafted: its arcs sampled about the centre, turned 90°, its lines from inner to the outer circle');
      view.setDraft(drafted);
      // The draft's line 2, at 135°, crosses its arc A halfway along it.
      const drawnNode = view.snapNear(view.toWorld([1 - 4 * Math.SQRT1_2 + 0.03, 2 + 4 * Math.SQRT1_2 + 0.02]), tools.REACH, null);
      assert.deepEqual([drawnNode.kind, round(view.toPlan(drawnNode.at))], ['cross', round([1 - 4 * Math.SQRT1_2, 2 + 4 * Math.SQRT1_2])], 'the draft\'s arc crossed by its line, on the circle');
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: a still picture of the plan has its size and what is drawn in it, and outlives the plan', async (assert) => {
    const olStorey = D.require('viz/ol-storey');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await olStorey.create(el, { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 7, pts: [[0, 0], [4, 0]] }] }, {});
    try {
      const px = view.pixelOf([1, 0]); const c = view.still(); const ratio = window.devicePixelRatio || 1;
      assert.deepEqual([c.className, c.width, c.height], ['dm-model-still', Math.round(600 * ratio), Math.round(400 * ratio)], 'the plan\'s size');
      view.destroy();
      const near = (x, y) => c.getContext('2d').getImageData(Math.round(x * ratio) - 5, Math.round(y * ratio) - 5, 10, 10).data.some((v) => v > 0);
      assert.ok(near(px[0], px[1]), 'the wall in it after the plan is gone'); assert.ok(!near(px[0], px[1] - 80), 'and nothing beside it');
    } finally { el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: fitted, no corner of the drawing lies under the north arrow, in a wide plan, a tall one and a turned one', async (assert) => {
    const olStorey = D.require('viz/ol-storey');
    const box = (w, h) => ({ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [[[0, 0], [w, 0]], [[w, 0], [w, h]], [[w, h], [0, h]], [[0, h], [0, 0]]].map((pts, i) => ({ id: 7 + i, pts })) });
    const said = [];
    for (const [width, height, w, h, north, up] of /** @type {Array<[number, number, number, number, any, boolean]>} */ ([[720, 400, 60, 30, { turn: 0.3, tip: 'N' }, false], [360, 640, 30, 60, { turn: 0, tip: 'N' }, false], [720, 400, 60, 30, { turn: 0.5, tip: 'N' }, true], [720, 400, 60, 30, null, false]])) {
      const el = document.createElement('div'); el.className = 'dm-ol'; el.style.cssText = `position:fixed;left:0;top:0;z-index:99;width:${width}px;height:${height}px`; document.body.appendChild(el);
      const view = await olStorey.create(el, box(w, h), { north, northUp: up });
      try {
        const corners = [[0, 0], [w, 0], [w, h], [0, h]];
        const seen = () => corners.map((c) => { const [x, y] = view.pixelOf(c); assert.ok(x > 0 && y > 0 && x < width && y < height, `corner ${c} in the plan of ${width} × ${height}`); const b = el.querySelector('.dm-ol-north-wrap').getBoundingClientRect(); return !b.width || !(x >= b.left && y <= b.bottom); });
        assert.deepEqual(seen(), [true, true, true, true], `the corners can be clicked in ${width} × ${height}, turned ${up}`);
        view.fit(); assert.deepEqual(seen(), [true, true, true, true], 'and after Anpassa');
        const [a, b] = [view.pixelOf([0, 0]), view.pixelOf([w, 0])]; said.push(Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
      } finally { view.destroy(); el.remove(); }
    }
    assert.ok(said[3] >= said[0], 'without an arrow the plan has the whole room: ' + said.join(', '));
    return said.join(', ') + ' px wide';
  }, 30000);

  test('storey plan: another width of the view keeps the whole storey in it, but not one somebody has moved or draws in (P-1161)', async (assert) => {
    const el = document.createElement('div'); el.className = 'dm-ol'; el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 7, pts: [[0, 0], [40, 0]] }, { id: 8, pts: [[0, 0], [0, 10]] }] }, {});
    try {
      const look = view.map.getView(); const width = async (w) => { el.style.width = w + 'px'; view.map.updateSize(); await wait(400); };
      const whole = (w) => [[0, 0], [40, 0], [0, 10]].every((c) => { const [x, y] = view.pixelOf(c); return x > 0 && x < w && y > 0 && y < 600; });
      assert.ok(whole(900)); await width(460); assert.ok(whole(460), 'the whole storey in the narrow view');
      await width(900); const at = look.getResolution(); assert.ok(view.pixelOf([40, 0])[0] - view.pixelOf([0, 0])[0] > 700, 'and it takes the room again');
      const point = (/** @type {string} */ type) => el.dispatchEvent(new PointerEvent(type, { bubbles: type !== 'pointerleave', clientX: 100, clientY: 100 }));
      view.setTool({ click() {} }); point('pointermove'); await width(460); assert.equal(look.getResolution(), at, 'not under a pointer with a tool');
      await width(900); point('pointerleave'); await width(460); assert.ok(whole(460) && look.getResolution() !== at, 'with a tool in hand and the pointer elsewhere it is (P-2521)');
      await width(900); view.setSketch({ lines: [[[0, 0, 0], [3, 0, 0]]], handles: [[0, 0, 0]] }); await width(460); assert.equal(look.getResolution(), at, 'not when the tool has begun something');
      view.setSketch(null); view.setTool(null); await width(900);
      look.setResolution(at / 2); await width(460); assert.equal(look.getResolution(), at / 2, 'where the person zoomed');
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: a room\'s name is written beside a luminaire in the middle of the room, within the room (P-1559)', async (assert) => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const square = (x, y, r) => [[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]];
    const room = { id: 1, type: 'IfcSpace', name: '1', called: 'Kök', rings: [[[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]]] };
    const offsets = async (outlines, devices = [], labels = /** @type {any[]} */ ([]), figure = /** @type {number[]|null} */ (null)) => {
      const view = await D.require('viz/ol-storey').create(el, { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, axes: [], outlines, devices }, {});
      try {
        if (labels.length) view.setSketch({ labels });
        if (figure) { view.map.renderSync(); const [x, y] = view.pixelOf([5, 3]); view.setFigures([[x - figure[0], y - figure[1], x + figure[0], y + figure[1]]]); }
        const layer = view.map.getLayers().getArray().find((l) => l.getSource && l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('dmTexts')));
        const res = view.map.getView().getResolution(); const s = layer.getStyleFunction()(layer.getSource().getFeatures()[0], res).getText(); return [s.getOffsetX() * res, s.getOffsetY() * res];
      } finally { view.destroy(); }
    };
    try {
      assert.deepEqual(await offsets([room]), [0, 0], 'in the middle of an empty room');
      const [dx, dy] = await offsets([room, { id: 2, type: 'IfcLightFixture', name: 'L', rings: square(5, 3, 0.3) }]);
      assert.ok(dx === 0 && Math.abs(dy) > 0.3 && Math.abs(dy) < 3, `beside the luminaire, in the room: ${dx}, ${dy}`);
      const [sx, sy] = await offsets([room], [{ id: 2, type: 'IfcLightFixture', predefined: '', origin: [5, 3] }]);
      assert.ok(sx === 0 && Math.abs(sy) > 0.15 && Math.abs(sy) < 3, `beside a luminaire that is only a symbol (P-1752): ${sx}, ${sy}`);
      assert.deepEqual(await offsets([room, { id: 2, type: 'IfcSlab', name: 'G', rings: square(5, 3, 2) }]), [0, 0], 'the building itself moves no name');
      const [mx, my] = await offsets([room], [], [{ at: [5, 3, 0], text: '11 m' }]); assert.ok(Math.abs(mx) + Math.abs(my) > 0.1 && Math.abs(my) < 3, `beside a measure in the middle of the room (G387): ${mx}, ${my}`);
      assert.deepEqual(await offsets([room], [], [{ at: [5, 3, 0], text: '11 m', aside: true }]), [0, 0], 'the one at the pointer moves nothing');
      const [fx, fy] = await offsets([room], [], [], [20, 10]); assert.ok(Math.abs(fx) + Math.abs(fy) > 0.1 && Math.abs(fy) < 3, `beside a figure over the plan, as a marked wall's measures are: ${fx}, ${fy}`);
    } finally { el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: an empty storey is drawn with the storey below faintly under it, fitted to it and snapped to, and nothing of it is picked', async (assert) => {
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const empty = { name: 'Plan 2', elevation: 3, frame: { origin: [0, 0, 3], angle: 0 }, outlines: [], axes: [] };
    // The storey below has its own plane 10 m east: its wall from (0, 0) to (4, 0) lies at x 10..14 in the empty storey's plane.
    const lower = { name: 'Plan 1', elevation: 0, frame: { origin: [10, 0, 0], angle: 0 }, axes: [{ id: 7, pts: [[0, 0], [4, 0]] }], outlines: [] };
    const move = (p) => olStorey.toPlan(olStorey.frameOf(empty), olStorey.toWorld(olStorey.frameOf(lower), p));
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, empty, { below: { axes: lower.axes.map((a) => ({ pts: a.pts.map(move) })) } });
    try {
      assert.equal(view.belowShown(), 1, 'the storey below drawn');
      const c = view.getCenter();
      assert.ok(Math.abs(c[0] - 12) < 0.5 && Math.abs(c[1]) < 0.5, 'fitted to it: ' + c.map((v) => v.toFixed(2)).join(', '));
      const sn = view.snapNear(view.toWorld([14.04, 0.03]), tools.REACH, null);
      assert.deepEqual(sn && view.toPlan(sn.at).map((v) => Math.round(v * 1000) / 1000), [14, 0], 'its end snapped to');
      assert.equal(view.pickAt(...view.pixelOf([12, 0])), null, 'nothing of it is an element here');
      // Another storey chosen to show pale (P-985) takes its place, and none takes it away.
      view.setPale({ axes: [], outlines: [{ rings: [[[0, 0], [4, 0], [4, 0.2], [0, 0]]] }, { rings: [[[0, 3], [4, 3], [4, 3.2], [0, 3]]] }] }); assert.equal(view.belowShown(), 2);
      view.setPale(null); assert.equal(view.belowShown(), 0);
      // The line of a tool takes 28 pixels of the height: the drawing stays where it is on the screen (P-992); any other new size keeps the middle.
      const at = () => view.pixelOf([12, 0]).map(Math.round); const stood = at(); const high = (px) => { el.style.height = px + 'px'; };
      view.holdStill(() => high(372)); view.map.renderSync(); assert.deepEqual(at(), stood);
      view.holdStill(() => high(400)); view.map.renderSync(); assert.deepEqual(at(), stood);
      const middle = String(view.map.getView().getCenter()); high(360); view.map.updateSize(); view.map.renderSync(); assert.equal(String(view.map.getView().getCenter()), middle);
      // A road past the house is drawn under it, but the empty storey is fitted to the storey below (P-2612).
      const road = { rings: [[[-900, 20], [900, 20], [900, 28], [-900, 20]]], far: true }; const reach = () => { const e = view.map.getView().calculateExtent(view.map.getSize()); return e[2] - e[0]; };
      view.setPale({ outlines: [{ rings: [[[0, 0], [8, 0], [8, 6], [0, 0]]] }, road] }); assert.equal(view.belowShown(), 2); view.fit(); assert.ok(reach() < 200, String(reach()));
      view.setPale({ outlines: [road] }); view.fit(); assert.ok(reach() >= 1800, String(reach())); view.setPale(null);
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: an empty storey stands still on the screen when the text beside it goes or grows, and is still fitted to its first standing lines', async (assert) => {
    const olStorey = D.require('viz/ol-storey');
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;display:flex;flex-direction:column';
    const bar = (px) => { const d = document.createElement('div'); d.style.cssText = `flex:none;height:${px}px`; return d; };
    const over = bar(30); const el = document.createElement('div'); el.style.cssText = 'flex:1;min-height:0'; const under = bar(47);
    box.append(over, el, under); document.body.appendChild(box);
    const view = await olStorey.create(el, { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] });
    try {
      const spot = (q) => { view.map.renderSync(); const p = view.pixelOf(q); const r = el.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]]; };
      const still = (what, change) => {
        const was = [[0, 0], [5, 0], [2, 3]].map(spot); view.holdStill(change); const now = [[0, 0], [5, 0], [2, 3]].map(spot);
        now.forEach((p, i) => assert.ok(Math.hypot(p[0] - was[i][0], p[1] - was[i][1]) < 0.6, `${what}: ${was[i]} became ${p}`));
      };
      still('the text under the plan goes', () => { under.style.display = 'none'; });
      still('it comes back on two rows', () => { under.style.cssText = 'flex:none;height:81px'; });
      still('the line over the plan goes', () => { over.style.display = 'none'; });
      still('the plan grows narrower', () => { box.style.width = '540px'; });
      // The view is still nobody's own: a road's standing lines are fitted to, wherever the text has moved the middle.
      view.setSketch({ lines: [[[100, 50], [180, 50], [180, 90]]], handles: [] });
      const size = view.map.getSize();
      for (const q of [[100, 50], [180, 90]]) { view.map.renderSync(); const p = view.pixelOf(q); assert.ok(p[0] > 0 && p[1] > 0 && p[0] < size[0] && p[1] < size[1], `${q} is in the view: ${p}`); }
      view.map.getView().setRotation(0.7);
      still('turned, under the plan', () => { under.style.display = 'none'; });
      still('turned, over the plan', () => { over.style.display = ''; });
    } finally { view.destroy(); box.remove(); }
  }, 30000);

  test('storey plan: the lines a tool shows on an empty storey stay whole in the view when the tool\'s rows and the sheet come right after them, until somebody moves the plan or draws in it (P-2521)', async (assert) => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:700px'; document.body.appendChild(el);
    const nothing = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] }; const road = { lines: [[[0, 0, 0], [40, 0, 0], [78, 30, 0]]], handles: [] };
    const view = await D.require('viz/ol-storey').create(el, nothing);
    try {
      const look = view.map.getView(); const size = async (/** @type {number} */ w, /** @type {number} */ h) => { el.style.width = w + 'px'; el.style.height = h + 'px'; await new Promise((r) => setTimeout(r, 400)); };
      const whole = () => { const [w, h] = view.map.getSize(); return [[0, 0], [40, 0], [78, 30]].every((c) => { const [x, y] = view.pixelOf(c); return x > 0 && x < w && y > 0 && y < h; }); };
      view.setTool({ click() {} }); view.setSketch(road); assert.ok(whole(), 'fitted to them when they come');
      await size(900, 260); assert.ok(whole(), 'the sheet opens over more than half the height'); await size(420, 260); assert.ok(whole(), 'and the plan grows narrow');
      view.holdStill(() => { el.style.height = '200px'; }); await size(420, 200); assert.ok(whole(), 'a row of the tool');
      // Under a pointer that draws nothing moves.
      const at = look.getResolution(); el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 90, clientY: 90 })); await size(300, 150); assert.equal(look.getResolution(), at, 'the pointer is over the plan');
      el.dispatchEvent(new PointerEvent('pointerleave')); await size(320, 160); assert.ok(whole(), 'it has left');
      look.setResolution(0.5); await size(500, 400); assert.equal(look.getResolution(), 0.5, 'where the person zoomed');
      // The next drawing of the storey, as the view was left, before its lines come: nobody has moved it.
      const other = document.createElement('div'); other.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:300px'; document.body.appendChild(other);
      const next = await D.require('viz/ol-storey').create(other, nothing);
      try { next.standAs(null, { center: [0, 0], resolution: 0.05, height: 400 }, true); next.setTool({ click() {} }); next.setSketch(road); const [x, y] = next.pixelOf([78, 30]); assert.ok(x > 0 && x < 500 && y > 0 && y < 300, `in the next one: ${x}, ${y}`); } finally { next.destroy(); other.remove(); }
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: the part a view was left with is there again however the rows about it come back, until a pointer is over it (P-1898)', async (assert) => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:231px'; document.body.appendChild(el);
    const wall = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, pts: [[0, 0], [8, 0]] }, { id: 2, pts: [[8, 0], [8, 6]] }] };
    const view = await D.require('viz/ol-storey').create(el, wall);
    try {
      const frames = () => new Promise((r) => setTimeout(r, 80)); await frames(); const at = () => [...view.map.getView().getCenter(), view.map.getView().getResolution()].map((v) => Math.round(v * 1e6) / 1e6);
      const left = { center: [2, 2.04], resolution: 0.016, height: 300 }; const high = (/** @type {number} */ px) => { el.style.height = px + 'px'; };
      view.standAs(null, left, true); assert.ok(view.whole(), 'the whole was in view, so a new width fits it anew');
      view.standAs(null, left); assert.deepEqual(at(), [2, 2.592, 0.016], 'the top edge as it was, in a plan 69 px lower');
      high(300); await frames(); assert.deepEqual(at(), [2, 2.04, 0.016], 'more than a quarter of the height at once'); high(420); await frames(); view.holdStill(() => high(328)); high(300); await frames(); assert.deepEqual(at(), [2, 2.04, 0.016], 'through a tool\'s line and back');
      view.map.getView().setCenter([3, 3]); high(280); await frames(); assert.deepEqual(at(), [3, 2.84 + 0.32, 0.016].map((v) => Math.round(v * 1e6) / 1e6), 'moved by something else: held as a row about it is');
      view.standAs(null, left); el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 100 })); const seen = at(); high(150); await frames(); assert.deepEqual(at(), seen, 'a pointer has been over it: a dock keeps the middle');
      // Rows that come one by one, late, with the storey drawn anew or out of sight between them (P-2094): each drawing hands on what the view was left with.
      high(231); await frames(); view.standAs(null, left); assert.deepEqual(at(), [2, 2.592, 0.016]);
      high(300); const on = view.left(); assert.deepEqual([on.center, on.height, on.own], [[2, 2.04], 300, true], 'taken in the same turn as a row went, before the view has heard of it');
      high(180); await frames(); view.standAs(null, on); high(240); await frames(); high(300); await frames(); assert.deepEqual(at(), [2, 2.04, 0.016], 'in the next drawing, a row at a time');
      high(231); await frames(); el.style.display = 'none'; await frames(); el.style.display = ''; high(300); await frames(); assert.deepEqual(at(), [2, 2.04, 0.016], 'out of sight meanwhile');
      el.style.display = 'none'; view.standAs(null, left); el.style.display = ''; high(231); await frames(); assert.deepEqual(at(), [2, 2.592, 0.016], 'given while it was out of sight');
      high(300); await frames(); el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 100 })); high(270); const own = view.left(); assert.deepEqual([own.center.map((v) => Math.round(v * 1e6) / 1e6), own.height, own.own], [[2, 2.28], 270, false], 'the person\'s own part, with the height it is reckoned for');
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: a row that comes, grows or goes over or under the plan by itself leaves it where it is, a panel or a whole dock does not (P-1234)', async (assert) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px;display:flex;flex-direction:column';
    const el = document.createElement('div'); el.style.cssText = 'flex:1;min-height:0'; box.append(el); document.body.appendChild(box);
    const row = (px) => { const d = document.createElement('div'); d.style.cssText = `flex:none;height:${px}px`; return d; };
    const wall = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, pts: [[0, 0], [8, 0]] }, { id: 2, pts: [[8, 0], [8, 6]] }] };
    const view = await D.require('viz/ol-storey').create(el, wall);
    try {
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))); await frames(); // Sizes are told between two drawings, which a busy computer can put off for longer than 80 ms.
      const spot = () => { view.map.renderSync(); const p = view.pixelOf([8, 0]); const r = el.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]]; };
      // Rows that come while the plan opens, before the pointer has been over it: the whole storey is fitted into what they leave.
      const opening = row(90); const whole = () => String([view.map.getView().getCenter(), view.map.getView().getResolution()]); box.append(opening); await frames();
      const fitted = whole(); view.fit(); assert.equal(whole(), fitted, 'the whole storey in the room that is left'); opening.remove(); await frames();
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 250 }));
      const first = spot(); const still = (what) => { const now = spot(); assert.ok(Math.hypot(now[0] - first[0], now[1] - first[1]) < 0.6, `${what}: ${first} became ${now}`); };
      const over = row(22); const under = row(22);
      box.prepend(over); await frames(); still('a row over it'); box.append(under); await frames(); still('and one under it');
      under.style.height = '44px'; await frames(); still('grown'); over.remove(); await frames(); still('the one over it gone'); under.remove(); await frames(); still('and the other');
      // One of its own and one that the view is told of, in the same turn.
      box.append(under); view.holdStill(() => box.prepend(over)); await frames(); still('both at once'); under.remove(); over.remove(); await frames(); still('and away');
      // Half the height taken is a dock, which the person opened: the middle stays the middle.
      const dock = row(220); const centre = String(view.map.getView().getCenter()); box.append(dock); await frames(); assert.equal(String(view.map.getView().getCenter()), centre); dock.remove(); await frames(); still('the dock closed');
      box.style.width = '450px'; await frames(); assert.equal(String(view.map.getView().getCenter()), centre, 'nor a panel beside it');
      // A low plan: two rows that go together and come back one by one leave the drawing where it was (P-2175).
      box.style.height = '210px'; await frames(); const low = spot(); const stood = (what) => { const now = spot(); assert.ok(Math.hypot(now[0] - low[0], now[1] - low[1]) < 0.6, `${what}: ${low} became ${now}`); };
      over.style.height = '30px'; under.style.height = '35px'; box.append(over, under); await frames(); stood('two rows at once'); over.remove(); await frames(); stood('the one gone'); under.remove(); await frames(); stood('and the other');
    } finally { view.destroy(); box.remove(); }
  }, 30000);

  test('storey plan: a click that comes in the same turn as a row over or under the plan is where the person pressed, not half the row beside it', async (assert) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px;display:flex;flex-direction:column';
    const el = document.createElement('div'); el.style.cssText = 'flex:1;min-height:0'; box.append(el); document.body.appendChild(box);
    const wall = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, pts: [[0, 0], [8, 0]] }, { id: 2, pts: [[8, 0], [8, 6]] }] };
    const view = await D.require('viz/ol-storey').create(el, wall);
    try {
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))); await frames();
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 250 })); let got = /** @type {number[]|null} */ (null);
      view.setTool({ click: (/** @type {number} */ x, /** @type {number} */ y) => { got = view.map.getCoordinateFromPixel([x, y]); }, move() {}, leave() {} });
      const press = () => { const r = el.getBoundingClientRect(); got = null; view.map.dispatchEvent({ type: 'click', pixel: [200 - r.left, 180 - r.top], originalEvent: new MouseEvent('click', { clientX: 200, clientY: 180 }), stopPropagation() {}, preventDefault() {} }); return (got || []).map((v) => Math.round(v * 1e3) / 1e3); };
      const row = document.createElement('div'); row.style.cssText = 'flex:none;height:45px'; const first = press(); assert.equal(first.length, 2, 'the tool got the click');
      for (const [what, change] of /** @type {Array<[string, () => void]>} */ ([['a row under', () => box.append(row)], ['gone', () => row.remove()], ['a row over', () => box.prepend(row)], ['gone again', () => row.remove()]])) { change(); assert.deepEqual(press(), first, what); await frames(); assert.deepEqual(press(), first, what + ', drawn'); }
      // A tool that asks where a point is draws the plan at once, before the browser has told of the row.
      const spot = () => { const p = /** @type {number[]} */ (view.pixelOf([8, 0])); const r = el.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]].map(Math.round); };
      const stood = spot(); box.append(row); assert.deepEqual(spot(), stood, 'asked for in the same turn'); assert.deepEqual(press(), first, 'and pressed then'); await frames(); assert.deepEqual(spot(), stood, 'and drawn');
    } finally { view.destroy(); box.remove(); }
  }, 30000);

  test('storey plan: the window made narrow and then wide again leaves the part in view where it was, and what the person moved meanwhile as it was moved (P-3309)', async (assert) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px;display:flex;flex-direction:column';
    const el = document.createElement('div'); el.style.cssText = 'flex:1;min-height:0'; const rows = document.createElement('div'); rows.style.cssText = 'flex:none;height:30px'; box.append(rows, el); document.body.appendChild(box);
    const wall = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, pts: [[0, 0], [8, 0]] }, { id: 2, pts: [[8, 0], [8, 6]] }] };
    const view = await D.require('viz/ol-storey').create(el, wall); const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    try {
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))); await frames();
      const look = view.map.getView(); const at = () => [...look.getCenter(), look.getResolution()].map((v) => Math.round(v * 1e6) / 1e6);
      /** The window in another width: the plan gets its width in the same turn, and the rows over it `late` or at once. */
      const wide = async (/** @type {number} */ page, /** @type {number} */ high, late = false) => { Object.defineProperty(window, 'innerWidth', { configurable: true, value: page }); box.style.width = page / 2 + 'px'; if (late) await frames(); rows.style.height = high + 'px'; await frames(); };
      el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 250 })); look.setResolution(look.getResolution() / 1.7); look.setCenter([5, 2.5]); await wide(1200, 31); await wide(1200, 30);
      const first = at(); await wide(700, 90, true); await wide(1200, 30); assert.deepEqual(at(), first, 'the rows came late and went with the width');
      await wide(700, 90); await wide(1200, 30, true); assert.deepEqual(at(), first, 'and the other way about');
      await wide(900, 60, true); await wide(700, 90, true); await wide(900, 60); await wide(1200, 30); assert.deepEqual(at(), first, 'in several steps');
      // Drawn anew in the narrow window, as when a step is approved or the theme is changed: the next drawing has the parts too.
      await wide(700, 90, true); const left = view.left(); const other = document.createElement('div'); other.style.cssText = el.style.cssText; el.replaceWith(other); const next = await D.require('viz/ol-storey').create(other, wall);
      try { const at2 = next.map.getView(); at2.setResolution(left.resolution); at2.setCenter(left.center); next.standAs(left.own ? null : left.at, left.own ? { center: left.center, resolution: left.resolution, height: left.height } : null, false, left.parts); await frames(); await wide(1200, 30);
        assert.deepEqual([...at2.getCenter(), at2.getResolution()].map((v) => Math.round(v * 1e6) / 1e6), first, 'in a drawing made in the narrow window'); } finally { next.destroy(); other.replaceWith(el); }
      await frames(); await wide(1200, 30); await wide(700, 90, true); look.setCenter([1, 1]); await wide(1200, 90); assert.deepEqual(at().slice(0, 2), [1, 1], 'moved in the narrow window: that middle is kept');
    } finally { if (real) Object.defineProperty(window, 'innerWidth', real); view.destroy(); box.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: a comparison colours the version\'s elements and draws in what the other added, which is not picked (Jämför versioner in 2D)', async (assert) => {
    const olStorey = D.require('viz/ol-storey');
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 },
      axes: [{ id: 1, pts: [[0, 0], [4, 0]] }, { id: 2, pts: [[0, 3], [4, 3]] }], outlines: [{ id: 3, type: 'IfcSlab', rings: [[[0, 0], [4, 0], [4, 3], [0, 3], [0, 0]]] }] };
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, storey, {});
    try {
      const got = view.setDiff({ colors: [{ color: '#c0392b', ids: [1] }, { color: '#8f5a0b', ids: [3, 99] }], added: [{ color: '#16703f', axes: [{ id: 9, pts: [[6, 0], [6, 3]] }] }] });
      assert.deepEqual(got, { colored: 2, added: 1 }, 'the wall and the slab coloured, a wall drawn in; an id not here colours nothing');
      assert.ok(el.hasAttribute('data-plan-diff'), 'marked on the view');
      const layer = view.map.getLayers().getArray().find((l) => l.getSource().getFeatures().some((ft) => ft.get('dmId') === 1 && ft.get('dmKind') === 'axis'));
      const wall = layer.getSource().getFeatures().find((ft) => ft.get('dmId') === 1);
      assert.equal(layer.getStyleFunction()(wall).getStroke().getColor(), '#c0392b', 'the removed wall red');
      const other = layer.getSource().getFeatures().find((ft) => ft.get('dmId') === 2);
      assert.ok(layer.getStyleFunction()(other).getStroke().getColor() !== '#c0392b', 'the other wall as it is');
      assert.equal(view.pickAt(...view.pixelOf([6, 1.5])), null, 'what was added is not an element here');
      assert.deepEqual(view.setDiff(null), { colored: 0, added: 0 });
      assert.ok(!el.hasAttribute('data-plan-diff'), 'cleared');
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('storey plan: the one wall chosen has a handle at each end, and a click on one hands that end to Ändpunkter (G7)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const plan = await step.plan(new TextEncoder().encode(PLAN));
    const storey = plan.storeys[0];
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const grabbed = [];
    const view = await olStorey.create(el, storey, { onHandle: (id, end) => grabbed.push([id, end]) });
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; } });
    try {
      view.select([30]);
      const shown = view.handlesShown();
      assert.deepEqual(shown.map((x) => [x.id, x.end]), [[30, 'start'], [30, 'end']], 'a handle at each end of the wall chosen');
      const end = shown[1].pixel;
      view.map.dispatchEvent({ type: 'click', pixel: [end[0] + 4, end[1] - 3], originalEvent: {} });
      assert.deepEqual(grabbed, [[30, 'end']], 'a click within ten pixels of a handle grabs it, not the selection');
      view.select([]);
      assert.equal(view.handlesShown().length, 0, 'nothing chosen, no handles');
      assert.ok(bar.grab(30, view.axisOf(30), 'end'), 'the tools take the end');
      assert.equal(bar.state.tool, 'ends');
      assert.ok(view.tool(), 'the plan gives its clicks to Ändpunkter');
      bar.tool.click(...view.pixelOf([6, 0]), {});
      const [name, args] = steps[steps.length - 1] || [];
      assert.equal(name, 'edit_element');
      assert.equal(args.id, 30);
      assert.ok(Array.isArray(args.end) && Math.abs(args.end[0] - 6) < 0.11, 'the end moved where the point was given: ' + JSON.stringify(args));
      assert.ok(!bar.grab(30, null, 'end') && !bar.grab(30, view.axisOf(30), 'middle'), 'no axis or no end: nothing grabbed');
      // Dragged with the mouse: pressed, the handle is grabbed and the map does not pan; let go, the end goes there (G7).
      const el2 = document.createElement('div');
      el2.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
      document.body.appendChild(el2);
      const dragView = await olStorey.create(el2, storey, { onHandle: (id, which) => { grabbed.push([id, which]); dragBar.grab(id, dragView.axisOf(id), which); } });
      const dragBar = tools.create({ handle: () => dragView, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; } });
      try {
        dragView.select([30]);
        const start = dragView.handlesShown()[0].pixel;
        const n = steps.length;
        const ev = (type, pixel) => dragView.map.dispatchEvent({ type, pixel, originalEvent: {} });
        assert.equal(ev('pointerdown', start), false, 'the press on a handle is kept from the map\'s panning');
        assert.deepEqual(grabbed[grabbed.length - 1], [30, 'start'], 'the press grabs the start');
        const to = dragView.pixelOf([-1, 0]);
        assert.equal(ev('pointerdrag', to), false, 'the drag does not pan');
        ev('pointerup', to);
        assert.equal(steps.length, n + 1, 'one step when let go');
        const [dragName, dragArgs] = steps[steps.length - 1];
        assert.ok(dragName === 'edit_element' && Math.abs(dragArgs.start[0] + 1) < 0.11, 'the start moved where the drag ended: ' + JSON.stringify(dragArgs));
        dragBar.use('');
        dragView.select([30]);
        const again = dragView.handlesShown()[1].pixel;
        ev('pointerdown', again); ev('pointerup', again); ev('click', again);
        assert.equal(steps.length, n + 1, 'a press let go where it was makes no step, and its click does not either');
        assert.ok(ev('pointerdown', dragView.pixelOf([2, 8])) !== false, 'a press away from the handles is the map\'s');
      } finally { dragBar.destroy(); dragView.destroy(); el2.remove(); }
      // A room is drawn by its edge: inside it the slab under it is picked, but Beklädnad's floor takes the room (K4).
      const inside = view.pixelOf([3, 2]);
      assert.equal(view.pickAt(...inside), 60, 'the slab is picked inside the room');
      assert.equal(view.spaceAt(...inside), 80, 'the room holds the point');
      assert.equal(view.spaceAt(...view.pixelOf([3, 8])), null, 'and no room outside it');
      bar.use('covering');
      bar.tool.click(...inside, {});
      assert.deepEqual(bar.state.group, [80], 'Beklädnad takes the room, not the slab');
    } finally { bar.destroy(); view.destroy(); el.remove(); }
  }, 30000);

  test('storey plan: Redigera form drags a slab\'s corners, makes a corner of a side\'s middle, takes one away, dims the rest and leaves with one edit_element step (F604 a)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const t = D.require('ui/i18n').t;
    const plan = await step.plan(new TextEncoder().encode(PLAN));
    const storey = plan.storeys[0];
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const edits = [];
    let bar = null;
    const view = await olStorey.create(el, storey, { onEdit: (id) => { edits.push(id); return true; } });
    const steps = [];
    bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; },
      chosen: () => ({ id: 60, type: view.typeOf(60), storey: 'Plan 1', axis: null, outline: view.outlineOf(60), whole: false }) });
    document.body.appendChild(bar.el);
    const ev = (type, pixel) => view.map.dispatchEvent({ type, pixel, originalEvent: {} });
    const key = (k, more = {}) => bar.tool.key(/** @type {any} */ (Object.assign({ key: k, preventDefault() {}, stopImmediatePropagation() {} }, more)));
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.15;
    const ring = () => bar.state.shape.ring;
    try {
      assert.equal(view.typeOf(60), 'IfcSlab', 'the plan knows the slab\'s class');
      // Entered by a double click or Enter on the slab chosen: the view hands it to its holder, and the map neither zooms nor keeps the key.
      view.select([60]);
      assert.equal(ev('dblclick', view.pixelOf([1, 1])), false, 'a double click on the slab chosen is its holder\'s');
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assert.deepEqual(edits, [60, 60], 'and so is Enter');
      assert.ok(ev('dblclick', view.pixelOf([8, 8])) !== false, 'a double click beside it is the map\'s');
      assert.ok(tools.ownTools({ type: 'IfcSlab', outline: view.outlineOf(60) })[0] === 'shape', 'Redigera form is the slab\'s first tool');
      // Entered: only the outline answers, the rest dimmed.
      assert.ok(bar.editShape(60), 'Redigera form starts');
      assert.equal(bar.state.tool, 'shape');
      assert.ok(view.tool() && el.hasAttribute('data-plan-dimmed'), 'the plan gives its presses to the outline and dims the rest');
      assert.deepEqual(Array.from(bar.el.querySelectorAll('[data-model-tools-own] [data-model-own-tool], [data-model-tools-own] [data-model-shape-remove], [data-model-tools-own] [data-model-shape-done]')).map((b) => b.getAttribute('data-model-own-tool') || (b.hasAttribute('data-model-shape-remove') ? 'remove' : 'done')), ['shape', 'remove', 'done'], 'the strip has only its own buttons');
      assert.ok(!bar.el.querySelector('[data-model-tools-group="build"]'), 'no Bygg meanwhile');
      assert.equal(bar.el.querySelector('[data-model-tools-hint]').textContent, t('model.edit.shape.step'));
      const corners = ring().length;
      assert.equal(corners, 4, 'the slab\'s four corners');
      const sketch = view.map.getLayers().item(3).getSource().getFeatures();
      assert.ok(sketch.length >= 1 + 4 + 4, 'the outline, its corners and the middles of its sides are drawn: ' + sketch.length);
      // A corner dragged: the press is the outline's, not the map's.
      const at = ring().findIndex((q) => near(q, [4, 3]));
      assert.ok(at >= 0, 'the corner at (4, 3)');
      assert.equal(ev('pointerdown', view.pixelOf([4, 3])), false, 'the press on a corner is kept from the map\'s panning');
      assert.equal(ev('pointerdrag', view.pixelOf([5, 3])), false, 'the drag does not pan');
      ev('pointerup', view.pixelOf([5, 3]));
      assert.ok(near(ring()[at], [5, 3]), 'the corner went where it was let go: ' + JSON.stringify(ring()));
      assert.equal(steps.length, 0, 'no step yet');
      // The middle of a side dragged becomes a corner; pressed and let go where it was, none.
      const a = ring()[0]; const b = ring()[1];
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ev('pointerdown', view.pixelOf(mid)); ev('pointerup', view.pixelOf(mid)); ev('click', view.pixelOf(mid));
      assert.equal(ring().length, 4, 'a middle pressed and let go adds no corner');
      const away = [mid[0] + (a[1] - b[1]) * 0.25, mid[1] + (b[0] - a[0]) * 0.25];
      ev('pointerdown', view.pixelOf(mid)); ev('pointerdrag', view.pixelOf(away)); ev('pointerup', view.pixelOf(away));
      assert.equal(ring().length, 5, 'dragged, it is a new corner');
      assert.ok(near(ring()[1], away), 'between the side\'s ends: ' + JSON.stringify(ring()));
      // A corner chosen goes with Delete; Ctrl+Z brings it back; three at least.
      const c = ring()[3];
      ev('pointerdown', view.pixelOf(c)); ev('pointerup', view.pixelOf(c)); ev('click', view.pixelOf(c));
      assert.equal(bar.state.shape.sel, 3, 'pressed, the corner is chosen');
      assert.ok(!bar.el.querySelector('[data-model-shape-remove]').hasAttribute('disabled'), 'Ta bort hörnet stands ready');
      key('Delete');
      assert.equal(ring().length, 4, 'Delete takes it away');
      key('z', { ctrlKey: true });
      assert.equal(ring().length, 5, 'Ctrl+Z brings it back');
      ev('pointerdown', view.pixelOf(c)); ev('pointerup', view.pixelOf(c)); ev('click', view.pixelOf(c));
      key('Delete');
      const shaped = ring().map((q) => q.slice());
      ev('click', view.pixelOf([8, 8]));
      assert.equal(bar.state.shape.sel, -1, 'a click beside the corners lets go of the one chosen');
      // Esc leaves: one edit_element step with the outline, the model as before, the slab still chosen.
      key('Escape');
      assert.equal(steps.length, 1, 'one step');
      const [name, args] = steps[0];
      assert.deepEqual([name, args.id], ['edit_element', 60]);
      assert.deepEqual(args.outline, shaped.map((q) => [Math.round(q[0] * 1e6) / 1e6, Math.round(q[1] * 1e6) / 1e6]), 'the outline as edited, in the storey\'s plane');
      assert.ok(!el.hasAttribute('data-plan-dimmed') && view.tool() === null && bar.state.tool === '', 'left: the plan as before, its clicks the selection\'s');
      // Left without a change: no step.
      bar.editShape(60);
      /** @type {HTMLElement} */ (bar.el.querySelector('[data-model-shape-done]')).click();
      assert.equal(steps.length, 1, 'Klar with nothing changed makes no step');
      // A wall's shape is not edited this way.
      assert.equal(bar.editShape(30), false, 'a wall: no');
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
  }, 30000);

  test('storey plan: Redigera form on a roof takes its outline as the core reads it, and a pitch per side where the corners are others (P-71)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools'); const t = D.require('ui/i18n').t;
    const storey = (await step.plan(new TextEncoder().encode(PLAN))).storeys[0];
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, storey, {});
    const ROOF = { kind: 'roof', shape: 'gable', pitch: 30, outline: [[0, 0], [6, 0], [6, 4], [0, 4]] };
    const steps = []; let reads = ROOF;
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; }, parameters: async () => reads, ops: () => [] });
    document.body.appendChild(bar.el);
    const key = (k) => bar.tool.key(/** @type {any} */ ({ key: k, preventDefault() {}, stopImmediatePropagation() {} }));
    const ev = (type, at) => view.map.dispatchEvent({ type, pixel: view.pixelOf(at), originalEvent: {} });
    const start = async () => { assert.ok(bar.editShape(990, { type: 'IfcRoof' })); await waitFor(() => bar.state.shape || (bar.state.error && bar.state.error !== t('model.edit.shape.reading')), 5000, 'the roof read'); };
    try {
      await start();
      assert.deepEqual(bar.state.shape.ring, ROOF.outline);
      ev('pointerdown', [6, 4]); ev('pointerdrag', [6, 3]); ev('pointerup', [6, 3]);
      key('Escape');
      assert.deepEqual([steps[0][0], steps[0][1].id, steps[0][1].outline.length, 'pitches' in steps[0][1]], ['edit_element', 990, 4, false], 'as many corners: the roof keeps its form');
      // A new corner on the long side at y 0: both halves keep its pitch, and the gables stay.
      await start();
      ev('pointerdown', [3, 0]); ev('pointerdrag', [3, 1]); ev('pointerup', [3, 1]);
      key('Escape');
      assert.deepEqual([steps[1][1].outline.length, steps[1][1].pitches], [5, [30, 30, null, 30, null]]);
      reads = Object.assign({}, ROOF, { shape: 'hip', pitch: null, pitches: [30, 40, 30, null] });
      await start();
      bar.state.shape.sel = 1; key('Delete');
      key('Escape');
      assert.deepEqual([steps[2][1].outline.length, steps[2][1].pitches], [3, [30, 30, null]], 'the side before goes on');
      reads = Object.assign({}, ROOF, { shape: null, outline: null });
      await start();
      assert.equal(bar.state.error, t('model.edit.shape.roof'));
      assert.ok(!bar.state.shape && steps.length === 3);
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
  }, 30000);

  test('storey plan: the modelling tools make walls in the plan through the 3D view\'s handle, snapping to the end of an axis', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const plan = await step.plan(new TextEncoder().encode(PLAN));
    const storey = plan.storeys[0];
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, storey);
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; } });
    try {
      const at = (q) => view.pixelOf(q);
      const wall = view.pickAt(...at([2.5, 0]));
      assert.equal(wall, 30, 'the wall under its axis is picked by its STEP id');
      const corner = view.cornerNear(30, view.toWorld([4.47, 0.03]), 0.25);
      assert.deepEqual(view.toPlan(corner).map((v) => Math.round(v * 1000) / 1000), [4.5, 0], 'the end of the axis is a corner');
      bar.use('wall');
      assert.ok(view.tool(), 'the plan gives its clicks to the tool');
      // Near the end of V1's axis: the click snaps to it, not to the grid; then a point on the grid.
      bar.tool.click(...at([4.46, 0.04]), {});
      bar.tool.click(...at([7.02, 0.03]), {});
      assert.equal(steps.length, 1, 'one wall from two clicks');
      const [name, args] = steps[0];
      assert.equal(name, 'create_wall');
      assert.equal(args.storey, 'Plan 1');
      assert.deepEqual([args.start, args.end], [[4.5, 0], [7, 0]], 'from the axis\'s end to the grid, in the storey\'s plane');
      bar.tool.move(...at([7, 2]), {});
      assert.ok(view.map.getLayers().item(3).getSource().getFeatures().length >= 2, 'the sketch is drawn in the plan');
      bar.use('wall');
      assert.equal(view.tool(), null, 'choosing the tool again gives the clicks back');
    } finally { bar.destroy(); view.destroy(); el.remove(); }
  }, 30000);

  test('storey plan: a point snaps to an end, a crossing, a middle, a foot and a line, in that order, and Shift keeps only the first three (phase 2 c)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    // Two axes on a storey at 2 m: A from (0, 0) to (4, 0), B across it from (3, -1) to (3, 1).
    const storey = { name: 'Plan 1', elevation: 2, frame: { origin: [0, 0, 2], angle: 0 }, outlines: [],
      axes: [{ id: 1, type: 'IfcWall', name: 'A', pts: [[0, 0], [4, 0]] }, { id: 2, type: 'IfcWall', name: 'B', pts: [[3, -1], [3, 1]] }] };
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, storey);
    try {
      const at = (q) => view.toWorld(q);
      const snapped = (q, from) => { const s = view.snapNear(at(q), tools.REACH, from ? at(from) : null); return s ? [s.kind, view.toPlan(s.at).map((v) => Math.round(v * 1000) / 1000)] : null; };
      assert.deepEqual(snapped([3.96, 0.05]), ['end', [4, 0]], 'the end of A');
      assert.deepEqual(snapped([3.05, 0.05]), ['cross', [3, 0]], 'where B crosses A, before B\'s middle at the same point');
      assert.deepEqual(snapped([1.95, 0.1]), ['mid', [2, 0]], 'the middle of A');
      assert.deepEqual(snapped([1.04, 0.1], [1, 2]), ['perp', [1, 0]], 'the foot of the perpendicular from the last point');
      assert.deepEqual(snapped([1.04, 0.1]), ['on', [1.04, 0]], 'without one, the nearest point on A');
      assert.equal(snapped([1, 1]), null, 'nothing within reach');
      // A wall of the change set drawn in JS (phase 2 b): its axis and its band, and its lines snap as the model's do.
      view.setDraft([{ pts: [[0, 1], [4, 1]], width: 0.2 }, { pts: [[1, 1], [1, 1]], width: 0.2 }]);
      assert.equal(view.drafted(), 1, 'one wall drafted, the one without a length left out');
      assert.deepEqual(snapped([2.02, 1.01]), ['mid', [2, 1]], 'the middle of the drafted wall');
      assert.equal(view.pickAt(...view.pixelOf([2, 1])), null, 'a drafted wall is not an element to choose');
      // A door or a window finds a wall's axis: the model's by its id, a drafted one by its step's ref (phase 2 e).
      assert.deepEqual(view.axisOf(2), [[3, -1], [3, 1]], 'B\'s axis');
      assert.equal(view.axisOf(9), null, 'no axis for an element not drawn');
      view.setDraft([{ pts: [[0, 1], [4, 1]], width: 0.2, ref: 'new-1' }, { outline: [[0, 2], [4, 2], [4, 3]], ref: 'new-2' }]);
      assert.deepEqual([view.drafted(), view.draftedSlabs()], [1, 1], 'a wall and a slab drafted');
      assert.deepEqual(view.draftAt(...view.pixelOf([2, 1.05])), { ref: 'new-1', pts: [[0, 1], [4, 1]] }, 'the drafted wall under the pointer, by its ref');
      assert.equal(view.draftAt(...view.pixelOf([3.5, 2.4])), null, 'a slab is no wall');
      assert.deepEqual([[2, 1.05], [2, 2], [2, -0.8]].map((p) => view.draftOn(...view.pixelOf(p))), [true, true, false], 'whether any step is drawn there');
      // Flytta and Kopiera take a door drafted in it first (P-2014), the other tools the wall.
      view.setDraft([{ pts: [[0, 1], [4, 1]], width: 0.2, ref: 'new-1' }, { hole: [[1, 0.9], [2, 0.9], [2, 1.1], [1, 1.1]], lines: [], cut: true, ref: 'new-3' }]);
      assert.deepEqual([[1.5, true], [1.5, false], [3, true]].map(([x, holes]) => view.draftAt(...view.pixelOf([x, 1.05]), holes).ref), ['new-3', 'new-1', 'new-1']);
      view.setDraft([]);
      assert.equal(view.drafted(), 0);
      // Beams, studs, columns and rooms of the change set (draftOf): a lying element as its band, a standing one as its profile at its
      // point, a room as its point with its number or name; an element that is part of a whole is left out.
      const el1 = (at, rotation, sh) => ({ tool: 'create_element', ifc_class: 'IfcBeam', at, rotation, z: 0, shape: Object.assign({ x: null, y: null, radius: null, outline: null, depth: 3, along: 'z' }, sh) });
      const beam = el1([0, 4], 0, { profile: 'rectangle', x: 0.2, y: 0.3, depth: 4, along: 'x' });
      assert.deepEqual(olStorey.draftOf(Object.assign({ ref: 'new-3' }, beam)), [{ part: [[0, 3.9], [4, 3.9], [4, 4.1], [0, 4.1]], ref: 'new-3' }], 'a beam as its band along its rotation');
      const column = el1([6, 0], 90, { profile: 'i', x: 0.2, y: 0.2, wall: 0.01, flange: 0.02 });
      const outline = olStorey.partOutline(column);
      assert.deepEqual([outline.length, outline[0]], [12, [6.1, -0.1]], 'an I column as its section, turned');
      assert.equal(olStorey.partOutline(el1([8, 0], 0, { profile: 'circle', radius: 0.15 })).length, 24, 'a round column as a circle');
      assert.deepEqual(olStorey.partOutline(el1([8, 2], 0, { profile: 'type' })), [[7.95, 1.95], [8.05, 1.95], [8.05, 2.05], [7.95, 2.05]], 'a type\'s profile as a small square');
      assert.deepEqual(olStorey.draftOf(Object.assign({ part_of: 'new-1' }, beam)), [], 'a part of a whole is left out');
      // A roof by its outline, a straight stair as its flight's band from at to its end, and a railing as a band per run (B2); a
      // turning stair and a railing along a stair wait for the preview.
      assert.deepEqual(olStorey.draftOf({ tool: 'create_roof', ref: 'new-11', shape: 'gable', outline: [[0, 0], [4, 0], [4, 3]] }), [{ outline: [[0, 0], [4, 0], [4, 3]], ref: 'new-11', over: true }], 'a roof as its outline, dashed over the plan');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-12', ifc_class: 'IfcStair', at: [0, 0], shape: null, stair: { width: 1, end: [0, 4] } }), [{ part: [[-0.5, 0], [-0.5, 4], [0.5, 4], [0.5, 0]], ref: 'new-12' }], 'a straight stair as its band');
      const spiral = olStorey.draftOf({ tool: 'create_element', ref: 'new-14', ifc_class: 'IfcStair', at: [2, 3], shape: null, stair: { width: 1, turn: 'left', end: null, spiral: { inner_radius: 0.15 } } });
      assert.ok(spiral.length === 1 && spiral[0].part.every((p) => Math.abs(Math.hypot(p[0] - 2, p[1] - 3) - 1.15) < 1e-9), 'a spiral stair as its circle');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-13', ifc_class: 'IfcStair', at: [0, 0], rotation: 90, shape: null, stair: { width: 1, turn: 'left', end: null } }), [], 'a turning stair waits for the preview');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-14', ifc_class: 'IfcRailing', at: null, shape: null, railing: { path: [[0, 0], [2, 0], [2, 2]], rail: 0.1 } }).map((x) => x.part),
        [[[0, 0.05], [2, 0.05], [2, -0.05], [0, -0.05]], [[1.95, 0], [1.95, 2], [2.05, 2], [2.05, 0]]], 'a railing as a band per run');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-16', ifc_class: 'IfcCovering', shape: { profile: 'polygon', outline: [[0, 0], [0.2, 0], [0.2, 0.1]], path: [[0, 0, 2], [4, 0, 2]] } }).map((x) => x.part),
        [[[0, 0.2], [4, 0.2], [4, 0], [0, 0]]], 'a profile of one\'s own lies to the left of its line as its corners say');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-15', ifc_class: 'IfcRailing', at: null, shape: null, part_of: 'new-12', railing: { path: null, sides: 'both' } }), [], 'a railing along a stair waits for the preview');
      const rooms = { tool: 'create_spaces', storey: 'Plan 1', rooms: [{ at: [2, 2], index: null, name: 'Kök', long_name: null, number: '101' }, { at: [5, 3], index: null, name: 'Hall', long_name: null }, { at: null, index: 2, name: 'Bad', long_name: null }], height: null, refs: ['new-5', 'new-6', 'new-7'] };
      assert.deepEqual(olStorey.draftOf(rooms), [{ point: [2, 2], label: '101', ref: 'new-5' }, { point: [5, 3], label: 'Hall', ref: 'new-6' }], 'rooms by their points, with their numbers or names');
      view.setDraft([beam, column, el1([8, 0], 0, { profile: 'circle', radius: 0.15 }), rooms].flatMap((op) => olStorey.draftOf(op)));
      assert.deepEqual(view.draftedKinds(), { counts: { part: 3, space: 2 }, labels: ['101', 'Hall'] }, 'three footprints and two rooms drawn');
      assert.deepEqual([view.drafted(), view.draftedSlabs()], [0, 0], 'neither walls nor slabs');
      assert.deepEqual(snapped([3.98, 3.92]), ['end', [4, 3.9]], 'a beam\'s corner snaps');
      assert.equal(snapped([2.02, 2.01]), null, 'a room\'s point is no line to snap to');
      // The site's steps (K5) in the same draft: an existing building's outline and an open setback, never walls or slabs.
      const existing = { tool: 'create_existing_building', ref: 'new-8', outline: [[10, 0], [14, 0], [14, 3]] };
      const setback = { tool: 'create_property_line', ref: 'new-9', outline: null, points: [[10, 5], [14, 5]] };
      assert.deepEqual(olStorey.draftOf(setback), [{ line: [[10, 5], [14, 5]], site: true, ref: 'new-9' }], 'a setback as its open line');
      view.setDraft([beam, rooms, existing, setback].flatMap((op) => olStorey.draftOf(op, view.toPlan)));
      assert.deepEqual([view.draftedKinds().counts, view.draftedSite(), view.drafted(), view.draftedSlabs()], [{ part: 1, space: 2, site: 2 }, 2, 0, 0], 'beams, rooms and the site drawn side by side');
      view.setDraft([]);
      assert.equal(view.toWorld([0, 0])[2], 2, 'points at the storey\'s height');
      // The tools take the target before the grid; with Shift a point on a line gives way to the 45°, an end does not.
      assert.deepEqual(tools.snap([1.04, 0.1], { grid: 0.5, targets: [{ at: [1.04, 0], kind: 'on' }] }), { at: [1.04, 0], kind: 'on' });
      assert.deepEqual(tools.snap([1.04, 0.1], { grid: 0.5, from: [0, 2], ortho: true, targets: [{ at: [1.04, 0], kind: 'on' }] }).kind, 'angle');
      assert.deepEqual(tools.snap([3.96, 0.05], { grid: 0.5, from: [0, 2], ortho: true, targets: [{ at: [4, 0], kind: 'end' }] }), { at: [4, 0], kind: 'end' });
      assert.deepEqual(tools.snap([3.96, 0.05], { grid: 0.5, targets: [{ at: [3.9, 0], kind: 'on' }, { at: [4, 0], kind: 'end' }] }).kind, 'end', 'the rank, not the order given');
      // The bar names what the point snapped to.
      const bar = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}) });
      document.body.appendChild(bar.el);
      try {
        bar.use('wall');
        // Within ten pixels of A's middle, at whatever zoom the plan has (B-139).
        bar.tool.move(...view.pixelOf([1.99, 0.01]), {});
        const line = bar.el.querySelector('[data-model-tools-snap]');
        assert.equal(line.getAttribute('data-model-tools-snap'), 'mid');
        assert.equal(line.textContent, D.require('ui/i18n').t('model.edit.snap.mid'));
      } finally { bar.destroy(); bar.el.remove(); }
    } finally { view.destroy(); el.remove(); }
  }, 30000);

  const assertFolded = (section) => { if (section.querySelector('[data-model-structure-tree]')) throw new Error('a tree was drawn in the folded Struktur'); };
  /** Struktur unfolded in the object panel under the datasets (B-155), where Bearbeta puts the view's sections. @param {HTMLElement} root */
  async function openStructure(root) {
    // The object panel shown first where the layout has closed it (it is a sheet or folded away in the narrow layouts).
    const shellEl = /** @type {HTMLElement} */ (root.querySelector('.dm-shell'));
    if (shellEl && shellEl.getAttribute('data-left') === 'closed') /** @type {HTMLElement} */ (root.querySelector('[data-panel-toggle="left"] button') || root.querySelector('[data-panel-toggle="left"]')).click();
    await waitFor(() => !shellEl || shellEl.getAttribute('data-left') !== 'closed', 3000, 'the object panel shown');
    const section = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'the section Struktur'));
    // Folded, it has drawn no tree (P-440).
    if (!section.details.open) assertFolded(section);
    if (!section.details.open) /** @type {HTMLElement} */ (section.querySelector('summary')).click();
    await waitFor(() => section.details.open, 3000, 'Struktur unfolded');
  }

  test('storey plan: a row that goes while the plan opens moves it only until a pointer is over it, so a press lands on what it was aimed at (P-2565)', async (assert) => {
    const said = /** @type {string[]} */ ([]);
    // The wall's place as it was before the row went, its place at the click, and its first place with the pointer over the plan: in turn, four times.
    for (let i = 0; i < 12; i++) {
      const how = ['before', 'now', 'pointer'][i % 3]; const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
      try {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root); const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Planvyhuset'); created.push(meta.id);
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store'); shell.store.set({ selectedId: meta.id }); shell.activate('rita');
        await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu'); await waitFor(() => root.querySelector('.dm-model-host .dm-model-canvas'), 30000, 'the 3D view');
        const sel = /** @type {any} */ (storeyView(root)); sel.value = 'Plan 1'; sel.dispatchEvent(new Event('change'));
        const mapEl = /** @type {any} */ (await waitFor(() => { const m = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return m && m._dmStorey ? m : null; }, 30000, 'the plan')); await wait(400);
        const view = mapEl._dmStorey; const row = document.createElement('div'); row.style.cssText = 'flex:none;height:60px'; const tall = () => mapEl.clientHeight; const full = tall(); mapEl.parentElement.append(row);
        await waitFor(() => tall() < full - 30 && view.map.getSize()[1] === tall(), 3000, 'the row under the plan'); await wait(150);
        const at = view.pixelOf([5, 0]); const top = mapEl.getBoundingClientRect().top; assert.ok(view.pickAt(at[0], at[1]), 'the wall is there');
        if (how === 'pointer') mapEl.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
        row.remove(); await waitFor(() => tall() === full && view.map.getSize()[1] === full, 3000, 'the row gone'); await wait(150);
        view.map.dispatchEvent({ type: 'click', pixel: how === 'now' ? view.pixelOf([5, 0]) : [at[0], at[1] + top - mapEl.getBoundingClientRect().top], originalEvent: {} }); await wait(800);
        said.push(`${how}: ${/Vägg 1\.2/.test((root.querySelector('.dm-right') || {}).textContent || '')}`);
      } finally { root.remove(); draw.clearCache(); }
    }
    assert.deepEqual(said, Array.from({ length: 4 }, () => ['before: false', 'now: true', 'pointer: true']).flat());
    return 'ok';
  }, 240000);

  test('storey plan: 2D in Rita shows a storey in plan, chooses in it, models on it with the tools and goes back to 3D', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      // The AI's section is folded at first; a file before this one may have left it unfolded in the page's memory.
      const folds = D.require('ui/tree').memory('ai.section', false); await folds.ready; folds.setOpen('model', false);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      // Two walls of 4 × 0.2 m on each storey, centred at x = 0 and x = 5 m (tests/fixtures/ifc-fixture.js).
      const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Planvyhuset');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      assert.deepEqual(sel.options.map((o) => o.value), ['', 'Plan 1', 'Plan 2'], '3D and the storeys');
      await waitFor(() => root.querySelector('.dm-model-host .dm-model-canvas'), 30000, 'the 3D view');
      // The tabs 3D, 2D, STEP-kod (B-183) and Tabell; Struktur is a section of the object panel under the datasets (B-144, B-155), the spatial
      // structure as a tree read when the section is unfolded; a storey clicked in it is chosen itself, and Välj innehållet marks its
      // elements (F618 a).
      const viewTabs = /** @type {any} */ (root.querySelector('[data-view-tabs]'));
      assert.deepEqual(viewTabs.tabs.map((x) => x.id), ['model:3d', 'model:2d', ...(innerWidth < 1100 ? [] : ['model:both']), 'model:object'], '3D, 2D, 3D + 2D where there is room, Objekt, and no table to draw in');
      await openStructure(root);
      const choose = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-left [data-model-structure] [data-model-structure-choose]'), 30000, 'the structures read').catch((err) => {
        const side = /** @type {HTMLElement} */ (root.querySelector('[data-model-structure]'));
        throw new Error(err.message + ': ' + JSON.stringify({ left: root.querySelector('.dm-shell') && root.querySelector('.dm-shell').getAttribute('data-left'), w: side && side.offsetWidth, at: side && side.getAttribute('data-model-structure'), text: side && side.textContent.slice(0, 120), inLeft: !!(side && side.closest('.dm-left')) }));
      }));
      assert.equal(choose.value, 'spatial', 'the spatial structure first');
      assert.ok(root.querySelector('[data-model-pane] .dm-model-canvas'), 'the building stays in the view');
      const storeyRow = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"], [data-model-structure-tree] button')).find((b) => /Plan 1/.test(b.textContent || '')), 10000, 'Plan 1 in the tree');
      /** @type {any} */ (storeyRow).click();
      const contents = /** @type {any} */ (await waitFor(() => { const right = root.querySelector('.dm-right'); return right && /IfcBuildingStorey/.test(right.textContent) ? right.querySelector('[data-model-select-contents]') : null; }, 8000, 'the storey chosen, with Välj innehållet')
        .catch((err) => { throw new Error(err.message + ': ' + (root.querySelector('.dm-right') || {}).textContent.slice(0, 300)); }));
      const held = contents.getAttribute('data-model-select-contents');
      assert.ok(Number(held) >= 3, 'the walls and the slab under Plan 1, and what else it holds: ' + held);
      contents.click();
      await waitFor(() => { const right = root.querySelector('.dm-right'); return right && right.querySelector('[data-model-picked="' + held + '"]') && /Vägg 1\.[12]/.test(right.textContent); }, 8000, 'Plan 1\'s elements marked');
      sel.value = 'Plan 1';
      sel.dispatchEvent(new Event('change'));
      const mapEl = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan'));
      const view = await waitFor(() => mapEl._dmStorey, 10000, 'the plan drawn');
      assert.equal(view.name, 'Plan 1');
      const box3d = /** @type {HTMLElement} */ (root.querySelector('.dm-model-halves > .dm-model-host:not(.dm-model-plan)'));
      assert.ok(box3d.hidden, 'the 3D view gives way');
      for (const name of ['[data-model-isolate]', '[data-model-section]', '[data-model-ortho]', '[data-model-site-toggle]', '[data-model-nav]']) { const el = /** @type {any} */ (root.querySelector(name)); assert.ok(el.hasAttribute('disabled'), name + ' is off in plan'); assert.ok(String(el.tipText || el.getAttribute('title') || el.getAttribute('data-tip')).startsWith(t('model.only3d')), name + ' says why'); }
      assert.equal(view.drawn().size, 3, 'two walls and the slab on Plan 1');
      // A click in the outline of Vägg 1.2 chooses it, and its row in the table.
      let at = view.pixelOf([5, 0]);
      const wall = view.pickAt(at[0], at[1]);
      assert.ok(wall, 'the wall is under the click');
      // What the wall lacks by the latest IDS check here shows under it in the inspector (PLAN 25 step 7 f).
      const validation = D.require('data/ifc-validation');
      const wallRow = await D.require('data/model').element(meta.id, wall);
      const COLS = ['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak'].map((name) => ({ name }));
      await validation.record(meta.id, 'ids', validation.localResult('ids', { columns: COLS, rows: [['Väggar har brandklass', 'Pset_WallCommon.FireRating', 'underkänd', wallRow.guid, 'IfcWall', 'Vägg 1.2', 'Egenskapen saknas'], ['Väggar har brandklass', 'Pset_WallCommon.FireRating', 'godkänd', 'x'.repeat(22), 'IfcWall', 'Vägg 1.1', null]], summary: { specifications: 1, checks: 2, checks_pass: 1, checks_fail: 1 } }, { file: 'krav.ids' }));
      // A row about the plan may have come or gone meanwhile, which moves it as long as no pointer has been over it: the wall's pixel is that of now (P-2565).
      at = view.pixelOf([5, 0]);
      view.map.dispatchEvent({ type: 'click', pixel: at, originalEvent: {} });
      // The list of Plan 1's contents names the wall too: it is gone when the wall is chosen alone.
      await waitFor(() => { const right = root.querySelector('.dm-right'); return right && !right.querySelector('[data-model-picked]') && right.textContent.includes('Vägg 1.2'); }, 8000, 'the wall chosen alone in the inspector')
        .catch((err) => { throw new Error(`${err.message}: the map ${view.map.getSize()}, still the same view ${mapEl._dmStorey === view}; ${(root.querySelector('.dm-right') || {}).textContent.slice(0, 300)}`); });
      // The strip follows the choice (F604 a): the wall's own tools first in the bar, before Bygg.
      const ownGroup = await waitFor(() => root.querySelector('dm-view-bar [data-model-tools-own], .dm-near-row[data-model-tools-own]:not([hidden])'), 5000, 'the wall\'s own tools in the bar')
        .catch((err) => { const bar = root.querySelector('dm-view-bar'); throw new Error(`${err.message}: the wall ${wall} at ${at}, the map ${view.map.getSize()}, still the same view ${mapEl._dmStorey === view}, tools ${Array.from(bar ? bar.querySelectorAll('[data-model-tool], [data-model-tools-group]') : []).map((x) => (x.getAttribute('data-model-tool') || x.getAttribute('data-model-tools-group')) + ':' + x.getAttribute('pressed')).join(' ')}`); });
      assert.ok(/^IfcWall/.test(ownGroup.getAttribute('data-model-tools-own')), 'for its class: ' + ownGroup.getAttribute('data-model-tools-own'));
      assert.deepEqual(Array.from(ownGroup.querySelectorAll('[data-model-own-tool]')).map((b) => b.getAttribute('data-model-own-tool')), ['ends', 'split', 'flip', 'extend', 'move', 'copy', 'delete'], 'Ändpunkter, Dela, Vänd, Förläng, Flytta, Kopiera, Ta bort');
      // A choice in the view marks its node in Struktur, the folders above it opened (B-155).
      await waitFor(() => { const cur = root.querySelector('.dm-left [data-model-structure-tree] [aria-current="true"]'); return cur && cur.textContent.includes('Vägg 1.2'); }, 5000, 'the wall marked in the tree');
      const lacks = await waitFor(() => root.querySelector('[data-model-requirements]'), 8000, 'what the wall lacks');
      assert.equal(lacks.getAttribute('data-model-requirements'), '1');
      assert.ok(lacks.textContent.includes('Väggar har brandklass: Pset_WallCommon.FireRating – Egenskapen saknas') && lacks.textContent.includes('krav.ids'), lacks.textContent);
      // Avmarkera counts the plan's picks, even when a new 3D drawing (after an approval) has no marks: it lets the wall go.
      const clear = /** @type {any} */ (root.querySelector('dm-view-bar [data-view-tool="deselect"]'));
      assert.ok(clear && !clear.disabled, 'Avmarkera answers for the wall chosen in plan');
      (clear.querySelector('button') || clear).click();
      await waitFor(() => !root.querySelector('[data-model-requirements]'), 5000, 'the wall let go');
      assert.ok(!root.querySelector('dm-view-bar [data-model-tools-own], .dm-near-row[data-model-tools-own]:not([hidden])'), 'Avmarkera: the plain strip again');
      assert.ok(clear.disabled, 'and Avmarkera rests');
      // The tools work in the plan, always in the view bar (F585 d, no Modellera): two clicks are a wall on Plan 1, in the storey's
      // plane on the grid.
      const build = await waitFor(() => root.querySelector('dm-view-bar [data-model-tools-group="build"]'), 30000, 'the modelling tools in the bar');
      assert.equal(root.querySelector('[data-model-tools-storey]').getAttribute('data-model-tools-storey'), 'Plan 1', 'the tools model on the storey shown');
      assert.ok(/** @type {any} */ (build).items().some((x) => x.id === 'wall'), 'Vägg under Bygg');
      assert.ok(!root.querySelector('[data-model-tools-toggle]') && !root.querySelector('[data-changes-panel]'), 'no Modellera, and no Ändringar before a step');
      // The command palette (Ctrl+K, G9) chooses Vägg.
      const cmds = await shell.palette.collect();
      assert.deepEqual(cmds.filter((c) => String(c.id).startsWith('model-tool:')).length, D.require('ui/bearbeta/model-tools').GROUPS.reduce((n, g) => n + g[1].length, 0), 'a command per tool');
      cmds.find((c) => c.id === 'model-tool:wall').run();
      const wallTool = await waitFor(() => root.querySelector('[data-model-tool="wall"]'), 30000, 'Vägg chosen from the palette');
      const tool = await waitFor(() => view.tool(), 3000, 'the plan gives its clicks to the tool');
      tool.click(...view.pixelOf([0.02, 3.01]), {});
      tool.click(...view.pixelOf([4.01, 2.98]), {});
      const steps = await waitFor(() => { const li = root.querySelectorAll('[data-ai-changes] li'); return li.length ? li : null; }, 5000, 'the step in the change set');
      assert.equal(steps.length, 1, 'one wall from two clicks');
      const text = steps[0].textContent;
      assert.ok(text.includes('Plan 1') && text.includes('(0; 3)') && text.includes('(4; 3)'), 'from (0, 3) to (4, 3) on Plan 1: ' + text);
      await waitFor(() => view.drafted() === 1, 3000, 'the wall drafted in the plan before the preview');
      // Pelare: the column drafted at its point too; Ctrl+Z takes it back, and Vägg is chosen again.
      cmds.find((c) => c.id === 'model-tool:column').run();
      await waitFor(() => root.querySelector('[data-model-tool="column"]'), 5000, 'Pelare chosen');
      tool.click(...view.pixelOf([6.02, 3.01]), {});
      await waitFor(() => view.draftedKinds().counts.part === 1, 3000, 'the column drafted in the plan');
      tool.key(/** @type {any} */ ({ key: 'z', ctrlKey: true, preventDefault() {} }));
      await waitFor(() => !view.draftedKinds().counts.part && root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length === 1, 3000, 'the column taken back');
      cmds.find((c) => c.id === 'model-tool:wall').run();
      await waitFor(() => root.querySelector('[data-model-tool="wall"]'), 5000, 'Vägg chosen again');
      // The step is in the card Ändringar, which needs no AI (F191 a): Fråga AI shows the AI beside it, and closing it leaves the step.
      assert.ok(!root.querySelector('[data-ai-panel]'), 'the first step opens Ändringar without the AI');
      assert.ok(root.querySelector('[data-changes-panel] [data-ai-changes]'), 'the steps in the card Ändringar');
      assert.ok(root.querySelector('[data-changes-panel]').closest('dm-collapsible').querySelector('summary').textContent.includes(t('changes.title')), 'the section is called Ändringar');
      // Fråga AI is a section (B-153): unfolding it opens the AI in it, folding it closes the AI.
      root.querySelector('summary[data-model-ai-toggle]').click();
      await waitFor(() => root.querySelector('[data-ai-panel]'), 30000, 'Fråga AI beside the card');
      assert.equal(root.querySelectorAll('[data-changes-panel]').length, 1, 'one card Ändringar, not one in the AI too');
      assert.ok(!root.querySelector('[data-ai-panel] [data-ai-changeset]'), 'the change set is not drawn in the AI panel');
      root.querySelector('summary[data-model-ai-toggle]').click();
      await waitFor(() => !root.querySelector('[data-ai-panel]'), 5000, 'the AI closed');
      assert.ok(root.querySelector('[data-model-tool="wall"]') && root.querySelector('[data-model-tools-group="build"]'), 'the tools stay');
      assert.equal(root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length, 1, 'and the step with them');
      // Ändra in the inspector (phase 3 a): the wall chosen again, and its new name a step in the same card (Python stubbed).
      wallTool.querySelector('button').click();
      await waitFor(() => !view.tool(), 3000, 'the clicks back to the selection');
      // The strip over the view takes its room from the plan, so the wall's pixel is found anew.
      view.map.dispatchEvent({ type: 'click', pixel: view.pixelOf([5, 0]), originalEvent: {} });
      const ifcOps = D.require('data/ifc-ops'); const realEdit = ifcOps.editInfoOf;
      ifcOps.editInfoOf = async (_datasetId, id) => ({ parameters: { id, kind: 'wall', name: 'Vägg 1.2', start: [0, 0], end: [10, 0], thickness: 0.2, height: 3, type: null }, types: [], templates: [] });
      try {
        const editBtn = await waitFor(() => root.querySelector('[data-model-edit-element]'), 8000, 'Ändra under the chosen element');
        editBtn.querySelector('button').click();
        const nameField = /** @type {any} */ (await waitFor(() => root.querySelector('[data-element-edit] [data-element-edit-field="name"]'), 8000, 'the editor with what it read'));
        const seen = (/** @type {string} */ sel) => { const r = root.querySelector(sel).getBoundingClientRect(); return r.top >= -1 && r.bottom <= window.innerHeight + 1; }; await waitFor(() => seen('[data-element-edit-field="name"]') && seen('[data-element-edit-buttons]'), 5000, 'the form and its buttons in sight (G406)');
        // The inspector drawn later than the form had its fields brings it there too, as long as the person has done nothing since.
        const pane = root.querySelector('[data-element-edit]').closest('.dm-pane-body, .dm-right') || root.querySelector('.dm-right'); let scroller = /** @type {any} */ (pane); while (scroller && scroller.scrollTop === 0 && scroller !== root) scroller = scroller.parentElement;
        if (scroller && scroller !== root) { scroller.scrollTop = 0; view.map.dispatchEvent({ type: 'click', pixel: view.pixelOf([5, 0]), originalEvent: {} }); await waitFor(() => seen('[data-element-edit-field="name"]') && seen('[data-element-edit-buttons]'), 5000, 'the form in sight after a later drawing of the inspector'); }
        nameField.value = 'Yttervägg söder'; nameField.dispatchEvent(new Event('input'));
        root.querySelector('[data-element-edit-add]').querySelector('button').click();
        await waitFor(() => root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length === 2, 5000, 'the new name in Ändringar');
        await waitFor(() => !root.querySelector('[data-element-edit]'), 5000, 'the editor closes');
        assert.ok(root.querySelector('[data-changes-panel]').textContent.includes('Yttervägg söder'), 'the step names the new name');
      } finally { ifcOps.editInfoOf = realEdit; }
      // Placera på kartan (phase 3 c): the model has no place, and the origin typed in is a step set_site in the same card.
      root.querySelector('[data-model-place-toggle]').querySelector('button').click();
      await waitFor(() => root.querySelector('[data-place-map] [data-place-map-check="none"]'), 30000, 'the panel with its check');
      for (const [key, value] of [['eastings', '154000'], ['northings', '6580822']]) {
        const field = /** @type {any} */ (root.querySelector(`[data-place-map-field="${key}"]`));
        field.value = value; field.dispatchEvent(new Event('input'));
      }
      root.querySelector('[data-place-map-add]').querySelector('button').click();
      await waitFor(() => root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length === 3, 5000, 'the place in Ändringar');
      await waitFor(() => !root.querySelector('[data-place-map]'), 5000, 'the panel closes');
      assert.ok(root.querySelector('[data-changes-panel]').textContent.includes('EPSG:3006'), 'the step names the system');
      // Back to 3D: the plan goes, the 3D view and its buttons come back.
      sel.value = '';
      sel.dispatchEvent(new Event('change'));
      await waitFor(() => !box3d.hidden, 3000, 'the 3D view back');
      assert.ok(root.querySelector('[data-model-plan]').hidden, 'the plan is gone');
      assert.ok(!mapEl._dmStorey, 'and its map with it');
      assert.ok(!root.querySelector('[data-model-isolate]').hasAttribute('disabled'), 'the 3D buttons answer again');
      return 'ok';
    } finally {
      root.remove();
      draw.clearCache();
    }
  }, 120000);

  /**
   * A storey in metres with what the course house's rebuild met: a wall and a strip footing on the same axis along x from 0 to 6, a
   * cladding on the wall's right face extruded sideways (as the core's create_coverings makes it), a slab of 6 × 4 m, a floor
   * covering of 2 × 2 m on it, and a stud that is a part of an assembly without a body of its own.
   */
  /** A STEP real: a whole number with its point. @param {number} v */
  const real = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const COURSE = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('kurs.ifc','2026-12-19T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + guid(1) + "',$,'Kurs',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));', '#12=IFCDIRECTION((0.,0.,1.));',
    "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT($,#10);', '#22=IFCLOCALPLACEMENT(#21,#10);',
    '#13=IFCCARTESIANPOINT((0.,0.));', '#14=IFCCARTESIANPOINT((6.,0.));', '#15=IFCPOLYLINE((#13,#14));', "#16=IFCSHAPEREPRESENTATION(#9,'Axis','Curve2D',(#15));",
    // A rectangle profile x by y centred at (cx, cy), extruded straight up; each element's instances numbered from its own.
    ...[[100, 'IFCWALL', 'Vägg', 3, 0, 6, 0.2, '.SOLIDWALL.', true], [110, 'IFCFOOTING', 'Sula', 3, 0, 6, 0.6, '.STRIP_FOOTING.', true], [120, 'IFCSLAB', 'Bjälklag', 3, 2, 6, 4, '.FLOOR.', false],
      [130, 'IFCCOVERING', 'Golv', 1.5, 1.5, 2, 2, '.FLOORING.', false], [140, 'IFCMEMBER', 'Regel', 5, 3, 0.1, 0.1, '.STUD.', false]].flatMap(([n, cls, name, cx, cy, x, y, kind, axis]) => [
      `#${n}=${cls}('${guid(n)}',$,'${name}',$,$,#22,#${n + 1},$,${kind});`, `#${n + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(${axis ? '#16,' : ''}#${n + 2}));`,
      `#${n + 2}=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#${n + 3}));`, `#${n + 3}=IFCEXTRUDEDAREASOLID(#${n + 4},#10,#12,1.);`,
      `#${n + 4}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#${n + 5},${real(x)},${real(y)});`, `#${n + 5}=IFCAXIS2PLACEMENT2D(#${n + 6},$);`, `#${n + 6}=IFCCARTESIANPOINT((${real(cx)},${real(cy)}));`]),
    // The cladding: its profile (along the wall, up) in a plane whose normal points to the wall's right, 2 cm thick.
    "#50=IFCCOVERING('" + guid(50) + "',$,'Fasad',$,$,#22,#51,$,.CLADDING.);", '#51=IFCPRODUCTDEFINITIONSHAPE($,$,(#52));', "#52=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#53));",
    '#53=IFCEXTRUDEDAREASOLID(#54,#57,#12,0.02);', '#54=IFCRECTANGLEPROFILEDEF(.AREA.,$,#55,6.,3.);', '#55=IFCAXIS2PLACEMENT2D(#56,$);', '#56=IFCCARTESIANPOINT((3.,1.5));',
    '#57=IFCAXIS2PLACEMENT3D(#58,#59,#70);', '#58=IFCCARTESIANPOINT((0.,-0.1,0.));', '#59=IFCDIRECTION((0.,-1.,0.));', '#70=IFCDIRECTION((1.,0.,0.));',
    "#80=IFCELEMENTASSEMBLY('" + guid(80) + "',$,'Ram',$,$,#22,$,$,.NOTDEFINED.,.USERDEFINED.);", "#81=IFCRELAGGREGATES('" + guid(81) + "',$,$,$,#80,(#140));",
    "#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(90) + "',$,$,$,(#100,#110,#50,#120,#130,#80),#20);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('storey plan: the course house\'s rebuild — the hole tools take the wall, a slab and a covering are picked inside, a part chooses its whole, Esc and the storey let go of the marked', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const plan = await step.plan(new TextEncoder().encode(COURSE));
    const storey = plan.storeys[0];
    const outline = (name) => storey.outlines.find((o) => o.name === name);
    // G375: a footing whose top is under the floor is told from one that reaches over it.
    assert.ok(!outline('Sula').low, 'a footing that stands up over the floor is seen');
    const deep = (await step.plan(new TextEncoder().encode(COURSE.replace('#113=IFCEXTRUDEDAREASOLID(#114,#10,', "#18=IFCCARTESIANPOINT((0.,0.,-1.3));\n#19=IFCAXIS2PLACEMENT3D(#18,$,$);\n#113=IFCEXTRUDEDAREASOLID(#114,#19,")))).storeys[0];
    assert.deepEqual(deep.outlines.filter((o) => o.low).map((o) => o.name), ['Sula'], 'only the footing lies under the floor');
    assert.deepEqual(deep.axes.filter((a) => a.low).map((a) => a.name), ['Sula'], 'its axis too');
    // (8) The cladding extruded sideways is read from its body, as the hull of its two faces seen from above.
    assert.deepEqual(storey.unread, {}, 'nothing unread: ' + JSON.stringify(storey.unread));
    const ring = outline('Fasad') && outline('Fasad').rings[0];
    const box = ring ? [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))].map((v) => Math.round(v * 1000) / 1000) : null;
    assert.deepEqual(box, [0, 6, -0.12, -0.1], 'along the wall, 2 cm on its right face');
    // (4) The stud knows its whole; the assembly has no body, but is on the storey.
    assert.equal(outline('Regel').whole, 80, 'the part names its whole');
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const chosen = [];
    const view = await olStorey.create(el, storey, { onSelect: (id, how) => chosen.push([id, how || null]) });
    const steps = [];
    let marked = [];
    const kept = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; }, marked: () => marked, setMarked: (ids) => { kept.push(ids); marked = ids; } });
    document.body.appendChild(bar.el);
    const at = (q) => view.pixelOf(q);
    try {
      assert.ok(view.drawn().has(80), 'the whole counts as drawn through its part');
      // (8) Inside: the slab where nothing smaller is, the floor covering inside it, the wall near its axis, the cladding at its face.
      assert.equal(view.pickAt(...at([3, 3.5])), 120, 'the slab, clicked inside');
      assert.equal(view.pickAt(...at([1.5, 1.5])), 130, 'the floor covering inside the slab');
      assert.equal(view.pickAt(...at([3, -0.118])), 50, 'the cladding at the wall\'s face');
      assert.equal(view.map.getLayers().item(0).getSource().getFeatures().find((ft) => ft.get('dmId') === 50).get('dmKind'), 'covering', 'drawn as a covering');
      // (1) The hole tools: the wall on the footing's axis.
      assert.equal(view.pickAt(...at([3, 0]), (type) => /^IfcWall/.test(type)), 100, 'with a wall asked for, the wall');
      bar.use('window');
      bar.tool.click(...at([3, 0.01]), {});
      assert.deepEqual(steps.length && [steps[0][0], steps[0][1].wall_id], ['create_opening', 100], 'Fönster in the wall, not in the footing: ' + JSON.stringify(steps[0]));
      bar.use('');
      // (4) A part clicked, then again: its whole; Kopiera then copies the whole.
      const part = at([5, 3]);
      const click = (px) => view.map.dispatchEvent({ type: 'click', pixel: px, originalEvent: {} });
      click(part);
      assert.deepEqual([chosen[chosen.length - 1][0], chosen[chosen.length - 1][1].whole, chosen[chosen.length - 1][1].part], [140, false, true], 'the part, saying that it has a whole');
      click(part);
      assert.deepEqual(chosen[chosen.length - 1], [80, { whole: true, part: false }], 'clicked again: the whole');
      click(part);
      assert.equal(chosen[chosen.length - 1][0], 140, 'and once more the part');
      marked = [80];
      bar.use('copy');
      bar.tool.click(...part, {});
      assert.deepEqual(bar.state.group, [80], 'Kopiera takes the whole through its part');
      bar.tool.click(...at([4, 3.5]), {}); bar.tool.click(...at([4, 2.5]), {});
      const copy = steps[steps.length - 1];
      assert.deepEqual([copy[0], copy[1].ids, copy[1].dx, copy[1].dy], ['copy_elements', [80], 0, -1], 'the whole copied with its parts: ' + JSON.stringify(copy));
      bar.use('');
      // G351: Ctrl or Shift with a click adds to what is marked and takes away again; beside everything it leaves the marked as they are.
      const more = (px, keys) => view.map.dispatchEvent({ type: 'click', pixel: px, originalEvent: keys });
      const isMarked = () => [100, 120, 130].filter((id) => view.marked().includes(id));
      click(at([3, 3.5])); more(at([1.5, 1.5]), { ctrlKey: true });
      assert.deepEqual([chosen[chosen.length - 1], isMarked()], [[130, { whole: false, part: false, toggle: true }], [120, 130]], 'Ctrl adds');
      more(at([3, 0]), { shiftKey: true }); assert.deepEqual(isMarked(), [100, 120, 130], 'Shift adds too');
      more(at([3, 3.5]), { ctrlKey: true }); assert.deepEqual(isMarked(), [100, 130], 'a marked one is taken away');
      const told = chosen.length; more([2, 2], { ctrlKey: true }); assert.deepEqual([chosen.length, isMarked()], [told, [100, 130]], 'beside everything nothing changes');
      // (3) A tool chosen keeps only the marked on the storey shown, and says how many it let go of.
      marked = [100, 999];
      bar.use('assembly');
      assert.deepEqual([kept[kept.length - 1], bar.state.group], [[100], [100]], 'the element of another storey let go');
      assert.equal(bar.el.querySelector('[data-model-tools-dropped]').textContent, t('model.edit.marked.dropped', { n: 1 }));
      bar.use('');
      // (3) Esc with no tool lets go of what is chosen in the plan.
      click(at([3, 3.5]));
      assert.equal(chosen[chosen.length - 1][0], 120);
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.equal(chosen[chosen.length - 1][0], null, 'Esc lets go');
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
  }, 30000);

  /**
   * A storey in metres (the course house's rebuild through the GUI, K9): a slab of a 4 × 3 m rectangle, a column of an I section
   * (0.2 × 0.3 m, web 10 mm, flanges 20 mm) at (3, 2), a beam of the same section lying along x at y = 0.5, two beams that take
   * their type's shape as an IfcMappedItem (Typ ur element), one moved to y = 2.5 and one turned 90° at x = 3.5, a wall 2.5 m high
   * along y = -0.1 and a room under it all; the beam type carries the I section in its IfcMaterialProfileSet.
   */
  const SECTIONS = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('k9.ifc','2026-12-19T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + guid(1) + "',$,'K9',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));',
    '#12=IFCDIRECTION((0.,0.,1.));', '#13=IFCDIRECTION((1.,0.,0.));', '#14=IFCDIRECTION((0.,1.,0.));',
    "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT($,#10);', '#25=IFCLOCALPLACEMENT(#21,#10);',
    "#30=IFCSLAB('" + guid(30) + "',$,'B1',$,$,#25,#31,$,.FLOOR.);", '#31=IFCPRODUCTDEFINITIONSHAPE($,$,(#32));', "#32=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#33));",
    '#33=IFCEXTRUDEDAREASOLID(#34,#10,#12,0.2);', '#34=IFCRECTANGLEPROFILEDEF(.AREA.,$,#35,4.,3.);', '#35=IFCAXIS2PLACEMENT2D(#36,$);', '#36=IFCCARTESIANPOINT((2.,1.5));',
    "#40=IFCCOLUMN('" + guid(40) + "',$,'C1',$,$,#25,#41,$,.COLUMN.);", '#41=IFCPRODUCTDEFINITIONSHAPE($,$,(#42));', "#42=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#43));",
    '#43=IFCEXTRUDEDAREASOLID(#44,#45,#12,3.);', '#44=IFCISHAPEPROFILEDEF(.AREA.,$,$,0.2,0.3,0.01,0.02,$,$,$);', '#45=IFCAXIS2PLACEMENT3D(#46,$,$);', '#46=IFCCARTESIANPOINT((3.,2.,0.));',
    "#50=IFCBEAM('" + guid(50) + "',$,'Balk I',$,$,#25,#51,$,.BEAM.);", '#51=IFCPRODUCTDEFINITIONSHAPE($,$,(#52));', "#52=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#53));",
    '#53=IFCEXTRUDEDAREASOLID(#44,#54,#12,4.);', '#54=IFCAXIS2PLACEMENT3D(#55,#13,#14);', '#55=IFCCARTESIANPOINT((0.,0.5,2.5));',
    "#60=IFCBEAM('" + guid(60) + "',$,'Balk typ',$,$,#25,#61,$,.BEAM.);", '#61=IFCPRODUCTDEFINITIONSHAPE($,$,(#62));', "#62=IFCSHAPEREPRESENTATION(#9,'Body','MappedRepresentation',(#63));",
    '#63=IFCMAPPEDITEM(#64,#65);', '#64=IFCREPRESENTATIONMAP(#10,#66);', "#66=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#67));", '#67=IFCEXTRUDEDAREASOLID(#44,#68,#12,4.);',
    '#68=IFCAXIS2PLACEMENT3D(#11,#13,#14);', '#65=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#69,$,$);', '#69=IFCCARTESIANPOINT((0.,2.5,2.5));',
    "#70=IFCBEAM('" + guid(70) + "',$,'Balk vriden',$,$,#25,#71,$,.BEAM.);", '#71=IFCPRODUCTDEFINITIONSHAPE($,$,(#72));', "#72=IFCSHAPEREPRESENTATION(#9,'Body','MappedRepresentation',(#73));",
    '#73=IFCMAPPEDITEM(#64,#74);', '#74=IFCCARTESIANTRANSFORMATIONOPERATOR3D(#14,$,#75,$,$);', '#75=IFCCARTESIANPOINT((3.5,0.,2.5));',
    "#80=IFCWALL('" + guid(80) + "',$,'V1',$,$,#25,#81,$,.SOLIDWALL.);", '#81=IFCPRODUCTDEFINITIONSHAPE($,$,(#82));', "#82=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#83));",
    '#83=IFCEXTRUDEDAREASOLID(#84,#10,#12,2.5);', '#84=IFCRECTANGLEPROFILEDEF(.AREA.,$,#85,4.,0.2);', '#85=IFCAXIS2PLACEMENT2D(#86,$);', '#86=IFCCARTESIANPOINT((2.,-0.1));',
    "#90=IFCSPACE('" + guid(90) + "',$,'R1',$,$,#25,#91,$,.ELEMENT.,.INTERNAL.,$);", '#91=IFCPRODUCTDEFINITIONSHAPE($,$,(#92));', "#92=IFCSHAPEREPRESENTATION(#9,'FootPrint','Curve2D',(#93));",
    '#93=IFCPOLYLINE((#94,#95,#96,#97,#94));', '#94=IFCCARTESIANPOINT((0.,0.));', '#95=IFCCARTESIANPOINT((4.,0.));', '#96=IFCCARTESIANPOINT((4.,3.));', '#97=IFCCARTESIANPOINT((0.,3.));',
    "#100=IFCBEAMTYPE('" + guid(100) + "',$,'HEA',$,$,$,(#64),$,$,.BEAM.);", "#101=IFCMATERIAL('Stål',$,'steel');", "#102=IFCMATERIALPROFILE('HEA',$,#101,#44,$,$);",
    "#103=IFCMATERIALPROFILESET('HEA',$,(#102),$);", "#104=IFCRELASSOCIATESMATERIAL('" + guid(104) + "',$,$,$,(#100),#103);", "#105=IFCRELDEFINESBYTYPE('" + guid(105) + "',$,$,$,(#60,#70),#100);",
    "#110=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(110) + "',$,$,$,(#30,#40,#50,#60,#70,#80),#20);", "#111=IFCRELAGGREGATES('" + guid(111) + "',$,$,$,#20,(#90));",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('storey plan: an I section and a beam of its type\'s mapped shape are drawn; picking prefers what holds the point, Tab steps to the room under it, and a cladding\'s top above the wall is refused (K9)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const olStorey = D.require('viz/ol-storey');
    const tools = D.require('ui/bearbeta/model-tools');
    const plan = await step.plan(new TextEncoder().encode(SECTIONS));
    const storey = plan.storeys[0];
    assert.deepEqual(storey.unread, {}, 'nothing unread: ' + JSON.stringify(storey.unread));
    const outline = (name) => storey.outlines.find((o) => o.name === name);
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const box = (name) => { const ring = outline(name) ? outline(name).rings[0] : []; return [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))].map(r3); };
    // (1) IfcIShapeProfileDef: the column's twelve corners about its place; the lying beam by the hull of its ends.
    assert.deepEqual(outline('C1').rings[0].map((p) => p.map(r3)), [[2.9, 1.85], [3.1, 1.85], [3.1, 1.87], [3.005, 1.87], [3.005, 2.13], [3.1, 2.13], [3.1, 2.15], [2.9, 2.15], [2.9, 2.13], [2.995, 2.13], [2.995, 1.87], [2.9, 1.87]], 'the I section standing');
    assert.deepEqual(box('Balk I'), [0, 4, 0.4, 0.6], 'the I section lying, 0.2 m wide');
    assert.deepEqual(box('B1'), [0, 4, 0, 3], 'a rectangle with its position');
    // (2) IfcMappedItem: the type's shape moved by MappingTarget, and turned by its Axis1.
    assert.deepEqual(box('Balk typ'), [0, 4, 2.4, 2.6], 'the mapped beam moved');
    assert.deepEqual(box('Balk vriden'), [3.4, 3.6, 0, 4], 'the mapped beam turned 90°');
    // (6) The wall's top above the storey; (3) the beam type's profile for Balk.
    assert.equal(outline('V1').top, 2.5, 'the wall\'s top');
    assert.ok(outline('B1').top === undefined, 'only a wall has one');
    const types = (await step.types(new TextEncoder().encode(SECTIONS))).types;
    assert.deepEqual(types.map((x) => [x.name, x.profile]), [['HEA', 'i']], 'the type\'s profile, as create_element names it');
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const chosen = [];
    const view = await olStorey.create(el, storey, { onSelect: (id, how) => chosen.push([id, how && how.of ? [how.of.i, how.of.n] : null]) });
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}) });
    document.body.appendChild(bar.el);
    const at = (q) => view.pixelOf(q);
    try {
      // (7) Everything under a click, the smallest that holds it first, the room last; Tab steps on, Shift+Tab back.
      assert.deepEqual(view.hitsAt(...at([1, 0.5])), [50, 30, 90], 'the beam, the slab, the room');
      view.map.dispatchEvent({ type: 'click', pixel: at([1, 0.5]), originalEvent: {} });
      assert.deepEqual(chosen[chosen.length - 1], [50, [1, 3]], 'the beam, first of three');
      const key = (k, shiftKey = false) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }));
      key('Tab'); key('Tab');
      assert.deepEqual(chosen[chosen.length - 1], [90, [3, 3]], 'Tab twice: the room under the slab and the beam');
      key('Tab', true);
      assert.deepEqual(chosen[chosen.length - 1], [30, [2, 3]], 'Shift+Tab: the slab');
      view.map.dispatchEvent({ type: 'click', pixel: at([1, -0.15]), originalEvent: {} });
      assert.equal(chosen[chosen.length - 1][0], 80, 'the wall where it is clicked');
      // (8) In the overview a beam's edge within five pixels does not win over the slab that holds the point.
      view.map.getView().setResolution(0.1);
      view.map.renderSync();
      assert.equal(view.pickAt(...at([1, 0.85])), 30, 'the slab, not the beam 2.5 pixels away');
      assert.equal(view.pickAt(...at([1, 0.5])), 50, 'the beam where it is clicked');
      view.map.getView().setResolution(0.01);
      view.map.renderSync();
      // (6) Beklädnad's Överkant above the wall's top is refused before the step, with the wall's top in the message.
      assert.equal(view.topOf(80), 2.5);
      bar.use('covering');
      const set = (sel, v) => { const f = /** @type {any} */ (bar.el.querySelector(sel)); f.value = v; f.dispatchEvent(new Event('change')); };
      set('[data-model-tools-covering-kind]', 'CLADDING');
      set('[data-model-tools-covering-level="top"]', '3');
      bar.tool.click(...at([2, -0.1]), {});
      assert.deepEqual(bar.state.group, [80], 'the wall taken');
      /** @type {any} */ (bar.el.querySelector('[data-model-tools-covering-make]')).click();
      const i18n = D.require('ui/i18n');
      assert.equal(bar.el.querySelector('[data-model-tools-error]').textContent, t('model.edit.covering.top.above', { top: i18n.formatNumber(3), crown: i18n.formatNumber(2.5) }), 'refused with the wall\'s top');
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
  }, 30000);

  test('storey plan: Vy names the storeys of two buildings building/storey, draws the one chosen, and Struktur chooses a building itself for Ändra (K9 #11, #13)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('tvillingar.ifc','2026-12-19T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('" + guid(1) + "',$,'Tvillingar',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
      "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));', '#12=IFCDIRECTION((0.,0.,1.));',
      "#5=IFCSITE('" + guid(5) + "',$,'Tomt',$,$,#6,$,$,.ELEMENT.,$,$,$,$,$);", '#6=IFCLOCALPLACEMENT($,#10);',
      "#7=IFCRELAGGREGATES('" + guid(7) + "',$,$,$,#1,(#5));", "#8=IFCRELAGGREGATES('" + guid(8) + "',$,$,$,#5,(#13,#14));",
      "#13=IFCBUILDING('" + guid(13) + "',$,'Hus A',$,$,#15,$,$,.ELEMENT.,$,$,$);", '#15=IFCLOCALPLACEMENT(#6,#10);',
      "#14=IFCBUILDING('" + guid(14) + "',$,'Hus B',$,$,#16,$,$,.ELEMENT.,$,$,$);", '#16=IFCLOCALPLACEMENT(#6,#17);', '#17=IFCAXIS2PLACEMENT3D(#18,$,$);', '#18=IFCCARTESIANPOINT((20.,0.,0.));',
      "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT(#15,#10);',
      "#22=IFCBUILDINGSTOREY('" + guid(22) + "',$,'Plan 1',$,$,#23,$,$,.ELEMENT.,0.);", '#23=IFCLOCALPLACEMENT(#16,#10);',
      "#24=IFCRELAGGREGATES('" + guid(24) + "',$,$,$,#13,(#20));", "#26=IFCRELAGGREGATES('" + guid(26) + "',$,$,$,#14,(#22));",
      "#30=IFCWALL('" + guid(30) + "',$,'Vägg A',$,$,#31,#33,$,.SOLIDWALL.);", '#31=IFCLOCALPLACEMENT(#21,#10);',
      "#40=IFCWALL('" + guid(40) + "',$,'Vägg B1',$,$,#41,#33,$,.SOLIDWALL.);", '#41=IFCLOCALPLACEMENT(#23,#10);',
      "#42=IFCWALL('" + guid(42) + "',$,'Vägg B2',$,$,#43,#33,$,.SOLIDWALL.);", '#43=IFCLOCALPLACEMENT(#23,#44);', '#44=IFCAXIS2PLACEMENT3D(#45,$,$);', '#45=IFCCARTESIANPOINT((0.,3.,0.));',
      '#33=IFCPRODUCTDEFINITIONSHAPE($,$,(#34));', "#34=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#35));", '#35=IFCEXTRUDEDAREASOLID(#36,#10,#12,2.5);',
      '#36=IFCRECTANGLEPROFILEDEF(.AREA.,$,#37,4.,0.2);', '#37=IFCAXIS2PLACEMENT2D(#38,$);', '#38=IFCCARTESIANPOINT((2.,0.));',
      "#50=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(50) + "',$,$,$,(#30),#20);", "#51=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(51) + "',$,$,$,(#40,#42),#22);",
      'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await importer.run(new File([text], 'tvillingar.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Tvillingar');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      await waitFor(() => sel.options.some((o) => o.value === 'Hus B/Plan 1'), 10000, 'the buildings read');
      assert.deepEqual(sel.options.map((o) => o.label).slice(1).sort(), ['Hus A/Plan 1', 'Hus B/Plan 1'], 'each storey by its building: ' + JSON.stringify(sel.options.map((o) => o.label)));
      sel.value = 'Hus B/Plan 1';
      sel.dispatchEvent(new Event('change'));
      const mapEl = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan'));
      const view = await waitFor(() => mapEl._dmStorey, 10000, 'the plan drawn');
      assert.equal(view.name, 'Hus B/Plan 1', 'the view goes by the key');
      assert.deepEqual(Array.from(view.drawn()).sort((a, b) => a - b), [40, 42], 'Hus B\'s two walls, not Hus A\'s');
      sel.value = '';
      sel.dispatchEvent(new Event('change'));
      // Struktur: the building chosen itself, with its elements marked, so that Ändra names it (#13).
      await openStructure(root);
      const row = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"], [data-model-structure-tree] button')).find((b) => /Hus A/.test(b.textContent || '')), 30000, 'Hus A in the tree');
      /** @type {any} */ (row).click();
      const right = () => /** @type {HTMLElement} */ (root.querySelector('.dm-right'));
      await waitFor(() => /IfcBuilding/.test(right().textContent || ''), 10000, 'the building chosen').catch((err) => { throw new Error(err.message + ': ' + (right().textContent || '').slice(0, 300)); });
      assert.ok(right().querySelector('[data-model-edit-element]'), 'with Ändra');
      // A storey too: what is clicked is chosen itself, not the last of its elements.
      const storey = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Plan 1/.test(b.textContent || '') && !/Hus/.test(b.textContent || '')), 30000, 'a storey in the tree');
      /** @type {any} */ (storey).click();
      await waitFor(() => /IfcBuildingStorey/.test(right().textContent || ''), 10000, 'the storey chosen').catch((err) => { throw new Error(err.message + ': ' + (right().textContent || '').slice(0, 300)); });
      assert.ok(right().querySelector('[data-model-edit-element]'), 'the storey with Ändra');
      // Ctrl+click adds a row's object to the marked, and takes it away again (F618 a).
      const husB = Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Hus B/.test(b.textContent || ''));
      husB.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
      await waitFor(() => right().querySelector('[data-model-picked="2"]'), 10000, 'the storey and Hus B marked');
      const husB2 = Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Hus B/.test(b.textContent || ''));
      husB2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
      await waitFor(() => !right().querySelector('[data-model-picked]') && /IfcBuildingStorey/.test(right().textContent || ''), 10000, 'Hus B let go, the storey alone again');
    } finally { root.remove(); }
    return 'ok';
  }, 90000);

  test('Struktur: Ny … on a row offers what IFC allows there and the core makes, behind the row\'s button and in its snabbmeny, and its form makes the step in Ändringar (PLAN 27 b)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const writeTools = D.require('ai/write-tools');
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('ny.ifc','2026-12-22T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('" + guid(1) + "',$,'Nytt',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
      "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));', '#12=IFCDIRECTION((0.,0.,1.));',
      "#5=IFCSITE('" + guid(5) + "',$,'Tomt',$,$,#6,$,$,.ELEMENT.,$,$,$,$,$);", '#6=IFCLOCALPLACEMENT($,#10);',
      "#7=IFCRELAGGREGATES('" + guid(7) + "',$,$,$,#1,(#5));", "#8=IFCRELAGGREGATES('" + guid(8) + "',$,$,$,#5,(#13));",
      "#13=IFCBUILDING('" + guid(13) + "',$,'Hus A',$,$,#15,$,$,.ELEMENT.,$,$,$);", '#15=IFCLOCALPLACEMENT(#6,#10);',
      "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT(#15,#10);',
      "#24=IFCRELAGGREGATES('" + guid(24) + "',$,$,$,#13,(#20));",
      "#30=IFCWALL('" + guid(30) + "',$,'Vägg A',$,$,#31,#33,$,.SOLIDWALL.);", '#31=IFCLOCALPLACEMENT(#21,#10);',
      '#33=IFCPRODUCTDEFINITIONSHAPE($,$,(#34));', "#34=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#35));", '#35=IFCEXTRUDEDAREASOLID(#36,#10,#12,2.5);',
      '#36=IFCRECTANGLEPROFILEDEF(.AREA.,$,#37,4.,0.2);', '#37=IFCAXIS2PLACEMENT2D(#38,$);', '#38=IFCCARTESIANPOINT((2.,0.));',
      "#50=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(50) + "',$,$,$,(#30),#20);",
      'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await importer.run(new File([text], 'ny.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Ny struktur');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host .dm-model-canvas'), 30000, 'the 3D view');
      await openStructure(root);
      const menuOf = (id) => /** @type {any} */ (root.querySelector(`[data-model-structure-tree] [data-structure-new-menu="${id}"]`));
      await waitFor(() => menuOf(13), 30000, 'Ny … on Hus A');
      // What each row offers: the catalogue decides the site and the grid (create_site, create_grid), IFC the rest (IFC4).
      const grid = writeTools.has('create_grid') ? ['structure-new-grid'] : [];
      const ids = (id) => (menuOf(id) ? menuOf(id).items().map((x) => x.id) : []);
      // And create_spatial (catalogue 1.42.0) the rest IFC allows there, a part where the class is the row's own.
      const sp = (...xs) => (writeTools.has('create_spatial') ? xs.map((x) => 'structure-new-' + x) : []);
      // And create_group (catalogue 1.45.0) the groups that serve a building or storey in IFC4 (IfcRelServicesBuildings), last.
      const groups = writeTools.has('create_group') ? ['IfcZone', 'IfcSystem', 'IfcDistributionSystem', 'IfcBuildingSystem'].map((c) => 'structure-new-group-' + c) : [];
      assert.deepEqual(ids(1), (writeTools.has('create_site') ? ['structure-new-site'] : []).concat(sp('spatial-IfcBuilding', 'spatial-IfcSpace', 'spatial-IfcSpatialZone', 'spatial-IfcExternalSpatialElement')), 'the project: a site where the core makes one');
      assert.equal(!!menuOf(1), writeTools.has('create_site') || writeTools.has('create_spatial'), 'and a button only then');
      assert.deepEqual(ids(5), ['structure-new-building'].concat(grid, sp('part-IfcSite', 'spatial-IfcSpace', 'spatial-IfcExternalSpatialElement')), 'the site: a building, the model\'s one site');
      assert.deepEqual(ids(13), ['structure-new-storey'].concat(grid, sp('part-IfcBuilding'), groups), 'the building: a storey, and the groups that serve it');
      assert.deepEqual(ids(20), ['structure-new-spaces'].concat(grid, sp('part-IfcBuildingStorey', 'spatial-IfcSpace'), writeTools.has('create_assembly') ? ['structure-new-assembly'] : [], groups), 'the storey: its rooms, an assembly of the marked (PLAN 27 c) and the groups that serve it');
      assert.ok(!menuOf(30), 'nothing under a wall');
      // Ny struktur over the tree starts what the model has no row of yet (P-62).
      const start = /** @type {any} */ (root.querySelector('[data-structure-start]'));
      assert.ok(start && ['kind-group-IfcGroup', 'kind-plan', 'kind-costs'].every((x) => start.items().some((i) => i.id === 'structure-new-' + x)), 'a group, a schedule and an estimate');
      start.items().find((i) => i.id === 'structure-new-kind-plan').onSelect();
      const planForm = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-right [data-structure-kind="plan"]'), 20000, 'Ny tidplan\'s form'));
      await waitFor(() => { const r = planForm.getBoundingClientRect(); const p = root.querySelector('.dm-right').getBoundingClientRect(); return r.height > 0 && r.top >= p.top && r.top < p.bottom && r.left >= p.left; }, 5000, 'the form in sight, the inspector opened in a narrow window');
      /** @type {any} */ (planForm.querySelector('[data-structure-kind-cancel]')).click();
      await waitFor(() => !root.querySelector('.dm-right [data-structure-kind]'), 5000, 'closed by Avbryt');
      // Ny analysmodell (P-764) opens the inspector's Analysmodell with its form, which stays open through a redrawing.
      start.items().find((i) => i.id === 'structure-new-kind-analysis-model').onSelect();
      const analysis = () => /** @type {any} */ (root.querySelector('.dm-right [data-analysis-section]'));
      await waitFor(() => analysis() && analysis().querySelector('[data-analysis-form="model"]'), 20000, 'Ny analysmodell\'s form');
      assert.ok(analysis().closest('dm-collapsible').open && !/analysis\.|\{\w+\}/.test(analysis().textContent), 'unfolded, every text there');
      analysis().querySelector('[data-analysis-add="model"]').click();
      await waitFor(() => !analysis().querySelector('[data-analysis-form]'), 5000, 'the form closed');
      assert.ok(menuOf(13).tipText === t('model.structure.new.menu.tip', { name: 'Hus A' }) && menuOf(13).getAttribute('label') === t('model.structure.new.menu', { name: 'Hus A' }), 'the button has its tip and name');
      // The snabbmeny of Hus A's row (Shift+F10 and the menu key open the same): Välj …, then Ny … with its choices.
      const husRow = Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Hus A/.test(b.textContent || ''));
      husRow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
      const item = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-menu-item="structure-new-storey"]'), 5000, 'Ny våning in the snabbmeny'));
      assert.ok(document.querySelector('[data-menu-item="structure-self"]'), 'beside Välj bara detta');
      item.click();
      const right = () => /** @type {HTMLElement} */ (root.querySelector('.dm-right'));
      const form = /** @type {HTMLElement} */ (await waitFor(() => right().querySelector('[data-structure-new="storey"]'), 10000, 'Ny våning\'s form in the inspector'));
      await waitFor(() => { const at = document.activeElement; return at && at.closest('[data-structure-new-field="name"]'); }, 3000, 'the focus in Namn (G540)');
      assert.ok(/Hus A/.test(right().textContent || ''), 'headed by the building it goes in');
      const set = (key, value) => { const el = /** @type {any} */ (form.querySelector(`[data-structure-new-field="${key}"]`)); el.value = value; el.dispatchEvent(new Event('change')); };
      // A name the building has already is refused before any step.
      set('name', 'plan 1');
      /** @type {any} */ (form.querySelector('[data-structure-new-add]')).click();
      await waitFor(() => form.querySelector('[data-structure-new-error]'), 5000, 'the twin refused');
      set('name', 'Plan 2'); set('elevation', '3');
      /** @type {any} */ (right().querySelector('[data-structure-new-add]')).click();
      const steps = /** @type {HTMLElement} */ (await waitFor(() => right().querySelector('[data-ai-changes]'), 20000, 'the step in Ändringar'));
      assert.equal(steps.querySelectorAll('li').length, 1, 'one step');
      await waitFor(() => /Hus A/.test((right().querySelector('[data-ai-changes]') || {}).textContent || ''), 10000, 'the building by its name');
      assert.ok(right().querySelector('[data-ai-changes]').textContent.includes('Plan 2') && right().querySelector(`[data-ai-changes] [data-tip*="${guid(13)}"]`), 'a storey Plan 2 in Hus A, its GlobalId in the tip');
      await waitFor(() => !right().querySelector('[data-structure-new]'), 5000, 'the form closed');
      // The row's button: Ny … on the storey, its rooms, then Avbryt closes the form without a step.
      menuOf(20).items().find((x) => x.id === 'structure-new-spaces').onSelect();
      await waitFor(() => right().querySelector('[data-structure-new="spaces"]'), 10000, 'Rum ur väggarna\'s form');
      /** @type {any} */ (right().querySelector('[data-structure-new-cancel]')).click();
      await waitFor(() => !right().querySelector('[data-structure-new]'), 5000, 'closed by Avbryt');
      assert.equal(right().querySelectorAll('[data-ai-changes] li').length, 1, 'still one step');
      // Bearbeta only looks, and has no button that would open an empty menu.
      await shell.activate('bearbeta'); await openStructure(root);
      await waitFor(() => root.querySelector('[data-model-structure-tree] [data-tree-row]') && !root.querySelector('[data-model-structure-tree] [data-structure-new-menu]'), 30000, 'the tree in Bearbeta without Ny …');
      const storeys = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu')); assert.ok(storeys.items().length && !storeys.items().some((x) => x.id === 'new'), 'and no Ny våning');
      await shell.activate('rita'); await waitFor(() => menuOf(20) && right().querySelector('[data-ai-changes] li'), 30000, 'back in Rita');
      // An assembly of the marked (PLAN 27 c): Vägg A marked in Struktur, then Ny … on Plan 1 makes it the assembly's part.
      if (writeTools.has('create_assembly')) {
        const rowOf = (re) => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => re.test(b.textContent || ''));
        const planRow = rowOf(/Plan 1/);
        const toggle = planRow && planRow.closest('[data-tree-row]') ? planRow.closest('[data-tree-row]').querySelector('[data-part="toggle"]') : null;
        if (toggle && toggle.getAttribute('aria-expanded') !== 'true') /** @type {HTMLElement} */ (toggle).click();
        const wall = /** @type {HTMLElement} */ (await waitFor(() => rowOf(/Vägg A/), 5000, 'Vägg A under Plan 1'));
        wall.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await waitFor(() => /Vägg A/.test(right().textContent || ''), 10000, 'Vägg A chosen');
        menuOf(20).items().find((x) => x.id === 'structure-new-assembly').onSelect();
        const asm = /** @type {HTMLElement} */ (await waitFor(() => right().querySelector('[data-structure-new="assembly"]'), 10000, 'the assembly\'s form'));
        assert.equal(asm.querySelector('[data-structure-new-taken]').getAttribute('data-structure-new-taken'), '1', 'the wall marked on the storey');
        /** @type {any} */ (asm.querySelector('[data-structure-new-add]')).click();
        await waitFor(() => right().querySelectorAll('[data-ai-changes] li').length === 2, 20000, 'the assembly in Ändringar');
        await waitFor(() => /Vägg A/.test(right().querySelector('[data-ai-changes]').textContent || '') && right().querySelector(`[data-ai-changes] [data-tip*="${guid(30)}"]`), 10000, 'of Vägg A by its name, the GlobalId in the tip');
      }
    } finally {
      const open = D.require('ui/menu').current();
      if (open && open.close) open.close();
      root.remove();
    }
    return 'ok';
  }, 120000);

  test('storey plan: Avmarkera lets go of a room chosen before an approval and of those Beklädnad has taken, and a finished covering leaves no room chosen for the next (P-853)', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (el) => (el.querySelector('button') || el).click(); let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      // Without the floor slab's form a click inside the walls takes the room, as at the course house's room 105.
      const text = D.require('tests/fixtures/drawing-house').ifcText().replace(/(=IFCSLAB\(.*,)#\d+(,'G1',\.BASESLAB\.\))/, '$1$$$2');
      assert.ok(text.includes(",$,'G1',.BASESLAB.)"), 'the fixture\'s floor');
      meta = await D.require('io/import').run(new File([text], 'rum.ifc'), { format: 'model' }, null, 'Rumhuset'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'in the store');
      shell.store.set({ selectedId: meta.id }); shell.activate('rita'); await waitFor(() => q('[data-model-frame] .dm-model-host canvas'), 60000, 'the 3D view');
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const view = () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }; await waitFor(view, 30000, 'the plan');
      const clear = () => q('dm-view-bar [data-view-tool="deselect"]'); const kitchen = [2, 4]; const bedroom = [8, 6];
      const choose = () => { const v = view(); const px = v.pixelOf(kitchen); assert.equal(v.pickAt(...px), v.spaceAt(...px), 'the room under the click'); v.map.dispatchEvent({ type: 'click', pixel: px, originalEvent: {} }); };
      await D.ensure(['ai']); const cmds = await shell.palette.collect(); const covering = () => cmds.find((c) => c.id === 'model-tool:covering').run();
      const off = () => press(q('[data-model-tool="covering"]'));
      const hosts = () => { const x = q('[data-model-tools-covering-hosts]'); return x ? x.getAttribute('data-model-tools-covering-hosts') : 'no tool'; };
      const steps = () => root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length;
      choose(); await waitFor(() => !clear().disabled, 5000, 'Avmarkera for the room');
      // The model comes back changed, as after an approval: the room is still chosen in the plan drawn anew.
      const old = view(); await D.require('data/ifc-edit').adopt(meta.id, new TextEncoder().encode(text.replace("'Balk'", "'Balk ny'")), { app: 'bonsai' });
      await waitFor(() => view() && view() !== old, 30000, 'the plan drawn anew'); await waitFor(() => !clear().disabled, 5000, 'Avmarkera still answers for the room');
      press(clear()); await waitFor(() => clear().disabled, 5000, 'let go'); covering(); await waitFor(() => hosts() !== 'no tool' && view().tool(), 30000, 'Beklädnad');
      assert.equal(hosts(), '0', 'it starts with no room');
      const take = (p) => view().tool().click(...view().pixelOf(p), {});
      take(kitchen); assert.equal(hosts(), '1', 'the room taken'); assert.ok(!clear().disabled, 'Avmarkera answers for what the tool has taken');
      press(clear()); await waitFor(() => hosts() === '0', 5000, 'the tool\'s room let go'); assert.ok(view().tool() && clear().disabled, 'and the tool stays');
      take(bedroom); assert.equal(hosts(), '1', 'the next room alone'); press(q('[data-model-tools-covering-make]')); await waitFor(() => steps() === 1 && hosts() === '0', 10000, 'its floor');
      // A room chosen before the tool is taken by it; with its floor made it is not taken once more.
      off(); await waitFor(() => !view().tool(), 5000, 'the tool let go'); choose(); await waitFor(() => !clear().disabled, 5000, 'the kitchen chosen');
      covering(); await waitFor(() => hosts() === '1', 5000, 'and taken'); press(q('[data-model-tools-covering-make]')); await waitFor(() => steps() === 2 && hosts() === '0', 10000, 'its floor');
      assert.ok(clear().disabled, 'nothing left to let go of');
      off(); await waitFor(() => !view().tool(), 5000, 'the tool let go again'); covering(); await waitFor(() => hosts() !== 'no tool', 5000, 'Beklädnad once more'); assert.equal(hosts(), '0', 'the kitchen is not there again');
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache(); if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
    return 'ok';
  }, 180000);

  test('storey plan: a covering placed upside down under a slab or tilted in a roof is drawn as it lies, and storeys of two buildings carry their building (the second round)', async (assert) => {
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('under.ifc','2026-12-19T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('" + guid(1) + "',$,'Under',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
      "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));', '#12=IFCDIRECTION((0.,0.,1.));',
      "#5=IFCSITE('" + guid(5) + "',$,'Tomt',$,$,#6,$,$,.ELEMENT.,$,$,$,$,$);", '#6=IFCLOCALPLACEMENT($,#10);',
      "#7=IFCRELAGGREGATES('" + guid(7) + "',$,$,$,#1,(#5));", "#8=IFCRELAGGREGATES('" + guid(8) + "',$,$,$,#5,(#13,#14));",
      "#13=IFCBUILDING('" + guid(13) + "',$,'Hus A',$,$,#15,$,$,.ELEMENT.,$,$,$);", '#15=IFCLOCALPLACEMENT(#6,#10);',
      "#14=IFCBUILDING('" + guid(14) + "',$,'Hus B',$,$,#16,$,$,.ELEMENT.,$,$,$);", '#16=IFCLOCALPLACEMENT(#6,#10);',
      "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT(#15,#10);',
      "#22=IFCBUILDINGSTOREY('" + guid(22) + "',$,'Plan 1',$,$,#23,$,$,.ELEMENT.,0.);", '#23=IFCLOCALPLACEMENT(#16,#10);',
      "#24=IFCRELAGGREGATES('" + guid(24) + "',$,$,$,#13,(#20));", "#26=IFCRELAGGREGATES('" + guid(26) + "',$,$,$,#14,(#22));",
      // Under a slab: the placement's Z axis points down, so the profile's Y runs to the storey's -Y.
      "#40=IFCCOVERING('" + guid(40) + "',$,'Under',$,$,#41,#44,$,.INSULATION.);", '#41=IFCLOCALPLACEMENT(#21,#42);', '#42=IFCAXIS2PLACEMENT3D(#11,#43,#46);',
      '#43=IFCDIRECTION((0.,0.,-1.));', '#46=IFCDIRECTION((1.,0.,0.));',
      '#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#45));', "#45=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#47));", '#47=IFCEXTRUDEDAREASOLID(#48,#10,#12,0.05);',
      '#48=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#50);', '#50=IFCPOLYLINE((#51,#52,#53,#54,#51));',
      '#51=IFCCARTESIANPOINT((0.,0.));', '#52=IFCCARTESIANPOINT((4.,0.));', '#53=IFCCARTESIANPOINT((4.,3.));', '#54=IFCCARTESIANPOINT((0.,3.));',
      // In a roof's plane at 30°: the profile's Y seen from above is cos 30° as long.
      "#60=IFCCOVERING('" + guid(60) + "',$,'Lutande',$,$,#61,#64,$,.INSULATION.);", '#61=IFCLOCALPLACEMENT(#21,#62);', '#62=IFCAXIS2PLACEMENT3D(#11,#63,#46);',
      '#63=IFCDIRECTION((0.,-0.5,0.8660254037844386));', '#64=IFCPRODUCTDEFINITIONSHAPE($,$,(#65));', "#65=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#47));",
      "#70=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(70) + "',$,$,$,(#40,#60),#20);",
      'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    const bytes = new TextEncoder().encode(text);
    const plan = await step.plan(bytes);
    const a = plan.storeys.find((x) => x.building === 'Hus A');
    assert.ok(a, 'the storey in Hus A by its building: ' + JSON.stringify(plan.storeys.map((x) => [x.name, x.building])));
    assert.deepEqual(plan.storeys.map((x) => x.building).sort(), ['Hus A', 'Hus B'], 'each storey with its building');
    const ring = (name) => { const o = a.outlines.find((x) => x.name === name); return o ? o.rings[0].map((p) => p.map((v) => Math.round(v * 1000) / 1000 + 0)) : null; };
    assert.deepEqual(ring('Under'), [[0, 0], [4, 0], [4, -3], [0, -3], [0, 0]], 'upside down: not mirrored over the X axis: ' + JSON.stringify(ring('Under')));
    assert.deepEqual(ring('Lutande'), [[0, 0], [4, 0], [4, 2.598], [0, 2.598], [0, 0]], 'tilted: as long as it is seen from above: ' + JSON.stringify(ring('Lutande')));
    const facts = await step.summary(bytes);
    assert.deepEqual(facts.storeys.map((x) => x.building).sort(), ['Hus A', 'Hus B'], 'the summary\'s storeys too, so that the tools and Vy name them building/storey');
    const tools = D.require('ui/bearbeta/model-tools');
    assert.deepEqual(facts.storeys.map((x) => tools.storeyKey(x, facts.storeys)).sort(), ['Hus A/Plan 1', 'Hus B/Plan 1'], 'and the tools name them so');
    const one = await step.summary(new TextEncoder().encode(PLAN));
    assert.ok(!('building' in one.storeys[0]), 'one building: no building on the storey');
  });

  test('Struktur chooses the IfcProject itself, and the inspector shows the chosen by IFC\'s kinds: attributes, relationships, properties (PLAN 18 a, B-191)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Projekthuset');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      // A wall chosen (as a hit in Söka chooses it): its class, name and GlobalId under Attribut, its storey under Relationer.
      const wallId = Number((await D.require('data/model').rowsOf(meta.id, "select id from data where typ = 'IfcWall' order by id limit 1"))[0].id);
      // B-194: a FireRating of the wall's own over its type's, and one the type alone gives, as the import writes them (kalla typ).
      await (await datasets.ensureOpen(meta.id)).engine.insertRows('_properties', ['id', 'uppsattning', 'namn', 'varde', 'tal', 'enhet', 'kalla'],
        [[wallId, 'Pset_Prov', 'FireRating', 'EI60', null, '', ''], [wallId, 'Pset_Prov', 'FireRating', 'EI30', null, '', 'typ'], [wallId, 'Pset_Prov', 'AcousticRating', 'R40', null, '', 'typ']]);
      shell.store.set({ selectedId: meta.id, openElement: { datasetId: meta.id, id: wallId } });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host .dm-model-canvas'), 30000, 'the 3D view');
      const right = () => /** @type {HTMLElement} */ (root.querySelector('.dm-right'));
      const kinds = () => Array.from(right().querySelectorAll('[data-model-kind]')).map((x) => x.getAttribute('data-model-kind'));
      await waitFor(() => kinds().includes('attributes') && kinds().includes('relations'), 8000, 'Attribut and Relationer');
      assert.equal(right().querySelector('[data-model-kind="attributes"]').textContent, t('model.kind.attributes'));
      const relations = /** @type {HTMLElement} */ (right().querySelector('[data-model-kind="relations"]').nextElementSibling);
      assert.ok(relations.textContent.includes('Plan 1'), 'the storey is a relationship: ' + relations.textContent);
      if (kinds().includes('properties') && kinds().includes('quantities')) assert.ok(kinds().indexOf('properties') < kinds().indexOf('quantities'), 'Egenskaper before Mängder');
      // What comes from the type, and what the element's own value overrides of it (B-194).
      await waitFor(() => kinds().includes('properties'), 8000, 'Egenskaper');
      const props = Array.from(right().querySelectorAll('details')).find((x) => (x.querySelector('summary') || {}).textContent === 'Pset_Prov');
      const said = props ? props.textContent : '';
      assert.ok(said.includes('EI60 ' + t('model.overrides.type')) && said.includes('EI30 ' + t('model.from.type.overridden')) && said.includes('R40 ' + t('model.from.type')), 'the type\'s, overridden and not: ' + said);
      // The IfcProject, which has no row in the table: chosen itself in Struktur, with Ändra.
      await openStructure(root);
      const row = (re) => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"], [data-model-structure-tree] button')).find((b) => re.test(b.textContent || ''));
      // The tree may be drawn anew while the structures are read: the row is clicked again, at most once a second, until it holds.
      let clicked = 0;
      await waitFor(() => {
        if (right().textContent.includes('IfcProject') && right().textContent.includes('Testprojekt')) return true;
        const r = row(/Testprojekt/);
        if (r && Date.now() - clicked > 1000) { clicked = Date.now(); /** @type {any} */ (r).click(); }
        return false;
      }, 15000, 'the project in the inspector');
      await waitFor(() => right().querySelector('[data-model-edit-element]'), 10000, 'Ändra for the project');
      return 'ok';
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);

  test('storey plan: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    created.length = 0;
    return 'ok';
  });

  test('storey plan: a road has a plan of its own in Bearbeta, with what lies in it, its parts faintly under it and what is drawn there (P-763)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc' });
    const [roadGuid, partGuid] = [m.G(), m.G()];
    const road = m.add(`IFCROAD('${roadGuid}',$,'E4',$,$,#${m.place(20, 5, 1)},$,$,.ELEMENT.,$)`);
    const part = m.add(`IFCROADPART('${partGuid}',$,'Körbana',$,$,#${m.place(30, 5, 1)},$,$,.ELEMENT.,.LONGITUDINAL.,.CARRIAGEWAY.)`);
    m.aggregate(m.site, [road]); m.aggregate(road, [part]);
    const mast = (x, y, z, name) => m.add(`IFCCOLUMN('${m.G()}',$,'${name}',$,$,#${m.place(x, y, z)},#${m.box(0.4, 0.4, 3)},$,$)`);
    const [inHouse, inRoad, inPart] = [mast(1, 1, 0, 'P1'), mast(23, 7, 1, 'M1'), mast(35, 7, 1, 'M2')];
    m.contain(m.storeys[0], [inHouse]); m.contain(road, [inRoad]); m.contain(part, [inPart]);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const until = async (fn, ms, what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timed out waiting for ' + what); await new Promise((r) => setTimeout(r, 50)); } };
    let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const file = new File([m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")], 'vag.ifc', { type: 'application/octet-stream' });
      id = (await importer.run(file, { format: 'model' }, null, 'Vägmodell')).id;
      await until(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id }); shell.activate('rita');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      await until(() => q('.dm-model-host dm-viewcube') && q('[data-model-tools-storey]'), 30000, 'the 3D view');
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const shown = (key) => until(() => { const el = q('[data-model-plan] .dm-model-plan-map'); return el && el._dmStorey && el._dmStorey.name === key ? el._dmStorey : null; }, 30000, 'the plan ' + key);
      const house = await shown('Plan 1');
      assert.deepEqual([inHouse, inRoad, inPart].map((x) => house.drawn().has(x)), [true, false, false]);
      assert.ok(house.belowShown() >= 2, 'the road and its part faintly under the storey (P-2612): ' + house.belowShown());
      const menu = () => q('[data-model-tools-storey]').items();
      assert.deepEqual(menu().filter((x) => !x.separator && x.id !== 'new').map((x) => x.label), ['Plan 1', 'E4', 'Körbana']);
      menu().find((x) => x.id === roadGuid).onSelect();
      const plan = await shown(roadGuid);
      assert.deepEqual([inHouse, inRoad, inPart].map((x) => plan.drawn().has(x)), [false, true, false], 'the road\'s own');
      assert.equal(q('.dm-model-plan-map').getAttribute('aria-label'), t('model.plan.canvas.facility', { name: 'E4' }));
      assert.equal(q('[data-model-tools-storey]').getAttribute('data-model-tools-storey'), roadGuid);
      await D.ensure(['ai']);
      q('[data-model-tools-group="build"]').items().find((x) => x.id === 'column').onSelect();
      const steps = () => root.querySelectorAll('[data-ai-changes] li').length;
      // Where a person can click: inside what the plan shows, however small the window is, once the tool's options have taken their place.
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const size = plan.map.getSize(); const at = [Math.round(size[0] * 0.6), Math.round(size[1] * 0.4)];
      plan.tool().move(at[0], at[1], {}); plan.tool().click(at[0], at[1], {});
      await until(() => steps() === 1, 20000, 'the step in Ändringar');
      const now = q('.dm-model-plan-map')._dmStorey;
      assert.ok(now && now.draftSeen(), `drafted in the road's plan: ${JSON.stringify({ same: now === plan, before: size, after: now && now.map.getSize(), drafted: now && now.drafted(), kinds: now && now.draftedKinds(), extent: now && now.map.getView().calculateExtent(now.map.getSize()) })}`);
      menu().find((x) => x.id === partGuid).onSelect();
      assert.ok((await shown(partGuid)).drawn().has(inPart));
      return 'ok';
    } finally {
      root.remove();
      if (id) await datasets.remove(id);
      draw.clearCache();
    }
  }, 120000);
})();
