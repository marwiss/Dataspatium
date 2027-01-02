// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for what is kept beside a model: the rules that give a schedule's tasks their elements, what they take and the
 * steps they give (P-2879); the files of the building's diary (P-2877); control points (P-3356); coordination models (P-2871); design alternatives (P-2873). Made-up houses. No network.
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
      const above = await run(assert, 'update_schedule_rules', { dataset: d.id, rules: [Object.assign({}, rule, { ifc_class: 'IfcBuildingElement' })] }); assert.ok(above.adds >= set.adds, 'a class stands for its subclasses: ' + JSON.stringify(above.rules));
      await run(assert, 'update_schedule_rules', { dataset: d.id, rules: [rule, { task: null, by: 'tag' }] });
      const got = await run(assert, 'list_schedule_rules', { dataset: d.id, with_steps: true }); const steps = JSON.parse(got.steps); assert.deepEqual([steps.length, steps[0].tool, steps[0].phase, steps[0].ids.length], [1, 'assign_phase', 9010, set.adds]);
      const tried = await run(assert, 'check_model_changes', { dataset: d.id, steps: got.steps, preview: false }); assert.equal(tried.wrong, 0, JSON.stringify(tried.steps));
      await refused(assert, 'update_schedule_rules', { dataset: d.id, rules: [{ task: 'Riva' }] }, t('commands.err.missing', { what: t('schedulerules.task'), ref: 'Riva' }));
      await refused(assert, 'update_schedule_rules', { dataset: d.id, rules: [{ task: '5' }] }, t('commands.schedule.rule', { n: 1, why: t('schedulerules.lacks.what') }));
      assert.equal((await run(assert, 'list_schedule_rules', { dataset: d.id })).rules.length, 2, 'the rules kept are as they were');
      const bare = await house(1, 'Utan plan'); await refused(assert, 'list_schedule_rules', { dataset: bare.id }, t('commands.schedule.none', { name: 'Utan plan' }));
    } finally { await clean(before); }
    return 'ok';
  }, 120000);
  test('commands-models: a file is kept for the diary by its sum, named by a step, and never taken away while the model names it', async (assert) => {
    const before = await there();
    try {
      const d = await house(1, 'Loggboken'); const text = 'Besiktning utan anmärkning'; const base64 = btoa(String.fromCharCode(...new TextEncoder().encode(text)));
      const no = await commands.run('add_logbook_file', { dataset: d.id, name: 'intyg.txt', content_base64: base64 }); assert.ok(!no.ok && no.refused, 'never without the person');
      const one = await run(assert, 'add_logbook_file', { dataset: 'Loggboken', name: 'intyg.txt', content_base64: base64, from: null, file: null }); const files = D.require('data/log-files'); const sum = one.identification.slice(7);
      assert.ok(/^sha256:[0-9a-f]{64}$/.test(one.identification) && one.name === 'intyg.txt' && !one.was_there && one.bytes === new TextEncoder().encode(text).length, JSON.stringify(one)); assert.equal(new TextDecoder().decode((await files.get(d.id, sum)).bytes), text);
      const doc = await D.require('data/dataset-files').createDataset({ name: 'Intygen', kind: 'document', columns: [{ name: 'fil', type: 'text' }], rows: [['samma.txt']], files: [{ name: 'samma.txt', kind: 'original', type: 'text/plain', bytes: new TextEncoder().encode(text) }] }); const again = await run(assert, 'add_logbook_file', { dataset: d.id, from: doc.id }); assert.deepEqual([again.identification, again.was_there, again.name], [one.identification, true, 'intyg.txt'], 'the same file once');
      const { engine } = await datasets.ensureOpen(d.id); const wall = Number((await engine.exec("select id from data where typ like 'IfcWall%' limit 1"))[0].values[0][0]);
      const tried = await run(assert, 'check_model_changes', { dataset: d.id, steps: JSON.stringify([{ tool: 'set_document', ids: [wall], name: 'Intyg', identification: one.identification }]), preview: false }); assert.equal(tried.wrong, 0, JSON.stringify(tried.steps));
      assert.deepEqual((await run(assert, 'list_logbook_files', { dataset: d.id })).files.map((f) => [f.identification, f.named]), [[one.identification, false]]);
      const named = await house(1, 'Loggboken 2', [`#9001=IFCDOCUMENTINFORMATION('${one.identification}','Intyg',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);`]); await run(assert, 'add_logbook_file', { dataset: named.id, name: 'intyg.txt', content_base64: base64 });
      assert.equal((await run(assert, 'list_logbook_files', { dataset: named.id })).files[0].named, true); await refused(assert, 'delete_logbook_file', { dataset: named.id, identification: one.identification }, t('commands.logbook.named', { name: 'intyg.txt' }));
      await run(assert, 'delete_logbook_file', { dataset: d.id, identification: one.identification }); assert.equal((await files.list(d.id)).length, 0);
      await refused(assert, 'add_logbook_file', { dataset: d.id, name: 'x.txt' }, t('commands.logbook.one'));
    } finally { await clean(before); }
    return 'ok';
  }, 60000);
  test('commands-models: a control point is added, changed and deleted, and never approved nor changed once it has been checked', async (assert) => {
    const before = await there(); const country = D.require('data/country'); const was = country.choice();
    try {
      await country.set('SE'); const d = await house(2, 'Kontrollhuset'); const plan = await D.ensure(['issues'], () => D.require('data/control-plan')); const { engine } = await datasets.ensureOpen(d.id); const wall = (await engine.exec("select guid, id from data where typ like 'IfcWall%' limit 1"))[0].values[0];
      const at = (await datasets.get(d.id)).rowCount; assert.deepEqual((await run(assert, 'list_control_points', { dataset: d.id })).points, []);
      const base = { dataset: 'Kontrollhuset', title: 'Brandtätning runt rör', requirement: 'Brandskyddsbeskrivningen, avsnitt 5', basis: null, method: 'visual', who: 'Entreprenören', role: 'contractor', stage: 'Före inklädnad', due: null, documentation: 'photo', properties: [3, 2, 2], elements: [String(wall[0])] };
      const no = await commands.run('add_control_point', base); assert.ok(!no.ok && no.refused, 'never without the person'); assert.equal((await plan.list(d.id)).length, 0);

      // What is wrong is told before the person is asked.
      let asked = 0; const wrong = async (name, args, text) => { const got = await commands.run(name, args, { approve: async () => { asked += 1; return true; } }); assert.ok(!got.ok && (!text || got.error === text), JSON.stringify([name, got, text])); };
      await wrong('add_control_point', Object.assign({}, base, { title: ' ' }), t('controlplan.err.title')); for (const due of ['i mars', '2027-02-30']) await wrong('add_control_point', Object.assign({}, base, { due }), t('controlplan.err.due'));
      await wrong('add_control_point', Object.assign({}, base, { elements: ['0Finns0inte00000000000'] }), t('commands.issue.err.elements', { name: 'Kontrollhuset', list: '0Finns0inte00000000000' })); await wrong('add_control_point', Object.assign({}, base, { properties: [12] })); await wrong('add_control_point', Object.assign({}, base, { method: 'gissning' }));
      for (const more of [{ status: 'done' }, { result: 'pass' }]) { await wrong('add_control_point', Object.assign({}, base, more)); await wrong('change_control_point', Object.assign({ dataset: d.id, point: 'x' }, more)); }
      await country.set('NO'); await wrong('add_control_point', base, t('commands.control.sweden')); await country.set('SE'); assert.deepEqual([asked, (await plan.list(d.id)).length], [0, 0], 'nobody was asked');

      const made = (await run(assert, 'add_control_point', base)).point; const kept = await plan.get(d.id, made.id);
      assert.deepEqual([made.status, made.checks, made.locked, made.properties, made.elements, made.basis], ['open', 0, false, [2, 3], [String(wall[0])], null]); assert.deepEqual([kept.kind, kept.requirement, kept.method, kept.role, kept.documentation, kept.elementIds], ['point', base.requirement, 'visual', 'contractor', 'photo', [Number(wall[1])]]);
      assert.deepEqual((await run(assert, 'list_control_points', { dataset: d.id })).points, [made]); assert.equal((await datasets.get(d.id)).rowCount, at, 'the model is as it was');

      const next = await run(assert, 'change_control_point', { dataset: d.id, point: 'brandtätning runt rör', title: null, due: '2027-03-01', stage: '', role: '', properties: [2] });
      assert.deepEqual(next.changed, [{ field: 'role', was: 'contractor', now: null }, { field: 'stage', was: 'Före inklädnad', now: null }, { field: 'due', was: null, now: '2027-03-01' }, { field: 'properties', was: '2, 3', now: '2' }]); assert.deepEqual([next.point.who, next.point.requirement, next.point.elements.length], ['Entreprenören', base.requirement, 1]);
      await wrong('change_control_point', { dataset: d.id, point: made.id, due: '2027-03-01' }, t('commands.control.nothing')); await wrong('change_control_point', { dataset: d.id, point: made.id, title: '' }, t('controlplan.err.title'));
      await wrong('delete_control_point', { dataset: d.id, point: 'Riva' }, t('commands.err.missing', { what: t('controlplan.new'), ref: 'Riva (Kontrollhuset)' })); const visit = await plan.add(d.id, { kind: 'visit', title: 'Arbetsplatsbesök' }); await wrong('delete_control_point', { dataset: d.id, point: visit.guid });
      const twin = (await run(assert, 'add_control_point', Object.assign({}, base, { elements: null }))).point; await wrong('delete_control_point', { dataset: d.id, point: base.title }, t('commands.err.ambiguous', { what: t('controlplan.new'), ref: base.title + ' (Kontrollhuset)' }));
      const gone = await run(assert, 'delete_control_point', { dataset: d.id, point: twin.id }); assert.deepEqual([gone.deleted.id, gone.deleted.requirement], [twin.id, base.requirement]); assert.deepEqual((await plan.list(d.id)).map((p) => p.guid), [made.id, visit.guid]);

      // Once the person has checked it, set its status or given it a deviation, no command changes or deletes it.
      const held = async (id, title, why) => { const one = async () => { const p = await plan.get(d.id, id); return JSON.stringify([p.title, p.status, p.requirement, p.verifications.length]); }; const as = await one(); assert.ok((await run(assert, 'list_control_points', { dataset: d.id })).points.find((p) => p.id === id).locked, why); asked = 0;
        await wrong('change_control_point', { dataset: d.id, point: id, requirement: 'Ett lägre krav' }, t('commands.control.locked', { title })); await wrong('delete_control_point', { dataset: d.id, point: id }, t('commands.control.locked', { title })); assert.deepEqual([asked, await one()], [0, as], why); };
      await plan.addVerification(d.id, made.id, { result: 'pass', who: 'Entreprenören' }); await held(made.id, base.title, 'approved'); await plan.setStatus(d.id, made.id, 'open'); await held(made.id, base.title, 'opened again with its result');
      const void_ = await plan.add(d.id, { kind: 'point', title: 'Makulerad' }); await plan.setStatus(d.id, void_.guid, 'void'); await held(void_.guid, 'Makulerad', 'cancelled'); const off = await plan.add(d.id, { kind: 'point', title: 'Avviker' }); await plan.addDeviation(d.id, off.guid, {}); await plan.setStatus(d.id, off.guid, 'open'); await held(off.guid, 'Avviker', 'with a deviation');
    } finally { await country.set(was); await clean(before); }
    return 'ok';
  }, 120000);
  test('commands-models: a coordination model says which files, which versions and who, and links them again', async (assert) => {
    const before = await there();
    try {
      const a = await house(3, 'Hus A'); const k = await house(2, 'Stomme K'); const v = await house(1, 'Rör V'); const links = D.require('data/model-links');
      const made = await run(assert, 'create_coordination_model', { dataset: 'Hus A', name: null, files: ['Stomme K'], responsible: [{ dataset: 'Stomme K', responsible: 'Konstruktören' }], keep_versions: true });
      assert.deepEqual([made.name, made.model.name, made.files.map((f) => [f.name, f.responsible, f.state]), await links.read(a.id)], [t('coord.name.default', { name: 'Hus A' }), 'Hus A', [['Hus A', null, 'same'], ['Stomme K', 'Konstruktören', 'same']], [k.id]]);
      assert.equal((await datasets.listVersions(k.id)).length, 1, 'the version kept');
      await links.write(a.id, [v.id]); const all = await run(assert, 'list_coordination_models', { dataset: a.id }); assert.deepEqual([all.models.length, all.models[0].files.map((f) => f.state)], [1, ['same', 'unlinked', 'added']]); assert.equal((await run(assert, 'list_coordination_models', { dataset: k.id })).models.length, 0);
      const back = await run(assert, 'apply_coordination_model', { coordination: made.id }); assert.deepEqual([back.missing, back.files.map((f) => f.state), await links.read(a.id)], [[], ['same', 'same'], [k.id]]);
      await links.write(a.id, [k.id, v.id]); const next = await run(assert, 'update_coordination_model', { coordination: made.name, name: 'Samordning 2', responsible: [{ dataset: v.id, responsible: 'VVS' }], keep_versions: false });
      assert.deepEqual([next.id, next.name, next.files.map((f) => f.responsible)], [made.id, 'Samordning 2', [null, 'Konstruktören', 'VVS']], 'who answered before still does');
      const bad = await commands.run('apply_coordination_model', { coordination: a.id }, yes); assert.ok(!bad.ok && bad.error.includes('Samordning 2'), bad.error);
    } finally { await clean(before); }
    return 'ok';
  }, 120000);
  test('commands-models: design alternatives are kept beside the model, compared, shown one at a time and taken away', async (assert) => {
    const before = await there();
    try {
      const d = await house(3, 'Alternativhuset'); const { engine } = await datasets.ensureOpen(d.id); const [w1, w2, w3] = (await engine.exec("select guid from data where typ like 'IfcWall%' order by id limit 3"))[0].values.map((r) => String(r[0])); const sum = (await datasets.get(d.id)).updatedAt;
      const made = await run(assert, 'create_design_question', { dataset: 'Alternativhuset', question: 'Väggens läge', alternatives: [{ name: 'A', elements: [w1] }, { name: 'B', elements: [w2, w3] }], shown: 'b' });
      assert.deepEqual([made.shown, made.alternatives.map((x) => x.elements.length)], ['B', [1, 2]]); const designs = D.require('data/design-options'); assert.deepEqual(designs.hiddenOf(await designs.read(d.id)), [w1], 'the other is hidden in the view');
      const got = await run(assert, 'list_design_questions', { dataset: d.id, question: 'väggens läge' }); const count = got.comparison.find((r) => r.measure === 'count'); assert.deepEqual(count.values.map((v) => [v.alternative, v.value]), [['A', 1], ['B', 2]]); assert.equal((await run(assert, 'list_design_questions', { dataset: d.id })).comparison, null);
      const all = await run(assert, 'update_design_question', { dataset: d.id, question: 'Väggens läge', name: 'Väggen', alternatives: null, shown: '' }); assert.deepEqual([all.question, all.shown, all.alternatives.length], ['Väggen', null, 2]);
      const less = await run(assert, 'update_design_question', { dataset: d.id, question: 'Väggen', name: null, alternatives: [{ name: 'A', elements: [w1, w1] }], shown: null }); assert.deepEqual(less.alternatives, [{ name: 'A', elements: [w1] }]);
      await refused(assert, 'create_design_question', { dataset: d.id, question: 'Väggen', alternatives: [] }, t('designs.taken', { name: 'Väggen' }));
      await refused(assert, 'update_design_question', { dataset: d.id, question: 'Väggen', alternatives: [{ name: 'A', elements: ['finnsinte'] }] }, t('commands.issue.err.elements', { name: 'Alternativhuset', list: 'finnsinte' }));
      await refused(assert, 'update_design_question', { dataset: d.id, question: 'Väggen', shown: 'C' }, t('commands.err.among', { what: 'C', name: 'Alternativhuset', list: 'A' }));
      await run(assert, 'delete_design_question', { dataset: d.id, question: 'Väggen' }); assert.deepEqual((await run(assert, 'list_design_questions', { dataset: d.id })).questions, []); assert.equal((await datasets.get(d.id)).updatedAt, sum, 'the model is as it was');
    } finally { await clean(before); }
    return 'ok';
  }, 60000);
})();
