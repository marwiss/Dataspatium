// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for modelling with the mouse (AD, B-107, ui/bearbeta/model-tools): the storey's plane read from the placements, a click turned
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

  test('model tools: the storey\'s plane from its placements, a point in it and back, and where a click snaps', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const facts = await step.summary(new TextEncoder().encode(ROTATED));
    const s = facts.storeys[0];
    assert.ok(s.frame, 'the storey has its plane');
    assert.deepEqual(s.frame.origin.map((v) => Math.round(v * 1000) / 1000), [10, 22, 3], 'its origin in the world');
    assert.equal(Math.round(s.frame.angle * 1000) / 1000, Math.round(Math.PI / 2 * 1000) / 1000, 'its X axis along the world\'s Y');
    const f = tools.frameOf(s);
    const q = tools.toStorey(f, [10, 25, 3]);
    assert.deepEqual(q.map((v) => Math.round(v * 1000) / 1000), [3, 0], 'three metres along the storey\'s X');
    assert.deepEqual(tools.fromStorey(f, q).map((v) => Math.round(v * 1000) / 1000), [10, 25, 3], 'and back');
    assert.deepEqual(tools.frameOf({ name: 'Gammal', elevation: 6 }), { origin: [0, 0, 6], angle: 0 }, 'a storey read before the plane was kept lies at its elevation');
    assert.deepEqual(tools.onPlane({ origin: [1, 2, 10], direction: [0, 0, -1] }, 3), [1, 2, 3], 'a ray meets the storey\'s height');
    assert.equal(tools.onPlane({ origin: [1, 2, 10], direction: [1, 0, 0] }, 3), null, 'a ray along the plane does not');
    assert.deepEqual(tools.snap([1.03, 2.96], { grid: 0.1 }), { at: [1, 3], kind: 'grid' });
    assert.deepEqual(tools.snap([1.03, 2.96], { grid: 0.1, points: [[1.1, 3.1]] }), { at: [1.1, 3.1], kind: 'point' }, 'a point drawn within reach wins');
    const angled = tools.snap([3.1, 0.4], { grid: 0.5, from: [0, 0], ortho: true });
    assert.equal(angled.kind, 'angle'); assert.deepEqual(angled.at, [3, 0], 'Shift keeps the line along X at a length on the grid');
  });

  test('model tools: Fästning (B-139) reaches ten pixels at any zoom, snaps in 3D to the storey\'s plan, shows its mark and turns off with F3 or by kind', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const planSnap = D.require('viz/plan-snap');
    // The pure parts: a reach given, off, and kinds turned off.
    assert.deepEqual(tools.snap([1.3, 0], { grid: 0.1, points: [[1, 0]], reach: 0.5 }).kind, 'point', 'within a reach given');
    assert.deepEqual(tools.snap([1.3, 0], { grid: 0.1, points: [[1, 0]], reach: 0.2 }).kind, 'grid', 'not beyond it');
    assert.deepEqual(tools.snap([1.0034, 2.9611], { grid: 0.1, points: [[1, 3]], off: true }), { at: [1.003, 2.961], kind: 'free' }, 'off: free, to the millimetre');
    assert.equal(tools.snap([1.03, 0], { grid: 0.1, off: true, from: [0, 0], ortho: true }).kind, 'angle', 'Shift keeps its angle with snapping off');
    assert.deepEqual(tools.snap([1.0034, 2.9611], { grid: 0.1, kinds: { grid: false } }), { at: [1.003, 2.961], kind: 'free' }, 'the grid off: free');
    assert.equal(tools.snap([1.04, 0], { grid: 0.1, targets: [{ at: [1, 0], kind: 'mid' }], kinds: { mid: false } }).kind, 'grid', 'a kind turned off does not count');
    const segs = planSnap.segmentsOf({ axes: [{ pts: [[0, 0], [4, 0]] }], outlines: [{ rings: [[[0, -0.1], [4, -0.1], [4, 0.1], [0, 0.1], [0, -0.1]]] }] });
    assert.equal(segs.length, 5, 'an axis and an outline\'s four sides');
    assert.deepEqual(planSnap.near(segs, [3.95, 0.12], 0.2, null, null), { at: [4, 0.1], kind: 'end', from: 'outline' }, 'the corner of the wall\'s face');
    assert.deepEqual(planSnap.near(segs, [2.02, 0.02], 0.2, null, { end: true, mid: true }), { at: [2, 0], kind: 'mid', from: 'axis' }, 'the axis\'s middle');
    const onFace = planSnap.near(segs, [1.3, 0.13], 0.05, null, null);
    assert.deepEqual(onFace && [onFace.at.map((v) => Math.round(v * 1000) / 1000), onFace.kind, onFace.from], [[1.3, 0.1], 'on', 'outline'], 'on the wall\'s face');
    assert.equal(planSnap.near(segs, [2.02, 0.02], 0.2, null, { mid: false, on: false, cross: false }), null, 'nothing with those kinds off');
    // The extension beyond an end (G3): the nearest point on the axis's line past its end, with that end as the guide's base.
    const ext = planSnap.near(segs, [5, 0.02], 0.2, null, null);
    assert.deepEqual(ext && [ext.at.map((v) => Math.round(v * 1000) / 1000), ext.kind, ext.from, ext.base], [[5, 0], 'ext', 'axis', [4, 0]], 'on the axis\'s extension: ' + JSON.stringify(ext));
    assert.equal(planSnap.near(segs, [4 + planSnap.EXT_MAX + 1, 0.02], 0.2, null, null), null, 'not past EXT_MAX');
    assert.equal(planSnap.near(segs, [5, 0.02], 0.2, null, { ext: false }), null, 'nor with the kind off');
    const extSnap = tools.snap([5, 0.02], { grid: 0.1, targets: [{ at: [5, 0], kind: 'ext', base: [4, 0] }], reach: 0.2 });
    assert.deepEqual([extSnap.kind, extSnap.base], ['ext', [4, 0]], 'the extension wins over the grid and keeps its base');
    const extStep = tools.snap([5.23, 0.02], { grid: 0.5, targets: [{ at: [5.23, 0], kind: 'ext', base: [4, 0] }], reach: 0.2 });
    assert.deepEqual(extStep.at, [5, 0], 'along the extension the distance from its end keeps to the grid step');
    assert.equal(planSnap.near([[[0, 0], [0, 0.2], 'outline']], [0, 1.5], 0.2, null, { end: false, on: false, mid: false, perp: false, cross: false }), null, 'a wall\'s end face (shorter than EXT_MIN) offers no extension');

    const key = tools.SNAP_KEY;
    const before = localStorage.getItem(key);
    localStorage.removeItem(key);
    // A 3D view without WebGL, from straight above: `scale` metres a pixel, so the reach in metres follows the zoom.
    const view = { scale: 0.1, tool: null, sketches: [],
      rayIfc(x, y) { return { origin: [x * this.scale, y * this.scale, 100], direction: [0, 0, -1] }; },
      screenOf(p) { return [p[0] / this.scale, p[1] / this.scale]; },
      pickAt: () => null, cornerNear: () => null, select() {}, setSketch(sk) { this.sketches.push(sk); }, setTool(tl) { this.tool = tl; } };
    const plan = { axes: [{ pts: [[0, 0], [4, 0]] }], outlines: [] };
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position: relative; width: 600px; height: 400px';
    document.body.appendChild(overlay);
    const ops = [];
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], add: (name, args) => { ops.push({ name, args }); return { description: name }; },
      overlay: () => overlay, planOf: (name) => (name === 'Plan 1' ? plan : null) });
    document.body.appendChild(bar.el);
    try {
      bar.use('wall');
      const snapItems = () => bar.el.querySelector('[data-model-tools-snapping]').items();
      assert.ok(bar.el.querySelector('[data-model-tools-snapping="on"]'), 'Fästning shows with Vägg, on');
      assert.deepEqual(snapItems().filter((x) => tools.SNAP_KINDS.includes(x.id)).map((x) => x.id), tools.SNAP_KINDS, 'an item per kind');
      // 2.06 m from the axis's middle is 0.6 pixels at a decimetre a pixel: it snaps to the middle, in 3D, from the storey's plan.
      bar.tool.move(20.6, 0.3, {});
      assert.deepEqual(bar.state.hover, [2, 0], 'the middle of the axis in 3D: ' + JSON.stringify(bar.state.hover));
      const mark = overlay.querySelector('[data-model-snap-mark]');
      assert.ok(mark && !mark.hidden, 'the mark shows over the view');
      assert.equal(mark.getAttribute('data-model-snap-mark'), 'mid', 'as a middle');
      assert.equal(mark.textContent, D.require('ui/base').t('model.edit.snap.kind.mid'), 'named');
      assert.equal(mark.style.left, '20px', 'at the point snapped to, not at the pointer');
      // Tab (G3) goes on to the next candidate within reach, here the point on the axis, and round again; a move starts anew.
      const tab = () => bar.tool.key({ key: 'Tab', preventDefault() {} });
      tab();
      assert.deepEqual([bar.state.hover, bar.state.snapped], [[2.06, 0], 'on'], 'Tab: the next candidate: ' + JSON.stringify(bar.state.hover));
      assert.ok(/2/.test(mark.textContent) && mark.textContent !== D.require('ui/base').t('model.edit.snap.kind.on'), 'the mark says which of them: ' + mark.textContent);
      tab();
      assert.deepEqual(bar.state.hover, [2, 0], 'Tab again: round to the first');
      tab();
      bar.tool.move(20.7, 0.3, {});
      assert.deepEqual([bar.state.hover, bar.state.snapped], [[2.07, 0], 'on'], 'a pixel\'s move keeps the kind chosen');
      bar.tool.move(26, 0.3, {});
      assert.equal(bar.state.pick, 0, 'a longer move starts from the first again');
      // The draft's bands join at a corner where two walls meet (G6): the inner corner and the outer, as the change set joins them.
      const round3 = (ring) => ring.map((p) => p.map((v) => Math.round(v * 1000) / 1000 + 0));
      const [ba, bb] = planSnap.bands([{ pts: [[0, 0], [4, 0]], width: 0.2 }, { pts: [[4, 0], [4, 3]], width: 0.2 }]).map(round3);
      assert.deepEqual(ba, [[0, 0.1], [3.9, 0.1], [4.1, -0.1], [0, -0.1], [0, 0.1]], 'the first wall\'s band ends in the corner: ' + JSON.stringify(ba));
      assert.deepEqual(bb.slice(0, 4), [[3.9, 0.1], [3.9, 3], [4.1, 3], [4.1, -0.1]], 'and the second\'s meets it: ' + JSON.stringify(bb));
      assert.deepEqual(round3(planSnap.bands([{ pts: [[0, 0], [4, 0]], width: 0.2 }, { pts: [[4, 0], [8, 0]], width: 0.2 }])[0]), [[0, 0.1], [4, 0.1], [4, -0.1], [0, -0.1], [0, 0.1]], 'a straight run stays square');
      // A T (G6): the wall that ends inside the other's axis stops at its face; the other runs through square.
      const [through, stem] = planSnap.bands([{ pts: [[0, 0], [4, 0]], width: 0.2 }, { pts: [[2, 0], [2, 3]], width: 0.2 }]).map(round3);
      assert.deepEqual(through, [[0, 0.1], [4, 0.1], [4, -0.1], [0, -0.1], [0, 0.1]], 'the through wall square');
      assert.deepEqual(stem, [[1.9, 0.1], [1.9, 3], [2.1, 3], [2.1, 0.1], [1.9, 0.1]], 'the stem from the through wall\'s face');
      assert.deepEqual(planSnap.candidates(segs, [2.02, 0.02], 0.2, null, null).map((c) => c.kind), ['mid', 'mid', 'mid', 'on', 'on', 'on'], 'the candidates in the order they win, one per place');
      // Zoomed out ten times, a metre a pixel: 1.5 m off the axis's end is within ten pixels and snaps to it.
      view.scale = 1;
      bar.tool.move(5.4, 0.3, {});
      assert.deepEqual(bar.state.hover, [4, 0], 'the reach follows the zoom: ' + JSON.stringify(bar.state.hover));
      view.scale = 0.001;
      bar.tool.move(3000, 1000, {});
      assert.equal(bar.state.snapped, 'grid', 'zoomed in, nothing is within ten pixels: the grid');
      view.scale = 0.1;
      bar.tool.key({ key: 'F3', preventDefault() {} });
      assert.equal(bar.snapping.on, false, 'F3 turns snapping off');
      assert.equal(JSON.parse(localStorage.getItem(key)).on, false, 'and it is kept');
      bar.tool.move(20.63, 0.31, {});
      assert.deepEqual([bar.state.hover, bar.state.snapped], [[2.063, 0.031], 'free'], 'off: the point under the pointer');
      assert.equal(overlay.querySelector('[data-model-snap-mark]').getAttribute('data-model-snap-mark'), 'free');
      assert.ok(bar.el.querySelector('[data-model-tools-snapping="off"]'), 'the menu shows it off');
      snapItems().find((x) => x.id === 'toggle').onSelect();
      assert.equal(bar.snapping.on, true, 'its first item turns it on again');
      snapItems().find((x) => x.id === 'mid').onSelect();
      assert.equal(snapItems().find((x) => x.id === 'mid').icon, 'minus', 'Mittpunkt shows off');
      bar.tool.move(20.6, 0.3, {});
      assert.equal(bar.state.snapped, 'on', 'Mittpunkt off: the point on the line: ' + bar.state.snapped);
      assert.equal(JSON.parse(localStorage.getItem(key)).kinds.mid, false, 'the kinds are kept');
      // The faces are named (G3), and from a first point the length and the angle show at the pointer and can be typed (G5).
      plan.outlines = [{ rings: [[[0, -0.1], [4, -0.1], [4, 0.1], [0, 0.1], [0, -0.1]]] }];
      bar.replanned();
      bar.tool.move(13, 1.2, {});
      assert.equal(overlay.querySelector('.dm-snap-mark-name').textContent, D.require('ui/base').t('model.edit.snap.kind.face'), 'a point on the outline is the face: ' + JSON.stringify(bar.state.hover));
      bar.tool.click(0, 0, {});
      bar.tool.move(30, 30, {});
      const dim = overlay.querySelector('.dm-snap-mark-dim');
      assert.ok(!dim.hidden && dim.textContent.includes('45'), 'the length and the angle from the first point: ' + dim.textContent);
      let stopped = 0;
      const press = (key) => bar.tool.key({ key, preventDefault() {}, stopImmediatePropagation() { stopped++; } });
      ['3', ',', '5'].forEach(press);
      assert.equal(bar.state.typed, '3,5', 'the digits gather');
      assert.equal(stopped, 3, 'and do not reach the view (its keys 1–7 choose standard views)');
      assert.equal(dim.getAttribute('data-model-snap-typed'), 'true');
      const typedLine = () => bar.prompt.querySelector('[data-model-tools-typed]').textContent;
      assert.equal(typedLine(), D.require('ui/base').t('model.edit.typed.hint.length', { value: '3,5' }), 'the card says what is typed');
      assert.equal(bar.prompt.querySelector('[data-model-tools-keys]').getAttribute('data-model-tools-keys'), 'model.edit.keys.typing.length', 'and the keys that count while typing');
      const walls = () => ops.filter((o) => o.name === 'create_wall').length;
      const drawn = walls();
      press('Backspace'); press('0'); press('Enter');
      // Enter locks the length (That Open's padlock, the second round): no wall yet; the pointer gives only the way.
      assert.equal(walls(), drawn, 'Enter locks the length; no wall yet');
      assert.deepEqual([bar.state.lock.length, bar.state.typed], [3, ''], 'the length locked');
      assert.equal(dim.getAttribute('data-model-snap-typed'), 'locked', 'the dimension shows the lock');
      assert.ok(dim.querySelector('svg, dm-icon, [data-icon]') || dim.childNodes.length > 1, 'with its padlock');
      assert.ok(bar.prompt.querySelector('[data-model-tools-lock="length"]'), 'the card too');
      assert.equal(bar.prompt.querySelector('[data-model-tools-keys]').getAttribute('data-model-tools-keys'), 'model.edit.keys.locked');
      bar.tool.move(60, 0.4, {});
      assert.deepEqual([bar.state.hover, bar.state.snapped], [[3, 0], 'locked'], 'the pointer far along X: the point 3 m along X: ' + JSON.stringify(bar.state.hover));
      bar.tool.move(30, 30, {});
      press('Enter');
      const wall = ops.filter((o) => o.name === 'create_wall').pop();
      const r = (v) => Math.round(v * 1000) / 1000;
      assert.deepEqual(wall && [wall.args.start, wall.args.end.map(r)], [[0, 0], [r(3 * Math.SQRT1_2), r(3 * Math.SQRT1_2)]], 'Enter again: a wall 3,0 m long towards the pointer: ' + JSON.stringify(wall && wall.args));
      assert.deepEqual([bar.state.typed, bar.state.lock.length], ['', null], 'the length is used and the lock let go');
      // Tab goes to the angle (G5): 2 m at 90°, then a click anywhere gives the point.
      press('2'); press('Tab'); press('9'); press('0'); press('Enter');
      assert.deepEqual(bar.state.lock, { length: 2, angle: 90 }, 'the length and the angle locked: ' + JSON.stringify(bar.state.lock));
      bar.tool.click(100, -50, {});
      const up = ops.filter((o) => o.name === 'create_wall').pop();
      assert.deepEqual(up && up.args.end.map(r), [r(3 * Math.SQRT1_2), r(3 * Math.SQRT1_2 + 2)], 'a click anywhere: 2 m straight along Y: ' + JSON.stringify(up && up.args));
      // A lock let go with Backspace, digits with Esc.
      press('4'); press('Enter'); press('Backspace');
      assert.equal(bar.state.lock.length, null, 'Backspace lets go of the lock');
      press('4'); press('Escape');
      assert.equal(bar.state.typed, '', 'Esc of the digits');
      press('Escape');
      // Placeringslinje (G4): along a face the walls go in when the chain closes, their axes half the thickness inside.
      assert.deepEqual(tools.axisOfFace([[0, 0], [4, 0], [4, 3]], 0.1, false), [[0, -0.1], [4.1, -0.1], [4.1, 3]], 'an open chain\'s axis to the right of its face');
      assert.ok(bar.el.querySelector('[data-model-tools-line]'), 'Placeringslinje with Vägg');
      bar.finish(); bar.state.line = 'right'; bar.render();
      view.scale = 0.001;
      const before = ops.filter((o) => o.name === 'create_wall').length;
      for (const [x, y] of [[10000, 10000], [14000, 10000], [14000, 13000], [10000, 13000]]) bar.tool.click(x, y, {});
      assert.equal(ops.filter((o) => o.name === 'create_wall').length, before, 'no wall before the chain ends');
      bar.tool.click(10000, 10000, {});
      const faced = ops.filter((o) => o.name === 'create_wall').slice(before).map((o) => [o.args.start, o.args.end]);
      assert.deepEqual(faced, [[[10.1, 10.1], [13.9, 10.1]], [[13.9, 10.1], [13.9, 12.9]], [[13.9, 12.9], [10.1, 12.9]], [[10.1, 12.9], [10.1, 10.1]]], 'four walls whose axes meet inside the face drawn: ' + JSON.stringify(faced));
      bar.state.line = 'centre'; view.scale = 0.1;
      // Ändpunkter (G7): the dimension at the pointer is the wall's new length, from the end that stays, and a length typed sets it.
      view.pickAt = () => 7; view.axisOf = () => [[0, 0], [4, 0]];
      bar.use('ends');
      bar.tool.click(20, 0, {});
      bar.tool.click(39, 0.5, {});
      assert.equal(bar.state.end, 'end', 'the end nearer the click');
      bar.tool.move(60, 0, {});
      assert.ok(/^6\b/.test(dim.textContent), 'the wall\'s length from the end that stays: ' + dim.textContent);
      press('7'); press('Enter'); press('Enter');
      const moved = ops.filter((o) => o.name === 'edit_element').pop();
      assert.deepEqual(moved && moved.args, { id: 7, end: [7, 0] }, 'a wall 7 m long: ' + JSON.stringify(moved && moved.args));
      view.pickAt = () => null; delete view.axisOf;
      bar.use('ends');
      assert.ok(overlay.querySelector('[data-model-snap-mark]').hidden, 'no tool: no mark');
    } finally {
      bar.destroy(); bar.el.remove(); overlay.remove();
      if (before !== null) localStorage.setItem(key, before); else localStorage.removeItem(key);
    }
  });

  test('model tools: Vägg, Flytta and Ta bort make the write tools\' steps, and they go into the AI panel\'s change set', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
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
    const bar = tools.create({ handle: () => view, storeys: () => storeys, add: (name, args) => panel.add(name, args) });
    document.body.appendChild(bar.el);
    try {
      bar.use('wall');
      assert.ok(view.tool, 'the view gives its clicks to the tool');
      assert.ok(bar.el.querySelector('[data-model-tool="wall"]').getAttribute('pressed') === 'true', 'Vägg is pressed');
      bar.tool.click(0, 0, {}); bar.tool.click(61, 2, {}); bar.tool.click(60, 41, {});
      const walls = panel.state.changeset.ops.filter((op) => op.tool === 'create_wall');
      assert.equal(walls.length, 2, 'two walls from three clicks');
      assert.deepEqual([walls[0].start, walls[0].end, walls[1].end], [[0, 0], [6.1, 0.2], [6, 4.1]], 'on the grid, the second from the end of the first');
      assert.equal(walls[0].storey, storeys[0].name);
      bar.tool.key({ key: 'Escape', preventDefault() {} });
      assert.equal(bar.state.chain.length, 0, 'Esc ends the chain');
      assert.ok(!('base' in walls[0]), 'no base unless given');
      const base = bar.el.querySelector('[data-model-tools-base]');
      assert.ok(base, 'Underkant for Vägg');
      base.value = '-0.1'; base.dispatchEvent(new Event('change', { bubbles: true }));
      bar.tool.click(0, 80, {}); bar.tool.click(40, 80, {});
      const below = panel.state.changeset.ops.filter((op) => op.tool === 'create_wall').pop();
      assert.equal(below.base, -0.1, 'a wall under its storey: ' + JSON.stringify(below));
      bar.tool.key({ key: 'Escape', preventDefault() {} });
      base.value = '0'; base.dispatchEvent(new Event('change', { bubbles: true }));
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

  test('model tools: Kopiera, Vrid and Spegla take the marked elements and their points, and Ändpunkter drags a wall\'s end (fas 4)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    assert.equal(tools.turnOf([0, 0], [1, 0], [0, 1]), 90); assert.equal(tools.turnOf([0, 0], [0, 1], [1, 0]), -90);
    assert.equal(tools.turnOf([1, 1], [2, 1], [0, 1]), 180); assert.equal(tools.turnOf([0, 0], [0, 0], [1, 0]), 0, 'a point on the centre turns nothing');
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    const storeys = (await datasets.get(ds.id)).model.storeys;
    const view = { picked: [], tool: null,
      rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (x === 500 && y === 500 ? 42 : null), axisOf: (id) => (id === 42 ? [[0, 0], [6, 0]] : null),
      cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {} });
    document.body.appendChild(panel.el);
    let marked = [42, 43];
    const bar = tools.create({ handle: () => view, storeys: () => storeys, add: (name, args) => panel.add(name, args), marked: () => marked });
    document.body.appendChild(bar.el);
    const last = (tool) => panel.state.changeset.ops.filter((op) => op.tool === tool).pop();
    try {
      bar.use('copy');
      bar.tool.click(500, 500, {});
      assert.deepEqual(view.picked, [42, 43], 'the element clicked is marked, so the marked ones go together');
      bar.tool.click(10, 10, {}); bar.tool.click(10, 50, {});
      const copy = last('copy_elements');
      assert.ok(copy && copy.ids.join() === '42,43' && copy.dx === 0 && Math.abs(copy.dy) === 4 && copy.refs.length === 2, 'copied four metres: ' + JSON.stringify(copy));
      assert.deepEqual(view.picked, [], 'let go after the copy');
      marked = [7];
      bar.use('rotate');
      bar.tool.click(500, 500, {});
      assert.deepEqual(view.picked, [42], 'not among the marked: alone');
      bar.tool.click(0, 0, {}); bar.tool.click(10, 0, {}); bar.tool.click(0, 10, {});
      const turn = last('rotate_elements');
      assert.ok(turn && turn.ids.join() === '42' && Math.abs(turn.angle) === 90 && turn.about.join() === '0,0', 'a quarter turn about the centre: ' + JSON.stringify(turn));
      bar.use('mirror');
      bar.tool.click(500, 500, {}); bar.tool.click(30, 0, {}); bar.tool.click(30, 50, {});
      const mirror = last('mirror_elements');
      assert.ok(mirror && mirror.start[0] === 3 && mirror.end[0] === 3 && mirror.start[1] !== mirror.end[1], 'across the line through the two points: ' + JSON.stringify(mirror));
      bar.use('ends');
      bar.tool.click(500, 500, {}); bar.tool.click(55, 1, {}); bar.tool.click(80, 0, {});
      const edit = last('edit_element');
      assert.ok(edit && edit.id === 42 && edit.end && edit.end[0] === 8 && !edit.start, 'the wall\'s end nearer the click moved: ' + JSON.stringify(edit));
      const noAxis = Object.assign({}, view, { axisOf: undefined });
      const bar3d = tools.create({ handle: () => noAxis, storeys: () => storeys, add: (name, args) => panel.add(name, args) });
      bar3d.use('ends'); bar3d.tool.click(500, 500, {});
      assert.ok(bar3d.el.querySelector('[data-model-tools-error]'), 'in 3D Ändpunkter asks for the plan');
      bar3d.destroy();
    } finally { bar.destroy(); panel.el.remove(); bar.el.remove(); }
  }, 30000);

  test('model tools: Dela, Slå ihop, Vänd, Justera, Förläng and Grundsula take walls by clicks and make the wall steps (K1, PLAN 15 b)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const t = D.require('ui/i18n').t;
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    const storeys = (await datasets.get(ds.id)).model.storeys;
    const at = { '500,500': 42, '600,600': 43, '700,700': 44 };
    const view = { picked: [], tool: null,
      rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => at[x + ',' + y] || null, axisOf: (id) => (id === 42 ? [[0, 0], [6, 0]] : id === 43 ? [[6, 0], [10, 0]] : null),
      cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {} });
    document.body.appendChild(panel.el);
    let marked = [];
    const typesMade = () => panel.state.changeset.ops.filter((op) => op.tool === 'define_type').map((op) => ({ ref: op.ref, kind: op.kind, name: op.name, profile: op.profile ? op.profile.profile : null }));
    const bar = tools.create({ handle: () => view, storeys: () => storeys, add: (name, args) => panel.add(name, args), marked: () => marked, types: typesMade });
    document.body.appendChild(bar.el);
    const last = (tool) => panel.state.changeset.ops.filter((op) => op.tool === tool).pop();
    const hint = () => bar.el.querySelector('[data-model-tools-hint]').textContent;
    try {
      // The tools sit in the themed menus Bygg and Ändra (B-139), each item with its tip.
      const items = ['build', 'modify'].flatMap((g) => bar.el.querySelector(`[data-model-tools-group="${g}"]`).items());
      for (const name of ['split', 'merge', 'flip', 'align', 'extend', 'footing']) assert.ok(items.some((x) => x.id === name && x.hint === t(`model.edit.tool.${name}.tip`)) && t(`model.edit.tool.${name}.tip`) !== `model.edit.tool.${name}.tip`, name + ' is in a menu with a tip');
      items.find((x) => x.id === 'footing').onSelect();
      assert.equal(bar.state.tool, 'footing', 'a menu item chooses its tool');
      assert.ok(bar.el.querySelector('[data-model-tool="footing"]'), 'and the tool chosen shows beside the menus');
      bar.use('footing');
      bar.use('split');
      assert.equal(hint(), t('model.edit.split.pick'));
      bar.tool.click(500, 500, {});
      assert.deepEqual(view.picked, [42]);
      assert.equal(hint(), t('model.edit.split.second'));
      bar.tool.click(25, 1, {});
      const split = last('split_wall');
      assert.ok(split && split.id === 42 && split.at === 2.5 && split.ref, 'split 2.5 m from its start: ' + JSON.stringify(split));
      bar.tool.click(500, 500, {}); bar.tool.click(90, 0, {});
      assert.equal(bar.el.querySelector('[data-model-tools-error]').textContent, t('model.edit.split.outside'), 'a point beyond the wall');
      bar.use('merge');
      bar.tool.click(500, 500, {}); bar.tool.click(600, 600, {});
      assert.deepEqual(last('merge_walls').ids, [42, 43], 'the first clicked stays');
      bar.use('flip');
      bar.tool.click(600, 600, {});
      const flip = last('mirror_elements');
      assert.ok(flip && flip.ids.join() === '43' && flip.start.join() === '6,0' && flip.end.join() === '10,0', 'mirrored across its own axis: ' + JSON.stringify(flip));
      bar.use('align');
      const side = bar.el.querySelector('[data-model-tools-side]');
      assert.ok(side, 'Sida for Justera');
      side.value = 'left'; side.dispatchEvent(new Event('change', { bubbles: true }));
      marked = [42, 43];
      bar.tool.click(500, 500, {}); bar.tool.click(600, 600, {});
      const align = last('align_walls');
      assert.ok(align && align.to === 42 && align.ids.join() === '43' && align.side === 'left', 'the marked walls but the one aligned with: ' + JSON.stringify(align));
      bar.use('extend');
      bar.tool.click(600, 600, {});
      assert.deepEqual(view.picked, [42, 43], 'the marked walls, the one clicked among them');
      assert.equal(hint(), t('model.edit.extend.second'));
      bar.tool.click(700, 700, {});
      const extend = last('extend_walls');
      assert.ok(extend && extend.ids.join() === '42,43' && extend.to === 44, JSON.stringify(extend));
      bar.use('footing');
      const width = bar.el.querySelector('[data-model-tools-footing="width"]');
      width.value = '0.8'; width.dispatchEvent(new Event('change', { bubbles: true }));
      marked = [];
      bar.tool.click(500, 500, {});
      const footing = last('create_footings');
      assert.ok(footing && footing.ids.join() === '42' && footing.width === 0.8 && footing.depth === 0.4 && footing.refs.length === 1, JSON.stringify(footing));
      assert.ok(!bar.el.querySelector('[data-model-tools-type]'), 'no Typ without a footing type');
      panel.add('define_type', { kind: 'footing', name: 'F0', layers: null, predefined_type: null, material: null, material_category: null, profile: null });
      panel.add('define_type', { kind: 'footing', name: 'F60', layers: null, predefined_type: null, material: 'Betong', material_category: 'concrete', profile: { profile: 'rectangle', x: 0.6, y: 0.4 } });
      const typeRef = last('define_type').ref;
      bar.render();
      const type = bar.el.querySelector('[data-model-tools-type]');
      assert.ok(type && Array.from(type.options).map((o) => o.value).join() === ',' + typeRef, 'Typ lists the footing type with a rectangle only: ' + JSON.stringify([type && Array.from(type.options).map((o) => o.value), typesMade(), panel.state.error || null]));
      type.value = typeRef; type.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok(!bar.el.querySelector('[data-model-tools-footing]'), 'the type gives the width and depth');
      bar.tool.click(600, 600, {});
      const typed = last('create_footings');
      assert.ok(typed && typed.ids.join() === '43' && typed.type === typeRef && typed.width === 0.6 && typed.depth === 0.4, JSON.stringify(typed));
      const noAxis = Object.assign({}, view, { axisOf: undefined });
      const bar3d = tools.create({ handle: () => noAxis, storeys: () => storeys, add: (name, args) => panel.add(name, args) });
      bar3d.use('flip'); bar3d.tool.click(500, 500, {});
      assert.equal(bar3d.el.querySelector('[data-model-tools-error]').textContent, t('model.edit.walls.plan'), 'in 3D Vänd asks for the plan');
      bar3d.destroy();
    } finally { bar.destroy(); panel.el.remove(); bar.el.remove(); }
  }, 30000);

  test('model tools: Ny våning and Ny typ make a storey and types of the change set, which the tools model with at once (K1, F574 a)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const t = D.require('ui/i18n').t;
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    const storeys = (await datasets.get(ds.id)).model.storeys;
    const view = { picked: [], tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null,
      select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {} });
    document.body.appendChild(panel.el);
    const ops = () => panel.state.changeset.ops;
    const typesMade = () => ops().filter((op) => op.tool === 'define_type').map((op) => ({ ref: op.ref, kind: op.kind, name: op.name, profile: op.profile ? op.profile.profile : null }));
    let approved = null;
    const bar = tools.create({ handle: () => view, storeys: () => tools.withPlanned(storeys, ops()), add: (name, args) => panel.add(name, args), types: () => approved || typesMade() });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      // Ny våning, the storey menu's last item.
      q('[data-model-tools-storey]').items().find((x) => x.id === 'new').onSelect();
      q('[data-model-tools-storey-add]').click();
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.storey.noname'), 'a storey needs a name');
      set(q('[data-model-tools-storey-name]'), 'Källare');
      set(q('[data-model-tools-storey-elevation]'), -2.66);
      q('[data-model-tools-storey-add]').click();
      const made = ops().filter((op) => op.tool === 'create_storeys_and_grid').pop();
      assert.ok(made && made.storeys.length === 1 && made.storeys[0].name === 'Källare' && made.storeys[0].elevation === -2.66, JSON.stringify(made));
      assert.equal(bar.state.storey, 'Källare', 'the tools model on the new storey');
      assert.ok(!q('[data-model-tools-storey-name]'), 'the row closes');
      const option = q('[data-model-tools-storey]').items().find((o) => o.id === 'Källare');
      assert.equal(option && option.label, t('model.edit.storey.planned', { name: 'Källare' }), 'marked new');
      assert.ok(option.checked && q('[data-model-tools-storey]').getAttribute('data-model-tools-storey') === 'Källare', 'and ticked, the menu\'s value');
      q('[data-model-tools-maker-toggle]').click();
      const maker = () => q('[data-type-maker]');
      assert.ok(maker(), 'Ny typ opens');
      set(maker().querySelector('[data-type-maker-name]'), 'YV 8');
      maker().querySelector('[data-type-maker-make]').click();
      assert.equal(maker().querySelector('[data-type-maker-error]').textContent, t('model.typemaker.nomaterial'), 'a layer needs a material');
      set(maker().querySelector('[data-type-maker-layer-material="0"]'), 'Betong');
      set(maker().querySelector('[data-type-maker-layer-thickness="0"]'), 0.2032);
      set(maker().querySelector('[data-type-maker-layer-category="0"]'), 'concrete');
      maker().querySelector('[data-type-maker-layer-add]').click();
      set(maker().querySelector('[data-type-maker-layer-material="1"]'), 'Puts');
      set(maker().querySelector('[data-type-maker-layer-thickness="1"]'), 0.01);
      assert.ok(maker().querySelector('[data-type-maker-total]').textContent.includes(D.require('ui/i18n').formatNumber(0.2132)), 'the total thickness');
      maker().querySelector('[data-type-maker-make]').click();
      const wallType = ops().filter((op) => op.tool === 'define_type').pop();
      assert.ok(wallType && wallType.kind === 'wall' && wallType.name === 'YV 8' && wallType.layers.length === 2 && wallType.layers[0].material === 'Betong' && wallType.layers[0].thickness === 0.2032 && wallType.layers[0].category === 'concrete', JSON.stringify(wallType));
      assert.equal(bar.state.types.wall, wallType.ref, 'Typ takes the wall type made');
      set(maker().querySelector('[data-type-maker-kind]'), 'footing');
      set(maker().querySelector('[data-type-maker-name]'), 'G 24');
      set(maker().querySelector('[data-type-maker-material]'), 'Betong');
      set(maker().querySelector('[data-type-maker-category]'), 'concrete');
      set(maker().querySelector('[data-type-maker-x]'), 0.6096);
      set(maker().querySelector('[data-type-maker-y]'), 0.2032);
      maker().querySelector('[data-type-maker-make]').click();
      const footingType = ops().filter((op) => op.tool === 'define_type').pop();
      assert.ok(footingType && footingType.kind === 'footing' && footingType.profile && footingType.profile.profile === 'rectangle' && footingType.profile.x === 0.6096 && footingType.profile.y === 0.2032 && footingType.material === 'Betong', JSON.stringify(footingType));
      assert.equal(bar.state.types.footing, footingType.ref, 'the footing tool takes the footing type made');
      // A beam type of an I section (K9 #4): the kind of profile, its web, flanges and designation, as define_type takes them.
      set(maker().querySelector('[data-type-maker-kind]'), 'beam');
      set(maker().querySelector('[data-type-maker-name]'), 'HEA 200');
      set(maker().querySelector('[data-type-maker-profile]'), 'i');
      set(maker().querySelector('[data-type-maker-x]'), 0.2);
      set(maker().querySelector('[data-type-maker-y]'), 0.19);
      set(maker().querySelector('[data-type-maker-wall]'), 0.0065);
      set(maker().querySelector('[data-type-maker-flange]'), 0.01);
      set(maker().querySelector('[data-type-maker-section]'), 'HEA 200');
      set(maker().querySelector('[data-type-maker-material]'), 'Stål');
      maker().querySelector('[data-type-maker-make]').click();
      const beamType = ops().filter((op) => op.tool === 'define_type').pop();
      assert.deepEqual(beamType && [beamType.kind, beamType.name, beamType.profile], ['beam', 'HEA 200', { profile: 'i', x: 0.2, y: 0.19, radius: null, wall: 0.0065, flange: 0.01, fillet: null, section: 'HEA 200' }], 'a beam type of an I section: ' + JSON.stringify(beamType));
      set(maker().querySelector('[data-type-maker-profile]'), 'circle_hollow');
      assert.ok(maker().querySelector('[data-type-maker-radius]') && maker().querySelector('[data-type-maker-wall]') && !maker().querySelector('[data-type-maker-flange]') && !maker().querySelector('[data-type-maker-x]'), 'a tube asks for its radius and wall');
      bar.use('wall');
      assert.equal(q('[data-model-tools-type]').value, wallType.ref, 'Vägg shows the type');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      const wall = ops().filter((op) => op.tool === 'create_wall').pop();
      assert.ok(wall && wall.storey === 'Källare' && wall.type === wallType.ref, 'a wall on the new storey with the new type: ' + JSON.stringify(wall));
      // Approved, the types are the model's, by GlobalId: each tool keeps the type of the same name, which Typ shows by its name.
      approved = [{ ref: '2O2Fr$t4X7Zf8NOew3FLOH', kind: 'footing', name: 'G 24', model: true }, { ref: '1hqIFTRjfV6AWq_bMtnZwI', kind: 'wall', name: 'YV 8', width: 0.2132, model: true }];
      bar.render();
      assert.equal(bar.state.types.wall, approved[1].ref, 'Vägg keeps YV 8, now the model\'s');
      assert.equal(bar.state.types.footing, approved[0].ref, 'Grundsula keeps G 24, now the model\'s');
      bar.use('footing');
      const shown = Array.from(q('[data-model-tools-type]').options).find((o) => o.value === approved[0].ref);
      assert.equal(shown && shown.label, 'G 24', 'a type of the model by its name');
    } finally { bar.destroy(); panel.el.remove(); bar.el.remove(); }
  }, 30000);
  test('model tools: steps from Python (dm_changeset) go into the AI panel\'s change set with their refs moved past those it holds, whole or not at all', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const writeTools = D.require('ai/write-tools');
    assert.deepEqual(writeTools.rebase({ wall_id: 'new-1', ids: ['new-2', 7, 'abc'], type: 'new-3', name: 'new-1', storey: null }, 4),
      { wall_id: 'new-5', ids: ['new-6', 7, 'abc'], type: 'new-7', name: 'new-1', storey: null }, 'refs in the keys that name elements, and nothing else');
    assert.deepEqual(writeTools.rebase({ id: 'new-1' }, 0), { id: 'new-1' }, 'nothing to move in an empty change set');
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    const logged = [];
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: (text, level) => logged.push({ text, level }) } }, { datasetId: ds.id, mode: 'build', preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      const wall = (start, end) => ({ storey: null, start, end, thickness: 0.2, height: 3 });
      assert.equal(panel.add('create_wall', wall([0, 0], [6, 0])).ref, 'new-1', 'a wall drawn by hand first');
      const fromPython = [{ tool: 'create_wall', args: wall([6, 0], [6, 4]) }, { tool: 'create_opening', args: { wall_id: 'new-1', offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door' } }];
      const out = panel.addSteps(fromPython);
      assert.deepEqual(out, { added: 2, refused: null });
      const ops = panel.state.changeset.ops;
      assert.deepEqual(ops.map((op) => op.ref), ['new-1', 'new-2', 'new-3'], 'numbered on from the change set\'s own');
      assert.equal(ops[2].wall_id, 'new-2', 'the door in Python\'s wall, not in the one drawn by hand');
      assert.equal(panel.state.mode, 'change', 'the panel turns to Ändra');
      assert.equal(logged.pop().level, 'ok');
      const bad = panel.addSteps([{ tool: 'create_wall', args: wall([0, 4], [6, 4]) }, { tool: 'create_wall', args: wall([0, 0], [0.001, 0]) }, { tool: 'create_wall', args: wall([0, 0], [0, 4]) }]);
      assert.equal(bad.added, 0); assert.equal(bad.refused.step, 2); assert.equal(bad.refused.tool, 'create_wall');
      assert.equal(panel.state.changeset.ops.length, 3, 'the step before the refused one is taken back');
      assert.equal(panel.state.changeset.refs, 3, 'and its ref');
      assert.equal(logged.pop().level, 'error');
      assert.equal(panel.addSteps([{ tool: 'manage_changeset', args: { action: 'clear' } }]).refused.tool, 'manage_changeset', 'listing or clearing is no step');
      assert.equal(panel.state.changeset.ops.length, 3, 'nothing cleared');
      assert.equal(panel.el.querySelectorAll('[data-ai-changes] li').length, 3, 'the panel lists every step');
    } finally { panel.destroy(); panel.el.remove(); }
  }, 30000);

  test('model tools: Exakt inmatning gives a point as X and Y or as a length and an angle from the last one, and moves by them (phase 2 d)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const view = { picked: [], tool: null, rayIfc: () => null, pickAt: (x, y) => (x === 500 ? 42 : null), cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const steps = [];
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; } });
    document.body.appendChild(bar.el);
    const field = (name) => /** @type {any} */ (bar.el.querySelector(`[data-model-tools-exact-field="${name}"]`));
    const give = (values) => { for (const [name, value] of Object.entries(values)) { const f = field(name); f.value = value; f.dispatchEvent(new Event('input')); } };
    const press = (name) => bar.el.querySelector(`[data-model-tools-exact-${name}]`).querySelector('button').click();
    try {
      assert.ok(!bar.el.querySelector('[data-model-tools-exact-toggle]'), 'no exact input without a tool');
      bar.use('wall');
      bar.el.querySelector('[data-model-tools-exact-toggle]').querySelector('button').click();
      assert.ok(bar.el.querySelector('[data-model-tools-exact]'), 'the fields open');
      give({ length: '5', angle: '90' });
      press('polar');
      assert.ok(bar.el.querySelector('[data-model-tools-error]'), 'a length and an angle need a first point');
      assert.equal(steps.length, 0);
      give({ x: '0', y: '0' });
      press('point');
      give({ length: '5', angle: '90' });
      press('polar');
      give({ x: '2,5', y: '5' });
      press('point');
      assert.deepEqual(steps.map(([name, args]) => [name, args.start, args.end]), [['create_wall', [0, 0], [0, 5]], ['create_wall', [0, 5], [2.5, 5]]], 'up the storey\'s Y, then along X, with a decimal comma');
      give({ x: 'fyra' });
      press('point');
      assert.ok(field('x').getAttribute('error'), 'a word is no number');
      assert.equal(steps.length, 2);
      // Flytta: the element first, then the points to move from and to, given exactly.
      bar.use('move');
      assert.ok(!bar.el.querySelector('[data-model-tools-exact]'), 'no fields before the element to move is chosen');
      bar.tool.click(500, 500, {});
      give({ x: '1', y: '1' });
      press('point');
      give({ length: '2', angle: '180' });
      press('polar');
      const [name, args] = steps[2];
      assert.deepEqual([name, args.ids, args.dx, args.dy], ['transform_elements', [42], -2, 0], 'two metres back along X');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Ångra steg and Ctrl+Z take the last step back, and the chain of walls goes back with it (phase 2 f)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('undo');
    // A view seen from straight above: a pixel is a decimetre.
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const ctrlZ = () => bar.tool.key({ key: 'z', ctrlKey: true, preventDefault() {} });
    try {
      bar.use('wall');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {}); bar.tool.click(40, 30, {});
      assert.equal(cs.ops.length, 2, 'two walls');
      bar.el.querySelector('[data-model-tools-undo]').querySelector('button').click();
      assert.equal(cs.ops.length, 1, 'Ångra steg takes the second back');
      assert.deepEqual(bar.state.chain, [[0, 0], [4, 0]], 'the chain goes back to its start');
      bar.tool.click(40, 20, {});
      assert.deepEqual([cs.ops[1].start, cs.ops[1].end], [[4, 0], [4, 2]], 'the next click draws it anew from there');
      ctrlZ(); ctrlZ();
      assert.equal(cs.ops.length, 0, 'Ctrl+Z twice takes both back');
      assert.deepEqual(bar.state.chain, [[0, 0]], 'and the chain to its first point');
      assert.equal(cs.refs, 0, 'with their refs');
      // Gör om (F585 d): Ctrl+Y makes the last step taken back again, with its ref, and the button stands off with nothing to redo.
      const ctrlY = () => bar.tool.key({ key: 'y', ctrlKey: true, preventDefault() {} });
      ctrlY();
      assert.deepEqual([cs.ops.length, cs.ops[0].ref, cs.ops[0].start, cs.ops[0].end], [1, 'new-1', [0, 0], [4, 0]], 'Gör om makes the first wall again');
      bar.el.querySelector('[data-model-tools-redo]').querySelector('button').click();
      assert.equal(cs.ops.length, 2, 'and the button the second');
      assert.ok(bar.el.querySelector('[data-model-tools-redo]').hasAttribute('disabled'), 'nothing more to redo');
      ctrlZ(); ctrlZ();
      assert.deepEqual([cs.ops.length, bar.state.chain], [0, [[0, 0]]], 'taken back again');
      bar.tool.click(0, 30, {});
      assert.equal(cs.ops.length, 1, 'a new step');
      assert.ok(bar.el.querySelector('[data-model-tools-redo]').hasAttribute('disabled'), 'a new step lets go of what Gör om had');
      ctrlZ();
      assert.deepEqual([cs.ops.length, bar.state.chain], [0, [[0, 0]]], 'and back to the first point');
      ctrlZ();
      assert.equal(bar.el.querySelector('[data-model-tools-error]').textContent, D.require('ui/i18n').t('model.edit.undo.none'), 'nothing left to undo');
      // A step the tools did not make goes too, and leaves the chain as it is.
      bar.tool.click(0, 30, {});
      writeTools.call(cs, 'delete_elements', { ids: [7], confirm: true });
      bar.undo();
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_wall'], 'the deletion went');
      assert.deepEqual(bar.state.chain[bar.state.chain.length - 1], [0, 3], 'the chain stays');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Mät gives the stretch, the chain\'s length and ΔX and ΔY with the same snapping, and makes no step (phase 2 h)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const { t, i18n } = D.require('ui/base');
    const view = { tool: null, sketch: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null, select() {}, setSketch(sk) { this.sketch = sk; }, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push(name); return {}; } });
    document.body.appendChild(bar.el);
    const shown = () => bar.el.querySelector('[data-model-tools-measure]').textContent;
    const result = (segment, total, dx, dy) => t('model.edit.measure.result', { segment: i18n.formatNumber(segment), total: i18n.formatNumber(total), dx: i18n.formatNumber(dx), dy: i18n.formatNumber(dy) });
    try {
      bar.use('measure');
      assert.equal(shown(), '', 'nothing measured yet');
      bar.tool.click(0, 0, {}); bar.tool.click(40.4, 0.3, {});
      assert.equal(shown(), result(4, 4, 4, 0), 'the first stretch, on the grid');
      bar.tool.move(40, 30, {});
      assert.equal(shown(), result(3, 7, 0, 3), 'to the pointer, and the chain with it');
      assert.equal(view.sketch.lines.length, 2, 'the chain and the line to the pointer are drawn');
      bar.tool.click(40, 30, {});
      bar.tool.move(1, 1, {});
      assert.equal(shown(), result(5, 12, -4, -3), 'back to the first point, snapped to it');
      assert.equal(steps.length, 0, 'a measurement makes no step');
      bar.tool.key({ key: 'Escape', preventDefault() {} });
      assert.deepEqual(bar.state.measure, [], 'Esc starts again');
      assert.equal(shown(), '');
      assert.deepEqual(bar.measureLines(), [], 'and keeps nothing');
      // Klar keeps the measurement, drawn, for a saved view (BCF lines, PLAN 25 T1), in the model's own coordinates.
      storey.frame = { origin: [10, 20, 3], angle: 0 };
      bar.tool.click(100, 200, {}); bar.tool.click(140, 200, {}); bar.tool.click(140, 230, {});
      bar.finish();
      assert.deepEqual(bar.measureLines(), [{ start: [10, 20, 3], end: [14, 20, 3] }, { start: [14, 20, 3], end: [14, 23, 3] }], 'the two stretches kept');
      assert.ok(view.sketch && view.sketch.lines.length === 1, 'and still drawn');
      bar.tool.click(100, 200, {}); bar.tool.click(100, 210, {});
      assert.equal(bar.measureLines().length, 3, 'with the one being taken');
      bar.use('wall');
      assert.deepEqual(bar.measureLines(), [], 'another tool lets them go');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Typ from the change set\'s types, Bjälklag by its corners, and Dörr and Fönster by a click on a wall (phase 2 e)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('e');
    // A plan seen from above, a pixel a decimetre: the model's wall 42 along y = 0 from x 0 to 6, and the drafted wall new-2 found by
    // its ref along x = 10.
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: (x, y) => (Math.abs(y) < 2 && x >= 0 && x <= 60 ? 42 : null),
      axisOf: (id) => (id === 42 ? [[0, 0], [6, 0]] : null), draftAt: (x) => (Math.abs(x - 100) < 2 ? { ref: 'new-2', pts: [[10, 0], [10, 4]] } : null),
      snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const types = () => cs.ops.filter((op) => op.tool === 'define_type').map((op) => ({ ref: op.ref, kind: op.kind, name: op.name }));
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), types });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const last = () => cs.ops[cs.ops.length - 1];
    const esc = () => bar.tool.key({ key: 'Escape', preventDefault() {} });
    try {
      bar.use('wall');
      assert.ok(!q('[data-model-tools-type]'), 'no Typ while the change set defines no wall type');
      writeTools.call(cs, 'define_type', { kind: 'wall', name: 'YV-01', layers: [{ material: 'Betong', thickness: 0.24 }] });
      bar.render();
      const select = /** @type {any} */ (q('[data-model-tools-type]'));
      assert.ok(select && q('[data-model-tools-thickness]'), 'Typ offers it, and the thickness is the tool’s own until a type is chosen');
      select.value = 'new-1'; select.dispatchEvent(new Event('change'));
      assert.ok(!q('[data-model-tools-thickness]'), 'with a type the layers give the thickness');
      bar.tool.click(100, 0, {}); bar.tool.click(100, 40, {});
      assert.deepEqual([last().tool, last().ref, last().type, last().thickness], ['create_wall', 'new-2', 'new-1', 0.24], 'the wall has the type and its layers’ thickness');
      esc();

      bar.use('door');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.opening.pick'));
      assert.deepEqual(Array.from(bar.el.querySelectorAll('[data-model-tools-opening]')).map((x) => x.getAttribute('data-model-tools-opening')), ['width', 'height', 'sill'], 'the door’s size and sill');
      bar.tool.click(32.3, 1, {});
      assert.deepEqual([last().tool, last().wall_id, last().fill, last().offset, last().width, last().height, last().sill], ['create_opening', 42, 'door', 2.8, 0.9, 2.1, 0],
        'a door centred on the click along the model’s wall, on the grid');
      bar.use('window');
      bar.tool.click(101, 20, {});
      assert.deepEqual([last().wall_id, last().fill, last().offset, last().width, last().height, last().sill], ['new-2', 'window', 1.4, 1.2, 1.2, 0.9], 'a window in the drafted wall, by its ref');
      bar.tool.click(59, 0, {});
      assert.equal(last().offset, 4.8, 'near the wall’s end the opening stays within it');
      const n = cs.ops.length;
      bar.tool.click(300, 300, {});
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.opening.nowall'), 'no wall there');
      const axisOf = view.axisOf; delete view.axisOf;
      bar.tool.click(30, 0, {});
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.opening.plan'), 'the 3D view has no axes: the plan is asked for');
      view.axisOf = axisOf;
      assert.equal(cs.ops.length, n, 'neither made a step');

      bar.use('slab');
      assert.ok(q('[data-model-tools-slab-thickness]'), 'the slab’s thickness');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {}); bar.tool.click(40, 30, {});
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.slab.close'), 'three corners: the first again closes it');
      bar.tool.click(0, 30, {}); bar.tool.click(0.4, 0.3, {});
      assert.deepEqual([last().tool, last().outline, last().thickness, last().storey], ['create_slab', [[0, 0], [4, 0], [4, 3], [0, 3]], 0.25, 'Plan 1'], 'the slab by its outline');
      assert.deepEqual(bar.state.outline, [], 'and a new outline begins');
      bar.tool.click(0, 0, {}); bar.tool.click(20, 0, {});
      esc();
      assert.deepEqual([bar.state.outline, last().tool], [[], 'create_slab'], 'Esc discards an outline not closed');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Urtag cuts a recess, Upprepa makes a row and Sammansättning makes and dissolves a whole (K3, core 1.31.0)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('e');
    // A plan seen from above, a pixel a decimetre: the model's wall 42 along y = 0 from x 0 to 6, and the stud 43 at x = 20.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (Math.abs(y) < 2 && x >= 0 && x <= 60 ? 42 : Math.abs(x - 200) < 2 && Math.abs(y - 10) < 2 ? 43 : null),
      axisOf: (id) => (id === 42 ? [[0, 0], [6, 0]] : null), snapNear: () => null, cornerNear: () => null,
      select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    let marked = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), marked: () => marked });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const all = (sel) => Array.from(bar.el.querySelectorAll(sel));
    const last = () => cs.ops[cs.ops.length - 1];
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    try {
      assert.ok(tools.GROUPS[0][1].includes('recess') && tools.GROUPS[1][1].includes('array') && tools.GROUPS[1][1].includes('assembly'), 'Urtag under Bygg, Upprepa and Sammansättning under Ändra');
      // Urtag: like Dörr, but empty and of a depth from a side.
      bar.use('recess');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.opening.pick'));
      assert.deepEqual(all('[data-model-tools-opening]').map((x) => x.getAttribute('data-model-tools-opening')), ['width', 'height', 'sill'], 'the recess\'s size and sill');
      set(q('[data-model-tools-recess-depth]'), '0.05');
      set(q('[data-model-tools-recess-side]'), 'right');
      bar.tool.click(32.3, 1, {});
      assert.deepEqual([last().tool, last().wall_id, last().fill, last().offset, last().width, last().height, last().sill, last().depth, last().side], ['create_opening', 42, null, 2.7, 1, 1, 0.5, 0.05, 'right'],
        'a recess 5 cm deep from the right, centred on the click: ' + JSON.stringify(last()));
      // Upprepa: the element, then two points that give the step; the count from the options.
      bar.use('array');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.array.pick'));
      set(q('[data-model-tools-array-count]'), '1');
      assert.equal(/** @type {any} */ (q('[data-model-tools-array-count]')).value, '3', 'fewer than two is refused, the count stays');
      set(q('[data-model-tools-array-count]'), '5');
      bar.tool.click(200, 10, {});
      assert.deepEqual(view.picked, [43], 'the stud picked');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.array.from'));
      bar.tool.click(200, 10, {});
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.array.to'));
      const n = cs.ops.length;
      bar.tool.click(200, 10, {});
      assert.equal(cs.ops.length, n, 'no step for a step of nothing');
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.array.zero'));
      bar.tool.click(206, 10, {});
      assert.deepEqual([last().tool, last().ids, last().count, last().dx, last().dy, last().dz, last().assembly], ['array_elements', [43], 5, 0.6, 0, 0, null], 'a row of five, 0.6 m apart: ' + JSON.stringify(last()));
      assert.equal(last().refs.length, 4, 'a ref per copy');
      // Sammansättning: starts from the marked, a click takes an element in or out, and the options make or dissolve the whole.
      marked = [42];
      bar.use('assembly');
      assert.deepEqual(view.picked, [42], 'the marked to start from');
      assert.equal(q('[data-model-tools-assembly-parts]').textContent, t('model.edit.assembly.parts', { n: 1 }));
      bar.tool.click(200, 10, {});
      assert.deepEqual(view.picked, [42, 43], 'a click takes the stud in');
      bar.tool.click(200, 10, {});
      assert.deepEqual(view.picked, [42], 'and a second click out again');
      bar.tool.click(200, 10, {});
      set(q('[data-model-tools-assembly-name]'), 'Ram 1', 'input');
      set(q('[data-model-tools-assembly-type]'), 'USERDEFINED');
      assert.ok(q('[data-model-tools-assembly-object-type]'), 'Eget slag asks for its name');
      set(q('[data-model-tools-assembly-object-type]'), 'Väggram', 'input');
      set(q('[data-model-tools-assembly-type-name]'), 'RAM-01', 'input');
      /** @type {any} */ (q('[data-model-tools-assembly-make]')).click();
      assert.deepEqual([last().tool, last().ids, last().name, last().predefined_type, last().object_type, last().type_name], ['create_assembly', [42, 43], 'Ram 1', 'USERDEFINED', 'Väggram', 'RAM-01'], 'the whole: ' + JSON.stringify(last()));
      assert.deepEqual(view.picked, [], 'let go after the whole is made');
      assert.ok(/** @type {any} */ (q('[data-model-tools-assembly-make]')).hasAttribute('disabled'), 'nothing chosen: nothing to make');
      bar.tool.click(200, 10, {});
      /** @type {any} */ (q('[data-model-tools-assembly-remove]')).click();
      assert.deepEqual([last().tool, last().ids], ['remove_assembly', [43]], 'Lös upp');
    } finally { bar.destroy(); bar.el.remove(); }
  });

  test('model tools: Beklädnad gives the rooms taken a floor or a ceiling and the walls taken cladding, one create_coverings step (K4)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const { t } = D.require('ui/base');
    // A plan seen from above, a pixel a decimetre: the room 50 around (2, 2), the wall 42 along y = 0 from x 0 to 6.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (Math.abs(y) < 2 && x >= 0 && x <= 60 ? 42 : Math.abs(x - 20) < 5 && Math.abs(y - 20) < 5 ? 50 : null),
      snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const steps = [];
    let marked = [50];
    let types = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return { ref: 'new-' + steps.length }; }, marked: () => marked, types: () => types });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    try {
      assert.ok(tools.GROUPS[0][1].includes('covering'), 'Beklädnad under Bygg');
      bar.use('covering');
      assert.deepEqual(view.picked, [50], 'starts from the marked room');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.covering.pick.space'));
      assert.ok(!q('[data-model-tools-covering-height]') && !q('[data-model-tools-covering-side]'), 'a floor asks for neither a height nor a side');
      set(q('[data-model-tools-covering-thickness]'), '0.03');
      /** @type {any} */ (q('[data-model-tools-covering-make]')).click();
      assert.deepEqual(last(), ['create_coverings', { ids: [50], predefined_type: 'FLOORING', type: null, thickness: 0.03, height: null, side: null, name: null }], 'a floor in the room: ' + JSON.stringify(last()));
      assert.deepEqual(view.picked, [], 'let go after');
      assert.ok(/** @type {any} */ (q('[data-model-tools-covering-make]')).hasAttribute('disabled'), 'nothing chosen: nothing to apply');
      // A ceiling of a type, 2.4 m above the floor: the type gives the thickness.
      types = [{ ref: 'new-9', kind: 'covering', name: 'UT-1' }];
      set(q('[data-model-tools-covering-kind]'), 'CEILING');
      assert.ok(q('[data-model-tools-covering-height]'), 'a ceiling asks for its height');
      set(q('[data-model-tools-type]'), 'new-9');
      assert.ok(!q('[data-model-tools-covering-thickness]'), 'the type gives the thickness');
      set(q('[data-model-tools-covering-height]'), '2.4');
      bar.tool.click(20, 20, {});
      /** @type {any} */ (q('[data-model-tools-covering-make]')).click();
      assert.deepEqual(last()[1], { ids: [50], predefined_type: 'CEILING', type: 'new-9', thickness: null, height: 2.4, side: null, name: null }, 'a ceiling of the type');
      // Cladding on the wall, on its left side, named.
      set(q('[data-model-tools-type]'), '');
      set(q('[data-model-tools-covering-kind]'), 'CLADDING');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.covering.pick.wall'));
      set(q('[data-model-tools-covering-side]'), 'left');
      set(q('[data-model-tools-covering-name]'), 'Panel', 'input');
      bar.tool.click(30, 0, {});
      bar.tool.click(20, 20, {});
      bar.tool.click(20, 20, {});
      assert.deepEqual(view.picked, [42], 'a second click takes the room out again');
      /** @type {any} */ (q('[data-model-tools-covering-make]')).click();
      assert.deepEqual(last()[1], { ids: [42], predefined_type: 'CLADDING', type: null, thickness: 0.03, height: null, side: 'left', name: 'Panel' }, 'cladding on the wall\'s left');
    } finally { bar.destroy(); bar.el.remove(); }
  });

  test('model tools: Bjälklagshål, Rumsgräns, Typ ur element, Kopiera with Vinkel and Beklädnad on slabs and between levels (core 1.33.0)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const { t } = D.require('ui/base');
    // A plan seen from above, a pixel a decimetre: the slab 60 over x 0–8, y 0–6 (away from y = 0), the wall 42 along y = 0.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (Math.abs(y) < 2 && x >= 0 && x <= 60 ? 42 : x >= 0 && x <= 80 && y > 2 && y <= 60 ? 60 : null),
      snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const steps = [];
    let marked = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return { ref: 'new-' + steps.length, description: name + steps.length }; }, marked: () => marked });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    try {
      assert.ok(['slabhole', 'separator'].every((x) => tools.GROUPS[0][1].includes(x)) && tools.GROUPS[1][1].includes('totype'), 'Bjälklagshål and Rumsgräns under Bygg, Typ ur element under Ändra');
      // Bjälklagshål: the slab, then a closed outline; through, then a recess 5 cm from below.
      bar.use('slabhole');
      assert.equal(hint(), t('model.edit.slabhole.pick'));
      bar.tool.click(30, 30, {});
      assert.deepEqual(view.picked, [60], 'the slab picked');
      assert.equal(hint(), t('model.edit.slab.first'));
      for (const p of [[20, 20], [40, 20], [40, 40], [20, 20]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual(last(), ['create_slab_opening', { slab_id: 60, outline: [[2, 2], [4, 2], [4, 4]], depth: null, side: null, name: null }], 'a triangle through the slab: ' + JSON.stringify(last()));
      assert.deepEqual(view.picked, [], 'let go after');
      set(q('[data-model-tools-slabhole-depth]'), '0.05');
      set(q('[data-model-tools-slabhole-side]'), 'bottom');
      for (const p of [[30, 30], [60, 30], [75, 30], [75, 55], [60, 30]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual([last()[1].depth, last()[1].side], [0.05, 'bottom'], 'a recess from below');
      // Rumsgräns: a chain of lines, one step each; Ångra steg takes the last back to its start.
      bar.use('separator');
      assert.equal(hint(), t('model.edit.separator.first'));
      for (const p of [[0, -30], [60, -30], [60, -60]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual(steps.slice(-2).map((x) => [x[0], x[1].start, x[1].end]), [['create_separation_line', [0, -3], [6, -3]], ['create_separation_line', [6, -3], [6, -6]]], 'two lines in a chain');
      assert.equal(hint(), t('model.edit.separator.next'));
      // Typ ur element: the element, a name, Gör typ.
      bar.use('totype');
      bar.tool.click(30, 0, {});
      assert.equal(hint(), t('model.edit.totype.name'));
      /** @type {any} */ (q('[data-model-tools-totype-make]')).click();
      assert.equal(q('[data-model-tools-error]').textContent, t('model.typemaker.noname'), 'a name first');
      set(q('[data-model-tools-totype-name]'), 'YV-1', 'input');
      /** @type {any} */ (q('[data-model-tools-totype-make]')).click();
      assert.deepEqual(last(), ['define_type_from_element', { id: 42, name: 'YV-1' }]);
      // Kopiera with Vinkel: turned about the point it is taken from, then moved; with no angle the step is as before.
      bar.use('copy');
      set(q('[data-model-tools-copy-angle]'), '90');
      for (const p of [[30, 0], [10, 0], [10, 80]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual(last(), ['copy_elements', { ids: [42], dx: 0, dy: 8, dz: 0, angle: 90, about: [1, 0] }], 'a copy turned 90°: ' + JSON.stringify(last()));
      set(q('[data-model-tools-copy-angle]'), '360');
      for (const p of [[30, 0], [10, 0], [10, 80]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual(last()[1], { ids: [42], dx: 0, dy: 8, dz: 0 }, 'a whole turn is no turn');
      // Beklädnad on a slab: insulation under it; a cladding between two levels.
      marked = [60];
      bar.use('covering');
      set(q('[data-model-tools-covering-kind]'), 'INSULATION');
      assert.equal(hint(), t('model.edit.covering.pick.slab'));
      set(q('[data-model-tools-covering-face]'), 'bottom');
      set(q('[data-model-tools-covering-thickness]'), '0.1');
      /** @type {any} */ (q('[data-model-tools-covering-make]')).click();
      assert.deepEqual(last(), ['create_coverings', { ids: [60], predefined_type: 'INSULATION', type: null, thickness: 0.1, height: null, side: 'bottom', name: null }], 'insulation under the slab');
      set(q('[data-model-tools-covering-kind]'), 'CLADDING');
      set(q('[data-model-tools-covering-level="base"]'), '-0.43');
      set(q('[data-model-tools-covering-level="top"]'), '0');
      set(q('[data-model-tools-covering-thickness]'), '0.002');
      bar.tool.click(30, 0, {});
      /** @type {any} */ (q('[data-model-tools-covering-make]')).click();
      assert.deepEqual(last()[1], { ids: [42], predefined_type: 'CLADDING', type: null, thickness: 0.002, height: null, side: null, name: null, base: -0.43, top: 0 }, 'a band between two levels: ' + JSON.stringify(last()[1]));
    } finally { bar.destroy(); bar.el.remove(); }
  });

  test('model tools: Rum makes the room clicked a space with a number that counts up, Balk lays a beam or a stud between two clicks and Pelare stands a column or a stud, as the write tools take them', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('parts');
    // A plan seen from above, a pixel a decimetre: a space 70 of the model over x 10–12, nothing else to pick or snap to.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null,
      spaceAt: (x, y) => (x >= 100 && x <= 120 && y >= 0 && y <= 60 ? 70 : null), snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const steps = [];
    const types = () => cs.ops.filter((op) => op.tool === 'define_type').map((op) => ({ ref: op.ref, kind: op.kind, name: op.name, profile: op.profile ? op.profile.profile : null }));
    const bar = tools.create({ handle: () => view, storeys: () => [storey], types, add: (name, args) => { const out = writeTools.call(cs, name, args); steps.push([name, args, out]); return out; } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    const shape = (o) => Object.assign({ profile: 'rectangle', x: null, y: null, radius: null, outline: null, wall: null, flange: null, fillet: null, section: null }, o);
    try {
      assert.ok(['space', 'beam', 'column'].every((x) => tools.GROUPS[0][1].includes(x) && tools.ICONS[x]), 'Rum, Balk and Pelare under Bygg, each with an icon');
      // Rum: one step per click, the number counting up; a room with a space already, and a room without a name, are refused.
      bar.use('space');
      assert.equal(hint(), t('model.edit.space.pick'));
      assert.equal(/** @type {any} */ (q('[data-model-tools-space="name"]')).value, t('model.edit.space.name.default'), 'Namn starts as Rum');
      set(q('[data-model-tools-space="number"]'), '101', 'input');
      set(q('[data-model-tools-space="name"]'), 'Sovrum', 'input');
      set(q('[data-model-tools-space="height"]'), '2.5');
      bar.tool.click(33, 31, {});
      assert.deepEqual(last().slice(0, 2), ['create_spaces', { storey: 'Plan 1', rooms: [{ at: [3.3, 3.1], index: null, name: 'Sovrum', long_name: null, number: '101', room_type: null }], height: 2.5 }], 'a space at the click: ' + JSON.stringify(last()[1]));
      assert.equal(/** @type {any} */ (q('[data-model-tools-space="number"]')).value, '102', 'the number counts up');
      set(q('[data-model-tools-space="height"]'), '');
      bar.tool.click(63, 31, {});
      assert.deepEqual([last()[1].rooms[0].number, last()[1].height], ['102', null], 'the next room numbered 102, up to the next storey');
      const before = steps.length;
      bar.tool.click(110, 30, {});
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.space.taken'), 'a room with a space already');
      set(q('[data-model-tools-space="name"]'), ' ', 'input');
      bar.tool.click(90, 31, {});
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.space.noname'), 'a name first');
      assert.equal(steps.length, before, 'neither made a step');
      // Balk: two clicks a beam, lying along the line at the height given; the next click starts a new one.
      bar.use('beam');
      assert.equal(hint(), t('model.edit.beam.first'));
      assert.equal(q('[data-model-tools-creates]').textContent, t('model.edit.class.creates', { cls: 'IfcBeam' }));
      assert.ok(q('[data-model-tools-beam="x"]') && !q('[data-model-tools-beam="wall"]') && !q('[data-model-tools-beam="flange"]') && !q('[data-model-tools-beam="section"]'), 'a rectangle has no web, flange or designation');
      set(q('[data-model-tools-beam="z"]'), '2.7');
      bar.tool.click(0, -50, {});
      assert.equal(hint(), t('model.edit.beam.second'));
      bar.tool.click(40, -50, {});
      assert.deepEqual(last().slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcBeam', predefined_type: null, type: null, name: null, at: [0, -5], z: 2.7, rotation: 0, shape: shape({ x: 0.045, y: 0.22, depth: 4, along: 'x' }) }], 'a beam 4 m along x: ' + JSON.stringify(last()[1]));
      assert.equal(hint(), t('model.edit.beam.first'), 'the next click starts a new beam');
      // An I-joist: the I section shows its web, flanges and designation.
      set(q('[data-model-tools-beam="profile"]'), 'i');
      assert.ok(q('[data-model-tools-beam="wall"]') && q('[data-model-tools-beam="flange"]') && q('[data-model-tools-beam="section"]'), 'an I section asks for its web, flanges and designation');
      set(q('[data-model-tools-beam="predefined"]'), 'JOIST');
      set(q('[data-model-tools-beam="x"]'), '0.058'); set(q('[data-model-tools-beam="y"]'), '0.241');
      set(q('[data-model-tools-beam="wall"]'), '0.0095'); set(q('[data-model-tools-beam="flange"]'), '0.038');
      set(q('[data-model-tools-beam="section"]'), 'TJI 230', 'input');
      bar.tool.click(0, -80, {}); bar.tool.click(0, -120, {});
      assert.deepEqual([last()[1].predefined_type, last()[1].at, last()[1].rotation, last()[1].shape], ['JOIST', [0, -8], -90, shape({ profile: 'i', x: 0.058, y: 0.241, wall: 0.0095, flange: 0.038, section: 'TJI 230', depth: 4, along: 'x' })], 'a joist of an I section: ' + JSON.stringify(last()[1]));
      // A beam type with a profile gives the beam its profile, IFC's own way; a stud (IfcMember) takes no type of define_type.
      const typed = writeTools.call(cs, 'define_type', { kind: 'beam', name: 'TJI 230', layers: null, predefined_type: 'JOIST', material: null, material_category: null, profile: { profile: 'i', x: 0.058, y: 0.241, radius: null, wall: 0.0095, flange: 0.038, fillet: null, section: 'TJI 230' } });
      assert.ok(typed.ref && !typed.error, 'the type: ' + JSON.stringify(typed));
      bar.render();
      set(q('[data-model-tools-type]'), typed.ref);
      assert.ok(q('[data-model-tools-profile-from-type]') && !q('[data-model-tools-beam="profile"]'), 'the type gives the profile');
      bar.tool.click(150, -50, {}); bar.tool.click(150, -10, {});
      assert.deepEqual([last()[1].type, last()[1].shape], [typed.ref, shape({ profile: 'type', depth: 4, along: 'x' })], 'a beam of the type: ' + JSON.stringify(last()[1]));
      set(q('[data-model-tools-beam="cls"]'), 'IfcMember');
      assert.ok(!q('[data-model-tools-type]') && q('[data-model-tools-beam="profile"]'), 'a stud takes its own profile, no type');
      assert.equal(q('[data-model-tools-creates]').textContent, t('model.edit.class.creates', { cls: 'IfcMember' }));
      set(q('[data-model-tools-beam="predefined"]'), 'STUD');
      set(q('[data-model-tools-beam="profile"]'), 'rectangle');
      set(q('[data-model-tools-beam="x"]'), '0.045'); set(q('[data-model-tools-beam="y"]'), '0.095'); set(q('[data-model-tools-beam="z"]'), '0');
      set(q('[data-model-tools-beam="name"]'), 'Regel 1', 'input');
      bar.tool.click(300, 0, {}); bar.tool.click(300, 24, {});
      assert.deepEqual(last().slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcMember', predefined_type: 'STUD', type: null, name: 'Regel 1', at: [30, 0], z: 0, rotation: 90, shape: shape({ x: 0.045, y: 0.095, depth: 2.4, along: 'x' }) }], 'a stud: ' + JSON.stringify(last()[1]));
      bar.tool.click(400, 0, {});
      assert.ok(bar.state.base && q('[data-model-tools-finish]'), 'a start given, Klar shows');
      bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {} }));
      assert.equal(bar.state.base, null, 'Esc lets go of the start');
      // Pelare: one click a column, standing, turned and as high as given; a circle and an I section.
      bar.use('column');
      assert.equal(hint(), t('model.edit.column.pick'));
      set(q('[data-model-tools-column="rotation"]'), '30');
      set(q('[data-model-tools-column="height"]'), '2.7');
      bar.tool.click(200, 0, {});
      assert.deepEqual(last().slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', predefined_type: null, type: null, name: null, at: [20, 0], z: 0, rotation: 30, shape: shape({ x: 0.3, y: 0.3, depth: 2.7, along: 'z' }) }], 'a column: ' + JSON.stringify(last()[1]));
      set(q('[data-model-tools-column="profile"]'), 'circle');
      assert.ok(q('[data-model-tools-column="radius"]') && !q('[data-model-tools-column="x"]'), 'a circle asks for its radius');
      set(q('[data-model-tools-column="radius"]'), '0.2');
      bar.tool.click(250, 0, {});
      assert.deepEqual(last()[1].shape, shape({ profile: 'circle', radius: 0.2, depth: 2.7, along: 'z' }), 'a round column');
      set(q('[data-model-tools-column="profile"]'), 'i');
      set(q('[data-model-tools-column="section"]'), 'HEA 200', 'input');
      set(q('[data-model-tools-column="x"]'), '0.2'); set(q('[data-model-tools-column="y"]'), '0.19');
      bar.tool.click(200, 50, {});
      assert.deepEqual(last()[1].shape, shape({ profile: 'i', x: 0.2, y: 0.19, wall: 0.0065, flange: 0.01, section: 'HEA 200', depth: 2.7, along: 'z' }), 'a steel column');
      // Stående regel: Pelare's other class, a standing stud (IfcMember STUD) of a stud's section, without a type.
      set(q('[data-model-tools-column="cls"]'), 'IfcMember');
      assert.equal(q('[data-model-tools-creates]').textContent, t('model.edit.class.creates', { cls: 'IfcMember' }));
      assert.equal(/** @type {any} */ (q('[data-model-tools-column="x"]')).value, '0.045', 'a stud\'s section to start from');
      bar.tool.click(200, 100, {});
      assert.deepEqual(last().slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcMember', predefined_type: 'STUD', type: null, name: null, at: [20, 10], z: 0, rotation: 30, shape: shape({ x: 0.045, y: 0.095, depth: 2.7, along: 'z' }) }], 'a standing stud: ' + JSON.stringify(last()[1]));
      // The write tools took every step as it was given.
      assert.deepEqual(steps.filter((x) => x[2].error).map((x) => [x[0], x[2].error]), [], 'no step refused');
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_spaces', 'create_spaces', 'create_element', 'create_element', 'define_type', 'create_element', 'create_element', 'create_element', 'create_element', 'create_element', 'create_element']);
      assert.deepEqual([cs.ops[0].rooms[0].number, cs.ops[3].shape.section, cs.ops[5].shape.profile, cs.ops[6].predefined_type, cs.ops[10].ifc_class, cs.ops[10].shape.along], ['101', 'TJI 230', 'type', 'STUD', 'IfcMember', 'z'], 'as the steps were given');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Tak follows an outline drawn, Bjälklag slopes, Trappa rises between two clicks with its railing and Räcke follows a path (B2, catalogue 1.34.0)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('forms');
    // A plan seen from above, a pixel a decimetre, nothing to pick or snap to.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null,
      spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], types: () => [], add: (name, args) => { const out = writeTools.call(cs, name, args); steps.push([name, args, out]); return out; } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    const clicks = (...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); };
    try {
      assert.ok(['roof', 'stair', 'railing'].every((x) => tools.GROUPS[0][1].includes(x) && tools.ICONS[x]), 'Tak, Trappa and Räcke under Bygg, each with an icon');
      // Bjälklag with a slope: the outline closed, then two clicks from where its top lies at the storey toward where it rises.
      bar.use('slab');
      set(q('[data-model-tools-slope="kind"]'), 'angle');
      set(q('[data-model-tools-slope="angle"]'), '3');
      clicks([0, 0], [40, 0], [40, 30], [0, 30], [0, 0]);
      assert.equal(hint(), t('model.edit.slope.aim.first'), 'the outline waits for its direction');
      assert.ok(q('[data-model-tools-finish]'), 'Klar lets go of it');
      clicks([0, 0]);
      assert.equal(hint(), t('model.edit.slope.aim.second'));
      clicks([0, 30]);
      assert.equal(last()[0], 'create_slab');
      assert.deepEqual([last()[1].outline, last()[1].slope], [[[0, 0], [4, 0], [4, 3], [0, 3]], { direction: 90, angle: 3, rise: null, at: [0, 0] }], 'a slab rising 3° along y from its first corner: ' + JSON.stringify(last()[1]));
      assert.deepEqual(cs.ops[cs.ops.length - 1].slope, { direction: 90, angle: 3, rise: null, at: [0, 0] }, 'the write tools keep the slope');
      set(q('[data-model-tools-slope="kind"]'), 'rise');
      set(q('[data-model-tools-slope="rise"]'), '0.05');
      set(q('[data-model-tools-slope="dir"]'), 'angle');
      set(q('[data-model-tools-slope="direction"]'), '180');
      clicks([100, 0], [140, 0], [140, 30], [100, 0]);
      assert.deepEqual(last()[1].slope, { direction: 180, angle: null, rise: 0.05, at: null }, 'a rise toward a direction typed, made as the outline closes');
      set(q('[data-model-tools-slope="kind"]'), 'none');
      clicks([200, 0], [240, 0], [240, 30], [200, 0]);
      assert.ok(!('slope' in last()[1]), 'a level slab has no slope');
      // Tak: a gable roof over the outline with the core's own ridge, then one turned by a direction typed, then one pointed out.
      bar.use('roof');
      assert.equal(hint(), t('model.edit.roof.first'));
      assert.equal(q('[data-model-tools-creates]').textContent, t('model.edit.class.creates', { cls: 'IfcRoof' }));
      clicks([0, 100], [60, 100], [60, 140]);
      assert.equal(hint(), t('model.edit.roof.close'));
      clicks([0, 140], [0, 100]);
      assert.deepEqual(last().slice(0, 2), ['create_roof', { storey: 'Plan 1', shape: 'gable', outline: [[0, 10], [6, 10], [6, 14], [0, 14]], pitch: 30, overhang: 0.4, thickness: 0.25, ridge: null, base: null, name: null, type: null, direction: null }], 'a gable roof: ' + JSON.stringify(last()[1]));
      set(q('[data-model-tools-roof="dir"]'), 'angle');
      set(q('[data-model-tools-roof="direction"]'), '45');
      set(q('[data-model-tools-roof="base"]'), '2.7');
      clicks([100, 100], [160, 100], [160, 140], [100, 100]);
      assert.deepEqual([last()[1].direction, last()[1].base, last()[1].outline.length], [45, 2.7, 3], 'its ridge at 45° over a triangle, the eaves 2.7 m up');
      assert.equal(cs.ops[cs.ops.length - 1].direction, 45);
      set(q('[data-model-tools-roof="shape"]'), 'hip');
      assert.ok(!q('[data-model-tools-roof="dir"]'), 'a hip roof has no direction');
      clicks([200, 100], [260, 100], [260, 140], [200, 140], [200, 100]);
      assert.deepEqual([last()[1].shape, last()[1].direction], ['hip', null]);
      set(q('[data-model-tools-roof="shape"]'), 'shed');
      assert.equal(/** @type {any} */ (q('[data-model-tools-roof="pitch"]')).value, '10', 'a shed roof starts at 10°');
      set(q('[data-model-tools-roof="dir"]'), 'pick');
      clicks([300, 100], [360, 100], [360, 140], [300, 140], [300, 100]);
      assert.equal(hint(), t('model.edit.roof.aim.first'));
      clicks([300, 100], [300, 140]);
      assert.deepEqual([last()[1].shape, last()[1].pitch, last()[1].direction], ['shed', 10, 90], 'a shed roof falling the way pointed out');
      set(q('[data-model-tools-roof="shape"]'), 'flat');
      assert.ok(!q('[data-model-tools-roof="pitch"]'), 'a flat roof has no pitch');
      // Trappa: straight from the first click to the second, the risers found by the core, with handrails on both sides.
      bar.use('stair');
      assert.equal(hint(), t('model.edit.stair.first'));
      assert.ok(!q('[data-model-tools-stair="railheight"]'), 'no railing, no height for it');
      set(q('[data-model-tools-stair="rail"]'), 'both');
      set(q('[data-model-tools-stair="max"]'), '0.17');
      clicks([0, 200]);
      assert.equal(hint(), t('model.edit.stair.second'));
      const before = cs.ops.length;
      clicks([0, 245]);
      const made = steps.slice(-2);
      assert.deepEqual(made[0].slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcStair', predefined_type: null, type: null, name: null, at: [0, 20], z: 0, rotation: null, shape: null,
        stair: { risers: null, riser_height: null, tread_length: null, width: 1, thickness: null, landing: null, turn: null, first: null, angle: null, rise: null, max_riser: 0.17, end: [0, 24.5] }, part_of: null, host: null }], 'a straight stair: ' + JSON.stringify(made[0][1]));
      assert.deepEqual([made[1][0], made[1][1].ifc_class, made[1][1].part_of, made[1][1].railing], ['create_element', 'IfcRailing', made[0][2].ref, { path: null, height: 0.9, rail: 0.04, spacing: null, panel: null, sides: 'both', inset: 0.05 }], 'its handrails along it: ' + JSON.stringify(made[1][1]));
      assert.deepEqual(cs.ops.slice(before).map((op) => [op.ifc_class, op.stair ? op.stair.end : null, op.railing ? op.railing.sides : null]), [['IfcStair', [0, 24.5], null], ['IfcRailing', null, 'both']], 'the write tools took both');
      // Ångra steg takes the railing back with the stair.
      /** @type {any} */ (q('[data-model-tools-undo]')).click();
      assert.equal(cs.ops.length, before, 'the stair and its railing went together');
      // A stair turning a half to the left rises from the first click toward the second.
      set(q('[data-model-tools-stair="rail"]'), 'none');
      set(q('[data-model-tools-stair="turn"]'), 'backleft');
      set(q('[data-model-tools-stair="landing"]'), '1.2');
      clicks([100, 200]);
      assert.equal(hint(), t('model.edit.stair.toward'));
      clicks([140, 200]);
      assert.deepEqual([last()[1].rotation, last()[1].stair.turn, last()[1].stair.angle, last()[1].stair.end, last()[1].stair.landing], [0, 'left', 180, null, 1.2], 'a half-turn stair: ' + JSON.stringify(last()[1]));
      // Räcke: along a path; the last point again ends it open, the first again closes it round.
      bar.use('railing');
      assert.equal(hint(), t('model.edit.railing.first'));
      set(q('[data-model-tools-railing="panel"]'), '0.01');
      clicks([0, 300], [40, 300]);
      assert.equal(hint(), t('model.edit.railing.next'));
      clicks([40, 340], [40, 340]);
      assert.deepEqual(last().slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', type: null, name: null, at: null, z: 0, rotation: null, shape: null, stair: null,
        railing: { path: [[0, 30], [4, 30], [4, 34]], height: 1.1, rail: 0.05, spacing: 1.2, panel: 0.01 }, part_of: null, host: null }], 'a railing along the path: ' + JSON.stringify(last()[1]));
      set(q('[data-model-tools-railing="predefined"]'), 'BALUSTRADE');
      clicks([100, 300], [130, 300], [130, 330]);
      assert.equal(hint(), t('model.edit.railing.close'));
      clicks([100, 300]);
      assert.deepEqual([last()[1].predefined_type, last()[1].railing.path], ['BALUSTRADE', [[10, 30], [13, 30], [13, 33], [10, 30]]], 'closed round');
      clicks([200, 300], [230, 300]);
      bar.tool.key(/** @type {any} */ ({ key: 'Enter', preventDefault() {} }));
      assert.deepEqual(last()[1].railing.path, [[20, 30], [23, 30]], 'Enter ends it open');
      assert.deepEqual(steps.filter((x) => x[2].error).map((x) => [x[0], x[2].error]), [], 'no step refused');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Klassificering gives an element created IFC\'s own class in a step right after, which Ångra steg takes back with it (phase 2 g)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('g');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const field = (key, v) => { const f = /** @type {any} */ (q(`[data-model-tools-class="${key}"]`)); f.value = v; f.dispatchEvent(new Event('change')); };
    try {
      bar.use('measure');
      assert.ok(!q('[data-model-tools-class-toggle]') && !q('[data-model-tools-creates]'), 'Mät creates nothing');
      bar.use('wall');
      assert.equal(q('[data-model-tools-creates]').textContent, t('model.edit.class.creates', { cls: 'IfcWall' }), 'the bar names the IFC class the tool creates');
      q('[data-model-tools-class-toggle]').querySelector('button').click();
      field('system', 'CoClass'); field('code', 'NB'); field('name', 'Ytterväggskonstruktion');
      assert.equal(q('[data-model-tools-creates]').textContent, t('model.edit.class.with', { cls: 'IfcWall', name: 'NB Ytterväggskonstruktion', system: 'CoClass' }), 'and the class it gets');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_wall', 'set_classification']);
      assert.deepEqual([cs.ops[1].ids, cs.ops[1].system, cs.ops[1].code, cs.ops[1].name], [['new-1'], 'CoClass', 'NB', 'Ytterväggskonstruktion'], 'the class on the wall, by its ref');
      bar.undo();
      assert.equal(cs.ops.length, 0, 'Ångra steg takes the class and the wall back');
      assert.deepEqual(bar.state.chain, [[0, 0]], 'and the chain to the wall’s start');
      field('name', '');
      bar.tool.click(40, 0, {});
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_wall'], 'without a class there is no classification step');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Egenskaper gives a wall or a slab created its load-bearing, status and partition, as IFC’s common set takes them', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('p');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const set = (key, v) => { const f = q(`[data-model-tools-prop="${key}"]`); f.value = v; f.dispatchEvent(new Event('change')); };
    const props = () => Array.from(bar.el.querySelectorAll('[data-model-tools-prop]')).map((x) => x.getAttribute('data-model-tools-prop'));
    try {
      bar.use('measure');
      assert.ok(!q('[data-model-tools-props-toggle]'), 'Mät creates nothing to give properties');
      bar.use('wall');
      assert.deepEqual(props(), [], 'the row is closed until asked for');
      q('[data-model-tools-props-toggle]').querySelector('button').click();
      assert.deepEqual(props(), ['load_bearing', 'status', 'partition']);
      assert.deepEqual(q('[data-model-tools-prop="status"]').options.map((o) => o.value), [''].concat(writeTools.STATUSES), 'the statuses the catalogue gives');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      const op = cs.ops[0];
      assert.deepEqual(['load_bearing', 'status', 'partition'].map((k) => k in op), [false, false, false], 'none chosen: none given, never guessed');
      set('load_bearing', 'false'); set('status', 'EXISTING');
      bar.tool.click(40, 30, {});
      assert.deepEqual([cs.ops[1].load_bearing, cs.ops[1].status], [false, 'EXISTING']);
      set('load_bearing', 'true'); set('partition', 'true');
      bar.tool.click(0, 30, {});
      assert.ok(q('[data-model-tools-error]') && cs.ops.length === 2, 'a load-bearing partition is refused, and no step is made');
      bar.use('slab');
      assert.deepEqual(props(), ['load_bearing', 'status'], 'a slab is no partition');
      set('status', 'DEMOLISH');
      for (const p of [[0, 0], [40, 0], [40, 30], [0, 0]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual([cs.ops[2].tool, cs.ops[2].load_bearing, cs.ops[2].status, 'partition' in cs.ops[2]], ['create_slab', true, 'DEMOLISH', false]);
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Provhuset’s ground floor modelled with the mouse alone gives the script’s walls, slab, doors and windows (phase 2, done when)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const house = await D.require('tests/fixtures/conformance').provhuset();
    const cs = writeTools.create('provhus-mus');
    // The script's storeys, grid and types: the tools model with the change set's types.
    for (const [name, args] of house.calls.slice(0, 4)) assert.ok(!writeTools.call(cs, name, JSON.parse(JSON.stringify(args))).error, name);
    // The plan from above, a pixel a centimetre; a click on a wall finds the change set's wall by its axis, as the plan's draft does.
    const onSegment = (p, a, b) => { const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2; const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)); return Math.hypot(a[0] + k * (b[0] - a[0]) - p[0], a[1] + k * (b[1] - a[1]) - p[1]) < 0.05; };
    const draftAt = (x, y) => { const w = cs.ops.find((op) => op.tool === 'create_wall' && op.storey === 'Plan 1' && onSegment([x / 100, y / 100], op.start, op.end)); return w ? { ref: w.ref, pts: [w.start, w.end] } : null; };
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 100, y / 100, 100], direction: [0, 0, -1] }), pickAt: () => null, axisOf: () => null, draftAt, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storeys = [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }, { name: 'Plan 2', elevation: 3, frame: { origin: [0, 0, 3], angle: 0 } }];
    const types = () => cs.ops.filter((op) => op.tool === 'define_type').map((op) => ({ ref: op.ref, kind: op.kind, name: op.name, width: op.width || null }));
    const bar = tools.create({ handle: () => view, storeys: () => storeys, add: (name, args) => writeTools.call(cs, name, args), types });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const set = (sel, v) => { const f = q(sel); f.value = String(v); f.dispatchEvent(new Event('change')); };
    const click = (p) => bar.tool.click(p[0] * 100, p[1] * 100, {});
    const esc = () => bar.tool.key({ key: 'Escape', preventDefault() {} });
    try {
      bar.use('wall');
      set('[data-model-tools-type]', 'new-1'); set('[data-model-tools-height]', 2.75);
      q('[data-model-tools-props-toggle]').querySelector('button').click();
      set('[data-model-tools-prop="load_bearing"]', 'true'); set('[data-model-tools-prop="status"]', 'NEW');
      for (const p of [[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]) click(p);
      esc();
      set('[data-model-tools-type]', 'new-2');
      set('[data-model-tools-prop="load_bearing"]', ''); set('[data-model-tools-prop="partition"]', 'true');
      click([6, 0]); click([6, 8]); esc();
      bar.use('slab');
      set('[data-model-tools-type]', 'new-3');
      set('[data-model-tools-prop="load_bearing"]', 'true'); set('[data-model-tools-prop="status"]', '');
      for (const p of [[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]) click(p);
      bar.use('door');
      set('[data-model-tools-opening="width"]', 1);
      click([2.5, 0]);  // Entrance door, 2 m along the south wall
      bar.use('window');
      for (const p of [[7.6, 0], [10, 3.6], [7.4, 8], [2.6, 8], [0, 4.4]]) click(p);  // the windows S, E, N1, N2 and W
      bar.use('door');
      set('[data-model-tools-opening="width"]', 0.9);
      click([6, 5.45]);  // Inner door 1, 5 m along the inner wall
      const pick = (op, keys) => keys.map((k) => op[k]);
      const mine = cs.ops.slice(4); const script = house.steps;
      const walls = script.filter((op) => op.tool === 'create_wall' && op.storey === 'Plan 1');
      const slab = script.find((op) => op.tool === 'create_slab' && op.storey === 'Plan 1');
      const openings = script.filter((op) => op.tool === 'create_opening' && ['new-4', 'new-5', 'new-6', 'new-7', 'new-8'].includes(op.wall_id));
      assert.deepEqual(mine.map((op) => op.tool), walls.map((op) => op.tool).concat(['create_slab'], openings.map((op) => op.tool)), 'five walls, a slab and seven openings');
      const WALL = ['storey', 'start', 'end', 'thickness', 'height', 'type', 'load_bearing', 'status', 'partition'];
      assert.deepEqual(mine.slice(0, 5).map((op) => pick(op, WALL)), walls.map((op) => pick(op, WALL)), 'the walls, with their types, the layers’ thickness and Egenskaper');
      const SLAB = ['storey', 'outline', 'thickness', 'type', 'load_bearing', 'status'];
      assert.deepEqual(pick(mine[5], SLAB), pick(slab, SLAB), 'the slab');
      const OPENING = ['wall_id', 'offset', 'width', 'height', 'sill', 'fill'];
      assert.deepEqual(mine.slice(6).map((op) => pick(op, OPENING)), openings.map((op) => pick(op, OPENING)), 'the doors and windows, in their walls by their refs');
      // What the script says besides is the names, which the inspector gives in phase 3.
      return `${mine.length} steps as the script’s, but for ${Array.from(new Set(walls.flatMap((op) => Object.keys(op).filter((k) => !WALL.includes(k) && k !== 'tool' && k !== 'ref')))).join(', ')}`;
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('Ändra in the inspector: name, measures, type, status and a property of the templates become steps in Ändringar, whole or not at all (phase 3 a)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    // Python is stubbed: what _ifc_edit_file reads of a wall, its model's one wall type and two of IfcOpenShell's templates.
    const real = ifcOps.editInfoOf; const asked = [];
    ifcOps.editInfoOf = async (datasetId, id) => { asked.push([datasetId, id]); return { parameters: { id, kind: 'wall', name: 'Vägg 1.1', start: [0, 0], end: [5, 0], thickness: 0.2, height: 2.7, type: null }, types: [{ id: 900, guid: '0qdLUOgpv7RPfT4VrHaqaO', name: 'YV-01' }],
      templates: [{ name: 'Pset_WallCommon', properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'] }, { name: 'FireRating', kind: 'text' }, { name: 'IsExternal', kind: 'boolean' }, { name: 'LoadBearing', kind: 'boolean' }] },
        { name: 'Pset_Condition', properties: [{ name: 'AssessmentCondition', kind: 'text' }] }], description: 'Betong', tag: null, taggable: true }; };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const done = [];
    const open = () => edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1' }, add: (name, args) => panel.add(name, args), onDone: (n) => done.push(n) });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    try {
      const ed = await settled(open());
      assert.deepEqual(asked, [[own.id, wallId]], 'Python is asked once, for the chosen element');
      const fields = Array.from(ed.el.querySelectorAll('[data-element-edit-field]')).map((x) => x.getAttribute('data-element-edit-field'));
      assert.deepEqual(fields, ['name', 'description', 'tag', 'thickness', 'height'], 'a wall\'s name, description, tag, thickness and height');
      assert.equal(/** @type {any} */ (ed.el.querySelector('[data-element-edit-field="description"]')).value, 'Betong', 'the description as the file has it');
      assert.equal(/** @type {any} */ (ed.el.querySelector('[data-element-edit-field="thickness"]')).value, '0.2', 'as get_parameters read them');
      assert.ok(ed.el.querySelector('[data-element-edit-type]') && ed.el.querySelector('[data-element-edit-status]'), 'the model\'s wall types and the common set\'s statuses');
      assert.ok(!ed.el.querySelector('[data-element-edit-hazard]'), 'no Farligt ämne where the templates have no Pset_Risk (IFC4)');
      assert.equal(await ed.apply(), 0, 'nothing given, nothing added');
      assert.equal(ed.state.error, t('element.edit.err.none'));
      // The template's properties, without Status (its own field) and IsExternal (the topology's on a wall).
      const psetSelect = /** @type {any} */ (ed.el.querySelector('[data-element-edit-pset]'));
      psetSelect.value = 'Pset_WallCommon'; psetSelect.dispatchEvent(new Event('change'));
      const propSelect = /** @type {any} */ (ed.el.querySelector('[data-element-edit-prop]'));
      assert.deepEqual(propSelect.options.map((o) => o.value), ['', 'FireRating', 'LoadBearing'], 'Status and IsExternal are not offered');
      ed.state.values.thickness = '0,25'; ed.state.values.name = 'Yttervägg'; ed.state.type = '900'; ed.state.status = 'EXISTING'; ed.state.prop = 'FireRating'; ed.state.value = 'EI60';
      ed.state.values.tag = 'V-01';
      assert.equal(await ed.apply(), 4, 'four steps');
      assert.deepEqual(done, [4], 'the editor closes with them');
      assert.deepEqual(panel.state.changeset.ops.map((op) => op.tool), ['edit_element', 'set_attributes', 'set_properties', 'set_properties']);
      // Beskrivning as it was is left out; the new Tag by the element's id (set_attributes).
      assert.deepEqual(panel.state.changeset.ops[1].items, [{ id: wallId, tag: 'V-01' }], 'the tag only');
      const e1 = panel.state.changeset.ops[0];
      assert.deepEqual([e1.id, e1.name, e1.thickness, e1.type, e1.height], [wallId, 'Yttervägg', 0.25, 900, undefined], 'the name, the thickness with a decimal comma and the type; the height as it was is left out');
      assert.deepEqual([panel.state.changeset.ops[2].pset, panel.state.changeset.ops[2].properties], ['Pset_WallCommon', { Status: 'EXISTING' }], 'the status in the common set');
      assert.deepEqual([panel.state.changeset.ops[3].pset, panel.state.changeset.ops[3].properties], ['Pset_WallCommon', { FireRating: 'EI60' }], 'the property of the template');
      // A step the write tools refuse takes back those before it: the change set is as it was.
      const ed2 = await settled(open());
      ed2.state.values.name = 'Ny'; ed2.state.pset = '*own'; ed2.state.ownPset = 'Pset_'; ed2.state.ownProp = 'Ljud'; ed2.state.value = '40';
      assert.equal(await ed2.apply(), 0, 'refused');
      assert.equal(panel.state.changeset.ops.length, 4, 'the rename before it is taken back');
      assert.ok(ed2.el.querySelector('[data-element-edit-error]'), 'and the refusal is shown');
      // A number with its unit is refused before any step.
      const ed3 = await settled(open());
      ed3.state.values.height = '2.7 m';
      assert.equal(await ed3.apply(), 0);
      assert.equal(ed3.state.error, t('element.edit.err.number', { field: t('element.edit.height') }));
      // A set of one's own takes a number as a number.
      ed3.state.values.height = ''; ed3.state.pset = '*own'; ed3.state.ownPset = 'SE-Prov-1_Akustik'; ed3.state.ownProp = 'Ljudklass'; ed3.state.value = '40';
      assert.equal(await ed3.apply(), 1);
      assert.deepEqual(panel.state.changeset.ops[4].properties, { Ljudklass: 40 });
      // Several properties at once (K9 #10): Lägg till keeps the row filled in and empties it for the next; all of a set go in one step.
      const ed4 = await settled(open());
      const pick = (sel, v) => { const f = /** @type {any} */ (ed4.el.querySelector(sel)); f.value = v; f.dispatchEvent(new Event('change')); };
      pick('[data-element-edit-pset]', 'Pset_WallCommon');
      ed4.state.prop = 'FireRating'; ed4.state.value = 'EI90';
      /** @type {any} */ (ed4.el.querySelector('[data-element-edit-prop-add]')).click();
      assert.deepEqual([ed4.el.querySelectorAll('[data-element-edit-more]').length, ed4.state.prop, ed4.state.value], [1, '', ''], 'one added, the row empty');
      ed4.state.prop = 'LoadBearing'; ed4.state.value = 'true';
      /** @type {any} */ (ed4.el.querySelector('[data-element-edit-prop-add]')).click();
      ed4.state.pset = '*own'; ed4.state.ownPset = 'SE-Prov-1_Akustik'; ed4.state.ownProp = 'Ljudklass'; ed4.state.value = '45';
      assert.equal(await ed4.apply(), 2, 'one step per set');
      const props = panel.state.changeset.ops.slice(-2).map((op) => [op.pset, op.properties]);
      assert.deepEqual(props, [['Pset_WallCommon', { FireRating: 'EI90', LoadBearing: true }], ['SE-Prov-1_Akustik', { Ljudklass: 45 }]], 'the two of the template in one step, the own set in another: ' + JSON.stringify(props));
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: Byt klass finds element classes, offers the new class\'s predefined types, ObjectType for USERDEFINED and Ta bort från typen only with a type; change_class goes last, by GlobalId', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    const GUID = '1hQw0y1Bz0bA9Jk3m6yX7Q';
    // Python is stubbed: the wall's own PredefinedType, and the class search (types, features and the spatial structure among its hits).
    const realInfo = ifcOps.editInfoOf; const realSearch = ifcOps.classSearch; const searched = [];
    let typed = null;
    ifcOps.editInfoOf = async (datasetId, id) => ({ parameters: { id, kind: 'wall', name: 'Vägg 1.1', thickness: 0.2, height: 2.7, type: null }, types: [], templates: [], storeys: [], storey: null, material: null,
      classes: [], systems: [], typed, predefined: 'NOTDEFINED', objectType: null });
    ifcOps.classSearch = async (datasetId, query) => {
      searched.push(query);
      if (query === 'IfcMember') return [{ class: 'IfcMember', predefined_types: [{ name: 'BRACE' }, { name: 'OLDPOST', deprecated: true }, { name: 'POST' }, { name: 'USERDEFINED' }, { name: 'NOTDEFINED' }] }, { class: 'IfcMemberType', occurrence_class: 'IfcMember', predefined_types: [] }];
      return [{ class: 'IfcMember', predefined_types: [{ name: 'BRACE' }] }, { class: 'IfcMemberType', occurrence_class: 'IfcMember', predefined_types: [] }, { class: 'IfcSpace', predefined_types: [] },
        { class: 'IfcOpeningElement', predefined_types: [] }, { class: 'IfcRailing', predefined_types: [] }];
    };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = () => settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1', guid: GUID }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    const until = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 20)); } };
    const choose = (el, value) => { el.value = value; el.dispatchEvent(new Event('change')); };
    const last = () => panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
    try {
      const a = await open();
      const now = a.el.querySelector('[data-element-edit-ifcclass-now]');
      assert.ok(now && now.textContent.includes('IfcWall') && !now.textContent.includes('NOTDEFINED'), 'the class now, NOTDEFINED not named: ' + (now && now.textContent));
      assert.ok(!a.el.querySelector('[data-element-edit-predefined]') && !a.el.querySelector('[data-element-edit-objecttype]') && !a.el.querySelector('[data-element-edit-detach]'), 'nothing more before a class is chosen');
      const query = /** @type {any} */ (a.el.querySelector('[data-element-edit-ifcclass-search]'));
      query.value = 'member'; query.dispatchEvent(new Event('input'));
      const to = /** @type {any} */ (a.el.querySelector('[data-element-edit-ifcclass-to]'));
      await until(() => to.options.length > 1, 'the hits');
      assert.deepEqual(searched, ['member'], 'Python searched once, after the typing');
      assert.deepEqual(to.options.map((o) => o.value), ['', 'IfcMember', 'IfcRailing'], 'element classes only: no type, feature or space');
      choose(to, 'IfcMember');
      const pre = /** @type {any} */ (await until(() => a.el.querySelector('[data-element-edit-predefined]'), 'the predefined types'));
      assert.equal(searched[1], 'IfcMember', 'the class\'s own name gives all its values');
      assert.deepEqual(pre.options.map((o) => o.value), ['', 'BRACE', 'POST', 'USERDEFINED', 'NOTDEFINED'], 'its values, the deprecated left out');
      assert.ok(!a.el.querySelector('[data-element-edit-detach]') && !a.el.querySelector('[data-element-edit-ifcclass-typed]'), 'no Ta bort från typen without a type');
      assert.ok(a.el.querySelector('[data-element-edit-ifcclass-after]'), 'the new class\'s sets come when Ändra opens again');
      assert.ok(!a.el.querySelector('[data-element-edit-objecttype]'), 'no ObjectType before USERDEFINED');
      choose(pre, 'USERDEFINED');
      assert.ok(a.el.querySelector('[data-element-edit-objecttype]'), 'ObjectType for USERDEFINED');
      a.state.values.name = 'Stag 1';
      assert.equal(await a.apply(), 0, 'USERDEFINED without its name is refused');
      assert.equal(a.state.error, t('element.edit.ifcclass.err.objecttype'));
      assert.equal(panel.state.changeset.ops.length, 0, 'nothing added');
      a.state.reclass.objectType = ' Stag ';
      assert.equal(await a.apply(), 2, 'the rename and the class');
      assert.deepEqual(panel.state.changeset.ops.map((op) => op.tool), ['edit_element', 'change_class'], 'the class last');
      assert.equal(JSON.stringify(last()), JSON.stringify({ tool: 'change_class', ids: [GUID], ifc_class: 'IfcMember', predefined_type: 'USERDEFINED', object_type: 'Stag' }), 'by GlobalId, without detach');
      // A typed element: Ta bort från typen, and the step with detach when chosen.
      typed = { id: 501, name: 'YV1', ifc_class: 'IfcWallType' };
      const b = await open();
      const q2 = /** @type {any} */ (b.el.querySelector('[data-element-edit-ifcclass-search]'));
      q2.value = 'member'; q2.dispatchEvent(new Event('input'));
      const to2 = /** @type {any} */ (b.el.querySelector('[data-element-edit-ifcclass-to]'));
      await until(() => to2.options.length > 1, 'the hits');
      choose(to2, 'IfcMember');
      assert.equal(b.state.reclass.to, 'IfcMember');
      const off = /** @type {any} */ (b.el.querySelector('[data-element-edit-detach]'));
      assert.ok(off && b.el.querySelector('[data-element-edit-ifcclass-typed]'), 'Ta bort från typen and what happens to the type');
      off.checked = true; off.dispatchEvent(new Event('change'));
      await until(() => b.state.reclass.values, 'the values');
      assert.equal(await b.apply(), 1);
      assert.equal(JSON.stringify(last()), JSON.stringify({ tool: 'change_class', ids: [GUID], ifc_class: 'IfcMember', predefined_type: null, detach: true }), 'detach, no predefined type');
      // The class and the predefined type it has already: no step.
      const c = await open();
      c.state.reclass.to = 'IfcWall'; c.state.reclass.predefined = 'NOTDEFINED';
      assert.equal(await c.apply(), 0);
      assert.equal(c.state.error, t('element.edit.err.none'), 'nothing to change');
      // A space is no building element: no row.
      const d = await settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcSpace', namn: 'Rum' }, add: () => ({}), onDone: () => {} }));
      assert.ok(!d.el.querySelector('[data-element-edit-ifcclass-search]'), 'no Klass for a space');
    } finally { ifcOps.editInfoOf = realInfo; ifcOps.classSearch = realSearch; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: Farligt ämne writes Pset_Risk\'s RiskType and NatureOfRisk on the element or its type, where the templates offer the set (F197 b)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    // Python is stubbed: a wall of a type, with IFC 4.3's Pset_Risk among its templates (RiskType's values in part).
    const real = ifcOps.editInfoOf;
    const info = { parameters: { id: wallId, kind: 'wall', name: 'Vägg 1.1', thickness: 0.22, height: 2.7, type: 'YV1' }, types: [], storeys: [], storey: null, material: null, classes: [], systems: [],
      typed: { id: 501, name: 'YV1', ifc_class: 'IfcWallType' },
      templates: [{ name: 'Pset_Risk', properties: [{ name: 'RiskName', kind: 'text' }, { name: 'RiskType', kind: 'enum', values: ['ASBESTOSEFFECTS', 'CHEMICALEFFECTS', 'FALL', 'HAZARD', 'LEADEFFECTS', 'OTHER'] }, { name: 'NatureOfRisk', kind: 'text' }] }] };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = () => settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    const last = () => panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
    try {
      const a = await open();
      const kind = /** @type {any} */ (a.el.querySelector('[data-element-edit-hazard]'));
      assert.deepEqual(kind.options.map((o) => o.value), ['', 'ASBESTOSEFFECTS', 'LEADEFFECTS', 'CHEMICALEFFECTS'], 'the substances the template has, in the app\'s order; not the risks of the work');
      assert.ok(kind.options[1].label === t('element.edit.hazard.ASBESTOSEFFECTS'), 'named in words');
      assert.ok(a.el.querySelector('[data-element-edit-hazard-text]'), 'with NatureOfRisk');
      const on = /** @type {any} */ (a.el.querySelector('[data-element-edit-hazard-on]'));
      assert.deepEqual([on.options.map((o) => o.value), on.value], [['element', 'type'], 'element'], 'on the element first');
      a.state.hazardText = 'PCB i fogmassan';
      assert.equal(await a.apply(), 0, 'a text without a substance is refused');
      assert.equal(a.state.error, t('element.edit.err.hazard'));
      a.state.hazard = 'CHEMICALEFFECTS';
      assert.equal(await a.apply(), 1, 'one step');
      assert.deepEqual([last().tool, last().ids, last().pset, last().properties], ['set_properties', [wallId], 'Pset_Risk', { RiskType: 'CHEMICALEFFECTS', NatureOfRisk: 'PCB i fogmassan' }], 'RiskType and NatureOfRisk on the element');
      const b = await open();
      b.state.hazard = 'ASBESTOSEFFECTS'; b.state.hazardOn = 'type';
      assert.equal(await b.apply(), 1);
      assert.deepEqual([last().ids, last().properties], [[501], { RiskType: 'ASBESTOSEFFECTS' }], 'on the type, without a text');
      // IFC4's templates offer Pset_Risk only for processes: no field.
      info.templates = [{ name: 'Pset_Risk', properties: [{ name: 'RiskType', kind: 'text' }] }];
      const c = await open();
      assert.ok(!c.el.querySelector('[data-element-edit-hazard]'), 'no field without RiskType\'s values');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra de markerade: status for many elements in one set_status step (B3) and a substance per class and set, only where the templates have them (PLAN 30 c)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const batch = D.require('ui/bearbeta/elements-batch');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    // Python is stubbed: walls with IFC 4.3's templates, slabs with a common set but no Pset_Risk, a proxy with neither.
    const real = ifcOps.editInfoOf;
    const common = (name) => ({ name, properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER'] }] });
    const risk = { name: 'Pset_Risk', properties: [{ name: 'RiskType', kind: 'enum', values: ['ASBESTOSEFFECTS', 'LEADEFFECTS', 'FALL'] }, { name: 'NatureOfRisk', kind: 'text' }] };
    const TEMPLATES = { 1: [common('Pset_WallCommon'), risk], 3: [common('Pset_SlabCommon')], 4: [] };
    const asked = [];
    ifcOps.editInfoOf = async (id, el) => { asked.push(el); return { templates: JSON.parse(JSON.stringify(TEMPLATES[el])) }; };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const elements = [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcWall' }, { id: 3, typ: 'IfcSlab' }, { id: 4, typ: 'IfcBuildingElementProxy' }];
    const settled = (b) => new Promise((resolve) => { const tick = () => (b.state.loading ? setTimeout(tick, 20) : resolve(b)); tick(); });
    let done = -1;
    const open = () => settled(batch.create({ datasetId: own.id, elements, add: (name, args) => panel.add(name, args), onDone: (n) => { done = n; } }));
    const ops = () => panel.state.changeset.ops;
    try {
      const a = await open();
      assert.deepEqual(asked, [1, 3, 4], 'one element per class read');
      assert.ok(a.el.querySelector('[data-model-batch-status]') && a.el.querySelector('[data-model-batch-hazard]'), 'status, and the substance since a class has Pset_Risk');
      const all7 = { name: 'Pset_WallCommon', properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER', 'NOTKNOWN', 'UNSET'] }] };
      assert.deepEqual(batch.stepsFor([{ id: 7, typ: 'IfcWall' }, { id: 8, typ: 'IfcSpace' }], { IfcWall: [all7], IfcSpace: [] }, { status: 'NOTKNOWN' }),
        { steps: [{ tool: 'set_status', args: { ids: [7], status: 'NOTKNOWN' } }], noStatus: 1, noHazard: 0 }, 'any of IFC\'s seven statuses, where the class has it');
      assert.equal(await a.apply(), 0, 'nothing chosen');
      assert.equal(a.state.error, t('model.batch.err.none'));
      a.state.status = 'DEMOLISH'; a.state.hazard = 'ASBESTOSEFFECTS'; a.state.text = 'Asbest i fogarna';
      assert.equal(await a.apply(), 2, 'Rivs on walls and slabs in one step, asbestos on the walls');
      assert.equal(done, 2);
      assert.deepEqual(ops().map((o) => [o.tool, o.ids, o.status || o.pset, o.properties || null]), [
        ['set_status', [1, 2, 3], 'DEMOLISH', null], ['set_properties', [1, 2], 'Pset_Risk', { RiskType: 'ASBESTOSEFFECTS', NatureOfRisk: 'Asbest i fogarna' }]]);
      assert.equal(a.state.left, `${t('model.batch.noStatus.one')} ${t('model.batch.noHazard', { n: 2 })}`, 'the elements left out are said');
      // A substance no class's template has adds nothing, and a text without a substance is refused.
      const b = await open();
      b.state.hazard = 'SILICADUST';
      assert.equal(await b.apply(), 0);
      assert.equal(b.state.error, t('model.batch.err.nothing'));
      b.state.hazard = ''; b.state.text = 'PCB';
      assert.equal(await b.apply(), 0);
      assert.equal(b.state.error, t('element.edit.err.hazard'));
      // IFC4: no class offers Pset_Risk, so no substance field.
      TEMPLATES[1] = [common('Pset_WallCommon')];
      const c = await open();
      assert.ok(!c.el.querySelector('[data-model-batch-hazard]') && c.el.querySelector('[data-model-batch-no-risk]'), 'said why there is no substance');
      assert.equal(ops().length, 2, 'nothing more added');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Faser: the model\'s phases and those of the change set, a new phase with its days, the marked given and taken out, and one removed when confirmed (B3)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const writeTools = D.require('ai/write-tools');
    const real = ifcOps.phasesOf;
    // Python is stubbed: one schedule with a demolition of two elements.
    const FACTS = { schedules: [{ id: '2Sched0000000000000001', name: 'Ombyggnad', phases: ['3Phase0000000000000001'] }],
      phases: [{ id: '3Phase0000000000000001', name: 'Rivning', identification: 'E1', predefined_type: 'DEMOLITION', schedule: '2Sched0000000000000001', parent: null, start: '2027-03-01', finish: '2027-03-31', after: [], elements: ['1aaaaaaaaaaaaaaaaaaaaa', '1bbbbbbbbbbbbbbbbbbbbb'] }],
      elements: {} };
    ifcOps.phasesOf = async () => JSON.parse(JSON.stringify(FACTS));
    const cs = writeTools.create('phases');
    let picked = [];
    const asked = [];
    const settled = (p) => new Promise((resolve) => { const tick = () => (p.state.loading ? setTimeout(tick, 20) : resolve(p)); tick(); });
    const panel = await settled(D.require('ui/bearbeta/phases-panel').create({ datasetId: 'phases', picked: () => picked, add: (name, args) => writeTools.call(cs, name, args), pending: () => cs.ops,
      confirm: async (text) => { asked.push(text); return asked.length > 1; } }));
    document.body.appendChild(panel.el);
    const q = (sel) => panel.el.querySelector(sel);
    const set = (el, value) => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
    try {
      const first = q('[data-model-phase="3Phase0000000000000001"]');
      assert.ok(first && first.textContent.includes('Rivning') && first.textContent.includes('E1') && first.textContent.includes(t('model.phase.type.DEMOLITION')) && first.textContent.includes('2027-03-01 – 2027-03-31')
        && first.textContent.includes(t('model.phases.elements', { n: 2 })), 'the phase with its facts: ' + (first && first.textContent));
      // Ny fas: a name first, days in order, then a create_phase step after the demolition.
      /** @type {any} */ (q('[data-model-phases-make]')).click();
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(q('[data-model-phases-error]').textContent, t('model.phases.err.name'));
      set(q('[data-model-phases-field="name"]'), 'Nybyggnad');
      set(q('[data-model-phases-field="start"]'), '2027-05-01');
      set(q('[data-model-phases-field="finish"]'), '2027-04-01');
      assert.equal(await panel.make(), false);
      assert.equal(q('[data-model-phases-error]').textContent, t('model.phases.err.order'));
      set(q('[data-model-phases-field="finish"]'), '2027-09-30');
      set(q('[data-model-phases-field="identification"]'), 'N1');
      set(q('[data-model-phases-field="type"]'), 'CONSTRUCTION');
      set(q('[data-model-phases-field="after"]'), '3Phase0000000000000001');
      assert.equal(await panel.make(), true);
      const op = cs.ops[0];
      assert.deepEqual([op.tool, op.name, op.identification, op.schedule, op.predefined_type, op.start, op.finish, op.sequence_after, op.ref], ['create_phase', 'Nybyggnad', 'N1', null, 'CONSTRUCTION', '2027-05-01', '2027-09-30', '3Phase0000000000000001', 'new-1'], 'the step: ' + JSON.stringify(op));
      const made = q('[data-model-phase="new-1"]');
      assert.ok(made && made.getAttribute('data-model-phase-pending') === 'true' && made.textContent.includes(t('model.phases.pending')) && !made.querySelector('[data-model-phase-remove]'), 'the new phase from the change set, removed by Ångra steg, not here');
      assert.equal(/** @type {any} */ (q('[data-model-phases-field="name"]')).value, '', 'the form empties');
      // Ge markerade: nothing marked is refused; then the marked to the new phase and out of the demolition.
      assert.equal(await panel.assign('new-1'), false);
      assert.equal(q('[data-model-phases-error]').textContent, t('model.phases.err.none'));
      picked = [12, 13];
      /** @type {any} */ (q('[data-model-phase-give="new-1"]')).click();
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(await panel.assign('3Phase0000000000000001', true), true);
      assert.deepEqual(cs.ops.slice(1).map((o) => [o.tool, o.ids, o.phase, o.remove || false]), [['assign_phase', [12, 13], 'new-1', false], ['assign_phase', [12, 13], '3Phase0000000000000001', true]]);
      assert.equal(q('[data-model-phases-note]').textContent, t('model.phases.left', { n: 2, name: 'Rivning' }));
      // Ta bort: not without the person's yes; with it, a remove_phase step that the approval confirms again.
      assert.equal(await panel.drop('3Phase0000000000000001'), false, 'not confirmed');
      assert.ok(asked[0].includes('Rivning'));
      assert.equal(await panel.drop('3Phase0000000000000001'), true);
      assert.deepEqual([cs.ops[3].tool, cs.ops[3].id, cs.ops[3].confirm], ['remove_phase', '3Phase0000000000000001', true]);
      assert.equal(writeTools.summary(cs).deletes, 1, 'a deletion the person confirms again before approval');
      assert.deepEqual(cs.ops.map((o) => o.error || null).filter(Boolean), [], 'the write tools took every step');
    } finally { ifcOps.phasesOf = real; panel.destroy(); }
  }, 30000);

  test('Faser: Python reads the phases and statuses of a model (the core\'s phase_facts), and the native report finds a status of a type\'s common set', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { bridge } = D.require('data/python-bridge');
    await bridge.start();
    const code = [
      'import json, ifcopenshell, ifcopenshell.api, dataspatium, ifc_model_ops',
      'm = ifc_model_ops.new_model(schema="IFC4")',
      'cs = dataspatium._ChangeSet(m)',
      'cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None},',
      '  {"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [6, 0], "thickness": 0.2, "height": 3, "name": "W1"},',
      '  {"tool": "create_phase", "name": "Rivning", "identification": "E1", "description": None, "schedule": "Ombyggnad", "predefined_type": "DEMOLITION", "start": "2027-03-01", "finish": "2027-03-31", "sequence_after": None},',
      '  {"tool": "assign_phase", "ids": ["new-1"], "phase": "new-2"}, {"tool": "set_status", "ids": ["new-1"], "status": "DEMOLISH"}])',
      'facts = cs.phase_facts()',
      'print("PHASES", json.dumps([[p["name"], p["identification"], p["predefined_type"], p["start"], p["finish"], len(p["elements"])] for p in facts["phases"]] + [sorted(v["status"] for v in facts["elements"].values())]))',
      // A piece of furniture with a status of its own set: the report writes it where the core's status_set finds it.
      'f = ifcopenshell.api.run("root.create_entity", m, ifc_class="IfcFurniture", name="Bord")',
      'ps = ifcopenshell.api.run("pset.add_pset", m, product=f, name="EPset_Status")',
      'ifcopenshell.api.run("pset.edit_pset", m, pset=ps, properties={"Status": "Befintlig"})',
      'where = dataspatium._ChangeSet(m).status_set(f)',
      'steps = [s for s in dataspatium._ifc_native_report(m)["steps"] if s["tool"] in ("set_status", "set_properties") and f.GlobalId in s["args"]["ids"]]',
      'print("NATIVE", json.dumps([where, steps]))',
    ].join('\n');
    const out = await bridge.run(code);
    const text = out.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
    const line = (tag) => text.split('\n').find((l) => l.startsWith(tag + ' '));
    assert.ok(line('PHASES') && line('NATIVE'), 'read: ' + JSON.stringify(out.entries.map((e) => (e.text || '').slice(0, 600))));
    assert.deepEqual(JSON.parse(line('PHASES').slice(7)), [['Rivning', 'E1', 'DEMOLITION', '2027-03-01', '2027-03-31', 1], ['DEMOLISH']], 'the phase with its days and element, and the element\'s status');
    const [where, steps] = JSON.parse(line('NATIVE').slice(7));
    if (where && /TypeCommon$/.test(where)) assert.deepEqual(steps.map((s) => [s.tool, s.args.status]), [['set_status', 'EXISTING']], 'a status in ' + where + ' is written by set_status');
    else if (where) assert.deepEqual(steps.map((s) => [s.tool, s.args.pset]), [['set_properties', where]], 'a status in ' + where);
    else assert.deepEqual(steps, [], 'no set holds a status of furniture in IFC4');
    // The panel's reader on a model dataset: a phase another program wrote, read from the dataset's file.
    const base = fixtures.ifcText({ walls: 2 });
    const w1 = Number(/#(\d+)=IFCWALL\(/.exec(base)[1]);
    const text2 = base.replace('ENDSEC;\nEND-ISO-10303-21;', ["#99101=IFCTASK('0PhaseTaskDemolition01',$,'Rivning',$,$,'E1',$,$,$,.F.,$,$,.DEMOLITION.);",
      `#99102=IFCRELASSIGNSTOPROCESS('0PhaseAssignDemolitio1',$,$,$,(#${w1}),$,#99101,$);`, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n'));
    const own = await importer.run(new File([text2], 'faser.ifc'), { format: 'model' }, null, 'Faser');
    try {
      const facts = await D.require('data/ifc-ops').phasesOf(own.id);
      assert.deepEqual(facts.phases.map((p) => [p.id, p.name, p.identification, p.predefined_type, p.elements.length]), [['0PhaseTaskDemolition01', 'Rivning', 'E1', 'DEMOLITION', 1]], 'read from the dataset: ' + JSON.stringify(facts).slice(0, 400));
    } finally { await datasets.remove(own.id).catch(() => {}); }
    return 'ok: ' + (where || 'none');
  }, 600000);

  test('Ändra in the inspector: Karm och bågar of a typed door changes its type by edit_fill_type, only what differs (core 1.12.0, PLAN 25.11)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const writeTools = D.require('ai/write-tools');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    // Python is stubbed: a door of the type D1, which two doors map.
    const real = ifcOps.editInfoOf;
    const info = { parameters: { id: 61, kind: 'opening', name: 'Dörr 1', width: 0.9, height: 2.1, sill: 0, offset: 1 }, types: [], templates: [], storeys: [], storey: null, material: null, classes: [], systems: [],
      typed: { id: 501, name: 'D1', ifc_class: 'IfcDoorType' },
      fill: { kind: 'door', operation: 'SINGLE_SWING_LEFT', width: 0.9, height: 2.1, lining_depth: 0.05, lining_thickness: 0.05, frame_depth: 0.035, occurrences: 2 } };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = () => settled(edit.create({ datasetId: own.id, element: { id: 61, typ: 'IfcDoor', namn: 'Dörr 1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    const last = () => panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
    try {
      const a = await open();
      const choice = /** @type {any} */ (a.el.querySelector('[data-element-edit-fill="operation"]'));
      assert.deepEqual([choice.options.length, choice.value], [writeTools.DOOR_OPERATIONS.length, 'SINGLE_SWING_LEFT'], 'the operations, the type\'s chosen');
      assert.ok(!a.el.querySelector('[data-element-edit-fill="partitioning"]'), 'a door has no partitioning');
      assert.equal(/** @type {any} */ (a.el.querySelector('[data-element-edit-fill="lining_depth"]')).value, '0.05', 'the lining as the type has it');
      assert.equal(a.el.querySelector('[data-element-edit-fill-type]').textContent, t('element.edit.fill.doors', { name: 'D1', n: 2 }), 'said to change the type and its doors');
      a.state.fillValues.frame_depth = 'djup';
      assert.equal(await a.apply(), 0, 'a word is not a depth');
      assert.equal(a.state.error, t('element.edit.err.number', { field: t('element.edit.fill.frame_depth') }));
      a.state.fillValues.frame_depth = '0.035';
      a.state.fillValues.operation = 'DOUBLE_DOOR_SINGLE_SWING'; a.state.fillValues.lining_depth = '0,12';
      assert.equal(await a.apply(), 1, 'one step');
      const op = last();
      assert.deepEqual([op.tool, op.type, op.operation, op.lining_depth, 'lining_thickness' in op, 'frame_depth' in op], ['edit_fill_type', 501, 'DOUBLE_DOOR_SINGLE_SWING', 0.12, false, false], 'on the type, only what differs');
      // The write tools: a door's and a window's choice not both, something to change, the ranges, and the words.
      const cs = writeTools.create('fill');
      assert.ok(/not both/.test(writeTools.call(cs, 'edit_fill_type', { type: 501, operation: 'SINGLE_SWING_LEFT', partitioning: 'SINGLE_PANEL' }).error));
      assert.ok(/nothing to change/.test(writeTools.call(cs, 'edit_fill_type', { type: 501 }).error));
      assert.ok(/frame_depth must be/.test(writeTools.call(cs, 'edit_fill_type', { type: 501, frame_depth: 0.8 }).error));
      assert.ok(/partitioning must be/.test(writeTools.call(cs, 'edit_fill_type', { type: 501, partitioning: 'FOUR_PANEL' }).error));
      const done = writeTools.call(cs, 'edit_fill_type', { type: 501, partitioning: 'double panel vertical', lining_thickness: 0.06 });
      assert.deepEqual([done.ok, cs.ops[0].partitioning, cs.ops[0].lining_thickness], [true, 'DOUBLE_PANEL_VERTICAL', 0.06], 'written as IFC names it');
      assert.equal(done.description, t('ai.change.edit_fill_type', { type: '501', changes: ['DOUBLE_PANEL_VERTICAL', t('ai.change.edit_fill_type.lining_thickness', { value: '0.06' })].join(', ') }));
      // An element without a door or window type has no Karm och bågar.
      info.fill = null;
      const b = await open();
      assert.ok(!b.el.querySelector('[data-element-edit-fill]'), 'none without a door or window type');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: the storey and the material of an element without layers go to one assign; a layered wall shows the layers of its type (phase 3 a)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    // Python is stubbed: a column of concrete on Plan 1, and a wall whose layers come from its type.
    const real = ifcOps.editInfoOf;
    const infos = {
      column: { parameters: { id: 77, kind: null, name: 'Pelare 1', note: 'edit_element changes the name only' }, types: [], templates: [], storeys: ['Plan 1', 'Plan 2'], storey: 'Plan 1', material: { from_type: false, type: null, kind: 'material', name: 'Betong', category: 'concrete' } },
      wall: { parameters: { id: wallId, kind: 'wall', name: 'Vägg 1.1', thickness: 0.22, height: 2.7, type: 'YV1' }, types: [], templates: [], storeys: ['Plan 1'], storey: 'Plan 1', material: { from_type: true, type: 'YV1', kind: 'layers', name: 'YV1', layers: [['Puts', 0.02], ['Betong', 0.2]] } } };
    let which = 'column';
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(infos[which]));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = (element) => settled(edit.create({ datasetId: own.id, element, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    try {
      const col = await open({ id: wallId, typ: 'IfcColumn', namn: 'Pelare 1' });
      const storey = /** @type {any} */ (col.el.querySelector('[data-element-edit-storey]'));
      assert.deepEqual(storey.options.map((o) => o.value), ['', 'Plan 1', 'Plan 2'], 'the storeys by elevation, unchanged first');
      assert.equal(/** @type {any} */ (col.el.querySelector('[data-element-edit-material]')).value, 'Betong', 'the material as it is');
      const cats = /** @type {any} */ (col.el.querySelector('[data-element-edit-category]'));
      assert.deepEqual(cats.options.map((o) => o.value), [''].concat(D.require('ai/write-tools').MATERIAL_CATEGORIES), 'the categories of the catalogue');
      assert.equal(cats.value, 'concrete');
      assert.equal(await col.apply(), 0, 'as it is, nothing to add');
      col.state.storey = 'Plan 2'; col.state.material = 'Stål'; col.state.category = 'steel';
      assert.equal(await col.apply(), 1, 'one step');
      const op = panel.state.changeset.ops[0];
      assert.deepEqual([op.tool, op.ids, op.storey, op.material, op.category], ['assign', [wallId], 'Plan 2', 'Stål', 'steel'], 'the storey and the material in one assign');
      const col2 = await open({ id: wallId, typ: 'IfcColumn', namn: 'Pelare 1' });
      col2.state.material = ''; col2.state.category = 'wood';
      assert.equal(await col2.apply(), 0);
      assert.equal(col2.state.error, t('element.edit.err.category'), 'a category needs its material');
      which = 'wall';
      const wall = await open({ id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1' });
      assert.ok(!wall.el.querySelector('[data-element-edit-material]') && !wall.el.querySelector('[data-element-edit-storey]'), 'no material field for layers, no storey choice with one storey');
      const layers = wall.el.querySelector('[data-element-edit-layers]');
      assert.ok(layers && layers.getAttribute('data-element-edit-layers') === '2' && layers.textContent.includes('YV1') && layers.textContent.includes('Puts'), 'the layers of the type as a line: ' + (layers && layers.textContent));
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: a class goes on the type first, of one of the model\'s systems with its edition or of a new one, and needs its system and name; one is taken off where it is (phase 3 b)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    // Python is stubbed: a wall of the type YV1, which has a class in CoClass_KO, in a model with two systems.
    const real = ifcOps.editInfoOf;
    let info = { parameters: { id: wallId, kind: 'wall', name: 'Vägg 1.1', thickness: 0.22, height: 2.7, type: 'YV1' }, types: [], templates: [], storeys: ['Plan 1'], storey: 'Plan 1', material: null,
      classes: [{ system: 'CoClass_KO', edition: '2.0', code: 'QQA', name: 'Yttervägg', from_type: true }], systems: [{ name: 'BSAB 96', edition: null }, { name: 'CoClass_KO', edition: '2.0' }], typed: { id: 501, name: 'YV1', ifc_class: 'IfcWallType' } };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = () => settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    try {
      const a = await open();
      const line = a.el.querySelector('[data-element-edit-classes]');
      assert.ok(line && line.getAttribute('data-element-edit-classes') === '1' && line.textContent.includes('QQA Yttervägg (CoClass_KO 2.0)') && line.textContent.includes(t('element.edit.class.fromtype', { cls: '' }).trim()), 'the class of the type as a line: ' + (line && line.textContent));
      const on = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-on]'));
      assert.deepEqual([on.options.map((o) => o.value), on.value], [['type', 'element'], 'type'], 'on the type first');
      const system = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-system]'));
      assert.deepEqual(system.options.map((o) => o.value), ['0', '1', '*new'], 'the model\'s systems, then a new one');
      assert.ok(!a.el.querySelector('[data-element-edit-class-new]'), 'no field for a new system until it is chosen');
      a.state.clsSystem = '1'; a.state.clsCode = 'QQB'; a.state.clsName = 'Innervägg';
      assert.equal(await a.apply(), 1, 'one step');
      const op = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op.tool, op.ids, op.system, op.edition, op.code, op.name], ['set_classification', [501], 'CoClass_KO', '2.0', 'QQB', 'Innervägg'], 'on the type, in the system with its edition');
      const b = await open();
      b.state.clsOn = 'element'; b.state.clsSystem = '*new'; b.state.clsNew = 'CoClass_BD'; b.state.clsName = 'Vägg';
      assert.equal(await b.apply(), 1);
      const op2 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op2.ids, op2.system, op2.edition, op2.code, op2.name], [[wallId], 'CoClass_BD', undefined, null, 'Vägg'], 'on the element alone, in a new system without a code');
      const gone = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-remove]'));
      assert.deepEqual(gone.options.map((o) => o.value), ['', '0'], 'the class to take off, none first');
      const r = await open();
      r.state.clsRemove = '0';
      assert.equal(await r.apply(), 1, 'one step');
      const op3 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op3.tool, op3.ids, op3.system, op3.code, op3.name], ['remove_classification', [501], 'CoClass_KO', 'QQA', null], 'off the type that gives it, by its code');
      const c = await open();
      c.state.clsCode = 'QQC';
      assert.equal(await c.apply(), 0);
      assert.equal(c.state.error, t('element.edit.err.class'), 'a code needs its class');
      info = Object.assign({}, info, { classes: [{ system: 'BSAB 96', edition: null, code: null, name: 'Väggar', from_type: false }, { system: null, edition: null, code: '27', name: null, from_type: false }], typed: null });
      const own = await open();
      const offered = /** @type {any} */ (own.el.querySelector('[data-element-edit-class-remove]'));
      assert.deepEqual(offered.options.map((o) => o.value), ['', '0'], 'a class without a system is not offered');
      own.state.clsRemove = '0';
      assert.equal(await own.apply(), 1);
      const op4 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op4.ids, op4.system, op4.code, op4.name], [[wallId], 'BSAB 96', null, 'Väggar'], 'off the element, by its name when it has no code');
      info = Object.assign({}, info, { classes: [], systems: [], typed: null });
      const d = await open();
      assert.ok(!d.el.querySelector('[data-element-edit-class-on]') && !d.el.querySelector('[data-element-edit-class-system]') && d.el.querySelector('[data-element-edit-class-new]'), 'without a type or systems: a field for the system');
      assert.ok(d.el.querySelector('[data-element-edit-classes]').textContent.includes(t('element.edit.class.nothing')), 'no classes');
      assert.ok(!d.el.querySelector('[data-element-edit-class-remove]'), 'nothing to take off');
      // A storey, chosen in the table: a class of its own, but neither a storey nor a material (core 1.6.1).
      info = Object.assign({}, info, { parameters: { id: 38, kind: null, name: 'Plan 1', note: 'edit_element changes only the name of a IfcBuildingStorey' }, storeys: ['Plan 1', 'Plan 2'], storey: null, material: null, systems: [{ name: 'CoClass_BS', edition: null }] });
      const storey = await settled(edit.create({ datasetId: own.id, element: { id: 38, typ: 'IfcBuildingStorey', namn: 'Plan 1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
      assert.ok(!storey.el.querySelector('[data-element-edit-storey]') && !storey.el.querySelector('[data-element-edit-material]') && !storey.el.querySelector('[data-element-edit-category]'), 'no storey or material for a storey');
      assert.ok(storey.el.querySelector('[data-element-edit-class-system]') && !storey.el.querySelector('[data-element-edit-class-on]'), 'a class of the model\'s systems, on the storey itself');
      storey.state.storey = 'Plan 2'; storey.state.material = 'Betong'; storey.state.clsSystem = '0'; storey.state.clsCode = 'B1'; storey.state.clsName = 'Bostadsvåning';
      assert.equal(await storey.apply(), 1, 'the class alone, whatever the hidden fields hold');
      const op5 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op5.tool, op5.ids, op5.system, op5.code, op5.name], ['set_classification', [38], 'CoClass_BS', 'B1', 'Bostadsvåning'], 'on the storey');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: a class goes on one of the materials of the element by its name, and comes off it (core 1.8.0, F501 a)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    // Python is stubbed: a wall of the type YV1 with the layers Puts and Betong, whose concrete has a class in Exempel_M.
    const real = ifcOps.editInfoOf;
    const info = { parameters: { id: wallId, kind: 'wall', name: 'Vägg 1.1', thickness: 0.22, height: 2.7, type: 'YV1' }, types: [], templates: [], storeys: ['Plan 1'], storey: 'Plan 1',
      material: { from_type: true, type: 'YV1', kind: 'layers', name: 'YV1', layers: [['Puts', 0.02], ['Betong', 0.2]] }, classes: [],
      materialClasses: { materials: ['Puts', 'Betong'], classes: [{ material: 'Betong', system: 'Exempel_M', edition: null, code: 'M1', name: 'Mineraliska material' }] },
      systems: [{ name: 'Exempel_M', edition: null }], typed: { id: 501, name: 'YV1', ifc_class: 'IfcWallType' } };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = () => settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    try {
      const a = await open();
      const line = a.el.querySelector('[data-element-edit-classes]');
      assert.ok(line.getAttribute('data-element-edit-material-classes') === '1' && line.textContent.includes(t('element.edit.class.ofmaterial', { cls: 'M1 Mineraliska material (Exempel_M)', material: 'Betong' })), 'the class of the material in the line: ' + line.textContent);
      const on = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-on]'));
      assert.deepEqual(on.options.map((o) => o.label), [t('element.edit.class.on.type', { name: 'YV1' }), t('element.edit.class.on.element'), t('element.edit.class.on.material', { name: 'Puts' }), t('element.edit.class.on.material', { name: 'Betong' })], 'the type, the element and each material');
      a.state.clsOn = on.options[2].value; a.state.clsSystem = '0'; a.state.clsCode = 'M2'; a.state.clsName = 'Bruk';
      assert.equal(await a.apply(), 1, 'one step');
      const op = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op.tool, op.ids, op.materials, op.system, op.code, op.name], ['set_classification', undefined, ['Puts'], 'Exempel_M', 'M2', 'Bruk'], 'on the material by its name, without ids');
      const r = await open();
      const gone = /** @type {any} */ (r.el.querySelector('[data-element-edit-class-remove]'));
      assert.deepEqual(gone.options.map((o) => o.value), ['', 'm0'], 'the class of the material to take off');
      r.state.clsRemove = 'm0';
      assert.equal(await r.apply(), 1);
      const op2 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op2.tool, op2.ids, op2.materials, op2.system, op2.code, op2.name], ['remove_classification', undefined, ['Betong'], 'Exempel_M', 'M1', null], 'off the material, by its code');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: a class goes on the profile of a beam by its name, and comes off it (core 1.22.0)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const handle = await datasets.ensureOpen(own.id);
    const elId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
    // Python is stubbed: a beam of the type L40 whose profile L40 90x225 has a class in Exempel_P.
    const real = ifcOps.editInfoOf;
    const info = { parameters: { id: elId, kind: 'element', name: 'B1' }, types: [], templates: [], storeys: ['Plan 1'], storey: 'Plan 1', material: null, classes: [],
      materialClasses: { materials: [], classes: [] },
      profileClasses: { profiles: ['L40 90x225'], classes: [{ profile: 'L40 90x225', system: 'Exempel_P', edition: null, code: 'P1', name: 'Limträbalk' }] },
      systems: [{ name: 'Exempel_P', edition: null }], typed: { id: 601, name: 'L40', ifc_class: 'IfcBeamType' } };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = () => settled(edit.create({ datasetId: own.id, element: { id: elId, typ: 'IfcBeam', namn: 'B1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
    try {
      const a = await open();
      const line = a.el.querySelector('[data-element-edit-classes]');
      assert.ok(line.getAttribute('data-element-edit-profile-classes') === '1' && line.textContent.includes(t('element.edit.class.ofprofile', { cls: 'P1 Limträbalk (Exempel_P)', profile: 'L40 90x225' })), 'the class of the profile in the line: ' + line.textContent);
      const on = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-on]'));
      const labels = on.options.map((o) => o.label);
      assert.ok(labels.includes(t('element.edit.class.on.profile', { name: 'L40 90x225' })), 'the profile among the targets: ' + JSON.stringify(labels));
      a.state.clsOn = on.options[labels.indexOf(t('element.edit.class.on.profile', { name: 'L40 90x225' }))].value; a.state.clsSystem = '0'; a.state.clsCode = 'P2'; a.state.clsName = 'Balk';
      assert.equal(await a.apply(), 1, 'one step');
      const op = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op.tool, op.ids, op.materials, op.profiles, op.system, op.code, op.name], ['set_classification', undefined, undefined, ['L40 90x225'], 'Exempel_P', 'P2', 'Balk'], 'on the profile by its name, without ids');
      const r = await open();
      const gone = /** @type {any} */ (r.el.querySelector('[data-element-edit-class-remove]'));
      assert.deepEqual(gone.options.map((o) => o.value), ['', 'p0'], 'the class of the profile to take off');
      r.state.clsRemove = 'p0';
      assert.equal(await r.apply(), 1);
      const op2 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
      assert.deepEqual([op2.tool, op2.ids, op2.profiles, op2.system, op2.code, op2.name], ['remove_classification', undefined, ['L40 90x225'], 'Exempel_P', 'P1', null], 'off the profile, by its code');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  /** A classification file: a system with a tree of four classes, a class without a system and a second system of one class. */
  const LIBRARY = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('klasser.ifc','2026-12-04T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLOH',$,'Klasser',$,$,$,$,$,$);",
    "#2=IFCCLASSIFICATION('Exempelutgivare','2.0',$,'Exempel_KO',$,'https://example.org/ko',$);",
    "#3=IFCCLASSIFICATIONREFERENCE($,'Q','Byggdelar',#2,$,$);",
    "#4=IFCCLASSIFICATIONREFERENCE($,'QQ','V\\X2\\00E4\\X0\\ggar',#3,$,$);",
    "#5=IFCCLASSIFICATIONREFERENCE('https://example.org/ko/QQA','QQA','Ytterv\\X2\\00E4\\X0\\gg',#4,$,$);",
    "#6=IFCCLASSIFICATIONREFERENCE($,'QQB','Innerv\\X2\\00E4\\X0\\gg',#4,$,$);",
    "#7=IFCCLASSIFICATIONREFERENCE($,'X','Utan system',$,$,$);",
    "#8=IFCCLASSIFICATION($,$,$,'Annat_system',$,$,$);",
    "#9=IFCCLASSIFICATIONREFERENCE($,'A1','Annan',#8,$,$);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';

  test('Ändra in the inspector: a class from a library in the workspace fills the system with its facts, and the classes above it come along when asked (phase 3 b, core 1.7.0)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const ifcOps = D.require('data/ifc-ops');
    const library = D.require('data/class-library');
    const edit = D.require('ui/bearbeta/element-edit');
    // The worker reads the systems and the classes; a class without a system is left out.
    const read = await D.require('data/ifc-step').classes(new TextEncoder().encode(LIBRARY));
    assert.deepEqual(read.systems.map((x) => [x.name, x.edition, x.source, x.uri]), [['Exempel_KO', '2.0', 'Exempelutgivare', 'https://example.org/ko'], ['Annat_system', null, null, null]], 'the systems with their facts');
    assert.deepEqual(read.classes.map((c) => [c.code, c.parent, c.system]), [['Q', null, 2], ['QQ', 3, 2], ['QQA', 4, 2], ['QQB', 4, 2], ['A1', null, 8]], 'the classes with the one above them and their system');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const lib = await importer.run(new File([LIBRARY], 'klasser.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Klassbibliotek');
    assert.equal(lib.rowCount, 0, 'a classification file is a model without elements');
    const bare = LIBRARY.split('\n').filter((line) => !/CLASSIFICATION/.test(line)).join('\n');
    let refused = '';
    try { await importer.run(new File([bare], 'tom.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Tom'); } catch (err) { refused = String(err.message || err); }
    assert.equal(refused, D.t('model.err.noelements'), 'a file with neither elements nor classes is refused');
    const real = ifcOps.editInfoOf;
    try {
      const libs = await library.libraries(own.id);
      const entry = libs.find((x) => x.id === lib.id);
      assert.ok(entry && entry.count === 6 && !entry.current, 'the classification file is a library: ' + JSON.stringify(libs));
      const tree = await library.classesOf(lib.id);
      assert.deepEqual(tree.classes.map((c) => [c.code, c.depth]), [['Q', 0], ['QQ', 1], ['QQA', 2], ['QQB', 2], ['A1', 0]], 'the tree from the top of each system down');
      assert.deepEqual(tree.classes[2].parents, [{ code: 'Q', name: 'Byggdelar', uri: null }, { code: 'QQ', name: 'Väggar', uri: null }], 'the classes above it, decoded');
      assert.deepEqual(library.search(tree, 'qq').matches.map((c) => c.code), ['QQ', 'QQA', 'QQB'], 'a code from its start');
      assert.deepEqual(library.search(tree, 'vägg').matches.map((c) => c.code), ['QQ', 'QQA', 'QQB'], 'part of a name');
      assert.equal(library.search(tree, 'QA').total, 0, 'not inside a code');
      // Python is stubbed: a wall in a model that already has the system without its edition.
      const handle = await datasets.ensureOpen(own.id);
      const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
      ifcOps.editInfoOf = async () => ({ parameters: { id: wallId, kind: 'wall', name: 'Vägg 1.1', thickness: 0.22, height: 2.7, type: null }, types: [], templates: [], storeys: ['Plan 1'], storey: 'Plan 1', material: null,
        classes: [], systems: [{ name: 'BSAB 96', edition: null }, { name: 'Exempel_KO', edition: null }], typed: null });
      const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
      const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading || ed.state.libLoading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
      const open = () => settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcWall', namn: 'Vägg 1.1' }, add: (name, args) => panel.add(name, args), onDone: () => {} }));
      const choose = (ed, attr, value) => { const el = /** @type {any} */ (ed.el.querySelector(`[${attr}]`)); el.value = value; el.dispatchEvent(new Event('change')); };
      try {
        const a = await open();
        const libSelect = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-lib]'));
        assert.ok(libSelect && libSelect.options.some((o) => o.value === lib.id), 'the library offered');
        assert.ok(!a.el.querySelector('[data-element-edit-class-pick]'), 'no classes before a library is chosen');
        choose(a, 'data-element-edit-class-lib', lib.id);
        await settled(a);
        const pick = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-pick]'));
        assert.deepEqual(pick.options.map((o) => o.value), ['', '3', '4', '5', '6', '9'], 'every class, in the order of the tree');
        const search = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-search]'));
        search.value = 'qqa'; search.dispatchEvent(new Event('input'));
        assert.deepEqual(/** @type {any} */ (a.el.querySelector('[data-element-edit-class-pick]')).options.map((o) => o.value), ['', '5'], 'the search narrows the list in place');
        assert.equal(a.el.querySelector('[data-element-edit-class-search]'), search, 'and keeps its field');
        choose(a, 'data-element-edit-class-pick', '5');
        assert.deepEqual([a.state.clsSystem, a.state.clsCode, a.state.clsName], ['1', 'QQA', 'Yttervägg'], 'the model\'s system of the same name, the code and the name');
        const along = /** @type {any} */ (a.el.querySelector('[data-element-edit-class-parents]'));
        assert.ok(along && !along.checked && String(along.getAttribute('label')).includes('Q › QQ'), 'the classes above it offered, not taken unasked');
        along.checked = true; along.dispatchEvent(new Event('change'));
        assert.equal(await a.apply(), 1, 'one step');
        const op = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
        assert.deepEqual([op.tool, op.ids, op.system, op.code, op.name, op.uri, op.edition, op.source, op.dictionary_uri], ['set_classification', [wallId], 'Exempel_KO', 'QQA', 'Yttervägg', 'https://example.org/ko/QQA', '2.0', 'Exempelutgivare', 'https://example.org/ko'], 'the class with its address and its system\'s facts');
        assert.deepEqual(op.parents, [{ code: 'Q', name: 'Byggdelar', uri: null }, { code: 'QQ', name: 'Väggar', uri: null }], 'and the classes above it');
        // Without the classes above it; and a code changed after the choice keeps only the system's facts.
        const b = await open();
        choose(b, 'data-element-edit-class-lib', lib.id);
        await settled(b);
        choose(b, 'data-element-edit-class-pick', '6');
        b.state.clsCode = 'QQC';
        assert.equal(await b.apply(), 1);
        const op2 = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
        assert.deepEqual([op2.code, op2.name, op2.uri, op2.edition, op2.dictionary_uri, 'parents' in op2], ['QQC', 'Innervägg', null, '2.0', 'https://example.org/ko', false], 'the system\'s facts alone');
        // A class of a system the model does not have: a new system of its name.
        const c = await open();
        choose(c, 'data-element-edit-class-lib', lib.id);
        await settled(c);
        choose(c, 'data-element-edit-class-pick', '9');
        assert.deepEqual([c.state.clsSystem, c.state.clsNew, c.state.clsCode], ['*new', 'Annat_system', 'A1'], 'a new system');
        assert.ok(!c.el.querySelector('[data-element-edit-class-parents]'), 'nothing above it to take');
      } finally { panel.destroy(); }
    } finally { ifcOps.editInfoOf = real; await datasets.remove(lib.id); }
  }, 30000);

  test('model tools: the hole tools take the wall, Urtag at a position typed and with a name, Ny typ with PredefinedType and layer roles that Beklädnad offers by kind, the options row wrapping, and a failed step in the core\'s own words (the course house)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const aiPanel = D.require('ui/bearbeta/ai-panel');
    const ifcOps = D.require('data/ifc-ops');
    const { t, i18n } = D.require('ui/base');
    const cs = writeTools.create('course');
    // A plan seen from above, a pixel a decimetre: the strip footing 44 and the wall 42 on the same axis along y = 0 from x 0 to 6;
    // the footing comes first unless the tool asks for a wall.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y, accept) => (Math.abs(y) < 2 && x >= 0 && x <= 60 ? (accept && !accept('IfcFooting') ? (accept('IfcWall') ? 42 : null) : 44) : null),
      axisOf: (id) => (id === 42 || id === 44 ? [[0, 0], [6, 0]] : null), snapNear: () => null, cornerNear: () => null,
      select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const types = () => cs.ops.filter((op) => op.tool === 'define_type').map((op) => ({ ref: op.ref, kind: op.kind, name: op.name, predefined: op.predefined_type || null }));
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), types });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => cs.ops[cs.ops.length - 1];
    try {
      // Dörr, Fönster and Urtag (1): the wall, never the footing along its axis.
      bar.use('door');
      bar.tool.click(32.3, 1, {});
      assert.deepEqual([last().tool, last().wall_id, last().fill], ['create_opening', 42, 'door'], 'Dörr takes the wall, not the footing');
      // Urtag (2): at the position typed, exactly, and with its name; empty again, centred on the click on the grid.
      bar.use('recess');
      set(q('[data-model-tools-recess-at]'), '1,234');
      set(q('[data-model-tools-recess-name]'), 'Elcentral', 'input');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.recess.pick.at'), 'the prompt says the position counts');
      bar.tool.click(50, 1, {});
      assert.deepEqual([last().wall_id, last().fill, last().offset, last().name], [42, null, 1.234, 'Elcentral'], 'from 1.234 m, not rounded to the grid: ' + JSON.stringify(last()));
      const n = cs.ops.length;
      set(q('[data-model-tools-recess-at]'), '5.5');
      bar.tool.click(50, 1, {});
      assert.equal(cs.ops.length, n, 'a recess beyond the wall\'s end is refused');
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.recess.at.outside', { from: i18n.formatNumber(0), to: i18n.formatNumber(6) }));
      // The wall's body, which reaches past its axis at a joined corner, bounds the start, not the axis (#5).
      view.outlineOf = (id) => (id === 42 ? [[-0.1, -0.1], [6.1, -0.1], [6.1, 0.1], [-0.1, 0.1]] : null);
      assert.deepEqual(tools.bodySpan(view.outlineOf(42), [0, 0], [6, 0], 6).map((v) => Math.round(v * 1000) / 1000), [-0.1, 6.1], 'the body along the axis');
      assert.deepEqual(tools.bodySpan(null, [0, 0], [6, 0], 6), [0, 6], 'the axis without an outline');
      set(q('[data-model-tools-recess-at]'), '-0.1');
      bar.tool.click(50, 1, {});
      assert.deepEqual([cs.ops.length, last().offset], [n + 1, -0.1], 'a recess from the body\'s end, before the axis\'s start');
      delete view.outlineOf;
      set(q('[data-model-tools-recess-at]'), '');
      set(q('[data-model-tools-recess-name]'), '', 'input');
      bar.tool.click(32.3, 1, {});
      assert.deepEqual([last().offset, last().name], [2.7, null], 'empty: where clicked, on the grid, and no name');

      // The options (7, F585 d): in the inspector the fields stand one under the other instead of scrolling, and keep room for their values.
      bar.use('wall');
      const row = /** @type {HTMLElement} */ (q('[data-model-tools-fields]'));
      assert.equal(getComputedStyle(row).flexDirection, 'column', 'the fields one under the other');
      const token = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
      assert.ok(token('--dm-tool-select-min-w') > 0 && token('--dm-tool-field-min-w') > 0, 'the widths are tokens');
      assert.ok(parseFloat(getComputedStyle(q('[data-model-tools-line] .dm-field')).minWidth) >= token('--dm-tool-select-min-w'), 'a select keeps its least width');
      assert.ok(parseFloat(getComputedStyle(q('[data-model-tools-thickness] .dm-field')).minWidth) >= token('--dm-tool-field-min-w'), 'a number field too');
      bar.el.style.width = '420px';
      assert.ok(row.scrollWidth <= row.clientWidth + 1, 'no scrolling sideways in a narrow pane');
      bar.el.style.width = '';

      // Ny typ (6): a PredefinedType per kind from the class's list, and a role per layer.
      q('[data-model-tools-maker-toggle]').click();
      const maker = () => q('[data-type-maker]');
      const pre = () => /** @type {any} */ (maker().querySelector('[data-type-maker-predefined]'));
      const values = () => pre().options.map((o) => o.value);
      assert.ok(values().includes('SOLIDWALL') && values().includes('PARTITIONING') && !values().includes('STANDARD') && !values().includes('USERDEFINED'), 'a wall type\'s values: ' + values().join(', '));
      set(maker().querySelector('[data-type-maker-kind]'), 'roof');
      assert.ok(!pre(), 'a roof type is always ROOF');
      set(maker().querySelector('[data-type-maker-kind]'), 'covering');
      assert.ok(['FLOORING', 'CEILING', 'CLADDING'].every((v) => values().includes(v)), 'a covering type\'s values');
      const covering = (name, kind, material, role) => {
        set(maker().querySelector('[data-type-maker-name]'), name);
        set(pre(), kind);
        set(maker().querySelector('[data-type-maker-layer-material="0"]'), material);
        set(maker().querySelector('[data-type-maker-layer-thickness="0"]'), 0.02);
        set(maker().querySelector('[data-type-maker-layer-role="0"]'), role);
        maker().querySelector('[data-type-maker-make]').click();
        return last();
      };
      const floor = covering('Ekparkett', 'FLOORING', 'Ek', 'inner_finish');
      assert.deepEqual([floor.tool, floor.kind, floor.predefined_type, floor.layers[0].role], ['define_type', 'covering', 'FLOORING', 'inner_finish'], JSON.stringify(floor));
      const panel = covering('Panel', 'CLADDING', 'Gran', 'outer_finish');
      assert.deepEqual([panel.predefined_type, panel.layers[0].role], ['CLADDING', 'outer_finish']);
      // Beklädnad offers the covering types of the kind chosen only.
      bar.use('covering');
      const offered = () => /** @type {any} */ (q('[data-model-tools-type]')).options.map((o) => o.value).filter(Boolean);
      assert.deepEqual(offered(), [floor.ref], 'a floor takes the flooring type');
      set(q('[data-model-tools-covering-kind]'), 'CLADDING');
      assert.deepEqual(offered(), [panel.ref], 'a cladding the cladding type');

      // A failed preview (5): the core's own words with a Swedish lead and what to do; the traceback in the log only.
      const tb = 'Traceback (most recent call last):\n  File "/home/pyodide/dataspatium.py", line 10, in _ifc_changeset\n    cs.apply(steps)\nDataspatiumError: step 2 (delete_elements): element 99 is not in the model';
      assert.deepEqual(aiPanel.coreError(tb), { step: '2', tool: 'delete_elements', message: 'element 99 is not in the model' }, 'the step, its operation and the words');
      assert.deepEqual(aiPanel.coreError('ValueError: bad\nDataspatiumError: no storey named X'), { step: '', tool: '', message: 'no storey named X' }, 'a last line without a step');
      assert.equal(aiPanel.coreError('Nätverket svarar inte'), null, 'an error of the app is no traceback');
      if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
      const logged = [];
      const card = aiPanel.create({ shell: { log: (msg) => logged.push(msg) } }, { datasetId: ds.id, mode: 'change', preview: () => {}, changesApart: true });
      const real = ifcOps.previewChangeset;
      ifcOps.previewChangeset = async () => { throw new Error(tb); };
      try {
        card.add('delete_elements', { ids: [99], confirm: true });
        await card.preview();
        const shown = card.changesEl.querySelector('[data-changes-error]');
        assert.equal(shown && shown.textContent, t('ai.change.err.step', { step: '2', tool: t('ai.tool.delete_elements'), error: 'element 99 is not in the model' }));
        assert.ok(!/Traceback|DataspatiumError/.test(shown.textContent), 'no traceback in the card');
        assert.ok(logged.some((m) => m.includes('Traceback')), 'the whole traceback in the log');
      } finally { ifcOps.previewChangeset = real; card.destroy(); }
      assert.ok(!/AI/.test(t('ai.change.findings', { n: 1 })), 'the validation text names no AI: ' + t('ai.change.findings', { n: 1 }));
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: the menus in sections (the second round), the status card per step, Backspace takes the last point, each field says what it is for and the core\'s errors in the app\'s words', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const t = D.require('ui/i18n').t;
    const i18n = D.require('ui/i18n');
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('round2');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const opened = []; let marked = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), marked: () => marked,
      actions: { plan: (name) => opened.push('plan:' + name), batch: () => opened.push('batch'), phases: () => opened.push('phases') } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const back = () => bar.tool.key(/** @type {any} */ ({ key: 'Backspace', preventDefault() {}, stopImmediatePropagation() {} }));
    try {
      // The menus (Revit's Architecture tab, That Open's palette, Archicad's Toolbox): every tool in one section of one menu.
      assert.deepEqual(tools.MENUS.map((m) => m[0]), ['build', 'modify', 'measure']);
      assert.deepEqual(tools.MENUS[0][1].map((x) => x[0]), ['walls', 'slabs', 'stairs', 'frame', 'rooms', 'site'], 'Bygg\'s sections');
      assert.deepEqual(tools.MENUS[1][1].map((x) => x[0]), ['transform', 'walls', 'info', 'phases', 'delete'], 'Ändra\'s sections');
      const all = tools.MENUS.flatMap(([, secs]) => secs.flatMap(([, names]) => names)).filter((n) => !tools.ACTIONS.includes(n));
      assert.deepEqual(all.slice().sort(), tools.TOOLS.slice().sort(), 'every tool once');
      const build = q('[data-model-tools-group="build"]').items();
      const heads = build.filter((x) => x.separator);
      assert.deepEqual(heads.map((x) => x.label), tools.MENUS[0][1].map(([key]) => t('model.edit.section.build.' + key)), 'each section named over its tools');
      assert.ok(heads.every((x) => i18n.has('model.edit.section.build.' + x.id.slice('section:'.length))), 'with a text of its own');
      // A tool that needs the plan, chosen in 3D, opens the storey in plan; without the view's hook it stands greyed.
      const door = build.find((x) => x.id === 'door');
      assert.equal(door.hint, t('model.edit.planonly.open'), 'Dörr says it opens the plan');
      door.onSelect();
      assert.deepEqual([opened, bar.state.tool], [['plan:Plan 1'], 'door'], 'and does, with the tool chosen');
      const plain = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}) });
      const plainItems = (g) => plain.el.querySelector(`[data-model-tools-group="${g}"]`).items();
      const door2 = plainItems('build').find((x) => x.id === 'door');
      assert.ok(door2.disabled && door2.hint === t('model.edit.planonly'), 'greyed, saying it works in plan');
      assert.ok(plainItems('modify').filter((x) => tools.ACTIONS.includes(x.id)).every((x) => x.disabled), 'the panels greyed without the view');
      plain.destroy();
      // Ändra's panels: Ändra de markerade needs two marked.
      const modify = () => q('[data-model-tools-group="modify"]').items();
      const batch = modify().find((x) => x.id === 'batch');
      assert.ok(batch.disabled && batch.hint === t('model.edit.action.batch.few'), 'Ändra de markerade greyed with one marked or none');
      marked = [1, 2];
      modify().find((x) => x.id === 'batch').onSelect(); modify().find((x) => x.id === 'phases').onSelect();
      assert.deepEqual(opened.slice(1), ['batch', 'phases'], 'Ändra de markerade and Faser open the view\'s panels');
      marked = [];
      // The status card (That Open's): the tool, the step, the keys that count now and the choices made.
      bar.use('wall');
      const card = () => /** @type {HTMLElement} */ (q('[data-model-tools-card]'));
      const keys = () => (q('[data-model-tools-keys]') || { getAttribute: () => '' }).getAttribute('data-model-tools-keys');
      const hint = () => q('[data-model-tools-hint]').textContent;
      assert.equal(card().getAttribute('data-model-tools-card'), 'wall');
      assert.ok(card().querySelector('strong').textContent === t('model.edit.tool.wall'), 'the tool\'s name');
      assert.deepEqual([hint(), keys()], [t('model.edit.wall.first'), 'model.edit.keys.first'], 'the first point');
      const choices = q('[data-model-tools-choices]').textContent;
      assert.ok(choices.includes('Plan 1') && choices.includes(t('model.edit.line.centre')) && /\b3 m\b/.test(choices), 'the storey, the placement line and the height: ' + choices);
      bar.tool.click(0, 0, {});
      assert.deepEqual([hint(), keys()], [t('model.edit.wall.next'), 'model.edit.keys.chain'], 'the next point, and Esc ends the chain');
      assert.ok(/Esc/.test(t('model.edit.keys.chain')), 'the keys say Esc');
      bar.tool.click(40, 0, {}); bar.tool.click(40, 30, {});
      assert.equal(cs.ops.length, 2, 'two walls');
      // Backspace (Archicad): the last point goes, its wall with it.
      back();
      assert.deepEqual([cs.ops.length, bar.state.chain], [1, [[0, 0], [4, 0]]], 'Backspace takes the last wall back');
      back(); back();
      assert.deepEqual([cs.ops.length, bar.state.chain], [0, []], 'and the rest, to no point');
      bar.use('slab');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {}); bar.tool.click(40, 30, {});
      assert.deepEqual([bar.state.outline.length, keys()], [3, 'model.edit.keys.outline'], 'an outline of three corners');
      back();
      assert.deepEqual([bar.state.outline.length, hint()], [2, t('model.edit.slab.next')], 'Backspace takes its last corner');
      bar.finish();
      // Each field of every tool's options says what it is for in its tip, with no line of text under it (B-151).
      bar.state.exact = true;
      const missing = [];
      const tipOf = (f) => f.getAttribute('title') || f.getAttribute('data-tip') || '';
      for (const name of tools.TOOLS) {
        try { if (bar.state.tool !== name) bar.use(name); } catch (err) { missing.push(name + ': ' + err.message); continue; }
        for (const f of /** @type {HTMLElement[]} */ (Array.from(bar.el.querySelectorAll('[data-model-tools-options] dm-input[inline], [data-model-tools-options] dm-select[inline]')))) {
          if (!tipOf(f) || f.getAttribute('help')) missing.push(name + ': ' + (Array.from(f.attributes).find((a) => a.name.startsWith('data-model-tools-')) || { name: f.getAttribute('label') }).name);
        }
      }
      assert.deepEqual(missing, [], 'every field explained in its tip');
      bar.use('wall');
      const thick = /** @type {any} */ (q('[data-model-tools-thickness]'));
      assert.equal(tipOf(thick), t('model.edit.help.thickness'), 'the field\'s own text as its tip');
      assert.ok(!thick.querySelector('.dm-help:not([hidden])') || !thick.querySelector('.dm-help').textContent, 'no line under the field');
      // The core's errors in the app's words, the names kept; an error it does not know as the core wrote it.
      const words = D.require('ai/core-words');
      assert.equal(words.wordsOf("no storey named 'Plan 9'; the storeys are Plan 1, Plan 2"), t('core.err.nostorey', { storey: 'Plan 9', storeys: 'Plan 1, Plan 2' }));
      assert.equal(words.wordsOf("IfcSlab #12 'B1' is not a wall: split_wall splits walls"), t('core.err.notwall', { element: "IfcSlab #12 'B1'" }));
      assert.equal(words.wordsOf('something new'), 'something new', 'unknown: as it was');
      assert.ok(words.PATTERNS.every((p) => i18n.has(p.key)), 'every pattern has its text');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: cleanup', async () => { if (ds) await datasets.remove(ds.id); });
})();
