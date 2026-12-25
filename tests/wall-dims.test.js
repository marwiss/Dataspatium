// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Måttsätt vägg (P-907, ui/bearbeta/wall-dims-tool): a click on a wall lays its openings and its full length as two
 * dimensions on the outer side, several marked walls go together as one change, and a curved wall, one that steps wait for and one
 * dimensioned already are refused with the reason.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };

  /** The tools over a storey read from the drawing house, with the wall under the pointer and the marked ones by name. @param {any} [frame] @param {any} [options] */
  async function toolsOf(frame, options = {}) {
    const read = await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText({ arc: true })));
    const st = Object.assign({}, read.storeys[0], frame ? { frame } : {}); const idOf = (/** @type {string} */ name) => st.axes.find((/** @type {any} */ x) => x.name === name).id;
    const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools'); const cs = writeTools.create('build'); const f = tools.frameOf(st);
    const now = { under: '', marked: /** @type {string[]} */ ([]), sketch: /** @type {any} */ (null) };
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => (now.under ? idOf(now.under) : null), draftAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { now.sketch = x; }, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, pending: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => now.marked.map(idOf), setMarked: (ids) => { if (!ids.length) now.marked = []; }, ...options });
    document.body.appendChild(bar.el);
    const field = (/** @type {string} */ key) => /** @type {any} */ (bar.el.querySelector(`[data-model-tools-build="walldims.${key}"]`));
    return { bar, cs, st, now, idOf, field, click: (/** @type {string} */ name) => { now.under = name; bar.tool.click(0, 0, {}); }, set: (key, value) => { const el = field(key); el.value = String(value); el.dispatchEvent(new Event('change')); },
      // The points in the storey's plane again, and the names.
      made: () => cs.ops.map((/** @type {any} */ o) => [o.tool, o.container, o.name, o.points.map((/** @type {number[]} */ p) => tools.toStorey(f, p).slice(0, 2).map((v) => Math.round(v * 1000) / 1000 || 0))]),
      heights: () => new Set(cs.ops.flatMap((/** @type {any} */ o) => o.points.map((/** @type {number[]} */ p) => p[2]))),
      error: () => { const el = bar.el.querySelector('[data-model-tools-error]'); return el ? el.textContent : ''; }, done: () => { bar.destroy(); bar.el.remove(); } };
  }
  const openings = (/** @type {string} */ wall) => t('walldims.name.openings', { wall }); const length = (/** @type {string} */ wall) => t('walldims.name.length', { wall });

  test('wall dims: one click gives the openings and the full length on the outer side, also in a storey that is turned, and one Ångra takes both (P-907)', async (assert) => {
    await ready();
    for (const frame of [null, { origin: [100, 50, 3], angle: Math.PI / 6 }]) {
      const x = await toolsOf(frame);
      try {
        const button = /** @type {any} */ (x.bar.el.querySelector('[data-model-tool="walldims"]')); assert.ok(button && x.bar.el.querySelector('[data-model-tool="measure"]'), 'the tool has its button beside Mät'); button.click();
        assert.equal(x.bar.el.querySelectorAll('[data-model-tool="walldims"]').length, 1, 'one button, also when it is chosen'); x.click('V1');
        assert.equal(x.error(), '');
        const plan = x.st.name;
        assert.deepEqual(x.made(), [['create_dimension', plan, openings('V1'), [[0, -1], [1, -1], [1.9, -1], [7, -1], [8.2, -1], [10, -1]]], ['create_dimension', plan, length('V1'), [[0, -1.7], [10, -1.7]]]]);
        assert.equal(x.heights().size, 1, 'they lie flat');
        assert.equal(x.now.sketch.labels.length, 6, 'each stretch is shown with its length until the preview has it');
        x.click('V1');
        assert.deepEqual([x.cs.ops.length, x.error()], [2, t('walldims.err.same', { wall: 'V1' })], 'not twice');
        x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'one Ångra takes both');
        x.set('side', 'inner'); x.set('gap', 0.5); x.set('step', 0.4); x.click('V1');
        assert.deepEqual(x.made().map((/** @type {any} */ m) => m[3][0]), [[0, 0.85], [0, 1.25]], 'on the inner side, as near as said');
      } finally { x.done(); }
    }
    return 'ok';
  }, 60000);

  test('wall dims: the marked walls together, each on its own outer side, and why one is left out (P-907)', async (assert) => {
    await ready();
    const x = await toolsOf();
    try {
      x.bar.use('walldims'); x.click('V6');
      assert.deepEqual([x.cs.ops.length, x.error()], [0, t('walldims.err.curved', { wall: 'V6' })], 'a curved wall');
      x.now.marked = ['V1', 'V2', 'V3', 'V4', 'V6']; x.click('V3');
      assert.deepEqual(x.made().map((/** @type {any} */ m) => m[2]), [openings('V1'), length('V1'), length('V2'), length('V3'), length('V4')]);
      assert.deepEqual(x.made().slice(2).map((/** @type {any} */ m) => m[3]), [[[11, 0.35], [11, 7.65]], [[10, 9], [0, 9]], [[-1, 7.65], [-1, 0.35]]], 'east, north and west of the house');
      assert.equal(x.error(), t('walldims.err.curved', { wall: 'V6' }), 'the curved one is said, the others are laid');
      x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'as one change');
      // The whole side of the house over its corners, whichever of the walls ends there (G394).
      x.set('reach', 'side'); x.now.marked = ['V1', 'V2', 'V3', 'V4']; x.click('V3'); const side = (/** @type {string} */ wall) => t('walldims.name.side', { wall });
      assert.deepEqual(x.made().map((/** @type {any} */ m) => [m[2], m[3][0], m[3][m[3].length - 1]]).slice(1), [[side('V1'), [0, -1.7], [10, -1.7]], [side('V2'), [11, 0], [11, 8]], [side('V3'), [10, 9], [0, 9]], [side('V4'), [-1, 8], [-1, 0]]]); x.bar.undo(); x.set('reach', 'wall');
      x.click('V5'); assert.deepEqual(x.made().map((/** @type {any} */ m) => m[2]), [length('V5')], 'a wall that is not marked alone');
      x.bar.undo(); x.now.marked = ['V2', 'V4']; x.bar.render(); assert.equal(x.field('marked').getAttribute('label') || x.field('marked').textContent.trim(), t('walldims.marked', { n: 2 }));
      x.field('marked').click(); assert.equal(x.cs.ops.length, 2, 'or by the button');
    } finally { x.done(); }
    const wait = await toolsOf(null, {});
    try {
      const writeTools = D.require('ai/write-tools');
      const got = writeTools.call(wait.cs, 'create_opening', { wall_id: wait.idOf('V2'), offset: 2, sill: 0.9, width: 1, height: 1, fill: null });
      assert.ok(!got.error, got.error); wait.bar.use('walldims'); wait.click('V2');
      assert.deepEqual([wait.cs.ops.length, wait.error()], [1, t('walldims.err.waits', { wall: 'V2' })], 'an opening that is not previewed would be missed');
      wait.click(''); assert.equal(wait.error(), t('walldims.err.nowall', {}));
    } finally { wait.done(); }
    return 'ok';
  }, 60000);
})();
