// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the card Ändringsförslag på servern (decision F43 b, step 5): the list of a document's change proposals from a virtual
 * Dataregium through the capability's template, the rows with their states, Approve on a tried one, the server's 403 in words, and
 * a server without the list. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const json = (data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
  const CDE = 'dataspatium-asset://tests/ai-proposals-cde';
  const BARE = 'dataspatium-asset://tests/ai-proposals-bare';
  const OPS = 'dataspatium-asset://tests/ai-proposals-ops';
  /** A server with an older core: it names the operations it can run, takes whole files, and refuses a proposal as `old.refuse` says. */
  const OLD = 'dataspatium-asset://tests/ai-proposals-old';
  const old = { tools: ['create_storeys_and_grid', 'create_wall', 'set_properties', 'append_type'], refuse: null, catalogue: '' };
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const http = D.require('api/http');
  const writeTools = D.require('ai/write-tools');
  /** What a rejection of t-2 is answered, and what was sent (P-2437). */ const no = { answer: /** @type {any} */ (null), sent: /** @type {any[]} */ ([]), trial: /** @type {any} */ (null) };
  const hits = []; let approveAnswer = 'ok'; let trialNow = 'try-1'; /** What the trial of t-7 answers, in turn; the last one stays (P-2651). */ let quicks = /** @type {any[]} */ ([]); const asked = []; /** Who approves, as the server says it (P-2358). */ let says = /** @type {any} */ ({});
  /** The bodies the virtual servers were sent, by path; the virtual handler itself only sees addresses. */
  const sent = {}; let realRequest = null;
  /** What the virtual servers answer for the project's role and AI policy. */
  const project = { actions: ['createTopic', 'createDocument'], policy: 'local', policyStatus: 200 };
  /** The 412 of an approval, with the parts that collide and without (P-2431). */
  const clash = { clash: /** @type {any} */ (null), whole: { code: 'version_conflict', message: 'Conflict', conflicts: ['*'], conflict_details: [], merge: { base_version_index: 4, latest_version_index: 5 } } };
  /** The server's own line about each operation of the change set (Dataregium's `steps`). */
  /** The change set of t-2 as its topic holds it; null: none. */
  let changeSet = /** @type {any} */ (null);
  let trialSteps = ['Set FireRating to EI90 on 2 elements', 'Set <img src=x onerror=alert(1)> as the name of 1 element', 'Remove 1 element'];
  const rows = [
    { topic_guid: 't-2', title: 'Brandklass EI90', description: 'Dörrarna på plan 2', state: 'clean', base_version_index: 4, change_count: 3, author: 'bo', checked_at: '2026-11-11T20:00:00Z', proposal_url: CDE + '/bcf/3.0/projects/p-1/topics/t-2/ifc-proposal', approve_url: CDE + '/bcf/3.0/projects/p-1/topics/t-2/ifc-proposal/approve' },
    { topic_guid: 't-1', title: 'Nya fönster', state: 'approved', base_version_index: 3, change_count: 12, author: 'anna', checked_at: '2026-11-10T09:00:00Z', version_index: 4, proposal_url: CDE + '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal', approve_url: CDE + '/bcf/3.0/projects/p-1/topics/t-1/ifc-proposal/approve' },
  ];
  /** A virtual Dataregium: with the list's template in its capability, or without it, and with the write tools' form or without it. */
  function server(base, withList, withOps) {
    return (url) => {
      const rest = url.startsWith(base) ? url.slice(base.length) : new URL(url).pathname;
      const path = rest.split('?')[0];
      hits.push(path);
      if (path === '/.well-known/dataregium') {
        const changes = { enabled: true, schema: '/documents/1.0/ifc-changes/schema', proposal_url: base + '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal', approve_url: base + '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal/approve' };
        if (withList) changes.ifc_proposals_url = base + '/documents/1.0/documents/{document_id}/ifc-proposals';
        if (base === CDE) Object.assign(changes, { reject_url: '/bcf/3.0/projects/{project_id}/topics/{topic_guid}/ifc-proposal/reject', reject_reasons: ['wrong_solution', 'incomplete', 'later_reason', 'other'], max_reject_comment: 500 });
        if (withOps) changes.ops_form = 'dataspatium-tools/1';
        if (base === OPS) changes.made_by = ['hand', 'code', 'ai'];
        if (base === OLD) Object.assign(changes, { ops_tools: old.tools, file_snippet_type: 'DataregiumIfcFile', tried: false }, old.copies ? { max_copies: old.copies } : {});
        const extensions = /** @type {any} */ ({ ifc_changes: changes }); if (base === OLD && old.catalogue) extensions.model_ops = { enabled: true, catalogue: old.catalogue };
        if (withOps) extensions.ai_policy = { enabled: true, url: '/documents/1.0/projects/{project_id}/ai-policy', default: 'local' };
        return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions }));
      }
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: base + '/foundation/oauth2/auth', oauth2_token_url: base + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'anna', name: 'Anna' }));
      if (path === '/documents/1.0/documents/doc-1/ifc-proposals') return Promise.resolve(json(rows));
      if (path === '/bcf/3.0/projects/p-1') return Promise.resolve(json(Object.assign({ project_id: 'p-1', name: 'Testprojekt' }, /[?&]includeAuthorization=true/.test(rest) ? { authorization: { project_actions: project.actions } } : {})));
      if (path === '/documents/1.0/projects/p-1/ai-policy') return Promise.resolve(json(project.policyStatus === 200 ? { project_id: 'p-1', ai_policy: project.policy } : { message: 'Not Found' }, project.policyStatus));
      if (path === '/bcf/3.0/projects/p-1/extensions') return Promise.resolve(json({ topic_type: ['Issue', 'Change proposal'], topic_status: ['Open'] }));
      if (path === '/bcf/3.0/projects/p-1/topics') return Promise.resolve(json({ guid: 't-9', title: 'x' }, 201));
      if (path === '/bcf/3.0/projects/p-1/topics/t-9/snippet' && base === OLD && old.refuse && /"ops"/.test(sent[path] ? sent[path].body : '')) return Promise.resolve(json(old.refuse, 400));
      if (path === '/bcf/3.0/projects/p-1/topics/t-9/snippet') return Promise.resolve({ kind: 'text', data: '' });
      if (path === '/bcf/3.0/projects/p-1/topics/t-2/snippet') return Promise.resolve(changeSet ? json(changeSet) : json({ message: 'Topic has no stored BIM snippet' }, 404));
      if (path === '/bcf/3.0/projects/p-1/topics/t-7/ifc-proposal') return Promise.resolve(json(quicks.length > 1 ? quicks.shift() : quicks[0]));
      if (path === '/bcf/3.0/projects/p-1/topics/t-2/ifc-proposal/reject') {
        no.sent.push(JSON.parse(sent[path].body)); if (no.answer) return Promise.resolve(json(no.answer[1], no.answer[0]));
        rows[0] = Object.assign({}, rows[0], { state: 'rejected' }); no.trial = { proposal_id: trialNow, state: 'rejected', kind: 'change_set', rejected_by: 'petra', rejected_at: '2026-11-12T08:00:00Z', reason: no.sent[no.sent.length - 1].reason, comment: no.sent[no.sent.length - 1].comment }; return Promise.resolve(json(no.trial));
      }
      if (path === '/bcf/3.0/projects/p-1/topics/t-2/ifc-proposal' && no.trial) return Promise.resolve(json(no.trial));
      if (path === '/bcf/3.0/projects/p-1/topics/t-2/ifc-proposal') return Promise.resolve(json({ ...says, proposal_id: trialNow, state: 'clean', kind: 'change_set', commit: null, made_by: ['hand', 'hand', 'ai'], steps: trialSteps, issues: [] }));
      if (path === '/bcf/3.0/projects/p-1/topics/t-2/ifc-proposal/approve') {
        if (approveAnswer === 'own') return Promise.resolve(json({ message: 'Another person approves it', code: 'own_proposal' }, 403));
        if (approveAnswer === 'team') return Promise.resolve(json({ message: 'Only the responsible of the team Stomme approves it', code: 'forbidden' }, 403));
        if (approveAnswer === 'clash' || approveAnswer === 'whole') return Promise.resolve(json(clash[approveAnswer], 412));
        asked.push(new URL(url, location.href).searchParams.get('proposal_id'));
        if (approveAnswer === 'old') return Promise.resolve(json({ message: 'The trial is older than the server', code: 'conflict' }, 409));
        if (asked[asked.length - 1] !== trialNow) return Promise.resolve(json({ message: 'Proposed again', code: 'conflict', field: 'proposal_id' }, 409));
        rows[0] = Object.assign({}, rows[0], { state: 'approved', version_index: 5 });
        return Promise.resolve(json({ version_index: 5, version_number: '5', title: 'Hus' }, 201));
      }
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    };
  }
  let ds = null; let connector = null; let bare = null;
  const signIn = (c) => opencde.login(c, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
  async function waitFor(fn, ms, label) {
    const t0 = Date.now();
    for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 25)); }
  }

  test('proposals: the card lists a document\'s change proposals from the server and approves a tried one', async (assert) => {
    D.net.virtual('tests/ai-proposals-cde/', server(CDE, true));
    D.net.virtual('tests/ai-proposals-bare/', server(BARE, false));
    ds = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Förslagshus');
    connector = (await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
    const meta = await datasets.get(ds.id);
    const cardFile = D.require('ui/bearbeta/proposals-card').create({ shell: { log() {} } }, meta);
    assert.equal(await cardFile.ready, false, 'a model from a file has no card');
    assert.equal(cardFile.el.children.length, 0);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 4 } }) });
    const cardOut = D.require('ui/bearbeta/proposals-card').create({ shell: { log() {} } }, await datasets.get(ds.id));
    assert.equal(await cardOut.ready, false, 'not signed in: no card');
    await signIn(connector);
    // Signing in later shows the card already open, without reopening the model.
    await waitFor(() => cardOut.state.shown, 3000, 'the card shown after signing in');
    assert.ok(cardOut.el.querySelector('[data-proposals-fetch]'), 'the open card after signing in');
    cardOut.destroy();
    cardFile.destroy();
    const logged = [];
    const card = D.require('ui/bearbeta/proposals-card').create({ shell: { log: (m) => logged.push(m) } }, await datasets.get(ds.id));
    document.body.appendChild(card.el);
    try {
      assert.equal(await card.ready, true, 'signed in: the card');
      assert.ok(card.el.querySelector('[data-proposals-fetch]') && card.el.textContent.includes(t('proposals.title')), 'the title and the button');
      assert.ok(!hits.includes('/documents/1.0/documents/doc-1/ifc-proposals'), 'nothing fetched before the person asks');
      /** @type {HTMLElement} */ (card.el.querySelector('[data-proposals-fetch] button')).click();
      await waitFor(() => card.el.querySelector('[data-proposals-list]'), 5000, 'the list');
      assert.equal(card.el.querySelector('[data-proposals-list]').getAttribute('data-proposals-list'), '2');
      assert.ok(card.el.querySelector('[data-proposal="t-2"][data-proposal-state="clean"]') && card.el.querySelector('[data-proposal="t-1"][data-proposal-state="approved"]'), 'the rows with their states');
      const text = card.el.textContent;
      assert.ok(/Brandklass EI90/.test(text) && /Dörrarna på plan 2/.test(text) && text.includes(t('proposals.state.approved', { version: '4' })), text.slice(0, 300));
      assert.ok(card.el.querySelector('[data-proposal-approve="t-2"]') && !card.el.querySelector('[data-proposal-approve="t-1"]'), 'approve only on the tried one');
      assert.ok(logged.some((m) => m === t('proposals.log.fetched', { n: '2', server: connector.name })), 'the log line');
      // Who made each step, as the server gives it, with the marks of Ändringar (P-647).
      await card.showDiff(rows[0]);
      const makers = card.el.querySelector('[data-proposal="t-2"] [data-step-makers="hand,hand,ai"]');
      assert.ok(makers && makers.textContent.includes(t('changes.makers.steps', { from: '1', to: '2' })) && makers.textContent.includes(t('changes.makers.step', { step: '3' })), 'the steps with their makers: ' + card.state.error);
      assert.deepEqual(Array.from(makers.querySelectorAll('[data-step-by]')).map((b) => b.getAttribute('data-step-by')), ['hand', 'ai']);
      // What each step does, in the server's own lines and as text (P-699).
      const block = (which) => card.el.querySelector(`[data-proposal="t-2"] [data-proposal-steps="${which}"]`);
      assert.deepEqual(Array.from(block('server').querySelectorAll('li')).map((x) => x.textContent), trialSteps);
      assert.ok(block('server').open && !block('server').querySelector('img') && !block('own'), 'open, escaped, and nothing of the app\'s own');
      trialSteps = Array.from({ length: 200 }, (_x, i) => `Step ${i + 1}`).concat('… and 12 more steps');
      await card.showDiff(rows[0]);
      assert.ok(block('server').querySelectorAll('li').length === 200 && block('server').querySelector('p').textContent === '… and 12 more steps', 'the rest counted under the list');
      const mine = D.require('ui/bearbeta/proposals-card').create({ shell: { log() {} } }, await datasets.get(ds.id), { own: (guid) => (guid === 't-2' ? ['Sätter brandklass på 2 element'] : null) });
      document.body.appendChild(mine.el);
      try {
        await mine.ready; await mine.fetch(); await mine.showDiff(rows[0]);
        const both = Array.from(mine.el.querySelectorAll('[data-proposal-steps]'));
        assert.deepEqual(both.map((x) => [x.getAttribute('data-proposal-steps'), /** @type {any} */ (x).open]), [['own', true], ['server', false]], 'the app\'s own words first');
        assert.equal(both[0].querySelector('li').textContent, 'Sätter brandklass på 2 element');
      } finally { mine.el.remove(); mine.destroy(); }
      // The server says who approves it: told at the row and before the question, and nothing is asked of it (P-2358).
      const told = () => card.el.querySelector('[data-proposal="t-2"] [data-proposal-who]'); const n = hits.filter((x) => /approve$/.test(x)).length;
      says = { may_approve: false, approvers: { role: 'team_responsible', team: 'Stomme' } };
      delete card.state.diffs['t-2']; assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      assert.equal(card.el.querySelector('[data-proposals-error]').textContent, t('ai.change.approve.server.team', { team: 'Stomme' }));
      says.approvers.username = 'bo'; await card.showDiff(rows[0]);
      assert.ok(told().textContent === t('ai.change.approve.server.team.user', { team: 'Stomme', user: 'bo' }) && !card.el.querySelector('[data-proposal-approve="t-2"]'), 'in the button\'s place');
      says = { may_approve: true, approvers: { role: 'manager' } }; await card.showDiff(rows[0]);
      assert.ok(!told() && card.el.querySelector('[data-proposal-approve="t-2"]') && hits.filter((x) => /approve$/.test(x)).length === n, 'the one who may has the button'); says = {};
      // The person's own proposal, where another person approves it (P-3236): said before the question, and when the server refuses it.
      says = { may_approve: false, may_approve_reason: 'own_proposal', may_reject: true, approvers: { role: 'manager', available: false } }; delete card.state.diffs['t-2']; assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      assert.equal(card.el.querySelector('[data-proposals-error]').textContent, t('ai.change.approve.server.own.none')); await card.showDiff(rows[0]);
      assert.ok(told().textContent === t('ai.change.approve.server.own.none') && !card.el.querySelector('[data-proposal-approve="t-2"]'), 'in the button\'s place');
      says = {}; await card.showDiff(rows[0]); approveAnswer = 'own'; assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      assert.ok(card.el.querySelector('[data-proposals-error]').textContent === t('ai.change.approve.server.own') && !card.el.querySelector('[data-proposal-approve="t-2"]'), 'refused at the approval'); await card.showDiff(rows[0]);
      approveAnswer = 'team';
      const refused = await card.approve(rows[0], { confirmed: true });
      assert.equal(refused, null);
      assert.ok(card.el.querySelector('[data-proposals-error]') && /Stomme/.test(card.el.querySelector('[data-proposals-error]').textContent), 'the team refusal in words');
      // It collides with what came between: the part, the attribute and the three values, at the proposal (P-2431).
      const cols = await datasets.columns(ds.id); const col = (name) => cols.findIndex((c) => c.name === name);
      const wall = (await datasets.query(ds.id, {})).find((r) => /wall/i.test(String(r[col('typ')]))); const wallGuid = String(wall[col('guid')]);
      const detail = { key: `${wallGuid}.Name`, guid: wallGuid, path: null, step_id: Number(wall[col('id')]), entity: 'IfcWall', attribute: 'Name', base: 'Vägg', theirs: 'Vägg norr', ours: 'Vägg <b>öst</b>', reason: 'attribute_changed', change_index: 0, version_index: 5 };
      clash.clash = { code: 'version_conflict', message: 'Conflict', conflicts: [detail.key], conflict_details: [detail], merge: { base_version_index: 4, latest_version_index: 5 } };
      const row2 = (sel) => card.el.querySelector('[data-proposal="t-2"] ' + sel);
      approveAnswer = 'clash'; assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      const list2 = row2('[data-proposal-clash]');
      assert.ok(list2 && list2.getAttribute('data-proposal-clash') === '1' && ['Vägg norr', 'Vägg <b>öst</b>', 'version 5'].every((x) => list2.textContent.includes(x)) && !list2.querySelector('b'), 'the collision in words: ' + (list2 && list2.textContent));
      assert.ok(row2('[data-proposal-badge="clash"]') && row2('[data-proposal-badge]').textContent.includes(t('proposals.state.clash', { version: '5' })), 'the mark says it too');
      assert.equal(card.el.querySelector('[data-proposals-error]').textContent, t('proposals.err.conflict.named'));
      approveAnswer = 'whole'; assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      assert.ok(!row2('[data-proposal-clash]') && card.el.querySelector('[data-proposals-error]').textContent === t('proposals.err.conflict.whole'), 'no part is named when the server names none');
      // The steps in the app's words, by the change set's own fields and never by the server's lines, which stay beside (P-2479).
      const steps = D.require('ui/share/proposal-steps'); const wallName = String(wall[col('namn')]); const wallId = Number(wall[col('id')]); const o = { datasetId: ds.id, version: 4, original: async () => (await D.require('data/model').original(ds.id)).bytes };
      changeSet = { schema: 's', base: { document_id: 'doc-1', version_index: 4 }, ops_form: 'dataspatium-tools/1', ops: [{ tool: 'set_attributes', items: [{ id: wallGuid, name: 'EI 90 <b>x</b>' }] }, { tool: 'not_known_here', ids: [1] }],
        changes: [{ guid: wallGuid, attribute: 'Name', op: 'set', old: 'EI 60', new: 'EI 90' }, { guid: wallGuid, path: 'IsDefinedBy[0]', attribute: 'Description', op: 'set', new: 'A\u202eB', copy: true }, { step_id: wallId, op: 'delete' }], keep_theirs: [`${wallGuid}.Name`, '#999999.NominalValue'] };
      trialSteps = ['edit: set Name of "x" to "a lie", from "b"']; await card.showDiff(rows[0]);
      const said = Array.from(block('own').querySelectorAll('li')).map((x) => x.textContent);
      assert.equal(said.length, 6, said.join(' | '));
      assert.ok(said[0].includes('EI 90 <b>x</b>') && !block('own').querySelector('b'), 'the operation as text: ' + said[0]);
      assert.equal(said[1], t('proposals.step.unknown', { tool: 'not_known_here' }), 'a step without words says so');
      assert.ok(said[2].includes(wallName) && said[2].includes('”EI 60”') && said[2].includes('”EI 90”'), said[2]);
      assert.ok(said[3].includes('IsDefinedBy[0]') && said[3].includes('A\\u202eB') && said[3].includes(t('proposals.step.copy')), said[3]);
      assert.ok(said[4].includes(wallName), said[4]);
      assert.ok(said[5].includes(wallName) && said[5].includes('#999999') && said[5].includes('2'), 'what is kept: ' + said[5]);
      assert.ok(!said.join().includes('a lie') && !block('server').open && block('server').textContent.includes('a lie'), 'the server\'s lines beside, never read');
      // A number names a thing only in the version it was given for: against another version it stays a number.
      const other = await steps.lines(Object.assign({}, changeSet, { ops: [], base: { version_index: 3 }, keep_theirs: [] }), o);
      assert.ok(other[2].includes('#' + wallId) && !other[2].includes(wallName), other[2]);
      const many = await steps.lines({ base: { version_index: 4 }, changes: Array.from({ length: 250 }, () => ({ guid: wallGuid, attribute: 'Name', op: 'set', new: 'x' })) }, o);
      assert.ok(many.length === 250 && many[249].includes('”x”'), 'nothing is left out: ' + many.length + ' ' + many[many.length - 1]);
      changeSet = { ops_form: 'another/1', ops: [{ tool: 'x' }] }; await card.showDiff(rows[0]);
      assert.ok(!block('own') && block('server').open, 'a form the app does not know: the server\'s lines alone');
      // What was read is what is approved: proposed again since then, nothing is, and the new one is read (P-704).
      approveAnswer = 'ok'; trialNow = 'try-2';
      const error = () => card.el.querySelector('[data-proposals-error]').textContent;
      assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      assert.deepEqual(asked, ['try-1'], 'the id of the trial shown went along');
      assert.equal(error(), t('proposals.err.changed'));
      assert.equal(rows[0].state, 'clean', 'nothing approved');
      approveAnswer = 'old';
      assert.equal(await card.approve(rows[0], { confirmed: true }), null);
      assert.ok(asked[1] === 'try-2' && error() === t('proposals.err.again', { detail: 'The trial is older than the server' }), error());
      approveAnswer = 'ok';
      const version = await card.approve(rows[0], { confirmed: true });
      assert.equal(version && version.version_index, 5);
      await waitFor(() => card.el.querySelector('[data-proposal="t-2"][data-proposal-state="approved"]'), 5000, 'the list refreshed');
      assert.ok(!card.el.querySelector('[data-proposals-error]'), 'no error after the approval');
    } finally { card.el.remove(); card.destroy(); }
    // A server without the list: the card says so instead of guessing an address.
    bare = (await families.createConnector('opencde', { baseUrl: BARE, clientId: 'dataspatium', clientSecret: '' })).connector;
    await signIn(bare);
    assert.equal(await opencde.ifcProposals(bare, 'p-1', 'doc-1'), null);
    const list = await opencde.ifcProposals(connector, 'p-1', 'doc-1');
    assert.ok(Array.isArray(list) && list.length === 2 && list[0].topic_guid === 't-2', 'the list through the capability');
    return 'ok';
  }, 20000);

  let withOps = null;
  test('proposals: a server that takes the write tools\' form gets their operations in the snippet, also for created elements alone', async (assert) => {
    D.net.virtual('tests/ai-proposals-ops/', server(OPS, false, true));
    realRequest = http.request;
    http.request = (req) => { const u = String(req.url); const at = [OPS, OLD, CDE].find((x) => u.startsWith(x)); if (at && req.body !== undefined) sent[u.slice(at.length).split('?')[0]] = { method: req.method, body: String(req.body) }; return realRequest(req); };
    withOps = (await families.createConnector('opencde', { baseUrl: OPS, clientId: 'dataspatium', clientSecret: '' })).connector;
    await signIn(withOps);
    assert.equal(await opencde.opsForm(withOps), opencde.OPS_FORM);
    assert.equal(await opencde.opsForm(connector), null, 'a server without the form');
    const ops = [{ tool: 'create_storeys_and_grid', storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null }, { tool: 'create_wall', storey: 'Plan 1', start: [0, 0], end: [12, 0], thickness: 0.3, height: 2.7, name: 'Yttervägg syd' }];
    const changeSet = { base: { document_id: 'doc-1', version_index: 4 }, provenance: { user: 'Anna', ai_model: null, tool_call: 'create_wall', created_at: new Date().toISOString() }, changes: [] };
    const out = await opencde.proposeChanges(withOps, 'p-1', { title: 'Nytt hus', changeSet, ops, changesetId: 'cs-' + 'x'.repeat(300) });
    assert.equal(out.opsForm, 'dataspatium-tools/1');
    const put = sent['/bcf/3.0/projects/p-1/topics/t-9/snippet'];
    assert.ok(put && put.method === 'PUT', 'the snippet was sent');
    const snippet = JSON.parse(put.body);
    assert.ok(snippet.ops_form === 'dataspatium-tools/1' && JSON.stringify(snippet.ops) === JSON.stringify(ops) && Array.isArray(snippet.changes) && !snippet.changes.length, put.body.slice(0, 300));
    assert.equal(snippet.changeset_id, 'cs-' + 'x'.repeat(197), 'the change set\'s id, cut as the core cuts it (P-528)');
    assert.equal(JSON.stringify(out.changeSet.ops), JSON.stringify(ops), 'the panel keeps what was sent');
    assert.ok(!('made_by' in snippet), 'not said here, so not sent');
    const told = await opencde.proposeChanges(withOps, 'p-1', { title: 'Nytt hus', changeSet, ops, madeBy: ['hand', 'ai'] });
    assert.deepEqual([told.changeSet.made_by, JSON.parse(sent['/bcf/3.0/projects/p-1/topics/t-9/snippet'].body).made_by], [['hand', 'ai'], ['hand', 'ai']], 'who made each operation (P-647)');
    assert.ok(!('made_by' in (await opencde.proposeChanges(withOps, 'p-1', { title: 'Nytt hus', changeSet, ops, madeBy: ['ai'] })).changeSet), 'never another number than the operations');
    // Without the form the operations stay at home, and created elements alone are no proposal: refused before any topic.
    let refused = null;
    try { await opencde.proposeChanges(connector, 'p-1', { title: 'Nytt hus', changeSet, ops }); } catch (err) { refused = err; }
    assert.ok(refused && refused.message === t('opencde.err.changes.none'), String(refused && refused.message));
    // The panel: a previewed change set of a new wall goes with its operations, without the refs.
    const meta = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: withOps.id, connectorName: withOps.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 4 } }) });
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      panel.setMode('change');
      writeTools.call(panel.state.changeset, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [8, 0], thickness: 0.3, height: 2.7, name: 'Ny vägg' });
      // An existing element by its STEP id: the proposal names it by GlobalId (decision F34 a at Dataregium).
      const handle = await datasets.ensureOpen(ds.id);
      const wallRow = (await handle.engine.exec("select id, guid from data where typ like 'IfcWall%' and guid is not null limit 1"))[0].values[0];
      writeTools.call(panel.state.changeset, 'set_properties', { ids: [Number(wallRow[0])], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI60' }] });
      assert.ok(typeof writeTools.call(panel.state.changeset, 'set_properties', { ids: [String(wallRow[1])], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI90' }] }).error !== 'string', 'a GlobalId is taken as an id');
      panel.state.cde = (await datasets.get(ds.id)).source.cde;
      panel.state.opsForm = opencde.OPS_FORM;
      panel.state.preview = { report: { proposal: { changes: [], instances: 0, unexpressed: { created: 1, deleted: 0, relations: 0 } }, created: [{ id: 300, ifc_class: 'IfcWall', ref: 'new-1' }], changed: [], deleted: [], findings: [], errors: 0 } };
      panel.attach([]);
      const line = panel.el.querySelector('[data-ai-proposal]');
      assert.ok(line && line.textContent.includes(t('ai.change.propose.ops', { n: String(panel.state.changeset.ops.length) })), 'the line says the operations go along: ' + (line && line.textContent));
      const btn = /** @type {any} */ (panel.el.querySelector('[data-ai-propose]'));
      assert.ok(btn && !btn.disabled, 'Föreslå på servern is possible without attribute changes');
      delete sent['/bcf/3.0/projects/p-1/topics/t-9/snippet'];
      await panel.propose({ title: 'Ny vägg', description: 'En vägg.' });
      assert.equal(panel.state.error, '', 'no error');
      const fromPanel = JSON.parse(sent['/bcf/3.0/projects/p-1/topics/t-9/snippet'].body);
      assert.ok(fromPanel.ops.length === 3 && fromPanel.ops[0].tool === 'create_wall' && !('ref' in fromPanel.ops[0]) && fromPanel.ops_form === opencde.OPS_FORM, JSON.stringify(fromPanel.ops));
      assert.ok(fromPanel.ops[1].tool === 'set_properties' && fromPanel.ops[1].ids[0] === String(wallRow[1]) && fromPanel.ops[2].ids[0] === String(wallRow[1]), 'the STEP id became the GlobalId: ' + JSON.stringify(fromPanel.ops[1]));
      assert.equal(fromPanel.changeset_id, panel.state.changeset.id, 'the same id as the preview, so the server gives the same GlobalIds (P-528)');
      assert.ok(panel.state.proposed && JSON.stringify(panel.state.proposed.changeSet.ops) === JSON.stringify(fromPanel.ops), 'the proposal kept as sent');
      assert.ok(!('made_by' in fromPanel) && fromPanel.provenance.ai_model === null, 'steps without a mark: nothing is guessed');
      panel.state.changeset.ops = panel.state.changeset.ops.map((op, i) => Object.assign({}, op, { app: { by: ['hand', 'ai', 'code'][i] } }));
      await panel.propose({ title: 'Ny vägg', description: 'En vägg.' });
      const marked = JSON.parse(sent['/bcf/3.0/projects/p-1/topics/t-9/snippet'].body);
      assert.deepEqual([marked.made_by, marked.ops.length, marked.provenance.tool_call], [['hand', 'ai', 'code'], 3, 'set_properties'], 'one maker for each operation, and the AI\'s own tools');
      assert.ok(!marked.ops.some((op) => 'app' in op), 'the marks stay out of the operations');
      assert.ok(panel.el.querySelector('[data-step-makers="hand,ai,code"]'), 'shown under the proposal');
      // Personal data in a step, in the value it makes and in the words of the issue: asked about once, before anything goes, and coded alike (P-2499).
      const MAIL = 'anna.andersson@example.com';
      writeTools.call(panel.state.changeset, 'set_properties', { ids: [Number(wallRow[0])], pset: 'Pset_WallCommon', properties: [{ name: 'Reference', value: `Fråga ${MAIL}` }] });
      panel.state.preview.report.proposal.changes = [{ guid: String(wallRow[1]), attribute: 'Description', op: 'set', old: null, new: { type: 'IfcText', value: `Fråga ${MAIL}` } }, { guid: String(wallRow[1]), attribute: 'Tag', op: 'set', old: 'a', new: 'b' }];
      const send = async (/** @type {boolean} */ yes) => {
        for (const k of Object.keys(sent)) delete sent[k];
        const going = panel.propose({ title: `Vägg för ${MAIL}`, description: `Ring ${MAIL}` });
        const dlg = await waitFor(() => document.querySelector('[data-review-steps-dialog]'), 8000, 'the review of the steps'); assert.deepEqual(Object.keys(sent), [], 'nothing has gone before the answer');
        const pick = /** @type {any} */ (dlg.querySelector('[data-review-server-choice]')); if (pick) { pick.value = 'replace'; pick.dispatchEvent(new Event('change', { bubbles: true })); }
        const actions = Array.from(/** @type {any} */ (dlg.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button button')); /** @type {any} */ (yes ? actions[actions.length - 1] : actions[0]).click(); await going;
      };
      await send(false); assert.deepEqual(Object.keys(sent), [], 'cancelled: nothing goes');
      await send(true); assert.equal(panel.state.error, '');
      const topic = JSON.parse(sent['/bcf/3.0/projects/p-1/topics'].body); const coded = JSON.parse(sent['/bcf/3.0/projects/p-1/topics/t-9/snippet'].body);
      const code = (/^Vägg för ([0-9a-f]{16})$/.exec(topic.title) || [])[1]; assert.ok(code, 'the title: ' + topic.title); assert.equal(topic.description, `Ring ${code}`);
      assert.deepEqual([coded.ops[3].properties.Reference, coded.changes[0].new.value, coded.changes[1].new, coded.changes.length], [`Fråga ${code}`, `Fråga ${code}`, 'b', 2], 'the same code in the step and in its value');
      assert.ok(!JSON.stringify(sent).includes('anna.andersson'), 'the address in nothing that was sent'); assert.ok(JSON.stringify(panel.state.changeset.ops).includes(MAIL), 'the steps here as they were');
    } finally { panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 20000);

  let older = /** @type {any} */ (null);
  /** The older server, which names its operations and takes whole files; signed in once, for the tests that need one. */
  async function olderServer() {
    if (older) return older; D.net.virtual('tests/ai-proposals-old/', server(OLD, false, true));
    older = (await families.createConnector('opencde', { baseUrl: OLD, clientId: 'dataspatium', clientSecret: '' })).connector; await signIn(older); return older;
  }
  test('proposals: a person\'s name never goes with the steps, its organisation does, a step of a name alone is left out, the dialog says so, and a whole file is reviewed as the candidate that goes (P-1900)', async (assert) => {
    const WHO = { given_name: 'Test', family_name: 'Testsson' }; const HAND = { by: 'hand' };
    // The steps by themselves: nothing empty goes, and what was given is as it was.
    const given = [{ tool: 'set_approval', name: 'Etapp 1', ids: [1], given_by: 'Bygg AB', given_by_person: WHO, requested_by_person: {} }, { tool: 'set_approval', name: 'Etapp 2', identifier: null, ids: [1], given_by_person: WHO }, { tool: 'assign_actor', ids: [1], organization: null, person: WHO }, { tool: 'assign_actor', ids: [1], organization: 'Rör AB', person: WHO }, { tool: 'create_wall' }];
    const before = JSON.stringify(given); const got = writeTools.forServer(given);
    assert.deepEqual([got.ops, got.from, got.named, got.left], [[{ tool: 'set_approval', name: 'Etapp 1', ids: [1], given_by: 'Bygg AB' }, { tool: 'assign_actor', ids: [1], organization: 'Rör AB' }, { tool: 'create_wall' }], [0, 3, 4], 4, [1, 2]]); assert.equal(JSON.stringify(given), before);
    const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: { connectorId: withOps.id, connectorName: withOps.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 4 } }) });
    const reviewModule = D.require('ui/share/review'); const realReview = reviewModule.review; const candidate = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }).replace("IFCPERSON($,'Testare'", "IFCPERSON($,'Testsson'")); let looked = /** @type {any} */ (null);
    reviewModule.review = async (/** @type {any} */ _ctx, /** @type {string[]} */ ids, /** @type {any} */ options) => { looked = options; return { ids, transform: {} }; };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, preview: () => {} }); document.body.appendChild(panel.el); const SNIPPET = '/bcf/3.0/projects/p-1/topics/t-9/snippet';
    const said = () => { const el = panel.el.querySelector('[data-ai-propose-persons]'); return el ? el.textContent : ''; };
    const steps = (/** @type {any[]} */ list) => {
      panel.state.changeset = writeTools.create(ds.id); panel.state.proposed = null; panel.state.error = '';
      for (const [tool, args] of list) { const out = writeTools.call(panel.state.changeset, tool, args, HAND); assert.ok(typeof out.error !== 'string', tool + ': ' + out.error); }
      panel.state.preview = { bytes: candidate, report: { proposal: { changes: [], instances: 0, unexpressed: { created: 3, deleted: 0, relations: 0 } }, created: [], changed: [], deleted: [], findings: [], errors: 0 } }; for (const k of Object.keys(sent)) delete sent[k]; panel.attach([]);
    };
    try {
      const id = Number((await (await datasets.ensureOpen(ds.id)).engine.exec("select id from data where typ like 'IfcWall%' limit 1"))[0].values[0][0]);
      panel.setMode('change'); panel.state.cde = (await datasets.get(ds.id)).source.cde; panel.state.opsForm = opencde.OPS_FORM; panel.state.opsTools = null; panel.state.takesFiles = false;
      const both = [['set_approval', { name: 'Etapp 1', ids: [id], given_by: 'Bygg AB', given_by_person: WHO }], ['assign_actor', { ids: [id], organization: null, role: 'CONTRACTOR', person: WHO }]];
      steps(both); assert.ok(said().startsWith(t('ai.change.propose.persons')) && said().includes('2 ('), said());
      const going = panel.propose(); const dlg = await waitFor(() => document.querySelector('dialog[open]'), 8000, 'the words\' dialog'); assert.ok(dlg.textContent.includes(t('ai.change.propose.persons')) && /utelämnas: 2 \(|left out: 2 \(/.test(dlg.textContent), dlg.textContent); assert.ok(!sent[SNIPPET], 'nothing sent yet');
      /** @type {any} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click(); await going; assert.equal(panel.state.error, '');
      const body = JSON.parse(sent[SNIPPET].body); assert.deepEqual([body.ops.map((/** @type {any} */ o) => o.tool), body.ops[0].given_by, body.provenance.tool_call], [['set_approval'], 'Bygg AB', 'set_approval']); assert.equal((body.made_by || ['hand']).length, 1, 'a maker for each step sent');
      assert.ok(!/Testsson|_person|"person"/.test(JSON.stringify(sent)), 'no name in what was sent'); assert.deepEqual(panel.state.changeset.ops[0].given_by_person, WHO, 'the person\'s own steps keep it');
      // Approved: said beside the button before the version is fetched, for the names are not in it (P-1923).
      const p = panel.state.proposed; assert.equal(p.unnamed, true); assert.ok(!panel.el.querySelector('[data-ai-adopt-unnamed]')); p.approved = { index: 5, number: '5', title: 'x', version: null }; panel.attach([]);
      assert.equal(panel.el.querySelector('[data-ai-adopt-unnamed]').textContent, t('ai.change.adopted.unnamed')); assert.ok(panel.el.querySelector('[data-ai-adopt-server]')); p.unnamed = false; panel.attach([]); assert.ok(!panel.el.querySelector('[data-ai-adopt-unnamed]')); p.approved = null;
      // A name alone is nothing to propose, not even as a file.
      panel.state.takesFiles = true; steps([both[1]]); assert.equal(said(), t('ai.change.propose.persons.only')); await panel.propose({ title: 'x' }); assert.ok(!Object.keys(sent).length && panel.state.error.includes(t('ai.change.propose.persons.only')), panel.state.error);
      // As a whole file, to a server that takes them: the review reads the file that goes.
      const takes = await olderServer(); const at = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, at.source, { cde: Object.assign({}, at.source.cde, { connectorId: takes.id, connectorName: takes.name }) }) });
      panel.state.cde = (await datasets.get(ds.id)).source.cde; panel.state.takesFiles = await opencde.takesFiles(takes); assert.ok(panel.state.takesFiles, 'the server takes files'); panel.state.opsForm = null; steps(both); assert.equal(said(), t('ai.change.propose.persons.file')); await panel.propose({ title: 'Hela filen' }); assert.equal(panel.state.error, ''); assert.ok(looked && looked.model && looked.model.id === ds.id && looked.model.bytes === candidate, 'the candidate reviewed'); assert.equal(JSON.parse(sent['/bcf/3.0/projects/p-1/topics'].body).bim_snippet.snippet_type, 'DataregiumIfcFile');
      const people = (/** @type {any} */ found) => { const p = found.parts.find((/** @type {any} */ x) => x.id === 'ifc:persons'); return p ? p.names.join(' ') : ''; }; const scan = D.require('data/share-scan');
      assert.ok(/Testsson/.test(people(await scan.inspect(ds.id, { model: looked.model })))); assert.ok(!/Testsson/.test(people(await scan.inspect(ds.id))), 'and the model\'s own as before');
    } finally { document.querySelectorAll('dialog[open]').forEach((x) => /** @type {any} */ (x).close()); reviewModule.review = realReview; panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 60000);

  test('proposals: what a server\'s older catalogue does not take of an operation it has is said before the sending, and nothing else is held (P-3319)', async (assert) => {
    const needs = D.require('ai/op-needs'); const layers = (/** @type {any[]} */ ...rules) => rules.map((r, i) => Object.assign({ layer: i + 1 }, r)); const whole = layers({ as: 'solid' }, { as: 'insulation' }); const wide = layers({ as: 'sheet', width: 1.2 }, { as: 'insulation' }); const joists = layers({ as: 'sheet' }, { as: 'frame' });
    const extrusion = (/** @type {any} */ profile) => ({ kind: 'extrusion', profile }); const straight = extrusion({ kind: 'arbitrary', curve: { straight: true } }); const facts = /** @type {Record<string, any>} */ ({ 11: { type: 'IfcSlab', items: [straight] }, 12: { type: 'IfcSlab', items: [{ kind: 'boolean', first: straight }] }, 13: { type: 'IfcSlab', items: [extrusion({ kind: 'arbitrary', curve: { straight: false } })] }, 14: { type: 'IfcSlab', items: [{ kind: 'brep' }] }, 15: { type: 'IfcWall', items: [{ kind: 'boolean', first: extrusion({ kind: 'arbitrary', curve: { straight: false } }) }] } });
    const op = (/** @type {number|string} */ id, /** @type {any} */ rules) => ({ tool: 'layers_to_parts', ids: [id], layers: rules }); const all = [11, 12, 13, 14, 15]; const forms = await needs.formsOf(all.map((id) => op(id, whole)), async (/** @type {number} */ id) => facts[id]);
    assert.deepEqual([whole, wide, joists].map((r) => all.map((id) => needs.needs(op(id, r), [], forms))), [[null, '1.143.0', null, null, null], [null, '1.143.0', '1.144.0', '1.144.0', null], [null, '1.143.0', '1.144.0', '1.144.0', null]], 'by the slab and by what is laid in it; a wall needs none of it');
    const drains = { drains: [[1, 1]], fall: 2, depth: null, underside: null }; assert.equal(needs.needs(op('new-1', wide), [{ tool: 'create_slab', ref: 'new-1', outline: [[0, 0], [4, 0], [4, 4]], falls: drains }], forms), '1.144.0', 'one made by an earlier step');
    assert.equal(needs.needs(op(14, wide), [{ tool: 'edit_element', id: 14, level: true }], forms), null, 'and one that a step has made level'); assert.deepEqual([needs.older('1.9.0', '1.10.0'), needs.older('1.144.0', '1.144.0'), needs.older('2.0.0', '1.144.0'), needs.older(null, '1.144.0')], [true, false, false, false]);
    // A slab built up keeps its solid: taken back it asks for what laid its parts. A GlobalId is the same slab as its number, and a hole bends an edge too.
    const layerRows = [{ name: 'A', thickness: 0.1 }, { name: 'B', thickness: 0.1 }]; const guid = '0xScRe4drECQ4DMSqUjf02'; const keep = (/** @type {any} */ body, /** @type {number} */ parts) => ({ type: 'IfcSlab', items: [], keptForm: true, keptBody: body, layerRows, parts: Array.from({ length: parts }) });
    Object.assign(facts, { 21: keep({ kind: 'boolean', first: straight }, 2), 22: keep({ kind: 'brep' }, 9), 23: keep({ kind: 'brep' }, 2), 24: keep(straight, 9), 25: { type: 'IfcSlab', items: [extrusion({ kind: 'arbitrary', curve: { straight: true }, bentVoid: true })] } }); const back = (/** @type {any} */ id) => ({ tool: 'parts_to_layers', ids: [id] });
    const more = [back(21), back(22), back(23), back(24), op(25, wide), op(guid, wide)]; const read = await needs.formsOf(more, async (/** @type {number} */ id) => facts[id], async (/** @type {string[]} */ list) => new Map(list.map((x) => [x, 14])));
    assert.deepEqual(more.map((x) => needs.needs(x, [], read)), ['1.143.0', '1.144.0', null, null, '1.144.0', '1.144.0']);
    const both = [{ tool: 'edit_element', id: 14, level: true }, op(guid, wide)]; assert.equal(needs.needs(both[1], [both[0]], await needs.formsOf(both, async (/** @type {number} */ id) => facts[id], async () => new Map([[guid, 14]]))), null, 'the same slab by its number and its GlobalId');
    const was = old.tools; old.tools = was.concat(['layers_to_parts', 'parts_to_layers']);
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, preview: () => {} }); document.body.appendChild(panel.el); const line = () => { const el = panel.el.querySelector('[data-ai-propose-held]'); return el ? el.textContent : ''; };
    try {
      panel.setMode('change'); panel.state.cde = (await datasets.get(ds.id)).source.cde;
      for (const catalogue of ['1.141.0', '1.144.0', '']) {
        old.catalogue = catalogue; const server = await olderServer(); await opencde.capabilities(server, { force: true });
        Object.assign(panel.state, { opsForm: await opencde.opsForm(server), opsTools: await opencde.opsTools(server), takesFiles: true, catalogue: await opencde.opsCatalogue(server), slabForms: forms }); assert.equal(panel.state.catalogue, catalogue || null);
        for (const [list, at] of /** @type {Array<[any[], number]>} */ ([[[['parts_to_layers', { ids: [11] }], ['layers_to_parts', { ids: [11], layers: null }]], 1], [[['layers_to_parts', { ids: [14], layers: wide }]], 0], [[['layers_to_parts', { ids: [11], layers: wide }]], -1]])) {
          panel.state.changeset = writeTools.create(ds.id); for (const [tool, args] of list) { const out = writeTools.call(panel.state.changeset, tool, args); assert.ok(out.ok, out.error); }
          panel.state.proposed = null; panel.state.opsRefused = ''; panel.state.preview = { bytes: new Uint8Array([1]), report: { proposal: { changes: [], instances: 0, unexpressed: { created: 1, deleted: 0, relations: 0 } }, created: [], changed: [], deleted: [], findings: [], errors: 0 } }; panel.attach([]);
          const words = at < 0 ? '' : panel.stepText(panel.state.changeset.ops[at]); const text = `${at + 1} (${words.length > 80 ? words.slice(0, 79) + '\u2026' : words})`;
          assert.equal(line(), at >= 0 && catalogue === '1.141.0' ? t('ai.change.propose.held.tools', { n: 1, steps: text }) + ' ' + t('ai.change.propose.held.way.file') : '', `${catalogue || 'says nothing'}: ${JSON.stringify(list)}`);
        }
      }
    } finally { old.tools = was; old.catalogue = ''; panel.destroy(); panel.el.remove(); await opencde.capabilities(older, { force: true }); }
  }, 30000);

  test('proposals: steps an older server cannot run, or a type of a library only in the app, go as the model\'s file, said in a line; a refusal offers the file (P-306)', async (assert) => {
    await olderServer();
    assert.deepEqual(await opencde.opsTools(older), old.tools, 'the operations the server names');
    assert.equal(await opencde.opsTools(withOps), null, 'a server that does not say');
    const plain = await opencde.proposeChanges(older, 'p-1', { title: 'Vägg', changeSet: { base: { document_id: 'doc-1', version_index: 4 }, provenance: { user: 'Anna' }, changes: [] }, ops: [{ tool: 'create_wall' }], madeBy: ['ai'] });
    assert.ok(plain.opsForm && !('made_by' in plain.changeSet), 'an older server is not sent a field it does not know (P-647)');
    const SNIPPET = '/bcf/3.0/projects/p-1/topics/t-9/snippet';
    const TOPIC = '/bcf/3.0/projects/p-1/topics';
    const meta = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: older.id, connectorName: older.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 4 } }) });
    const reviewModule = D.require('ui/share/review'); const realReview = reviewModule.review;
    let reviews = 0;
    reviewModule.review = async (_ctx, ids) => { reviews++; return { ids, transform: {} }; };
    const candidate = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }));
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, preview: () => {} });
    document.body.appendChild(panel.el);
    const wall = { storey: 'Plan 1', start: [0, 0], end: [8, 0], thickness: 0.3, height: 2.7, name: 'Ny vägg' };
    const line = () => { const el = panel.el.querySelector('[data-ai-propose-held]'); return el ? el.textContent : ''; };
    /** The steps, previewed as the wheel would have it. */
    const steps = (list, changes = []) => {
      panel.state.changeset = writeTools.create(ds.id); panel.state.proposed = null; panel.state.opsRefused = ''; panel.state.error = '';
      for (const [tool, args] of list) { const out = writeTools.call(panel.state.changeset, tool, args); assert.ok(typeof out.error !== 'string', tool + ': ' + out.error); }
      panel.state.preview = { bytes: candidate, report: { proposal: { changes, instances: changes.length, unexpressed: { created: 1, deleted: 0, relations: 0 } }, created: [{ id: 300, ifc_class: 'IfcWall', ref: 'new-1' }], changed: [], deleted: [], findings: [], errors: 0 } };
      for (const k of Object.keys(sent)) delete sent[k];
      panel.attach([]);
    };
    const named = (i) => { const words = panel.stepText(panel.state.changeset.ops[i]); assert.ok(words.length > 3, 'the step in words'); return `${i + 1} (${words.length > 80 ? words.slice(0, 79) + '\u2026' : words})`; };
    const kindSent = () => JSON.parse(sent[TOPIC].body).bim_snippet.snippet_type;
    try {
      panel.setMode('change');
      panel.state.cde = (await datasets.get(ds.id)).source.cde;
      panel.state.opsForm = await opencde.opsForm(older); panel.state.opsTools = await opencde.opsTools(older); panel.state.takesFiles = await opencde.takesFiles(older);
      assert.ok(panel.state.takesFiles && panel.state.opsForm, 'the server takes operations and files');
      // Every step is one the server names: the operations go, and nothing is said.
      steps([['create_wall', wall]]);
      assert.equal(line(), '');
      await panel.propose({ title: 'Vägg', description: '' });
      assert.ok(kindSent() === 'DataregiumIfcChangeSet' && JSON.parse(sent[SNIPPET].body).ops.length === 1, 'as operations');
      // One step it lacks: the whole candidate goes, and the line names the step.
      steps([['create_wall', wall], ['create_group', { name: 'Etapp 1', ids: ['new-1'] }]]);
      assert.equal(line(), t('ai.change.propose.held.tools', { n: 1, steps: named(1) }) + ' ' + t('ai.change.propose.held.way.file'));
      await panel.propose({ title: 'Grupp', description: '' });
      assert.equal(panel.state.error, '');
      assert.ok(kindSent() === 'DataregiumIfcFile' && reviews === 1 && !/"ops"/.test(sent[SNIPPET].body), 'as the model\'s file, through the review');
      assert.equal(panel.state.proposed.kind, 'file');
      // The same without a list: as before, the operations.
      panel.state.opsTools = null; steps([['create_wall', wall], ['create_group', { name: 'Etapp 1', ids: ['new-1'] }]]);
      assert.equal(line(), '');
      // ... and refused as unknown: the file is offered, and sent on yes with the same words.
      old.refuse = { message: "The snippet is not a change set: ops.1.tool: Input should be 'create_wall'", code: 'validation_error' };
      const going = panel.propose({ title: 'Grupp igen', description: 'Orden.' });
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the question');
      assert.ok(dlg.textContent.includes(t('ai.change.propose.held.refused.step', { n: 1, steps: named(1) }) + ' ' + t('ai.change.propose.held.way.file')), dlg.textContent);
      /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).pop().querySelector('button')).click();
      await going;
      assert.equal(panel.state.error, '');
      assert.ok(kindSent() === 'DataregiumIfcFile' && JSON.parse(sent[TOPIC].body).title === 'Grupp igen', 'the file went after the refusal');
      // Without the refused step the rest may go as operations again.
      const both = panel.state.changeset.ops;
      panel.state.proposed = null; panel.state.changeset.ops = both.slice(0, 1); panel.attach([]);
      assert.equal(line(), '', 'the step it refused is gone');
      panel.state.changeset.ops = both; panel.attach([]);
      assert.equal(line(), t('ai.change.propose.held.refused.step', { n: 1, steps: named(1) }) + ' ' + t('ai.change.propose.held.way.file'));
      // No file either: no dead end without words.
      // A newer server names the field, whatever its words are (P-571).
      old.refuse = { message: 'Refused.', code: 'validation_error', field: 'ops' };
      panel.state.takesFiles = false; steps([['create_wall', wall]]);
      await panel.propose({ title: 'x', description: '' });
      assert.ok(panel.state.error.includes(t('ai.change.propose.held.way.none')), panel.state.error);
      assert.ok(/** @type {any} */ (panel.el.querySelector('[data-ai-propose]')).hasAttribute('disabled'), 'nothing left to send');
      old.refuse = null; panel.state.takesFiles = true; panel.state.opsTools = old.tools;
      // A type of a library that is only in the app (SA-338): said before the proposal, and the file carries the type.
      steps([['append_type', { library: ds.id, type: 'Yttervägg 300' }]]);
      assert.equal(line(), t('ai.change.propose.held.library', { n: 1, steps: named(0), library: D.require('data/type-library').nameOf(ds.id) }) + ' ' + t('ai.change.propose.held.way.file'));
      await panel.propose({ title: 'Typ', description: '' });
      assert.equal(kindSent(), 'DataregiumIfcFile');
    } finally { reviewModule.review = realReview; panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 30000);

  test('proposals: a step of more copies than the server makes in one is told before anything is sent, split with the same copies, or sent as the file (P-894)', async (assert) => {
    const ifcOps = D.require('data/ifc-ops'); const realPreview = ifcOps.previewChangeset; const realPrecheck = opencde.precheck;
    assert.equal(await opencde.mostCopies(older), null, 'a server that does not say');
    const SAYS = 'dataspatium-asset://tests/ai-proposals-says'; old.copies = 4;
    D.net.virtual('tests/ai-proposals-says/', (url) => server(OLD, false, true)(url.replace(SAYS, OLD)));
    const says = (await families.createConnector('opencde', { baseUrl: SAYS, clientId: 'dataspatium', clientSecret: '' })).connector;
    assert.equal(await opencde.mostCopies(says), 4, 'the server\'s own limit');
    old.copies = 0;
    const candidate = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }));
    const report = { proposal: { changes: [], instances: 0, unexpressed: { created: 7, deleted: 0, relations: 0 } }, created: [], changed: [], deleted: [], findings: [], errors: 0 };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, preview: () => {} });
    document.body.appendChild(panel.el);
    const line = () => { const el = panel.el.querySelector('[data-ai-propose-held]'); return el ? el.textContent : ''; };
    const offer = () => /** @type {any} */ (panel.el.querySelector('[data-ai-split]'));
    const tried = [];
    try {
      ifcOps.previewChangeset = async (_id, ops) => { tried.push(ops); return { bytes: candidate, report }; };
      opencde.precheck = async () => null;
      panel.setMode('change');
      panel.state.cde = (await datasets.get(ds.id)).source.cde;
      Object.assign(panel.state, { opsForm: await opencde.opsForm(older), opsTools: null, takesFiles: true, mostCopies: 4 });
      const cs = panel.state.changeset;
      writeTools.call(cs, 'array_elements', { ids: [101], count: 8, dx: 1, dy: 0, dz: 0, assembly: null });
      writeTools.call(cs, 'delete_elements', { ids: ['new-6'], confirm: true });
      const step = panel.stepText(cs.ops[0]); const named = `1 (${step.length > 80 ? step.slice(0, 79) + '\u2026' : step})`;
      panel.state.preview = { bytes: candidate, report }; for (const k of Object.keys(sent)) delete sent[k];
      panel.attach([]);
      assert.equal(line(), [t('ai.change.propose.held.copies', { n: 1, most: '4', steps: named }), t('ai.change.propose.held.way.file'), t('ai.change.propose.held.split')].join(' '));
      assert.ok(offer(), 'the offer');
      assert.deepEqual(Object.keys(sent), [], 'nothing has left the app');
      assert.ok(!panel.el.querySelector('[data-ai-propose]').hasAttribute('disabled'), 'and the file may go as it is');
      offer().click();
      await waitFor(() => tried.length && !panel.state.previewing && panel.state.preview, 5000, 'the new preview');
      assert.deepEqual(panel.state.changeset.ops.map((op) => [op.tool, op.ids, op.count || 0]), [['array_elements', [101], 5], ['array_elements', ['new-4'], 4], ['delete_elements', ['new-6'], 0]]);
      assert.deepEqual([panel.state.changeset.ops.flatMap((op) => op.refs || []), panel.state.changeset.refs], [Array.from({ length: 7 }, (_, i) => `new-${i + 1}`), 7], 'the same refs, so the later step means the same copy');
      assert.equal(tried[0].length, 3, 'previewed as split');
      Object.assign(panel.state, { mostCopies: 4, opsTools: null }); panel.attach([]);
      assert.ok(line() === '' && !offer(), 'nothing holds the steps back');
      // Elements that are too many together cannot be parted, and that is said.
      panel.state.changeset = writeTools.create(ds.id); writeTools.call(panel.state.changeset, 'copy_elements', { ids: [101, 102, 103, 104, 105], dx: 1, dy: 0, dz: 0 });
      panel.attach([]);
      assert.ok(line().endsWith(t('ai.change.propose.held.copies.whole')) && !offer(), line());
      // A server that says the limit first when it refuses.
      panel.state.mostCopies = null; panel.state.changeset = writeTools.create(ds.id); writeTools.call(panel.state.changeset, 'array_elements', { ids: [101], count: 8, dx: 1, dy: 0, dz: 0, assembly: null });
      panel.state.takesFiles = false; panel.attach([]);
      assert.equal(line(), '');
      old.refuse = { message: '7 copies are more than one step makes (at most 5)', code: 'validation_error', field: 'ops[0]' };
      await panel.propose({ title: 'Rad', description: '' });
      assert.ok(panel.state.mostCopies === 5 && line().includes(t('ai.change.propose.held.way.none')) && offer(), line());
    } finally { old.refuse = null; old.copies = 0; ifcOps.previewChangeset = realPreview; opencde.precheck = realPrecheck; panel.destroy(); panel.el.remove(); await connectors.remove(says.id).catch(() => {}); }
    return 'ok';
  }, 30000);

  test('proposals: the button needs the role editor, and a local-only project refuses a cloud provider before anything is sent', async (assert) => {
    // The role: createDocument in the BCF project's actions means editor or higher (Dataregium's F35 a).
    project.actions = ['createTopic', 'createDocument'];
    assert.equal(await opencde.canPropose(withOps, 'p-1'), true);
    project.actions = ['createTopic'];
    assert.equal(await opencde.canPropose(withOps, 'p-1'), false, 'a contributor');
    // The AI policy (Dataregium's F29 a): the project's own, the default when the endpoint fails, none from a server without it.
    project.policy = 'cloud'; project.policyStatus = 200;
    assert.equal(await opencde.aiPolicy(withOps, 'p-1'), 'cloud');
    project.policy = 'later'; project.policyStatus = 200;
    assert.equal(await opencde.aiPolicy(withOps, 'p-1'), 'local', 'an unknown value reads as local');
    project.policyStatus = 404;
    assert.equal(await opencde.aiPolicy(withOps, 'p-1'), 'local', 'the default when the endpoint fails');
    assert.equal(await opencde.aiPolicy(connector, 'p-1'), null, 'a server without a policy');
    project.policy = 'local'; project.policyStatus = 200;
    const own = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, own.source, { cde: Object.assign({}, own.source.cde, { connectorId: withOps.id, connectorName: withOps.name }) }) });
    const providers = D.require('ai/providers');
    const cloud = await providers.save({ id: 'proposals-cloud', kind: 'anthropic', name: 'Moln', baseUrl: 'dataspatium-asset://tests/ai-proposals-cloud/', model: 'claude-test' });
    providers.setKey(cloud.id, 'sk-test-proposals');
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      for (let i = 0; i < 100 && !panel.state.providers.length; i++) await new Promise((r) => setTimeout(r, 30));
      for (let i = 0; i < 100 && !panel.state.material; i++) await new Promise((r) => setTimeout(r, 30));
      assert.ok(panel.state.material && panel.state.material.connector.id === withOps.id, 'the panel knows the model\'s server');
      panel.state.providerId = cloud.id;
      const before = hits.length;
      await panel.ask('Vilka väggar saknar brandklass?');
      assert.equal(panel.state.error, t('ai.err.policy.project', { project: 'Testprojekt', host: providers.hostOf(cloud.baseUrl) }) + ' ' + t('aipolicy.who', { server: withOps.name }), panel.state.error);
      assert.ok(!hits.slice(before).some((h) => /messages/.test(h)), 'nothing went to the provider');
      // The propose button is not offered without the role.
      panel.setMode('change');
      writeTools.call(panel.state.changeset, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.3, height: 2.7, name: 'Vägg' });
      panel.state.cde = (await datasets.get(ds.id)).source.cde;
      panel.state.opsForm = opencde.OPS_FORM; panel.state.canPropose = false;
      panel.state.preview = { report: { proposal: { changes: [], instances: 0, unexpressed: { created: 1, deleted: 0, relations: 0 } }, created: [], changed: [], deleted: [], findings: [], errors: 0 } };
      panel.attach([]);
      assert.ok(!panel.el.querySelector('[data-ai-propose]') && panel.el.querySelector('[data-ai-propose-role]'), 'no button, a line about the role');
    } finally { panel.destroy(); panel.el.remove(); await providers.remove(cloud.id).catch(() => {}); }
    return 'ok';
  }, 20000);

  test('proposals: the server\'s quick word on a change is told while the whole model is tried, names the errors, says when it could not be made, and never looks like an approval (P-2651)', async (assert) => {
    const changeProposal = D.require('ui/share/change-proposal'); const base = { proposal_id: 'try-7', may_approve: true, kind: 'change_set', commit: null, applied: 0, change_count: 1, issues: [] };
    const state = /** @type {any} */ ({ cde: { connectorId: connector.id, projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 4 } });
    const el = document.createElement('div'); const seen = /** @type {any[]} */ ([]); let last = '';
    const host = changeProposal.create({ state, log() {}, fail: (/** @type {any} */ err) => { throw err; }, render: () => {
      el.replaceChildren(...host.view().filter(Boolean)); if (el.innerHTML === last) return; last = el.innerHTML; const q = el.querySelector('[data-ai-quick]'); const line = el.querySelector('[data-ai-trial]');
      seen.push({ state: line && line.getAttribute('data-ai-trial'), quick: q && q.getAttribute('data-ai-quick'), text: q ? q.querySelector('p').textContent : '', lines: q ? Array.from(q.querySelectorAll('li')).map((x) => x.textContent) : [], more: q && q.querySelector('[data-ai-quick-more]') ? q.querySelector('[data-ai-quick-more]').textContent : '', help: q ? q.querySelector('p').className : '', markup: !!el.querySelector('img'), approve: !!el.querySelector('[data-ai-approve-server]') });
    } });
    const during = async (/** @type {any[]} */ answers) => { quicks = answers; seen.length = 0; last = ''; await host.take(connector, { guid: 't-7', title: 'Nytt namn', sent: '', changeSet: { changes: [], base: { version_index: 4 } } }); return seen.find((x) => x.state === 'running') || seen[seen.length - 1]; };
    const clean = { ...base, state: 'clean', applied: 1, quick: { ok: true, errors: 0, findings: [], checked: 3, instances: 90 } }; const going = t('ai.change.quick.going'); const over = t('ai.change.quick.over');
    // No new errors: said as help, without a button until the whole check is clean, and then it is gone.
    let got = await during([{ ...base, state: 'running', quick: { ok: true, errors: 0, findings: [], checked: 3, instances: 90 } }, clean]);
    assert.deepEqual([got.quick, got.text, got.approve, got.help], ['ok', 'Ändringen har inga nya fel. Hela modellen kontrolleras.', false, 'dm-help dm-xs']);
    got = seen[seen.length - 1]; assert.deepEqual([got.state, got.quick, got.approve], ['clean', null, true], 'the whole check alone gives the button');
    // New errors: how many, and each as text.
    const findings = Array.from({ length: 12 }, (_, i) => ({ check: 'schema', level: 'error', ifc_class: 'IfcWall', id: 41 + i, attribute: 'OwnerHistory', message: 'Not <img src=x onerror=alert(1)> optional' }));
    got = await during([{ ...base, state: 'running', quick: { ok: false, errors: 60, findings, checked: 3, instances: 90 } }, { ...base, state: 'issues', issue_count: 60, error_count: 60 }]);
    assert.deepEqual([got.quick, got.text, got.lines.length, got.lines[0], got.markup, got.approve], ['broken', `Ändringen har 60 nya fel. ${going}`, 10, 'IfcWall #41 OwnerHistory: Not <img src=x onerror=alert(1)> optional', false, false]);
    assert.equal(got.more, t('ai.change.quick.more', { n: 50 }));
    // Nothing could be said: the reason in words when it is known, else the server's own.
    got = await during([{ ...base, state: 'running', quick: { errors: 0, findings: [], checked: 0, instances: 90, why: 'many' } }, clean]);
    assert.deepEqual([got.quick, got.text, got.approve], ['unknown', `${t('ai.change.quick.unknown.why', { why: t('ai.change.quick.why.many') })} ${going}`, false]);
    got = await during([{ ...base, state: 'failed', error: 'no room', quick: { errors: 0, findings: [], checked: 0, instances: 90, why: 'the <b>worker</b> stopped' } }]);
    assert.deepEqual([got.quick, got.text, got.approve], ['unknown', `Ändringen gick inte att förhandspröva: the <b>worker</b> stopped. ${over}`, false]);
    // A model the whole check has no room for keeps its quick word, which still clears nothing; it is kept with the draft.
    got = await during([{ ...base, state: 'failed', error: 'no room', quick: { ok: true, errors: 0, findings: [], checked: 3, instances: 90 } }]);
    assert.deepEqual([got.state, got.text, got.approve], ['failed', `${t('ai.change.quick.ok')} ${over}`, false]); assert.equal(host.kept().trial.quick.ok, true);
    // A server without it: as before.
    got = await during([{ ...base, state: 'running' }, { ...base, state: 'clean', applied: 1 }]); assert.deepEqual([got.state, got.quick, got.approve], ['running', null, false]); assert.equal(seen[seen.length - 1].approve, true);
    assert.deepEqual([changeProposal.quickOf(null), changeProposal.quickOf({ state: 'running', quick: 'yes' }), changeProposal.quickOf({ state: 'issues', quick: { ok: true } }), changeProposal.quickOf({ state: 'running', quick: { ok: true, errors: 2 } }).ok], [null, null, null, false]);
  }, 40000);

  test('proposals: a trial without its id is never approved: it is read anew, and the card says when it still has none (P-3193)', async (assert) => {
    const was = { row: rows[0], trial: trialNow }; rows[0] = Object.assign({}, rows[0], { state: 'clean', version_index: undefined }); approveAnswer = 'ok'; trialNow = /** @type {any} */ (undefined); asked.length = 0;
    // The tests before moved the model to a server that lists no proposals.
    const own = (await datasets.get(ds.id)).source; await datasets.updateMeta(ds.id, { source: Object.assign({}, own, { cde: Object.assign({}, own.cde, { connectorId: connector.id, connectorName: connector.name }) }) });
    const card = D.require('ui/bearbeta/proposals-card').create({ shell: { log() {} } }, await datasets.get(ds.id)); document.body.appendChild(card.el);
    const press = async () => { await card.approve(card.state.rows[0], { confirmed: true }); return [asked.length, card.state.error, card.state.approving]; };
    try {
      assert.equal(await card.ready, true); await card.fetch(); assert.ok(card.state.rows, card.state.error);
      assert.deepEqual(await press(), [0, t('proposals.err.noid'), ''], 'nothing is sent, and the person is told');
      // The proposal is shown without an id, and has one when it is read again: it is read before it is approved.
      await card.showDiff(card.state.rows[0]); assert.equal(card.state.diffs['t-2'].id, null); trialNow = 'try-9';
      assert.deepEqual(await press(), [0, t('proposals.err.reread'), ''], 'read anew, nothing approved');
      await press(); assert.deepEqual([asked, card.state.error, card.state.rows[0].state], [['try-9'], '', 'approved'], 'then approved by its id');
    } finally { card.destroy(); card.el.remove(); rows[0] = was.row; trialNow = was.trial; asked.length = 0; await datasets.updateMeta(ds.id, { source: own }); }
    return 'ok';
  }, 30000);

  test('proposals: one is rejected with a reason and a comment, and the list then says who, when and why (P-2437)', async (assert) => {
    const was = { row: rows[0], trial: trialNow, says }; rows[0] = Object.assign({}, rows[0], { state: 'issues', version_index: undefined }); trialNow = 'try-1'; says = {}; const own = (await datasets.get(ds.id)).source; await datasets.updateMeta(ds.id, { source: Object.assign({}, own, { cde: Object.assign({}, own.cde, { connectorId: connector.id, connectorName: connector.name }) }) });
    const card = D.require('ui/bearbeta/proposals-card').create({ shell: { log() {} } }, await datasets.get(ds.id)); document.body.appendChild(card.el); const row = () => card.el.querySelector('[data-proposal="t-2"]'); const answered = { said: { reason: 'other' } };
    try {
      assert.equal(await card.ready, true); await card.fetch(); assert.ok(row().querySelector('[data-proposal-reject]') && !card.el.querySelector('[data-proposal="t-1"] [data-proposal-reject]'), 'a button on the tried one, none on the approved');
      says = { may_approve: false, may_reject: false }; assert.equal(await card.reject(card.state.rows[0], answered), null); assert.deepEqual([card.state.error, no.sent.length], [t('proposals.err.reject.who'), 0], 'nothing sent for one who may not'); says = {};
      for (const [answer, key] of [[{ reason: 'already_approved' }, 'proposals.err.already.approved'], [{ reason: 'not_ready' }, 'proposals.err.notready'], [{ field: 'proposal_id' }, 'proposals.err.changed']]) { no.answer = [409, Object.assign({ message: 'Conflict', code: 'conflict' }, answer)]; assert.equal(await card.reject(card.state.rows[0], answered), null); assert.equal(card.state.error, t(key)); }
      no.answer = null; no.sent.length = 0; /** @type {any} */ (row().querySelector('[data-proposal-reject] button')).click(); const box = await waitFor(() => document.querySelector('dialog[open] [data-proposal-reject-dialog]'), 5000, 'the question');
      const reason = /** @type {any} */ (box.querySelector('[data-reject-reason]')); assert.deepEqual(reason.options.map((/** @type {any} */ o) => o.value), ['wrong_solution', 'incomplete', 'other'], 'the server\'s reasons that have words here'); reason.value = 'incomplete'; /** @type {any} */ (box.querySelector('[data-reject-comment]')).value = ' Brandklass <b>saknas</b> ';
      /** @type {any} */ (Array.from(/** @type {any} */ (box.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button')).pop()).querySelector('button').click(); await waitFor(() => row() && row().getAttribute('data-proposal-state') === 'rejected', 5000, 'rejected: ' + card.state.error);
      assert.deepEqual(no.sent, [{ proposal_id: 'try-1', reason: 'incomplete', comment: 'Brandklass <b>saknas</b>' }]); const told = row().querySelector('[data-proposal-rejected]');
      assert.equal(told.textContent, `${t('proposals.rejected.by', { who: 'petra', when: D.require('ui/i18n').formatDateTime('2026-11-12T08:00:00Z'), why: t('proposals.reason.incomplete') })} ${t('proposals.rejected.comment', { comment: 'Brandklass <b>saknas</b>' })}`); assert.ok(!told.querySelector('b') && !row().querySelector('[data-proposal-approve], [data-proposal-reject]'), 'as text, and nothing more to press');
      const bare2 = opencde.rejecting({ extensions: { ifc_changes: { enabled: true } } }); assert.equal(bare2, null, 'a server that takes no rejection');
    } finally { card.destroy(); card.el.remove(); rows[0] = was.row; trialNow = was.trial; says = was.says; no.trial = null; await datasets.updateMeta(ds.id, { source: own }); }
    return 'ok';
  }, 30000);

  test('proposals: cleanup', async (assert) => {
    if (ds) await datasets.remove(ds.id).catch(() => {});
    for (const c of [connector, bare, withOps, older]) { if (c) { await opencde.logout(c).catch(() => {}); await connectors.remove(c.id).catch(() => {}); } }
    if (realRequest) http.request = realRequest;
    D.net.unvirtual('tests/ai-proposals-cde/'); D.net.unvirtual('tests/ai-proposals-bare/'); D.net.unvirtual('tests/ai-proposals-ops/'); D.net.unvirtual('tests/ai-proposals-old/');
    assert.ok(true);
  });
})();
