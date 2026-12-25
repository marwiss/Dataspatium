// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lines made from others (P-966, P-973): a handrail on a wall with its brackets (ui/bearbeta/wall-rail), a rounded corner of two walls,
 * an outline moved out or in, a row spread over a length (data/plan-lines), and numbers after the type's name (ui/bearbeta/number-series).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const round = (v) => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 + 0 : x));

  /** The tools over a plan seen from above, a pixel a decimetre. */
  function toolsOf(more = {}, given = {}) {
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('lines');
    const view = Object.assign({ tool: null, sketch: /** @type {any} */ (null), rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null,
      select() {}, setSketch(x) { this.sketch = x; }, setTool(tl) { this.tool = tl; } }, more);
    const bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args) }, given));
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return { bar, view, cs, q, click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x * 10, y * 10, {}); }, set: (sel, value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('change')); },
      error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), done: () => { bar.destroy(); bar.el.remove(); } };
  }
  const wait = async (fn, what, more = () => '') => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout: ' + what + ' ' + more()); await new Promise((r) => setTimeout(r, 20)); } };

  test('plan lines: a corner rounded from any ends, an outline moved out and in, and a row spread between two points', (assert) => {
    const lines = D.require('data/plan-lines');
    const r = 1 - Math.SQRT1_2;
    assert.deepEqual(round(lines.roundOf([[0, 0], [10, 0]], [[10, 0], [10, 8]], 1)), round({ a: { end: 'end', at: [9, 0] }, b: { end: 'start', at: [10, 1] }, through: [10 - r, r], corner: [10, 0] }));
    assert.deepEqual(round(lines.roundOf([[9.9, 0], [0, 0]], [[10, 8], [10, 0.1]], 2)).b, { end: 'end', at: [10, 2] }, 'walls that end short of the corner, drawn the other way');
    // Sixty degrees between the walls: the arc begins further back.
    const sharp = /** @type {any} */ (lines.roundOf([[0, 0], [10, 0]], [[0, 0], [5, 8.660254]], 1)); assert.deepEqual(round(sharp.a.at), [1.732, 0]);
    assert.deepEqual([lines.roundOf([[0, 0], [4, 0]], [[4, 0], [8, 0]], 1), lines.roundOf([[0, 0], [1, 0]], [[1, 0], [1, 5]], 1)], [{ error: 'line' }, { error: 'short' }]);
    const l = [[0, 0], [6, 0], [6, 3], [3, 3], [3, 5], [0, 5]];
    assert.deepEqual(lines.parallel(l, 0.5), [[-0.5, -0.5], [6.5, -0.5], [6.5, 3.5], [3.5, 3.5], [3.5, 5.5], [-0.5, 5.5]], 'out, round the inner corner too');
    assert.deepEqual(lines.parallel(l.slice().reverse(), 0.5), [[-0.5, 5.5], [3.5, 5.5], [3.5, 3.5], [6.5, 3.5], [6.5, -0.5], [-0.5, -0.5]], 'whichever way it is drawn');
    assert.deepEqual(lines.parallel([[0, 0], [2, 0], [4, 0], [4, 4], [0, 4]], -1), [[1, 1], [2, 1], [3, 1], [3, 3], [1, 3]], 'a corner on a straight side stays one');
    assert.equal(lines.parallel(l, -1.6), null, 'nothing would be left of a part of it');
    assert.deepEqual(lines.spread([6, 0], { by: 'step', count: 4 }), { count: 4, d: [6, 0] });
    assert.deepEqual(lines.spread([6, 0], { by: 'span', count: 4 }), { count: 4, d: [2, 0] });
    assert.deepEqual([lines.spread([6, 0], { by: 'most', count: 4, most: 1.2 }), lines.spread([6, 0], { by: 'most', count: 4, most: 1.3 }), lines.spread([0, 0.5], { by: 'most', count: 4, most: 1 })],
      [{ count: 6, d: [1.2, 0] }, { count: 6, d: [1.2, 0] }, { count: 2, d: [0, 0.5] }]);
    assert.deepEqual(lines.spread([600, 0], { by: 'most', count: 2, most: 1 }), { error: 'many' });
  });

  test('wall rail: beside the wall at its height, turned in or down at its ends, rising, and with brackets no further apart than chosen (P-966)', async (assert) => {
    await ai();
    const rail = D.require('ui/bearbeta/wall-rail'); const o = Object.assign(rail.defaults(), { rise: 0 });
    const level = /** @type {any} */ (rail.layout([[0, 0], [4, 0]], o));
    assert.deepEqual(level.path, [[0, 0, 0.88], [0, 0.07, 0.88], [4, 0.07, 0.88], [4, 0, 0.88]], 'five centimetres clear of the wall, its top at 0.9');
    assert.deepEqual([level.brackets.length, level.brackets[0]], [5, [[0.15, 0, 0.81], [0.15, 0.07, 0.81], [0.15, 0.07, 0.86]]], 'four stretches of at most a metre');
    const down = /** @type {any} */ (rail.layout([[0, 0], [4, 0]], Object.assign({}, o, { side: 'right', ends: 'floor', rise: 2, spacing: 0 })));
    assert.deepEqual([down.path, down.brackets], [[[0, -0.07, 0], [0, -0.07, 0.88], [4, -0.07, 2.88], [4, -0.07, 2]], []], 'along a flight of stairs, down to where the floor is at each end');
    const mixed = /** @type {any} */ (rail.layout([[0, 0], [4, 0]], Object.assign({}, o, { ends: 'floor', last: 'open' }))); assert.deepEqual(mixed.path, [[0, 0.07, 0], [0, 0.07, 0.88], [4, 0.07, 0.88]], 'each end its own way (P-1462)');
    assert.deepEqual(/** @type {any} */ (rail.layout([[0, 0], [4, 0]], Object.assign({}, o, { ends: 'open', last: 'wall' }))).path, [[0, 0.07, 0.88], [4, 0.07, 0.88], [4, 0, 0.88]]);
    const box = /** @type {any} */ (rail.layout([[0, 0], [3, 0], [3, 3], [0, 3], [0, 0]], o));
    assert.deepEqual([box.path[0], box.path[2], box.path.length, box.path[4]], [[0.07, 0.07, 0.88], [2.93, 2.93, 0.88], 5, box.path[0]], 'round a room: no ends');
    assert.ok(box.brackets.every((b) => [0, 3].some((v) => Math.abs(b[0][0] - v) < 1e-6 || Math.abs(b[0][1] - v) < 1e-6)), 'each from a wall');
    assert.deepEqual(rail.layout([[0, 0], [300, 0]], o), { error: 'model.edit.railing.wall.err.many' });

    const x = toolsOf();
    try {
      x.bar.use('railing');
      assert.ok(x.q('[data-model-tools-railing="panel"]') && !x.q('[data-model-tools-railing="wall.ends"]'));
      x.set('[data-model-tools-railing="wall.at"]', 'wall');
      assert.ok(!x.q('[data-model-tools-railing="panel"]') && x.q('[data-model-tools-railing="wall.ends"]'), 'the wall\'s own fields');
      x.set('[data-model-tools-railing="wall.spacing"]', '2');
      assert.equal(x.q('[data-model-tools-railing="wall.last"]').value, 'same');
      x.click([0, 0], [4, 0], [4, 0]);
      assert.deepEqual(x.cs.ops.map((op) => [op.tool, op.ifc_class, op.predefined_type]), [['create_element', 'IfcRailing', 'HANDRAIL']], x.error());
      assert.deepEqual(x.cs.ops[0].railing, { path: [[0, 0], [4, 0]], height: 0.9, rail: 0.04, spacing: 2, panel: null, wall: { side: 'left', start: 'wall', end: 'wall', distance: 0.05, rise: 0 } }, 'one railing with its brackets, along the wall\'s face');
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, 0, 'one step to take back');
      assert.equal(x.bar.half().fields.railing.wall.spacing, 2, 'the choices are kept with the railing\'s others');
    } finally { x.done(); }
  }, 30000);

  test('Upprepa over a length: the two points are the first and the last of the row, with a number or a greatest distance (P-973)', async (assert) => {
    await ai();
    const x = toolsOf({ pickAt: () => 43 });
    try {
      x.bar.use('array'); x.set('[data-model-tools-array-by]', 'span'); x.set('[data-model-tools-array-count]', '5');
      x.click([20, 1], [20, 1]); assert.equal(x.hint(), 'model.edit.array.last');
      x.click([26, 1]);
      assert.deepEqual(['count', 'dx', 'dy'].map((k) => x.cs.ops[0][k]), [5, 1.5, 0]);
      x.set('[data-model-tools-array-by]', 'most'); assert.equal(x.q('[data-model-tools-array-count]'), null); x.set('[data-model-tools-array-most]', '1.3');
      x.click([20, 1], [20, 1], [26, 1]);
      assert.deepEqual(['count', 'dx', 'dy'].map((k) => x.cs.ops[1][k]), [6, 1.2, 0]);
    } finally { x.done(); }
  }, 30000);

  test('Hörn och fogar, Rundat: two walls clicked, or every corner of the marked, are cut back with a curved wall of their own height and type between (P-973)', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); let under = 1; let marked = /** @type {number[]} */ ([]);
    const axes = [[1, [0, 0], [10, 0]], [2, [10, 0], [10, 8]], [3, [10, 8], [0, 8]]].map(([id, a, b]) => ({ id, guid: 'g' + id, type: 'IfcWall', name: 'V' + id, pts: [a, b] }));
    const facts = { 1: { height: 2.7, thickness: 0.2, type: null, base: 0, name: 'V1' }, 2: { height: 3, thickness: 0.3, type: 'Yttervägg', typeId: 77, material: { kind: 'layers', from_type: true, layers: [['Betong', 0.3]] }, base: 0.1, name: 'V2' } };
    const x = toolsOf({ pickAt: () => under }, { marked: () => marked, planOf: () => ({ axes, outlines: [] }), parameters: async (id) => facts[id] || null });
    try {
      x.bar.use('join'); x.set('[data-model-tools-form="join.kind"]', 'round');
      assert.equal(x.q('[data-model-tools-form="join.ends"]'), null);
      x.click([5, 0]); under = 2; x.click([10, 4]);
      await wait(() => x.cs.ops.length === 3, 'the steps', x.error);
      const [a, b, c] = x.cs.ops;
      assert.deepEqual([a.tool, a.id, a.end, a.start, b.id, b.start], ['edit_element', 1, [9, 0], undefined, 2, [10, 1]]);
      assert.deepEqual(round([c.tool, c.start, c.end, c.through, c.thickness, c.height, c.type || null]), ['create_wall', [9, 0], [10, 1], [9.707, 0.293], 0.2, 2.7, null]); assert.equal(c.like, 1);
      x.q('[data-model-tools-undo]').click(); assert.equal(x.cs.ops.length, 0, 'taken back together');
      x.set('[data-model-tools-form="join.radius"]', '20'); under = 1; x.click([5, 0]); under = 2; x.click([10, 4]);
      await wait(() => x.error(), 'the refusal'); assert.equal(x.error(), t('model.edit.join.round.short'));
      // The middle wall of three is cut at both its ends in one step.
      x.bar.use(''); marked = [1, 2, 3]; x.bar.use('join'); x.set('[data-model-tools-form="join.radius"]', '1'); x.q('[data-model-tools-form="join.go"]').click();
      await wait(() => x.cs.ops.length === 5, 'both corners', x.error);
      assert.deepEqual(x.cs.ops.slice(0, 3).map((op) => [op.id, op.start || null, op.end || null]), [[1, null, [9, 0]], [2, [10, 1], [10, 7]], [3, [9, 8], null]]);
      assert.deepEqual(round([x.cs.ops[4].like, x.cs.ops[4].thickness, x.cs.ops[4].height, x.cs.ops[4].base]), [2, 0.3, 3, 0.1], 'the second corner after its first wall');
    } finally { x.done(); }
  }, 30000);

  test('Redigera form: every side moved out by the distance typed, taken back with Ctrl+Z (P-973)', async (assert) => {
    await ai();
    const ring = [[0, 0], [6, 0], [6, 4], [0, 4]];
    const x = toolsOf({ pickAt: () => 7, outlineOf: () => ring, typeOf: () => 'IfcSlab', wholeOf: () => null, axisOf: () => null, dim() {}, focus() {}, screenOf: (p) => [p[0] * 10, p[1] * 10] },
      { chosen: () => ({ id: 7, type: 'IfcSlab', storey: 'Plan 1', outline: ring, axis: null }) });
    try {
      x.q('[data-model-own-tool="shape"]').click();
      x.set('[data-model-shape-offset]', '0.5'); x.q('[data-model-shape-offset-go]').click(); x.q('[data-model-shape-offset-go]').click();
      x.bar.tool.key(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
      x.set('[data-model-shape-offset]', '-9'); x.q('[data-model-shape-offset-go]').click();
      assert.equal(x.error(), D.t('model.edit.shape.offset.no'));
      x.q('[data-model-shape-done]').click();
      assert.deepEqual(x.cs.ops.map((op) => [op.tool, op.id, op.outline]), [['edit_element', 7, [[-0.5, -0.5], [6.5, -0.5], [6.5, 4.5], [-0.5, 4.5]]]]);
    } finally { x.done(); }
  }, 30000);

  test('number series: after the type\'s name, counted for each type, as the file names the types (P-973)', async (assert) => {
    await ai();
    const series = D.require('ui/bearbeta/number-series'); const names = { 1: 'D09', 2: 'D10', 3: 'D09', 4: '' };
    const part = series.create({ elements: [1, 2, 3, 4].map((id) => ({ id })), typeName: (id) => names[id], max: 10, render: () => {} });
    Object.assign(part.state, { attribute: 'name', typed: true });
    assert.deepEqual(part.steps().steps[0].args.items.map((x) => x.name), ['D09-01', 'D10-01', 'D09-02', '01']);
    const row = part.row(); assert.ok(row.querySelector('[data-number-series="typed"]')); assert.equal(row.querySelector('[data-number-series-preview]').textContent, 'D09-01, D10-01 … 01');
    assert.equal(series.create({ elements: [{ id: 4 }], typeName: () => '', max: 10, render: () => {} }).row().querySelector('[data-number-series="typed"]'), null, 'no type, no choice');
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('m.ifc','2026-12-22T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCDOORTYPE('2O2Fr$t4X7Zf8NOew3FLTA',$,'D09 v\\X2\\00E4\\X0\\nster',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);", "#2=IFCDOORTYPE('2O2Fr$t4X7Zf8NOew3FLTB',$,$,$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);",
      "#3=IFCRELDEFINESBYTYPE('2O2Fr$t4X7Zf8NOew3FLTC',$,$,$,(#20,#21),#1);", "#4=IFCRELDEFINESBYTYPE('2O2Fr$t4X7Zf8NOew3FLTD',$,$,$,(#22),#2);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    assert.deepEqual(await D.require('data/ifc-step').typeNames(new TextEncoder().encode(text), [21, 22, 23]), [[21, 'D09 vänster']], 'one asked for with a type that has a name');
  }, 30000);
})();
