// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a rounded wall corner made like its first wall, the openings in its way, and the slab and the walls above rounded with it (P-1460,
 * ui/bearbeta/corner-round).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const round = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 + 0 : x));
  const wall = (/** @type {number} */ id, /** @type {number[]} */ a, /** @type {number[]} */ b, more = {}) => Object.assign({ id, guid: 'g' + id, type: 'IfcWall', name: 'V' + id, pts: [a, b] }, more);
  /** A plan with the corner in (10, 0), a window in V1 that ends `free` metres from it, and a floor 0.15 m outside the walls' lines. */
  const planOf = (/** @type {number} */ free, /** @type {number} */ first = 1) => ({ axes: [wall(first, [0, 0], [10, 0]), wall(first + 1, [10, 0], [10, 8])], fills: [{ id: 90, void: 80, wall: first, name: 'Fönster F1', origin: [5, 0] }],
    outlines: [{ id: first + 60, type: 'IfcSlab', name: 'Golv ' + first, rings: [[[-0.15, -0.15], [10.15, -0.15], [10.15, 8.15], [-0.15, 8.15]]] }], voids: [{ id: 80, wall: first, ring: [[8 - free, -0.2], [10 - free, -0.2], [10 - free, 0.2], [8 - free, 0.2]] }] });
  const FACTS = { typed: { kind: 'wall', height: 2.7, thickness: 0.2, typeId: 77, name: 'V1' } };

  test('corner round: the curved wall is made like the first wall and runs its way, and an opening in the way is told with the radius that clears it (P-1460)', async (assert) => {
    await ai(); const m = D.require('ui/bearbeta/corner-round'); const t = D.t;
    const go = (/** @type {any} */ facts, more = {}) => { const plan = planOf(3); return m.stepsOf(Object.assign({ plan, storey: 'Plan 1', pairs: [[plan.axes[0], plan.axes[1]]], radius: 1, facts: async () => facts }, more)); };
    const typed = await go(FACTS.typed); assert.deepEqual(typed.steps.map((/** @type {any} */ x) => x.tool), ['edit_element', 'edit_element', 'create_wall']);
    assert.deepEqual(round(typed.steps[2].args), { storey: 'Plan 1', start: [9, 0], end: [10, 1], through: [9.707, 0.293], like: 1, thickness: 0.2, height: 2.7, base: null, name: 'V1' }, 'its type, layers and properties come with like');
    // A gable comes to the corner: the arc is no higher than the other wall, whichever is first; one on another foot says nothing (G381).
    const high = (/** @type {any} */ a, /** @type {any} */ b) => go(null, { facts: async (/** @type {any} */ id) => Object.assign({}, FACTS.typed, id === 1 ? a : b) }).then((/** @type {any} */ x) => x.steps[2].args.height);
    assert.deepEqual([await high({ height: 5.109 }, { height: 2.973 }), await high({ height: 2.973 }, { height: 5.109 }), await high({ height: 5.109 }, { height: 2, base: 1 })], [2.973, 2.973, 5.109]);
    // Seen from the second wall, which starts at the corner: the curved wall runs its way, so that its layers lie as that wall's do.
    const plan = planOf(3); const other = await go(FACTS.typed, { pairs: [[plan.axes[1], plan.axes[0]]] }); assert.deepEqual(round([other.steps[2].args.start, other.steps[2].args.end]), [[9, 0], [10, 1]]);
    const turned = [wall(1, [10, 0], [0, 0]), plan.axes[1]]; const back = await go(FACTS.typed, { plan: null, pairs: [turned] }); assert.deepEqual(round([back.steps[2].args.start, back.steps[2].args.end]), [[10, 1], [9, 0]]);
    // The window ends 0.6 m from the corner: at most 0.6 m of radius in a right angle.
    const near = planOf(0.6); const no = await go(FACTS.typed, { plan: near, pairs: [near.axes] }); assert.equal(no.error, t('model.edit.join.round.opening', { opening: 'Fönster F1', wall: 'V1', radius: D.require('ui/i18n').formatNumber(0.6) }));
    const fits = await go(FACTS.typed, { plan: near, pairs: [near.axes], radius: 0.6 }); assert.ok(fits.steps, 'and with that radius it is clear');
    const close = planOf(0.05); assert.equal((await go(FACTS.typed, { plan: close, pairs: [close.axes] })).error, t('model.edit.join.round.opening.move', { opening: 'Fönster F1', wall: 'V1', radius: '0' }));
    return 'ok';
  }, 30000);

  test('corner round: a slab\'s corner follows the arc about the same centre, and the same corner is found on the storeys above (P-1460)', async (assert) => {
    await ai(); const m = D.require('ui/bearbeta/corner-round'); const c = { corner: [10, 0], u: [-1, 0], v: [0, 1], radius: 1 }; const plan = planOf(3);
    const ring = /** @type {number[][]} */ (m.roundSlab(plan.outlines[0].rings[0], c)); assert.equal(ring.length, 5, 'one arc in the corner\'s place');
    assert.deepEqual(round(ring), round([[-0.15, -0.15], [9, -0.15, 9 + 1.15 * Math.SQRT1_2, 1 - 1.15 * Math.SQRT1_2], [10.15, 1], [10.15, 8.15], [-0.15, 8.15]]), 'about the walls\' centre, 0.15 m further out');
    const twice = m.roundSlab(ring, { corner: [10, 8], u: [-1, 0], v: [0, -1], radius: 1 }); assert.equal(twice.filter((/** @type {number[]} */ p) => p.length === 4).length, 2, 'the next corner beside it, the first arc kept');
    assert.equal(m.roundSlab(ring, c), null, 'a corner already rounded is none');
    assert.equal(m.roundSlab([[0, 3], [20, 3], [20, 8], [0, 8]], c), null, 'a slab that ends elsewhere');
    assert.ok(m.roundSlab(plan.outlines[0].rings[0].slice().reverse(), c), 'whichever way it is drawn');
    const level = (/** @type {string} */ key, /** @type {number} */ elevation, /** @type {any} */ p, frame = { origin: [0, 0, elevation], angle: 0 }) => ({ key, name: key, elevation, frame, plan: p });
    const got = m.others([level('Plan 1', 0, plan), level('Plan 2', 3, planOf(3, 11)), level('Plan 3', 6, planOf(3, 21)), level('Vriden', 9, planOf(3, 31), { origin: [0, 0, 9], angle: 0.5 }), level('Källare', -3, planOf(3, 41))], 'Plan 1', [c]);
    assert.deepEqual(got.slabs.map((/** @type {any} */ x) => x.name), ['Golv 1', 'Golv 11'], 'the floor and the slab above'); assert.deepEqual(got.walls.map((/** @type {any} */ x) => [x.key, x.pairs.map((/** @type {any} */ p) => p.map((/** @type {any} */ w) => w.id))]), [['Plan 2', [[11, 12]]], ['Plan 3', [[21, 22]]]]);
    const strip = (/** @type {number} */ id, /** @type {number[][]} */ ring) => ({ id, type: 'IfcFooting', name: 'Grundsula', rings: [ring] }); const based = Object.assign({}, plan, { outlines: plan.outlines.concat([strip(91, [[-0.3, -0.3], [10.3, -0.3], [10.3, 0.3], [-0.3, 0.3]]), strip(92, [[-0.3, 0.3], [0.3, 0.3], [0.3, 8], [-0.3, 8]])]) });
    assert.deepEqual([got.footings, m.others([level('Plan 1', 0, based)], 'Plan 1', [c]).footings], [0, 1], 'the footing under the corner is told of, the one on the other side is not (G382)');
    return 'ok';
  }, 30000);

  test('Hörn och fogar, Rundat: the corner made, the slab and the corner above are offered and rounded, each to be taken back alone (P-1460)', async (assert) => {
    await ai(); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('corner'); let under = 1;
    const plans = { 'Plan 1': planOf(3), 'Plan 2': planOf(3, 11) }; const slab = (/** @type {number} */ id) => ({ kind: 'slab', outline: plans[id < 70 ? 'Plan 1' : 'Plan 2'].outlines[0].rings[0] });
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => under, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], types: () => [], ops: () => cs.ops, add: (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args), marked: () => [], planOf: (/** @type {string} */ key) => plans[key] || null,
      parameters: async (/** @type {number} */ id) => (id > 60 ? slab(id) : id > 10 ? Object.assign({}, FACTS.typed, { typeId: 88, name: 'V11' }) : FACTS.typed) });
    document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const t0 = performance.now(); while (!fn()) { if (performance.now() - t0 > 5000) throw new Error('timeout: ' + what + ' ' + (q('[data-model-tools-error]') || { textContent: '' }).textContent); await new Promise((r) => setTimeout(r, 20)); } };
    const press = (/** @type {string} */ sel) => { const b = q(sel); (b.querySelector('button') || b).click(); };
    try {
      bar.use('join'); const kind = q('[data-model-tools-form="join.kind"]'); kind.value = 'round'; kind.dispatchEvent(new Event('change'));
      bar.tool.click(5, 0, {}); under = 2; bar.tool.click(10, 4, {}); await wait(() => q('[data-model-round-also="slab"]') && q('[data-model-round-also="above"]'), 'the offer'); assert.equal(cs.ops.length, 3);
      press('[data-model-round-also="slab"]'); await wait(() => cs.ops.length === 5, 'the slabs'); assert.deepEqual(cs.ops.slice(3).map((/** @type {any} */ x) => [x.tool, x.id, x.outline.length]), [['edit_element', 61, 5], ['edit_element', 71, 5]]); assert.ok(!q('[data-model-round-also="slab"]'), 'offered once');
      press('[data-model-round-also="above"]'); await wait(() => cs.ops.length === 8, 'the corner above'); assert.deepEqual([cs.ops[7].tool, cs.ops[7].storey, cs.ops[7].like], ['create_wall', 'Plan 2', 11]); assert.ok(!q('[data-model-round-offer]'));
      press('[data-model-tools-undo]'); assert.equal(cs.ops.length, 5, 'the corner above alone taken back');
    } finally { bar.destroy(); bar.el.remove(); }
    return 'ok';
  }, 30000);
})();
