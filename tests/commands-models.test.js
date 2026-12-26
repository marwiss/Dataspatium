// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for what is kept beside a model: the rules that give a schedule's tasks their elements, what they take and the
 * steps they give (P-2879). Made-up houses. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  commands.setStrict(true); const yes = { approve: async () => true };
  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  const refused = async (assert, name, args, text) => { const bad = await commands.run(name, args, yes); assert.ok(!bad.ok && bad.error === text, JSON.stringify([bad, text])); };
  const clean = async (before) => { await datasets.flushSaves(); for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); };
  const there = async () => new Set((await datasets.list('all')).map((d) => d.id));
  const house = (walls, name, extra = []) => D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls, name: name + '.ifc' }).replace(/ENDSEC;\s*END-ISO-10303-21;/, () => extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;')], name + '.ifc'), { format: 'model' }, null, name);

  test('commands-models: rules give the tasks of a schedule their elements, and the model is only changed by the steps', async (assert) => {
    const before = await there();
    try {
      const TASK = '0Plan4e000000000000010';
      const d = await house(2, 'Regelhuset', ["#9001=IFCWORKSCHEDULE('0Plan4e000000000000001',$,'Bygget',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);", `#9010=IFCTASK('${TASK}',$,'Resa stomme',$,$,'5',$,$,$,.F.,$,#9021,.CONSTRUCTION.);`,
        "#9021=IFCTASKTIME($,$,$,.ELAPSEDTIME.,'P5D','2026-01-05T07:00:00','2026-01-09T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", "#9031=IFCRELASSIGNSTOCONTROL('0Plan4e000000000000031',$,$,$,(#9010),$,#9001);"]);
      const { engine } = await datasets.ensureOpen(d.id); const cls = String((await engine.exec("select typ from data where typ like 'IfcWall%' limit 1"))[0].values[0][0]); const sum = (await datasets.get(d.id)).updatedAt;
      const none = await run(assert, 'list_schedule_rules', { dataset: 'Regelhuset', schedule: null, with_steps: null }); assert.deepEqual([none.schedule.name, none.rules, none.adds, none.steps, none.without_elements.map((k) => k.guid)], ['Bygget', [], 0, null, [TASK]]);
      const rule = { task: 'Resa stomme', by: null, storey: null, ifc_class: cls, type: null, property: null, value: null };
      const set = await run(assert, 'update_schedule_rules', { dataset: d.id, schedule: 'bygget', rules: [rule, { task: null, by: 'tag' }] });
      assert.deepEqual([set.rules.length, set.rules[0].task.guid, set.rules[0].problem, set.rules[1].by], [2, TASK, null, 'tag']); assert.ok(set.adds >= 2 && set.rules[0].adds === set.adds, JSON.stringify(set.rules));
      assert.equal((await datasets.get(d.id)).updatedAt, sum, 'the model is as it was');
      const got = await run(assert, 'list_schedule_rules', { dataset: d.id, with_steps: true }); const steps = JSON.parse(got.steps); assert.deepEqual([steps.length, steps[0].tool, steps[0].phase, steps[0].ids.length], [1, 'assign_phase', 9010, set.adds]);
      const tried = await run(assert, 'check_model_changes', { dataset: d.id, steps: got.steps, preview: false }); assert.equal(tried.wrong, 0, JSON.stringify(tried.steps));
      await refused(assert, 'update_schedule_rules', { dataset: d.id, rules: [{ task: 'Riva' }] }, t('commands.err.missing', { what: t('schedulerules.task'), ref: 'Riva' }));
      await refused(assert, 'update_schedule_rules', { dataset: d.id, rules: [{ task: '5' }] }, t('commands.schedule.rule', { n: 1, why: t('schedulerules.lacks.what') }));
      assert.equal((await run(assert, 'list_schedule_rules', { dataset: d.id })).rules.length, 2, 'the rules kept are as they were');
      const bare = await house(1, 'Utan plan'); await refused(assert, 'list_schedule_rules', { dataset: bare.id }, t('commands.schedule.none', { name: 'Utan plan' }));
    } finally { await clean(before); }
    return 'ok';
  }, 120000);
  // --- next
})();
