// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the approvals in a model (P-478): what the file's IfcApproval release, a control plan's verification left out, the steps in
 * Ändringar laid over them, the colours by approval, and the panel Godkännanden: release the marked or an area, change, take out, remove.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  /** The fixture's house with a storey released, a wall released later under another status, and a task's verification. */
  function house() {
    const base = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
    const wall = Number((/#(\d+)=IFCWALL\('[^']*',#\d+,'Vägg 1\.1'/.exec(base) || [])[1]);
    const storey = Number((/#(\d+)=IFCBUILDINGSTOREY\('[^']*',(?:#\d+|\$),'Plan 1'/.exec(base) || [])[1]);
    const text = base.replace('ENDSEC;\nEND-ISO-10303-21;', [
      "#99201=IFCAPPROVAL('KO-1','Plan 1 till bygget',$,'2026-12-01T00:00:00','Released','MMI 400',$,$,$);",
      `#99202=IFCRELASSOCIATESAPPROVAL('0ApprovalStorey1000001',$,$,$,(#${storey}),#99201);`,
      "#99203=IFCAPPROVAL('KO-2','Omtag',$,'2026-12-10T00:00:00','Not approved',$,$,$,$);",
      `#99204=IFCRELASSOCIATESAPPROVAL('0ApprovalWall100000001',$,$,$,(#${wall}),#99203);`,
      "#99205=IFCTASK('0ApprovalTask100000001',$,'Kontroll',$,$,'K1',$,$,$,.F.,$,$,$);",
      "#99206=IFCAPPROVAL('v','Verifiering',$,$,$,$,$,$,$);",
      "#99207=IFCRELASSOCIATESAPPROVAL('0ApprovalTaskRel000001',$,$,$,(#99205),#99206);",
      'ENDSEC;', 'END-ISO-10303-21;'].join('\n'));
    return { file: new File([text], 'slappt.ifc'), wall, storey };
  }

  test('model approvals: the elements a storey and a wall release, the latest day deciding, and none for a control plan\'s verification', async (assert) => {
    const [approvals, status] = await D.ensure(['bearbeta'], () => [D.require('data/model-approvals'), D.require('data/model-status')]);
    const datasets = D.require('data/datasets');
    const made = house(); let meta = null;
    assert.ok(made.wall > 0 && made.storey > 0, 'the fixture has the wall and the storey');
    try {
      meta = await D.require('io/import').run(made.file, { format: 'model' }, null, 'Släppta huset');
      const got = await approvals.read(meta.id);
      assert.deepEqual(got.approvals.map((x) => [x.identifier, x.name, x.status, x.level, x.date, x.ids]), [['KO-1', 'Plan 1 till bygget', 'Released', 'MMI 400', '2026-12-01', [made.storey]], ['KO-2', 'Omtag', 'Not approved', '', '2026-12-10', [made.wall]]]);
      const onStorey = got.approvals[0].elements;
      assert.ok(onStorey.length >= 2 && onStorey.includes(made.wall) && !onStorey.includes(made.storey), 'what the storey holds, not the storey: ' + JSON.stringify(onStorey));
      assert.ok(got.areas.some((a) => a.id === made.storey && a.c === 'IfcBuildingStorey' && a.holds >= 2), 'the storey can be released: ' + JSON.stringify(got.areas));
      const colours = status.groupsByValue(await approvals.pairs(meta.id));
      assert.deepEqual(colours.legend.map((l) => [l.value, l.n]).sort(), [['Not approved', 1], ['Released', onStorey.length - 1]], 'the wall takes the later day\'s');
      // The steps in Ändringar over them.
      const laid = approvals.withSteps(got.approvals, [
        { tool: 'set_approval', name: 'Omtag', identifier: 'KO-2', status: 'Released', ids: [made.wall] },
        { tool: 'set_approval', name: 'Plan 1 till bygget', identifier: 'KO-1', remove: true, ids: [made.storey] },
        { tool: 'set_approval', name: 'Nytt', identifier: null, status: null, ids: [made.storey, made.wall] }, { tool: 'create_wall' }], got.areas);
      assert.deepEqual(laid.map((x) => [x.name, x.status, x.pending, x.ids.length]), [['Plan 1 till bygget', 'Released', true, 0], ['Omtag', 'Released', true, 1], ['Nytt', '', true, 2]]);
      assert.deepEqual(laid[2].elements, [made.wall], 'a storey is no element');
      assert.equal(got.approvals[1].status, 'Not approved', 'the file\'s own are left as they were');
      assert.deepEqual(approvals.chunks(Array.from({ length: 1001 }, (_, i) => i)).map((x) => x.length), [500, 500, 1]);
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
  }, 60000);

  test('model approvals: the panel releases the marked and a whole area, changes a status without anything marked, takes out, and removes when confirmed', async (assert) => {
    await D.ensure(['bearbeta'], () => null); await D.ensure(['ai'], () => null);
    const t = D.require('ui/i18n').t; const writeTools = D.require('ai/write-tools'); const approvals = D.require('data/model-approvals');
    const real = approvals.read;
    const FACTS = { schema: 'IFC4', areas: [{ id: 7, guid: '0Zone00000000000000007', c: 'IfcZone', n: 'KO B2', holds: 3 }, { id: 8, guid: '0Zone00000000000000008', c: 'IfcZone', n: 'Tom', holds: 0 }],
      approvals: [{ id: 90, name: 'Frisläppning B1', identifier: 'KO-B1', description: '', status: 'Frisläppt', level: 'MMI 400', date: '2026-12-01', ids: [12, 13], elements: [12, 13] }] };
    approvals.read = async () => JSON.parse(JSON.stringify(FACTS));
    const cs = writeTools.create('approvals'); let picked = /** @type {any[]} */ ([]); const marked = []; const asked = [];
    const panel = D.require('ui/bearbeta/approvals-panel').create({ datasetId: 'approvals', picked: () => picked, add: (name, args) => writeTools.call(cs, name, args), mark: (ids) => marked.push(ids), pending: () => cs.ops,
      confirm: async (text) => { asked.push(text); return asked.length > 1; } });
    await panel.ready; document.body.appendChild(panel.el);
    const q = (sel) => /** @type {any} */ (panel.el.querySelector(sel));
    const set = (key, value) => { const x = q(`[data-model-approvals-field="${key}"]`); x.value = value; x.dispatchEvent(new Event('change')); };
    try {
      const row = q('[data-model-approval="KO-B1"]');
      assert.ok(row.textContent.includes('Frisläppning B1') && row.textContent.includes('MMI 400') && row.textContent.includes('2026-12-01') && row.textContent.includes(t('model.approvals.elements', { n: 2 })), row.textContent);
      q('[data-model-approval-mark="KO-B1"]').click();
      assert.deepEqual(marked, [[12, 13]], 'the released elements marked in the model');
      // Nothing marked and no name, then a name alone.
      q('[data-model-approvals-make]').click();
      assert.equal(q('[data-model-approvals-error]').textContent, t('model.approvals.err.name'));
      set('name', 'Frisläppning B3');
      assert.equal(panel.release(), false);
      assert.equal(q('[data-model-approvals-error]').textContent, t('model.approvals.err.none'));
      picked = [21]; set('level', 'MMI 400'); set('date', '2026-12-23');
      assert.equal(panel.release(), true);
      assert.deepEqual(cs.ops[0], { tool: 'set_approval', name: 'Frisläppning B3', identifier: null, status: t('model.approvals.released'), level: 'MMI 400', description: null, date: '2026-12-23', ids: [21] });
      assert.equal(q('[data-model-approval="Frisläppning B3"]').getAttribute('data-model-approval-pending'), 'true');
      // A control area: its zone, under its own name; an empty zone is not offered.
      assert.deepEqual(q('[data-model-approvals-field="what"]').options.map((o) => o.value), ['', '7']);
      set('what', '7');
      assert.equal(panel.release(), true);
      assert.deepEqual([cs.ops[1].name, cs.ops[1].ids], ['KO B2', [7]]);
      assert.ok(!q('[data-model-approval="KO B2"]').textContent.includes(t('model.approvals.elements', { n: 0 })), 'a zone is told by its name, not as no elements');
      // Ändra: the status of one that is there, with nothing marked.
      picked = []; panel.edit('KO-B1'); set('status', 'Spärrat');
      assert.equal(panel.release(), true);
      assert.deepEqual([cs.ops[2].identifier, cs.ops[2].status, cs.ops[2].ids], ['KO-B1', 'Spärrat', [12]]);
      assert.ok(q('[data-model-approval="KO-B1"]').textContent.includes('Spärrat'));
      // Ta ut markerade: only what the approval names itself; Ta bort only when confirmed.
      picked = [99]; assert.equal(panel.take('KO-B1'), false);
      assert.equal(q('[data-model-approvals-error]').textContent, t('model.approvals.err.not.named'));
      picked = [13, 99]; assert.equal(panel.take('KO-B1'), true);
      assert.deepEqual([cs.ops[3].ids, cs.ops[3].remove], [[13], true]);
      assert.equal(await panel.drop('KO-B1'), false); assert.ok(asked[0].includes('Frisläppning B1'));
      assert.equal(await panel.drop('KO-B1'), true);
      assert.deepEqual([cs.ops[4].ids, cs.ops[4].remove], [[12], true], 'those still in it');
      // The change set rejected or approved: nothing waits any longer, and nothing says so (G300).
      assert.ok(q('[data-model-approvals-note]')); cs.ops.length = 0; panel.sync();
      assert.ok(!q('[data-model-approval-pending="true"]') && !q('[data-model-approvals-note]'), panel.el.textContent);
      // A name that says the status and the day is not told twice (G301).
      const told = writeTools.call(cs, 'set_approval', { name: 'Ej verifierat 2026-12-23', status: 'Ej verifierat', date: '2026-12-23', ids: [21] });
      assert.equal(told.description.split('2026-12-23').length, 2, told.description);
    } finally { approvals.read = real; panel.destroy(); }
  }, 30000);

  test('model approvals: elements are labelled as unverified and as verified, and leave the approvals of the other sort (P-429)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); await D.ensure(['ai'], () => null);
    const t = D.require('ui/i18n').t; const writeTools = D.require('ai/write-tools'); const approvals = D.require('data/model-approvals');
    assert.deepEqual(['Ej verifierat', 'Not verified', 'unverified', 'Overifierad', 'EJ_KONTROLLERAD', 'Verifierat', 'Frisläppt', ''].map((status) => approvals.isUnverified({ status })), [true, true, true, true, true, false, false, false]);
    const real = approvals.read;
    const one = (id, name, status, date, elements) => ({ id, name, identifier: '', description: '', status, level: '', date, ids: elements, elements });
    approvals.read = async () => ({ schema: 'IFC4', areas: [], approvals: [one(90, 'Tolkat ur plan.pdf', 'Ej verifierat', '2026-12-01', [12, 13, 14]), one(91, 'Etapp 1', 'Frisläppt', '2026-12-02', [14, 15])] });
    const cs = writeTools.create('approvals2'); let picked = /** @type {any[]} */ ([]); const marked = [];
    const panel = D.require('ui/bearbeta/approvals-panel').create({ datasetId: 'approvals2', picked: () => picked, add: (name, args) => writeTools.call(cs, name, args), mark: (ids) => marked.push(ids), pending: () => cs.ops });
    await panel.ready; document.body.appendChild(panel.el);
    const q = (sel) => /** @type {any} */ (panel.el.querySelector(sel)); const count = () => q('[data-model-unverified]').getAttribute('data-model-unverified');
    try {
      assert.equal(count(), '2', 'the one released later is verified by that');
      q('[data-model-unverified-mark]').click(); assert.deepEqual(marked, [[12, 13]]);
      q('[data-model-verified-make]').click(); assert.equal(q('[data-model-approvals-error]').textContent, t('model.approvals.err.marked'));
      picked = [15]; q('[data-model-verified-make]').click(); assert.equal(q('[data-model-approvals-error]').textContent, t('model.approvals.err.not.unverified'));
      picked = [12, 15]; q('[data-model-verified-make]').click();
      assert.deepEqual(cs.ops.map((o) => [o.name === 'Tolkat ur plan.pdf', o.status, !!o.remove, o.ids]), [[true, null, true, [12]], [false, t('model.approvals.verified'), false, [12]]], 'only the unverified one, taken out and verified');
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(cs.ops[1].date)); assert.equal(count(), '1');
      picked = [12, 15]; q('[data-model-unverified-make]').click();
      assert.deepEqual(cs.ops.slice(2).map((o) => [o.name, o.status, !!o.remove, o.ids]), [[cs.ops[1].name, null, true, [12]], [t('model.approvals.unverified.name', { date: cs.ops[1].date }), t('model.approvals.unverified'), false, [12, 15]]]);
      assert.equal(count(), '3');
    } finally { approvals.read = real; panel.destroy(); }
    return 'ok';
  }, 30000);

  test('model approvals: a person is written only when somebody names one, and only when the core takes it (P-1758)', async (assert) => {
    await D.ensure(['bearbeta', 'ai'], () => null); const approvals = D.require('data/model-approvals'); const writeTools = D.require('ai/write-tools'); const step = D.require('data/ifc-step');
    const catalogue = D.require('ai/model-ops'); const version = catalogue.VERSION; const names = ['requested_by_person', 'given_by_person']; const real = approvals.read; const test = { given_name: 'Test', family_name: 'Testsson' };
    const open = async () => {
      const cs = writeTools.create('person'); const panel = D.require('ui/bearbeta/approvals-panel').create({ datasetId: 'person', picked: () => [12], add: (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args, { by: 'hand' }), mark() {}, pending: () => cs.ops });
      await panel.ready; document.body.appendChild(panel.el); const q = (/** @type {string} */ sel) => /** @type {any} */ (panel.el.querySelector(sel)); return { panel, cs, q };
    };
    const put = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; for (const e of ['input', 'change']) el.dispatchEvent(new Event(e)); };
    approvals.read = async () => ({ schema: 'IFC4', areas: [], approvals: [] }); let shown = /** @type {any} */ (null);
    try {
      catalogue.VERSION = '1.82.0'; shown = await open(); assert.equal(shown.panel.el.querySelectorAll('[data-approval-person]').length, 0, 'no field the core cannot write'); shown.panel.destroy(); shown.panel.el.remove();
      assert.deepEqual(approvals.roleArgs('given_by', 'Bygg AB', { given: 'Test', family: 'Testsson' }), { given_by: 'Bygg AB' });
      catalogue.VERSION = '1.83.0'; shown = await open(); const { cs, q } = shown; const fields = () => Array.from(shown.panel.el.querySelectorAll('[data-approval-person]'));
      assert.deepEqual(fields().map((x) => [x.getAttribute('data-approval-person'), x.value || '']), [['requested_by.given', ''], ['requested_by.family', ''], ['given_by.given', ''], ['given_by.family', '']], 'empty from the start');
      const field = (/** @type {string} */ key) => q(`[data-model-approvals-field="${key}"]`);
      put(field('name'), 'Etapp 1'); put(field('given_by'), 'Bygg AB'); q('[data-model-approvals-make]').click();
      assert.equal(cs.ops.length, 1, shown.panel.el.textContent); assert.equal(cs.ops[0].given_by, 'Bygg AB'); assert.ok(names.every((k) => !cs.ops[0][k]), 'nobody is named unasked: ' + JSON.stringify(cs.ops[0]));
      assert.ok(fields().every((x) => !x.value));
      put(field('name'), 'Etapp 2'); put(field('given_by'), 'Bygg AB'); put(fields()[2], 'Test'); put(fields()[3], 'Testsson'); q('[data-model-approvals-make]').click();
      assert.deepEqual([cs.ops[1].given_by_person, !!cs.ops[1].requested_by_person], [test, false], JSON.stringify(cs.ops[1])); assert.ok(fields().every((x) => !x.value), 'and not kept for the next');
      assert.deepEqual(approvals.withSteps([], cs.ops).map((x) => [x.giver, approvals.personText(x.giverPerson)]), [['Bygg AB', ''], ['Bygg AB', 'Test Testsson']]);
      // The AI and code cannot name anyone, and what the AI reads of the steps says only that somebody is named.
      const args = { name: 'Etapp 3', ids: [12], given_by: 'Bygg AB', given_by_person: test };
      for (const app of [undefined, { by: 'ai' }, { by: 'code' }]) { const out = writeTools.call(cs, 'set_approval', args, app); assert.ok(app && app.by === 'ai' ? out.error === D.require('ai/person-only').SAID : /personal data/.test(String(out.error)), JSON.stringify(out)); }
      const list = JSON.stringify(writeTools.call(cs, 'manage_changeset', { action: 'list' })); assert.ok(list.includes(D.t('ai.change.set_approval.person')) && !list.includes('Testsson'), list);
      // A role said anew without a person takes the earlier one off.
      assert.deepEqual(approvals.roleArgs('given_by', 'Annat AB', null, { firm: 'Bygg AB', person: { given: 'Test', family: '' } }), { given_by: 'Annat AB', given_by_person: {} });
    } finally { catalogue.VERSION = version; approvals.read = real; if (shown) { shown.panel.destroy(); shown.panel.el.remove(); } }
    // Read from the file, with the organisation and alone.
    const ifc = (/** @type {string} */ schema, /** @type {string[]} */ rows) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('','',(''),(''),'','','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;', ...rows, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n'));
    const who = ["#1=IFCPERSON($,'Testsson','Test',$,$,$,$,$);", "#2=IFCORGANIZATION($,'Bygg AB',$,$,$);", '#3=IFCPERSONANDORGANIZATION(#1,#2,$);', "#4=IFCWALL('0ApprovalWall100000009',$,'V',$,$,$,$,$,$);", "#7=IFCRELASSOCIATESAPPROVAL('0ApprovalRel1000000009',$,$,$,(#4),#5);"];
    const named = { given: 'Test', family: 'Testsson' }; const of = (/** @type {any} */ got) => got.approvals.map((/** @type {any} */ x) => [x.asker, x.askerPerson, x.giver, x.giverPerson]);
    assert.deepEqual(of(await step.approvals(ifc('IFC4', [...who, "#5=IFCAPPROVAL('A','Ett',$,$,'Ja',$,$,#2,#3);", "#6=IFCAPPROVAL('B','Två',$,$,'Ja',$,$,#1,$);", "#8=IFCRELASSOCIATESAPPROVAL('0ApprovalRel1000000008',$,$,$,(#4),#6);"]))), [['Bygg AB', null, 'Bygg AB', named], ['', named, '', null]]);
    return 'ok';
  }, 60000);
})();
