// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what Balk's height is counted to (P-972, P-1353, ui/bearbeta/beam-level): the reach of the profiles, a beam with one end higher,
 * the tool's steps with the top and the underside at the height, and a type whose profile has no known size.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };

  test('beam level: how far a profile reaches above and below its line, and the edge the core lays at the height (P-972)', async (assert) => {
    await ready(); const { reachOf, heldBy } = D.require('ui/bearbeta/beam-level');
    assert.deepEqual(reachOf({ profile: 'rectangle', x: 0.045, y: 0.22 }), { up: 0.11, down: 0.11 });
    assert.deepEqual(reachOf({ profile: 'circle', radius: 0.1, y: null }), { up: 0.1, down: 0.1 });
    assert.deepEqual(reachOf({ profile: 'polygon', outline: [[0, -0.05], [0.1, -0.05], [0, 0.2]] }), { up: 0.2, down: 0.05 }, 'a drawn profile from its own line');
    assert.deepEqual([reachOf(null), reachOf({ profile: 'type' })], [null, null]);
    assert.deepEqual(['top', 'middle', 'bottom', undefined].map((l) => heldBy(l, { x: 0.045, y: 0.22 })), ['top', null, 'bottom', null]);
    assert.equal(heldBy('top', null), null, 'without a size it is the middle');
  });

  test('beam level: Balk lays its top or underside at the height, along a line, with one end higher, along points and with a type (P-972)', async (assert) => {
    await ready(); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const types = [{ ref: 'known', kind: 'beam', name: 'HEA 240', width: null, profile: 'i', sizes: { profile: 'i', x: 0.24, y: 0.23 }, predefined: null }, { ref: 'odd', kind: 'beam', name: 'Egen form', width: null, profile: 'i', sizes: null, predefined: null }];
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], types: () => types, ops: () => cs.ops, add: (name, args) => { cs.ops.push(Object.assign({ tool: name }, args)); return { n: cs.ops.length }; }, undo: () => { cs.ops.pop(); }, marked: () => [], setMarked() {}, render() {} });
    document.body.appendChild(bar.el);
    try {
      const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const field = (/** @type {string} */ key) => q(`[data-model-tools-beam="${key}"]`);
      const set = (/** @type {any} */ el, /** @type {string} */ value) => { el.value = value; el.dispatchEvent(new Event('change')); };
      const last = () => cs.ops[cs.ops.length - 1]; const lay = () => { const n = cs.ops.length; bar.tool.click(0, -50, {}); bar.tool.click(30, -50, {}); assert.equal(cs.ops.length, n + 1, 'a step'); return last(); };
      bar.use('beam'); assert.equal(field('level').value, 'middle', 'the middle until chosen, as before'); set(field('z'), '2.7');
      assert.equal(lay().z, 2.7);
      assert.equal(last().shape.line, undefined, 'the middle is not said');
      const held = () => { const op = lay(); return [op.z, op.shape.line]; };
      set(field('level'), 'top'); assert.deepEqual(held(), [2.7, 'top'], 'the top at 2.7, which the core lays'); assert.equal(field('level').value, 'top', 'it stays chosen');
      set(field('level'), 'bottom'); set(field('y'), '0.3'); assert.deepEqual(held(), [2.7, 'bottom']);
      set(field('rise'), '4'); const lean = lay().shape; assert.deepEqual([lean.path[0][2], lean.path[1][2], lean.line], [2.7, 6.7, 'bottom'], 'one end higher: the underside runs from the height'); const said = writeTools.describe(last()); assert.ok(said.includes(t('ai.change.shape.rise', { from: D.require('ui/i18n').formatNumber(2.7), to: D.require('ui/i18n').formatNumber(6.7) })) && said.includes(t('ai.change.shape.line.bottom')), said); set(field('rise'), '0');
      set(field('way'), 'path'); bar.tool.click(0, -50, {}); bar.tool.click(30, -50, {}); bar.tool.click(30, -80, {}); bar.tool.key(/** @type {any} */ ({ key: 'Enter', preventDefault() {} }));
      assert.deepEqual([last().shape.path.map((p) => p[2]), last().shape.line], [[2.7, 2.7, 2.7], 'bottom'], 'along points'); set(field('way'), 'line');
      set(q('[data-model-tools-type]'), 'known'); assert.deepEqual(held(), [2.7, 'bottom'], 'the type\'s profile');
      set(q('[data-model-tools-type]'), 'odd'); assert.deepEqual(held(), [2.7, undefined], 'a type of no known size lies by its middle');
      assert.ok(field('level').disabled || field('level').hasAttribute('disabled'), 'and the choice is off'); assert.equal(field('level').value, 'middle');
      assert.ok(t('model.edit.beam.level.unknown').length > 20);
    } finally { bar.destroy(); bar.el.remove(); }
    return 'ok';
  });
})();
