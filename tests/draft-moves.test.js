// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the change set's steps as they stand when all are done (data/draft-moves: moved, turned, mirrored, copied and deleted, and
 * elements whose shape is their type's), of Kopiera to other storeys (core 1.67.0, P-812), of a beam with one end higher (P-821), and
 * of the core's note about a field it does without (P-831).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const box = (more) => Object.assign({ tool: 'create_element', ref: 'new-1', storey: 'Plan 1', ifc_class: 'IfcFurniture', at: [1, 1], z: 0, rotation: 0, shape: { profile: 'rectangle', x: 1, y: 0.5, radius: null, outline: null, depth: 0.9, along: 'z' } }, more);

  test('draft moves: a step stands where the later ones leave it, copied with a copy and gone when deleted, and the steps given stay', async (assert) => {
    await ai();
    const { settled } = D.require('data/draft-moves'); const made = (ops, types) => settled(ops, types).filter((o) => o.tool.startsWith('create_'));
    const first = box({});
    const got = made([first, { tool: 'rotate_elements', ids: ['new-1'], angle: 90, about: [0, 0] }, { tool: 'transform_elements', ids: ['new-1'], dx: 3, dy: 0, dz: 0.5 }]);
    assert.deepEqual(got.map((o) => [o.at, o.rotation, o.z]), [[[2, 1], 90, 0.5]]);
    assert.deepEqual([first.at, first.rotation, first.z], [[1, 1], 0, 0]);
    assert.deepEqual(made([box({}), { tool: 'mirror_elements', ids: ['new-1'], start: [0, 0], end: [0, 5] }]).map((o) => [o.at, o.rotation]), [[[-1, 1], 180]]);
    assert.deepEqual(made([box({}), { tool: 'delete_elements', ids: ['new-1'] }]), []);
    const wall = { tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3 };
    assert.deepEqual(made([wall, { tool: 'copy_elements', ids: ['new-1'], dx: 0, dy: 1, dz: 0, storeys: ['Plan 2', 'Plan 3'], refs: ['new-2', 'new-3'] }, { tool: 'transform_elements', ids: ['new-3'], dx: 1, dy: 0, dz: 0 }]).map((o) => [o.ref, o.storey, o.start, o.end]),
      [['new-1', 'Plan 1', [0, 0], [4, 0]], ['new-2', 'Plan 2', [0, 1], [4, 1]], ['new-3', 'Plan 3', [1, 1], [5, 1]]]);
    const beam = box({ ifc_class: 'IfcBeam', at: null, z: null, rotation: null, shape: { profile: 'rectangle', x: 0.1, y: 0.2, path: [[0, 0, 2], [4, 0, 3]] } });
    assert.deepEqual(made([beam, { tool: 'transform_elements', ids: ['new-1'], dx: 1, dy: 0, dz: 1 }])[0].shape.path, [[1, 0, 3], [5, 0, 4]]);
  }, 30000);

  test('draft moves: an element of a type is drawn with the shape the type was made of, or for the file\'s own the size in its name', async (assert) => {
    await ai();
    const { settled, sizeOf } = D.require('data/draft-moves');
    const pan = box({ ifc_class: 'IfcSanitaryTerminal', predefined_type: 'TOILETPAN', at: null, shape: { profile: 'polygon', outline: [[-0.2, 0], [0.2, 0], [0.2, 0.6], [-0.2, 0.6]], depth: 0.4, along: 'z' } });
    const next = settled([pan, { tool: 'define_type_from_element', ref: 'new-2', id: 'new-1', name: 'WC' }, { tool: 'transform_elements', ids: ['new-1'], dx: 9, dy: 0, dz: 0 }, box({ ref: 'new-3', type: 'new-2', shape: null, at: [5, 5], rotation: 180 })]).filter((o) => o.ref === 'new-3')[0];
    assert.deepEqual([next.shape.outline, next.at, next.predefined_type], [[[5.2, 5], [4.8, 5], [4.8, 4.4], [5.2, 4.4]], null, 'TOILETPAN'], 'the pan as it was drawn, not where the first one went');
    assert.deepEqual(sizeOf('Tvättställ 600 × 450 × 150 mm'), [0.6, 0.45, 0.15]);
    assert.equal(sizeOf('Tvättställ'), null);
    const own = settled([box({ type: 'GUID', shape: null, at: [2, 2] })], [{ ref: 'GUID', name: 'Bänkskåp 600 × 600 × 860 mm' }])[0];
    assert.deepEqual(own.shape.outline, [[1.7, 1.7], [2.3, 1.7], [2.3, 2.3], [1.7, 2.3]]);
    assert.equal(settled([box({ type: 'GUID', shape: null })], [])[0].shape, null, 'a type nobody knows the size of waits for the preview');
  }, 30000);

  test('model tools: Kopiera copies to the storeys ticked, at once or moved by two points, with a ref per copy; Balk lies with its other end higher (P-812, P-821)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const tools = D.require('ui/bearbeta/model-tools'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => 42, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(x) { this.tool = x; } };
    const bar = tools.create({ handle: () => view, storeys: () => ['Plan 1', 'Plan 2', 'Plan 3'].map((name, i) => ({ name, elevation: 3 * i })), ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => [] });
    document.body.appendChild(bar.el); const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel)); const last = () => cs.ops[cs.ops.length - 1];
    try {
      bar.use('copy');
      assert.equal(bar.el.querySelectorAll('[data-model-tools-copy-storey]').length, 2, 'the other storeys');
      assert.equal(q('[data-model-tools-copy-storeys-do]'), null);
      for (const name of ['Plan 2', 'Plan 3']) { const el = q(`[data-model-tools-copy-storey="${name}"]`); el.checked = true; el.dispatchEvent(new Event('change')); }
      assert.ok(q('[data-model-tools-copy-storeys-do]').hasAttribute('disabled'), 'nothing to copy yet');
      bar.tool.click(30, 0, {});
      q('[data-model-tools-copy-storeys-do]').click();
      assert.deepEqual([last().tool, last().ids, last().dx, last().dy, last().storeys, last().refs], ['copy_elements', [42], 0, 0, ['Plan 2', 'Plan 3'], ['new-1', 'new-2']]);
      assert.equal(writeTools.describe(last()), t('ai.change.copy_elements.storeys', { ids: '42', storeys: 'Plan 2, Plan 3' }));
      for (const p of [[30, 0], [10, 0], [10, 80]]) bar.tool.click(p[0], p[1], {});
      assert.deepEqual([last().dy, last().storeys, last().refs], [8, ['Plan 2', 'Plan 3'], ['new-3', 'new-4']]);
      assert.ok(writeTools.call(cs, 'copy_elements', { ids: [42], storeys: ['Plan 2', 'Plan 2'] }).error);
      bar.use('beam');
      const rise = q('[data-model-tools-beam="rise"]'); rise.value = '0.5'; rise.dispatchEvent(new Event('change'));
      const z = q('[data-model-tools-beam="z"]'); z.value = '2'; z.dispatchEvent(new Event('change'));
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.deepEqual([last().ifc_class, last().shape.path, last().shape.depth, last().at], ['IfcBeam', [[0, 0, 2], [4, 0, 2.5]], null, null]);
      assert.ok(!/undefined|\{\w+\}|ai\.change/.test(writeTools.describe(last())), writeTools.describe(last()));
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('copies: a step of more copies than a step may make is told apart into several with the same copies and refs, and one whose elements are too many together is not (P-894)', async (assert) => {
    await ai();
    const many = D.require('ai/many-steps'); const writeTools = D.require('ai/write-tools'); const { settled } = D.require('data/draft-moves');
    const refs = (n, from = 1) => Array.from({ length: n }, (_, i) => `new-${from + i}`);
    // To storeys: some of them at a time, and every copy keeps its ref, storey and place.
    const wall = (ref, y) => ({ tool: 'create_wall', ref, name: ref, storey: 'Plan 1', start: [0, y], end: [4, y], thickness: 0.2, height: 3 });
    const up = { tool: 'copy_elements', ids: ['new-1', 'new-2'], dx: 1, dy: 0, dz: 0, storeys: ['A', 'B', 'C', 'D', 'E'], refs: refs(10, 3), app: { by: 'hand' } };
    const ups = many.split(up, 5);
    assert.deepEqual(ups.map((op) => [op.storeys, op.refs, op.dx, op.app.by]), [[['A', 'B'], refs(4, 3), 1, 'hand'], [['C', 'D'], refs(4, 7), 1, 'hand'], [['E'], refs(2, 11), 1, 'hand']]);
    const drawn = (ops) => settled([wall('new-1', 0), wall('new-2', 1), ...ops]).filter((op) => op.tool === 'create_wall').map((op) => [op.ref, op.name, op.storey, op.start]);
    assert.deepEqual(drawn(ups), drawn([up]), 'the same copies');
    // A row goes on from the last copies, whose whole is the assembly already.
    const row = { tool: 'array_elements', ids: [7, 8], count: 8, dx: 2, dy: 0, dz: 0, assembly: 9, refs: refs(14) };
    const rows = many.split(row, 6);
    assert.deepEqual(rows.map((op) => [op.ids, op.count, op.assembly]), [[[7, 8], 4, 9], [['new-5', 'new-6'], 4, null], [['new-11', 'new-12'], 2, null]]);
    assert.deepEqual(rows.flatMap((op) => op.refs), row.refs);
    /** Each ref with the element it copies and how far off it stands. */
    const placed = (ops) => { const at = new Map([[7, [7, 0]], [8, [8, 0]]]); for (const op of ops) for (let k = 1; k < op.count; k++) op.ids.forEach((id, i) => at.set(op.refs[(k - 1) * op.ids.length + i], [at.get(id)[0], at.get(id)[1] + k * op.dx])); return Array.from(at); };
    assert.deepEqual(placed(rows), placed([row]), 'the same elements in the same places');
    assert.equal(many.split(row, 1), null, 'two elements copied together are not parted');
    assert.deepEqual([many.split(up, 10), many.copies({ tool: 'copy_elements', ids: [1, 2] }), many.copies({ tool: 'create_wall' })], [[up], 2, 0]);
    // Before the step is made: each part's arguments from the refs the one before it gave, all accepted by the write tools.
    const cs = writeTools.create('build'); const args = { ids: [1, 2, 3], count: 200, dx: 1, dy: 0, dz: 0, assembly: null };
    assert.ok(/at most 500 copies/.test(writeTools.call(cs, 'array_elements', args).error));
    let before = [];
    for (const part of many.parts('array_elements', args)) { const out = writeTools.call(cs, 'array_elements', part(before)); assert.ok(!out.error, String(out.error)); before = out.refs; }
    assert.deepEqual([cs.ops.length, cs.refs, cs.ops[1].ids, cs.ops[1].count], [2, 597, ['new-496', 'new-497', 'new-498'], 34]);
    assert.equal(many.parts('array_elements', Object.assign({}, args, { count: 5 })), null, 'small enough');
  }, 30000);

  test('model tools: Upprepa says that a row makes more copies than a step may, and Dela i steg makes them in several that Ångra takes back together (P-894)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const tools = D.require('ui/bearbeta/model-tools'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => 42, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(x) { this.tool = x; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => [42, 43, 44] });
    document.body.appendChild(bar.el); const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    try {
      bar.use('array');
      bar.state.array.count = 200; bar.state.picked = 42; bar.state.group = [42, 43, 44];
      bar.tool.click(0, 0, {}); bar.tool.click(10, 0, {});
      assert.equal(cs.ops.length, 0);
      assert.equal(q('[data-model-tools-error]').textContent, t('core.err.copies', { most: '500', n: '597' }));
      const offer = q('[data-model-tools-split]');
      assert.ok(offer && offer.textContent.includes(t('model.edit.copies.split', { n: 2 })), 'the offer beside the words');
      offer.click();
      assert.deepEqual(cs.ops.map((op) => [op.tool, op.ids, op.count]), [['array_elements', [42, 43, 44], 167], ['array_elements', ['new-496', 'new-497', 'new-498'], 34]]);
      assert.ok(!q('[data-model-tools-error]') && !q('[data-model-tools-split]'), 'said and done');
      bar.undo();
      assert.deepEqual([cs.ops.length, cs.refs], [0, 0], 'taken back together');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('core words: the note of a field given and not used, and a door whose opening is not known (P-831, P-798)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const words = D.require('ai/core-words');
    assert.equal(words.noteOf('create_element: at and rotation given but not used here: a polygon\'s outline lies in the storey\'s plane as it is'), t('core.note.unused', { tool: 'create_element', fields: 'at and rotation' }));
    assert.equal(words.noteOf('define_type: width, height given but not used here'), t('core.note.unused', { tool: 'define_type', fields: 'width, height' }));
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    assert.ok(!writeTools.call(cs, 'define_type', { kind: 'door', name: 'D1', layers: null, operation: 'NOTDEFINED', width: 0.9, height: 2.1 }).error);
    assert.equal(cs.ops[0].operation, 'NOTDEFINED');
  }, 30000);

  // Two walls of the file on one line, the second drawn the other way, and one across them.
  const PLAN = { axes: [[1, 'gA', [[0, 0], [3, 0]]], [2, 'gB', [[5, 0], [3, 0]]], [3, 'gC', [[1, 2], [1, 6]]]].map(([id, guid, pts]) => ({ id, guid, type: 'IfcWall', pts })),
    outlines: [[1, 0, -0.1, 3, 0.1], [2, 3, -0.1, 5, 0.1], [3, 0.9, 2, 1.1, 6]].map(([id, a, b, c, d]) => ({ id, type: 'IfcWall', top: 3, rings: [[[a, b], [c, b], [c, d], [a, d]]] })) };

  test('draft moves: copies and rows of the file\'s own walls stand in the plan before the core has made them, and the walls themselves are not drawn twice (P-1518, G237)', async (assert) => {
    await ai();
    const { settled } = D.require('data/draft-moves'); const made = (/** @type {any[]} */ ops) => settled(ops, [], PLAN).filter((/** @type {any} */ o) => o.tool.startsWith('create_')).map((/** @type {any} */ o) => [o.ref, o.start, o.end, o.thickness, o.height, o.here]);
    assert.deepEqual(made([{ tool: 'copy_elements', ids: ['gA'], dx: 0, dy: -3, dz: 0, refs: ['new-1'] }]), [['new-1', [0, -3], [3, -3], 0.2, 3, true]]);
    assert.deepEqual(made([{ tool: 'array_elements', ids: [1], count: 3, dx: 0, dy: 1.5, dz: 0, refs: ['new-1', 'new-2'] }]).map((x) => x[1]), [[0, 1.5], [0, 3]]);
    assert.deepEqual(made([{ tool: 'transform_elements', ids: ['gA'], dx: 1, dy: 0, dz: 0 }]), [], 'a wall moved is the plan\'s own');
  });

  test('model tools: Vrid takes a typed number as its angle, Dela one as the distance from the nearer end, and what cannot be joined is said with the wall still taken (P-1518, G241-G246)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const tools = D.require('ui/bearbeta/model-tools'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const axes = new Map(PLAN.axes.map((a) => [a.id, a.pts])); let hit = /** @type {any} */ (null);
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => hit, axisOf: (id) => axes.get(id) || null, typeOf: () => 'IfcWall', spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(x) { this.tool = x; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => [], planOf: () => PLAN });
    document.body.appendChild(bar.el); const s = bar.state;
    const said = () => { const el = bar.el.querySelector('[data-model-tools-error]'); return el ? el.textContent : ''; };
    const pick = (/** @type {any} */ id, x = 0, y = 0) => { hit = id; bar.tool.click(x, y, {}); };
    const type = (/** @type {string} */ keys) => { for (const key of [...keys, 'Enter']) bar.tool.key({ key, preventDefault() {}, stopImmediatePropagation() {} }); };
    try {
      bar.use('merge'); pick(1); pick(3); assert.deepEqual([said(), s.picked], [t('model.edit.merge.line'), 1]); pick(1); assert.equal(said(), t('model.edit.merge.same'));
      pick(2); assert.deepEqual(cs.ops.map((op) => op.tool), ['mirror_elements', 'merge_walls'], 'the wall drawn the other way is turned round first'); assert.equal(said(), '');
      axes.set(2, [[4, 0], [6, 0]]); pick(1); pick(2); assert.equal(said(), t('model.edit.merge.apart')); assert.equal(cs.ops.length, 2);
      bar.use('align'); pick(1); pick(3); assert.equal(said(), t('model.edit.align.parallel')); pick(1); assert.equal(said(), t('model.edit.align.same')); assert.equal(cs.ops.length, 2);
      bar.use('rotate'); pick(1); hit = null; bar.tool.click(0, 0, {}); bar.tool.click(0, 0, {}); assert.equal(said(), t('model.edit.same'), 'the same point twice'); assert.ok(s.base && s.picked === 1);
      bar.tool.click(30, 0, {}); type('-60'); const turn = cs.ops[cs.ops.length - 1]; assert.deepEqual([turn.tool, Math.round(turn.angle * 100) / 100 % 360, turn.about], ['rotate_elements', -60, [0, 0]]);
      bar.use('split'); pick(1, 25, 0); s.hover = [2.5, 0]; type('1'); const cut = cs.ops[cs.ops.length - 1]; assert.deepEqual([cut.tool, cut.at], ['split_wall', 2], '1 m from the nearer end is 2 m from the start');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('core words: what the core says of walls that cannot be joined, aligned or taken up is said in the app\'s language (G245-G247)', async (assert) => {
    await ai();
    const words = D.require('ai/core-words');
    for (const text of ['walls A and B do not lie on one line', 'wall A is not parallel to wall B', 'wall A does not stand under slab B', 'A is not a slab: extend_walls extends walls to a slab']) { const got = words.wordsOf(text); assert.ok(got && got !== text && !/core\.err/.test(got), got); }
  });
})();
