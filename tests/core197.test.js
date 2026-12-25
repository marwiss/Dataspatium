// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.97.0 (P-1621, P-1795): a document with its revision and days, a person with a role, and what is refused of them in words. With ?python=1 through the core. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const WHO = { given_name: 'Test', family_name: 'Testsson' };

  test('core 1.97: what the core refuses of a document and a person is said in words', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words');
    for (const [said, key, values] of /** @type {Array<[string, string, any]>} */ ([
      ['person must be {given_name, family_name}, {} to take the person off, or null', 'approval.person', {}], ['person needs a given_name or a family_name; {} takes the person off', 'approval.noname', {}],
      ["the model has no actor of that person at 'Bygg AB'", 'actor.noperson', {}], ["the document 'K-1' is there in the revisions 'A', 'B': say which with revision", 'document.revisions', { document: 'K-1', list: "'A', 'B'" }],
      ['name is required for a document that the model does not have: its title', 'document.name', {}], ["identification is required with revision, created or revised: the document's identity in its register", 'document.ident', {}],
      ['revised must be a day, YYYY-MM-DD, or null', 'document.day', {}], ["IFC2X3's document has no location: leave it null here, and give it in a step without revision, created and revised, which refers to the document's address", 'document.place', {}],
      ["none of the elements has the document 'K-1' in revision 'A'", 'document.noton', { document: 'K-1' }]])) assert.equal(words.wordsOf(said), t('core.err.' + key, values), said);
    return 'ok';
  });

  test('core 1.97: Ändra de markerade writes a document with its revision and days, and a person only by hand', async (assert) => {
    await ready(['ai', 'bearbeta']); const w = D.require('ai/write-tools'); const rel = D.require('ui/bearbeta/batch-relations'); const elements = [{ id: 1 }, { id: 2 }]; const s = rel.start(); const cs = w.create('core197');
    const box = document.createElement('div'); document.body.appendChild(box);
    try {
      box.append(...rel.fields(s)); const type = (/** @type {string} */ sel, /** @type {string} */ v) => { const el = /** @type {any} */ (box.querySelector(sel)); assert.ok(el, sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      type('[data-model-batch-relation="revision"]', 'B'); type('[data-model-batch-relation="created"]', '2026-03-02');
      assert.equal(rel.stepsFor(elements, s).error, t('model.batch.document.err.issue'));
      type('[data-model-batch-relation="identification"]', 'K-1'); type('[data-model-batch-relation="name"]', 'Huvudmodell'); type('[data-approval-person="role.given"]', 'Test'); type('[data-approval-person="role.family"]', 'Testsson');
    } finally { box.remove(); }
    const { steps, error } = rel.stepsFor(elements, s); assert.equal(error, ''); assert.deepEqual(steps.map((/** @type {any} */ x) => x.tool), ['assign_actor', 'set_document']);
    assert.ok(w.call(cs, 'assign_actor', steps[0].args).error, 'not from the AI'); assert.equal(cs.ops.length, 0);
    for (const x of steps) { const out = w.call(cs, x.tool, x.args, { by: 'hand' }); assert.ok(out.ok, JSON.stringify(out)); }
    assert.deepEqual([cs.ops[0].organization, cs.ops[0].person, cs.ops[1].revision, cs.ops[1].created, 'revised' in cs.ops[1]], [null, WHO, 'B', '2026-03-02', false]);
    const said = cs.ops.map((/** @type {any} */ op) => w.describe(op)); assert.ok(!said.join().includes('Testsson') && said[0].includes(t('ai.change.set_approval.person')) && said[1].includes(t('ai.change.set_document.revision', { value: 'B' })), JSON.stringify(said));
    assert.ok(w.call(cs, 'set_document', { ids: [1], name: 'X', revision: 'A' }).error); assert.ok(w.call(cs, 'set_document', { ids: [1], identification: 'X', created: '2026-02-30' }).error); assert.ok(w.call(cs, 'assign_actor', { ids: [1], organization: null }, { by: 'hand' }).error);
    return 'ok';
  });

  test('core 1.97 with Python: the document and the person are in the file, and taken off again', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const made = /** @type {string[]} */ ([]);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'dok.ifc'), { format: 'model' }, null, 'Dok')).id; made.push(id); return id; };
    const step = async (/** @type {string} */ ds, /** @type {Array<[string, any]>} */ calls) => {
      const wall = Number((await D.require('data/model').rowsOf(ds, "select id from data where typ like 'IfcWall%' order by id limit 1"))[0].id); const cs = w.create('core197p');
      for (const [tool, args] of calls) { const r = w.call(cs, tool, Object.assign({ ids: [wall] }, args), { by: 'hand' }); assert.ok(r.ok, JSON.stringify(r)); }
      const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); return out.bytes;
    };
    try {
      const role = { organization: null, role: 'USERDEFINED', user_role: 'Skapad av', person: WHO };
      const bytes = await step(await load(D.require('tests/fixtures/core182').house), [['set_document', { name: 'Huvudmodell', identification: 'K-1', revision: 'B', created: '2026-03-02', revised: '2026-05-18' }], ['assign_actor', role]]);
      const text = new TextDecoder().decode(bytes); assert.ok(/IFCDOCUMENTINFORMATION\('K-1','Huvudmodell'.*'B'.*'2026-03-02T00:00:00','2026-05-18T00:00:00'/.test(text), (text.match(/.*IFCDOCUMENTINFORMATION.*/) || [''])[0]);
      assert.ok(/IFCPERSON\([^;]*'Testsson','Test'/.test(text) && !/IFCACTOR\([^;]*Testsson/.test(text), 'the person, and never in the actor\'s own name');
      const back = new TextDecoder().decode(await step(await load(bytes), [['set_document', { identification: 'K-1', remove: true }], ['assign_actor', Object.assign({ remove: true }, role)]])); assert.ok(!/IFCDOCUMENTINFORMATION|Testsson/.test(back));
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
