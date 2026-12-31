// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the handles in the 3D view (G7, viz/model-handles): the one wall chosen has a handle at each end of its axis, on the
 * storey's plane; a handle dragged hands its end to the modelling tools (ui/bearbeta/model-tools, Ändpunkter) and, let go, makes the
 * plan's step (`edit_element` with the end's new place in the storey's plane, in metres); the drag snaps to another wall's end as in
 * plan; Esc cancels without a step; a press let go where it was keeps the end grabbed; Enter on a handle grabs it. Own test model
 * in metres, drawn with WebGL as in the model tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const step = D.require('data/ifc-step');
  const imports = D.require('io/import');
  const datasets = D.require('data/datasets');
  const draw = D.require('viz/model-draw');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const guid = (n) => ('0Hndl' + String(n).padStart(17, '0'));
  /**
   * A storey at 0 m with two walls in metres, each with an axis and a body: V1 from (0, 0) to (4, 0), and V2 from (6.03, 0) to
   * (6.03, 3.07), whose ends lie off the 0.1 m grid, so that a snap to them is told from the grid's.
   */
  const MODEL = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('handtag.ifc','2026-12-19T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + guid(1) + "',$,'Handtag',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));',
    "#12=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#9,$,.MODEL_VIEW.,$);", "#13=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,#9,$,.GRAPH_VIEW.,$);",
    '#14=IFCDIRECTION((0.,0.,1.));',
    "#5=IFCBUILDING('" + guid(5) + "',$,'Hus',$,$,#6,$,$,.ELEMENT.,$,$,$);", '#6=IFCLOCALPLACEMENT($,#10);',
    "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT(#6,#10);',
    "#7=IFCRELAGGREGATES('" + guid(7) + "',$,$,$,#1,(#5));", "#8=IFCRELAGGREGATES('" + guid(8) + "',$,$,$,#5,(#20));",
    "#30=IFCWALL('" + guid(30) + "',$,'V1',$,$,#31,#34,$,.SOLIDWALL.);", '#31=IFCLOCALPLACEMENT(#21,#10);',
    '#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#35,#39));', "#35=IFCSHAPEREPRESENTATION(#13,'Axis','Curve2D',(#36));", '#36=IFCPOLYLINE((#37,#38));',
    '#37=IFCCARTESIANPOINT((0.,0.));', '#38=IFCCARTESIANPOINT((4.,0.));',
    "#39=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#50));", '#50=IFCEXTRUDEDAREASOLID(#51,#10,#14,3.);',
    '#51=IFCRECTANGLEPROFILEDEF(.AREA.,$,#52,4.,0.2);', '#52=IFCAXIS2PLACEMENT2D(#53,$);', '#53=IFCCARTESIANPOINT((2.,0.));',
    "#40=IFCWALL('" + guid(40) + "',$,'V2',$,$,#41,#44,$,.SOLIDWALL.);", '#41=IFCLOCALPLACEMENT(#21,#42);', '#42=IFCAXIS2PLACEMENT3D(#43,$,$);', '#43=IFCCARTESIANPOINT((6.03,0.,0.));',
    '#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#45,#49));', "#45=IFCSHAPEREPRESENTATION(#13,'Axis','Curve2D',(#46));", '#46=IFCPOLYLINE((#37,#47));', '#47=IFCCARTESIANPOINT((0.,3.07));',
    "#49=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#54));", '#54=IFCEXTRUDEDAREASOLID(#55,#10,#14,3.);',
    '#55=IFCRECTANGLEPROFILEDEF(.AREA.,$,#56,0.2,3.07);', '#56=IFCAXIS2PLACEMENT2D(#57,$);', '#57=IFCCARTESIANPOINT((0.,1.535));',
    "#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(90) + "',$,$,$,(#30,#40),#20);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('3D handles: a wall chosen has a handle at each end, and a drag moves that end with the plan\'s step, snapped (G7)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const handles = D.require('viz/model-handles');
    const bytes = new TextEncoder().encode(MODEL);
    const read = await step.plan(bytes);
    assert.deepEqual(read.storeys[0].axes.map((a) => [a.id, a.pts]), [[30, [[0, 0], [4, 0]]], [40, [[6.03, 0], [6.03, 3.07]]]], 'the walls\' axes in the storey\'s plane');
    const meta = await imports.run(new File([bytes], 'handtag.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Handtagshus');
    created.push(meta.id);
    const host = document.createElement('div');
    host.className = 'dm-model-host';
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null; let bar = null; let hs = null;
    try {
      hd = await draw.render(host, { datasetId: meta.id }, { navigation: true, label: 'test' });
      // Straight down without perspective, so that a point of the ground just past a wall is not under its top face.
      hd.setProjection('orthographic');
      hd.standardView('top');
      const steps = [];
      const grabbed = [];
      const done = [];
      const view = hd;
      bar = tools.create({ handle: () => view, storeys: () => read.storeys, planOf: () => read.storeys[0], add: (name, args) => { steps.push([name, args]); return { description: name + steps.length }; } });
      const theBar = bar;
      const snapWas = { on: bar.snapping.on, end: bar.snapping.kinds.end };
      bar.snapping.on = true; bar.snapping.kinds.end = true;
      // Wired as ui/bearbeta/model-view wires it: the tools take the end on the wall's storey, and go back to no tool after a drag.
      hs = handles.create(hd, { plan: () => read,
        grab: (id, end, at) => { grabbed.push([id, end, at.storey.name]); theBar.setStorey(at.storey.name); theBar.grab(id, at.axis, end); },
        done: (how) => { done.push(how); if (how !== 'held' && theBar.state.tool === 'ends') theBar.use(''); } });
      const shownHs = hs;
      const canvas = hd.renderer.domElement;
      const box = () => canvas.getBoundingClientRect();
      const mark = (end) => /** @type {HTMLElement} */ (host.querySelector(`[data-model-handle="${end}"]`));
      /** A pointer event at a pixel of the canvas, on an element (a handle) or the window. */
      const pointer = (target, type, px, extra = {}) => target.dispatchEvent(new PointerEvent(type, Object.assign({ pointerId: 7, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: box().left + px[0], clientY: box().top + px[1], bubbles: true, cancelable: true, composed: true }, extra)));
      /** Presses the handle at an end, drags it to a point of the storey's plane (through two moves) and lets go. */
      const dragTo = (end, q, opts = {}) => {
        const from = shownHs.shown().find((x) => x.end === end);
        const to = hd.screenOf([q[0], q[1], 0]);
        pointer(mark(end), 'pointerdown', [from.x, from.y]);
        pointer(window, 'pointermove', [(from.x + to[0]) / 2, (from.y + to[1]) / 2]);
        pointer(window, 'pointermove', to);
        if (opts.escape) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }
        pointer(window, 'pointerup', to);
      };

      assert.deepEqual(hs.shown(), [], 'nothing chosen, no handles');
      hd.select([30]);
      const two = await waitFor(() => (hs.shown().length === 2 ? hs.shown() : null), 5000, 'the handles');
      assert.deepEqual(two.map((x) => [x.id, x.end]), [[30, 'start'], [30, 'end']], 'a handle at each end of the wall chosen');
      for (const [x, q] of [[two[0], [0, 0, 0]], [two[1], [4, 0, 0]]]) {
        const px = hd.screenOf(q);
        assert.ok(Math.hypot(px[0] - x.x, px[1] - x.y) <= 1, `the ${x.end} handle where the axis ends on the storey's plane: ${JSON.stringify([x.x, x.y, px])}`);
      }
      // The area that takes the pointer: 20 px, and 44 px in the narrow layouts (touch).
      const hit = mark('start').getBoundingClientRect().width;
      assert.equal(Math.round(hit), globalThis.innerWidth < 1100 ? 44 : 20, 'the handle\'s area for the pointer, by the layout');
      hd.select([30, 40]);
      await waitFor(() => hs.shown().length === 0, 5000, 'no handles with two chosen');

      // A drag: the start moves to (-1, 0), along the wall's own line; one step, the plan's, in the storey's plane in metres.
      hd.select([30]);
      await waitFor(() => hs.shown().length === 2, 5000, 'the handles again');
      dragTo('start', [-1, 0]);
      assert.deepEqual(grabbed[0], [30, 'start', 'Plan 1'], 'the press hands the start to the tools on the wall\'s storey');
      assert.equal(steps.length, 1, 'one step when let go');
      const [name, args] = steps[0];
      assert.equal(name, 'edit_element', 'the step the plan\'s handle makes');
      assert.equal(args.id, 30);
      assert.ok(Array.isArray(args.start) && Math.abs(args.start[0] + 1) < 0.011 && Math.abs(args.start[1]) < 0.011 && !('end' in args), 'the start moved where the drag ended: ' + JSON.stringify(args));
      assert.deepEqual(done, ['placed']);
      assert.equal(bar.state.tool, '', 'after the drag the clicks go back to choosing');
      assert.equal(hd.tool(), null);

      // Snapped: the end let go near the end of the other wall's axis, off the grid and just past the wall's body (over the body, the
      // 3D view's corner of the element under the pointer comes first), lands on it exactly.
      hd.select([30]);
      await waitFor(() => hs.shown().length === 2, 5000, 'the handles for the snap');
      dragTo('end', [6.03 + 0.005, 3.07 + 0.04]);
      assert.equal(steps.length, 2, 'a second step');
      assert.deepEqual(steps[1][1], { id: 30, end: [6.03, 3.07] }, 'the end snapped to the other wall\'s end');

      // Esc during the drag: no step, and the tools let go.
      hd.select([30]);
      await waitFor(() => hs.shown().length === 2, 5000, 'the handles for Esc');
      dragTo('end', [2, 2], { escape: true });
      assert.equal(steps.length, 2, 'Esc makes no step, and the release after it neither');
      assert.equal(done[done.length - 1], 'cancelled');
      assert.equal(bar.state.tool, '', 'the tools let go');
      assert.ok(!hs.dragging());

      // A second finger put down during the drag: a pinch, which moves the view and never the wall (F878 a).
      hd.select([30]);
      await waitFor(() => hs.shown().length === 2, 5000, 'the handles for a pinch');
      const pinched = hs.shown().find((x) => x.end === 'end'); const finger = { pointerType: 'touch' };
      pointer(mark('end'), 'pointerdown', [pinched.x, pinched.y], finger); pointer(window, 'pointermove', [pinched.x + 30, pinched.y + 30], finger);
      pointer(canvas, 'pointerdown', [pinched.x + 120, pinched.y], { pointerType: 'touch', pointerId: 8, isPrimary: false });
      pointer(window, 'pointermove', [pinched.x + 60, pinched.y + 40], finger); pointer(canvas, 'pointerup', [pinched.x + 120, pinched.y], { pointerType: 'touch', pointerId: 8, isPrimary: false }); pointer(window, 'pointerup', [pinched.x + 60, pinched.y + 40], finger);
      assert.equal(steps.length, 2, 'two fingers make no step'); assert.equal(done[done.length - 1], 'cancelled'); assert.equal(bar.state.tool, '', 'and the tools let go');

      // A press let go where it was keeps the end grabbed: the next point given places it, as in plan.
      hd.select([30]);
      await waitFor(() => hs.shown().length === 2, 5000, 'the handles for a press');
      const at = hs.shown()[0];
      pointer(mark('start'), 'pointerdown', [at.x, at.y]);
      pointer(window, 'pointerup', [at.x, at.y]);
      assert.equal(done[done.length - 1], 'held');
      assert.equal(steps.length, 2, 'no step yet');
      assert.ok(bar.state.tool === 'ends' && bar.state.end === 'start' && hd.tool(), 'Ändpunkter holds the start');
      hd.tool().click(...hd.screenOf([0, -2, 0]), { target: canvas });
      assert.ok(steps.length === 3 && Math.abs(steps[2][1].start[1] + 2) < 0.011, 'the next click places it: ' + JSON.stringify(steps[2]));
      bar.use('');

      // Enter on a handle (a click with no pointer) grabs it from the keyboard.
      hd.select([30]);
      await waitFor(() => hs.shown().length === 2, 5000, 'the handles for the keyboard');
      mark('end').click();
      assert.ok(bar.state.tool === 'ends' && bar.state.end === 'end', 'the end grabbed from the keyboard');
      bar.use('');
      bar.snapping.on = snapWas.on; bar.snapping.kinds.end = snapWas.end;
    } finally {
      if (hs) hs.destroy();
      if (bar) bar.destroy();
      if (hd) hd.destroy();
      host.remove();
    }
    assert.equal(host.querySelector('[data-model-handles]'), null, 'the handles go with the view');
    return 'ok';
  }, 120000);

  test('3D handles: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    created.length = 0;
    draw.clearCache();
    return 'ok';
  });
})();
