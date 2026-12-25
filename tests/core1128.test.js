// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of core 1.128.0 (catalogue 1.110.0): points and areas that tell of something as a step (create_annotation), checked, in words and drawn in plan (P-2150). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('core 1.128.0: surveyed points and a swept area as steps, checked and in words', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai', 'bearbeta'], () => resolve(null))).catch(reject); });
    const w = D.require('ai/write-tools'); const cs = w.create('core1128'); const { t } = D.require('ui/i18n'); const points = [[0, 3.5, 0.12], [6, 0.4, 0.05]]; const faces = [[[0, 0, 0], [4, 0, 0], [4, 3, 0]]];
    const step = (/** @type {any} */ args) => w.call(cs, 'create_annotation', Object.assign({ name: 'Höjder', kind: null, points: null, faces: null, element: null, description: null, object_type: null }, args));
    const out = step({ kind: 'survey', points, element: 'Väg 1' }); assert.ok(out.ok, out.error || '');
    assert.deepEqual(w.toWheel(cs)[0], { tool: 'create_annotation', name: 'Höjder', kind: 'survey', points, faces: null, element: 'Väg 1', description: null, object_type: null });
    assert.ok(step({ faces, element: 12, object_type: 'Körspår' }).ok); const said = cs.ops.map((/** @type {any} */ x) => w.describe(x));
    for (const [i, parts] of [['new-1', 'Höjder', t('ai.change.create_annotation.survey'), t('ai.change.create_annotation.points', { n: 2 }), t('ai.change.create_line.element', { element: 'Väg 1' })], ['new-2', 'Körspår', t('ai.change.create_annotation.faces', { n: 1 })]].entries()) for (const part of parts) assert.ok(said[i].includes(part), `${part}: ${said[i]}`);
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ name: ' ', points }, 'needs a name'], [{ points, kind: 'other' }, 'kind must be survey'], [{}, 'points or faces'], [{ points, faces }, 'points or faces'], [{ points: [] }, '1 to 5000 points'], [{ points: [[0, 0]] }, 'must be [x, y, z]'], [{ faces: [[[0, 0, 0], [1, 0, 0]]] }, 'face 1'], [{ points, element: 'new-9' }, 'new-9']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
  });
})();
