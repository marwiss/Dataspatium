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
    assert.deepEqual(s.unread, {}, 'nothing left unread, the grid neither');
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
      assert.deepEqual([s.kind, view.toPlan(s.at).map((v) => Math.round(v * 1000) / 1000)], ['cross', [6, 0]], 'where two grid lines cross');
      assert.equal(view.pickAt(...view.pixelOf([0, 5])), null, 'a grid line is no element');
      const bar = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}) });
      document.body.appendChild(bar.el);
      try {
        bar.use('measure');
        bar.tool.move(...view.pixelOf([1.2, 4]), {});
        assert.equal(bar.el.querySelector('[data-model-tools-measure]').textContent, t('model.edit.measure.grid', { tag: 'A', distance: i18n.formatNumber(1.2) }), 'Mät gives the point’s distance to the grid line');
      } finally { bar.destroy(); bar.el.remove(); }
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
      assert.deepEqual(olStorey.draftOf({ tool: 'create_roof', ref: 'new-11', shape: 'gable', outline: [[0, 0], [4, 0], [4, 3]] }), [{ outline: [[0, 0], [4, 0], [4, 3]], ref: 'new-11' }], 'a roof as its outline');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-12', ifc_class: 'IfcStair', at: [0, 0], shape: null, stair: { width: 1, end: [0, 4] } }), [{ part: [[-0.5, 0], [-0.5, 4], [0.5, 4], [0.5, 0]], ref: 'new-12' }], 'a straight stair as its band');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-13', ifc_class: 'IfcStair', at: [0, 0], rotation: 90, shape: null, stair: { width: 1, turn: 'left', end: null } }), [], 'a turning stair waits for the preview');
      assert.deepEqual(olStorey.draftOf({ tool: 'create_element', ref: 'new-14', ifc_class: 'IfcRailing', at: null, shape: null, railing: { path: [[0, 0], [2, 0], [2, 2]], rail: 0.1 } }).map((x) => x.part),
        [[[0, 0.05], [2, 0.05], [2, -0.05], [0, -0.05]], [[1.95, 0], [1.95, 2], [2.05, 2], [2.05, 0]]], 'a railing as a band per run');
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

  test('storey plan: 2D in Bearbeta shows a storey in plan, chooses in it, models on it with the tools and goes back to 3D', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      // Two walls of 4 × 0.2 m on each storey, centred at x = 0 and x = 5 m (tests/fixtures/ifc-fixture.js).
      const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Planvyhuset');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      assert.deepEqual(sel.options.map((o) => o.value), ['', 'Plan 1', 'Plan 2'], '3D and the storeys');
      await waitFor(() => root.querySelector('.dm-model-host .dm-model-canvas'), 30000, 'the 3D view');
      // The tabs 3D, Tabell and Struktur (B-144): Struktur shows the spatial structure as a tree beside the building, and a storey
      // chosen in it marks its elements.
      const viewTabs = /** @type {any} */ (root.querySelector('[data-view-tabs]'));
      assert.deepEqual(viewTabs.tabs.map((x) => x.id), ['model:3d', 'model:2d', 'table', 'model:structure'], '3D, 2D, Tabell, Struktur');
      viewTabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:structure' } }));
      const choose = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-structure] [data-model-structure-choose]'), 30000, 'the structures read'));
      assert.equal(choose.value, 'spatial', 'the spatial structure first');
      assert.ok(root.querySelector('[data-model-pane] .dm-model-canvas'), 'the building stays beside the tree');
      const storeyRow = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"], [data-model-structure-tree] button')).find((b) => /Plan 1/.test(b.textContent || '')), 10000, 'Plan 1 in the tree');
      /** @type {any} */ (storeyRow).click();
      await waitFor(() => { const right = root.querySelector('.dm-right'); return right && /Vägg 1\.[12]|Bjälklag ÅÄÖ/.test(right.textContent); }, 8000, 'an element of Plan 1 chosen');
      viewTabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } }));
      await waitFor(() => root.querySelector('[data-model-structure]').hidden, 5000, 'the tree hidden with 3D alone');
      sel.value = 'Plan 1';
      sel.dispatchEvent(new Event('change'));
      const mapEl = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan'));
      const view = await waitFor(() => mapEl._dmStorey, 10000, 'the plan drawn');
      assert.equal(view.name, 'Plan 1');
      const box3d = /** @type {HTMLElement} */ (root.querySelector('.dm-model-pane > .dm-model-host:not(.dm-model-plan)'));
      assert.ok(box3d.hidden, 'the 3D view gives way');
      for (const name of ['[data-model-isolate]', '[data-model-section]', '[data-model-ortho]', '[data-model-nav]']) assert.ok(root.querySelector(name).hasAttribute('disabled'), name + ' is off in plan');
      assert.equal(view.drawn().size, 3, 'two walls and the slab on Plan 1');
      // A click in the outline of Vägg 1.2 chooses it, and its row in the table.
      const at = view.pixelOf([5, 0]);
      const wall = view.pickAt(at[0], at[1]);
      assert.ok(wall, 'the wall is under the click');
      // What the wall lacks by the latest IDS check here shows under it in the inspector (PLAN 25 step 7 f).
      const validation = D.require('data/ifc-validation');
      const wallRow = await D.require('data/model').element(meta.id, wall);
      const COLS = ['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak'].map((name) => ({ name }));
      await validation.record(meta.id, 'ids', validation.localResult('ids', { columns: COLS, rows: [['Väggar har brandklass', 'Pset_WallCommon.FireRating', 'underkänd', wallRow.guid, 'IfcWall', 'Vägg 1.2', 'Egenskapen saknas'], ['Väggar har brandklass', 'Pset_WallCommon.FireRating', 'godkänd', 'x'.repeat(22), 'IfcWall', 'Vägg 1.1', null]], summary: { specifications: 1, checks: 2, checks_pass: 1, checks_fail: 1 } }, { file: 'krav.ids' }));
      view.map.dispatchEvent({ type: 'click', pixel: at, originalEvent: {} });
      await waitFor(() => { const right = root.querySelector('.dm-right'); return right && right.textContent.includes('Vägg 1.2'); }, 8000, 'the wall chosen in the inspector');
      const lacks = await waitFor(() => root.querySelector('[data-model-requirements]'), 8000, 'what the wall lacks');
      assert.equal(lacks.getAttribute('data-model-requirements'), '1');
      assert.ok(lacks.textContent.includes('Väggar har brandklass: Pset_WallCommon.FireRating – Egenskapen saknas') && lacks.textContent.includes('krav.ids'), lacks.textContent);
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
      assert.ok(text.includes('Plan 1') && text.includes('(0, 3)') && text.includes('(4, 3)'), 'from (0, 3) to (4, 3) on Plan 1: ' + text);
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
      assert.ok(root.querySelector('[data-changes-panel]').textContent.includes(t('changes.title')), 'the card is called Ändringar');
      root.querySelector('[data-model-ai-toggle]').querySelector('button').click();
      await waitFor(() => root.querySelector('[data-ai-panel]'), 30000, 'Fråga AI beside the card');
      assert.equal(root.querySelectorAll('[data-changes-panel]').length, 1, 'one card Ändringar, not one in the AI too');
      assert.ok(!root.querySelector('[data-ai-panel] [data-ai-changeset]'), 'the change set is not drawn in the AI panel');
      root.querySelector('[data-model-ai-toggle]').querySelector('button').click();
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
      shell.activate('bearbeta');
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
      const viewTabs = /** @type {any} */ (root.querySelector('[data-view-tabs]'));
      viewTabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:structure' } }));
      const row = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"], [data-model-structure-tree] button')).find((b) => /Hus A/.test(b.textContent || '')), 30000, 'Hus A in the tree');
      /** @type {any} */ (row).click();
      const right = () => /** @type {HTMLElement} */ (root.querySelector('.dm-right'));
      await waitFor(() => /IfcBuilding/.test(right().textContent || ''), 10000, 'the building chosen').catch((err) => { throw new Error(err.message + ': ' + (right().textContent || '').slice(0, 300)); });
      assert.ok(right().querySelector('[data-model-edit-element]'), 'with Ändra');
      viewTabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } }));
    } finally { root.remove(); }
    return 'ok';
  }, 90000);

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

  test('storey plan: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    created.length = 0;
    return 'ok';
  });
})();
