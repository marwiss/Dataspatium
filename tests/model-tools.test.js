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
  const { test, said } = D.require('tests/harness');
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

  test('a measure is read with its unit and as a sum, and refused where it is unclear (P-539)', async (assert) => {
    const m = await D.ensure(['model'], () => D.require('data/measure-text'));
    for (const [text, v] of /** @type {Array<[string, number]>} */ ([['4,5', 4.5], ['2400 mm', 2.4], ['1 200,5 mm', 1.2005], ['2,4 + 0,6', 3], ['2*600mm', 1.2], ['5400 mm / 3', 1.8], ['(2400+600) mm', 3], ['-12 cm', -0.12], ['\u22120,2', -0.2], ['3 \u00d7 1,2', 3.6], ['2,4 m - 95 mm', 2.305]])) assert.equal(m.metres(text), v, text);
    for (const text of ['', 'x', '2400 + 600 mm', '2 m * 3 m', '3/600 mm', '1/0', '(2', '2 mil', '2..4', '1'.repeat(200), '('.repeat(90) + '1']) assert.ok(Number.isNaN(m.metres(text)), 'not read: ' + text.slice(0, 20));
    assert.equal(m.number('90/4'), 22.5); assert.ok(Number.isNaN(m.number('90 m')), 'an angle has no metres');
    const comma = D.require('ui/i18n').formatNumber(0.5).charAt(1);
    assert.deepEqual([m.settled('2,4'), m.settled(''), m.settled('2400 mm'), m.settled('x')], ['2,4', '', '2' + comma + '4', 'x'], 'a plain number stays as it was written');
    return 'ok';
  });

  test('a measure\'s field takes units, a sum and a decimal comma, steps with the arrows and says what it cannot read (P-539)', async (assert) => {
    const [fields, m] = await D.ensure(['model'], () => [D.require('ui/bearbeta/measure-input'), D.require('data/measure-text')]);
    assert.deepEqual([m.valueOf(2.5), m.valueOf('2,5'), m.valueOf('1e-7'), m.valueOf('250 mm')], [2.5, 2.5, 1e-7, 0.25]);
    assert.ok(Number.isNaN(m.valueOf('')) && Number.isNaN(m.valueOf('90 m', false)), 'empty is no number, an angle has no metres');
    const comma = D.require('ui/i18n').formatNumber(0.5).charAt(1); const got = /** @type {number[]} */ ([]);
    const put = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); };
    const key = (el, k) => { const ev = new Event('keydown', { cancelable: true }); Object.defineProperty(ev, 'key', { value: k }); el.dispatchEvent(ev); };
    const cell = fields.field('Cell (m)', 2.5, { step: '0.5', min: '0.5' }, (v) => { if (v > 100) return false; got.push(v); return true; });
    assert.equal(cell.value, '2' + comma + '5');
    put(cell, '1500 mm'); assert.deepEqual([got.pop(), cell.value], [1.5, '1' + comma + '5'], 'shown in metres');
    put(cell, '200'); assert.ok(!got.length && cell.getAttribute('error'), 'what the tool refuses is said');
    assert.equal(cell.getAttribute('error'), D.t('model.edit.exact.err.range'));
    put(cell, '-3'); assert.equal(cell.getAttribute('error'), D.t('model.edit.exact.err.positive'), 'a number, but none that is a measure');
    put(cell, 'x'); assert.equal(cell.getAttribute('error'), D.t('model.edit.exact.err.number'));
    put(cell, '1'); assert.ok(!cell.getAttribute('error') && got.pop() === 1);
    key(cell, 'ArrowDown'); key(cell, 'ArrowDown'); assert.deepEqual(got.splice(0), [0.5, 0.5], 'the arrows step it, to its least');
    const own = document.createElement('dm-input'); /** @type {any} */ (own).value = '0.1'; const wired = fields.wire(own, { step: 0.1 });
    assert.equal(wired.value, '0' + comma + '1');
    put(wired, '2 m + 40 cm'); assert.equal(m.valueOf(wired.value), 2.4);
    put(wired, ''); assert.ok(wired.value === '' && !wired.getAttribute('error'), 'empty stays empty');
    put(wired, 'x'); assert.ok(wired.value === 'x' && wired.getAttribute('error'));
    return 'ok';
  });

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
    // G375: what lies under the floor, a footing's edge, gives way to the wall's face that the plan shows, also to a nearer one; alone it is a target still.
    const under = { rings: [[[0, -0.3], [4, -0.3], [4, 0.3], [0, 0.3], [0, -0.3]]], low: true };
    const both = planSnap.segmentsOf({ axes: [], outlines: [under, { rings: [[[0, -0.1], [4, -0.1], [4, 0.1], [0, 0.1], [0, -0.1]]] }] });
    const face = planSnap.near(both, [1.3, 0.27], 0.2, null, null);
    assert.deepEqual(face && [face.at.map((v) => Math.round(v * 1000) / 1000), face.kind], [[1.3, 0.1], 'on'], 'the wall\'s face before the footing\'s edge');
    assert.deepEqual(planSnap.near(both, [3.99, 0.29], 0.05, null, null), { at: [4, 0.3], kind: 'end', from: 'outline' }, 'the footing\'s corner where nothing else is near');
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
      // The view gets another size (the window, a panel): the point is elsewhere on it, so the mark goes until the pointer moves.
      overlay.style.width = '500px';
      for (let i = 0; i < 100 && !mark.hidden; i++) await new Promise((r) => setTimeout(r, 20));
      assert.ok(mark.hidden, 'no mark left behind when the view changes size');
      bar.tool.move(20.6, 0.3, {});
      assert.ok(!mark.hidden, 'the next move shows it again');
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
      // Also with the cursor in a field of the form, whose text stays (G376).
      const inForm = () => /** @type {any} */ (bar.el.querySelector('dm-input')); if (!bar.el.isConnected) document.body.appendChild(bar.el);
      if (inForm()) { const f = inForm(); const was = f.value; f.value = '0,3'; for (const on of [true, false]) { const ev = new KeyboardEvent('keydown', { key: 'F3', bubbles: true, cancelable: true }); inForm().dispatchEvent(ev); assert.deepEqual([bar.snapping.on, ev.defaultPrevented], [on, true]); } const g = inForm(); assert.equal(String(g.value).replace('.', ','), '0,3'); g.value = was; g.dispatchEvent(new Event('change', { bubbles: true })); }
      assert.equal(JSON.parse(localStorage.getItem(key)).on, false, 'and it is kept');
      bar.tool.move(20.63, 0.31, {});
      assert.deepEqual([bar.state.hover, bar.state.snapped], [[2.063, 0.031], 'free'], 'off: the point under the pointer');
      assert.equal(overlay.querySelector('[data-model-snap-mark]').getAttribute('data-model-snap-mark'), 'free');
      assert.ok(bar.el.querySelector('[data-model-tools-snapping="off"]'), 'the menu shows it off');
      snapItems().find((x) => x.id === 'toggle').onSelect();
      assert.equal(bar.snapping.on, true, 'its first item turns it on again');
      snapItems().find((x) => x.id === 'mid').onSelect();
      assert.equal(snapItems().find((x) => x.id === 'mid').checked, false, 'Mittpunkt shows off');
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
      // A sum (P-539): 2,5 + 0,5 is 3.
      ['Backspace', 'Backspace', 'Backspace', '2', ',', '5', '+', '0', ',', '5'].forEach(press);
      assert.equal(bar.state.typed, '2,5+0,5'); press('Tab');
      // Tab locks the length (That Open's padlock, the second round): no wall yet; the pointer gives only the way.
      assert.equal(walls(), drawn, 'Tab locks the length; no wall yet');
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
      assert.deepEqual(wall && [wall.args.start, wall.args.end.map(r)], [[0, 0], [r(3 * Math.SQRT1_2), r(3 * Math.SQRT1_2)]], 'Enter: a wall 3,0 m long towards the pointer: ' + JSON.stringify(wall && wall.args));
      assert.deepEqual([bar.state.typed, bar.state.lock.length], ['', null], 'the length is used and the lock let go');
      // Tab goes to the angle (G5): 2 m at 90°, then a click anywhere gives the point.
      press('2'); press('Tab'); press('9'); press('0'); press('Tab');
      assert.deepEqual(bar.state.lock, { length: 2, angle: 90 }, 'the length and the angle locked: ' + JSON.stringify(bar.state.lock));
      bar.tool.click(100, -50, {});
      const up = ops.filter((o) => o.name === 'create_wall').pop();
      assert.deepEqual(up && up.args.end.map(r), [r(3 * Math.SQRT1_2), r(3 * Math.SQRT1_2 + 2)], 'a click anywhere: 2 m straight along Y: ' + JSON.stringify(up && up.args));
      // A lock let go with Backspace, digits with Esc.
      press('4'); press('Tab'); press('Backspace');
      assert.equal(bar.state.lock.length, null, 'Backspace lets go of the lock');
      press('4'); press('Escape');
      assert.equal(bar.state.typed, '', 'Esc of the digits');
      // One Enter sets the wall a typed length long toward the pointer (P-980); with the pointer still at the last point it locks the length.
      bar.tool.move(200, r(3 * Math.SQRT1_2 + 2) * 10, {}); const upTo = walls(); press('5'); press('Enter');
      assert.deepEqual([walls(), ops.filter((o) => o.name === 'create_wall').pop().args.end.map(r)], [upTo + 1, [r(3 * Math.SQRT1_2 + 5), r(3 * Math.SQRT1_2 + 2)]]);
      press('Escape');
      // Rektangel (P-980): two corners, or its two sizes typed, give four walls that Ångra takes back in one press.
      const form = bar.el.querySelector('[data-model-tools-bend]'); form.value = 'rectangle'; form.dispatchEvent(new Event('change'));
      const boxed = () => ops.filter((o) => o.name === 'create_wall').slice(upTo + 1).map((o) => [o.args.start, o.args.end]);
      bar.tool.click(-100, -100, {}); bar.tool.move(-50, -70, {}); assert.equal(dim.textContent, D.require('ui/base').t('model.edit.dim.box', { length: '5', angle: '3' }));
      bar.tool.click(-50, -70, {}); assert.deepEqual(boxed(), [[[-10, -10], [-5, -10]], [[-5, -10], [-5, -7]], [[-5, -7], [-10, -7]], [[-10, -7], [-10, -10]]]);
      bar.tool.click(-100, -100, {}); bar.tool.move(-120, -70, {}); ['8', 'Tab', '6', 'Enter'].forEach(press);
      assert.deepEqual([boxed().length, boxed()[5]], [8, [[-18, -10], [-18, -4]]], 'eight by six toward the pointer');
      assert.deepEqual(bar.state.made.slice(-4).map((x) => !!x.classifies), [false, true, true, true], 'one press of Ångra');
      bar.tool.click(-100, -100, {}); bar.tool.click(-50, -100, {}); assert.ok(boxed().length === 8 && bar.state.error, 'corners on one line draw nothing, and it is said'); press('Escape');
      bar.state.bend = 'straight';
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
      press('7'); press('Enter');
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
      // The grid alone: tracking (P-540) would put a wall two pixels askew in line with its start; tests/plan-drafting has it.
      if (bar.snapping.kinds.track) bar.toggleKind('track');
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
      assert.equal(bar.state.tool, 'wall', 'and keeps the tool');
      bar.tool.key({ key: 'Escape', preventDefault() {} });
      assert.equal(bar.state.tool, '', 'Esc again, with nothing begun, leaves it');
      bar.use('wall');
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
    } finally { bar.toggleKind('track'); bar.destroy(); panel.el.remove(); bar.el.remove(); }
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
      for (const name of ['split', 'merge', 'flip', 'align', 'extend', 'footing']) assert.ok(items.some((x) => x.id === name && x.hint.startsWith(t(`model.edit.tool.${name}.tip`))) && t(`model.edit.tool.${name}.tip`) !== `model.edit.tool.${name}.tip`, name + ' is in a menu with a tip');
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
      // A curved wall among them goes up too (core 1.123.0, P-2236).
      { const straight = view.axisOf; const n = panel.state.changeset.ops.length; view.axisOf = (/** @type {any} */ id) => (id === 43 ? [[0, 0], [1, 1], [2, 0]] : straight(id));
        bar.tool.click(600, 600, {}); bar.tool.click(700, 700, {}); assert.equal(panel.state.changeset.ops.length, n + 1); assert.deepEqual(last('extend_walls').ids, [42, 43]); view.axisOf = straight; }
      bar.use('footing');
      const width = bar.el.querySelector('[data-model-tools-footing="width"]');
      width.value = '0.8'; width.dispatchEvent(new Event('change', { bubbles: true }));
      marked = [];
      bar.tool.click(500, 500, {});
      const footing = last('create_footings');
      assert.ok(footing && footing.ids.join() === '42' && footing.width === 0.8 && footing.depth === 0.4 && footing.refs.length === 1 && footing.below === undefined, JSON.stringify(footing));
      const below = bar.el.querySelector('[data-model-tools-footing="below"]'); below.value = '0.15'; below.dispatchEvent(new Event('change', { bubbles: true }));
      bar.tool.click(500, 500, {}); assert.equal(last('create_footings').below, 0.15, 'its top under the wall\'s base');
      // 0 is said, so that the core keeps the footing at the wall's base also over a slab; an emptied field leaves it to the core (P-3031).
      for (const [typed, want] of /** @type {Array<[string, any]>} */ ([['0', 0], ['', undefined]])) { below.value = typed; below.dispatchEvent(new Event('change', { bubbles: true })); bar.tool.click(500, 500, {}); assert.equal(last('create_footings').below, want, `below ${typed || 'empty'}`); }
      assert.ok(!bar.el.querySelector('[data-model-tools-type]'), 'no Typ without a footing type');
      panel.add('define_type', { kind: 'footing', name: 'F0', layers: null, predefined_type: null, material: null, material_category: null, profile: null });
      panel.add('define_type', { kind: 'footing', name: 'F60', layers: null, predefined_type: null, material: 'Betong', material_category: 'concrete', profile: { profile: 'rectangle', x: 0.6, y: 0.4 } });
      const typeRef = last('define_type').ref;
      bar.render();
      const type = bar.el.querySelector('[data-model-tools-type]');
      assert.ok(type && Array.from(type.options).map((o) => o.value).join() === ',' + typeRef, 'Typ lists the footing type with a rectangle only: ' + JSON.stringify([type && Array.from(type.options).map((o) => o.value), typesMade(), panel.state.error || null]));
      type.value = typeRef; type.dispatchEvent(new Event('change', { bubbles: true }));
      assert.deepEqual(Array.from(bar.el.querySelectorAll('[data-model-tools-footing]')).map((x) => x.getAttribute('data-model-tools-footing')), ['below'], 'the type gives the width and depth, not how deep it lies');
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
    let approved = null; const turned = [];
    const bar = tools.create({ handle: () => view, storeys: () => tools.withPlanned(storeys, ops()), add: (name, args, app) => panel.add(name, args, app), types: () => approved || typesMade(), onStorey: (name) => { turned.push(name); } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      // Ny våning, the storey menu's last item.
      q('[data-model-tools-storey]').items().find((x) => x.id === 'new').onSelect();
      const top = Math.max(...storeys.map((x) => x.elevation)); const proposed = () => Number(String(q('[data-model-tools-storey-elevation]').value).replace(',', '.').replace('\u2212', '-'));
      assert.ok(proposed() >= top + 2, `over the top storey (G395): ${proposed()} over ${top}`);
      q('[data-model-tools-storey-add]').click();
      assert.equal(q('[data-model-tools-storey-name]').error, t('model.edit.storey.noname'), 'a storey needs a name, said at the field (G396)');
      const menu = () => q('[data-model-tools-storey]').items().find((x) => x.id === 'new'); q('[data-model-tools-storey-new]').click(); menu().onSelect(); assert.ok(!q('[data-model-tools-storey-name]').error, 'gone when the form is closed');
      set(q('[data-model-tools-storey-name]'), 'Källare');
      set(q('[data-model-tools-storey-elevation]'), -2.66);
      q('[data-model-tools-storey-add]').click();
      const made = ops().filter((op) => op.tool === 'create_storeys_and_grid').pop();
      assert.ok(made && made.storeys.length === 1 && made.storeys[0].name === 'Källare' && made.storeys[0].elevation === -2.66, JSON.stringify(made));
      assert.equal(bar.state.storey, 'Källare', 'the tools model on the new storey');
      assert.deepEqual(turned, ['Källare'], 'and the plan turns to it (P-1881)');
      // In a building that lies turned and beside the origin, the new storey lies in the building's plane.
      const beside = tools.withPlanned([{ id: 1, name: 'Plan 1', elevation: 0.5, frame: { origin: [100, 20, 45.5], angle: 0.3 } }], ops()).find((x) => x.planned);
      assert.deepEqual(beside.frame, { origin: [100, 20, 42.34], angle: 0.3 }, 'its plane');
      // A step laid by the app itself is taken back and made again as it was given, with who made it (P-1882); one of the AI's is not.
      const held = ops().length; panel.addSteps([{ tool: 'create_storeys_and_grid', args: { storeys: [{ name: 'Vind', elevation: 6 }], grid: null } }], { from: 'drawing' }); bar.undo();
      assert.equal(ops().length, held); bar.redo(); assert.deepEqual([ops().length, ops()[held].storeys[0].name, ops()[held].app], [held + 1, 'Vind', { by: 'code', from: 'drawing' }]);
      bar.undo(); bar.redo(); assert.equal(ops().length, held + 1, 'and once more'); bar.undo();
      const wt = D.require('ai/write-tools'); wt.call(panel.state.changeset, 'create_storeys_and_grid', { storeys: [{ name: 'Vind', elevation: 6 }], grid: null }, { by: 'ai' }); bar.undo(); bar.redo(); assert.equal(ops().length, held, 'the AI\'s step is not made again');
      assert.ok(Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes(t('model.edit.storey.moved', { name: 'Källare' }))), 'and it says so');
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
  /**
   * A model in millimetres with a layered wall type (render as IFC4's Finish, concrete as LoadBearing with the material's category),
   * a roof type whose set lies from the bottom up, and a column type without layers, declared in a project library so that the
   * file imports without elements (gap 51, Redigera typ).
   */
  const LAYERED_GUIDS = { wall: '2O2Fr$t4X7Zf8NOew3FLQA', roof: '2O2Fr$t4X7Zf8NOew3FLQB', column: '2O2Fr$t4X7Zf8NOew3FLQC' };
  const LAYERED_TYPES = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('typer.ifc','2026-12-21T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    '#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', "#3=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLQD',$,'Typer',$,$,$,$,$,#2);",
    `#10=IFCWALLTYPE('${LAYERED_GUIDS.wall}',$,'YV-10',$,$,(#40,#44),$,$,$,.SOLIDWALL.);`,
    "#40=IFCPROPERTYSET('2O2Fr$t4X7Zf8NOew3FLQI',$,'Pset_WallCommon',$,(#41,#42,#43,#46,#47));", "#41=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$);", "#42=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);",
    "#43=IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.18),$);", "#44=IFCPROPERTYSET('2O2Fr$t4X7Zf8NOew3FLQJ',$,'Bolaget_V\\X2\\00E4\\X0\\gg',$,(#45));", "#45=IFCPROPERTYSINGLEVALUE('Kod',$,IFCLABEL('A1'),$);",
    "#46=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('NEW')),$);", "#47=IFCPROPERTYSINGLEVALUE('AcousticRating',$,$,$);",
    "#11=IFCMATERIAL('Puts',$,$);", "#12=IFCMATERIAL('Betong',$,'Concrete');",
    "#13=IFCMATERIALLAYER(#11,20.,$,$,$,'Finish',$);", "#14=IFCMATERIALLAYER(#12,200.,$,$,$,'LoadBearing',$);", "#15=IFCMATERIALLAYERSET((#13,#14),'YV-10',$);",
    "#16=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLQE',$,$,$,(#10),#15);",
    `#20=IFCSLABTYPE('${LAYERED_GUIDS.roof}',$,'TAK-1',$,$,$,$,$,$,.ROOF.);`,
    "#21=IFCMATERIAL('Råspont',$,'wood');", "#22=IFCMATERIAL('Takpannor',$,$);",
    "#23=IFCMATERIALLAYER(#21,25.,$,$,$,$,$);", "#24=IFCMATERIALLAYER(#22,50.,$,$,$,'Outer finish',$);", "#25=IFCMATERIALLAYERSET((#23,#24),'TAK-1',$);",
    "#26=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLQF',$,$,$,(#20),#25);",
    `#30=IFCCOLUMNTYPE('${LAYERED_GUIDS.column}',$,'P1',$,$,$,$,$,$,.COLUMN.);`,
    "#31=IFCPROJECTLIBRARY('2O2Fr$t4X7Zf8NOew3FLQG',$,'Typer',$,$,$,$,$,#2);", "#32=IFCRELDECLARES('2O2Fr$t4X7Zf8NOew3FLQH',$,$,$,#31,(#10,#20,#30));",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';

  test('model tools: Redigera typ shows a layered type of the model with its name, PredefinedType and layers, and Spara adds one edit_type step of what differs (gap 51)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const maker = D.require('ui/bearbeta/type-maker');
    const t = D.require('ui/i18n').t;
    // The reading: roles from the file's words, a roof's layers turned to define_type's order, a type without layers left out.
    assert.deepEqual(['LoadBearing', 'Insulation', 'Inner finish', 'Outer finish', 'Structure'].map((r) => maker.roleOf(r, 0, 2, 'wall')), ['load_bearing', 'insulation', 'inner_finish', 'outer_finish', 'own']);
    assert.deepEqual([maker.roleOf('Finish', 0, 2, 'wall'), maker.roleOf('Finish', 1, 2, 'wall'), maker.roleOf('Finish', 0, 2, 'slab')], ['outer_finish', 'inner_finish', 'inner_finish'], 'IFC4\'s Finish by its side');
    assert.equal(maker.editableOf({ guid: LAYERED_GUIDS.column, kind: 'column', layers: [] }), null);
    const lib = await importer.run(new File([LAYERED_TYPES], 'typer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Typer med skikt');
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: lib.id, mode: 'change', preview: () => {} });
    document.body.appendChild(panel.el);
    const ops = () => panel.state.changeset.ops;
    const view = { picked: [], tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], add: (name, args) => panel.add(name, args), types: () => [], datasetId: () => lib.id, ops });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const wait = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    /** A dm-button's tip, which it keeps from its title (ui/components/basic). @param {any} b */
    const tipOf = (b) => (b && (b.tipText || (b.querySelector('button') || b).getAttribute('data-tip'))) || '';
    const values = (attr) => Array.from(q('[data-type-maker]').querySelectorAll(`[${attr}]`)).map((x) => /** @type {any} */ (x).value);
    try {
      q('[data-model-tools-maker-toggle]').click();
      // A name the file has is told as it is written, and nothing is made of it (P-1321).
      const newName = q('[data-type-maker-name]'); newName.value = 'yv-10'; newName.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(() => newName.getAttribute('error') === t('model.typemaker.edit.twin'), 'the name told as taken');
      q('[data-type-maker-make]').click(); assert.equal(ops().length, 0, 'no step of a taken name');
      newName.value = 'YV-10b'; newName.dispatchEvent(new Event('input', { bubbles: true })); assert.ok(!newName.getAttribute('error'), 'another name is free'); newName.value = '';
      const twin = D.require('ui/bearbeta/type-twin').create({ datasetId: () => lib.id, ops: () => [{ tool: 'define_type', ref: 'new-1', kind: 'roof', name: 'Tak A' }, { tool: 'define_type_from_element', ref: 'new-2', id: 7, name: 'D 1' }, { tool: 'edit_type', id: LAYERED_GUIDS.wall, name: 'YV-11' }] });
      await twin.load(); await twin.loadClass(7, 'IfcDoor');
      assert.deepEqual([twin.taken('IfcWallStandardCase', 'YV-10'), twin.taken('wall', 'yv-11 '), twin.taken('wall', 'YV-11', LAYERED_GUIDS.wall), twin.taken('IfcSlab', 'tak a'), twin.taken('wall', 'Tak A'), twin.taken('door', 'D 1')], [false, true, false, true, false, true], 'by class and name, with the change set\'s steps');
      const edit = q('[data-type-maker-edit]');
      assert.ok(edit && tipOf(edit) === t('model.typemaker.edit.tip'), 'Redigera typ, with its tip, in Ny typ');
      edit.click();
      const select = await wait(() => q('[data-type-maker-type]'), 'the types');
      assert.deepEqual(Array.from(select.options).map((o) => o.value), ['', LAYERED_GUIDS.roof, LAYERED_GUIDS.wall], 'the layered types by name, not the column type');
      assert.ok(!q('[data-type-maker-save]'), 'nothing to save before a type is chosen');
      set(select, LAYERED_GUIDS.wall);
      assert.equal(q('[data-type-maker-name]').value, 'YV-10');
      assert.equal(q('[data-type-maker-predefined]').value, 'SOLIDWALL');
      assert.deepEqual(values('data-type-maker-layer-material'), ['Puts', 'Betong'], 'the layers in their order');
      assert.deepEqual(values('data-type-maker-layer-thickness').map((v) => D.require('data/measure-text').metres(v)), [0.02, 0.2], 'in metres');
      assert.deepEqual(values('data-type-maker-layer-category'), ['', 'concrete'], 'the material\'s category');
      assert.deepEqual(values('data-type-maker-layer-role'), ['outer_finish', 'load_bearing'], 'the layer\'s role');
      for (const attr of ['data-type-maker-save', 'data-type-maker-new', 'data-type-maker-layer-add']) assert.ok(tipOf(q(`[${attr}]`)), attr + ' has a tip');
      q('[data-type-maker-save]').click();
      assert.equal(q('[data-type-maker-error]').textContent, t('model.typemaker.edit.unchanged'), 'nothing changed, no step');
      assert.equal(ops().length, 0);
      set(q('[data-type-maker-layer-thickness="1"]'), 0.25);
      q('[data-type-maker-save]').click();
      assert.ok(!q('[data-type-maker-error]'), 'saved');
      assert.deepEqual(ops()[0], { tool: 'edit_type', id: LAYERED_GUIDS.wall, layers: [{ material: 'Puts', thickness: 0.02, category: null, role: 'outer_finish' }, { material: 'Betong', thickness: 0.25, category: 'concrete', role: 'load_bearing' }], app: { by: 'hand' } }, 'one edit_type step with the layers');
      set(q('[data-type-maker-name]'), 'YV-12');
      set(q('[data-type-maker-predefined]'), 'PARTITIONING');
      q('[data-type-maker-save]').click();
      assert.deepEqual(ops()[1], { tool: 'edit_type', id: LAYERED_GUIDS.wall, name: 'YV-12', predefined_type: 'PARTITIONING', app: { by: 'hand' } }, 'a second step of only what differs from the first');
      // The core's checks come back as Ny typ shows its errors: 6 m of layers.
      set(q('[data-type-maker-layer-thickness="1"]'), 6);
      q('[data-type-maker-save]').click();
      assert.ok(/5 m/.test(q('[data-type-maker-error]').textContent) && ops().length === 2, 'refused, and shown');
      // Kopiera till ny typ (P-498): the wall type as it is in the form starts a new one, with its sets of buildingSMART's.
      set(q('[data-type-maker-layer-thickness="1"]'), 0.3);
      q('[data-type-maker-copy]').click();
      assert.deepEqual([q('[data-type-maker-name]').value, values('data-type-maker-layer-thickness').map((v) => D.require('data/measure-text').metres(v)), values('data-type-maker-layer-role')], [t('model.typecopy.name', { name: 'YV-12' }), [0.02, 0.3], ['outer_finish', 'load_bearing']], 'under a name of its own, with the layers');
      const told = q('[data-type-maker-copied]').textContent;
      assert.ok(told.includes('Pset_WallCommon (4)') && told.includes('Bolaget_Vägg: Kod') && told.includes('Pset_WallCommon: AcousticRating'), 'and says what follows and what does not: ' + told);
      q('[data-type-maker-make]').click();
      assert.deepEqual(ops().slice(2).map((op) => [op.tool, op.name || op.pset]), [['define_type', t('model.typecopy.name', { name: 'YV-12' })], ['set_properties', 'Pset_WallCommon']], 'a new type and its properties');
      assert.deepEqual([ops()[3].ids, ops()[3].properties], [[ops()[2].ref], { FireRating: 'EI60', IsExternal: true, ThermalTransmittance: 0.18, Status: 'NEW' }], 'a measure as the file has it and an enumeration\'s value');
      assert.ok(!q('[data-type-maker-copied]'), 'and the next type starts afresh');
      bar.undo();
      assert.equal(ops().length, 2, 'Ångra steg takes the type back with its properties');
      q('[data-type-maker-edit]').click();
      await wait(() => q('[data-type-maker-type]'), 'the types after the copy');
      // The roof type: its layers from the top down, no PredefinedType to choose.
      set(q('[data-type-maker-type]'), LAYERED_GUIDS.roof);
      assert.deepEqual(values('data-type-maker-layer-material'), ['Takpannor', 'Råspont'], 'a roof\'s layers from the top down');
      assert.deepEqual(values('data-type-maker-layer-role'), ['outer_finish', '']);
      assert.ok(!q('[data-type-maker-predefined]'), 'a roof type stays ROOF');
      // Opened again, the type shows the change set's edits.
      q('[data-type-maker-new]').click();
      assert.ok(q('[data-type-maker-make]') && !q('[data-type-maker-type]'), 'back to Ny typ');
      q('[data-type-maker-edit]').click();
      set(await wait(() => q('[data-type-maker-type]'), 'the types again'), LAYERED_GUIDS.wall);
      assert.deepEqual([q('[data-type-maker-name]').value, q('[data-type-maker-predefined]').value, values('data-type-maker-layer-thickness').map((v) => D.require('data/measure-text').metres(v))], ['YV-12', 'PARTITIONING', [0.02, 0.25]], 'with the steps applied');
      const layers = t('ai.change.edit_type.layers', { layers: said('Puts 0.02 m, Betong 0.25 m'), thickness: said('0.27') });
      assert.equal(D.require('ai/write-tools').describe(ops()[0]), t('ai.change.edit_type', { id: LAYERED_GUIDS.wall, changes: layers }), 'Ändringar describes the step');
    } finally { bar.destroy(); panel.el.remove(); bar.el.remove(); await datasets.remove(lib.id, { quiet: true }).catch(() => {}); }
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
      // Steps from a card or a form are the person's own; only those from code or a sheet say so (the app said that all came from Python).
      assert.deepEqual([ops[2].app.by, logged[logged.length - 1].text], ['hand', D.require('ui/i18n').t('ai.steps.hand.added', { n: '2' })]); assert.equal(logged.pop().level, 'ok');
      const bad = panel.addSteps([{ tool: 'create_wall', args: wall([0, 4], [6, 4]) }, { tool: 'create_wall', args: wall([0, 0], [0.001, 0]) }, { tool: 'create_wall', args: wall([0, 0], [0, 4]) }]);
      assert.equal(bad.added, 0); assert.equal(bad.refused.step, 2); assert.equal(bad.refused.tool, 'create_wall');
      assert.equal(panel.state.changeset.ops.length, 3, 'the step before the refused one is taken back');
      assert.equal(panel.state.changeset.refs, 3, 'and its ref');
      assert.equal(logged.pop().level, 'error');
      assert.equal(panel.addSteps([{ tool: 'manage_changeset', args: { action: 'clear' } }]).refused.tool, 'manage_changeset', 'listing or clearing is no step');
      assert.equal(panel.state.changeset.ops.length, 3, 'nothing cleared');
      assert.equal(panel.el.querySelectorAll('[data-ai-changes] li').length, 3, 'the panel lists every step');
      // Two cards that propose the same mending, or a button pressed twice, lay it once (K23): walls rebuilt already are left out, whatever the tolerance says.
      const { t } = D.require('ui/i18n'); const faces = (/** @type {number[]} */ ids, /** @type {any} */ tolerance) => ({ tool: 'rebuild_as_extrusion', args: { ids, tolerance, openings: null, first_layer: null } });
      assert.deepEqual(panel.addSteps([faces([71, 72], null)], { once: true }), { added: 1, refused: null });
      assert.deepEqual(panel.addSteps([faces([72, 71], 0.01)], { once: true }), { added: 0, refused: null, already: 1 }); assert.equal(logged.pop().text, t('ai.steps.already', { n: 1 }), 'and it is said');
      assert.deepEqual(panel.addSteps([faces([72, 73], null)], { once: true }), { added: 1, refused: null }); assert.deepEqual(ops[4].ids, [73], 'only the wall that is left');
      assert.equal(panel.add('rebuild_as_extrusion', faces([73], null).args).error, t('ai.steps.already', { n: 1 }), 'nor by the tool Reparera');
      const name = (/** @type {string} */ text) => ({ tool: 'set_attributes', args: { items: [{ id: 71, name: text }] } }); const held = ops.length;
      assert.deepEqual(panel.addSteps([name('A'), name('A'), name('B'), name('A')], { once: true }), { added: 3, refused: null, already: 1 }, 'a name put back after another is no repetition');
      assert.equal(ops.length, held + 3); assert.deepEqual(panel.addSteps([name('A')]), { added: 1, refused: null }, 'steps from elsewhere are taken as they are');
      const words = D.require('ai/core-words').wordsOf("no shape was rebuilt: #71 'Vägg' (its shape is IfcExtrudedAreaSolid, not facets)"); assert.ok(!/facets|rebuilt/.test(words) && words.includes("#71 'Vägg'"), words);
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
    /** What Ångra and Gör om asked of the recipe; null while nothing is approved. */ let past = /** @type {string[]|null} */ (null);
    // A view seen from straight above: a pixel is a decimetre.
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), past: (way, ask) => { if (past && !ask) past.push(way); return !!past; } });
    document.body.appendChild(bar.el);
    const ctrlZ = () => bar.tool.key({ key: 'z', ctrlKey: true, preventDefault() {} });
    const toast = D.require('ui/overlays').toast;
    const reminder = toast.show('A reminder', { reminder: true, timeout: 0 }); const other = toast.show('A message', { timeout: 0 });
    try {
      bar.use('wall');
      assert.deepEqual([reminder.isConnected, other.isConnected], [false, true], 'a reminder does not lie over the plan while the person draws, a message stays (B-168)');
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
      assert.deepEqual(bar.state.chain, [[0, 0], [4, 0], [4, 2]], 'and the chain goes on from its end');
      ctrlZ(); ctrlZ();
      assert.deepEqual([cs.ops.length, bar.state.chain], [0, [[0, 0]]], 'taken back again');
      bar.tool.click(0, 30, {});
      assert.equal(cs.ops.length, 1, 'a new step');
      assert.ok(bar.el.querySelector('[data-model-tools-redo]').hasAttribute('disabled'), 'a new step lets go of what Gör om had');
      ctrlZ();
      assert.deepEqual([cs.ops.length, bar.state.chain], [0, [[0, 0]]], 'and back to the first point');
      ctrlZ();
      assert.equal(bar.el.querySelector('[data-model-tools-error]').textContent, D.require('ui/i18n').t('model.edit.undo.none'), 'nothing left to undo');
      past = []; ctrlZ();
      assert.deepEqual(past, ['undo'], 'with an approved change set before it, Ångra goes on to that');
      assert.ok(!(bar.el.querySelector('[data-model-tools-error]') || { textContent: '' }).textContent, 'and says nothing of an empty change set');
      assert.ok(!bar.el.querySelector('[data-model-tools-redo]').hasAttribute('disabled'), 'Gör om is there for it');
      bar.redo(); assert.deepEqual(past, ['undo', 'redo']); past = null; bar.render();
      bar.redo(); assert.equal(cs.ops.length, 1, 'and then the step taken back before it'); bar.undo();
      // A step the tools did not make goes too, and leaves the chain as it is.
      bar.tool.click(0, 30, {});
      writeTools.call(cs, 'delete_elements', { ids: [7], confirm: true });
      bar.undo();
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_wall'], 'the deletion went');
      assert.deepEqual(bar.state.chain[bar.state.chain.length - 1], [0, 3], 'the chain stays');
      // A ring ends the chain (B-168): back at its first point, the next click begins another wall and none is drawn across.
      bar.tool.click(30, 30, {}); bar.tool.click(0, 0, {});
      assert.deepEqual([cs.ops.length, bar.state.chain], [3, []], 'three walls round, and the chain is done');
      // Beyond the reach of the snapping, which would take the ring's own corner.
      bar.tool.click(80, 15, {});
      assert.deepEqual([cs.ops.length, bar.state.chain], [3, [[8, 1.5]]], 'the next click only begins');
    } finally { other.remove(); reminder.remove(); bar.destroy(); bar.el.remove(); }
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
    const line = () => bar.el.querySelector('[data-model-tools-measure]'); const shown = () => line().getAttribute('data-tip') || '';
    const result = (segment, total, dx, dy) => t('model.edit.measure.result', { segment: i18n.formatNumber(segment), total: i18n.formatNumber(total), dx: i18n.formatNumber(dx), dy: i18n.formatNumber(dy) });
    try {
      bar.use('measure');
      assert.equal(shown(), '', 'nothing measured yet');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.equal(shown(), result(4, 4, 4, 0), 'the first stretch'); assert.equal(line().textContent, t('model.edit.measure.dim', { value: '4' }), 'the line itself has the length alone');
      bar.tool.move(40, 30, {});
      assert.equal(shown(), result(3, 7, 0, 3), 'to the pointer, and the chain with it'); assert.equal(line().textContent, `${t('model.edit.measure.dim', { value: '3' })} · ${t('model.edit.measure.sum', { value: '7' })}`);
      assert.equal(view.sketch.lines.length, 2, 'the chain and the line to the pointer are drawn');
      bar.tool.click(40, 30, {});
      const m = (v) => t('model.edit.measure.dim', { value: i18n.formatNumber(v) });
      assert.equal(shown(), result(3, 7, 0, 3), 'just after a click the stretch is the one clicked, not 0 to the pointer on it');
      bar.tool.move(1, 1, {});
      assert.equal(shown(), result(5, 12, -4, -3), 'back to the first point, snapped to it');
      // The dimensions in the drawing (as a CAD program writes them): each stretch at its middle, the chain's sum at its end.
      assert.deepEqual(view.sketch.labels.map((l) => l.text), [m(4), m(3), m(5), t('model.edit.measure.sum', { value: i18n.formatNumber(12) })], 'each stretch and the sum');
      assert.deepEqual(view.sketch.labels[0].at.slice(0, 2), [2, 0], 'a stretch\'s length at its middle');
      assert.ok(view.sketch.labels[3].total, 'the sum marked as such');
      const table = bar.el.querySelector('[data-model-tools-measure-table]');
      assert.deepEqual([table.getAttribute('data-model-tools-measure-table'), table.items.map((x) => x.value)], ['measured', [m(5), m(12), m(-4), m(-3)]], 'the inspector shows the measurement as a table');
      assert.ok(bar.el.querySelector('[data-model-measure-keep]') && bar.el.querySelector('[data-model-measure-clear]'), 'with Behåll and Rensa');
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
      assert.deepEqual(view.sketch.labels.map((l) => l.text), [m(4), m(3), t('model.edit.measure.sum', { value: i18n.formatNumber(7) })], 'a measurement kept keeps its dimensions');
      assert.equal(bar.el.querySelector('[data-model-measure-kept]').getAttribute('data-model-measure-kept'), '1', 'and the inspector says one is kept');
      bar.tool.click(100, 200, {}); bar.tool.click(100, 210, {});
      assert.equal(bar.measureLines().length, 3, 'with the one being taken');
      bar.el.querySelector('[data-model-measure-keep]').click();
      assert.equal(bar.measureLines().length, 3, 'Behåll keeps it, as Klar');
      bar.el.querySelector('[data-model-measure-clear]').click();
      assert.deepEqual([bar.measureLines(), bar.el.querySelector('[data-model-measure-clear]')], [[], null], 'Rensa lets all go');
      bar.tool.click(100, 200, {}); bar.tool.click(100, 210, {});
      bar.use('wall');
      assert.deepEqual(bar.measureLines(), [], 'another tool lets them go');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Mät on what is not in the model, a PDF under the plan, takes the point clicked and never a wall\'s extension, a line from a corner or an even step (P-2502)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools'); const { t } = D.require('ui/base'); const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    // A page at 1:100 (its points are of 1/72 inch), whose wall of 100 mm runs a little beside the line of the model's.
    const page = D.require('data/underlays').transformOf({ units: 'pt', scale: 100, rotation: 0, origin: [5.013, -1.937] }); const pt = (/** @type {number} */ mm) => mm * 72 / 25.4; const [a, b] = [page.to([pt(20), pt(20)]), page.to([pt(120), pt(20)])];
    assert.ok(Math.abs(b[0] - a[0] - 10) < 1e-9, 'the wall on the page is 10 m: ' + [a, b].join(' to '));
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 100, y / 100, 100], direction: [0, 0, -1] }), pickAt: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], planOf: () => ({ axes: [{ id: 1, pts: [[0, 0], [6, 0]] }], outlines: [], grids: [] }), add: () => ({}) }); document.body.appendChild(bar.el);
    const snapped = () => bar.el.querySelector('[data-model-tools-snap]'); const apart = () => { const [p, q] = bar.state.measure; return Math.hypot(q[0] - p[0], q[1] - p[1]); };
    try {
      bar.use('wall'); bar.tool.move(a[0] * 100, a[1] * 100, {}); assert.equal(snapped().getAttribute('data-model-tools-snap'), 'ext', 'a wall drawn there takes the extension');
      bar.use('measure'); bar.tool.click(a[0] * 100, a[1] * 100, {}); assert.deepEqual([snapped().getAttribute('data-model-tools-snap'), snapped().textContent], ['free', t('model.edit.snap.free.measure')], 'said to be free');
      bar.tool.click(b[0] * 100, b[1] * 100, {}); assert.ok(Math.abs(apart() - 10) <= 0.0011, 'ten metres to the millimetre: ' + apart());
      // What is there is still taken: the ends of the model's wall, clicked three centimetres off.
      bar.tool.key({ key: 'Escape', preventDefault() {} }); bar.tool.click(3, 2, {}); assert.equal(snapped().getAttribute('data-model-tools-snap'), 'end'); bar.tool.click(598, -2, {}); assert.equal(apart(), 6, 'the wall\'s own length');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Mät i 3D takes points on the elements, at a corner or an edge, and gives the stretch in space, in plan, ΔZ and the slope (F622 a, PLAN 28)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const { t, i18n } = D.require('ui/base');
    // The 3D view's point on an element: x and y of the canvas give the model's x and z (a wall seen from the front).
    const asked = [];
    const view = { tool: null, sketch: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => 7, cornerNear: () => null, select() {}, setSketch(sk) { this.sketch = sk; }, setTool(tl) { this.tool = tl; },
      snapIn3d(x, y, opts) { asked.push(opts.snap); return { at: [x / 10, 0, y / 10], kind: opts.snap ? 'corner' : 'face', id: 7 }; }, screenOf: (p) => [p[0] * 10, p[2] * 10] };
    const plan = { tool: null, rayIfc: view.rayIfc, pickAt: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    let shownView = view;
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const steps = []; const added = [];
    let waiting = /** @type {any[]} */ ([]); const bar = tools.create({ handle: () => shownView, storeys: () => [storey], ops: () => waiting, add: (name, args) => { steps.push(name); added.push(args); waiting.push(Object.assign({ tool: name }, args)); return {}; } });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const m = (v) => t('model.edit.measure.dim', { value: i18n.formatNumber(v) });
    try {
      bar.use('measure');
      const where = q('[data-model-measure-in]');
      assert.deepEqual(where.options.map((o) => o.value), ['plan', 'space'], 'I planen or I 3D');
      assert.deepEqual([where.value, bar.state.measureIn], ['space', 'space'], 'on the elements from the start in 3D');
      where.value = 'plan'; where.dispatchEvent(new Event('change')); where.value = 'space'; where.dispatchEvent(new Event('change'));
      assert.equal(bar.state.measureIn, 'space');
      bar.tool.click(0, 0, {}); bar.tool.click(30, 40, {});
      assert.deepEqual(bar.state.measure3, [[0, 0, 0], [3, 0, 4]], 'the points on the element, in the model\'s coordinates');
      assert.equal(q('[data-model-tools-measure]').getAttribute('data-tip'), t('model.edit.measure.result3', { segment: i18n.formatNumber(5), plan: i18n.formatNumber(3), dz: i18n.formatNumber(4), slope: i18n.formatNumber(53.1) }), 'in space, in plan, ΔZ and the slope');
      const table = q('[data-model-tools-measure-table]');
      assert.deepEqual(table.items.map((x) => x.value), [m(5), m(5), m(3), m(4), t('model.edit.measure.degrees', { value: i18n.formatNumber(53.1) })], 'the table');
      assert.deepEqual(view.sketch.labels.map((l) => l.text), [m(5)], 'the stretch\'s length in space at its middle');
      assert.deepEqual(view.sketch.labels[0].at, [1.5, 0, 2], 'in 3D');
      bar.tool.move(60, 40, {});
      assert.deepEqual(view.sketch.labels.map((l) => l.text), [m(5), m(3), t('model.edit.measure.sum', { value: i18n.formatNumber(8) })], 'to the pointer, and the sum');
      bar.tool.move(60, 40, { altKey: true });
      assert.deepEqual(asked.slice(-2), [true, false], 'Alt measures where the pointer is');
      assert.equal(steps.length, 0, 'no step');
      bar.finish();
      assert.deepEqual(bar.measureLines(), [{ start: [0, 0, 0], end: [3, 0, 4] }], 'kept, in the model\'s coordinates');
      assert.deepEqual(view.sketch.labels.map((l) => l.text), [m(5)], 'still drawn with its dimension');
      // Lägg in i modellen (F623 a): the measurement becomes a dimension on the storey, once, and stays drawn.
      const write = q('[data-model-measure-write]');
      assert.ok(write && write.getAttribute('data-model-measure-write') === '1', 'one measurement to write');
      write.click();
      assert.deepEqual(steps, ['create_dimension'], 'one step');
      assert.deepEqual(added[0], { container: 'Plan 1', points: [[0, 0, 0], [3, 0, 4]], name: null, description: null }, 'on the storey, in the model\'s coordinates');
      assert.ok(!q('[data-model-measure-write]') && q('[data-model-measure-written]'), 'written once, and said so');
      // The step rejected: the measurement is not in the model, and can be added again (P-1626); approved, it is there.
      waiting = []; bar.render(); assert.ok(q('[data-model-measure-write]') && !q('[data-model-measure-written]'), 'rejected: to be added again');
      q('[data-model-measure-write]').click(); assert.deepEqual(steps, ['create_dimension', 'create_dimension']);
      bar.approved(); waiting = []; bar.render(); assert.ok(!q('[data-model-measure-write]') && q('[data-model-measure-written]'), 'approved: in the model');
      assert.deepEqual(view.sketch.labels.map((l) => l.text), [m(5)], 'still drawn');
      // The view changed to the plan with Mät chosen: what is said is the plan's (P-1538).
      shownView = plan; bar.tool.click(0, 0, {}); bar.tool.click(30, 40, {});
      assert.deepEqual([q('[data-model-tools-measure-table]').items.map((x) => x.label).includes('ΔY'), bar.state.measure.length, bar.state.measure3.length], [true, 2, 0], 'measured in the plan');
      bar.el.querySelector('[data-model-measure-clear]').click(); shownView = view;
      // In plan the view finds no point on an element: Mät is in the plan only there.
      shownView = plan;
      bar.use('measure'); bar.use('measure');
      assert.ok(!q('[data-model-measure-in]') && bar.state.measureIn === 'plan', 'no choice in plan');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: the types chosen for the tools are kept per model, so the model opened again draws with them, and a type gone is let go', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const idb = D.require('platform/storage/idb');
    const ID = 'test-tool-types';
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (fn, label) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await wait(20); } throw new Error('timeout: ' + label); };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const view = { tool: null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    let modelTypes = [{ ref: '2O2Fr$t4X7Zf8NOew3FLOH', kind: 'wall', name: '8" CONCRETE WALL', model: true }, { ref: '1kTvXnbbzCWw8lcMd1dR4o', kind: 'wall', name: 'TUNN', model: true }];
    const make = () => tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}), types: () => modelTypes, datasetId: () => ID });
    const before = await idb.getSetting('model.tools.types', {});
    try {
      const a = make();
      document.body.appendChild(a.el);
      try {
        a.use('wall');
        const select = /** @type {any} */ (a.el.querySelector('[data-model-tools-type]'));
        select.value = '2O2Fr$t4X7Zf8NOew3FLOH'; select.dispatchEvent(new Event('change'));
        await until(async () => ((await idb.getSetting('model.tools.types', {}))[ID] || {}).wall === '8" CONCRETE WALL', 'kept');
      } finally { a.destroy(); a.el.remove(); }
      // The model opened again: Vägg draws with the same type.
      const b = make();
      document.body.appendChild(b.el);
      try {
        b.use('wall');
        await until(() => b.state.types.wall === '2O2Fr$t4X7Zf8NOew3FLOH', 'recalled');
        assert.equal(/** @type {any} */ (b.el.querySelector('[data-model-tools-type]')).value, '2O2Fr$t4X7Zf8NOew3FLOH', 'Typ shows it');
      } finally { b.destroy(); b.el.remove(); }
      // A model without that type any more: nothing is chosen.
      modelTypes = modelTypes.slice(1);
      const c = make();
      document.body.appendChild(c.el);
      try {
        c.use('wall');
        await wait(200);
        assert.equal(c.state.types.wall, '', 'a type gone is not chosen');
      } finally { c.destroy(); c.el.remove(); }
    } finally { await idb.setSetting('model.tools.types', before); }
    return 'ok';
  });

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
      assert.ok(q('[data-model-tools-hint]').getAttribute('data-tip').startsWith(t('model.edit.opening.pick')), 'whole in its tip where the line is too short');
      assert.deepEqual(Array.from(bar.el.querySelectorAll('[data-model-tools-opening]')).map((x) => x.getAttribute('data-model-tools-opening')), ['width', 'height', 'sill'], 'the door’s size and sill');
      bar.tool.click(32.3, 1, {});
      assert.deepEqual([last().tool, last().wall_id, last().fill, last().offset, last().width, last().height, last().sill, last().operation], ['create_opening', 42, 'door', 2.8, 0.9, 2.1, 0, 'SINGLE_SWING_LEFT'],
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
    let marked = []; let wholes = /** @type {Record<number, number>|null} */ (null);
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), marked: () => marked,
      isAssembly: (id) => !wholes || Object.values(wholes).includes(Number(id)), wholeOf: (id) => (wholes && wholes[id]) || null, assemblyOf: (id) => (wholes && wholes[id]) || null });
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
      // A round hole through the wall (P-1760): a diameter in place of the width and the height, and a depth of 0 goes through.
      set(q('[data-model-tools-recess-shape]'), 'round');
      set(q('[data-model-tools-recess-diameter]'), '0.3');
      set(q('[data-model-tools-recess-depth]'), '0');
      assert.deepEqual([all('[data-model-tools-opening]').map((x) => x.getAttribute('data-model-tools-opening')), q('[data-model-tools-recess-side]')], [['sill'], null], 'only the sill, and no side when it goes through');
      bar.tool.click(32.3, 1, {});
      assert.deepEqual([last().tool, last().offset, last().width, last().height, last().sill, last().diameter, last().depth || null, last().side || null], ['create_opening', 3.1, null, null, 0.5, 0.3, null, null],
        'a round hole centred on the click: ' + JSON.stringify(last()));
      set(q('[data-model-tools-recess-shape]'), '');
      set(q('[data-model-tools-recess-depth]'), '0.05');
      // Upprepa: the element, then two points that give the step; the count from the options.
      bar.use('array');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.array.pick'));
      set(q('[data-model-tools-array-count]'), '1');
      assert.deepEqual([bar.state.array.count, !!(/** @type {any} */ (q('[data-model-tools-array-count]')).error)], [3, true], 'fewer than two is refused and told, the count stays');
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
      // The stud 43 as a part of the assembly 90: a click takes the whole, another the part, a third nothing; only a whole is dissolved (G528).
      wholes = { 43: 90 }; bar.render(); const remove = () => /** @type {any} */ (q('[data-model-tools-assembly-remove]'));
      bar.tool.click(200, 10, {}); assert.deepEqual(view.picked, [90], 'the assembly'); assert.ok(!remove().hasAttribute('disabled'), 'it can be dissolved');
      bar.tool.click(200, 10, {}); assert.deepEqual(view.picked, [43], 'the part itself');
      assert.deepEqual([remove().hasAttribute('disabled'), remove().getAttribute('title') || remove().tipText], [true, t('model.edit.assembly.remove.none')], 'a stud has nothing to dissolve');
      bar.tool.click(200, 10, {}); assert.deepEqual(view.picked, [], 'and out again');
      marked = [90]; bar.follow(); assert.equal(q('[data-model-tools-assembly-parts]').textContent, t('model.edit.assembly.parts', { n: 1 }), 'what is chosen in Struktur counts');
      remove().click(); assert.deepEqual([last().tool, last().ids], ['remove_assembly', [90]]);
      // A road's courses become a pavement instead, which IFC has a class of its own for (core 1.111.0).
      const typeOf = /** @type {any} */ (view).typeOf; /** @type {any} */ (view).typeOf = () => 'IfcCourse'; marked = [42, 43]; bar.follow();
      assert.deepEqual([q('[data-model-tools-assembly-make]'), q('[data-model-tools-assembly-type]')], [null, null], 'no kind of assembly for courses');
      set(q('[data-model-tools-assembly-name]'), 'Infart', 'input'); set(q('[data-model-tools-assembly-pavement]'), 'RIGID'); /** @type {any} */ (q('[data-model-tools-assembly-courses]')).click();
      assert.deepEqual([last().tool, last().ids, last().name, last().kind], ['create_pavement', [42, 43], 'Infart', 'RIGID']);
      // A course that lies in a pavement already is not offered another, and why is said before it is tried (G749).
      marked = [42, 43]; bar.follow(); wholes = {}; bar.render(); const lay = () => /** @type {any} */ (q('[data-model-tools-assembly-courses]')); assert.deepEqual([lay().hasAttribute('disabled'), q('[data-model-tools-assembly-held]')], [false, null]);
      wholes = { 43: 90 }; bar.render(); assert.ok(lay().hasAttribute('disabled') && q('[data-model-tools-assembly-held]').textContent === t('model.edit.assembly.courses.held'), 'one is held');
      /** @type {any} */ (view).typeOf = typeOf;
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
    let types = []; let known = /** @type {Record<number, string>} */ ({});
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return { ref: 'new-' + steps.length }; }, marked: () => marked, types: () => types, typeOf: (id) => known[id] || '' });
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
      // What the kind does not go on is refused at the click, and let go of when the kind changes (G433, G435).
      /** @type {any} */ (view).typeOf = (id) => (id === 42 ? 'IfcWall' : id === 50 ? 'IfcSpace' : 'IfcSlab'); const error = () => (q('[data-model-tools-error]') || {}).textContent;
      bar.tool.click(20, 20, {}); assert.equal(error(), t('model.edit.covering.not.wall')); assert.equal(q('[data-model-tools-covering-hosts]').getAttribute('data-model-tools-covering-hosts'), '0');
      bar.tool.click(30, 0, {}); assert.deepEqual(view.picked, [42]); assert.ok(!error());
      set(q('[data-model-tools-covering-on]'), 'room'); assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.covering.pick.room'));
      bar.tool.click(30, 0, {}); assert.equal(error(), t('model.edit.covering.not.room')); bar.tool.click(20, 20, {}); assert.deepEqual(view.picked, [50]);
      set(q('[data-model-tools-covering-kind]'), 'INSULATION'); assert.deepEqual(view.picked, [], 'the room is no slab'); assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.covering.pick.slab'));
      marked = [42, 50]; bar.use(''); bar.use('covering'); set(q('[data-model-tools-covering-kind]'), 'FLOORING'); bar.use(''); bar.use('covering'); assert.deepEqual(view.picked, [50], 'of the marked, only the room');
      // The 3D view knows no classes: the file's rows tell, and one that nobody can name is left to the core (P-2424).
      delete (/** @type {any} */ (view).typeOf); known = { 42: 'IfcWall', 50: 'IfcSpace' }; bar.use(''); bar.use('covering'); assert.deepEqual(view.picked, [50], 'in 3D too'); bar.tool.click(30, 0, {}); assert.equal(error(), t('model.edit.covering.not.space')); known = {}; bar.tool.click(30, 0, {}); assert.deepEqual(view.picked, [50, 42]);
    } finally { bar.destroy(); bar.el.remove(); }
  });

  test('model tools: a pipe of the file is moved and turned in 3D with what it is connected to, though the view knows no classes (P-2424)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools'); const steps = /** @type {any[]} */ ([]); let cls = 'IfcPipeSegment';
    const view = { tool: null, picked: [], rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => 42, snapNear: () => null, cornerNear: () => null, select(/** @type {any} */ ids) { this.picked = ids; }, setSketch() {}, setTool(/** @type {any} */ tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: (/** @type {string} */ name, /** @type {any} */ args) => { steps.push([name, args]); return { ref: 'new-' + steps.length }; }, marked: () => [], typeOf: () => cls }); document.body.appendChild(bar.el);
    try {
      const moved = () => { bar.use(''); bar.use('move'); for (const x of [10, 10, 30]) bar.tool.click(x, 0, {}); return steps[steps.length - 1]; };
      const pipe = moved(); assert.deepEqual([pipe && pipe[0], pipe && pipe[1].ids, pipe && pipe[1].dx, pipe && pipe[1].follow], ['transform_elements', [42], 2, true]); cls = 'IfcFurniture'; assert.equal(moved()[1].follow, undefined, 'a chair has nothing connected');
      const asks = () => { bar.use(''); bar.use('rotate'); bar.tool.click(10, 0, {}); return !!bar.el.querySelector('[data-model-tools-follow]'); }; assert.equal(asks(), false); cls = 'IfcPipeSegment'; assert.equal(asks(), true, 'the choice stands among the tool options');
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
      assert.equal(hint(), t('model.edit.slabhole.first'));
      for (const p of [[20, 20], [40, 20], [40, 40], [20, 20]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual(last(), ['create_slab_opening', { slab_id: 60, outline: [[2, 2], [4, 2], [4, 4]], depth: null, side: null, name: null }], 'a triangle through the slab: ' + JSON.stringify(last()));
      assert.deepEqual(view.picked, [], 'let go after');
      // A round one is a click on its centre (P-1760), here away from the triangle's corners, which a click within a few pixels goes to.
      set(q('[data-model-tools-flight="slabhole.by"]'), 'round');
      set(q('[data-model-tools-slabhole-diameter]'), '0.25');
      bar.tool.click(30, 30, {});
      assert.equal(hint(), t('model.edit.slabhole.centre'));
      bar.tool.click(65, 53, {});
      assert.deepEqual(last(), ['create_slab_opening', { slab_id: 60, outline: null, at: [6.5, 5.3], diameter: 0.25, depth: null, side: null, name: null }], 'a round hole through the slab: ' + JSON.stringify(last()));
      set(q('[data-model-tools-flight="slabhole.by"]'), 'draw');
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
      set(q('[data-model-tools-totype-name]'), 'YV-1', 'input'); assert.ok(!q('[data-model-tools-totype-name]').getAttribute('error'), 'a free name');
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
      set(q('[data-model-tools-covering-level="base"]'), '-43 cm');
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
      const bars = ['selectBox', 'rotate', 'rotateBack', 'fit', 'panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut'].map((id) => D.require('ui/view-bar').TOOLS.find((x) => x.id === id).icon);
      assert.ok(Object.values(tools.ICONS).every((n) => D.assets.info(`lucide/icons/${n}.svg`) || D.require('ui/icons').own.includes(n)) && Object.values(tools.ICONS).every((n) => !bars.includes(n)), 'no tool has the view bar\'s own symbol (P-612)');
      assert.equal(new Set(Object.values(tools.ICONS)).size, Object.keys(tools.ICONS).length, 'and each tool has its own (P-667)');
      const acts = Object.values(tools.ACTION_ICONS);
      assert.ok(acts.every((n) => D.assets.info(`lucide/icons/${n}.svg`) && !bars.includes(n) && !Object.values(tools.ICONS).includes(n)) && tools.ICONS.roof === 'house', 'nor do Element av valfri klass, Ändra de markerade and Faser share one, and the roof has a roof (P-701)');
      // Rum: one step per click, the number counting up; a room with a space already, and a room without a name, are refused.
      bar.use('space');
      assert.equal(hint(), t('model.edit.space.pick'));
      assert.equal(/** @type {any} */ (q('[data-model-tools-space="name"]')).value, t('model.edit.space.name.default'), 'Namn starts as Rum');
      set(q('[data-model-tools-space="number"]'), '101', 'input');
      set(q('[data-model-tools-space="name"]'), 'Sovrum', 'input');
      set(q('[data-model-tools-space="height"]'), '2500 mm');
      bar.tool.click(33, 31, {});
      assert.deepEqual(last().slice(0, 2), ['create_spaces', { storey: 'Plan 1', rooms: [{ at: [3.3, 3.1], index: null, name: 'Sovrum', long_name: null, number: '101', room_type: null }], height: 2.5 }], 'a space at the click: ' + JSON.stringify(last()[1]));
      assert.equal(/** @type {any} */ (q('[data-model-tools-space="number"]')).value, '102', 'the number counts up');
      set(q('[data-model-tools-space="height"]'), '');
      bar.tool.click(63, 31, {});
      assert.deepEqual([last()[1].rooms[0].number, last()[1].height], ['102', null], 'the next room numbered 102, up to the next storey');
      // An outdoor area, such as a yard (P-696); indoors leaves the field out.
      set(q('[data-model-tools-space="external"]'), 'true'); bar.tool.click(63, 31, {});
      assert.equal(last()[1].rooms[0].external, true, 'an outdoor area'); assert.ok(last()[2].ok !== false, JSON.stringify(last()[2]));
      set(q('[data-model-tools-space="external"]'), 'false'); bar.tool.click(63, 31, {});
      assert.ok(!('external' in last()[1].rooms[0]), 'indoors again');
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
      // A ready size (P-77) hides the fields of own sizes and gives the whole profile.
      set(q('[data-ready-sizes="series"]'), 'HEA');
      assert.ok(q('[data-ready-sizes="size"]') && !q('[data-model-tools-beam="profile"]'), 'the size instead of the sizes');
      set(q('[data-ready-sizes="size"]'), '240');
      bar.tool.click(0, -140, {}); bar.tool.click(40, -140, {});
      assert.deepEqual(last()[1].shape, shape({ profile: 'i', x: 0.24, y: 0.23, wall: 0.0075, flange: 0.012, fillet: 0.021, section: 'HEA 240', depth: 4, along: 'x' }), 'a beam of HEA 240: ' + JSON.stringify(last()[1].shape));
      set(q('[data-ready-sizes="series"]'), '');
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
      assert.equal(/** @type {any} */ (q('[data-model-tools-column="x"]')).value, D.require('ui/i18n').formatNumber(0.045, { maximumFractionDigits: 3 }), 'a stud\'s section to start from');
      bar.tool.click(200, 100, {});
      assert.deepEqual(last().slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcMember', predefined_type: 'STUD', type: null, name: null, at: [20, 10], z: 0, rotation: 30, shape: shape({ x: 0.045, y: 0.095, depth: 2.7, along: 'z' }) }], 'a standing stud: ' + JSON.stringify(last()[1]));
      // The write tools took every step as it was given.
      assert.deepEqual(steps.filter((x) => x[2].error).map((x) => [x[0], x[2].error]), [], 'no step refused');
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_spaces', 'create_spaces', 'create_spaces', 'create_spaces', 'create_element', 'create_element', 'create_element', 'define_type', 'create_element', 'create_element', 'create_element', 'create_element', 'create_element', 'create_element']);
      assert.deepEqual([cs.ops[0].rooms[0].number, cs.ops[5].shape.section, cs.ops[6].shape.section, cs.ops[8].shape.profile, cs.ops[9].predefined_type, cs.ops[13].ifc_class, cs.ops[13].shape.along], ['101', 'TJI 230', 'HEA 240', 'type', 'STUD', 'IfcMember', 'z'], 'as the steps were given');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Rutnät places a system of bays with one click, draws one axis by axis with tags in sequence, refuses a direction without an axis, and changes a grid of the plan with one edit_grid (PLAN 27 d)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('grid');
    // A plan seen from above, a pixel a decimetre, with a grid named Rutnät already: its axes A and B along y and 1 along x, its
    // plane turned 90° in the storey's, so that a move along the storey's x is along the grid's −y.
    const grid = { id: 9, guid: '1GridGuid0000000000009', name: 'Rutnät', at: [0, 0], angle: Math.PI / 2,
      axes: [{ tag: 'A', dir: 'u', pts: [[0, 0], [0, 5]] }, { tag: 'B', dir: 'u', pts: [[6, 0], [6, 5]] }, { tag: '1', dir: 'v', pts: [[0, 0], [6, 0]] }] };
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null,
      gridsOf: () => [grid], gridAt: (x, y) => (Math.abs(x) <= 2 && y >= 0 && y <= 50 ? Object.assign({ tag: 'A' }, grid) : null), select() {}, setSketch(sk) { this.sketch = sk; }, setTool(tl) { this.tool = tl; } };
    const storeys = [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }, { name: 'Plan 2', elevation: 3, frame: { origin: [0, 0, 3], angle: 0 } }];
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => storeys, ops: () => cs.ops, add: (name, args) => { const out = writeTools.call(cs, name, args); steps.push([name, args, out]); return out; } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    const key = (k) => bar.tool.key(/** @type {any} */ ({ key: k, preventDefault() {} }));
    try {
      assert.ok(tools.GROUPS[0][1].includes('grid') && tools.ICONS.grid, 'Rutnät under Bygg, with an icon');
      // System: the bays and spacings given, A1 at the click, referenced on Plan 2 too; the name the next free one.
      bar.use('grid');
      assert.equal(hint(), t('model.edit.grid.origin'));
      assert.equal(/** @type {any} */ (q('[data-model-tools-grid-name]')).value, t('model.edit.grid.name.default') + ' 2', 'Rutnät is taken: Rutnät 2');
      set(q('[data-model-tools-grid-x_count]'), '2'); set(q('[data-model-tools-grid-x_spacing]'), '6');
      set(q('[data-model-tools-grid-y_count]'), '1'); set(q('[data-model-tools-grid-y_spacing]'), '5');
      const also = /** @type {any} */ (q('[data-model-tools-grid-also="Plan 2"]'));
      assert.ok(also && !q('[data-model-tools-grid-also="Plan 1"]'), 'the other storeys to reference it on, under Fler alternativ');
      also.checked = true; also.dispatchEvent(new Event('change'));
      bar.tool.move(10, 20, {});
      assert.equal(view.sketch.lines.length, 5, 'the system previewed at the pointer: A, B, C and 1, 2');
      bar.tool.click(10, 20, {});
      assert.deepEqual(last().slice(0, 2), ['create_grid', { name: 'Rutnät 2', container: 'Plan 1', storeys: ['Plan 2'], rectangular: { x_spacing: 6, x_count: 2, y_spacing: 5, y_count: 1 }, u_axes: null, v_axes: null, origin: [1, 2], rotation: 0 }], 'one create_grid: ' + JSON.stringify(last()[1]));
      assert.equal(/** @type {any} */ (q('[data-model-tools-grid-name]')).value, t('model.edit.grid.name.default') + ' 3', 'the next grid gets the next name');
      // Axel för axel: two clicks an axis, its direction by its angle and its tag next in sequence; editable before it is written.
      set(q('[data-model-tools-grid-way]'), 'axes');
      set(q('[data-model-tools-grid-where]'), 'building');
      set(q('[data-model-tools-grid-where]'), 'storey');
      assert.equal(hint(), t('model.edit.grid.axis.start'));
      bar.tool.click(0, 0, {}); assert.equal(hint(), t('model.edit.grid.axis.end'));
      bar.tool.click(0, 50, {}); bar.tool.click(60, 0, {}); bar.tool.click(60, 50, {});
      assert.deepEqual(bar.state.gridDraw.axes.map((a) => [a.name, a.dir]), [['A', 'u'], ['B', 'u']], 'along y: U axes A and B');
      key('Enter');
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.grid.needboth'), 'no V axis yet: refused');
      assert.equal(last()[0], 'create_grid', 'no new step');
      const before = steps.length;
      bar.tool.click(-10, 0, {}); bar.tool.click(70, 0, {});
      set(q('[data-model-tools-grid-dir]'), 'v');
      bar.tool.click(-10, 50, {}); bar.tool.click(-10, 60, {});
      assert.deepEqual(bar.state.gridDraw.axes.map((a) => [a.name, a.dir]), [['A', 'u'], ['B', 'u'], ['1', 'v'], ['2', 'v']], 'along x a V axis 1, and V chosen gives 2 whatever its angle');
      const row2 = q('[data-model-tools-grid-row="2"]');
      set(row2.querySelector('[data-model-tools-grid-tag]'), 'X', 'input');
      /** @type {any} */ (row2.querySelector('[data-model-tools-grid-remove]')).click();
      const tagB = q('[data-model-tools-grid-row="B"] [data-model-tools-grid-tag]');
      set(tagB, 'C', 'input');
      assert.equal(steps.length, before, 'nothing written while drawing');
      /** @type {any} */ (q('[data-model-tools-grid-make]')).click();
      assert.deepEqual(last().slice(0, 2), ['create_grid', { name: 'Rutnät 3', container: 'Plan 1', storeys: ['Plan 2'], rectangular: null,
        u_axes: [{ tag: 'A', start: [0, 0], end: [0, 5] }, { tag: 'C', start: [6, 0], end: [6, 5] }], v_axes: [{ tag: '1', start: [0, 0], end: [6, 0] }], origin: null, rotation: null }], 'one create_grid of the axes, axis 1 snapped onto the ends of A and B: ' + JSON.stringify(last()[1]));
      assert.equal(bar.state.gridDraw.axes.length, 0, 'the axes went in');
      // Ändra ett rutnät: a click on a grid line takes the grid; its axes moved, removed, renamed and one added become one edit_grid.
      set(q('[data-model-tools-grid-way]'), 'edit');
      assert.equal(hint(), t('model.edit.grid.edit.pick'));
      bar.tool.click(40, 30, {});
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.grid.edit.none'), 'no grid line there');
      bar.tool.click(0, 30, {});
      assert.equal(q('[data-model-tools-grid-editing]').getAttribute('data-model-tools-grid-editing'), 'Rutnät', 'the grid taken');
      assert.equal(bar.el.querySelectorAll('[data-model-tools-grid-row]').length, 3, 'its axes listed');
      /** @type {any} */ (q('[data-model-tools-grid-apply]')).click();
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.grid.edit.nochange'), 'nothing changed yet');
      set(q('[data-model-tools-grid-dx="A"]'), '1');
      /** @type {any} */ (q('[data-model-tools-grid-remove="B"]')).click();
      assert.ok(q('[data-model-tools-grid-row="B"][data-model-tools-grid-removed]'), 'B marked to go');
      set(q('[data-model-tools-grid-row="A"] [data-model-tools-grid-tag]'), 'A1', 'input');
      // Three metres off the grid's lines, so that nothing snaps the new axis onto them.
      bar.tool.click(30, 0, {}); bar.tool.click(30, 50, {});
      assert.deepEqual(bar.state.gridEdit.rows.filter((r) => r.added).map((r) => [r.name, r.dir]), [['2', 'v']], 'along the grid\'s x (the storey\'s y): a V axis, the next free tag');
      /** @type {any} */ (q('[data-model-tools-grid-apply]')).click();
      assert.deepEqual(last().slice(0, 2), ['edit_grid', { grid: grid.guid, changes: [{ tag: 'A', move: [0, -1] }, { remove: 'B' }, { tag: 'A', rename: 'A1' }, { add: 'v', tag: '2', start: [0, -3], end: [5, -3] }], extend: true }], 'one edit_grid in the grid\'s plane: ' + JSON.stringify(last()[1]));
      assert.equal(bar.state.gridEdit, null, 'the grid let go');
      assert.deepEqual(steps.filter((x) => x[2].error).map((x) => [x[0], x[2].error]), [], 'no step refused');
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_grid', 'create_grid', 'edit_grid']);
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Ändra ett rutnät drags an axis in plan at right angles to itself, Esc puts it back, and a press let go is a click (P-69); a grid chosen in Struktur opens there (P-513)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const drags = D.require('ui/bearbeta/grid-drag');
    const slant = { pts: [[0, 0], [3, 4]], dx: 0, dy: 0 };
    assert.deepEqual(drags.moveOf(slant, [0, 0], [3, 4]), [0, 0], 'along the axis: no move');
    assert.deepEqual(drags.moveOf(slant, [0, 0], [-4, 3], [1, 0]), [-3, 3], 'across it: all of it, on the move it had');
    assert.deepEqual(drags.moveOf({ pts: [[4, 0], [0, 4]], arc: { radius: 4 } }, [4, 0], [5, 1]), [1, 1], 'a circle with the pointer');
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('griddrag');
    // A plan seen from above, a pixel a decimetre: A along y, 1 along x.
    const grid = { id: 9, guid: '1GridGuid0000000000009', name: 'Rutnät', at: [0, 0], angle: 0, axes: [{ tag: 'A', dir: 'u', pts: [[0, 0], [0, 50]] }, { tag: '1', dir: 'v', pts: [[0, 0], [60, 0]] }] };
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null,
      gridsOf: () => [grid], gridAt: (x, y) => (Math.abs(x) <= 2 && y >= 0 && y <= 500 ? Object.assign({ tag: 'A' }, grid) : null), select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const key = (k) => bar.tool.key(/** @type {any} */ ({ key: k, preventDefault() {} }));
    try {
      bar.use('grid');
      const way = /** @type {any} */ (bar.el.querySelector('[data-model-tools-grid-way]'));
      way.value = 'edit'; way.dispatchEvent(new Event('change'));
      assert.equal(bar.tool.press(300, 300), false, 'no axis there: the map pans');
      assert.equal(bar.tool.press(0, 300), true, 'an axis pressed takes its grid');
      bar.tool.move(20, 320, {});
      assert.deepEqual([bar.state.gridEdit.rows[0].dx, bar.state.gridEdit.rows[0].dy], [2, 0], 'at right angles to the axis');
      assert.equal(/** @type {any} */ (bar.el.querySelector('[data-model-tools-grid-dx="A"]')).value, '2', 'the field follows while it is dragged');
      bar.tool.release(20, 320, {}, true);
      assert.equal(/** @type {any} */ (bar.el.querySelector('[data-model-tools-grid-dx="A"]')).value, '2', 'the field says the same');
      assert.equal(bar.tool.press(20, 300), true, 'pressed again where it now is');
      bar.tool.move(50, 300, {}); key('Escape');
      assert.equal(bar.state.gridEdit.rows[0].dx, 2, 'Esc: back where the drag took it');
      bar.tool.release(50, 300, {}, true);
      assert.equal(bar.state.gridEdit.rows[0].dx, 2);
      assert.equal(bar.tool.press(20, 300), true); bar.tool.release(20, 300, {}, false);
      assert.ok(bar.state.base, 'let go where it was: the click starts a new axis'); key('Escape');
      /** @type {any} */ (bar.el.querySelector('[data-model-tools-grid-apply]')).click();
      assert.deepEqual(cs.ops.map((op) => [op.tool, op.changes]), [['edit_grid', [{ tag: 'A', move: [2, 0] }]]]);
      assert.equal(bar.editGrid(9, ''), true);
      assert.equal(bar.state.gridEdit.grid.id, 9, 'the grid taken by its id');
      assert.equal(bar.editGrid(10, ''), false); assert.equal(bar.state.gridEdit, null, 'a grid the storey has not: a click is awaited');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: Rutnät Radiellt places circles and lines about one click, and Ändra ett rutnät lists a radial grid\'s circles and adds one through a click (catalogue 1.43.0)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const planSnap = D.require('viz/plan-snap');
    const { t, i18n } = D.require('ui/base');
    const cs = writeTools.create('radial');
    // A plan seen from above, a pixel a decimetre, with a radial grid Rund already: circles A of 4 m and B of 8 m about (0, 0) and
    // line 1 along x; a click within 0.2 m of circle A takes it.
    const ring = (tag, r) => ({ tag, dir: 'u', pts: planSnap.arcPoints([0, 0], r, null, null), arc: { center: [0, 0], own: [0, 0], radius: r, start_angle: null, end_angle: null } });
    const grid = { id: 9, guid: '1GridGuid00000000000Rnd', name: 'Rund', at: [0, 0], angle: 0, axes: [ring('A', 4), ring('B', 8), { tag: '1', dir: 'v', pts: [[0, 0], [8, 0]] }] };
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null,
      gridsOf: () => [grid], gridAt: (x, y) => (Math.abs(Math.hypot(x / 10, y / 10) - 4) <= 0.2 ? Object.assign({ tag: 'A' }, grid) : null), select() {}, setSketch(sk) { this.sketch = sk; }, setTool(tl) { this.tool = tl; } };
    const storeys = [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }];
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => storeys, ops: () => cs.ops, add: (name, args) => { const out = writeTools.call(cs, name, args); steps.push([name, args, out]); return out; } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    const error = () => q('[data-model-tools-error]').textContent;
    try {
      bar.use('grid');
      set(q('[data-model-tools-grid-way]'), 'radial');
      assert.equal(hint(), t('model.edit.grid.centre'), 'Radiellt: click its centre');
      set(q('[data-model-tools-grid-r_count]'), '2'); set(q('[data-model-tools-grid-r_spacing]'), '5');
      set(q('[data-model-tools-grid-a_count]'), '4'); set(q('[data-model-tools-grid-a_step]'), '30');
      set(q('[data-model-tools-grid-arc_start]'), '0');
      bar.tool.click(10, 20, {});
      assert.equal(error(), t('model.edit.grid.radial.both'), 'an arc\'s start without its end: refused');
      assert.equal(steps.length, 0, 'no step');
      set(q('[data-model-tools-grid-arc_end]'), '80');
      bar.tool.click(10, 20, {});
      assert.equal(error(), t('model.edit.grid.radial.outside'), 'the line at 90° outside an arc to 80°: refused');
      set(q('[data-model-tools-grid-arc_end]'), '90');
      set(q('[data-model-tools-grid-inner]'), '1');
      bar.tool.move(10, 20, {});
      assert.equal(view.sketch.lines.length, 6, 'the grid previewed at the pointer: two arcs and four lines');
      bar.tool.click(10, 20, {});
      assert.deepEqual(last().slice(0, 2), ['create_grid', { name: 'Rutnät', container: 'Plan 1', storeys: null, rectangular: null,
        radial: { center: null, radii: [5, 10], angles: [0, 30, 60, 90], start_angle: 0, end_angle: 90, inner: 1, outer: null }, u_axes: null, v_axes: null, origin: [1, 2], rotation: 0 }], 'one create_grid about the click: ' + JSON.stringify(last()[1]));
      assert.deepEqual(last()[2].error, undefined, 'the write tools take it');
      assert.deepEqual(cs.ops[0].radial, last()[1].radial, 'the step keeps its radial form');
      // Full circles: start and end left empty.
      set(q('[data-model-tools-grid-arc_start]'), ''); set(q('[data-model-tools-grid-arc_end]'), ''); set(q('[data-model-tools-grid-inner]'), '');
      set(q('[data-model-tools-grid-a_count]'), '12');
      bar.tool.click(-30, 0, {});
      assert.deepEqual([last()[1].name, last()[1].radial.start_angle, last()[1].radial.end_angle, last()[1].radial.angles.length, last()[1].radial.angles[11], last()[1].origin], ['Rutnät 2', null, null, 12, 330, [-3, 0]], 'whole circles, twelve lines round the turn');
      set(q('[data-model-tools-grid-a_step]'), '45');
      bar.tool.click(-30, 0, {});
      assert.equal(error(), t('model.edit.grid.radial.turn'), 'twelve lines 45° apart go past a full turn: refused');
      // Ändra ett rutnät: the radial grid's circles listed with their radii; Riktning Cirkel adds a circle through the click.
      set(q('[data-model-tools-grid-way]'), 'edit');
      bar.tool.click(40, 1, {});
      assert.equal(q('[data-model-tools-grid-editing]').getAttribute('data-model-tools-grid-editing'), 'Rund', 'the grid taken by its circle');
      assert.equal(q('[data-model-tools-grid-row="A"] [data-model-tools-grid-tag]').getAttribute('label'), t('model.edit.grid.axis.arc', { dir: 'U', r: i18n.formatNumber(4) }), 'a circle shown with its radius');
      assert.deepEqual(/** @type {any} */ (q('[data-model-tools-grid-dir]')).options.map((o) => o.value), ['auto', 'u', 'v', 'arc'], 'Riktning offers Cirkel on a grid with circles');
      set(q('[data-model-tools-grid-dir]'), 'arc');
      assert.equal(hint(), t('model.edit.grid.edit.arc'));
      bar.tool.click(0, 60, {});
      const added = bar.state.gridEdit.rows.filter((r) => r.added);
      assert.deepEqual(added.map((r) => [r.name, r.dir, r.arc.radius]), [['C', 'u', 6]], 'a U axis C, a circle through the click 6 m from the centre');
      set(q('[data-model-tools-grid-radius="C"]'), '6.5');
      set(q('[data-model-tools-grid-dx="A"]'), '1');
      /** @type {any} */ (q('[data-model-tools-grid-remove="B"]')).click();
      /** @type {any} */ (q('[data-model-tools-grid-apply]')).click();
      assert.deepEqual(last().slice(0, 2), ['edit_grid', { grid: grid.guid, changes: [{ tag: 'A', move: [1, 0] }, { remove: 'B' }, { add: 'u', tag: 'C', arc: { center: [0, 0], radius: 6.5, start_angle: null, end_angle: null } }], extend: true }], 'one edit_grid: ' + JSON.stringify(last()[1]));
      assert.deepEqual(steps.filter((x) => x[2].error).map((x) => [x[0], x[2].error]), [], 'no step refused');
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_grid', 'create_grid', 'edit_grid']);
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
      assert.ok(!q('[data-model-tools-roof="lower"]'), 'nor a lower face');
      // A broken roof (P-248): the steep lower face, where it breaks and, with gables, its ridge; a hipped mansard has no ridge to choose.
      set(q('[data-model-tools-roof="shape"]'), 'gambrel');
      set(q('[data-model-tools-roof="pitch"]'), '20'); set(q('[data-model-tools-roof="lower"]'), '70'); set(q('[data-model-tools-roof="break"]'), '1'); set(q('[data-model-tools-roof="ridge"]'), 'y');
      clicks([400, 100], [460, 100], [460, 140], [400, 140], [400, 100]);
      assert.deepEqual([last()[1].shape, last()[1].pitch, last()[1].lower_pitch, last()[1].break, last()[1].ridge, last()[1].direction], ['gambrel', 20, 70, 1, 'y', null]);
      set(q('[data-model-tools-roof="shape"]'), 'mansard'); set(q('[data-model-tools-roof="break"]'), '');
      assert.ok(!q('[data-model-tools-roof="ridge"]'));
      clicks([500, 100], [560, 100], [560, 140], [500, 140], [500, 100]);
      assert.deepEqual([last()[1].shape, last()[1].break, last()[1].ridge], ['mansard', null, null]);
      assert.deepEqual([cs.ops[cs.ops.length - 1].shape, cs.ops[cs.ops.length - 1].lower_pitch], ['mansard', 70], 'the write tools take it');
      // Trappa: straight from the first click to the second, the risers found by the core, with handrails on both sides.
      bar.use('stair');
      assert.equal(hint(), t('model.edit.stair.first'));
      assert.ok(!q('[data-model-tools-stair="railheight"]'), 'no railing, no height for it');
      set(q('[data-model-tools-stair="rail"]'), 'both');
      set(q('[data-model-tools-stair="max"]'), '0.17');
      // No storey above says how high it goes: it is asked for, and nothing is made.
      const none = cs.ops.length; clicks([0, 200], [0, 245]); assert.deepEqual([cs.ops.length, q('[data-model-tools-error]').textContent], [none, t('model.edit.stair.nostorey')]);
      bar.tool.key({ key: 'Escape', preventDefault() {} }); if (bar.state.tool !== 'stair') bar.use('stair');
      clicks([0, 200], [0, 245]); assert.ok(q('[data-model-tools-error]')); set(q('[data-model-tools-stair="rise"]'), '2.7'); assert.ok(!q('[data-model-tools-error]') || !q('[data-model-tools-error]').textContent, 'the height written, the word on it goes (G358)');
      bar.tool.key({ key: 'Escape', preventDefault() {} }); if (bar.state.tool !== 'stair') bar.use('stair');
      clicks([0, 200]);
      assert.equal(hint(), t('model.edit.stair.second'));
      const before = cs.ops.length;
      clicks([0, 245]);
      const made = steps.slice(-2);
      assert.deepEqual(made[0].slice(0, 2), ['create_element', { storey: 'Plan 1', ifc_class: 'IfcStair', predefined_type: null, type: null, name: null, at: [0, 20], z: 0, rotation: null, shape: null,
        stair: { risers: null, riser_height: null, tread_length: null, width: 1, thickness: null, landing: null, turn: null, first: null, angle: null, rise: 2.7, max_riser: 0.17, end: [0, 24.5] }, part_of: null, host: null }], 'a straight stair: ' + JSON.stringify(made[0][1]));
      assert.deepEqual([made[1][0], made[1][1].ifc_class, made[1][1].part_of, made[1][1].railing], ['create_element', 'IfcRailing', made[0][2].ref, { path: null, height: 0.9, rail: 0.04, spacing: null, panel: null, sides: 'both', inset: 0.05 }], 'its handrails along it: ' + JSON.stringify(made[1][1]));
      assert.deepEqual(cs.ops.slice(before).map((op) => [op.ifc_class, op.stair ? op.stair.end : null, op.railing ? op.railing.sides : null]), [['IfcStair', [0, 24.5], null], ['IfcRailing', null, 'both']], 'the write tools took both');
      // Ångra steg takes the railing back with the stair.
      /** @type {any} */ (q('[data-model-tools-undo]')).click();
      assert.equal(cs.ops.length, before, 'the stair and its railing went together');
      // Its left side drawn along a wall: the stair stands to the right of it, half its width in.
      set(q('[data-model-tools-stair="rail"]'), 'none'); set(q('[data-model-tools-stair="line"]'), 'left'); clicks([0, 200], [0, 245]);
      assert.deepEqual([last()[1].at, last()[1].stair.end], [[0.5, 20], [0.5, 24.5]], 'the middle beside the line'); set(q('[data-model-tools-stair="line"]'), 'centre');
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
      assert.equal(/** @type {any} */ (ed.el.querySelector('[data-element-edit-field="thickness"]')).value, '0,2', 'as get_parameters read them');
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
      // A thickness that the type's layers fix is said to be so at the field, and is no step that Förhandsvisa refuses afterwards (P-2385).
      const free = ifcOps.editInfoOf; ifcOps.editInfoOf = async (d, id) => Object.assign(await free(d, id), { layered: { thickness: 0.2, type: 'YV-01', typed: true } });
      const typed = await settled(open()); ifcOps.editInfoOf = free; const thick = /** @type {any} */ (typed.el.querySelector('[data-element-edit-field="thickness"]'));
      assert.equal(thick.getAttribute('help'), t('element.edit.thickness.type', { name: 'YV-01' }), 'where it comes from, before anything is typed');
      thick.value = '0,4'; thick.dispatchEvent(new Event('input')); assert.equal(thick.error, t('element.edit.thickness.not'));
      assert.equal(await typed.apply(), 0); assert.equal(typed.state.error, t('element.edit.thickness.type', { name: 'YV-01' })); assert.equal(panel.state.changeset.ops.length, 4, 'no step that cannot be done');
      // A step the write tools refuse takes back those before it: the change set is as it was.
      const ed2 = await settled(open());
      ed2.state.values.name = 'Ny'; ed2.state.pset = '*own'; ed2.state.ownPset = 'Pset_'; ed2.state.ownProp = 'Ljud'; ed2.state.value = '40';
      assert.equal(await ed2.apply(), 0, 'refused');
      assert.equal(panel.state.changeset.ops.length, 4, 'the rename before it is taken back');
      assert.ok(ed2.el.querySelector('[data-element-edit-buttons] [data-element-edit-error]'), 'and the refusal is shown, beside the button (G488)');
      // A part that has its form of its own: what it belongs to has the measures, and is a press away (G482).
      const readsWall = ifcOps.editInfoOf; let opened = 0; ifcOps.editInfoOf = async (_datasetId, id) => ({ parameters: { id, kind: 'element', name: 'Lopp 1', note: 'a tapered body' }, types: [], templates: [], description: null, tag: null, taggable: true });
      const part = async (whole) => { const e = await settled(edit.create({ datasetId: own.id, element: { id: wallId, typ: 'IfcStairFlight', namn: 'Lopp 1' }, add: (name, args) => panel.add(name, args), onDone: () => {}, whole })); return e.el; };
      try {
        const flight = await part(async () => ({ cls: 'IfcStair', open: () => { opened++; } })); assert.equal(flight.querySelector('[data-element-edit-note]').textContent, t('element.edit.note.whole', { whole: t('element.edit.whole.stair') }));
        const go = flight.querySelector('[data-element-edit-whole]'); (go.querySelector('button') || go).click(); assert.equal(opened, 1, 'the stair opened');
        const alone = await part(async () => null); assert.ok(!alone.querySelector('[data-element-edit-whole]') && alone.querySelector('[data-element-edit-note]').textContent === t('element.edit.note.fixed', { cls: 'IfcStairFlight' }), 'a part of nothing');
      } finally { ifcOps.editInfoOf = readsWall; }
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
      await until(() => to.options.length > 1, 'the class\'s own name');
      assert.ok(to.options[1].label.startsWith('IfcMember'), 'with its word: ' + to.options[1].label);
      await until(() => to.options.length > 2, 'the hits');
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
      assert.equal(JSON.stringify(last()), JSON.stringify({ tool: 'change_class', ids: [GUID], ifc_class: 'IfcMember', predefined_type: 'USERDEFINED', object_type: 'Stag', app: { by: 'hand' } }), 'by GlobalId, without detach');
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
      assert.equal(JSON.stringify(last()), JSON.stringify({ tool: 'change_class', ids: [GUID], ifc_class: 'IfcMember', predefined_type: null, detach: true, app: { by: 'hand' } }), 'detach, no predefined type');
      // Its type's only element: the type follows unless the element is taken off it, which leaves the type as it is (G311).
      typed = { id: 501, name: 'YV1', ifc_class: 'IfcWallType', occurrences: 1 };
      const sole = await open(); const q3 = /** @type {any} */ (sole.el.querySelector('[data-element-edit-ifcclass-search]')); q3.value = 'member'; q3.dispatchEvent(new Event('input'));
      const to3 = /** @type {any} */ (sole.el.querySelector('[data-element-edit-ifcclass-to]')); await until(() => to3.options.length > 1, 'the hits'); choose(to3, 'IfcMember');
      const alone = /** @type {any} */ (sole.el.querySelector('[data-element-edit-detach]')); assert.ok(alone && !alone.hasAttribute('disabled') && sole.el.textContent.includes(t('element.edit.ifcclass.sole', { name: 'YV1' })), 'and it is said');
      alone.checked = true; alone.dispatchEvent(new Event('change')); await until(() => sole.state.reclass.values, 'the values');
      assert.equal(await sole.apply(), 1); assert.equal(last().detach, true, 'the only element taken off');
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
    const real = ifcOps.templatesOf;
    const common = (name) => ({ name, properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER'] }] });
    const risk = { name: 'Pset_Risk', properties: [{ name: 'RiskType', kind: 'enum', values: ['ASBESTOSEFFECTS', 'LEADEFFECTS', 'FALL'] }, { name: 'NatureOfRisk', kind: 'text' }] };
    const TEMPLATES = { 1: [common('Pset_WallCommon'), risk], 3: [common('Pset_SlabCommon')], 4: [] };
    const asked = [];
    ifcOps.templatesOf = async (_id, ids) => { asked.push(ids); return ids.map((el) => JSON.parse(JSON.stringify(TEMPLATES[el]))); };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const elements = [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcWall' }, { id: 3, typ: 'IfcSlab' }, { id: 4, typ: 'IfcBuildingElementProxy' }];
    const settled = (b) => new Promise((resolve) => { const tick = () => (b.state.loading ? setTimeout(tick, 20) : resolve(b)); tick(); });
    let done = -1;
    const open = () => settled(batch.create({ datasetId: own.id, elements, add: (name, args) => panel.add(name, args), onDone: (n) => { done = n; } }));
    const ops = () => panel.state.changeset.ops;
    try {
      const a = await open();
      assert.deepEqual(asked, [[1, 3, 4]], 'one element per class, in one reading');
      assert.ok(a.el.querySelector('[data-model-batch-status]') && a.el.querySelector('[data-model-batch-hazard]'), 'status, and the substance since a class has Pset_Risk');
      const all7 = { name: 'Pset_WallCommon', properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', 'OTHER', 'NOTKNOWN', 'UNSET'] }] };
      assert.deepEqual(batch.stepsFor([{ id: 7, typ: 'IfcWall' }, { id: 8, typ: 'IfcSpace' }], { IfcWall: [all7], IfcSpace: [] }, { status: 'NOTKNOWN' }),
        { steps: [{ tool: 'set_status', args: { ids: [7], status: 'NOTKNOWN' } }], noStatus: 1, noHazard: 0 }, 'any of IFC\'s seven statuses, where the class has it');
      assert.equal(await a.apply(), 0, 'nothing chosen');
      assert.equal(a.state.error, t(D.require('ai/write-tools').has('compute_quantities') ? 'model.batch.err.none.quantities' : 'model.batch.err.none'));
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
    } finally { ifcOps.templatesOf = real; panel.destroy(); }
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
      // Approved: the steps are gone from Ändringar and the phase is the model's, named by its GlobalId (G326).
      FACTS.phases.push(Object.assign({}, FACTS.phases[0], { id: '3Phase0000000000000002', name: 'Nybyggnad', elements: [] })); cs.ops.length = 0;
      panel.sync(); assert.ok(!q('[data-model-phase="new-1"]') && !q('[data-model-phases-note]'), 'no phase that waits, and nothing said of it');
      await panel.refresh(); assert.equal(q('[data-model-phase="3Phase0000000000000002"]').getAttribute('data-model-phase-pending'), 'false');
      // The first phase of a model without a schedule names the schedule in the person's language (G331).
      FACTS.schedules.length = 0; FACTS.phases.length = 0; await panel.refresh(); set(q('[data-model-phases-field="name"]'), 'Etapp 1'); assert.equal(await panel.make(), true);
      assert.equal(cs.ops[0].schedule, t('model.phases.title'));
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
      assert.equal(/** @type {any} */ (a.el.querySelector('[data-element-edit-fill="lining_depth"]')).value, '0,05', 'the lining as the type has it');
      assert.equal(a.el.querySelector('[data-element-edit-fill-type]').textContent, t('element.edit.fill.doors', { name: 'D1', n: 2 }), 'said to change the type and its doors');
      a.state.fillValues.frame_depth = 'djup';
      assert.equal(await a.apply(), 0, 'a word is not a depth');
      assert.equal(a.state.error, t('element.edit.err.number', { field: t('element.edit.fill.frame_depth') }));
      a.state.fillValues.frame_depth = '0.035';
      // What the step refuses is said in the app's words (P-3041).
      a.state.fillValues.leaf_gap = '0,2';
      assert.equal(await a.apply(), 0); assert.equal(a.state.error, t('core.err.leafgap', { most: said('0.1') }));
      a.state.fillValues.leaf_gap = '';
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
      assert.equal(done.description, t('ai.change.edit_fill_type', { type: '501', changes: ['DOUBLE_PANEL_VERTICAL', t('ai.change.edit_fill_type.lining_thickness', { value: said('0.06') })].join(', ') }));
      // A door made from a wall and then made a type (K2 through the interface) has no lining: its 0 stands and does not stop
      // another change, such as Status.
      info.fill = Object.assign({}, info.fill, { lining_depth: 0, lining_thickness: 0, frame_depth: 0 });
      const z = await open();
      assert.equal(/** @type {any} */ (z.el.querySelector('[data-element-edit-fill="lining_depth"]')).value, '0', 'the type\'s 0 shown');
      z.state.value = ''; z.state.values.name = 'Dörr 1 b';
      const before = panel.state.changeset.ops.length;
      assert.ok(await z.apply() >= 1, 'the change goes in: ' + z.state.error);
      assert.ok(!panel.state.changeset.ops.slice(before).some((o) => o.tool === 'edit_fill_type'), 'the 0 is no change of the type');
      // A property on the type (Gäller: Typen D1), as the course gives DT01 its FireRating (059).
      info.templates = [{ name: 'Pset_DoorCommon', properties: [{ name: 'FireRating', kind: 'text' }] }];
      const p = await open();
      assert.ok(!p.el.querySelector('[data-element-edit-props-on]'), 'no choice before a set is chosen');
      p.state.pset = 'Pset_DoorCommon'; p.state.prop = 'FireRating'; p.state.value = '2'; p.state.propsOn = 'type';
      const n0 = panel.state.changeset.ops.length;
      assert.ok(await p.apply() >= 1, p.state.error);
      const sets = panel.state.changeset.ops.slice(n0).filter((o) => o.tool === 'set_properties');
      assert.deepEqual(sets.map((o) => [o.ids, o.pset]), [[[501], 'Pset_DoorCommon']], 'on the type D1');
      info.templates = [];
      // An element without a door or window type has no Karm och bågar.
      info.fill = null;
      const b = await open();
      assert.ok(!b.el.querySelector('[data-element-edit-fill]'), 'none without a door or window type');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra in the inspector: Egenskaper and Mängder by buildingSMART\'s templates, on the element or the type as the TemplateType says, with definitions, overrides, saknas and Ta bort (B-194)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const writeTools = D.require('ai/write-tools');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    // Python is stubbed: a wall of the type YV1 (three walls) with IFC4's kinds of template, its own sets and its type's.
    const real = ifcOps.editInfoOf;
    const info = { parameters: { id: 61, kind: 'wall', name: 'V1', thickness: 0.2, height: 2.7, type: 'YV1' }, types: [], storeys: [], storey: null, material: null, classes: [], systems: [],
      typed: { id: 501, name: 'YV1', ifc_class: 'IfcWallType', occurrences: 3 },
      templates: [
        { name: 'Pset_WallCommon', template_type: 'PSET_TYPEDRIVENOVERRIDE', targets: ['element', 'type'], properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'EXISTING'] },
          { name: 'FireRating', kind: 'text', description: 'Brandklass.' }, { name: 'AcousticRating', kind: 'text', description: 'Ljudklass.' },
          { name: 'ThermalTransmittance', kind: 'number', measure: 'IfcThermalTransmittanceMeasure', unit: 'W/(m²·K)', description: 'U-värde.' }] },
        { name: 'Pset_ManufacturerOccurrence', template_type: 'PSET_OCCURRENCEDRIVEN', targets: ['element'], properties: [{ name: 'SerialNumber', kind: 'text' }] },
        { name: 'Pset_ManufacturerTypeInformation', template_type: 'PSET_TYPEDRIVENONLY', targets: ['type'], properties: [{ name: 'Manufacturer', kind: 'text' }] }],
      qtoTemplates: [
        { name: 'Qto_WallBaseQuantities', template_type: 'QTO_TYPEDRIVENOVERRIDE', targets: ['element', 'type'], qto: true, properties: [{ name: 'Length', kind: 'number', measure: 'Q_LENGTH', quantity: true, unit: 'm' },
          { name: 'NetSideArea', kind: 'number', measure: 'Q_AREA', quantity: true, unit: 'm²' }, { name: 'GrossWeight', kind: 'number', measure: 'Q_WEIGHT', quantity: true, unit: 'kg', description: 'Vikt.' }] },
        { name: 'Qto_BodyGeometryValidation', template_type: 'QTO_OCCURRENCEDRIVEN', targets: ['element'], qto: true, properties: [{ name: 'NetVolume', kind: 'number', measure: 'Q_VOLUME', quantity: true, unit: 'm³' }] }],
      computedQto: { set: 'Qto_WallBaseQuantities', quantities: ['Length', 'NetSideArea'] },
      sets: [
        { name: 'Pset_WallCommon', qto: false, on: 'element', shared: 1, properties: [{ name: 'FireRating', value: 'EI60', unit: null, simple: true }] },
        { name: 'Qto_WallBaseQuantities', qto: true, on: 'element', shared: 1, properties: [{ name: 'Length', value: 6.1, unit: 'm', simple: true }] },
        { name: 'SE-Prov-1_Akustik', qto: false, on: 'element', shared: 1, properties: [{ name: 'Ljudklass', value: 40, unit: null, simple: true }] },
        { name: 'Pset_WallCommon', qto: false, on: 'type', shared: 1, properties: [{ name: 'FireRating', value: 'EI30', unit: null, simple: true }, { name: 'AcousticRating', value: 'R40', unit: null, simple: true }] }] };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    const open = (add) => settled(edit.create({ datasetId: own.id, element: { id: 61, typ: 'IfcWall', namn: 'V1' }, add: add || ((name, args) => panel.add(name, args)), onDone: () => {} }));
    const realHas = writeTools.has;
    try {
      const a = await open();
      const q = (sel) => /** @type {any} */ (a.el.querySelector(sel));
      const pick = (sel, v) => { const f = q(sel); f.value = v; f.dispatchEvent(new Event('change')); };
      const kinds = Array.from(a.el.querySelectorAll('[data-element-edit-kind]')).map((x) => x.getAttribute('data-element-edit-kind'));
      assert.deepEqual(kinds, ['attributes', 'relations', 'properties', 'quantities'], 'Mängder after Egenskaper');
      // The sets of the templates that may go on the element or its type: the type's alone too, as the wall has a type.
      assert.deepEqual(q('[data-element-edit-pset]').options.map((o) => o.value), ['', 'Pset_WallCommon', 'Pset_ManufacturerOccurrence', 'Pset_ManufacturerTypeInformation', '*own']);
      pick('[data-element-edit-pset]', 'Pset_WallCommon');
      assert.deepEqual([a.state.propsOn, q('[data-element-edit-props-on]').value], ['type', 'type'], 'PSET_TYPEDRIVENOVERRIDE goes on the type unless the element is chosen');
      pick('[data-element-edit-pset]', 'Pset_ManufacturerTypeInformation');
      assert.ok(!q('[data-element-edit-props-on]') && q('[data-element-edit-on-only="type"]'), 'PSET_TYPEDRIVENONLY on the type only');
      pick('[data-element-edit-pset]', 'Pset_ManufacturerOccurrence');
      assert.ok(!q('[data-element-edit-props-on]') && q('[data-element-edit-on-only="element"]'), 'PSET_OCCURRENCEDRIVEN on the element only');
      // Mängder: the quantity sets, without the quantities the core computes itself, a value in its unit.
      assert.deepEqual(q('[data-element-edit-qto-set]').options.map((o) => o.value), ['', 'Qto_WallBaseQuantities', 'Qto_BodyGeometryValidation']);
      assert.equal(q('[data-element-edit-qto-computed]').textContent, t('element.edit.qto.computed', { set: 'Qto_WallBaseQuantities', list: 'Length, NetSideArea' }));
      pick('[data-element-edit-qto-set]', 'Qto_WallBaseQuantities');
      assert.deepEqual(q('[data-element-edit-qto-prop]').options.map((o) => o.value), ['', 'GrossWeight'], 'Length and NetSideArea are the core\'s');
      pick('[data-element-edit-qto-prop]', 'GrossWeight');
      assert.equal(q('[data-element-edit-qto-value]').getAttribute('label'), t('element.edit.value.unit', { unit: 'kg' }), 'the unit of the value');
      // The sets it has: the definition as the tip, the element's value over the type's, the template's properties it lacks.
      const box = (name, on) => q(`[data-element-edit-set="${name}"][data-element-edit-set-on="${on}"]`);
      const fire = box('Pset_WallCommon', 'element').querySelector('[data-element-edit-set-prop="FireRating"]');
      assert.equal(fire.querySelector('[data-tip]').getAttribute('data-tip'), 'Brandklass.', 'the definition');
      assert.equal(fire.querySelector('[data-element-edit-override]').textContent, t('element.edit.sets.overrides', { value: 'EI30' }));
      assert.equal(box('Pset_WallCommon', 'type').querySelector('[data-element-edit-override]').getAttribute('data-element-edit-override'), 'overridden');
      const lacking = (name, on) => Array.from(box(name, on).querySelectorAll('[data-element-edit-missing]')).map((x) => x.getAttribute('data-element-edit-missing'));
      assert.deepEqual(lacking('Pset_WallCommon', 'element'), ['AcousticRating', 'ThermalTransmittance'], 'saknas, without Status (its own field)');
      assert.deepEqual(lacking('Pset_WallCommon', 'type'), ['ThermalTransmittance']);
      assert.ok(box('Qto_WallBaseQuantities', 'element').querySelector('[data-element-edit-set-computed]') && !box('Qto_WallBaseQuantities', 'element').querySelector('[data-element-edit-set-remove]'), 'the computed set is not taken off');
      if (!writeTools.has('remove_properties')) assert.ok(!q('[data-element-edit-prop-drop]'), 'one property is not taken off while the core lacks remove_properties');
      // A property it lacks chosen into the row, on the element that has the set.
      /** @type {any} */ (box('Pset_WallCommon', 'element').querySelector('[data-element-edit-missing-fill="AcousticRating"]')).click();
      assert.deepEqual([a.state.pset, a.state.prop, a.state.propsOn], ['Pset_WallCommon', 'AcousticRating', 'element']);
      a.state.value = 'R45';
      a.state.qto.value = '-1';
      assert.equal(await a.apply(), 0, 'a quantity below zero');
      assert.equal(a.state.error, t('element.edit.err.quantity', { field: 'GrossWeight' }));
      a.state.qto.value = '120'; a.state.qto.on = 'type';
      // Ta bort: the type's Pset_WallCommon (so off its three walls) and the element's own set.
      /** @type {any} */ (box('Pset_WallCommon', 'type').querySelector('[data-element-edit-set-remove]')).click();
      assert.equal(box('Pset_WallCommon', 'type').getAttribute('data-element-edit-set-going'), 'true');
      /** @type {any} */ (box('SE-Prov-1_Akustik', 'element').querySelector('[data-element-edit-set-remove]')).click();
      const n0 = panel.state.changeset.ops.length;
      assert.equal(await a.apply(), 4, a.state.error);
      assert.deepEqual(panel.state.changeset.ops.slice(n0).map((o) => [o.tool, o.ids, o.psets || o.pset, o.properties || null, o.confirm || null]), [
        ['remove_psets', [61], ['SE-Prov-1_Akustik'], null, true], ['remove_psets', [501], ['Pset_WallCommon'], null, true],
        ['set_properties', [61], 'Pset_WallCommon', { AcousticRating: 'R45' }, null], ['set_properties', [501], 'Qto_WallBaseQuantities', { GrossWeight: 120 }, null]], 'the sets off first, then the values on the element and the type');
      assert.ok(writeTools.summary(panel.state.changeset).deletes >= 2, 'deletions the person confirms again before approval');
      // One property off a set, once the core's catalogue has remove_properties.
      writeTools.has = (name) => name === 'remove_properties' || realHas(name);
      const steps = [];
      const b = await open((name, args) => { steps.push([name, args]); return {}; });
      /** @type {any} */ (b.el.querySelector('[data-element-edit-set="Pset_WallCommon"][data-element-edit-set-on="type"] [data-element-edit-prop-drop="AcousticRating"]')).click();
      assert.ok(b.el.querySelector('[data-element-edit-prop-going]'), 'marked to go');
      assert.equal(await b.apply(), 1);
      assert.deepEqual(steps, [['remove_properties', { ids: [501], pset: 'Pset_WallCommon', properties: ['AcousticRating'], confirm: true }]]);
    } finally { writeTools.has = realHas; ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra: every kind of the templates (bounded, table, reference, list) in fields that fit, filled from the value now, and Material och profiler by name; set_properties in the write tools\' shape (PLAN 19 c, d)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const real = ifcOps.editInfoOf;
    // Python is stubbed: IFC 4.3's kinds of template property, a set with a range, a complex property, a predefined set, a
    // material with its set and a profile without, as _ifc_edit_file reads them (each property's value as set_properties takes it).
    const info = { parameters: { id: 61, kind: 'wall', name: 'V1', thickness: 0.2, height: 2.7 }, types: [], storeys: [], storey: null, classes: [], systems: [], typed: null, qtoTemplates: [], computedQto: null,
      material: { kind: 'layers', name: 'YV1', layers: [['Betong', 0.2]], from_type: false, type: null },
      templates: [
        { name: 'Pset_EnvironmentalCondition', template_type: 'PSET_OCCURRENCEDRIVEN', targets: ['element'], properties: [
          { name: 'ReferenceAirRelativeHumidity', kind: 'bounded', measure: 'IfcNormalisedRatioMeasure', unit: null, description: 'Fukt.' },
          { name: 'StorageTemperatureRange', kind: 'bounded', measure: 'IfcThermodynamicTemperatureMeasure', unit: 'K' }] },
        { name: 'Pset_ElementKinematics', targets: ['element'], properties: [{ name: 'LinearPath', kind: 'table', measure: 'IfcTimeMeasure', item: 'number', unit: 's', measure2: 'IfcLengthMeasure', item2: 'number', unit2: 'm' }] },
        { name: 'Pset_Condition', targets: ['element'], properties: [{ name: 'AssessmentMethod', kind: 'reference', measure: 'IfcDocumentReference' }, { name: 'Inspector', kind: 'reference', measure: 'IfcPerson' }] },
        { name: 'SE-Prov-1_Nycklar', own: true, targets: ['element'], properties: [{ name: 'KeyGroups', kind: 'list', item: 'text', measure: 'IfcLabel' }, { name: 'Grout', kind: 'reference', measure: 'IfcMaterialDefinition' }] }],
      sets: [
        { name: 'Pset_EnvironmentalCondition', qto: false, on: 'element', shared: 1, properties: [{ name: 'ReferenceAirRelativeHumidity', value: '0.3–0.6 (0.45)', unit: null, simple: false, kind: 'bounded', raw: { lower: 0.3, upper: 0.6, set_point: 0.45 } }] },
        { name: 'Karm', qto: false, on: 'element', shared: 1, predefined: true, ifc_class: 'IfcDoorLiningProperties', properties: [{ name: 'LiningDepth', value: 0.05, unit: 'm', simple: false, kind: 'predefined' }] },
        { name: 'SE-Prov-1_Färg', qto: false, on: 'element', shared: 1, properties: [{ name: 'FrameColour', value: '{Red 40}', unit: null, simple: false, kind: 'complex', raw: { properties: { Red: 40 } } }] }],
      references: { IfcDocumentReference: [{ id: 345, name: 'Besiktningsprotokoll' }], IfcPerson: [] }, modelMaterials: ['Betong', 'Trä'],
      resourceSets: {
        materialTemplates: [{ name: 'Pset_MaterialCommon', targets: ['material'], properties: [{ name: 'MassDensity', kind: 'number', measure: 'IfcMassDensityMeasure', unit: 'kg/m³' }, { name: 'Porosity', kind: 'number', measure: 'IfcNormalisedRatioMeasure', unit: null }] }],
        profileTemplates: [{ name: 'Pset_ProfileMechanical', targets: ['profile'], properties: [{ name: 'MassPerLength', kind: 'number', measure: 'IfcMassPerLengthMeasure', unit: 'kg/m' }] }],
        materials: [{ name: 'Betong', sets: [{ name: 'Pset_MaterialCommon', qto: false, on: 'material', shared: 1, properties: [{ name: 'MassDensity', value: 2400, unit: 'kg/m³', simple: true, raw: 2400 }] },
          { name: 'SE-Prov-1_Ljud', qto: false, on: 'material', shared: 1, properties: [{ name: 'Rw', value: 52, unit: null, simple: true, raw: 52 }, { name: 'Klass', value: 'B', unit: null, simple: true, raw: 'B' }] }] }],
        profiles: [{ name: 'HEA 200', ifc_class: 'IfcIShapeProfileDef', sets: [] }] } };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    try {
      const steps = [];
      const a = await settled(edit.create({ datasetId: own.id, element: { id: 61, typ: 'IfcWall', namn: 'V1' }, add: (name, args) => { steps.push([name, args]); return panel.add(name, args); }, onDone: () => {} }));
      const q = (sel) => /** @type {any} */ (a.el.querySelector(sel));
      const pick = (sel, v) => { const f = q(sel); f.value = v; f.dispatchEvent(new Event('change')); };
      const type = (sel, v) => { const f = q(sel); f.value = v; f.dispatchEvent(new Event('input')); };
      const box = (name) => q(`[data-element-edit-set="${name}"]`);
      // The sets: a range named as one, a complex property of one's own set changed by Ändra (PLAN 19 d), a predefined set to read (no Ta bort, no Ändra).
      assert.equal(box('Pset_EnvironmentalCondition').querySelector('[data-element-edit-prop-kind]').textContent, t('element.edit.kind.bounded'));
      assert.ok(box('SE-Prov-1_Färg').querySelector('[data-element-edit-prop-kind="complex"]') && box('SE-Prov-1_Färg').querySelector('[data-element-edit-prop-edit="FrameColour"]'), 'a complex property is named and may be changed');
      assert.deepEqual([box('SE-Prov-1_Färg').querySelectorAll('[data-element-edit-prop-drop="FrameColour"]').length, box('Karm').querySelectorAll('[data-element-edit-prop-drop]').length], [1, 0], 'a property of any kind is taken off by itself (P-52), a door\'s lining is not');
      assert.ok(box('Karm').querySelector('summary').textContent.includes(t('element.edit.sets.predefined')) && !box('Karm').querySelector('[data-element-edit-set-remove]') && !box('Karm').querySelector('[data-element-edit-prop-edit]'), 'the predefined set is read');
      // Ändra on the range: its bounds and set point in three fields; the upper changed with a decimal comma.
      /** @type {any} */ (box('Pset_EnvironmentalCondition').querySelector('[data-element-edit-prop-edit="ReferenceAirRelativeHumidity"]')).click();
      assert.deepEqual([a.state.pset, a.state.prop, a.state.value], ['Pset_EnvironmentalCondition', 'ReferenceAirRelativeHumidity', { lower: '0.3', upper: '0.6', set_point: '0.45' }], 'filled from the value now');
      assert.deepEqual(Array.from(a.el.querySelectorAll('[data-element-edit-value="bounded"] [data-element-edit-part]')).map((x) => [x.getAttribute('data-element-edit-part'), /** @type {any} */ (x).value]), [['lower', '0.3'], ['upper', '0.6'], ['set_point', '0.45']]);
      type('[data-element-edit-value="bounded"] [data-element-edit-part="upper"]', '0,7');
      q('[data-element-edit-prop-add]').click();
      assert.deepEqual(a.state.more.map((m) => m.value), [{ lower: 0.3, upper: 0.7, set_point: 0.45 }], 'as set_properties takes a bounded value');
      // A range whose lower bound is above its upper is refused, naming the property; then only an upper bound.
      pick('[data-element-edit-prop]', 'StorageTemperatureRange');
      a.state.value = { lower: '300', upper: '280', set_point: '' };
      assert.equal(await a.apply(), 0);
      assert.equal(a.state.error, t('element.edit.err.bounded', { field: 'StorageTemperatureRange' }));
      a.state.value = { lower: '', upper: '298', set_point: '' };
      q('[data-element-edit-prop-add]').click();
      // A table: the defining and the defined values, semicolons keeping the decimal commas; lists of unequal length are refused.
      pick('[data-element-edit-pset]', 'Pset_ElementKinematics');
      pick('[data-element-edit-prop]', 'LinearPath');
      assert.ok(q('[data-element-edit-value="table"] [data-element-edit-part="defining"]').getAttribute('label').includes('(s)'), 'the defining values\' unit');
      type('[data-element-edit-value="table"] [data-element-edit-part="defining"]', '0; 1,5');
      type('[data-element-edit-value="table"] [data-element-edit-part="defined"]', '0');
      q('[data-element-edit-prop-add]').click();
      assert.equal(a.state.error, t('element.edit.err.table', { field: 'LinearPath' }));
      type('[data-element-edit-value="table"] [data-element-edit-part="defined"]', '0; 0,5');
      q('[data-element-edit-prop-add]').click();
      // A reference: a document of the model by its STEP id; none to choose where the model has no entity of the class.
      pick('[data-element-edit-pset]', 'Pset_Condition');
      pick('[data-element-edit-prop]', 'Inspector');
      assert.ok(q('[data-element-edit-reference-none]'), 'the model has no IfcPerson');
      pick('[data-element-edit-prop]', 'AssessmentMethod');
      assert.deepEqual(q('[data-element-edit-value="reference"]').options.map((o) => o.value), ['', '345']);
      pick('[data-element-edit-value="reference"]', '345');
      q('[data-element-edit-prop-add]').click();
      // The model's own template: a list typed with commas, and a reference to one of the model's materials by name.
      pick('[data-element-edit-pset]', 'SE-Prov-1_Nycklar');
      pick('[data-element-edit-prop]', 'KeyGroups');
      type('[data-element-edit-value="list"]', 'A, B, Master');
      q('[data-element-edit-prop-add]').click();
      pick('[data-element-edit-prop]', 'Grout');
      assert.deepEqual(q('[data-element-edit-value="reference"]').options.map((o) => o.value), ['', 'Betong', 'Trä']);
      pick('[data-element-edit-value="reference"]', 'Trä');
      // Material och profiler: the material's set with Ändra and the template's property it lacks; the profile by its name.
      const part = q('[data-element-edit-res-part]');
      assert.ok(part, 'Material och profiler');
      assert.deepEqual(q('[data-element-edit-res-target]').options.map((o) => o.value), ['m0', 'p0']);
      const matSet = part.querySelector('[data-element-edit-res-set="Pset_MaterialCommon"]');
      assert.deepEqual(Array.from(matSet.querySelectorAll('[data-element-edit-res-missing]')).map((x) => x.getAttribute('data-element-edit-res-missing')), ['Porosity'], 'saknas');
      /** @type {any} */ (matSet.querySelector('[data-element-edit-res-edit="MassDensity"]')).click();
      assert.deepEqual([a.state.res.target, a.state.res.pset, a.state.res.prop, a.state.res.value], ['m0', 'Pset_MaterialCommon', 'MassDensity', '2400'], 'filled from the value now');
      assert.equal(q('[data-element-edit-res-value]').getAttribute('label'), t('element.edit.value.unit', { unit: 'kg/m³' }));
      type('[data-element-edit-res-value]', '2350');
      q('[data-element-edit-res-add]').click();
      assert.equal(a.state.resMore.length, 1, 'added');
      pick('[data-element-edit-res-target]', 'p0');
      pick('[data-element-edit-res-pset]', 'Pset_ProfileMechanical');
      pick('[data-element-edit-res-prop]', 'MassPerLength');
      type('[data-element-edit-res-value]', '42,2');
      // Ta bort on a material's set and on one of its properties (PLAN 19 d, core 1.50.0): marked, kept again, and the property taken.
      const ljud = () => q('[data-element-edit-res-set="SE-Prov-1_Ljud"]');
      /** @type {any} */ (ljud().querySelector('[data-element-edit-res-set-remove]')).click();
      assert.equal(ljud().getAttribute('data-element-edit-res-set-going'), 'true', 'the set marked to go');
      /** @type {any} */ (ljud().querySelector('[data-element-edit-res-set-remove]')).click();
      assert.ok(!ljud().hasAttribute('data-element-edit-res-set-going'), 'and kept again');
      /** @type {any} */ (ljud().querySelector('[data-element-edit-res-prop-drop="Klass"]')).click();
      assert.ok(ljud().querySelector('[data-element-edit-res-set-prop="Klass"] [data-element-edit-res-prop-going]'), 'Klass marked to go');
      const n0 = panel.state.changeset.ops.length;
      assert.equal(await a.apply(), 7, a.state.error);
      assert.deepEqual(steps.filter(([name]) => name === 'remove_properties'), [['remove_properties', { materials: ['Betong'], pset: 'SE-Prov-1_Ljud', properties: ['Klass'], confirm: true }]], 'the property off the material by its name');
      steps.splice(steps.findIndex(([name]) => name === 'remove_properties'), 1);
      assert.deepEqual(steps.map(([name, args]) => [name, args.ids || args.materials || args.profiles, args.pset, Object.fromEntries(args.properties.map((p) => [p.name, p.value]))]), [
        ['set_properties', [61], 'Pset_EnvironmentalCondition', { ReferenceAirRelativeHumidity: { lower: 0.3, upper: 0.7, set_point: 0.45 }, StorageTemperatureRange: { upper: 298 } }],
        ['set_properties', [61], 'Pset_ElementKinematics', { LinearPath: { defining: [0, 1.5], defined: [0, 0.5] } }],
        ['set_properties', [61], 'Pset_Condition', { AssessmentMethod: { reference: 345 } }],
        ['set_properties', [61], 'SE-Prov-1_Nycklar', { KeyGroups: { list: ['A', 'B', 'Master'] }, Grout: { material: 'Trä' } }],
        ['set_properties', ['Betong'], 'Pset_MaterialCommon', { MassDensity: 2350 }],
        ['set_properties', ['HEA 200'], 'Pset_ProfileMechanical', { MassPerLength: 42.2 }]], 'one step per set and target, every kind in its shape');
      const ops = panel.state.changeset.ops.slice(n0).filter((o) => o.tool === 'set_properties');
      assert.deepEqual(ops.map((o) => [o.materials || null, o.profiles || null, o.properties]).slice(4), [[['Betong'], null, { MassDensity: 2350 }], [null, ['HEA 200'], { MassPerLength: 42.2 }]], 'the write tools take the material and the profile by name');
      assert.deepEqual(ops[0].properties.ReferenceAirRelativeHumidity, { lower: 0.3, upper: 0.7, set_point: 0.45 }, 'and the range as it is');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra: an enumeration\'s several values as toggles, and a complex property\'s properties each in its own fields, of a template and of a set of one\'s own; set_properties in the write tools\' shape (PLAN 19 d)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const real = ifcOps.editInfoOf;
    // Python is stubbed: an enumeration with two values, one with none, a complex property template (a made-up set: one level of
    // every kind) and a set of one's own with a complex property and a list, as _ifc_edit_file reads them.
    const info = { parameters: { id: 61, kind: 'wall', name: 'V1', thickness: 0.2, height: 2.7 }, types: [], storeys: [], storey: null, classes: [], systems: [], typed: null, qtoTemplates: [], computedQto: null,
      material: { kind: 'layers', name: 'YV1', layers: [['Betong', 0.2]], from_type: false, type: null },
      templates: [
        { name: 'Pset_ElectricalDeviceCommon', targets: ['element'], properties: [
          { name: 'ConductorFunction', kind: 'enum', values: ['PHASE_L1', 'PHASE_L2', 'PHASE_L3'], description: 'Fas.' },
          { name: 'InsulationStandardClass', kind: 'enum', values: ['CLASS0', 'CLASS1', 'CLASS2'] }] },
        { name: 'Pset_ProvKomplex', targets: ['element'], properties: [{ name: 'Frequency', kind: 'complex', usage: 'Frequency', properties: [
          { name: 'Range', kind: 'bounded', unit: 'Hz' }, { name: 'Phases', kind: 'enum', values: ['L1', 'L2', 'L3'] }, { name: 'Note', kind: 'text' },
          { name: 'Points', kind: 'list', item: 'number' }, { name: 'Curve', kind: 'table', item: 'number', item2: 'number' }, { name: 'Doc', kind: 'reference', measure: 'IfcDocumentReference' }] }] }],
      sets: [
        { name: 'Pset_ElectricalDeviceCommon', qto: false, on: 'element', shared: 1, properties: [{ name: 'ConductorFunction', value: 'PHASE_L1, PHASE_L2', unit: null, simple: true, raw: ['PHASE_L1', 'PHASE_L2'] }] },
        { name: 'Pset_ProvKomplex', qto: false, on: 'element', shared: 1, properties: [{ name: 'Frequency', value: '{…}', unit: null, simple: false, kind: 'complex', raw: { properties: { Range: { lower: 50, upper: 60 }, Phases: ['L1', 'L2'], Note: 'Prov' } } }] },
        { name: 'SE-Prov-1_Färg', qto: false, on: 'element', shared: 1, properties: [
          { name: 'FrameColour', value: '{Red 40}', unit: null, simple: false, kind: 'complex', raw: { properties: { Red: 40, Name: 'Grå', Matt: true } } },
          { name: 'Lager', value: '[A, B]', unit: null, simple: false, kind: 'list', raw: { list: ['A', 'B'] } }] }],
      references: { IfcDocumentReference: [{ id: 345, name: 'Besiktningsprotokoll' }] }, modelMaterials: ['Betong'] };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    try {
      const steps = [];
      const a = await settled(edit.create({ datasetId: own.id, element: { id: 61, typ: 'IfcWall', namn: 'V1' }, add: (name, args) => { steps.push([name, args]); return panel.add(name, args); }, onDone: () => {} }));
      const q = (sel) => /** @type {any} */ (a.el.querySelector(sel));
      const pick = (sel, v) => { const f = q(sel); f.value = v; f.dispatchEvent(new Event('change')); };
      const type = (sel, v) => { const f = q(sel); f.value = v; f.dispatchEvent(new Event('input')); };
      const box = (name) => q(`[data-element-edit-set="${name}"]`);
      const pressed = (sel) => Array.from(a.el.querySelectorAll(`${sel} [data-element-edit-enum-value]`)).filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.getAttribute('data-element-edit-enum-value'));
      const chip = (sel, v) => /** @type {any} */ (a.el.querySelector(`${sel} [data-element-edit-enum-value="${v}"]`)).click();
      // Ändra on an enumeration with two values: its values as toggles, the two pressed; L3 chosen and L1 taken off.
      /** @type {any} */ (box('Pset_ElectricalDeviceCommon').querySelector('[data-element-edit-prop-edit="ConductorFunction"]')).click();
      assert.deepEqual(a.state.value, ['PHASE_L1', 'PHASE_L2'], 'filled from the values now');
      const several = '[data-element-edit-value="enum-several"]';
      assert.deepEqual(pressed(several), ['PHASE_L1', 'PHASE_L2']);
      chip(several, 'PHASE_L3'); chip(several, 'PHASE_L1');
      assert.deepEqual(pressed(several), ['PHASE_L2', 'PHASE_L3'], 'the toggles pressed');
      q('[data-element-edit-prop-add]').click();
      assert.deepEqual(a.state.more.map((m) => m.value), [['PHASE_L2', 'PHASE_L3']], 'as set_properties takes several values');
      // An enumeration with none: one value to choose, and Flera värden for several; a value the enumeration lacks is refused.
      pick('[data-element-edit-prop]', 'InsulationStandardClass');
      assert.ok(q('[data-element-edit-value="enum"]') && !q(several), 'one value to choose');
      q('[data-element-edit-enum-several]').click();
      assert.deepEqual(pressed(several), [], 'the toggles, none pressed');
      chip(several, 'CLASS2'); chip(several, 'CLASS1');
      assert.deepEqual(a.state.value, ['CLASS1', 'CLASS2'], 'in the enumeration\'s order');
      a.state.value = ['CLASS1', 'CLASS9'];
      assert.equal(await a.apply(), 0);
      assert.equal(a.state.error, t('element.edit.err.enum', { field: 'InsulationStandardClass' }));
      a.state.value = ['CLASS1', 'CLASS2'];
      q('[data-element-edit-prop-add]').click();
      // Ändra on a complex property of a template: each of its properties in the fields of its kind, filled from the value now.
      /** @type {any} */ (box('Pset_ProvKomplex').querySelector('[data-element-edit-prop-edit="Frequency"]')).click();
      const sub = (name) => `[data-element-edit-value="complex"] [data-element-edit-sub="${name}"]`;
      assert.deepEqual(['lower', 'upper'].map((k) => q(`${sub('Range')} [data-element-edit-part="${k}"]`).value), ['50', '60'], 'the range now');
      assert.ok(q(`${sub('Range')} [data-element-edit-part="upper"]`).getAttribute('label').startsWith('Range: '), 'named by its property');
      assert.deepEqual(pressed(sub('Phases')), ['L1', 'L2'], 'the enumeration\'s values now');
      assert.equal(q(`${sub('Note')} [data-element-edit-sub-value]`).value, 'Prov');
      // A range whose lower bound is above its upper is refused, naming the complex property and its property.
      type(`${sub('Range')} [data-element-edit-part="lower"]`, '70');
      q('[data-element-edit-prop-add]').click();
      assert.equal(a.state.error, t('element.edit.err.bounded', { field: 'Frequency.Range' }));
      type(`${sub('Range')} [data-element-edit-part="lower"]`, '50');
      type(`${sub('Range')} [data-element-edit-part="upper"]`, '65');
      chip(sub('Phases'), 'L3');
      type(`${sub('Note')} [data-element-edit-sub-value]`, '');
      type(`${sub('Points')} [data-element-edit-sub-value="list"]`, '1; 2,5');
      pick(`${sub('Doc')} [data-element-edit-sub-value="reference"]`, '345');
      q('[data-element-edit-prop-add]').click();
      assert.deepEqual(a.state.more[2].value, { properties: { Range: { lower: 50, upper: 65 }, Phases: ['L1', 'L2', 'L3'], Points: { list: [1, 2.5] }, Doc: { reference: 345 } } }, 'written whole, the emptied Note and the empty table left out');
      // A set of one's own: the complex property and the list by the kinds their values have.
      /** @type {any} */ (box('SE-Prov-1_Färg').querySelector('[data-element-edit-prop-edit="FrameColour"]')).click();
      assert.deepEqual([a.state.pset, a.state.ownPset, a.state.ownProp], ['*own', 'SE-Prov-1_Färg', 'FrameColour']);
      assert.deepEqual(['Red', 'Name', 'Matt'].map((n) => q(`${sub(n)} [data-element-edit-sub-value]`).value), ['40', 'Grå', 'true'], 'filled from the value now');
      type(`${sub('Red')} [data-element-edit-sub-value]`, '42');
      q('[data-element-edit-prop-add]').click();
      /** @type {any} */ (box('SE-Prov-1_Färg').querySelector('[data-element-edit-prop-edit="Lager"]')).click();
      type('[data-element-edit-value="list"]', 'A; B; C');
      const n0 = panel.state.changeset.ops.length;
      assert.equal(await a.apply(), 3, a.state.error);
      assert.deepEqual(steps.map(([name, args]) => [name, args.ids, args.pset, Object.fromEntries(args.properties.map((p) => [p.name, p.value]))]), [
        ['set_properties', [61], 'Pset_ElectricalDeviceCommon', { ConductorFunction: ['PHASE_L2', 'PHASE_L3'], InsulationStandardClass: ['CLASS1', 'CLASS2'] }],
        ['set_properties', [61], 'Pset_ProvKomplex', { Frequency: { properties: { Range: { lower: 50, upper: 65 }, Phases: ['L1', 'L2', 'L3'], Points: { list: [1, 2.5] }, Doc: { reference: 345 } } } }],
        ['set_properties', [61], 'SE-Prov-1_Färg', { FrameColour: { properties: { Red: 42, Name: 'Grå', Matt: true } }, Lager: { list: ['A', 'B', 'C'] } }]], 'one step per set, each kind in its shape');
      const ops = panel.state.changeset.ops.slice(n0);
      assert.deepEqual(ops.map((o) => o.properties), steps.map(([, args]) => Object.fromEntries(args.properties.map((p) => [p.name, p.value]))), 'the write tools take them as they are');
    } finally { ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra Mängder: the base quantities are measured on the geometry and not changed by hand, Räkna basmängderna, and Egen mängd of a method of one\'s own (F624 a)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const writeTools = D.require('ai/write-tools');
    const edit = D.require('ui/bearbeta/element-edit');
    const own = ds || await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritad modell');
    ds = own;
    const real = ifcOps.editInfoOf; const realHas = writeTools.has;
    const info = { parameters: { id: 61, kind: 'wall', name: 'V1', thickness: 0.2, height: 2.7 }, types: [], storeys: [], storey: null, material: null, classes: [], systems: [], typed: null, templates: [],
      qtoTemplates: [{ name: 'Qto_WallBaseQuantities', template_type: 'QTO_OCCURRENCEDRIVEN', targets: ['element'], qto: true, properties: [{ name: 'Length', kind: 'number', measure: 'Q_LENGTH', quantity: true, unit: 'm' },
        { name: 'GrossVolume', kind: 'number', measure: 'Q_VOLUME', quantity: true, unit: 'm³' }, { name: 'GrossWeight', kind: 'number', measure: 'Q_WEIGHT', quantity: true, unit: 'kg' }] }],
      computedQto: null,
      sets: [
        { name: 'Qto_WallBaseQuantities', qto: true, on: 'element', shared: 1, method: 'BaseQuantities', base: true, properties: [{ name: 'Length', value: 6.1, unit: 'm', simple: true, geometric: true }, { name: 'GrossWeight', value: 120, unit: 'kg', simple: true, geometric: false }] },
        { name: 'SE-Prov-1_Areor', qto: true, on: 'element', shared: 1, method: 'SS 21054:2020', base: false, properties: [{ name: 'BOA', value: 12, unit: 'm²', simple: true, geometric: true }] }] };
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(info));
    writeTools.has = (name) => ['compute_quantities', 'set_quantities', 'remove_properties'].includes(name) || realHas(name);
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
    const settled = (ed) => new Promise((resolve) => { const tick = () => (ed.state.loading ? setTimeout(tick, 20) : resolve(ed)); tick(); });
    try {
      const steps = [];
      const a = await settled(edit.create({ datasetId: own.id, element: { id: 61, typ: 'IfcWall', namn: 'V1' }, add: (name, args) => { steps.push([name, args]); return panel.add(name, args); }, onDone: () => {} }));
      const q = (sel) => /** @type {any} */ (a.el.querySelector(sel));
      const box = (name) => q(`[data-element-edit-set="${name}"]`);
      // The base set: its length measured on the geometry, without Ta bort; its weight is the person's; its volume not offered.
      const row = (name, prop) => box(name).querySelector(`[data-element-edit-set-prop="${prop}"]`);
      assert.ok(row('Qto_WallBaseQuantities', 'Length').hasAttribute('data-element-edit-measured') && row('Qto_WallBaseQuantities', 'Length').textContent.includes(t('element.edit.qto.measured')), 'Length räknas ur geometrin');
      assert.ok(!row('Qto_WallBaseQuantities', 'Length').querySelector('[data-element-edit-prop-drop]') && row('Qto_WallBaseQuantities', 'GrossWeight').querySelector('[data-element-edit-prop-drop]'), 'the measured one is not taken off, the weight is');
      assert.deepEqual(Array.from(box('Qto_WallBaseQuantities').querySelectorAll('[data-element-edit-missing]')).map((x) => x.getAttribute('data-element-edit-missing')), [], 'GrossVolume is not offered to fill in');
      assert.deepEqual(q('[data-element-edit-qto-set]').options.map((o) => o.value), ['', 'Qto_WallBaseQuantities'], 'the template for its weight');
      const pick = (sel, v) => { const f = q(sel); f.value = v; f.dispatchEvent(new Event('change')); };
      pick('[data-element-edit-qto-set]', 'Qto_WallBaseQuantities');
      assert.deepEqual(q('[data-element-edit-qto-prop]').options.map((o) => o.value), ['', 'GrossWeight'], 'not the length or the volume');
      pick('[data-element-edit-qto-set]', '');
      // The own set: its method said; Egen mängd takes its set and method.
      assert.ok(box('SE-Prov-1_Areor').querySelector('summary').textContent.includes(t('element.edit.qto.method', { method: 'SS 21054:2020' })), 'the method in its heading');
      assert.deepEqual([a.state.ownQto.qto, a.state.ownQto.method], ['SE-Prov-1_Areor', 'SS 21054:2020']);
      assert.ok(q('[data-element-edit-ownqto-part]') && q('[data-element-edit-qto-compute]'), 'Egen mängd and Räkna basmängderna');
      // Refused: the base method, a Qto_ name, a count that is not whole.
      Object.assign(a.state.ownQto, { method: 'BaseQuantities', name: 'BOA', kind: 'area', value: '12,5' });
      assert.equal(await a.apply(), 0); assert.equal(a.state.error, t('element.edit.ownqto.err.method'));
      Object.assign(a.state.ownQto, { qto: 'Qto_WallBaseQuantities', method: 'SS 21054:2020' });
      assert.equal(await a.apply(), 0); assert.equal(a.state.error, t('element.edit.ownqto.err.set'));
      Object.assign(a.state.ownQto, { qto: 'SE-Prov-1_Areor', kind: 'count', name: 'Rum', value: '1.5' });
      assert.equal(await a.apply(), 0); assert.equal(a.state.error, t('element.edit.err.quantity', { field: 'Rum' }));
      // Lägg till keeps the set and method, then a second quantity in the row, and the base quantities measured anew.
      Object.assign(a.state.ownQto, { kind: 'area', name: 'BOA', value: '12,5' });
      q('[data-element-edit-ownqto-add]').click();
      assert.deepEqual([a.state.ownQtoMore.length, a.state.ownQto.name, a.state.ownQto.qto], [1, '', 'SE-Prov-1_Areor']);
      assert.ok(q('[data-element-edit-ownqto-more="0"]'), 'the added row shown');
      Object.assign(a.state.ownQto, { kind: 'count', name: 'Rum', value: '3' });
      const sw = q('[data-element-edit-qto-compute]'); sw.checked = true; sw.dispatchEvent(new Event('change'));
      const n0 = panel.state.changeset.ops.length;
      assert.equal(await a.apply(), 2, a.state.error);
      assert.deepEqual(steps, [['set_quantities', { ids: [61], qto: 'SE-Prov-1_Areor', method: 'SS 21054:2020', quantities: { BOA: { kind: 'area', value: 12.5 }, Rum: { kind: 'count', value: 3 } } }], ['compute_quantities', { ids: [61] }]]);
      const ops = panel.state.changeset.ops.slice(n0);
      if (realHas('set_quantities')) assert.deepEqual(ops.map((o) => [o.tool, o.qto || null, o.method || null]), [['set_quantities', 'SE-Prov-1_Areor', 'SS 21054:2020'], ['compute_quantities', null, null]], 'the write tools take them');
    } finally { writeTools.has = realHas; ifcOps.editInfoOf = real; panel.destroy(); }
  }, 30000);

  test('Ändra: Python reads the templates of the element and its type by TemplateType, the quantity sets with their units, the sets both have and the core\'s computed quantities (B-194)', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { bridge } = D.require('data/python-bridge');
    await bridge.start();
    const code = [
      'import json, ifc_model_ops, dataspatium',
      'import ifcopenshell.util.element as el',
      'm = ifc_model_ops.new_model(schema="IFC4")',
      'dataspatium._ChangeSet(m).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None},',
      '  {"tool": "define_type", "kind": "wall", "name": "YV1", "layers": [{"material": "Betong", "thickness": 0.2, "category": "concrete", "role": None}], "predefined_type": None}])',
      'tid = m.by_type("IfcWallType")[0].id()',
      'dataspatium._ChangeSet(m).apply([{"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [6, 0], "height": 3, "name": "W1", "type": tid},',
      '  {"tool": "create_wall", "storey": "Plan 1", "start": [6, 0], "end": [6, 5], "height": 3, "name": "W2", "type": tid},',
      '  {"tool": "set_properties", "ids": ["new-1"], "pset": "Pset_WallCommon", "properties": {"FireRating": "EI60"}},',
      '  {"tool": "set_properties", "ids": ["new-1"], "pset": "Qto_WallBaseQuantities", "properties": {"GrossWeight": 120}},',
      '  {"tool": "set_quantities", "ids": ["new-1"], "qto": "SE-Prov-1_Areor", "method": "SS 21054:2020", "quantities": {"BOA": {"kind": "area", "value": 12.5}}},',
      '  {"tool": "set_properties", "ids": [tid], "pset": "Pset_WallCommon", "properties": {"FireRating": "EI30", "AcousticRating": "R40"}}])',
      'w = [x for x in m.by_type("IfcWall") if x.Name == "W1"][0]',
      'typ = el.get_type(w)',
      'pts = dataspatium._ifc_edit_templates(m, w, el.get_predefined_type(w) or "", typ)',
      'qts = dataspatium._ifc_edit_templates(m, w, el.get_predefined_type(w) or "", typ, qto=True)',
      'out = {"psets": [[x["name"], x["template_type"], x["targets"]] for x in pts], "qtos": [[x["name"], x["targets"], [[p["name"], p["measure"], p["unit"]] for p in x["properties"]]] for x in qts],',
      '  "sets": [[x["name"], x["on"], x["qto"], {p["name"]: p["value"] for p in x["properties"]}] for x in dataspatium._ifc_sets_brief(m, w, typ)],',
      '  "computed": dataspatium._ifc_computed_qto(dataspatium._ChangeSet(m), w),',
      '  "methods": {x["name"]: [x["method"], x["base"], {p["name"]: p.get("geometric") for p in x["properties"]}] for x in dataspatium._ifc_sets_brief(m, w, typ) if x["qto"] and x["on"] == "element"}}',
      'dataspatium._ChangeSet(m).apply([{"tool": "remove_psets", "ids": [tid], "psets": ["Pset_WallCommon"], "confirm": True}])',
      'out["after"] = [[x["name"], x["on"]] for x in dataspatium._ifc_sets_brief(m, w, el.get_type(w)) if not x["qto"]]',
      'print("SETS " + json.dumps(out))',
    ].join('\n');
    const run = await bridge.run(code);
    const text = run.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
    const line = text.split('\n').find((l) => l.startsWith('SETS '));
    assert.ok(line, 'read: ' + JSON.stringify(run.entries.map((e) => (e.text || '').slice(0, 800))));
    const out = JSON.parse(line.slice(5));
    const pset = (name) => out.psets.find((x) => x[0] === name);
    assert.deepEqual(pset('Pset_WallCommon'), ['Pset_WallCommon', 'PSET_TYPEDRIVENOVERRIDE', ['element', 'type']], 'on the element or the type');
    assert.ok(out.psets.some((x) => x[1] === 'PSET_OCCURRENCEDRIVEN' && x[2].join() === 'element'), 'an occurrence-driven set on the element only: ' + JSON.stringify(out.psets));
    assert.ok(!out.psets.some((x) => /^Qto_/.test(x[0])), 'no quantity set among the properties');
    const base = out.qtos.find((x) => x[0] === 'Qto_WallBaseQuantities');
    assert.ok(base, 'the wall\'s base quantities: ' + JSON.stringify(out.qtos));
    const measure = (name) => (base[2].find((p) => p[0] === name) || []).slice(1);
    assert.deepEqual([measure('Length'), measure('NetSideArea'), measure('GrossVolume'), measure('GrossWeight')[0]], [['Q_LENGTH', 'm'], ['Q_AREA', 'm²'], ['Q_VOLUME', 'm³'], 'Q_WEIGHT'], 'typed by the template, in the unit given');
    assert.ok(out.computed && out.computed.set === 'Qto_WallBaseQuantities' && out.computed.quantities.includes('Length') && !out.computed.quantities.includes('GrossWeight'), 'the core computes the length, not the weight: ' + JSON.stringify(out.computed));
    const set = (name, on) => out.sets.find((x) => x[0] === name && x[1] === on);
    assert.deepEqual(set('Pset_WallCommon', 'element')[3], { FireRating: 'EI60' }, 'the element\'s own');
    assert.deepEqual(set('Pset_WallCommon', 'type')[3], { FireRating: 'EI30', AcousticRating: 'R40' }, 'the type\'s');
    assert.equal(set('Qto_WallBaseQuantities', 'element')[3].GrossWeight, 120, 'the weight written by hand stays beside the computed quantities');
    // F624 a: the base set of the method BaseQuantities, its length measured on the geometry, its weight not; the own set of its own method.
    const baseSet = out.methods.Qto_WallBaseQuantities;
    assert.deepEqual([baseSet[0], baseSet[1], baseSet[2].Length, baseSet[2].GrossWeight], ['BaseQuantities', true, true, false], 'the base set: ' + JSON.stringify(out.methods));
    assert.deepEqual(out.methods['SE-Prov-1_Areor'], ['SS 21054:2020', false, { BOA: true }], 'the own set keeps its method');
    assert.deepEqual(out.after, [['Pset_WallCommon', 'element']], 'remove_psets took the type\'s set off, the element\'s stays');
    // The reader on a model dataset gives the new fields through editInfoOf (LD-138).
    const own = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Mallar');
    try {
      const handle = await datasets.ensureOpen(own.id);
      const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
      const got = await D.require('data/ifc-ops').editInfoOf(own.id, wallId);
      assert.deepEqual(await D.require('data/ifc-ops').templatesOf(own.id, [wallId, 999999999]), [got.templates, []], 'the same templates for several at once (P-1408)');
      assert.ok(got.qtoTemplates.some((x) => x.name === 'Qto_WallBaseQuantities' && x.targets.includes('element')) && Array.isArray(got.sets) && typeof got.has_long_name === 'boolean', 'through editInfoOf: ' + JSON.stringify([got.qtoTemplates.map((x) => x.name), got.sets.length, got.computedQto]));
    } finally { await datasets.remove(own.id).catch(() => {}); }
    return 'ok';
  }, 600000);

  test('Ändra: Python reads every kind of the templates, a complex property template one level deep, each value as set_properties takes it, a door type\'s predefined sets and the material\'s sets with their templates (PLAN 19 c, d)', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { bridge } = D.require('data/python-bridge');
    await bridge.start();
    const code = [
      'import json, ifc_model_ops, dataspatium',
      'import ifcopenshell.util.element as el',
      'm = ifc_model_ops.new_model(schema="IFC4X3_ADD2")',
      'dataspatium._ChangeSet(m).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None},',
      '  {"tool": "define_type", "kind": "wall", "name": "YV1", "layers": [{"material": "Betong", "thickness": 0.2, "category": "concrete", "role": None}], "predefined_type": None},',
      '  {"tool": "define_type", "kind": "door", "name": "D1", "layers": None, "predefined_type": None}])',
      'tid = m.by_type("IfcWallType")[0].id()',
      'dataspatium._ChangeSet(m).apply([{"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [6, 0], "height": 3, "name": "W1", "type": tid},',
      '  {"tool": "set_properties", "ids": ["new-1"], "pset": "Pset_EnvironmentalCondition", "properties": {"ReferenceAirRelativeHumidity": {"lower": 0.3, "upper": 0.6, "set_point": 0.45}}},',
      '  {"tool": "set_properties", "ids": ["new-1"], "pset": "SE-Prov-1_Nycklar", "properties": {"KeyGroups": {"list": ["A", "B"]}, "Grout": {"material": "Betong"}}},',
      '  {"tool": "set_properties", "ids": ["new-1"], "pset": "SE-Prov-1_Farg", "properties": {"FrameColour": {"properties": {"Red": 40, "Name": "Grå"}}}},',
      '  {"tool": "set_properties", "materials": ["Betong"], "pset": "Pset_MaterialCommon", "properties": {"MassDensity": 2400}}])',
      'w = [x for x in m.by_type("IfcWall") if x.Name == "W1"][0]',
      'pts = dataspatium._ifc_edit_templates(m, w, el.get_predefined_type(w) or "", el.get_type(w))',
      'kinds = {p["kind"]: [x["name"], p] for x in pts for p in x["properties"]}',
      'sets = {x["name"]: {p["name"]: p.get("raw") for p in x["properties"]} for x in dataspatium._ifc_sets_brief(m, w, el.get_type(w)) if not x["qto"]}',
      'res = dataspatium._ifc_resource_sets(m, w)',
      'refs, mats = dataspatium._ifc_reference_targets(m, pts)',
      'door = dataspatium._ifc_sets_brief(m, m.by_type("IfcDoorType")[0], None)',
      // A complex property template (PLAN 19 d): its simple properties, one level deep, the one inside it left out.
      'import ifcopenshell.guid',
      'simple = lambda n, k, mt: m.create_entity("IfcSimplePropertyTemplate", GlobalId=ifcopenshell.guid.new(), Name=n, TemplateType=k, PrimaryMeasureType=mt)',
      'ct = m.create_entity("IfcComplexPropertyTemplate", GlobalId=ifcopenshell.guid.new(), Name="Frequency", UsageName="Freq", HasPropertyTemplates=[simple("Range", "P_BOUNDEDVALUE", "IfcFrequencyMeasure"),',
      '  simple("Note", "P_SINGLEVALUE", "IfcLabel"), m.create_entity("IfcComplexPropertyTemplate", GlobalId=ifcopenshell.guid.new(), Name="Deeper", HasPropertyTemplates=[simple("X", "P_SINGLEVALUE", "IfcLabel")])])',
      'pt = m.create_entity("IfcPropertySetTemplate", GlobalId=ifcopenshell.guid.new(), Name="SE-Prov-1_Komplex", TemplateType="PSET_OCCURRENCEDRIVEN", HasPropertyTemplates=[ct])',
      'cx = [[p["name"], p["kind"], p.get("usage"), [[q["name"], q["kind"]] for q in p.get("properties") or ()]] for p in dataspatium._ifc_template_properties(pt, m)]',
      'print("KINDS " + json.dumps({"kinds": {k: [v[0], v[1].get("item"), v[1].get("item2"), v[1]["measure"]] for k, v in kinds.items()}, "sets": sets,',
      '  "materials": [[x["name"], [[s["name"], {p["name"]: p.get("raw") for p in s["properties"]}] for s in x["sets"]]] for x in res["materials"]],',
      '  "mtemplates": [x["name"] for x in res["material_templates"]], "mats": mats, "refs": sorted(refs),',
      '  "door": [[x["name"], bool(x.get("predefined")), [p["name"] for p in x["properties"]]] for x in door], "complex": cx}, default=str))',
    ].join('\n');
    const run = await bridge.run(code);
    const text = run.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
    const line = text.split('\n').find((l) => l.startsWith('KINDS '));
    assert.ok(line, 'read: ' + JSON.stringify(run.entries.map((e) => (e.text || '').slice(0, 800))));
    const out = JSON.parse(line.slice(6));
    assert.ok(['bounded', 'table', 'reference', 'enum', 'number', 'text', 'boolean'].every((k) => out.kinds[k]), 'IFC 4.3\'s kinds of a wall\'s templates: ' + JSON.stringify(Object.keys(out.kinds)));
    assert.equal(out.kinds.table[1] && out.kinds.table[2] ? 'both' : 'not', 'both', 'a table has the kinds of its defining and defined values: ' + JSON.stringify(out.kinds.table));
    assert.deepEqual(out.sets.Pset_EnvironmentalCondition, { ReferenceAirRelativeHumidity: { lower: 0.3, upper: 0.6, set_point: 0.45 } }, 'a range as set_properties takes it');
    assert.deepEqual(out.sets['SE-Prov-1_Nycklar'], { KeyGroups: { list: ['A', 'B'] }, Grout: { material: 'Betong' } }, 'a list and a reference to a material');
    assert.deepEqual(out.sets['SE-Prov-1_Farg'], { FrameColour: { properties: { Red: 40, Name: 'Grå' } } }, 'a complex property as set_properties takes it');
    assert.deepEqual(out.complex, [['Frequency', 'complex', 'Freq', [['Range', 'bounded'], ['Note', 'text']]]], 'a complex template\'s simple properties, one level deep');
    assert.deepEqual(out.materials, [['Betong', [['Pset_MaterialCommon', { MassDensity: 2400 }]]]], 'the material\'s set');
    assert.ok(out.mtemplates.includes('Pset_MaterialCommon') && out.mtemplates.includes('Pset_MaterialThermal'), 'the templates for IfcMaterial: ' + JSON.stringify(out.mtemplates));
    assert.deepEqual(out.mats, ['Betong'], 'the model\'s materials for a reference');
    assert.ok(out.door.some((x) => x[2].includes('LiningDepth')), 'the door type\'s lining and panels are listed: ' + JSON.stringify(out.door));
    // Through editInfoOf on a model dataset: the material's templates reach the editor (LD-138).
    const ifcDs = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Materialmallar');
    try {
      const handle = await datasets.ensureOpen(ifcDs.id);
      const wallId = Number((await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id limit 1"))[0].values[0][0]);
      const got = await D.require('data/ifc-ops').editInfoOf(ifcDs.id, wallId);
      assert.ok(got.resourceSets && Array.isArray(got.resourceSets.materials) && Array.isArray(got.modelMaterials) && got.references && typeof got.references === 'object', 'through editInfoOf: ' + JSON.stringify(got.resourceSets));
    } finally { await datasets.remove(ifcDs.id).catch(() => {}); }
    return 'ok';
  }, 600000);

  test('Ändra de markerade: a set the marked hold of their own is taken off those that hold it, one remove_psets step (B-194)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const model = D.require('data/model');
    const batch = D.require('ui/bearbeta/elements-batch');
    const own = await importer.run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Uppsättningar');
    const realInfo = ifcOps.templatesOf; const realHeld = model.heldSets;
    ifcOps.templatesOf = async (_id, ids) => ids.map(() => []);
    try {
      const handle = await datasets.ensureOpen(own.id);
      const walls = (await handle.engine.exec("select id from data where typ like 'IfcWall%' order by id"))[0].values.map((r) => Number(r[0]));
      await handle.engine.insertRows('_properties', ['id', 'uppsattning', 'namn', 'varde', 'tal', 'enhet', 'kalla'],
        [[walls[0], 'BBIM_Array', 'Count', '3', 3, '', ''], [walls[1], 'BBIM_Array', 'Count', '2', 2, '', ''], [walls[2], 'Pset_Typ', 'X', 'a', null, '', 'typ']]);
      const held = await model.heldSets(own.id, walls);
      const array = held.find((x) => x.name === 'BBIM_Array');
      assert.deepEqual(array && [array.qto, array.ids], [false, [walls[0], walls[1]]], 'the two walls that hold it: ' + JSON.stringify(held));
      assert.ok(!held.some((x) => x.name === 'Pset_Typ'), 'not a set of the type');
      const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: own.id, mode: 'change', preview: () => {} });
      const settled = (b) => new Promise((resolve) => { const tick = () => (b.state.loading ? setTimeout(tick, 20) : resolve(b)); tick(); });
      try {
        const a = await settled(batch.create({ datasetId: own.id, elements: walls.map((id) => ({ id, typ: 'IfcWall' })), add: (name, args) => panel.add(name, args), onDone: () => {} }));
        const drop = /** @type {any} */ (a.el.querySelector('[data-model-batch-drop]'));
        assert.ok(drop && drop.options.some((o) => o.value === 'BBIM_Array' && o.label === t('model.batch.drop.count', { name: 'BBIM_Array', n: '2', total: String(walls.length) })), 'offered with how many hold it: ' + JSON.stringify([drop && drop.options, a.state.error]));
        assert.equal(await a.apply(), 0);
        assert.equal(a.state.error, t(D.require('ai/write-tools').has('compute_quantities') ? 'model.batch.err.none.quantities' : 'model.batch.err.none'));
        a.state.drop = 'BBIM_Array';
        assert.equal(await a.apply(), 1);
        const op = panel.state.changeset.ops[panel.state.changeset.ops.length - 1];
        assert.deepEqual([op.tool, op.ids, op.psets, op.confirm], ['remove_psets', [walls[0], walls[1]], ['BBIM_Array'], true]);
      } finally { panel.destroy(); }
    } finally { ifcOps.templatesOf = realInfo; model.heldSets = realHeld; await datasets.remove(own.id).catch(() => {}); }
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
        assert.equal(shown && shown.textContent, t('ai.change.err.step', { step: '2', tool: t('ai.tool.delete_elements'), why: t('core.err.unsaid.after', { error: 'element 99 is not in the model' }) }));
        assert.ok(!/Traceback|DataspatiumError/.test(shown.textContent), 'no traceback in the card');
        assert.ok(logged.some((m) => m.includes('Traceback')), 'the whole traceback in the log');
        // A branch wider than the run's new size: the choice that takes it along is named (G491).
        for (const wide of ["the branch IfcPipeSegment #9 'R3' is wider than the new section", "IfcPipeFitting #8 'T' cannot be made anew: the branch IfcPipeSegment #9 'R3' is wider than IfcPipeSegment #7 'R1', 0.04 m to 0.03 m across; a tee's branch is at most as wide as its run"]) {
          ifcOps.previewChangeset = async () => { throw new Error(`Traceback (most recent call last):\nDataspatiumError: step 1 (resize_run): ${wide}`); }; await card.preview();
          assert.ok(card.changesEl.querySelector('[data-changes-error]').textContent.includes(t('ai.change.err.resize.branch')), card.changesEl.querySelector('[data-changes-error]').textContent);
        }
        // Avvisa takes the refusal with the steps it was of: it says nothing of the next ones (G325).
        await card.reject(); card.add('delete_elements', { ids: [98], confirm: true });
        assert.ok(!card.changesEl.querySelector('[data-changes-error]') && card.state.changeset.ops.length === 1, 'nothing said of the step after');
        // A preview that fails after the steps have changed says nothing of the new ones (G432).
        let asked = false; let fail = () => {}; ifcOps.previewChangeset = () => new Promise((_resolve, reject) => { asked = true; fail = () => reject(new Error(tb)); });
        const going = card.preview(); for (let i = 0; i < 100 && !asked; i++) await new Promise((r) => { setTimeout(r, 20); }); assert.ok(asked, 'the preview asked'); card.add('delete_elements', { ids: [97], confirm: true }); fail(); await going;
        assert.ok(!card.changesEl.querySelector('[data-changes-error]') && !card.state.previewing, 'nothing of a preview of other steps');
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
    const opened = []; let marked = []; let drawn = /** @type {any} */ (null);
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), marked: () => marked, planOf: () => drawn,
      actions: { plan: (name) => opened.push('plan:' + name), batch: () => opened.push('batch'), phases: () => opened.push('phases') } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const back = () => bar.tool.key(/** @type {any} */ ({ key: 'Backspace', preventDefault() {}, stopImmediatePropagation() {} }));
    try {
      // The menus (Revit's Architecture tab, That Open's palette, Archicad's Toolbox): every tool in one section of one menu.
      assert.deepEqual(tools.MENUS.map((m) => m[0]), ['build', 'modify', 'measure']);
      assert.deepEqual(tools.MENUS[0][1].map((x) => x[0]), ['walls', 'slabs', 'rooms', 'stairs', 'finishes', 'frame', 'guides', 'services', 'whole', 'site', 'rebar', 'lines', 'any'], 'Bygg\'s sections');
      assert.deepEqual(tools.MENUS[1][1].map((x) => x[0]), ['transform', 'walls', 'openings', 'info', 'phases'], 'Ändra\'s sections');
      const all = tools.MENUS.flatMap(([, secs]) => secs.flatMap(([, names]) => names)).filter((n) => !tools.ACTIONS.includes(n));
      assert.deepEqual(all.slice().sort(), tools.TOOLS.slice().sort(), 'every tool once');
      const build = q('[data-model-tools-group="build"]').items();
      const heads = build.filter((x) => x.separator);
      assert.deepEqual(heads.map((x) => x.label), tools.MENUS[0][1].map(([key]) => t('model.edit.section.build.' + key)), 'each section named over its tools');
      assert.ok(heads.every((x) => i18n.has('model.edit.section.build.' + x.id.slice('section:'.length))), 'with a text of its own');
      // A tool that needs the plan, chosen in 3D, opens the storey in plan; without the view's hook it stands greyed.
      const door = build.find((x) => x.id === 'door');
      assert.equal(door.hint, t('model.edit.planonly.open') + ' (DR)', 'Dörr says it opens the plan');
      door.onSelect();
      assert.deepEqual([opened, bar.state.tool], [['plan:Plan 1'], 'door'], 'and does, with the tool chosen');
      // Chosen again in the menu, the tool in hand begins anew and is never put down (R5); its button in the row, and Esc, put it down.
      const wall = () => q('[data-model-tools-group="build"]').items().find((x) => x.id === 'wall'); wall().onSelect(); bar.tool.click(0, 0, {}); assert.deepEqual([bar.state.tool, bar.state.chain.length], ['wall', 1], 'a wall begun');
      wall().onSelect(); assert.deepEqual([bar.state.tool, bar.state.chain.length, !!view.tool, wall().icon], ['wall', 0, true, 'check'], 'a new wall, with the tool still in hand');
      bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {} })); assert.equal(bar.state.tool, '', 'Esc puts it down'); wall().onSelect(); q('[data-model-tool="wall"] button').click(); assert.equal(bar.state.tool, '', 'and so does its button');
      const plain = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({}) });
      const plainItems = (g) => plain.el.querySelector(`[data-model-tools-group="${g}"]`).items();
      const door2 = plainItems('build').find((x) => x.id === 'door');
      assert.ok(door2.disabled && door2.hint.startsWith(t('model.edit.planonly')), 'greyed, saying it works in plan');
      assert.ok(plainItems('modify').filter((x) => tools.ACTIONS.includes(x.id)).every((x) => x.disabled), 'the panels greyed without the view');
      plain.destroy();
      // Ändra's panels: Ändra de markerade needs two marked.
      const modify = () => q('[data-model-tools-group="modify"]').items();
      const batch = modify().find((x) => x.id === 'batch');
      assert.ok(batch.disabled && batch.hint.startsWith(t('model.edit.action.batch.few')), 'Ändra de markerade greyed with one marked or none');
      marked = [1, 2];
      modify().find((x) => x.id === 'batch').onSelect(); modify().find((x) => x.id === 'phases').onSelect();
      assert.deepEqual(opened.slice(1), ['batch', 'phases'], 'Ändra de markerade and Faser open the view\'s panels');
      // Marked on another storey than the one drawn on, as Välj lika does: the panel takes them all the same (G441).
      marked = [901, 902]; drawn = { axes: [{ id: 1 }], outlines: [], fills: [] }; assert.ok(!modify().find((x) => x.id === 'batch').disabled, 'two marked elsewhere count');
      marked = []; drawn = null;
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
      // The remarks of a preview the same way (P-613), in the core's own form of each.
      assert.equal(words.noteOf('type YV 200: IFC2X3 has no material categories or layer roles, so they were left out'), t('core.note.type.materials', { type: 'YV 200' }));
      assert.equal(words.noteOf('IfcDuctFitting Böj: IfcDuctFitting has no PredefinedType in IFC2X3, so BEND was left out'), t('core.note.element.predefined', { cls: 'IfcDuctFitting', name: 'Böj', schema: 'IFC2X3', value: 'BEND' }));
      assert.equal(words.noteOf("grid 'Rutnät' has 3 U axes (A to C) and 3 V axes (1 to 3), in storey 'Plan 1'"), t('core.note.grid', { name: 'Rutnät', n: '3', a: 'A', b: 'C', m: '3', c: '1', d: '3', place: 'Plan 1' }));
      assert.ok(words.noteOf("grid 'G' has 3 U axes (A to C) and 2 V axes (1 to 2), in building 'Huset'; it applies to Plan 1, Plan 2 as well").includes('Plan 1, Plan 2'), 'the storeys it applies to');
      assert.ok(words.noteOf('stair Trappa: 17 risers of 0.1765 m and 16 treads of 0.25 m rise 3 m over a run of 4 m; 2R+G 0.6029 m, pitch 35.2 degrees').includes(D.require('ui/i18n').formatNumber(0.1765, { maximumFractionDigits: 4 })), 'a measure in the language of the app');
      assert.equal(words.noteOf('GRF003: the model has no coordinate reference system yet; place it with set_site and an EPSG code'), t('core.note.crs'));
      assert.equal(words.noteOf('something new'), 'something new', 'unknown: as it was');
      assert.ok(words.PATTERNS.concat(words.NOTES).every((p) => i18n.has(p.key)), 'every pattern has its text');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: the strip follows the element chosen, its own tools first and taken already, back to them after the step (F604 a)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools');
    const t = D.require('ui/i18n').t;
    // Without the plan's outlines (as in 3D): a pixel is a decimetre, one wall under (500, 500).
    const view = { picked: [], tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (x === 500 && y === 500 ? 42 : null), cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    let chosen = null;
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; }, chosen: () => chosen });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const own = () => Array.from(bar.el.querySelectorAll('[data-model-tools-own] [data-model-own-tool]')).map((b) => b.getAttribute('data-model-own-tool'));
    const press = (name) => /** @type {HTMLElement} */ (q(`[data-model-own-tool="${name}"]`)).click();
    const last = () => steps[steps.length - 1] || [];
    // A dm-button keeps its tip once drawn (`tipText`) and shows it on its inner button (data-tip).
    const tipOf = (el) => (el ? el.tipText || el.getAttribute('title') || (el.querySelector('button') ? el.querySelector('button').getAttribute('data-tip') : '') || '' : '');
    try {
      // The pure part: each kind of element's own tools.
      assert.deepEqual(tools.ownTools({ type: 'IfcWallStandardCase' }), ['ends', 'split', 'flip', 'extend', 'move', 'copy', 'delete'], 'a wall\'s');
      assert.deepEqual(tools.ownTools({ type: 'IfcSlab', outline: [[0, 0], [4, 0], [4, 3]] }), ['shape', 'slabhole', 'split', 'move', 'copy', 'delete'], 'a slab\'s, its shape first');
      assert.deepEqual(tools.ownTools({ type: 'IfcSlab', outline: [[0, 0], [4, 0], [4, 3]], whole: true }).includes('shape'), false, 'a roof\'s slab: not its shape');
      assert.deepEqual(tools.ownTools({ type: 'IfcRoof', form: true }).slice(0, 2), ['shape', 'dormer'], 'a roof: its outline in plan (P-71)');
      assert.deepEqual(tools.ownTools({ type: 'IfcFurniture' }), ['move', 'copy', 'rotate', 'delete'], 'any other: the transform tools most used and Ta bort');
      assert.deepEqual(tools.ownTools({ type: 'IfcBuildingStorey' }), [], 'a storey chosen in Struktur: Ändra, but not moved or removed with what it holds (B-193)');
      assert.deepEqual(own(), [], 'nothing chosen: no own tools, Bygg first as before');
      chosen = { id: 42, type: 'IfcWall', storey: 'Plan 1', axis: [[0, 0], [6, 0]], outline: null, whole: false };
      bar.render();
      assert.deepEqual(own(), ['ends', 'split', 'flip', 'extend', 'move', 'copy', 'delete'], 'a wall chosen: its own tools');
      assert.ok(bar.strip.firstElementChild === q('[data-model-tools-own]'), 'first in the strip, before Bygg and Ändra');
      assert.ok(q('[data-model-tools-group="build"]') && q('[data-model-tools-group="modify"]'), 'Bygg and Ändra still there');
      assert.ok(Array.from(bar.el.querySelectorAll('[data-model-own-tool]')).every((b) => tipOf(b) && b.getAttribute('label') && b.hasAttribute('data-bar-overflow')), 'each with a name, a tip and a place in Fler alternativ');
      assert.equal(q('[data-model-tools-own]').getAttribute('aria-label'), t('model.edit.own', { name: 'IfcWall' }));
      // Flytta goes straight to its points, the wall taken; after the step the strip is the wall's again, the wall still chosen.
      press('move');
      assert.deepEqual([bar.state.tool, bar.state.picked, view.picked], ['move', 42, [42]], 'Flytta with the wall taken');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.move.from'), 'the next step is the point to move from');
      assert.equal(q('[data-model-own-tool="move"]').getAttribute('pressed'), 'true', 'pressed among the wall\'s tools');
      assert.ok(!q('[data-model-tool="move"]'), 'not again beside the menus');
      bar.tool.click(10, 10, {}); bar.tool.click(30, 10, {});
      assert.deepEqual([last()[0], last()[1].ids, last()[1].dx], ['transform_elements', [42], 2], 'moved two metres');
      assert.deepEqual([bar.state.tool, view.picked, own().length], ['', [42], 7], 'back to the wall\'s tools, the wall chosen');
      // Vänd acts at once, across the wall's own axis.
      press('flip');
      assert.deepEqual([last()[0], last()[1].start, last()[1].end, bar.state.tool], ['mirror_elements', [0, 0], [6, 0], ''], 'Vänd at once');
      // Ändpunkter: the axis taken from the chosen element, so the first click says which end.
      press('ends');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.ends.which'));
      bar.tool.click(55, 1, {}); bar.tool.click(80, 0, {});
      assert.ok(last()[0] === 'edit_element' && last()[1].id === 42 && last()[1].end[0] === 8, 'the end nearer the click moved: ' + JSON.stringify(last()));
      // Dela: the point on the wall at once.
      press('split');
      bar.tool.click(25, 1, {});
      assert.deepEqual([last()[0], last()[1].at], ['split_wall', 2.5], 'split where clicked');
      // Esc goes back to the wall's tools, the wall still chosen; Klar likewise.
      press('copy');
      bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {} }));
      assert.deepEqual([bar.state.tool, view.picked], ['', [42]], 'Esc: back, the wall chosen');
      press('extend');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.extend.second'), 'Förläng asks for the slab at once');
      /** @type {HTMLElement} */ (q('[data-model-tools-finish]')).click();
      assert.equal(bar.state.tool, '', 'Klar: back');
      // Ta bort: at once, and nothing is chosen after.
      const n = steps.length;
      press('delete');
      assert.deepEqual([steps.length, last()[0], last()[1].ids, view.picked], [n + 1, 'delete_elements', [42], []], 'deleted at once, let go');
      // A wall whose axis is not read: Ändpunkter as the menu offers it (greyed without the plan).
      chosen = { id: 42, type: 'IfcWall', storey: null, axis: null, outline: null, whole: false };
      bar.render();
      assert.ok(q('[data-model-own-tool="ends"]').hasAttribute('disabled') && tipOf(q('[data-model-own-tool="ends"]')).startsWith(t('model.edit.planonly')), 'greyed, saying it works in plan');
      // A wall another program drew (data/ifc-step `fixed`): its ends, length and side greyed with the reason, the rest offered (FU-3689).
      chosen = { id: 43, type: 'IfcWall', storey: 'Plan 1', axis: [[0, 0], [6, 0]], fixed: true, outline: null, whole: false };
      bar.render();
      for (const name of ['ends', 'split', 'flip', 'extend']) assert.ok(q(`[data-model-own-tool="${name}"]`).hasAttribute('disabled') && tipOf(q(`[data-model-own-tool="${name}"]`)).startsWith(t('model.edit.fixed')), name + ' greyed with the reason');
      chosen = { id: 43, type: 'IfcWall', storey: 'Plan 1', axis: [[0, 0], [3, 1], [6, 0]], outline: null, whole: false }; bar.render(); assert.ok(!q('[data-model-own-tool="extend"]').hasAttribute('disabled'), 'a curved one goes up to a roof too (P-2236)'); assert.ok(!q('[data-model-own-tool="flip"]').hasAttribute('disabled'));
      chosen = { id: 43, type: 'IfcWall', storey: 'Plan 1', axis: [[0, 0], [6, 0]], fixed: true, outline: null, whole: false }; bar.render();
      for (const name of ['move', 'copy', 'delete']) assert.ok(!q(`[data-model-own-tool="${name}"]`).hasAttribute('disabled'), name + ' offered');
            // A slab: Redigera form first, greyed where neither the plan nor a way to it is; Bjälklagshål with the slab taken.
      chosen = { id: 60, type: 'IfcSlab', storey: 'Plan 1', axis: null, outline: [[0, 0], [4, 0], [4, 3], [0, 3]], whole: false };
      bar.render();
      assert.deepEqual(own(), ['shape', 'slabhole', 'split', 'move', 'copy', 'delete'], 'a slab chosen: its own tools');
      assert.ok(q('[data-model-own-tool="shape"]').hasAttribute('disabled') && tipOf(q('[data-model-own-tool="shape"]')).startsWith(t('model.edit.shape.plan')), 'Redigera form needs the plan');
      assert.equal(bar.editShape(60, chosen), false, 'and says so when asked');
      press('slabhole');
      assert.deepEqual([bar.state.tool, bar.state.picked, q('[data-model-tools-hint]').textContent], ['slabhole', 60, t('model.edit.slabhole.first')], 'Bjälklagshål with the slab taken: its first corner next');
      bar.use('');
      // A tool chosen from the menus with something chosen: the strip is the tool's, the own tools come back when it is let go.
      bar.use('wall');
      assert.deepEqual(own(), [], 'Vägg from Bygg: no own tools meanwhile');
      bar.use('');
      assert.equal(own().length, 6, 'and back');
      chosen = null;
      bar.render();
      assert.deepEqual(own(), [], 'Avmarkera: the plain strip');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: a click while the tools are still loading is made once they have come, the latest click only', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const view = { scale: 0.1, tool: null, sketches: [], picked: 7,
      rayIfc(x, y) { return { origin: [x * this.scale, y * this.scale, 100], direction: [0, 0, -1] }; },
      screenOf(p) { return [p[0] / this.scale, p[1] / this.scale]; },
      pickAt() { return this.picked; }, cornerNear: () => null, select() {}, setSketch(sk) { this.sketches.push(sk); }, setTool(tl) { this.tool = tl; } };
    let arrive = () => {};
    const pending = new Promise((resolve) => { arrive = resolve; });
    let loaded = false;
    const ops = [];
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }],
      add: (name, args) => { if (!loaded) return { error: D.require('ui/base').t('model.edit.loading'), pending }; ops.push({ name, args }); return { description: name }; } });
    document.body.appendChild(bar.el);
    try {
      bar.use('delete');
      bar.tool.click(10, 10, {});
      view.picked = 8;
      bar.tool.click(20, 20, {});
      assert.equal(bar.state.error, D.require('ui/base').t('model.edit.loading'), 'it says the tools are loading');
      assert.equal(ops.length, 0, 'nothing yet');
      loaded = true;
      arrive();
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(ops.map((o) => [o.name, o.args.ids]), [['delete_elements', [8]]], 'the latest click, once: ' + JSON.stringify(ops));
      assert.equal(bar.state.error, '', 'and the message goes');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model tools: the plan of an empty storey stands still when the tool\'s line comes, grows with an error and goes (B-168)', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] };
    const pane = document.createElement('div'); pane.style.cssText = 'position:fixed;left:0;top:0;width:360px;height:420px;display:flex;flex-direction:column';
    const el = document.createElement('div'); el.style.cssText = 'flex:1;min-height:0'; pane.appendChild(el); document.body.appendChild(pane);
    const view = await D.require('viz/ol-storey').create(el, storey);
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: () => ({ error: 'Väggen kan inte ritas här. '.repeat(12) }) });
    try {
      bar.mount(pane);
      const spot = () => { view.map.updateSize(); view.map.renderSync(); const p = view.pixelOf([3, 2]); const r = el.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]]; };
      const first = spot(); const high = []; const still = (what) => { high.push(Math.round(el.getBoundingClientRect().height)); const now = spot(); assert.ok(Math.hypot(now[0] - first[0], now[1] - first[1]) < 1, `${what}: ${first} became ${now}, the plan ${high.join(', ')} px high`); };
      still('from the start'); assert.ok(bar.prompt.hidden, 'no line without a tool');
      bar.use('wall'); still('the line comes'); assert.ok(high[1] < high[0], 'and takes its room: ' + high.join(', '));
      bar.undo(); still('an error on more rows'); assert.ok(bar.prompt.querySelector('[data-model-tools-error]'), 'it is said');
      if (innerWidth >= 1100) assert.ok(high[2] < high[1], 'the line grew: ' + high.join(', '));
      bar.use(''); bar.state.error = ''; bar.render(); still('the line goes'); assert.equal(high[3], high[0], 'the room given back');
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); pane.remove(); }
  }, 30000);

  test('model tools: cleanup', async () => { if (ds) await datasets.remove(ds.id); });
})();
