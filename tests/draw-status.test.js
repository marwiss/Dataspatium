// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The status chosen once for what is drawn (P-2545, data/draw-status and Rita's tools): which classes have it, that every tool gives it in one
 * undone step with what it draws, that the choice is seen and kept with the model, and that an IFC2X3 file is not offered it. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const drawn = D.require('data/draw-status');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;

  test('Drawn status: only classes with Status in their common set, by the file\'s version (P-2545)', (assert) => {
    const has = (schema, list) => list.map((c) => drawn.takes(c, schema));
    assert.deepEqual(has('IFC4X3_ADD2', ['IfcWall', 'IfcDoor', 'IfcOpeningElement', 'IfcSpaceHeater', 'IfcPipeFitting', 'IfcReinforcingBar', 'IfcSign']), Array(7).fill(true));
    assert.deepEqual(has('IFC4X3_ADD2', ['IfcSpace', 'IfcGeographicElement', 'IfcKerb', 'IfcRail', 'IfcGrid', 'IfcAnnotation', 'IfcAlignment', 'IfcWallType', 'IfcFurnishingElement', 'IfcBuilding', 'IfcTask', '']), Array(12).fill(false));
    assert.deepEqual([drawn.takes('IfcActuator', 'IFC4'), drawn.takes('IfcActuator', 'IFC4X3')], [true, false], 'the two versions differ');
    assert.deepEqual([drawn.takes('IfcWall', 'IFC2X3'), drawn.offered('IFC2X3'), drawn.offered('IFC4'), drawn.offered('')], [false, false, true, true]);
    const at = { status: 'EXISTING', schema: 'IFC4X3', typeOf: (id) => (id === 7 ? 'IfcPipeSegment' : id === 8 ? 'IfcKerb' : 'IfcColumn') };
    assert.deepEqual([drawn.stepArgs('create_wall', { a: 1 }, at), drawn.stepArgs('create_wall', { status: 'NEW' }, at), drawn.stepArgs('create_opening', {}, at)], [{ a: 1, status: 'EXISTING' }, { status: 'NEW' }, {}], 'the step\'s own goes before');
    assert.deepEqual(drawn.stepArgs('create_elements', { operation: 'create_wall', common: { height: 2 }, items: [] }, at).common, { height: 2, status: 'EXISTING' });
    assert.deepEqual(drawn.follow('create_element', { ifc_class: 'IfcBeam' }, { ref: 'new-1' }, at), { ids: ['new-1'], status: 'EXISTING' });
    assert.deepEqual(drawn.follow('copy_elements', { ids: [1, 2] }, { refs: ['new-1', 'new-2'] }, at).ids, ['new-1', 'new-2']);
    assert.ok(drawn.follow('create_fitting', { segments: [7, 7] }, { ref: 'new-3' }, at), 'a pipe\'s fitting');
    for (const [name, args, out] of /** @type {any[]} */ ([['copy_elements', { ids: [1, 8] }, { refs: ['a', 'b'] }], ['create_element', { ifc_class: 'IfcKerb' }, { ref: 'a' }], ['create_wall', {}, { ref: 'a' }], ['create_grid', {}, { ref: 'a' }], ['create_element', { ifc_class: 'IfcBeam' }, { error: 'no' }]])) assert.equal(drawn.follow(name, args, out, at), null, name);
    assert.equal(drawn.follow('create_element', { ifc_class: 'IfcBeam' }, { ref: 'a' }, Object.assign({}, at, { status: '' })), null, 'none chosen: nothing said');
  });

  test('Drawn status: chosen in the bar it holds for walls, doors, slab holes and copies, and Ångra takes both steps (P-2545)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools'); const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('p'); let status = ''; let schema = 'IFC4X3_ADD2';
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: (_x, y) => (Math.abs(y) < 2 ? 42 : null), axisOf: (id) => (id === 42 ? [[0, 0], [6, 0]] : null), snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: (name, args) => writeTools.call(cs, name, args), schema: () => schema, drawnAs: { now: () => status, set: (v) => { status = v; } } });
    document.body.appendChild(bar.el); const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel)); const steps = () => cs.ops.map((op) => op.tool);
    try {
      bar.use('wall'); const menu = () => q('[data-model-tools-drawstatus]');
      assert.ok(menu() && menu().dataset.modelToolsDrawstatus === '' && !q('[data-model-tools-drawn-as]'), 'offered, and nothing chosen');
      const items = menu().items(); assert.deepEqual(items.map((x) => x.id), ['none', ...drawn.STATUSES]); assert.ok(items[0].checked && items.every((x) => !/^model\./.test(x.label)));
      items.find((x) => x.id === 'EXISTING').onSelect();
      assert.deepEqual([status, menu().dataset.modelToolsDrawstatus, q('[data-model-tools-drawn-as]').textContent], ['EXISTING', 'EXISTING', t('model.edit.props.status.EXISTING')], 'seen in the bar and beside the tool\'s name');
      bar.tool.click(0, 30, {}); bar.tool.click(40, 30, {}); assert.deepEqual([steps(), cs.ops[0].status], [['create_wall'], 'EXISTING'], 'a wall takes it itself');
      bar.use('window'); bar.tool.click(20, 0, {}); assert.deepEqual([steps().slice(1), cs.ops[2] && cs.ops[2].status, cs.ops[2] && cs.ops[2].ids], [['create_opening', 'set_status'], 'EXISTING', [cs.ops[1].ref]], JSON.stringify(q('[data-model-tools-error]') && q('[data-model-tools-error]').textContent));
      q('[data-model-tools-undo]').querySelector('button').click(); assert.deepEqual(steps(), ['create_wall'], 'Ångra takes the window and its status');
      q('[data-model-tools-redo]').querySelector('button').click(); assert.deepEqual(steps(), ['create_wall', 'create_opening', 'set_status'], 'and Gör om gives both');
      menu().items().find((x) => x.id === 'none').onSelect(); bar.tool.click(45, 0, {}); assert.deepEqual([steps().slice(3), q('[data-model-tools-drawn-as]')], [['create_opening'], null], 'none chosen: nothing said');
      bar.use('measure'); menu().items().find((x) => x.id === 'NEW').onSelect(); assert.ok(!q('[data-model-tools-drawn-as]'), 'Mät draws nothing'); assert.equal(menu().dataset.modelToolsDrawstatus, 'NEW', 'but the bar says it still');
      assert.equal(bar.menuItem('drawstatus').label, t('model.edit.drawstatus'), 'its two letters');
      schema = 'IFC2X3'; bar.use('wall'); assert.equal(menu(), null, 'an older file has no such property'); const n = cs.ops.length;
      bar.tool.click(0, 40, {}); bar.tool.click(40, 40, {}); assert.deepEqual([cs.ops.length, 'status' in cs.ops[n]], [n + 1, false]);
    } finally { bar.destroy(); bar.el.remove(); }
    // Where the view only looks nothing is drawn, so there is no status to choose for it (G770).
    const looking = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: () => ({ error: 'no' }), schema: () => 'IFC4X3_ADD2', looks: () => true, drawnAs: { now: () => '', set() {} } });
    document.body.appendChild(looking.el);
    try { assert.ok(looking.el.querySelector('[data-model-tools-storey]') && !looking.el.querySelector('[data-model-tools-drawstatus]'), 'the storey, and no status'); assert.equal(looking.menuItem('drawstatus').disabled, true); } finally { looking.destroy(); looking.el.remove(); }
  }, 60000);

  test('Drawn status: kept with the model\'s dataset, out of the file (P-2545)', async (assert) => {
    const s = D.require('tests/fixtures/small-ifc').start({}); s.contain(s.storeys[0], [s.add(`IFCWALL('${s.G()}',$,'V',$,$,#${s.place()},#${s.box(5, 0.2, 1)},$,.SOLIDWALL.)`)]);
    const ds = await D.require('io/import').run(s.file(), { format: 'model' }, null, 'Ritstatus');
    try {
      assert.equal(await drawn.of(ds.id), ''); await drawn.keep(ds.id, 'TEMPORARY'); assert.equal(await drawn.of(ds.id), 'TEMPORARY');
      const bytes = await datasets.exportBytes(ds.id); await datasets.replaceBytes(ds.id, bytes); assert.equal(await drawn.of(ds.id), 'TEMPORARY', 'read out of the file it is kept in');
      await drawn.keep(ds.id, 'nonsense'); assert.equal(await drawn.of(ds.id), '');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 60000);
})();
