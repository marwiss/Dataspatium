// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests against ifc-model-ops's conformance cases (python/ifc-model-ops/conformance, fas 1 d): the copied case is the
 * repository's file, the write tools turn each call of Provhuset into its step with the refs in the same order, and the facts
 * compare as the repository compares them. The wheel's facts for the steps are tried in tests/ifcopenshell.test.js and the
 * script with dm_changeset in tests/python.test.js, both with Pyodide.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const conformance = D.require('tests/fixtures/conformance');

  test('conformance: Provhuset is ifc-model-ops\'s case at the core\'s commit, and its calls and steps are as many', async (assert) => {
    const { CORE } = D.require('data/python-bridge');
    const text = await D.assets.loadText(CORE.conformance);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    assert.equal(Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join(''), 'a5fab1c57f553d65fed28944dae84fe1466eaa0a848220884a82badeddfd3e61', 'the SHA-256 of the copied file');
    const house = JSON.parse(text);
    assert.equal(house.form, 'dataspatium-tools/1');
    assert.equal(house.calls.length, house.steps.length);
    assert.equal(house.made_with.core, CORE.version, 'facts written with this version of the core');
  });

  test('conformance: the write tools turn each call of Provhuset into its step, with the refs in the same order', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const writeTools = D.require('ai/write-tools');
    const house = await conformance.provhuset();
    const cs = writeTools.create('provhuset');
    for (const [i, [name, args]] of house.calls.entries()) {
      const out = writeTools.call(cs, name, JSON.parse(JSON.stringify(args)));
      assert.ok(!out.error, `call ${i + 1} (${name}): ${out.error}`);
    }
    const steps = writeTools.toWheel(cs);
    for (const [i, step] of house.steps.entries()) assert.deepEqual(conformance.canon(steps[i]), conformance.canon(step), `step ${i + 1} (${step.tool})`);
    assert.equal(cs.refs, 31, 'the refs new-1 to new-31: three types, ten walls, two slabs, a roof, eleven openings and four rooms');
  });

  test('conformance: the facts compare within the tolerance, a boolean is not a number, and a missing key is named', (assert) => {
    const { differences } = conformance;
    assert.deepEqual(differences({ a: [1, { b: 'x' }], n: 2.0004 }, { a: [1.001, { b: 'x' }], n: 2 }), []);
    assert.deepEqual(differences({ a: [1, { b: 'x' }] }, { a: [1, { b: 'y' }] }), ['facts.a[1].b: "x", got "y"']);
    assert.deepEqual(differences({ t: true, u: 1 }, { t: 1 }), ['facts.t: true, got 1', 'facts.u: missing']);
  });
})();
