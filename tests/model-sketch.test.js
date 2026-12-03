// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for modelling with the mouse (AD, ui/bearbeta/model-sketch): the storey's plane read from the placements, a click turned
 * into the storey's plane and snapped (a point drawn, the grid, 45° with Shift), the tools Vägg, Flytta and Ta bort making the
 * write tools' steps through a 3D view stubbed without WebGL, and the steps going into the AI panel's change set as the AI's do.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const step = D.require('data/ifc-step');
  let ds = null;

  /** A storey at (2, 0, 3) in a building at (10, 20, 0) turned 90°: in the world at (10, 22, 3), its X axis along Y. */
  const ROTATED = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('vriden.ifc','2026-12-03T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    '#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', "#3=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,$,#2);",
    '#10=IFCCARTESIANPOINT((10.,20.,0.));', '#11=IFCDIRECTION((0.,0.,1.));', '#12=IFCDIRECTION((0.,1.,0.));', '#13=IFCAXIS2PLACEMENT3D(#10,#11,#12);', '#14=IFCLOCALPLACEMENT($,#13);',
    '#15=IFCCARTESIANPOINT((2.,0.,3.));', '#16=IFCAXIS2PLACEMENT3D(#15,$,$);', '#17=IFCLOCALPLACEMENT(#14,#16);',
    "#18=IFCBUILDINGSTOREY('1YvctVUKr0kugbFTf53O9L',$,'Plan 2',$,$,#17,$,$,.ELEMENT.,3.);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('model sketch: the storey\'s plane from its placements, a point in it and back, and where a click snaps', async (assert) => {
    const sketch = D.require('ui/bearbeta/model-sketch');
    const facts = await step.summary(new TextEncoder().encode(ROTATED));
    const s = facts.storeys[0];
    assert.ok(s.frame, 'the storey has its plane');
    assert.deepEqual(s.frame.origin.map((v) => Math.round(v * 1000) / 1000), [10, 22, 3], 'its origin in the world');
    assert.equal(Math.round(s.frame.angle * 1000) / 1000, Math.round(Math.PI / 2 * 1000) / 1000, 'its X axis along the world\'s Y');
    const f = sketch.frameOf(s);
    const q = sketch.toStorey(f, [10, 25, 3]);
    assert.deepEqual(q.map((v) => Math.round(v * 1000) / 1000), [3, 0], 'three metres along the storey\'s X');
    assert.deepEqual(sketch.fromStorey(f, q).map((v) => Math.round(v * 1000) / 1000), [10, 25, 3], 'and back');
    assert.deepEqual(sketch.frameOf({ name: 'Gammal', elevation: 6 }), { origin: [0, 0, 6], angle: 0 }, 'a storey read before the plane was kept lies at its elevation');
    assert.deepEqual(sketch.onPlane({ origin: [1, 2, 10], direction: [0, 0, -1] }, 3), [1, 2, 3], 'a ray meets the storey\'s height');
    assert.equal(sketch.onPlane({ origin: [1, 2, 10], direction: [1, 0, 0] }, 3), null, 'a ray along the plane does not');
    assert.deepEqual(sketch.snap([1.03, 2.96], { grid: 0.1 }), { at: [1, 3], kind: 'grid' });
    assert.deepEqual(sketch.snap([1.03, 2.96], { grid: 0.1, points: [[1.1, 3.1]] }), { at: [1.1, 3.1], kind: 'point' }, 'a point drawn within reach wins');
    const angled = sketch.snap([3.1, 0.4], { grid: 0.5, from: [0, 0], ortho: true });
    assert.equal(angled.kind, 'angle'); assert.deepEqual(angled.at, [3, 0], 'Shift keeps the line along X at a length on the grid');
  });

  test('model sketch: Vägg, Flytta and Ta bort make the write tools\' steps, and they go into the AI panel\'s change set', async (assert) => {
    const sketch = D.require('ui/bearbeta/model-sketch');
    ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    const storeys = (await datasets.get(ds.id)).model.storeys;
    assert.ok(storeys.length && storeys[0].frame, 'the import keeps the storeys\' planes');
    // A 3D view without WebGL: a pixel is a decimetre of the model, seen from straight above; one element under (500, 500).
    const view = { picked: [], sketches: [], tool: null,
      rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (x === 500 && y === 500 ? 42 : null),
      cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch(sk) { this.sketches.push(sk); }, setTool(tl) { this.tool = tl; } };
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {} });
    document.body.appendChild(panel.el);
    const bar = sketch.create({ handle: () => view, storeys: () => storeys, add: (name, args) => panel.add(name, args) });
    document.body.appendChild(bar.el);
    try {
      bar.use('wall');
      assert.ok(view.tool, 'the view gives its clicks to the tool');
      assert.ok(bar.el.querySelector('[data-sketch-tool="wall"]').getAttribute('pressed') === 'true', 'Vägg is pressed');
      bar.tool.click(0, 0, {}); bar.tool.click(61, 2, {}); bar.tool.click(60, 41, {});
      const walls = panel.state.changeset.ops.filter((op) => op.tool === 'create_wall');
      assert.equal(walls.length, 2, 'two walls from three clicks');
      assert.deepEqual([walls[0].start, walls[0].end, walls[1].end], [[0, 0], [6.1, 0.2], [6, 4.1]], 'on the grid, the second from the end of the first');
      assert.equal(walls[0].storey, storeys[0].name);
      bar.tool.key({ key: 'Escape', preventDefault() {} });
      assert.equal(bar.state.chain.length, 0, 'Esc ends the chain');
      bar.tool.click(1, 1, {});
      assert.deepEqual(bar.state.chain, [[0, 0]], 'a new chain snaps to the corner drawn before');
      bar.finish();
      bar.use('move');
      bar.tool.click(500, 500, {});
      assert.deepEqual(view.picked, [42], 'the element to move is marked');
      bar.tool.click(10, 10, {}); bar.tool.click(30, 10, {});
      const moved = panel.state.changeset.ops.filter((op) => op.tool === 'transform_elements').pop();
      assert.ok(moved && moved.ids[0] === 42 && moved.dx === 2 && moved.dy === 0, 'moved two metres along the storey\'s X: ' + JSON.stringify(moved));
      bar.use('delete');
      bar.tool.click(500, 500, {});
      const gone = panel.state.changeset.ops.filter((op) => op.tool === 'delete_elements').pop();
      assert.ok(gone && gone.ids[0] === 42, 'the element to delete');
      assert.equal(panel.el.querySelectorAll('[data-ai-changes] li').length, panel.state.changeset.ops.length, 'the panel lists every step');
      bar.use('delete');
      assert.equal(view.tool, null, 'choosing the tool again gives the clicks back to the selection');
    } finally { bar.destroy(); panel.el.remove(); bar.el.remove(); }
  }, 30000);

  test('model sketch: cleanup', async () => { if (ds) await datasets.remove(ds.id); });
})();
