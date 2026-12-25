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
    assert.equal(Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join(''), '5f6509685892f4b600f8ac462e05fe2139b5fda852f8a489051b5551ee53ba2b', 'the SHA-256 of the copied file');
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

  test('conformance: the write tools turn each call of Planering into its step: schedule, costs, units, contexts and who answers', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const writeTools = D.require('ai/write-tools');
    const plan = await conformance.planering();
    assert.equal(plan.made_with.core, D.require('data/python-bridge').CORE.version);
    const cs = writeTools.create('planering');
    for (const [i, [name, args]] of plan.calls.entries()) {
      const out = writeTools.call(cs, name, JSON.parse(JSON.stringify(args)));
      assert.ok(!out.error, `call ${i + 1} (${name}): ${out.error}`);
    }
    const steps = writeTools.toWheel(cs);
    assert.equal(steps.length, plan.steps.length);
    // The words the app gives a curtain wall's parts are the person's, which the calls do not hold.
    for (const step of steps) delete step.part_names;
    // An optional field left out is the same as one given as null, so what one side has null and the other lacks is no difference.
    const required = Object.fromEntries(JSON.parse(await D.assets.loadText('python/ifc-model-ops/model-ops.json')).operations.map((o) => [o.name, o.operation.required]));
    const inner = (a, b) => (Array.isArray(a) ? a.map((v, i) => inner(v, (b || [])[i])) : a && typeof a === 'object' ? Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== null || (b && typeof b === 'object' && k in b)).map(([k, v]) => [k, inner(v, b && typeof b === 'object' ? b[k] : null)])) : a);
    const plain = (a, b) => Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== null || k in b || required[a.tool].includes(k)).map(([k, v]) => [k, inner(v, b[k])]));
    for (const [i, step] of plan.steps.entries()) assert.deepEqual(conformance.canon(plain(steps[i], step)), conformance.canon(plain(step, steps[i])), `step ${i + 1} (${step.tool})`);
    assert.ok(cs.ops.every((op) => { const said = writeTools.describe(op); return said && !/ai\.change|undefined|\{\w+\}/.test(said); }), 'every step is said in the person\'s language');
  });

  test('conformance: the facts compare within the tolerance, a boolean is not a number, and a missing key is named', (assert) => {
    const { differences } = conformance;
    assert.deepEqual(differences({ a: [1, { b: 'x' }], n: 2.0004 }, { a: [1.001, { b: 'x' }], n: 2 }), []);
    assert.deepEqual(differences({ a: [1, { b: 'x' }] }, { a: [1, { b: 'y' }] }), ['facts.a[1].b: "x", got "y"']);
    assert.deepEqual(differences({ t: true, u: 1 }, { t: 1 }), ['facts.t: true, got 1', 'facts.u: missing']);
  });
})();
