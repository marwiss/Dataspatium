// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of core 1.108.0 (catalogue 1.93.0): a line in space as a step (create_line) and in words, a zone under the project in IFC 4.3, and the new notes. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('core 1.108.0: a line in space, checked and in words, and zones in IFC 4.3', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], () => resolve(null))).catch(reject); });
    const w = D.require('ai/write-tools'); const cs = w.create('core1108'); const { t } = D.require('ui/i18n');
    const points = [[0, 3.5, 0.12], [6, 0.4, 0.05], [14, 0.4, 0]];
    const step = (/** @type {any} */ args) => w.call(cs, 'create_line', Object.assign({ name: 'Vatten', points, element: null, description: null, object_type: null }, args));
    const out = step({ object_type: 'Rinnväg', element: 'Väg 1' }); assert.ok(out.ok, out.error || '');
    assert.deepEqual(w.toWheel(cs)[0], { tool: 'create_line', name: 'Vatten', points, element: 'Väg 1', description: null, object_type: 'Rinnväg' });
    assert.ok(step({ element: 12 }).ok && step({ element: '' }).ok, 'by id, and on the site');
    assert.deepEqual(cs.ops.map((/** @type {any} */ x) => x.element), ['Väg 1', 12, null]);
    const said = w.describe(cs.ops[0]);
    for (const part of ['new-1', 'Vatten', 'Rinnväg', t('ai.change.create_line.element', { element: 'Väg 1' })]) assert.ok(said.includes(part), `${part}: ${said}`);
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ name: ' ' }, 'needs a name'], [{ points: [[0, 0, 0]] }, '2 to 500 points'], [{ points: [[0, 0], [1, 1]] }, 'must be [x, y, z]'], [{ points: [[0, 0, 0], [0, 0, 0]] }, 'less than 1 mm apart'], [{ element: 'new-9' }, 'new-9']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 3, 'nothing refused was added');
    const rules = D.require('data/ifc-structure-rules');
    assert.ok(rules.childrenOf('IFC4X3', 'IfcProject').some((/** @type {any} */ x) => x.cls === 'IfcSpatialZone' && x.relationship === 'aggregates'), 'a zone goes under the project in IFC 4.3');
    return 'ok';
  }, 60000);
})();
