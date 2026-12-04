// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of ai/model-ops, ifc-model-ops's catalogue as tools/model_ops.py writes it (fas 1 b): the module is the copied catalogue's,
 * the write tools take their tools, limits and value lists from it, and the catalogue's examples, one change set in its order,
 * become its operations through the write tools.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const CATALOGUE_FILE = 'python/ifc-model-ops/model-ops.json';
  const ready = () => new Promise((resolve, reject) => D.ensure(['model-new'], resolve).catch(reject));

  test('model-ops: the module is the copied catalogue\'s, at the core\'s form', async (assert) => {
    await ready();
    const catalogue = D.require('ai/model-ops');
    const text = await D.assets.loadText(CATALOGUE_FILE);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    assert.equal(Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join(''), catalogue.SHA256, 'run python -I tools/model_ops.py after copying the catalogue');
    const json = JSON.parse(text);
    assert.equal(catalogue.FORM, json.form);
    assert.equal(catalogue.VERSION, json.catalogue);
    assert.deepEqual(Object.keys(catalogue.LIMITS), Object.keys(json.limits));
    assert.deepEqual(catalogue.ENUMS.statuses, json.enums.statuses.values);
    assert.deepEqual(catalogue.TOOLS.map((tool) => tool.name), json.operations.map((op) => op.name).concat(json.tools.map((tool) => tool.name)));
  });

  test('model-ops: the write tools take their tools, limits and value lists from the catalogue', async (assert) => {
    await ready();
    const { LIMITS, ENUMS, TOOLS } = D.require('ai/model-ops');
    const writeTools = D.require('ai/write-tools');
    assert.ok(writeTools.TOOLS === TOOLS, 'the same tools');
    assert.equal(writeTools.MAX_OPS, LIMITS.max_steps);
    const lists = { TYPE_KINDS: 'type_kinds', MATERIAL_CATEGORIES: 'material_categories', LAYER_ROLES: 'layer_roles', STATUSES: 'statuses', ROLES: 'roles', ELEMENT_CLASSES: 'element_classes', DOOR_OPERATIONS: 'door_operations', WINDOW_PARTITIONS: 'window_partitions' };
    for (const [name, key] of Object.entries(lists)) assert.deepEqual(writeTools[name], ENUMS[key], name);
    // A text is cut at the catalogue's length, and a value with its unit is refused with a unit of the catalogue's list.
    const cs = writeTools.create('model-ops');
    const name = 'x'.repeat(LIMITS.text_length + 5);
    assert.ok(!writeTools.call(cs, 'create_wall', { storey: null, start: [0, 0], end: [4, 0], thickness: null, height: null, name, type: null, partition: null, load_bearing: null, status: null }).error);
    assert.equal(cs.ops[0].name.length, LIMITS.text_length);
    const unit = ENUMS.value_units[ENUMS.value_units.length - 1];
    const refused = writeTools.call(cs, 'set_properties', { ids: ['new-1'], pset: 'Pset_WallCommon', properties: [{ name: 'AcousticRating', value: `40 ${unit}` }] });
    assert.ok(refused.error, `"40 ${unit}" carries a unit`);
  });

  test('model-ops: the catalogue\'s examples, one change set in its order, become its operations through the write tools', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools');
    const conformance = D.require('tests/fixtures/conformance');
    const json = JSON.parse(await D.assets.loadText(CATALOGUE_FILE));
    const cs = writeTools.create('model-ops');
    const examples = json.operations.flatMap((op) => op.examples.map((example) => ({ name: op.name, example })));
    for (const [i, { name, example }] of examples.entries()) {
      const out = writeTools.call(cs, name, JSON.parse(JSON.stringify(example.tool)));
      assert.ok(!out.error, `example ${i + 1} (${name}): ${out.error}`);
    }
    // The words the wheel gives the parts and rooms are in the person's language, the catalogue's in English.
    const words = (op) => { const o = { ...op }; for (const key of ['part_names', 'default_name']) if (key in o) o[key] = typeof o[key]; return o; };
    const steps = writeTools.toWheel(cs);
    assert.equal(steps.length, examples.length);
    for (const [i, { name, example }] of examples.entries()) assert.deepEqual(conformance.canon(words(steps[i])), conformance.canon(words(example.operation)), `example ${i + 1} (${name})`);
  });
})();
