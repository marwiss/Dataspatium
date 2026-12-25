// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a dimension of the model chosen (P-651): Flytta moves it in its storey's plane as an element, and Kopiera makes it once
 * more at the new place, since the core copies no annotation, also turned and on a storey whose plane is turned.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('dimension tools: a dimension in the model is moved and copied, each a step (P-651)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const fixture = D.require('tests/shape-fixture'); const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools');
    const read = await D.require('data/ifc-step').plan(fixture.bytes()); const plan = read.storeys[0]; const dim = plan.dimensions[0];
    assert.deepEqual([dim.id, dim.name, dim.world], [fixture.IDS.dimension, 'Hall', [[0, 0, 0], [6, 0, 0]]]);
    assert.deepEqual([tools.ownTools({ type: 'IfcAnnotation', points: dim.world }), tools.ownTools({ type: 'IfcAnnotation' })], [['move', 'copy', 'delete'], ['delete']], 'another annotation is only removed');
    // On the storey as it is, and on one turned a quarter with its origin at (1, 2).
    for (const [frame, moved, copied, turned] of /** @type {any[]} */ ([
      [plan.frame, [2, 1], [[2, 1, 0], [8, 1, 0]], [[2, 1, 0], [2, 7, 0]]],
      [{ origin: [1, 2, 3], angle: Math.PI / 2 }, [2, 1], [[-1, 2, 0], [5, 2, 0]], [[-1, 2, 0], [-1, 8, 0]]],
    ])) {
      const cs = writeTools.create('build'); let marked = [dim.id];
      const st = Object.assign({}, plan, { frame }); const base = tools.toStorey(tools.frameOf(st), [0, 0, 3]);
      const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, snapIn3d: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
      const bar = tools.create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => marked, setMarked: (ids) => { marked = ids; },
        chosen: () => (marked.length ? { id: dim.id, type: 'IfcAnnotation', name: dim.name, points: dim.world, storey: st.name, axis: null, outline: null, whole: false } : null) });
      document.body.appendChild(bar.el);
      const was = bar.snapping.on; bar.snapping.on = false;
      try {
        const f = tools.frameOf(st);
        const go = (name) => { bar.el.querySelector(`[data-model-own-tool="${name}"]`).click(); for (const q of [base, [base[0] + 2, base[1] + 1]]) { const p = tools.fromStorey(f, q); bar.tool.click(p[0], p[1], {}); } return cs.ops[cs.ops.length - 1]; };
        const near = (a, b, text) => assert.ok(JSON.stringify(a.flat().map((v) => Math.round(v * 1000) / 1000 || 0)) === JSON.stringify(b.flat()), `${text}: ${JSON.stringify(a)}`);
        const m = go('move');
        assert.deepEqual([m.tool, m.ids], ['transform_elements', [dim.id]]); near([[m.dx, m.dy]], [moved], 'moved in the storey\'s plane');
        assert.deepEqual(marked, [dim.id], 'it stays chosen');
        const c = go('copy');
        assert.deepEqual([c.tool, c.container, c.name], ['create_dimension', st.name, 'Hall']); near(c.points, copied, 'the copy where it was put');
        bar.state.copyAngle = 90; near(go('copy').points, turned, 'and turned about the point it was taken by');
      } finally { bar.snapping.on = was; bar.destroy(); bar.el.remove(); }
    }
    return 'ok';
  }, 60000);
})();
