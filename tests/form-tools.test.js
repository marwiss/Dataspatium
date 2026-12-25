// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The hand's ways to the forms of core 1.57.0 (P-672): Hörn och fogar, Beskär and Markhöjd (ui/bearbeta/form-tools), a wall that
 * leans or is drawn as an arc, a slab with falls to drains and a beam along a line of points (ui/bearbeta/model-tools), and the
 * measures of Ändra (ui/bearbeta/measure-fields).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));

  /** The tools over a plan seen from above, a pixel a decimetre; `more` adds to the view, `given` to what the tools are given. */
  function toolsOf(more = {}, given = {}) {
    const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools');
    const cs = writeTools.create('forms');
    const view = Object.assign({ tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null,
      select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } }, more);
    const bar = tools.create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args) }, given));
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return { bar, view, cs, q, op: () => cs.ops[cs.ops.length - 1], click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); },
      key: (key) => bar.tool.key(new KeyboardEvent('keydown', { key })), set: (sel, value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('change')); },
      error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('form tools: Hörn och fogar joins two walls as chosen, or every corner of the walls marked, and Beskär clips by the element clicked last', async (assert) => {
    await ai();
    let under = /** @type {any} */ (null);
    const x = toolsOf({ pickAt: () => under });
    try {
      x.bar.use('join');
      assert.equal(x.hint(), 'model.edit.join.pick');
      under = 11; x.click([0, 0]);
      assert.deepEqual([x.view.picked, x.hint()], [[11], 'model.edit.join.second']);
      x.click([0, 0]);
      assert.equal(x.cs.ops.length, 0, 'the same wall again is no second one');
      under = 12; x.click([5, 5]);
      assert.deepEqual([x.op().tool, x.op().ids, x.op().join, x.hint()], ['join_walls', [11, 12], 'mitre', 'model.edit.join.pick']);
      x.set('[data-model-tools-form="join.kind"]', 'tee');
      under = 13; x.click([0, 0]); under = 14; x.click([5, 5]);
      assert.deepEqual([x.op().ids, x.op().join], [[13, 14], 'tee']);
      // The end that moves is the one nearest the click, where the plan knows the walls' axes (P-436).
      x.set('[data-model-tools-form="join.ends"]', 'click');
      under = 13; x.click([0, 0]);
      assert.equal(x.error(), D.require('ui/i18n').t('model.edit.join.ends.plan'), 'in 3D the plan is asked for');
      x.view.axisOf = (id) => (id === 13 ? [[0, 0], [6, 0]] : [[6, 1], [6, 5]]);
      x.set('[data-model-tools-form="join.kind"]', 'butt');
      under = 13; x.click([50, 0]); under = 14; x.click([60, 12]);
      assert.deepEqual([x.op().join, x.op().ends], ['butt', ['end', 'start']]);
      // Which wall runs through: the core lets the first of ids do so (P-436).
      x.set('[data-model-tools-form="join.through"]', 'second');
      under = 13; x.click([50, 0]); under = 14; x.click([60, 12]);
      assert.deepEqual([x.op().join, x.op().ids, x.op().ends], ['butt', [14, 13], ['start', 'end']]);
      x.set('[data-model-tools-form="join.kind"]', 'tee');
      under = 13; x.click([5, 0]); under = 14; x.click([60, 12]);
      assert.deepEqual([x.op().join, x.op().ends], ['tee', ['start', null]], 'only the first moves in a tee');
      x.set('[data-model-tools-form="join.kind"]', 'none');
      assert.equal(x.q('[data-model-tools-form="join.ends"]'), null, 'nothing moves when a joint is taken apart');
      x.bar.use('clip');
      under = 21; x.click([0, 0]); under = 30; x.click([5, 5]);
      assert.deepEqual([x.op().tool, x.op().ids, x.op().by, x.op().keep], ['clip_elements', [21], 30, 'below']);
      x.set('[data-model-tools-form="clip.keep"]', 'inside');
      under = 22; x.click([0, 0]); under = 30; x.click([5, 5]);
      assert.ok(x.op().ids[0] === 22 && !('keep' in x.op()), 'nothing kept by a side: what lies inside goes');
      under = 21; x.click([0, 0]);
      x.q('[data-model-tools-form="clip.remove"]').click();
      assert.deepEqual([x.op().ids, x.op().by, x.op().remove], [[21], null, true]);
    } finally { x.done(); }
  }, 30000);

  test('form tools: with walls marked, Hörn och fogar numbers their corners in the plan, and each may let another wall run through', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('corners'); let shown = /** @type {any} */ (null); let marked = [1, 2, 3, 4];
    const outlines = /** @type {any[]} */ ([]); const axes = [[1, 'A', [0, 0], [4, 0]], [2, 'B', [4, 0], [4, 3]], [3, 'C', [4, 3.05], [0, 3]], [4, 'D', [0, 3], [0, 1]], [9, 'E', [4, 0], [8, 0]]].map(([id, name, a, b]) => ({ id, guid: 'g' + id, type: 'IfcWall', name, pts: [a, b] }));
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => 1, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { shown = x; }, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, marked: () => marked, planOf: () => ({ axes, outlines }), add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel)); const op = () => cs.ops[cs.ops.length - 1];
    const set = (sel, value) => { const el = q(sel); el.value = value; el.dispatchEvent(new Event('change')); };
    try {
      bar.use('join');
      assert.equal(bar.el.querySelectorAll('[data-model-tools-corner-of]').length, 3, 'D ends short of A');
      assert.ok(q('[data-model-tools-corner-of="0"]').getAttribute('title').includes('A') && q('[data-model-tools-form="join.go"]'));
      set('[data-model-tools-form="join.kind"]', 'butt');
      assert.deepEqual(shown.labels.map((x) => x.text), ['1', '2', '3']);
      set('[data-model-tools-corner-of="0"]', 'second'); set('[data-model-tools-corner-of="2"]', 'none');
      assert.equal(q('[data-model-tools-corner-of="0"]').value, 'second');
      q('[data-model-tools-form="join.go"]').click();
      assert.deepEqual([op().ids, op().join, op().corners], [[1, 2, 3, 4], 'butt', [{ walls: [1, 2], join: 'butt', through: 2 }, { walls: [3, 4], join: 'none' }]]);
      const said = writeTools.describe(op()); assert.ok(said && !/ai\.change|undefined|\{/.test(said), said);
      // Drawn in the middle, a thick wall's axis ends half a wall from the other's, as the core reads corners; three that meet nowhere are told.
      const box = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]; const was = axes.slice();
      axes.splice(0, axes.length, ...[[1, 'A', [0, 0], [4, 0]], [2, 'B', [3.8, 0.1], [3.8, 3]], [4, 'D', [0, 6], [0, 9]]].map(([id, name, a, b]) => ({ id, guid: 'g' + id, type: 'IfcWall', name, pts: [a, b] })));
      marked = [1, 2, 4]; bar.render(); assert.equal(q('[data-model-tools-corner-of]'), null); assert.ok(q('[data-model-tools-form="join.nocorner"]'), 'no corner is said');
      outlines.push({ id: 1, rings: box(0, -0.2, 4, 0.2) }, { id: 2, rings: box(3.6, 0.1, 4, 3) }); bar.render();
      assert.ok(bar.el.querySelectorAll('[data-model-tools-corner-of]').length === 1 && !q('[data-model-tools-form="join.nocorner"]'), '0,22 m apart, 0,4 m thick');
      axes.splice(0, axes.length, ...was); outlines.length = 0;
      marked = [1, 9]; bar.render();
      assert.equal(q('[data-model-tools-corner-of]'), null, 'two in line have no corner');
      marked = [1, 2]; set('[data-model-tools-form="join.kind"]', 'mitre'); bar.tool.click(5, 0, {});
      assert.deepEqual([op().ids, op().join, op().corners], [[1, 2], 'mitre', undefined], 'nothing of its own: as the others');
      assert.equal(bar.el.textContent.includes('model.edit.join.'), false, t('model.edit.join.go'));
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('form tools: Markhöjd raises the ground at the point clicked in 3D, and gives a height in plan', async (assert) => {
    await ai();
    const x = toolsOf({ pickAt: () => 40, snapIn3d: (px, py) => ({ at: [px / 10, py / 10, 12.3], kind: 'on' }) });
    try {
      x.bar.use('ground'); x.click([20, 30]);
      assert.deepEqual(x.op(), { tool: 'edit_element', id: 40, heights: [[2, 3, 12.8]] });
      x.set('[data-model-tools-form="ground.lift"]', '-1'); x.click([20, 30]);
      assert.deepEqual(x.op().heights, [[2, 3, 11.3]]);
    } finally { x.done(); }
    const flat = toolsOf({ pickAt: () => 40 });
    try {
      flat.bar.use('ground'); flat.click([20, 30]);
      assert.deepEqual([flat.cs.ops.length, flat.error()], [0, D.require('ui/i18n').t('model.edit.ground.in3d')]);
      flat.set('[data-model-tools-form="ground.by"]', 'level'); flat.set('[data-model-tools-form="ground.level"]', '4.5'); flat.click([20, 30]);
      assert.deepEqual(flat.op().heights, [[2, 3, 4.5]]);
    } finally { flat.done(); }
    const bare = toolsOf({ pickAt: () => null });
    try { bare.bar.use('ground'); bare.click([20, 30]); assert.equal(bare.error(), D.require('ui/i18n').t('model.edit.ground.none'), 'no terrain to change'); } finally { bare.done(); }
    // A plan draws no terrain: the only one there is takes the height, whatever lies under the click.
    const list = [{ id: 77, name: 'Mark' }]; const plan = toolsOf({ pickAt: () => null }, { terrains: () => list });
    try {
      plan.bar.use('ground'); plan.set('[data-model-tools-form="ground.by"]', 'level'); plan.click([20, 30]); assert.equal(plan.op().id, 77);
      list.push({ id: 78, name: 'Mer mark' }); plan.click([20, 30]); assert.deepEqual([plan.cs.ops.length, plan.error()], [1, D.require('ui/i18n').t('model.edit.ground.many')]);
    } finally { plan.done(); }
  }, 30000);

  test('form tools: a wall is drawn as an arc or leaning, a slab falls to the drains clicked and a beam follows a line of points', async (assert) => {
    await ai();
    const x = toolsOf();
    try {
      x.bar.use('wall');
      x.set('[data-model-tools-bend]', 'arc');
      x.click([0, 0], [60, 0]);
      assert.deepEqual([x.cs.ops.length, x.hint()], [0, 'model.edit.wall.through']);
      x.click([30, 10]);
      assert.deepEqual([x.op().start, x.op().end, x.op().through], [[0, 0], [6, 0], [3, 1]]);
      const draft = D.require('viz/ol-storey').draftOf(x.op(), null);
      assert.ok(draft.length === 1 && draft[0].part.length > 10 && draft[0].part.some((p) => Math.abs(p[1] - 1) < 0.2), 'drawn as an arc before the preview');
      x.set('[data-model-tools-bend]', 'straight');
      x.set('[data-model-tools-lean]', '8');
      x.click([0, 50], [60, 50]);
      assert.deepEqual([x.op().slant, x.op().through === undefined], [8, true]);
      x.bar.use('slab');
      x.set('[data-model-tools-slope="kind"]', 'drains'); x.set('[data-model-tools-slope="fall"]', '2');
      x.click([0, 0], [80, 0], [80, 60], [0, 60], [0, 0]);
      assert.equal(x.hint(), 'model.edit.slab.drain.first');
      const n = x.cs.ops.length;
      x.click([20, 30], [60, 30]);
      assert.equal(x.cs.ops.length, n, 'the drains wait for Enter');
      x.key('Enter');
      assert.deepEqual([x.op().tool, x.op().falls], ['create_slab', { drains: [[2, 3], [6, 3]], fall: 2, depth: null, underside: 'level' }]);
      x.bar.use('beam');
      x.set('[data-model-tools-beam="way"]', 'path'); x.set('[data-model-tools-beam="z"]', '3');
      x.click([0, 0], [40, 0], [40, 30]);
      x.key('Enter');
      assert.deepEqual([x.op().ifc_class, x.op().shape.path], ['IfcBeam', [[0, 0, 3], [4, 0, 3], [4, 3, 3]]]);
      assert.equal(D.require('viz/ol-storey').draftOf(x.op(), null).length, 2, 'a band per stretch');
      assert.equal(x.error(), '');
    } finally { x.done(); }
  }, 30000);

  test('measure fields: each kind of element gives the measures the core reads, and only what changed goes into the step', async (assert) => {
    await ai();
    const fields = D.require('ui/bearbeta/measure-fields'); const forms = D.require('ui/bearbeta/form-tools');
    /** The fields of an element, and a way to fill one in. */
    const of = (parameters) => {
      const f = fields.create({ parameters, render: () => {} }); let rows = f.rows();
      const at = (key) => rows.find((r) => r.getAttribute('data-element-edit-measure') === key);
      return { keys: () => rows.map((r) => r.getAttribute('data-element-edit-measure')), at, edit: () => f.edit(), set: (key, v) => { const el = at(key); if (!el) throw new Error('no ' + key); el.value = String(v); el.dispatchEvent(new Event('change')); rows = f.rows(); }, press: (key) => { at(key).click(); rows = f.rows(); } };
    };
    const wall = of({ kind: 'wall', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3 });
    assert.deepEqual([wall.keys(), wall.edit()], [['arc', 'slant'], { edit: {} }]);
    wall.set('slant', '-5'); assert.deepEqual(wall.edit().edit, { slant: -5 });
    wall.set('slant', '80'); assert.ok(wall.edit().error);
    const arc = of({ kind: 'wall', start: [0, 0], end: [6, 0], through: [3, 1], thickness: 0.2, height: 3 });
    assert.deepEqual([arc.keys(), arc.edit()], [['arc', 'straight'], { edit: {} }]);
    arc.set('arc', '1,5'); assert.deepEqual(arc.edit().edit, { through: [3, 1.5] });
    arc.press('straight'); assert.deepEqual(arc.edit().edit, { straight: true }, 'Räta ut väggen (P-696)');
    const raised = of({ kind: 'wall', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3, base: 0 });
    raised.set('base', '-0,3'); assert.deepEqual(raised.edit().edit, { base: -0.3 });
    const p = forms.throughOf([1, 1], [5, 4], -0.7); assert.ok(Math.abs(forms.heightOf([1, 1], [5, 4], p) + 0.7) < 1e-5);
    const slab = of({ kind: 'slab', outline: [[0, 0], [4, 0], [4, 3]], top: 0, thickness: 0.2 });
    slab.set('top', '-0,15'); slab.set('slope', '2'); slab.set('direction', '90');
    assert.deepEqual(slab.edit().edit, { top: -0.15, slope: { direction: 90, angle: 2, rise: null, at: null } });
    // Falls on a slab that stands, changed and taken away (P-695, P-696).
    const wet = of({ kind: 'slab', outline: [[0, 0], [4, 0], [4, 3]], top: 0, thickness: 0.2 });
    wet.set('drains', '2; 1'); wet.set('fall', '1,5'); assert.deepEqual(wet.edit().edit, { falls: { drains: [[2, 1]], fall: 1.5, depth: null, underside: null } });
    wet.set('drains', '2; x'); assert.ok(wet.edit().error);
    const bath = of({ kind: 'slab', outline: [[0, 0], [4, 0], [4, 3]], top: 0, thickness: 0.2, falls: { drains: [[2, 1]], fall: null, depth: 0.03, underside: 'level' } });
    assert.deepEqual([bath.keys().includes('fall'), bath.edit()], [false, { edit: {} }]);
    bath.set('falldepth', '0,04'); assert.deepEqual(bath.edit().edit, { falls: { drains: [[2, 1]], fall: null, depth: 0.04, underside: 'level' } });
    bath.set('drains', ''); assert.deepEqual(bath.edit().edit, { level: true });
    // A column's section, height and foot, and a plate's corners (P-686).
    const column = of({ kind: 'shape', ifc_class: 'IfcColumn', along: 'z', base: 0, shape: { profile: 'rectangle', x: 0.3, y: 0.4, depth: 3, section: null }, outline: null });
    assert.deepEqual([column.keys(), column.edit()], [['section', 'x', 'y', 'long', 'base'], { edit: {} }]);
    column.set('x', '0,45'); column.set('long', '3,2'); column.set('base', '-0,2'); assert.deepEqual(column.edit().edit, { base: -0.2, shape: { depth: 3.2, x: 0.45 } });
    const beam = of({ kind: 'shape', ifc_class: 'IfcBeam', along: 'x', base: 2.7, shape: { profile: 'rectangle', x: 0.1, y: 0.3, depth: 4, section: null, line: 'middle' }, outline: null });
    beam.set('line', 'top');
    assert.deepEqual(beam.edit(), { edit: { shape: { line: 'top' } } }, 'the height counted to the top');
    const round = of({ kind: 'shape', ifc_class: 'IfcColumn', along: 'z', base: 0, shape: { profile: 'rectangle', x: 0.3, y: 0.4, depth: 3 } });
    round.set('section', 'circle'); assert.ok(round.edit().error, 'the new section needs its measures');
    round.set('radius', '0,2'); assert.deepEqual(round.edit().edit, { shape: { profile: 'circle', radius: 0.2 } });
    const plate = of({ kind: 'shape', ifc_class: 'IfcPlate', along: 'z', base: 0.1, shape: { profile: 'polygon', depth: 0.02 }, outline: [[0, 0], [1, 0], [1, 1]] });
    plate.set('outline', '0; 0 / 2; 0 / 1; 1'); assert.deepEqual(plate.edit().edit, { outline: [[0, 0], [2, 0], [1, 1]] });
    const hole = of({ kind: 'opening', slab: 7, outline: [[0, 0], [1, 0], [1, 1], [0, 1]], depth: null, side: null });
    assert.deepEqual(hole.keys(), ['outline'], 'through the slab: no depth');
    hole.set('outline', '0; 0 / 2; 0 / 2; 1,5'); assert.deepEqual(hole.edit().edit, { outline: [[0, 0], [2, 0], [2, 1.5]] });
    hole.set('outline', '0; 0 / 2'); assert.ok(hole.edit().error);
    const roof = of({ kind: 'roof', shape: 'gable', pitch: 30, overhang: 0.4, base: 2.7, outline: [[0, 0], [10, 0], [10, 6], [0, 6]] });
    assert.deepEqual(fields.pitchesOf({ shape: 'gable', pitch: 30, outline: [[0, 0], [10, 0], [10, 6], [0, 6]] }), [30, null, 30, null]);
    roof.press('pitches'); assert.deepEqual(roof.edit(), { edit: {} }, 'opened and left as it was');
    roof.set('pitch:0', '40'); assert.deepEqual(roof.edit().edit, { pitches: [40, null, 30, null] });
    const stair = of({ kind: 'stair', start: [0, 0], end: [4, 0], base: 0, width: 1, stair: { risers: 16, riser_height: 0.17, tread_length: 0.27, thickness: 0.2, landing: null, turn: null, first: null, angle: null } });
    assert.deepEqual(stair.edit(), { edit: {} });
    stair.set('risers', '17'); stair.set('width', '1,2'); stair.set('landing', '1');
    assert.deepEqual(stair.edit().edit, { width: 1.2, stair: { risers: 17, landing: 1 } });
    stair.set('turn', 'left'); assert.deepEqual(stair.edit().edit.stair, { risers: 17, landing: 1, turn: 'left', angle: 90 });
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('measures');
    for (const x of [arc, roof, stair, raised, bath, column, round, plate]) { const out = writeTools.call(cs, 'edit_element', Object.assign({ id: 5 }, x.edit().edit)); assert.ok(out.ok, JSON.stringify(out)); }
  }, 30000);

  test('form tools: the corner of two walls drawn after each other is joined as chosen, in the same change as the last of them (P-436)', async (assert) => {
    await ai();
    /** The walls of the model on the storey: id, class and ends. */ let axes = /** @type {any[]} */ ([]);
    const x = toolsOf({}, { planOf: () => ({ axes: axes.map(([id, type, a, b]) => ({ id, type, pts: [a, b] })), outlines: [], grids: [], fills: [], voids: [], dimensions: [] }) });
    const joins = () => x.cs.ops.filter((o) => o.tool === 'join_walls').map((o) => [o.ids, o.join, o.ends || null]);
    const pick = (v) => { x.bar.finish(); x.set('[data-model-tools-corner]', v); };
    const wipe = () => { x.bar.finish(); while (x.cs.ops.length) x.bar.undo(); x.bar.finish(); };
    try {
      x.bar.use('wall');
      assert.ok(x.q('[data-model-tools-corner]').getAttribute('title'));
      x.click([0, 0], [50, 0], [50, 40]);
      assert.deepEqual([x.cs.ops.length, joins()], [2, []], 'the core joins them itself');
      wipe(); pick('before');
      x.click([0, 0], [50, 0], [80, 0], [80, 40]);
      let refs = x.cs.ops.filter((o) => o.tool === 'create_wall').map((o) => o.ref);
      assert.deepEqual(joins(), [[[refs[1], refs[2]], 'butt', ['end', 'start']]], 'two in line have no corner');
      x.bar.undo();
      assert.equal(x.cs.ops.length, 2, 'Ångra takes the wall and its joint');
      x.bar.redo();
      assert.deepEqual([x.cs.ops.length, joins().length], [4, 1], 'and Gör om makes both');
      wipe(); pick('new');
      x.click([0, 0], [50, 0], [50, 40], [0, 0]);
      refs = x.cs.ops.filter((o) => o.tool === 'create_wall').map((o) => o.ref);
      assert.deepEqual(joins(), [[[refs[1], refs[0]], 'butt', ['start', 'end']], [[refs[2], refs[1]], 'butt', ['start', 'end']], [[refs[2], refs[0]], 'butt', ['end', 'start']]], 'the ring closes with the last wall, which is the new one');
      wipe(); pick('none');
      x.click([0, 0], [50, 0], [50, 40]);
      assert.deepEqual([joins().length, joins()[0][1], joins()[0][2]], [1, 'none', null]);
      // Kept apart from the walls that stood there too: the one it ends at and the one that ends at it, not the one along it or the slab.
      wipe(); axes = [[71, 'IfcWall', [0, 0], [10, 0]], [72, 'IfcWallStandardCase', [6, 5], [5.1, 3]], [73, 'IfcWall', [5, 9], [5, 6.02]], [74, 'IfcSlab', [0, 6], [10, 6]], [75, 'IfcWall', [8, 1], [8, 6]]];
      x.click([50, 60], [50, 0]);
      refs = x.cs.ops.filter((o) => o.tool === 'create_wall').map((o) => o.ref);
      assert.deepEqual(joins(), [[[refs[0], 71], 'none', null], [[refs[0], 72], 'none', null]]);
      x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'Ångra takes them with the wall'); axes = [];
      // Drawn along a face, the walls are made together, their corners as well.
      wipe(); pick('mitre'); x.set('[data-model-tools-line]', 'left');
      x.click([0, 0], [50, 0], [50, -40], [0, -40], [0, 0]);
      assert.deepEqual([x.cs.ops.filter((o) => o.tool === 'create_wall').length, joins().map((j) => j[1])], [4, ['mitre', 'mitre', 'mitre', 'mitre']]);
      assert.equal(x.error(), '');
    } finally { x.done(); }
  }, 30000);
})();
