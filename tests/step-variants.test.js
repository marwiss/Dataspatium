// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Varianter (P-999): the values a step has to vary and the change set with another one (data/step-variants), and the columns under the steps
 * in Ändringar with their area, climate and cost (ui/bearbeta/step-variants). Own test data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await D.ensure(['ai'], () => true); };
  const wall = (/** @type {any} */ more) => Object.assign({ storey: 'Plan 1', start: [0, 6], end: [4, 6], height: 2.5, thickness: 0.2, name: 'Ny' }, more);
  const change = (/** @type {any} */ el, /** @type {string} */ value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })); };
  /** @param {any} el */
  const press = (el) => (el.querySelector('button') || el).click();

  test('variants: a step\'s own values, and the change set with another of them, the rest as it was (P-999)', async (assert) => {
    await ready(); const v = D.require('data/step-variants'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('x');
    const [A, B] = ['0Dataspatium0000000001', '0Dataspatium0000000002'];
    const types = [{ ref: A, kind: 'wall', name: 'YV1' }, { ref: B, kind: 'wall', name: 'YV2' }, { ref: 'S', kind: 'slab', name: 'B1' }];
    writeTools.call(cs, 'create_wall', wall({}), { by: 'hand' }); writeTools.call(cs, 'transform_elements', { ids: ['new-1'], dx: 0, dy: 1.5, dz: 0 }, { by: 'hand' }); writeTools.call(cs, 'create_wall', wall({ type: A, thickness: null }), { by: 'hand' });
    writeTools.call(cs, 'delete_elements', { ids: [7], confirm: true }, { by: 'hand' });
    const was = JSON.stringify(cs.ops); const list = v.sources(cs.ops, types);
    assert.deepEqual(list.map((x) => [x.at, x.values.map((y) => y.key).join()]), [[0, 'length,height,thickness'], [1, 'dy'], [2, 'length,height,type']], 'no zero moves, no thickness beside a type, nothing of a deletion');
    assert.deepEqual(list[2].values[2].options, [{ ref: B, name: 'YV2' }], 'the other type of the kind');
    const long = v.variant(cs, list[0], 'length', 6); assert.deepEqual([long.ops[0].end, long.ops[0].ref, long.ops[0].app.by, long.ops[1] === cs.ops[1]], [[6, 6], 'new-1', 'hand', true]);
    assert.equal(v.variant(cs, list[2], 'type', B).ops[2].type, B); assert.ok(v.variant(cs, list[0], 'height', -1).error, 'the write tools check it'); assert.equal(JSON.stringify(cs.ops), was, 'the change set is not touched');
    assert.deepEqual(v.numbers('8; 10,5 12, 8 \u22121'), { list: [8, 10.5, 12, -1], wrong: '' }); assert.equal(v.numbers('8; tio').wrong, 'tio');
    return 'ok';
  });

  test('variants: an element that has got another type costs what that type costs, and one without a price is counted (P-999)', async (assert) => {
    const [live, draft] = await D.ensure(['kontrollera'], () => [D.require('analysis/live-figures'), D.require('data/plan-draft')]);
    const tris = draft.prism([[0, 0], [4, 0], [4, 0.2], [0, 0.2]], { origin: [0, 0, 0], angle: 0 }, 0, 2); const one = (id, type) => ({ id, type, tris: tris.slice(), kind: 'IfcWall', roof: false });
    const before = new Map([[1, one(1, 7)], [2, one(2, 8)]]); const of = (now) => { const r = live.follow({ of: new Map([[1, 100], [2, 300]]), unit: 'SEK', rest: 0 }, before, now, (p) => p.type, new Map([[1, 7], [2, 8]])); return [Math.round(r.value), r.without]; };
    assert.deepEqual([of([one(1, 7), one(2, 8)]), of([one(1, 8), one(2, 8)]), of([one(1, 9), one(2, 8)])], [[400, 0], [600, 0], [300, 1]]);
    return 'ok';
  });

  test('variants: under the steps in Ändringar the columns stand side by side, what is missing is said, and the one chosen takes the step\'s place (P-999)', async (assert) => {
    await ready();
    await f.open('costs5d', async ({ root, q, shell, id, bare }) => {
      const writeTools = D.require('ai/write-tools'); const cs = writeTools.create(id); const added = writeTools.call(cs, 'create_wall', wall({}), { by: 'hand' }); assert.equal(added.error, undefined);
      shell.activate('hantera'); D.require('data/model-drafts').keeper(id).keep(cs, 'change'); await f.waitFor(() => !D.require('data/model-drafts').unsafe(), 5000, 'the draft written'); shell.activate('rita');
      await f.waitFor(() => q('[data-variants-open]'), 60000, 'Jämför varianter under the step');
      const file = async () => (await D.require('data/model').original(id)).bytes; const was = await file();
      press(q('[data-variants-open]')); assert.equal(q('[data-variants-what]').value, 'length', 'the wall\'s length first');
      const words = q('[data-ai-changes] li').textContent; const named = q('[data-variants] p').textContent.replace(/^1\. /, '').replace(/…$/, ''); assert.ok(named.length > 10 && words.includes(named), `the step is called what the list calls it (G383): ${named} | ${words}`);
      change(q('[data-variants-values]'), '8; 0'); press(q('[data-variants-compare]')); await f.waitFor(() => q('[data-variants-table]'), 60000, 'the columns');
      const cell = (row, at) => root.querySelectorAll(`[data-variants-row="${row}"] [data-variants-cell]`)[at]; const value = (row, at) => Number(/** @type {any} */ (cell(row, at)).dataset.value);
      assert.equal(root.querySelectorAll('[data-variants-column]').length, 3); assert.ok(value('wall', 1) - value('wall', 0) > 9 && value('wall', 1) - value('wall', 0) < 11.5, `four metres more of a wall 2.5 m high: ${value('wall', 0)} ${value('wall', 1)}`);
      assert.equal(/** @type {any} */ (cell('climate', 0)).dataset.missing, 'climate'); assert.equal(root.querySelectorAll('[data-variants-row="climate"] tr').length, 1, 'one line for what no variant has'); assert.ok(!/\d/.test(cell('climate', 0).textContent), 'no zero for what is not known'); assert.ok(q('[data-variants-missing]'), 'and why');
      const { t } = D.require('ui/i18n'); assert.equal(cell('climate', 0).textContent, t('variants.unfetched'), 'the climate database is not fetched, which is another matter than a value the model lacks (P-1377)'); assert.ok(q('[data-variants-missing]').textContent.includes(t('board.missing.climate')));
      // In a narrow window the inspector is a sheet, shut until it is asked for.
      shell.showInspector(); await f.waitFor(() => q('[data-variants-table]') && q('[data-variants-table]').getBoundingClientRect().width > 0, 5000, 'the inspector open');
      const box = q('[data-variants-table]').getBoundingClientRect(); const room = q('[data-variants]').getBoundingClientRect(); assert.ok(box.width > 0 && box.right <= room.right + 1, `no variant is out of sight (P-1376): the table ends at ${box.right}, the inspector's part at ${room.right}`);
      assert.equal(/** @type {any} */ (cell('cost', 1).querySelector('[data-variants-without]')).dataset.variantsWithout, '1', 'the new wall has no price'); assert.ok(q('[data-variants-refused="0"]'), 'a wall of no length is told of');
      assert.equal(bare('[data-variants]'), 0, 'every button has a tip');
      assert.deepEqual([q('[data-ai-changes]').textContent.includes('(8'), Array.from(await file()).join() === Array.from(was).join()], [false, true], 'nothing is changed yet');
      press(q('[data-variants-choose="8"]')); await f.waitFor(() => !q('[data-variants-table]'), 5000, 'the comparison put away');
      assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 1, 'still one step'); assert.ok(q('[data-ai-changes]').textContent.includes('(8'), 'eight metres long: ' + q('[data-ai-changes]').textContent);
      assert.ok(!q('[data-ai-approve]').hasAttribute('disabled'), 'the person\'s own step can be approved with one press'); assert.equal(Array.from(await file()).join() === Array.from(was).join(), true, 'the model is as it was');
    });
    return 'ok';
  }, 180000);
})();
