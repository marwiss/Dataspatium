// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for Ny … in the structures beside the spatial one and Ny struktur (P-62, ui/bearbeta/structure-kinds): what is offered, the steps and the form. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => D.ensure(['ai'], () => D.require('ui/bearbeta/structure-kinds'));
  const guid = (n) => '2O2Fr$t4X7Zf8NOew3F' + String(n).padStart(3, '0');
  const row = (c, id, n = 'Rad') => ({ c, id, n, g: guid(id) });
  const WALL = Object.assign(row('IfcWallStandardCase', 30, 'Vägg'), { x: 1 }); const DUCT = Object.assign(row('IfcDuctSegment', 31, 'Kanal'), { x: 1 }); const ROOM = Object.assign(row('IfcSpace', 32, 'Rum'), { x: 1, s: 1 });

  test('structure kinds: groups, inventories, schedules, tasks, costs and types offer what goes under them, and Ny struktur starts each', async (assert) => {
    const k = await ai();
    const ids = (c, schema = 'IFC4') => k.choicesFor(row(c, 1), { schema }).map((x) => x.id.replace('kind-', ''));
    assert.deepEqual([ids('IfcWorkPlan'), ids('IfcWorkSchedule'), ids('IfcTask'), ids('IfcCostSchedule'), ids('IfcCostItem')], [['plan'], ['task'], ['task', 'to-task'], ['item'], ['item', 'to-item']]);
    assert.deepEqual([ids('IfcBuildingSystem'), ids('IfcInventory'), ids('IfcWallType'), ids('IfcDoorType'), ids('IfcWall')], [['group-IfcBuildingSystem'], ['group-IfcAsset'], ['to-type'], [], []], 'a door takes its shape from its type');
    assert.ok(ids('IfcGroup').includes('group-IfcAsset') && !ids('IfcGroup', 'IFC2X3').includes('group-IfcAsset') && ids('IfcGroup', 'IFC4X3_ADD2').includes('group-IfcBuiltSystem'), 'as the schema has them');
    const starts = k.startsFor({ schema: 'IFC4' });
    assert.deepEqual(starts.slice(-3).map((x) => x.id), ['kind-plan', 'kind-costs', 'kind-analysis-model']);
    assert.deepEqual([ids('IfcStructuralAnalysisModel'), ids('IfcStructuralCurveMember'), ids('IfcStructuralLoadCase'), k.analysisOf('kind-analysis-node'), k.analysisOf('kind-plan')], [['analysis-node', 'analysis-line', 'analysis-surface', 'analysis-group', 'analysis-edit'], ['analysis-load', 'analysis-edit'], ['analysis-edit'], 'node', null]);
    for (const x of k.choicesFor(row('IfcStructuralAnalysisModel', 1), { schema: 'IFC4' })) assert.ok(x.icon && !/model\.structure/.test(x.label + x.tip), x.id);
    assert.deepEqual([k.startsFor({ schema: 'IFC4', has: (n) => n === 'create_cost_schedule' }).map((x) => x.id), k.startsFor({ schema: null })], [['kind-costs'], []], 'what the core has');
    for (const x of starts.concat(k.choicesFor(row('IfcTask', 1), { schema: 'IFC4' }))) assert.ok(x.icon && !x.label.includes('model.structure') && !x.tip.includes('model.structure'), x.id);
  }, 30000);

  test('structure kinds: the steps are ones the write tools take and describe', async (assert) => {
    const k = await ai(); const t = D.require('ui/i18n').t; const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('structure-kinds'); const project = row('IfcProject', 1, 'P');
    const go = (id, on, v, marked = [], schema = 'IFC4') => {
      const step = k.stepFor('kind-' + id, on, v, { schema, marked });
      assert.ok(!step.error, id + ': ' + step.error);
      const out = writeTools.call(cs, step.tool, step.args);
      assert.ok(out.ok, id + ': ' + JSON.stringify(out));
      const op = cs.ops[cs.ops.length - 1]; const line = writeTools.describe(op);
      assert.ok(line && !/\{\w+\}/.test(line) && !line.includes('ai.change.'), 'described: ' + line);
      return op;
    };
    const etapp = go('group-IfcGroup', project, { name: 'Etapp 1' }, [WALL, ROOM]);
    assert.deepEqual([etapp.ifc_class, etapp.ids, 'parent' in etapp], ['IfcGroup', [guid(30)], false], 'the marked elements, under no group');
    assert.deepEqual(go('group-IfcZone', row('IfcGroup', 5), { name: 'Lgh 1' }, [WALL, ROOM]).ids, [guid(32)], 'a zone takes the room');
    assert.deepEqual(go('group-IfcDistributionSystem', project, { name: 'LB01' }, [WALL, DUCT]).ids, [guid(31)]);
    assert.equal(go('group-IfcInventory', project, { name: 'Inventarier', kind: 'FURNITUREINVENTORY' }).predefined_type, 'FURNITUREINVENTORY');
    assert.equal(go('group-IfcAsset', row('IfcInventory', 6), { name: 'Pump 1' }).parent, guid(6));
    assert.equal(go('plan', row('IfcWorkPlan', 7, 'Bygget'), { name: 'Stomme', start: '2027-01-11' }).plan, 'Bygget');
    const task = go('task', row('IfcTask', 8), { name: 'Montera', start: '2027-01-11', finish: '2027-01-15' });
    assert.deepEqual([task.parent, 'schedule' in task, task.finish], [guid(8), false, '2027-01-15']);
    assert.equal(go('task', row('IfcWorkSchedule', 9), { name: 'Gjuta' }).schedule, guid(9));
    assert.equal(go('costs', project, { name: 'Kalkyl', currency: 'sek' }).currency, 'SEK');
    assert.equal(go('item', row('IfcCostSchedule', 10), { name: 'Väggar', identification: '1.1' }).schedule, guid(10));
    assert.deepEqual([go('to-task', row('IfcTask', 8), {}, [WALL]).phase, go('to-item', row('IfcCostItem', 11), {}, [WALL]).item], [guid(8), guid(11)]);
    assert.deepEqual(go('to-type', row('IfcWallType', 12), {}, [WALL, DUCT]).ids, [guid(30)], 'only the type\'s class');
    const no = (id, on, v, marked = [], schema = 'IFC4') => k.stepFor('kind-' + id, on, v, { schema, marked }).error;
    assert.equal(no('task', row('IfcTask', 8), { name: ' ' }), t('model.structure.new.noname'));
    assert.equal(no('task', row('IfcTask', 8), { name: 'A', start: '2027-02-02', finish: '2027-02-01' }), t('schedule4d.err.order'));
    assert.equal(no('to-type', row('IfcWallType', 12), {}, [DUCT]), t('model.structure.kind.to-type.none'));
    assert.equal(no('group-IfcGroup', project, { name: 'G' }, [], 'IFC2X3'), t('model.structure.new.group.members'));
    assert.equal(k.stepFor('kind-plan', project, { name: 'T' }, { schema: 'IFC2X3' }).args.identification, 'T', 'IFC2X3 asks for one');
  }, 30000);

  test('structure kinds: the form says who comes along, refuses in the person\'s words and makes the step', async (assert) => {
    const k = await ai(); const t = D.require('ui/i18n').t; const steps = []; let done = 0; let closed = 0;
    const form = k.create({ choice: 'kind-group-IfcGroup', row: row('IfcProject', 1, 'P'), schema: 'IFC4', marked: () => [WALL], add: (tool, args) => { steps.push([tool, args]); return { ok: true }; }, onDone: () => { done++; }, onClose: () => { closed++; } });
    document.body.appendChild(form.el);
    try {
      assert.equal(form.el.querySelector('[data-structure-kind-taken]').getAttribute('data-structure-kind-taken'), '1');
      assert.equal(await form.make(), false);
      assert.equal(form.el.querySelector('[data-op-error]').textContent, t('model.structure.new.noname'));
      const name = /** @type {any} */ (form.el.querySelector('[data-op-field="name"]')); name.value = 'Etapp 1'; name.dispatchEvent(new Event('input')); assert.deepEqual([form.el.querySelector('[data-op-error]').hidden, form.state.error], [true, ''], 'the refusal goes when the field is filled');
      assert.equal(await form.make(), true);
      assert.deepEqual([steps.map((x) => [x[0], x[1].name, x[1].ids]), done], [[['create_group', 'Etapp 1', [guid(30)]]], 1]);
      /** @type {any} */ (form.el.querySelector('[data-structure-kind-cancel]')).click();
      assert.equal(closed, 1);
    } finally { form.destroy(); }
  }, 30000);
})();
