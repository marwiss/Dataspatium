// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the measures where the person presses (P-2398): width, height and thickness from the element's own shape and from the
 * names other programs give them (data/element-measures), and a thickness the type gives, changed for all of the type or for one
 * element with a type of its own (ui/bearbeta/type-thickness).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const measures = D.require('data/element-measures');
  const { t } = D.require('ui/i18n');
  const said = (/** @type {any[]} */ list) => list.map((m) => `${m.key} ${m.value}${m.from ? ' ' + m.from : ''}`).join(', ');

  test('measures: a wall, a window and a slab say what a person asks for, from the shape in the file (P-2398)', async (assert) => {
    const shape = D.require('tests/shape-fixture'); const step = D.require('data/ifc-step'); const shapes = D.require('data/shape-edit');
    const of = async (/** @type {string} */ name) => { const f = await step.shape('test:shape', async () => shape.bytes(), shape.IDS[name]); return measures.of({ cls: f.type, facts: f, state: shapes.stateOf(f) }); };
    assert.equal(said(await of('wall')), 'length 8, height 3, thickness 0.2');
    assert.equal(said(await of('window')), 'width 1.2, height 1.2', 'its own OverallWidth and OverallHeight');
    const house = D.require('tests/house-fixture').house(); const box = await step.shape('test:box', async () => new TextEncoder().encode(house.text), house.ids['Vagg S1']);
    assert.equal(said(measures.of({ cls: box.type, facts: box, state: shapes.stateOf(box) })), 'length 8.4, height 2.8, thickness 0.2', 'a wall that is a box without an axis');
    const f = await step.shape('test:shape', async () => shape.bytes(), shape.IDS.wall); f.layers = { name: 'YV', thickness: 0.2 }; f.typeName = 'YV-01';
    assert.equal(said(measures.of({ cls: 'IfcWall', facts: f, state: shapes.stateOf(f) })), 'length 8, height 3, thickness 0.2 YV-01', 'and which type gives the thickness');
  }, 30000);

  test('measures: what other programs call them is understood, in the unit it is given in (P-2398)', (assert) => {
    const v = (/** @type {string} */ name, /** @type {any} */ value, unit = 'mm') => ({ name, value, unit });
    assert.equal(said(measures.of({ cls: 'IfcDoor', values: [v('Breite', 2010), v('Höhe', 2300), v('Dicke', 60)] })), 'width 2.01, height 2.3', 'a German door');
    assert.equal(said(measures.of({ cls: 'IfcWall', values: [v('Width', 0.3, 'm'), v('Length', 5, 'm')], box: 2.7 })), 'length 5, height 2.7, thickness 0.3', 'the width of a wall is its thickness');
    // Qto_SlabBaseQuantities: Width is the thickness and Depth a side of the plan (G768); a program's own Thickness goes before its Width.
    assert.equal(said(measures.of({ cls: 'IfcSlab', values: [v('Width', 300, 'mm'), v('Length', 8, 'm'), v('Depth', 5196, 'mm')], box: 0.4 })), 'thickness 0.3');
    assert.equal(said(measures.of({ cls: 'IfcSlab', values: [v('Depth', 5.196, 'm')], box: 0.4 })), '');
    assert.equal(said(measures.of({ cls: 'IfcSlab', values: [v('Width', 8, 'm'), v('Thickness', 0.25, 'm')], box: 0.4 })), 'thickness 0.25');
    assert.equal(said(measures.of({ cls: 'IfcDoor', values: [v('Breite', 2010, ''), v('Höhe', null)] })), '', 'nothing is guessed without a unit');
  });

  test('type thickness: all of the type, or a type of its own for one (P-2398)', async (assert) => {
    await D.ensure(['bearbeta', 'ai']);
    const th = D.require('ui/bearbeta/type-thickness'); const library = D.require('data/type-library'); const real = library.typesOf; const guid = '0qdLUOgpv7RPfT4VrHaqaO';
    const layer = (/** @type {string} */ material, /** @type {number} */ thickness, /** @type {string|null} */ role) => ({ material, thickness, category: null, role });
    library.typesOf = async () => [{ guid, name: 'YV-01', kind: 'wall', predefinedType: 'SOLIDWALL', layers: [layer('Puts', 0.02, 'Outer finish'), layer('Tegel', 0.08, 'LoadBearing'), layer('Isolering', 0.1, 'Insulation')], layerIds: [11, 12, 13], sets: [{ name: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI60' }], left: [] }] }, { guid: '1qdLUOgpv7RPfT4VrHaqaO', name: 'YV-01 250 mm', kind: 'wall', layers: [] }];
    try {
      const got = await th.read('x', guid, []);
      const all = th.stepsOf(got, 0.25, 'type', 5).steps;
      assert.deepEqual([all.length, all[0].tool, all[0].args.id, all[0].args.layers.map((/** @type {any} */ l) => l.thickness)], [1, 'edit_type', guid, [0.02, 0.13, 0.1]], 'the layer that bears takes the difference');
      const own = th.stepsOf(got, 0.25, 'own', 5).steps;
      assert.deepEqual(own.map((/** @type {any} */ x) => x.tool), ['define_type', 'set_properties', 'edit_element']);
      assert.equal(own[0].args.name, 'YV-01 250 mm (2)', 'a name no type has');
      assert.deepEqual(own.slice(1).map((/** @type {any} */ x) => th.withRef(x.args, 'new-1')), [{ ids: ['new-1'], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI60' }] }, { id: 5, type: 'new-1' }], 'the later steps name the type made');
      assert.ok(String(th.stepsOf(got, 0.1, 'type', 5).error).includes('Tegel'), 'too thin, and which layer');
      assert.ok(th.stepsOf({ type: null, taken: [] }, 0.3, 'own', 5).error);
      const waiting = await th.read('x', guid, [{ tool: 'edit_type', id: guid, layers: [layer('Tegel', 0.3, 'load_bearing')] }]);
      assert.equal(waiting.type.layers.length, 1, 'the change set\'s own change of the type is counted in');
    } finally { library.typesOf = real; }
  }, 30000);

  test('Ändra: another thickness on a typed wall asks whom it is for before it becomes steps (P-2398)', async (assert) => {
    await D.ensure(['bearbeta', 'ai']);
    const ifcOps = D.require('data/ifc-ops'); const library = D.require('data/type-library'); const real = ifcOps.editInfoOf; const types = library.typesOf; const guid = '0qdLUOgpv7RPfT4VrHaqaO';
    ifcOps.editInfoOf = async (/** @type {any} */ _d, /** @type {any} */ id) => ({ parameters: { id, kind: 'wall', name: 'Vägg', start: [0, 0], end: [5, 0], thickness: 0.2, height: 2.7, type: 'YV-01' }, types: [{ id: 900, guid, name: 'YV-01' }], templates: [], typed: { id: 900, name: 'YV-01', ifc_class: 'IfcWallType', occurrences: 4 }, layered: { thickness: 0.2, type: 'YV-01', typed: true } });
    library.typesOf = async () => [{ guid, name: 'YV-01', kind: 'wall', predefinedType: null, layers: [{ material: 'Betong', thickness: 0.2, category: null, role: null }], layerIds: [11], sets: [] }];
    /** @type {any[]} */ const steps = []; const done = /** @type {number[]} */ ([]);
    try {
      const ed = D.require('ui/bearbeta/element-edit').create({ datasetId: 'x', element: { id: 7, typ: 'IfcWall', namn: 'Vägg' }, ops: () => [], add: async (/** @type {string} */ tool, /** @type {any} */ args) => { steps.push([tool, args]); return { ref: 'new-' + steps.length }; }, onDone: (/** @type {number} */ n) => done.push(n) });
      while (ed.state.loading) await new Promise((r) => setTimeout(r, 20));
      const q = (/** @type {string} */ sel) => /** @type {any} */ (ed.el.querySelector(sel));
      assert.ok(!q('[data-element-edit-thickness-ask]'), 'nothing is asked before the thickness is another');
      const field = q('[data-element-edit-field="thickness"]'); field.value = '0,25'; field.dispatchEvent(new Event('input'));
      assert.ok(!field.error && q('[data-element-edit-thickness-for="type"]').textContent.includes(t('element.edit.thickness.all.wall', { n: 4, name: 'YV-01' })) || q('[data-element-edit-thickness-for="type"]').getAttribute('label') === t('element.edit.thickness.all.wall', { n: 4, name: 'YV-01' }), 'how many have the type');
      assert.equal(await ed.apply(), 0); assert.equal(ed.state.error, t('element.edit.thickness.choose')); assert.equal(steps.length, 0);
      q('[data-element-edit-thickness-for="own"]').click();
      assert.equal(await ed.apply(), 2, 'the type and the element');
      assert.deepEqual([steps.map((x) => x[0]), steps[1][1], done], [['define_type', 'edit_element'], { id: 7, type: 'new-1' }, [2]]);
      ed.destroy();
    } finally { ifcOps.editInfoOf = real; library.typesOf = types; }
  }, 30000);
})();
