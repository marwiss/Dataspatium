// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.92.0 (P-1603, P-1604): insulation round pipes and ducts, and the free space round an element. The checks
 * of the steps are in insulation-clash.test.js; here are the words of the core's refusals and, with ?python=1, the steps through the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const P = "IfcPipeSegment #12 'R1'"; const C = "IfcCovering #20 'Isolering'";

  test('core 1.92: the words of the core\'s refusals and notes', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words');
    for (const [text, key, params] of /** @type {any[]} */ ([
      [`${P} has insulation already, ${C}; change its thickness with update_coverings`, 'core.err.insul.have', { element: P, other: C }],
      [`${P} has no placement of its own, so nothing can be placed round it`, 'core.err.insul.place', { element: P }], [`${P} has no insulation to update; create_coverings makes it`, 'core.err.insul.none', { element: P }],
      [`thickness is for insulation round pipes and ducts, not for ${C}, which is as thick as its layers or as it was made`, 'core.err.insul.other', { element: C }],
      [`nothing tells how thick ${C} is; give thickness`, 'core.err.insul.thick', { element: C }], [`side is the face of a slab; insulation goes round ${P}, so leave side null`, 'core.err.insul.side', { element: P }],
      ['IFC2X3 has no Clearance among its representations; the free space round an element is written in IFC4 and later', 'core.err.clear.old', {}],
      ["id must name an element, such as a boiler, a fan or a door, not the IfcSpace #9 'Rum'", 'core.err.clear.id', { element: "IfcSpace #9 'Rum'" }], [`${P} has no such space to take away`, 'core.err.clear.none', { element: P }],
      ['name goes with box; leave it null to take the space away', 'core.err.clear.name', {}], [`${P} has no placement of its own, so the space cannot be placed by it`, 'core.err.clear.place', { element: P }],
    ])) assert.equal(words.refusalOf(text), t(key, params), text);
    const inner = 'it is not drawn as create_element and create_fitting draw segments and fittings, or not connected, so its form cannot be read'; const whole = `${P} cannot get insulation 30.0 mm thick: ${inner}`;
    for (const said of [words.refusalOf(whole), words.noteOf(`IfcPipeFitting #13 'Ö1' is not insulated as the segment it joins is: ${whole}`)]) assert.ok(!said.includes('cannot get insulation') && said.includes(t('core.err.insul.form')) && said.includes('30') && !/\{\w+\}|core\./.test(said), said);
    return 'ok';
  });

  test('core 1.92 with Python: insulation round two pipes and the free space before a boiler go through the core', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core192p'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'isolering.ifc'), { format: 'model' }, null, 'Isolering')).id;
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref || r.refs; };
      const pipe = (/** @type {string} */ name, /** @type {number} */ x) => go('create_element', { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', name, shape: { profile: 'circle_hollow', radius: 0.05, wall: 0.003, path: [[x, 1, 2], [x + 3, 1, 2]] } });
      const [a, b] = [pipe('R1', 1), pipe('R2', 5)]; const boiler = go('create_element', { storey: 'Plan 1', ifc_class: 'IfcBoiler', name: 'VP1', at: [2, 6], shape: { profile: 'rectangle', x: 0.6, y: 0.6, depth: 1.8 } });
      go('create_coverings', { ids: [a, b], predefined_type: 'INSULATION', thickness: 0.03, type: null, name: 'Isolering' }); go('set_clearance', { id: boiler, box: { x: 0.8, y: 1, depth: 2, at: [0, -0.8, 0] }, name: 'Service' });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      assert.equal((text.match(/IFCCOVERING\([^;]*\.INSULATION\.\)/g) || []).length, 2); assert.ok(/IFCSHAPEREPRESENTATION\([^;]*'Clearance'/.test(text), 'the space as the element\'s Clearance');
      const words = D.require('ai/core-words'); for (const n of out.report.notes || []) assert.ok(words.noteOf(n) !== n, n);
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
