// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Drawing in a storey's plan: snapping to the middle of columns and to the edges of doors and windows, tracking from earlier corners
 * and Ortho (P-540, viz/plan-track), guide lines (P-541, data/plan-guides and ui/bearbeta/help-lines) and the distance to the wall
 * beside a wall (P-542, ui/bearbeta/wall-gap).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const square = (x, y, w, d) => [[[x, y], [x + w, y], [x + w, y + d], [x, y + d], [x, y]]];

  /** The tools over a view seen from above, a pixel a centimetre, so that ten pixels are a decimetre; `more` goes to the tools. */
  function toolsOf(more = {}, viewMore = {}) {
    const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools');
    const cs = writeTools.create('drafting');
    const view = Object.assign({ tool: null, picked: [], sketch: /** @type {any} */ (null), rayIfc: (x, y) => ({ origin: [x / 100, y / 100, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null,
      select(ids) { this.picked = ids; }, setSketch(sk) { this.sketch = sk; }, setTool(tl) { this.tool = tl; } }, viewMore);
    const bar = tools.create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args) }, more));
    document.body.appendChild(bar.el);
    const was = { on: bar.snapping.on, ortho: bar.snapping.ortho, kinds: Object.assign({}, bar.snapping.kinds) };
    bar.snapping.on = true; bar.snapping.ortho = false; for (const k of Object.keys(bar.snapping.kinds)) bar.snapping.kinds[k] = true;
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return { bar, view, cs, q, op: () => cs.ops[cs.ops.length - 1], move: (x, y, ev = {}) => bar.tool.move(x * 100, y * 100, ev), click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x * 100, y * 100, {}); },
      key: (key) => bar.tool.key(new KeyboardEvent('keydown', { key })), set: (sel, value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('change')); },
      done: () => { if (bar.snapping.ortho !== was.ortho) bar.toggleOrtho(); Object.assign(bar.snapping, was); bar.destroy(); bar.el.remove(); } };
  }

  test('plan drafting: a column\'s middle, the edges of doors and windows and what lies in line with earlier corners are targets (P-540)', (assert) => {
    const track = D.require('viz/plan-track'); const snap = D.require('viz/plan-snap');
    const segs = snap.segmentsOf({ outlines: [{ type: 'IfcColumn', rings: square(0, 0, 0.4, 0.4) }, { type: 'IfcDoor', rings: square(2, 0, 1, 0.1) }] });
    assert.deepEqual(snap.near(segs, [0.21, 0.22], 0.1, null, null), { at: [0.2, 0.2], kind: 'centre', from: 'column' }, 'the middle of the column');
    assert.equal(snap.near(segs, [0.21, 0.22], 0.1, null, { centre: false }), null, 'not when it is turned off');
    assert.deepEqual(snap.near(segs, [2.02, -0.02], 0.1, null, null), { at: [2, 0], kind: 'end', from: 'opening' }, 'the edge of the door');
    assert.equal(track.centreOf([[[0, 0], [1, 1]]]), null, 'a line has no middle of a section');
    assert.deepEqual(track.track([[0, 0], [5, 3]], [5.03, 0.04], 0.1), { at: [5, 0], kind: 'track', base: [5, 3], bases: [[5, 3], [0, 0]], fixed: true }, 'where the lines from two corners meet');
    assert.equal(track.track([[5, 3]], [5.03, 3.04], 0.1), null, 'at the corner itself there is nothing to track');
    assert.deepEqual(track.track([[5, 3]], [4.96, 0.3], 0.1, { from: [0, 0], step: 90 }).at, [5, 0], 'along Ortho as far as the corner');
    const seen = track.memory();
    for (let i = 0; i < 5; i++) seen.see('Plan 1', [i, 0]);
    assert.deepEqual([seen.of('Plan 1'), seen.of('Plan 2')], [[[2, 0], [3, 0], [4, 0]], []], 'the last three corners, of their storey');
  });

  test('plan drafting: a wall tracks from a corner passed, and Ortho (F8) keeps it along the axes and is kept (P-540)', async (assert) => {
    await ai();
    const x = toolsOf({ planOf: () => ({ outlines: [{ type: 'IfcWall', rings: square(3.07, 5, 0.2, 2) }] }) });
    try {
      x.bar.use('wall');
      x.move(3.08, 5.01);
      assert.equal(x.bar.state.snapped, 'end', 'the corner is passed');
      x.move(1, 5.03);
      assert.equal(x.bar.state.snapped, 'track', 'straight beside it');
      assert.deepEqual(x.bar.state.hover, [0.97, 5], 'in line with the corner, at the grid step from it');
      assert.equal(x.view.sketch.guides.length, 1, 'with a dashed line from it');
      x.click([1, 1]);
      x.key('F8');
      assert.ok(x.bar.snapping.ortho, 'F8 turns Ortho on');
      x.move(2.2, 1.6);
      assert.deepEqual([x.bar.state.snapped, x.bar.state.hover], ['ortho', [2.3, 1]], 'the nearest axis, at the length of the pointer');
      x.move(1.9, 2, { shiftKey: true });
      assert.equal(x.bar.state.snapped, 'angle', 'Shift still gives 45°');
      x.click([3.05, 1.6]);
      assert.deepEqual([x.op().start, x.op().end], [[1, 1], [3.07, 1]], 'and the wall ends under the corner');
      assert.equal(JSON.parse(localStorage.getItem('dataspatium.snap') || '{}').ortho, true, 'kept to the next time');
      x.key('F8');
      assert.equal(x.bar.snapping.ortho, false);
    } finally { x.done(); }
  }, 30000);

  test('plan drafting: guide lines through two points, parallel, at an angle and halving a corner are snapped to and never become steps (P-541)', async (assert) => {
    await ai();
    const guides = D.require('data/plan-guides'); const snap = D.require('viz/plan-snap');
    const round = (g) => g && [g.at.map((v) => Math.round(v * 1000) / 1000), g.dir.map((v) => Math.round(v * 1000) / 1000)];
    assert.deepEqual(round(guides.parallel([[0, 0], [4, 0]], [2, -3], 1.5)), [[0, -1.5], [1, 0]], 'the distance on the side of the point');
    assert.deepEqual(round(guides.parallel([[0, 0], [4, 0]], [2, -3])), [[2, -3], [1, 0]], 'or through the point');
    assert.deepEqual(round(guides.bisector([[0, 0], [4, 0]], [[1, 1], [1, 5]], [3, 0], [1, 4])), [[1, 0], [0.707, 0.707]], 'the corner clicked in is halved');
    assert.deepEqual(round(guides.bisector([[0, 0], [4, 0]], [[0, 2], [4, 2]], [1, 0], [1, 2])), [[0, 1], [1, 0]], 'the middle of two parallel lines');
    assert.equal(guides.through([1, 1], [1, 1]), null, 'one point gives no line');
    assert.deepEqual(guides.read({ 'Plan 1': [{ at: [0, 0], dir: [2, 0] }, { at: ['x', 0], dir: [1, 0] }, null], 'Plan 2': 'x' }), { 'Plan 1': [{ at: [0, 0], dir: [1, 0] }] }, 'what is no line is left out when read');
    const piece = snap.guidePiece(guides.ends(/** @type {any} */ (guides.angled([0, 1], 0))));
    assert.deepEqual([snap.near([piece], [3, 1.04], 0.1, null, null), (snap.near([piece, [[2, 0], [2, 5]]], [2.02, 1.03], 0.1, null, null) || {}).kind], [{ at: [3, 1], kind: 'on', from: 'guide' }, 'cross'], 'a point on it, and where it crosses a line');
    const x = toolsOf({ planOf: () => ({ axes: [{ pts: [[0, 0], [6, 0]] }] }) });
    try {
      x.bar.use('guideline');
      assert.equal(x.q('[data-model-tools-step]').getAttribute('data-model-tools-step'), 'model.edit.guideline.step.first');
      x.click([1, 2], [1, 3]);
      assert.equal(x.q('[data-model-guidelines]').getAttribute('data-model-guidelines'), '1');
      x.set('[data-model-tools-guideline="way"]', 'parallel');
      x.click([3, 0.5]);
      assert.ok(x.q('[data-model-tools-error]').textContent, 'no line there is said');
      x.set('[data-model-tools-guideline="distance"]', '1,25');
      x.click([3, 0.02], [3, 2]);
      assert.equal(x.q('[data-model-guidelines]').getAttribute('data-model-guidelines'), '2');
      x.bar.use('wall');
      x.move(1.04, 1.21);
      assert.deepEqual([x.bar.state.snapped, x.bar.state.hover], ['cross', [1, 1.25]], 'the wall snaps where the two guide lines cross');
      assert.ok(x.view.sketch.guides.length >= 2, 'both drawn in 3D while a tool is at work');
      assert.equal(x.cs.ops.length, 0, 'and no step was made');
      x.bar.use('wall');
      assert.equal(((x.view.sketch || {}).guides || []).length, 0, 'and none in 3D once the tool is put away');
      x.bar.use('guideline');
      x.bar.tool.key(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
      assert.equal(x.q('[data-model-guidelines]').getAttribute('data-model-guidelines'), '1', 'Ctrl+Z takes the last guide line back');
      x.q('[data-model-guideline-remove="0"]').click();
      assert.equal(x.q('[data-model-guidelines]'), null);
    } finally { x.done(); }
  }, 30000);

  test('plan drafting: the distance to the wall beside the wall chosen, typed, moves it straight across, steps not yet approved counted (P-542)', async (assert) => {
    await ai();
    const gap = D.require('ui/bearbeta/wall-gap');
    const wall = (id, x, y, w, d, type = 'IfcWall') => ({ axis: { id, guid: 'g' + id, type, pts: w > d ? [[x, y + d / 2], [x + w, y + d / 2]] : [[x + w / 2, y], [x + w / 2, y + d]] }, outline: { id, type, rings: square(x, y, w, d) } });
    const list = [wall(1, 0, 0, 6, 0.2), wall(2, 1, 3.2, 3, 0.1), wall(3, 0, 6, 6, 0.2), wall(4, 0, 0, 0.2, 6), wall(5, 7, 4, 3, 0.2)];
    const plan = { axes: list.map((x) => x.axis), outlines: list.map((x) => x.outline) };
    const of = (id, ops) => gap.gaps(plan, id, ops).map((g) => [g.side, g.gap, g.id]);
    assert.deepEqual(of(2), [[1, 2.7, 3], [-1, 3, 1]], 'between the faces, on both sides; not a wall across or one beside nothing of it');
    assert.deepEqual([gap.way([0, 0], [40, 90], true), gap.way([0, 0], [40, 90], true, true), gap.way([0, 0], [-40, -90], true, true)], ['down', 'right', 'left'], 'in 3D a measure along the floor is never up or down');
    assert.deepEqual(of(1), [[1, 3, 2]], 'the nearest first, nothing on the other side');
    assert.deepEqual(of(4), [], 'no wall runs along the short one');
    assert.deepEqual(of(2, [{ tool: 'transform_elements', ids: [2], dx: 0, dy: 0.5, dz: 0 }, { tool: 'transform_elements', ids: ['g3'], dx: 0, dy: 0.1, dz: 0 }]), [[1, 2.3, 3], [-1, 3.5, 1]], 'steps not yet approved count, by id and by GlobalId');
    assert.deepEqual(of(2, [{ tool: 'rotate_elements', ids: [2], angle: 10 }]), [], 'a wall turned by a step waits for the preview');
    // The tools draw their strip once while they are made, before there is any change set.
    let x = /** @type {any} */ (null);
    x = toolsOf({ planOf: () => plan, chosen: () => ({ id: 2, type: 'IfcWall', storey: 'Plan 1', axis: list[1].axis.pts }), pending: () => (x ? x.cs.ops : []) });
    try {
      x.bar.render();
      const field = () => x.q('[data-model-wall-gap="-1"]');
      assert.equal(field().value, '3');
      field().dispatchEvent(new Event('focusin'));
      assert.equal(x.view.sketch.lines.length, 1, 'the measure is drawn while its field has the focus');
      field().value = '2,4'; field().dispatchEvent(new Event('change'));
      assert.deepEqual([x.op().tool, x.op().ids, x.op().dx, x.op().dy], ['transform_elements', [2], 0, -0.6], 'toward the wall below');
      assert.equal(field().value.replace('.', ','), '2,4', 'and the field shows the new measure');
      field().value = '-1'; field().dispatchEvent(new Event('change'));
      assert.ok(field().getAttribute('error') && x.cs.ops.length === 1, 'a measure below zero is refused at the field');
    } finally { x.done(); }
  }, 30000);

  test('plan drafting: the corner of a wall wins over the point of its axis when the pointer is on it, and what is undone or given up is not snapped to (G14)', async (assert) => {
    await ai();
    const { snap } = D.require('ui/bearbeta/model-tools');
    const corner = [{ at: [-0.1, -0.1], kind: 'end' }];
    assert.deepEqual(snap([-0.1, -0.09], { grid: 0.1, drawn: [[0, 0]], targets: corner, reach: 0.2 }), { at: [-0.1, -0.1], kind: 'end' }, 'the nearest of the corner and a point drawn before');
    assert.deepEqual(snap([-0.02, -0.01], { grid: 0.1, drawn: [[0, 0]], targets: corner, reach: 0.2 }), { at: [0, 0], kind: 'point' });
    assert.equal(snap([-0.04, -0.07], { grid: 0.1, points: [[0, 0]], targets: corner, reach: 0.2 }).kind, 'point', 'a line is closed on its own start from beside it');
    assert.equal(snap([-0.1, -0.09], { grid: 0.1, points: [[0, 0]], targets: corner, reach: 0.2 }).kind, 'end', 'but not from the very corner');
    const x = toolsOf();
    try {
      x.bar.use('wall'); x.click([1, 1], [4, 1]); x.bar.finish();
      const kindAt = (a, b) => { x.move(a, b); return x.bar.state.snapped; };
      assert.deepEqual([kindAt(1.03, 1.04), kindAt(4.03, 1.04)], ['point', 'point'], 'the ends of the wall made');
      x.click([6, 6]); x.bar.finish();
      assert.equal(kindAt(6.03, 6.04), 'grid', 'a line given up after one point leaves nothing');
      x.q('[data-model-tools-undo]').click(); x.bar.finish();
      assert.deepEqual([x.cs.ops.length, kindAt(1.03, 1.04), kindAt(4.03, 1.04)], [0, 'grid', 'grid'], 'nor does a wall taken back');
    } finally { x.done(); }
  }, 30000);

  test('plan drafting: the text of a locked length goes with the point it held for (G28)', async (assert) => {
    await ai();
    const over = document.createElement('div'); document.body.appendChild(over);
    const x = toolsOf({ overlay: () => over });
    try {
      x.bar.use('wall'); x.click([1, 1]); x.move(3, 1);
      for (const k of ['8', 'Tab']) x.key(k);
      x.move(3.5, 1);
      const dim = () => /** @type {any} */ (over.querySelector('.dm-snap-mark-dim'));
      const locked = () => !!dim() && !dim().hidden && dim().getAttribute('data-model-snap-typed') === 'locked';
      assert.ok(locked(), 'locked while the point is not given'); assert.ok(/** @type {any} */ (over.querySelector('.dm-snap-mark-name')).hidden, 'the padlock says so, not a word too');
      x.click([3.5, 1]);
      assert.deepEqual([x.op().end, locked(), x.bar.state.hover], [[9, 1], false, [3.5, 1]], 'the wall is 8 m, and the pointer is free again');
      // Hidden is hidden also when the last it said was a lock (its own display went before).
      const last = dim(); last.setAttribute('data-model-snap-typed', 'locked'); last.hidden = true;
      assert.equal(getComputedStyle(last).display, 'none', 'no empty padlock stays');
    } finally { x.done(); over.remove(); }
  }, 30000);
})();
