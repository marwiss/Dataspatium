// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The core 1.149.0 in the app: the least turn that gets a run a bend is the catalogue's (P-2889), and what a comparison says of parts that
 * changed and got a new GlobalId (P-2795) is described for whoever asks for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });

  test('core 1.149: a run turns at the least angle in the core\'s limits, and gives as many refs as the core', async (assert) => {
    await ready(['ai']); const { LIMITS } = D.require('ai/model-ops'); const runs = D.require('data/run-steps');
    assert.equal(LIMITS.min_bend_angle, 0.5);
    for (const [angle, bends] of [[0.49, 0], [0.51, 1]]) {
      const a = angle * Math.PI / 180;
      assert.equal(runs.count({ path: [[0, 0, 2], [4, 0, 2], [4 + 4 * Math.cos(a), 4 * Math.sin(a), 2]] }), 4 + bends, `${angle} degrees`);
    }
  });

  test('core 1.149: the command that compares versions says what probably is the same part, apart from what is', (assert) => {
    const { returns } = D.require('data/command-register').COMMANDS.find((/** @type {any} */ c) => c.name === 'compare_versions');
    assert.deepEqual(returns.properties.replaced_unsure.items.required, ['old', 'new', 'why', 'shared']);
    assert.ok(!(returns.required || []).includes('replaced_unsure')); assert.equal(returns.properties.undrawn.type, 'integer');
  });
})();
