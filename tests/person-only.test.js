// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what only a person does in a model (ai/person-only, B-404): an AI is offered no operation that approves, and a step of one
 * is refused in the AI panel's change set, a script's steps, the assistant's plans and every command an AI or the bridge asks for, in
 * what they start too, before the person is asked; an approval that is there is not changed by its attributes either. The person's own
 * hand and code still approve, under the usual approval.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const REL = '0ApprovalWall100000001';
  let model = null; let wall = 0;

  const base = () => D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
  async function ready() {
    await D.ensure(['bearbeta', 'ai', 'flows', 'assistant'], () => null);
    if (model) return;
    const text = base(); wall = Number((/#(\d+)=IFCWALL\('[^']*',#\d+,'Vägg 1\.1'/.exec(text) || [])[1]);
    const file = new File([text.replace('ENDSEC;\nEND-ISO-10303-21;', ["#99201=IFCAPPROVAL('KO-1','Prov',$,$,'Not approved',$,$,$,$);",
      `#99202=IFCRELASSOCIATESAPPROVAL('${REL}',$,$,$,(#${wall}),#99201);`, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n'))], 'prov.ifc');
    model = await D.require('io/import').run(file, { format: 'model' }, null, 'Bara personen');
  }
  const approval = () => ({ name: 'Etapp 1', status: 'Approved', ids: [wall] });

  test('person only: the AI is offered no approval, and its change set and its script take none; the person\'s hand does', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const stepWriter = D.require('ai/step-writer'); const script = D.require('ai/change-script'); const said = D.require('ai/person-only').SAID;
    assert.ok(writeTools.has('set_approval') && !writeTools.AI_TOOLS.some((x) => x.name === 'set_approval') && writeTools.AI_TOOLS.length === writeTools.TOOLS.length - D.require('ai/person-only').OPERATIONS.length);
    const cs = writeTools.create(model.id);
    assert.equal((await stepWriter.call(cs, 'set_approval', approval())).error, said);
    assert.equal(writeTools.call(cs, 'set_approval', approval(), { by: 'ai' }).error, said, 'nor past the step writer');
    assert.equal((await script.apply(cs, [['set_approval', approval()]])).error.includes(said), true, 'nor by a script');
    for (const [id, attributes] of [[99201, { Status: 'Approved' }], ['99201', { GivingApproval: { ref: 1 } }], [REL, { RelatedObjects: [{ ref: wall }] }], [99202, { Name: 'x' }]]) {
      assert.equal((await stepWriter.call(cs, 'set_entity_attributes', { id, attributes })).error, said, 'the approval that is there: ' + id);
    }
    assert.equal(cs.ops.length, 0);
    const named = await stepWriter.call(cs, 'set_entity_attributes', { id: wall, attributes: { Name: 'Vägg A' } });
    assert.ok(named.ok, named.error);
    const again = await stepWriter.call(cs, 'revise_step', { step: 1, tool: 'set_approval', arguments: JSON.stringify(approval()) });
    assert.equal(again.error, said, 'nor by mending a step into one');
    assert.ok(writeTools.call(cs, 'set_approval', approval(), { by: 'hand' }).ok, 'the person\'s own');
    return 'ok';
  });

  test('person only: an approval made a moment ago, that waits to be saved, is not changed by an AI either', async (assert) => {
    await ready();
    const said = D.require('ai/person-only').SAID; const person = D.require('ai/person-only'); const stepWriter = D.require('ai/step-writer'); const commands = D.require('data/commands'); const text = base(); const on = Number((/#(\d+)=IFCWALL\('[^']*',#\d+,'Vägg 1\.1'/.exec(text) || [])[1]);
    const own = await D.require('io/import').run(new File([text], 'nyss.ifc'), { format: 'model' }, null, 'Nyss godkänd'); await datasets.saveNow(own.id);
    try {
      const steps = [[99301, { Status: 'Draft' }], ['0ApprovalWall100000002', { Name: 'x' }], [99302, { Description: 'x' }]].map(([id, attributes]) => ({ tool: 'set_entity_attributes', args: { id, attributes } }));
      assert.equal(await person.check(own.id, steps), null, 'the model is looked in, and has none');
      const { engine } = await datasets.ensureOpen(own.id); const now = text.replace('ENDSEC;\nEND-ISO-10303-21;', ["#99301=IFCAPPROVAL('KO-2','Prov',$,$,'Not approved',$,$,$,$);", `#99302=IFCRELASSOCIATESAPPROVAL('0ApprovalWall100000002',$,$,$,(#${on}),#99301);`, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n'));
      await D.require('data/model').replaceOriginal({ engine, datasetId: own.id }, new TextEncoder().encode(now), 'nyss.ifc'); await datasets.scheduleSave(own.id, 60000);
      for (const s of steps) assert.equal(await person.check(own.id, [s]), said, 'not saved yet: ' + s.args.id);
      const cs = D.require('ai/write-tools').create(own.id); assert.equal((await stepWriter.call(cs, 'set_entity_attributes', steps[0].args)).error, said, 'in the AI panel'); assert.equal(cs.ops.length, 0);
      let asks = 0; const out = await commands.run('change_model', { dataset: own.id, steps: [Object.assign({ tool: 'set_entity_attributes' }, steps[0].args)] }, { ai: true, approve: async () => { asks++; return true; } });
      assert.ok(!out.ok && out.error === t('commands.err.person') && asks === 0, 'nor by a command, and nobody is asked: ' + JSON.stringify(out));
      await datasets.saveNow(own.id); assert.equal(await person.check(own.id, steps.slice(0, 1)), said, 'nor when it is saved'); return steps.length + ' steps';
    } finally { await datasets.remove(own.id).catch(() => {}); }
  });

  test('person only: a command an AI asks for approves nothing, whichever way, and nobody is asked', async (assert) => {
    await ready();
    const commands = D.require('data/commands'); const flows = D.require('data/flows'); const said = t('commands.err.person');
    let asks = 0; const ai = { ai: true, approve: async () => { asks++; return true; } };
    const step = Object.assign({ tool: 'set_approval' }, approval()); const status = { tool: 'set_entity_attributes', id: 99201, attributes: { Status: 'Approved' } };
    const calls = [
      ['model.set_approval', Object.assign({ dataset: model.id }, approval())],
      ['change_model', { dataset: model.id, steps: [step] }],
      ['change_model', { dataset: model.id, steps: [{ tool: 'model.set_approval', arguments: approval() }] }],
      ['change_model', { dataset: 'Bara personen', steps: [status] }],
      ['check_model_changes', { dataset: model.id, steps: [step] }],
      ['apply_operation', { dataset: model.id, operation: 'ifc_changeset', params: { changes: JSON.stringify([step]) } }],
      ['table.ifc_changeset', { dataset: model.id, changes: JSON.stringify([status]) }],
    ];
    for (const [name, args] of calls) {
      const out = await commands.run(name, args, ai);
      assert.ok(!out.ok && out.error === said && out.person === true, name + ': ' + JSON.stringify(out));
    }
    assert.equal(asks, 0, 'nobody was asked');
    const plan = await commands.run('run_plan', { name: 'Prov', steps: JSON.stringify([{ type: 'command', params: { command: 'change_model', args: { dataset: model.id, steps: JSON.stringify([step]) } } }]) }, ai);
    assert.ok(plan.ok && !plan.result.ok && plan.result.steps[0].message.includes(said), JSON.stringify(plan));
    const flow = await flows.save({ name: 'Bara personen flöde', steps: [{ type: 'command', params: { command: 'model.set_approval', args: Object.assign({ dataset: model.id }, approval()) } }] });
    try {
      const ran = await commands.run('run_flow', { flow: flow.id }, ai);
      assert.ok(ran.ok && !ran.result.ok && ran.result.steps[0].message.includes(said), 'nor in a saved flow it starts: ' + JSON.stringify(ran));
    } finally { await flows.remove(flow.id); }
    const list = (await commands.run('list_operations', { group: 'model' }, ai)).result.operations;
    assert.ok(list.length > 50 && !list.some((o) => o.id === 'set_approval'), 'not listed');
    assert.equal((await commands.run('describe_operation', { operation: 'model.set_approval' }, ai)).ok, false, 'not described');
    // The person's own code reaches it, and is asked as for any change (the plan and the flow were asked about too).
    const own = await commands.run('model.set_approval', Object.assign({ dataset: model.id }, approval()), { approve: async () => { asks++; return false; } });
    assert.ok(!own.ok && own.refused && !own.person && asks === 3, JSON.stringify([own, asks]));
    assert.ok((await commands.run('describe_operation', { operation: 'model.set_approval' })).ok);
    return calls.length + ' ways';
  });

  test('person only: a plan the assistant proposes holds no approval, written out or filled in on the way', async (assert) => {
    await ready();
    const { planSteps } = D.require('ai/assistant'); const said = t('commands.err.person');
    const plan = (command, args) => planSteps(JSON.stringify([{ type: 'if', params: { condition: 'true' }, steps: [{ type: 'command', params: { command, args } }] }]));
    assert.equal((await plan('model.set_approval', Object.assign({ dataset: model.id }, approval()))).error, said);
    assert.equal((await plan('change_model', JSON.stringify({ dataset: model.id, steps: JSON.stringify([Object.assign({ tool: 'set_approval' }, approval())]) }))).error, said);
    assert.ok(/written out/.test((await plan('change_model', { dataset: model.id, steps: '{{svar}}' })).error), 'nothing filled in');
    const fine = await plan('describe_dataset', { dataset: model.id });
    assert.ok(!fine.error && fine.steps.length === 1, fine.error);
    return 'ok';
  });

  test('person only: a status with the words of an approval is refused an AI in every way, before anybody is asked', async (assert) => {
    await ready();
    const words = D.require('data/approval-words'); const commands = D.require('data/commands'); const stepWriter = D.require('ai/step-writer'); const writeTools = D.require('ai/write-tools'); const person = D.require('ai/person-only');
    const says = ['Approved', 'APPROVED', 'Approved, not rejected', 'ApprovedByClient', 'Ap\u200bproved', 'Godkänt', 'Godkänd av beställaren', 'Fastställd', 'Genehmigt', 'Freigegeben', 'Unterzeichnet', 'Signed', 'Accepted', 'Godkjent', 'Godkendt', 'Hyväksytty', 'Samþykkt'];
    const none = ['Ej godkänd', 'Ogodkänd', 'NOT_APPROVED', 'NotApproved', 'Unapproved', 'Not yet approved', 'För godkännande', 'Väntar på godkännande', 'Submitted for approval', 'Approval pending', 'Nicht genehmigt', 'Closed', 'Open', 'DRAFT', 'Unsigned', 'Designed', 'EXISTING', ''];
    assert.deepEqual(says.filter((x) => !words.approves(x)), [], 'said'); assert.deepEqual(none.filter(words.approves), [], 'not said');
    for (const [name, value, no] of /** @type {[string, any, boolean][]} */ ([['ApprovalStatus', 'Pending', false], ['ApprovedBy', 'NN', true], ['Godkänd', true, true], ['Godkänd', 'nej', false], ['Typgodkännande', 'SC0123', false], ['Skede', 'Godkänd', true], ['FireRating', 'EI60', false],
      ['Status', { list: ['Approved'] }, true], ['Status', { type: 'IfcLabel', value: 'Approved' }, true], ['ApprovedBy', { type: 'IfcLabel', value: 'NN' }, true], ['Status', { type: 'IfcLabel', value: 'New' }, false], ['ApprovalStatus', { enumeration: ['NOTAPPROVED'] }, false], ['Width', { lower: 1, upper: 2, unit: 'm' }, false]])) assert.equal(words.field(name, value, { own: true }), no, name + ' ' + value);

    // The model: each step that takes a status, and a property that says so, from the AI's panel, a command and the server's copy.
    const pset = (name, value) => ({ ids: [wall], pset: 'SE-ACME_Status', properties: [{ name, value }] });
    const steps = [['create_cost_schedule', { name: 'Kalkyl', status: 'APPROVED' }], ['create_project_order', { name: 'Order', status: 'Godkänd' }], ['create_action_request', { name: 'Fel', status: 'Accepted' }],
      ['create_objective', { name: 'Mål', standard: { name: 'S', status: 'Approved' } }], ['set_entity_attributes', { id: wall, attributes: { Status: 'Approved' } }], ['set_properties', pset('Status', 'Approved')], ['set_properties', pset('ApprovedBy', 'NN')]];
    let asks = 0; const ai = { ai: true, approve: async () => { asks++; return true; } }; const cs = writeTools.create(model.id);
    for (const [tool, args] of steps) {
      assert.equal((await stepWriter.call(cs, tool, args)).error, person.SAID, tool); assert.equal(person.inCall({ steps: [{ tool, arguments: args }] }), person.SAID, tool + ' on the server');
      const out = await commands.run('model.' + tool, Object.assign({ dataset: model.id }, args), ai); assert.ok(!out.ok && out.person === true && out.error === t('commands.err.person'), tool + ': ' + JSON.stringify(out));
    }
    assert.equal(cs.ops.length, 0);
    const fine = await stepWriter.call(cs, 'create_cost_schedule', { name: 'Kalkyl', status: 'DRAFT' }); assert.ok(fine.ok, fine.error);
    assert.ok(writeTools.call(cs, 'create_cost_schedule', { name: 'Egen', status: 'APPROVED' }, { by: 'hand' }).ok, 'the person\'s own');

    // Issues here and on a server: refused before the server is looked for.
    const topic = { source: 'Finns inte', project: 'p', title: 'x', description: null, status: 'Godkänd', priority: null, type: null };
    for (const [name, args] of /** @type {[string, any][]} */ ([['cde_create_topic', topic], ['create_issue', { title: 'x', status: 'Approved' }], ['change_issue', { dataset: 'x', issue: 'x', status: 'Approved' }]])) {
      const p = commands.get(name).parameters; const all = Object.assign(Object.fromEntries(Object.keys(p.properties).filter((k) => p.required.includes(k)).map((k) => [k, null])), args);
      const out = await commands.run(name, all, ai); assert.ok(!out.ok && out.person === true && out.error === t('commands.issue.err.approve', { value: args.status }), name + ': ' + JSON.stringify(out));
    }
    assert.equal(asks, 0, 'nobody was asked');
    const other = await commands.run('cde_create_topic', Object.assign({}, topic, { status: 'Open' }), ai); assert.ok(!other.ok && !other.person, 'another status goes on to the server: ' + JSON.stringify(other));

    // A table of issues, and a table written in the model.
    const made = []; const column = (name) => ({ name, type: 'text' });
    try {
      const issues = await datasets.create({ name: 'Ärenden bara personen', columns: ['guid', 'title', 'topic_status'].map(column), rows: [['g1', 'Fukt', 'Open']], source: { kind: 'file', format: 'bcf' } }); made.push(issues);
      const set = (value) => ({ dataset: issues.id, operation: 'replace_value', params: JSON.stringify({ column: 'topic_status', from: 'Open', to: value }) });
      const no = await commands.run('apply_operation', set('Approved'), ai); assert.ok(no.person === true, 'a table of issues: ' + JSON.stringify(no));
      const table = await datasets.create({ name: 'Till modellen', columns: ['guid', 'Pset_X.Status'].map(column), rows: [['a', 'Approved']], source: { kind: 'file' } }); made.push(table);
      const into = await commands.run('apply_operation', { dataset: model.id, operation: 'ifc_apply_table', params: JSON.stringify({ table: table.id }) }, ai); assert.ok(into.person === true, 'a table into the model: ' + JSON.stringify(into));
    } finally { for (const d of made) await datasets.remove(d.id).catch(() => {}); }
    assert.equal(asks, 1, 'asked about the other status alone');
    // A recipe with the person's own approval in it is not run again by an AI on another model.
    const recipes = D.require('data/recipes'); const { steps: real } = recipes;
    try {
      recipes.steps = async () => [{ op: 'ifc_changeset', params: { changes: JSON.stringify([{ tool: 'create_cost_schedule', name: 'K', status: 'APPROVED' }]) } }];
      const again = await commands.run('replay_recipe', { from: model.id, to: model.id }, ai); assert.ok(!again.ok && again.error.includes(t('commands.err.person')), 'a recipe: ' + JSON.stringify(again));
    } finally { recipes.steps = real; }
    return says.length + none.length + ' words';
  });

  test('person only: code that speaks of approving is told of before it runs, and its change set approves nothing for an AI', async (assert) => {
    await ready(); await D.ensure(['engines'], () => null);
    const { approve } = D.require('ui/approve'); const wait = (find) => new Promise((resolve) => { const from = Date.now(); const look = () => { const el = find(); if (el || Date.now() - from > 5000) resolve(el); else setTimeout(look, 20); }; look(); });
    const ask = async (name, args) => {
      const answer = approve({ name }, args); const body = await wait(() => document.querySelector(`[data-assistant-approve="${name}"]`)); assert.ok(body, 'asked');
      const told = body.querySelector('[data-approve-approves]'); const out = told ? [told.dataset.approveApproves, told.textContent] : null; body.closest('dialog').querySelector('.dm-dialog-actions dm-button button').click();
      assert.equal(await answer, false); return out;
    };
    assert.deepEqual(await ask('run_python', { code: 'm = 1\nm.create_entity("IfcApproval")\nprint("Godkänd")' }), ['2,3', t('approve.code.approves', { n: 2, lines: '2, 3' })]);
    assert.equal(await ask('run_python', { code: 'designed = 1\nassigned = 2' }), null, 'nothing said of other code');
    const plan = await ask('run_plan', { name: 'Prov', steps: JSON.stringify([{ type: 'command', params: { command: 'run_python', args: { code: 'x = "Approved"' } } }]) }); assert.equal(plan && plan[0], '1', 'code in a step');

    const { PythonBridge } = D.require('data/python-bridge'); const sets = [{ dataset: model.id, name: 'A', steps: [{ tool: 'set_approval', args: approval() }] }, { dataset: model.id, name: 'B', steps: [{ tool: 'create_cost_schedule', args: { name: 'K', status: 'DRAFT' } }] }];
    const given = (ai) => PythonBridge.prototype.changesetEntries.call({ collectChangesets: async () => sets }, ai);
    assert.deepEqual((await given(true)).map((e) => [e.kind, e.text]), [['stderr', t('python.changeset.person', { name: 'A' }) + '\n'], ['changeset', undefined]]);
    assert.deepEqual((await given(false)).map((e) => e.kind), ['changeset', 'changeset'], 'the person\'s own code');
    return 'ok';
  });

  test('person only: cleanup', async (assert) => { if (model) await datasets.remove(model.id); assert.ok(true); return 'ok'; });
})();
