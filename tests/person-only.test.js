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

  test('person only: cleanup', async (assert) => { if (model) await datasets.remove(model.id); assert.ok(true); return 'ok'; });
})();
