// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a roof drawn after its ridge's height (P-963, data/roof-faces and ui/bearbeta/roof-ridge) and laid along the marked walls
 * (P-981, ui/bearbeta/edge-round): the pitch for each shape, what does not go, the eaves on the walls, and Tak's fields and steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  const read = async (/** @type {any} */ o) => (await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText(o)))).storeys[0];
  const box = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-4) => Math.abs(a - b) < d;
  const RAD = Math.PI / 180;

  test('roof ridge: the pitch takes the top of the roof, its thickness with it, to the height given, for each shape and direction (P-963)', async (assert) => {
    await ready(); const { pitchFor, riseOf, isConvex } = D.require('data/roof-faces'); const outline = box(0, 0, 10, 8);
    // How far in from the eaves the top lies: half the short side, or the whole of it with the overhang of a shed roof's upper side.
    const rises = /** @type {any[]} */ ([[{ shape: 'gable' }, 4], [{ shape: 'gable', direction: 90 }, 5], [{ shape: 'hip' }, 4], [{ shape: 'shed' }, 8.4], [{ shape: 'shed', direction: 0 }, 10.4], [{ shape: 'hip', outline: [[0, 0], [6, 0], [3, 3 * Math.sqrt(3)]] }, Math.sqrt(3)]]);
    for (const [more, rise] of rises) {
      const op = Object.assign({ outline, overhang: 0.4, thickness: 0.3 }, more); assert.ok(near(riseOf(op), rise), JSON.stringify(more) + ' ' + riseOf(op));
      for (const pitch of [5, 27, 45, 70]) { const ridge = 2.7 + rise * Math.tan(pitch * RAD) + 0.3 / Math.cos(pitch * RAD); assert.ok(near(pitchFor(op, { ridge, base: 2.7 }).pitch, pitch), `${JSON.stringify(more)} ${pitch}`); }
    }
    const op = { shape: 'gable', outline, overhang: 0.4, thickness: 0.3 };
    assert.deepEqual([pitchFor(op, { ridge: 3, base: 2.7 }).no, pitchFor(op, { ridge: 30, base: 2.7 }).no], ['low', 'high']); assert.ok(near(pitchFor(op, { ridge: 2.9, base: 2.7 }).at, 3), 'the lowest that goes is said');
    assert.deepEqual([isConvex(outline), isConvex([[0, 0], [10, 0], [10, 4], [5, 4], [5, 8], [0, 8]])], [true, false]);
  });

  test('roof ridge: the eaves lie on the walls of the storey and those drawn since, and a step that moves walls waits for the preview (P-963)', async (assert) => {
    await ready(); const { eavesOf } = D.require('ui/bearbeta/roof-ridge'); const wall = (/** @type {number|undefined} */ top) => ({ type: 'IfcWall', top, rings: [] });
    const plan = { outlines: [wall(2.4), wall(2.6), wall(undefined), { type: 'IfcColumn', top: 9, rings: [] }], axes: [] };
    assert.deepEqual([eavesOf(plan, [], 'P1'), eavesOf(plan, [{ tool: 'create_wall', storey: 'P1', height: 3, base: 0.1 }, { tool: 'create_wall', storey: 'P2', height: 5 }], 'P1'), eavesOf({ outlines: [], axes: [] }, [], 'P1')], [2.6, 3.1, 2.7]);
    assert.deepEqual([eavesOf(null, [], 'P1'), eavesOf(plan, [{ tool: 'extend_walls', ids: [1] }], 'P1'), eavesOf(plan, [{ tool: 'edit_element', id: 1, height: 3 }], 'P1'), eavesOf(plan, [{ tool: 'edit_element', id: 1, name: 'A' }], 'P1')], [null, null, null, 2.6]);
  });

  /** Tak's tool over the drawing house's storey, a unit a metre, with the write tools' change set. */
  async function tool(/** @type {any} */ o, /** @type {() => any[]} */ marked) {
    const st = await read(o); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, draftAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, pending: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked, setMarked() {}, render() {} });
    document.body.appendChild(bar.el); bar.use('roof');
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const field = (/** @type {string} */ key) => q(`[data-model-tools-roof="${key}"]`);
    return { st, cs, bar, q, field, set: (/** @type {string} */ key, /** @type {string} */ v) => { const el = field(key); el.value = v; el.dispatchEvent(new Event('change')); }, error: () => (q('[data-model-tools-error]') || { textContent: '' }).textContent,
      draw: (/** @type {number[][]} */ ring) => { for (const [x, y] of ring.concat([ring[0]])) bar.tool.click(x, y, {}); }, last: () => cs.ops[cs.ops.length - 1], done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('roof ridge: Tak takes the ridge\'s height, says the pitch it gives, and keeps the outline while the height does not go (P-963)', async (assert) => {
    await ready(); const x = await tool({ arc: true }, () => []); const outline = box(0, 0, 10, 8); const rise = (/** @type {number} */ pitch) => 4 * Math.tan(pitch * RAD) + 0.25 / Math.cos(pitch * RAD);
    try {
      assert.ok(x.field('pitch') && !x.field('top'), 'the pitch is asked for first'); x.set('by', 'ridge'); assert.ok(!x.field('pitch') && x.field('top'));
      x.draw(outline); assert.equal(x.error(), t('model.edit.roof.top.err.none')); assert.deepEqual([x.cs.ops.length, x.bar.state.outline.length], [0, 4], 'the outline waits');
      x.set('top', '2.8'); x.bar.tool.click(0, 0, {}); assert.ok(/2[.,]85/.test(x.error()), 'the lowest that goes: ' + x.error()); assert.equal(x.cs.ops.length, 0);
      x.set('top', '5'); x.bar.tool.click(0, 0, {}); assert.equal(x.error(), ''); assert.equal(x.cs.ops.length, 1); const op = x.last();
      assert.deepEqual([op.tool, op.shape, op.base], ['create_roof', 'gable', 2.6], 'the eaves on the walls, written in the step'); assert.ok(near(2.6 + rise(op.pitch), 5), 'pitch ' + op.pitch);
      assert.equal(x.field('found').textContent, t('model.edit.roof.found', { angle: D.require('ui/i18n').formatNumber(op.pitch, { maximumFractionDigits: 1 }) })); assert.equal(x.bar.state.outline.length, 0);
      // The same from eaves typed; a roof with two pitches and a flat one have no ridge to give.
      x.set('base', '3'); x.set('top', '6'); x.draw(box(20, 0, 30, 8)); assert.equal(x.last().base, 3); assert.ok(near(3 + rise(x.last().pitch), 6));
      // An L drawn becomes a roof of two wings with their gables, whichever way it is drawn, as the core lays a gable roof (P-1107, catalogue 1.72.0).
      const ell = [[40, 0], [56, 0], [56, 8], [48, 8], [48, 16], [40, 16]]; x.draw(ell.slice().reverse()); assert.equal(x.error(), ''); const wing = x.last(); assert.deepEqual([x.cs.ops.length, wing.shape, wing.base, wing.outline.length, wing.pitches, wing.direction, wing.ridge].map((v) => v ?? null), [3, 'gable', 3, 6, null, null, null]);
      assert.ok(near(3 + rise(wing.pitch), 6), String(wing.pitch));
      x.draw([[60, 0], [76, 0], [78, 8], [68, 8], [68, 16], [60, 16]]); assert.equal(x.error(), t('edgeround.err.roof.gable')); assert.equal(x.cs.ops.length, 3); x.bar.use('roof'); x.bar.use('roof');
      // A mansard's ridge gives the pitch of its upper faces, from the break; a flat roof has no ridge to give.
      x.set('shape', 'mansard'); assert.ok(x.field('by') && x.field('top')); x.set('top', '7'); x.draw(box(80, 0, 90, 8)); assert.equal(x.error(), ''); const inset = 1.333; const upper = x.last().pitch;
      assert.ok(near(3 + inset * Math.tan(60 * RAD) + (4 - inset) * Math.tan(upper * RAD) + 0.25 / Math.cos(upper * RAD), 7), 'upper ' + upper);
      x.set('shape', 'flat'); assert.ok(!x.field('by') && !x.field('top') && !x.field('raise'));
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('roof ridge: over inner corners the roof is as high as the wings it is made of, and its walls are found by them (P-1107)', async (assert) => {
    await ready(); const { overWings, roofFaces } = D.require('data/roof-faces'); const { below } = D.require('data/gable-walls'); const ell = [[0, 0], [10, 0], [10, 4], [5, 4], [5, 8], [0, 8]]; const gables = [1, null, 1, 1, null, 1];
    const turned = ell.map(([x, y]) => [x * Math.cos(0.5) - y * Math.sin(0.5), x * Math.sin(0.5) + y * Math.cos(0.5)]); const cup = [[0, 0], [9, 0], [9, 9], [6, 9], [6, 3], [3, 3], [3, 9], [0, 9]];
    const high = (/** @type {any} */ ring, /** @type {any} */ p) => { const got = overWings(ring, p); return got && Math.round(got.rise * 1e4) / 1e4; };
    // The same as the core's own faces give.
    assert.deepEqual([high(ell, gables), high(ell, null), high(turned, gables), high(cup, null), high([[0, 0], [12, 0], [12, 6], [8, 6], [8, 7], [0, 7]], null)], [2.5, 2.5, 2.5, 1.5, 3.5]);
    assert.deepEqual([high([[0, 0], [10, 0], [10, 4], [5, 5], [5, 8], [0, 8]], null), high(ell, [1, 1])], [null, null], 'a slanting side is not guessed at');
    const got = overWings(ell, gables); assert.deepEqual([got.height([2.5, 8]), got.height([10, 2]), got.height([4, 3.5]), got.height([7, 6])].map((v) => (v === null ? null : Math.round(v * 1e6) / 1e6)), [2.5, 2, 1, null]);
    const wall = (/** @type {any} */ id, /** @type {number[]} */ a, /** @type {number[]} */ b) => ({ id, pts: [a, b], top: 2.7 }); const op = { shape: 'hip', outline: ell, pitches: gables.map((v) => v && 30) };
    assert.deepEqual(below(roofFaces(op, null), [wall('south', [0, 0.15], [10, 0.15]), wall('east', [9.85, 0], [9.85, 4]), wall('north', [0, 7.85], [5, 7.85]), wall('inner', [5, 3.85], [10, 3.85]), wall('across', [2.5, 0], [2.5, 4])], 2.7), ['east', 'north'], 'the ends of the wings');
    assert.equal(roofFaces(Object.assign({}, op, { pitches: [30, null, 40, 30, null, 30] }), null), null);
    // The core's own shapes over inner corners (catalogue 1.72.0): a gable roof is the same as the hip roof with its gables told.
    const planArea = (/** @type {any} */ got) => got && Math.round(got.faces.reduce((/** @type {number} */ s, /** @type {any} */ f) => s + Math.abs(D.require('data/roof-faces').area(f.ring)), 0) * 1e4) / 1e4; const roof = (/** @type {any} */ more) => roofFaces(Object.assign({ outline: ell, pitch: 30, overhang: 0.5 }, more), null);
    assert.deepEqual(['gable', 'hip', 'gambrel', 'mansard'].map((shape) => planArea(roof({ shape }))), Array(4).fill(79), 'the outline with its overhang, once'); assert.equal(planArea(roof({ shape: 'gable', overhang: 0 })), 60);
    assert.deepEqual(['gable', 'hip'].map((shape) => Math.round(/** @type {any} */ (roof({ shape })).height([10, 2]) * 1e4) / 1e4), [Math.round(2 * Math.tan(30 * RAD) * 1e4) / 1e4, 0], 'a gable ends as high as its ridge, a hip at the eaves');
    const slant = [[0, 0], [10, 0], [10, 4], [5, 5], [5, 8], [0, 8]]; assert.deepEqual(['gable', 'gambrel', 'hip'].map((shape) => roof({ shape, outline: slant })), [null, null, null]);
  });

  test('roof ridge: Tak lays the roof along the marked walls with one press, over an L with a pitch per side, and says what is missing (P-981)', async (assert) => {
    await ready(); const { roofNo } = D.require('ui/bearbeta/edge-round'); const ell = [[0, 0], [10, 0], [10, 4], [5, 4], [5, 8], [0, 8]];
    const cup = [[0, 0], [9, 0], [9, 9], [6, 9], [6, 3], [3, 3], [3, 9], [0, 9]]; const slant = [[0, 0], [10, 0], [10, 4], [5, 5], [5, 8], [0, 8]]; const three = [[0, 0], [6, 0], [3, 5]];
    for (const ring of [box(0, 0, 10, 8), ell, cup]) assert.deepEqual(['gable', 'hip', 'shed', 'gambrel', 'mansard', 'flat'].map((shape) => roofNo(shape, ring)), Array(6).fill(null), 'any shape over right angles');
    assert.deepEqual([slant, three].map((ring) => ['gable', 'gambrel', 'hip', 'mansard'].map((shape) => roofNo(shape, ring))), [['gable', 'gambrel', null, null], [null, 'gambrel', null, null]]);
    let marked = /** @type {any[]} */ ([]); const x = await tool({ arc: true }, () => marked); const idOf = (/** @type {string} */ name) => x.st.outlines.find((/** @type {any} */ o) => o.name === name).id;
    const go = () => { const b = x.q('[data-model-edge-round="roof"]'); (b.querySelector('button') || b).click(); }; const from = (/** @type {number[][]} */ ring) => { const i = ring.findIndex((p) => p[0] + p[1] < 0.001); return ring.slice(i).concat(ring.slice(0, i)); };
    try {
      go(); assert.deepEqual([x.error(), x.cs.ops.length], [t('edgeround.err.roof.none', { wall: '' }), 0]);
      marked = ['V1', 'V2', 'V3'].map(idOf); go(); assert.equal(x.error(), t('edgeround.err.open', { wall: 'V1' }));
      marked = ['V1', 'V2', 'V3', 'V4'].map(idOf); go(); assert.equal(x.error(), ''); assert.deepEqual([x.cs.ops.length, x.last().tool, x.last().storey, x.last().pitch, from(x.last().outline)], [1, 'create_roof', x.st.name, 30, box(0, 0, 10, 8)]);
      go(); assert.deepEqual([x.cs.ops.length, x.error()], [1, t('edgeround.err.roof.same', { wall: '' })], 'not twice');
      // With the ridge's height, and with the direction to be pointed out by two clicks.
      x.bar.undo(); assert.equal(x.cs.ops.length, 0); x.set('by', 'ridge'); x.set('top', '5'); go(); assert.equal(x.error(), ''); assert.ok(near(2.6 + 4 * Math.tan(x.last().pitch * RAD) + 0.25 / Math.cos(x.last().pitch * RAD), 5));
      x.bar.undo(); x.set('dir', 'pick'); go(); assert.equal(x.cs.ops.length, 0); x.bar.tool.click(0, 0, {}); x.bar.tool.click(0, 5, {}); assert.deepEqual([x.cs.ops.length, x.last().direction], [1, 90]); assert.ok(near(2.6 + 5 * Math.tan(x.last().pitch * RAD) + 0.25 / Math.cos(x.last().pitch * RAD), 5), 'the longer way up');
      // The gable walls go up with the roof when that is chosen, and Ångra takes both (P-1107).
      x.bar.undo(); x.set('dir', 'auto'); const raise = x.field('raise'); raise.checked = true; raise.dispatchEvent(new Event('change')); go();
      for (let i = 0; i < 200 && x.cs.ops.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 25));
      assert.deepEqual([x.cs.ops.length, x.last().tool, x.last().to, x.last().ids.length], [2, 'extend_walls', x.cs.ops[0].ref, 2], x.error()); x.bar.undo(); assert.equal(x.cs.ops.length, 0);
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('roof ridge: Ändra shows the ridge of a roof that is read and takes another height as the pitch, from the eaves and overhang the step gives (P-1181)', async (assert) => {
    await ready(); const { ridgeOf, edited } = D.require('ui/bearbeta/roof-ridge'); const p = { kind: 'roof', shape: 'gable', pitch: 30, overhang: 0.4, base: 2.7, outline: box(0, 0, 10, 8), thickness: 0.25, direction: 0 }; const top = (/** @type {number} */ pitch, /** @type {number} */ base) => base + 4 * Math.tan(pitch * RAD) + 0.25 / Math.cos(pitch * RAD);
    assert.ok(near(ridgeOf(p), top(30, 2.7), 6e-4), 'ridge ' + ridgeOf(p)); assert.ok(near(edited(p, {}, 6).pitch && top(edited(p, {}, 6).pitch, 2.7), 6)); assert.ok(near(top(edited(p, { base: 3 }, 6).pitch, 3), 6), 'from the eaves typed');
    for (const more of [{ shape: 'flat', pitch: 0 }, { shape: 'mansard' }, { thickness: undefined }, { outline: [[0, 0], [10, 0], [10, 4], [5, 5], [5, 8], [0, 8]] }]) assert.equal(ridgeOf(Object.assign({}, p, more)), null, JSON.stringify(more));
    assert.ok(near(ridgeOf(Object.assign({}, p, { outline: [[0, 0], [10, 0], [10, 4], [5, 4], [5, 8], [0, 8]] })), 2.7 + 2.5 * Math.tan(30 * RAD) + 0.25 / Math.cos(30 * RAD), 6e-4), 'the ridge of the widest wing');
    assert.equal(edited(p, { pitch: 40 }, 6).error, t('element.edit.ridge.both')); assert.ok(edited(p, {}, 2.8).error && edited(p, {}, 40).error, 'too low and too steep are said');
    // A roof with a pitch for each side: its height is the core's own, and another takes the sides steeper in the same measure (P-1200).
    const core = { kind: 'roof', shape: 'hip', pitch: null, overhang: 0.5, base: 2.5, thickness: 0.2, direction: null }; const ell = [[0, 0], [10, 0], [10, 4], [5, 4], [5, 9], [0, 9]]; const sided = (/** @type {any} */ outline, /** @type {any} */ pitches) => Object.assign({ outline, pitches }, core);
    for (const [q, height] of /** @type {any[]} */ ([[sided(ell, [30, null, 30, 30, null, 30]), 4.174], [sided(box(0, 0, 10, 8), [30, null, 45, null]), 5.711], [sided(box(0, 0, 10, 8), [30, 50, 30, 60]), 5.209], [sided(box(0, 0, 10, 8), [20, null, null, null]), 5.807], [sided(ell, [30, null, 40, 30, null, 30]), null]])) {
      assert.equal(ridgeOf(q), height, JSON.stringify(q.pitches)); const got = edited(q, {}, 6);
      if (height === null) { assert.equal(got.error, t('model.edit.roof.top.err.corner')); continue; }
      assert.deepEqual([ridgeOf(Object.assign({}, q, { pitches: got.pitches })), /** @type {any} */ (got.pitches).map((/** @type {any} */ v) => v === null)], [6, q.pitches.map((/** @type {any} */ v) => v === null)], 'the height, and the gables still gables');
    }
    const two = sided(box(0, 0, 10, 8), [30, null, 45, null]); assert.ok(edited(two, {}, 2.6).error && edited(two, {}, 60).error && edited(two, { pitches: [30, 30, 30, 30] }, 6).error);
    // The form, with Python stubbed.
    const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.editInfoOf; const library = D.require('data/class-library'); const books = library.libraries; library.libraries = async () => []; const made = /** @type {any[]} */ ([]); ifcOps.editInfoOf = async () => ({ parameters: Object.assign({ id: 9, name: 'Tak' }, p), types: [], templates: [], storeys: [], classes: [], systems: [] });
    try {
      const form = D.require('ui/bearbeta/element-edit').create({ datasetId: 'x', element: { id: 9, typ: 'IfcRoof', namn: 'Tak' }, add: async (/** @type {string} */ name, /** @type {any} */ args) => { made.push([name, args]); return { ok: true }; }, onDone: () => {} });
      for (let i = 0; form.state.loading && i < 300; i++) await new Promise((r) => setTimeout(r, 20));
      const el = form.el.querySelector('[data-element-edit-field="ridge"]'); assert.equal(el.value, String(ridgeOf(p)).replace('.', ',')); form.state.values.name = 'Tak 2'; await form.apply(); assert.deepEqual([made.length, made[0][0], 'pitch' in made[0][1]], [1, 'edit_element', false], 'the ridge as it was changes nothing: ' + form.state.error);
      made.length = 0; form.state.values.ridge = '6'; await form.apply(); assert.ok(made.length === 1 && near(top(made[0][1].pitch, 2.7), 6) && made[0][1].base === undefined, JSON.stringify(made) + form.state.error);
    } finally { ifcOps.editInfoOf = real; library.libraries = books; }
  }, 60000);
})();
