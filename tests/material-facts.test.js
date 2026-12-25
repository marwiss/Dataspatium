// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Materialets fakta in Ändra (P-563, ui/bearbeta/material-facts): the set_material step for one of the element's materials. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('material facts: a material\'s category, density, description and new name become one step, and a density that is no density is refused', async (assert) => {
    await new Promise((resolve, reject) => { D.ensure(['ai'], resolve).catch(reject); });
    const writeTools = D.require('ai/write-tools');
    const materials = [{ name: 'Betong', sets: [{ name: 'Pset_MaterialCommon', properties: [{ name: 'MassDensity', value: 2400 }] }] }, { name: 'Mineralull', sets: [] }];
    let list = materials; let drawn = 0;
    const facts = D.require('ui/bearbeta/material-facts').create({ materials: () => list, render: () => { drawn++; } });
    const box = document.createElement('div'); document.body.appendChild(box);
    const draw = () => { box.replaceChildren(/** @type {any} */ (facts.row() || '')); };
    const at = (key) => /** @type {any} */ (box.querySelector(`[data-material-facts="${key}"]`));
    const type = (key, v) => { at(key).value = v; at(key).dispatchEvent(new Event('input')); };
    try {
      draw();
      assert.ok(at('material') && !at('density'), 'the material first when there are several');
      at('material').value = '0'; at('material').dispatchEvent(new Event('change'));
      assert.equal(drawn, 1); draw();
      assert.deepEqual(facts.steps(), { steps: [] }, 'nothing given, no step');
      type('density', '0');
      assert.equal(facts.steps().error, D.t('material.facts.err.density'));
      type('density', '2400');
      assert.deepEqual(facts.steps(), { steps: [] }, 'the density it has');
      type('density', '2\u00a0350,5'); type('description', 'C30/37 XC4'); type('rename', 'Betong C30/37');
      at('category').value = 'concrete'; at('category').dispatchEvent(new Event('change'));
      const step = facts.steps().steps[0];
      assert.deepEqual(step, { tool: 'set_material', args: { material: 'Betong', category: 'concrete', density: 2350.5, description: 'C30/37 XC4', rename: 'Betong C30/37' } });
      assert.ok(writeTools.call(writeTools.create('x'), step.tool, step.args).ok, 'which the change set takes');
      list = []; draw();
      assert.ok(!box.querySelector('[data-material-facts-part]'), 'no material, no row');
    } finally { box.remove(); }
    return 'ok';
  });
})();
